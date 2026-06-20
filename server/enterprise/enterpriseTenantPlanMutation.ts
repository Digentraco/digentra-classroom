import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import { tenantPlanCapacityViolation } from "./enterpriseCapacityLimits";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  assertEnterpriseTenantPlanCapacity,
  type EnterprisePlanLimitWorkflowDependencies,
  type PlanLimitActor
} from "./enterprisePlanLimitWorkflow";
import { computePlanUsage } from "./enterprisePlanUsage";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";
import { validateUpdateTenantPlanInput } from "./enterpriseTenantSettingsValidation";

export interface TenantPlanUpdateWorkflowDependencies<Actor extends PlanLimitActor>
  extends EnterprisePlanLimitWorkflowDependencies<Actor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTenantPlanUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}

function shouldUsePostgresAuthoritativeTenantPlanPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTenantPlanPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTenantPlanUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTenantPlanPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant plan update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistTenantPlanUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant plan persistence is required before updating tenant plans in production."
    );
  }

  return true;
}

function validateTenantPlanUpdateActor<Actor extends PlanLimitActor>(
  actor: Actor
): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise tenant plan actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertTenantPlanSnapshotTenantScoped(input: {
  actor: PlanLimitActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

export function normalizedTenantPlanBillingEmail(
  input: UpdateTenantPlanInput
): string | undefined {
  return input.billingEmail?.trim().toLowerCase() || undefined;
}

export function tenantPlanUpdatedAuditMetadata(
  input: UpdateTenantPlanInput,
  billingEmail = normalizedTenantPlanBillingEmail(input)
): AuditLogEntry["metadata"] {
  return {
    plan: input.plan,
    billingStatus: input.billingStatus,
    billingEmail: billingEmail || null,
    seatLimit: input.seatLimit,
    studentLimit: input.studentLimit,
    renewalAt: input.renewalAt
  };
}

function assertLiveTenantPlanCapacity(
  snapshot: EnterpriseSnapshot,
  request: UpdateTenantPlanInput
): void {
  const violation = tenantPlanCapacityViolation(computePlanUsage(snapshot), request);

  if (violation) {
    throw new EnterpriseRepositoryError(409, violation.message);
  }
}

export async function runTenantPlanUpdateWorkflow<Actor extends PlanLimitActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantPlanUpdateWorkflowDependencies<Actor>;
  request: UpdateTenantPlanInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateTenantPlanInput(input.request);
  const actor = validateTenantPlanUpdateActor(input.actor);
  if (input.baseSnapshot) {
    assertTenantPlanSnapshotTenantScoped({
      actor,
      label: "Tenant plan base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertTenantPlanPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistTenantPlanUpdateToPostgres:
        input.dependencies.persistTenantPlanUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertTenantPlanSnapshotTenantScoped({
    actor,
    label: "Tenant plan baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    assertLiveTenantPlanCapacity(baselineSnapshot, request);
    const billingEmail = normalizedTenantPlanBillingEmail(request);
    const snapshot = {
      ...baselineSnapshot,
      tenant: {
        ...baselineSnapshot.tenant,
        plan: request.plan,
        billingStatus: request.billingStatus,
        billingEmail,
        seatLimit: request.seatLimit,
        studentLimit: request.studentLimit,
        renewalAt: request.renewalAt
      }
    };
    assertTenantPlanSnapshotTenantScoped({
      actor,
      label: "Tenant plan persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistTenantPlanUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "billing.plan.updated",
            "billing",
            "tenant-plan",
            tenantPlanUpdatedAuditMetadata(request, billingEmail)
          )
        ],
        snapshot
      });
    assertTenantPlanSnapshotTenantScoped({
      actor,
      label: "Persisted tenant plan snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  await assertEnterpriseTenantPlanCapacity({
    actor,
    dependencies: input.dependencies,
    request,
    snapshot: baselineSnapshot
  });

  const billingEmail = normalizedTenantPlanBillingEmail(request);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          tenant: input.baseSnapshot.tenant,
          teachers: input.baseSnapshot.teachers,
          students: input.baseSnapshot.students
        }
      : stateToUpdate.snapshot;
    assertTenantPlanSnapshotTenantScoped({
      actor,
      label: "Tenant plan live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    assertLiveTenantPlanCapacity(liveSnapshot, request);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        tenant: {
          ...liveSnapshot.tenant,
          plan: request.plan,
          billingStatus: request.billingStatus,
          billingEmail,
          seatLimit: request.seatLimit,
          studentLimit: request.studentLimit,
          renewalAt: request.renewalAt
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "billing.plan.updated",
          "billing",
          "tenant-plan",
          tenantPlanUpdatedAuditMetadata(request, billingEmail)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
