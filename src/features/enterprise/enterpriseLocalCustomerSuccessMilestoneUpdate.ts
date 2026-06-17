import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  CustomerSuccessMilestone,
  EnterpriseSnapshot,
  UpdateCustomerSuccessMilestoneInput
} from "./types";

export interface RunLocalCustomerSuccessMilestoneUpdateInput {
  input: UpdateCustomerSuccessMilestoneInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalCustomerSuccessMilestoneUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  milestone: CustomerSuccessMilestone;
}

export function runLocalCustomerSuccessMilestoneUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalCustomerSuccessMilestoneUpdateInput): RunLocalCustomerSuccessMilestoneUpdateResult {
  const existing = snapshot.customerSuccessPlan.milestones.find((milestone) => milestone.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Customer success milestone was not found.");
  }

  const milestone: CustomerSuccessMilestone = {
    ...existing,
    status: input.status,
    note: input.note?.trim() || existing.note,
    completedAt: input.status === "completed" ? existing.completedAt ?? now : undefined,
    updatedAt: now
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    customerSuccessPlan: {
      ...snapshot.customerSuccessPlan,
      milestones: snapshot.customerSuccessPlan.milestones.map((item) =>
        item.id === input.id ? milestone : item
      ),
      updatedAt: now
    }
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("success.milestone.updated", "success_plan", input.id, {
        status: input.status,
        note: input.note?.trim() || null
      }),
      ...auditLog
    ],
    milestone
  };
}
