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
  if (input.baseSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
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
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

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
    input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistTenantPlanUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "billing.plan.updated",
            "billing",
            "tenant-plan",
            tenantPlanUpdatedAuditMetadata(request, billingEmail)
          )
        ],
        snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  await assertEnterpriseTenantPlanCapacity({
    actor: input.actor,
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
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);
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
          input.actor,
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
