import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyViolation,
  UpdatePolicyViolationStatusInput
} from "./types";

export interface RunLocalPolicyViolationStatusUpdateInput {
  violationId: string;
  input: UpdatePolicyViolationStatusInput;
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

export interface RunLocalPolicyViolationStatusUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  violation: PolicyViolation;
}

export function runLocalPolicyViolationStatusUpdate({
  violationId,
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalPolicyViolationStatusUpdateInput): RunLocalPolicyViolationStatusUpdateResult {
  if (input.status === "resolved" && !input.resolutionNote?.trim()) {
    throw new EnterpriseApiError("Resolution note is required.");
  }

  const existing = snapshot.policyViolations.find((violation) => violation.id === violationId);

  if (!existing) {
    throw new EnterpriseApiError("Policy violation was not found.");
  }

  const nextViolation: PolicyViolation = {
    ...existing,
    status: input.status,
    acknowledgedAt: input.status === "acknowledged" ? now : existing.acknowledgedAt,
    acknowledgedBy: input.status === "acknowledged" ? snapshot.user.name : existing.acknowledgedBy,
    resolvedAt: input.status === "resolved" ? now : existing.resolvedAt,
    resolvedBy: input.status === "resolved" ? snapshot.user.name : existing.resolvedBy,
    resolutionNote:
      input.status === "resolved"
        ? input.resolutionNote?.trim()
        : existing.resolutionNote
  };
  const nextSnapshot = {
    ...snapshot,
    policyViolations: snapshot.policyViolations.map((violation) =>
      violation.id === violationId ? nextViolation : violation
    )
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry(
        input.status === "resolved"
          ? "policy.violation.resolved"
          : "policy.violation.acknowledged",
        "policy_violation",
        violationId,
        {
          status: input.status,
          resolutionNote: input.resolutionNote?.trim() || null
        }
      ),
      ...auditLog
    ],
    violation: nextViolation
  };
}
