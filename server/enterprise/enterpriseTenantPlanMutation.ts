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
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface TenantPlanUpdateWorkflowDependencies<Actor extends PlanLimitActor>
  extends EnterprisePlanLimitWorkflowDependencies<Actor> {
  loadState: () => Promise<EnterpriseStateFile>;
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
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  await assertEnterpriseTenantPlanCapacity({
    actor: input.actor,
    dependencies: input.dependencies,
    request: input.request,
    snapshot: baselineSnapshot
  });

  const billingEmail = normalizedTenantPlanBillingEmail(input.request);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          tenant: input.baseSnapshot.tenant,
          teachers: input.baseSnapshot.teachers,
          students: input.baseSnapshot.students
        }
      : stateToUpdate.snapshot;
    assertLiveTenantPlanCapacity(liveSnapshot, input.request);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        tenant: {
          ...liveSnapshot.tenant,
          plan: input.request.plan,
          billingStatus: input.request.billingStatus,
          billingEmail,
          seatLimit: input.request.seatLimit,
          studentLimit: input.request.studentLimit,
          renewalAt: input.request.renewalAt
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "billing.plan.updated",
          "billing",
          "tenant-plan",
          tenantPlanUpdatedAuditMetadata(input.request, billingEmail)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
