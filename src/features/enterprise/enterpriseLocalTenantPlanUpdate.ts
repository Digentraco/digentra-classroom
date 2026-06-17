import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateTenantPlanInput
} from "./types";

export interface RunLocalTenantPlanUpdateInput {
  input: UpdateTenantPlanInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalTenantPlanUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalTenantPlanUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalTenantPlanUpdateInput): RunLocalTenantPlanUpdateResult {
  const usage = recomputeApprovalQueue(snapshot).planUsage;

  if (input.seatLimit < usage.teacherSeatsUsed) {
    throw new EnterpriseApiError(
      `Seat limit cannot be set below current usage (${usage.teacherSeatsUsed}).`
    );
  }

  if (input.studentLimit < usage.studentsUsed) {
    throw new EnterpriseApiError(
      `Student limit cannot be set below current usage (${usage.studentsUsed}).`
    );
  }

  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    tenant: {
      ...snapshot.tenant,
      plan: input.plan,
      billingStatus: input.billingStatus,
      billingEmail: input.billingEmail?.trim().toLowerCase() || undefined,
      seatLimit: input.seatLimit,
      studentLimit: input.studentLimit,
      renewalAt: input.renewalAt
    }
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("billing.plan.updated", "billing", "tenant-plan", {
        plan: input.plan,
        billingStatus: input.billingStatus,
        seatLimit: input.seatLimit,
        studentLimit: input.studentLimit,
        renewalAt: input.renewalAt
      }),
      ...auditLog
    ]
  };
}
