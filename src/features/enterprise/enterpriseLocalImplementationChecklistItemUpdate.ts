import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  ImplementationChecklistItem,
  UpdateImplementationChecklistItemInput
} from "./types";

export interface RunLocalImplementationChecklistItemUpdateInput {
  input: UpdateImplementationChecklistItemInput;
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

export interface RunLocalImplementationChecklistItemUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  item: ImplementationChecklistItem;
}

export function runLocalImplementationChecklistItemUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalImplementationChecklistItemUpdateInput): RunLocalImplementationChecklistItemUpdateResult {
  const existing = snapshot.implementationChecklist.find((item) => item.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Implementation checklist item was not found.");
  }

  const item: ImplementationChecklistItem = {
    ...existing,
    status: input.status,
    blockerNote:
      input.status === "blocked"
        ? input.blockerNote?.trim() || existing.blockerNote
        : undefined,
    completedAt: input.status === "completed" ? existing.completedAt ?? now : undefined,
    updatedAt: now
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    implementationChecklist: snapshot.implementationChecklist.map((candidate) =>
      candidate.id === input.id ? item : candidate
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("implementation.step.updated", "implementation_step", input.id, {
        status: input.status
      }),
      ...auditLog
    ],
    item
  };
}
