import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateRosterImportIssueInput
} from "./types";

export interface RunLocalRosterImportIssueUpdateInput {
  input: UpdateRosterImportIssueInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  recomputeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalRosterImportIssueUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalRosterImportIssueUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry,
  recomputeSnapshot
}: RunLocalRosterImportIssueUpdateInput): RunLocalRosterImportIssueUpdateResult {
  const resolutionNote = input.resolutionNote?.trim() || undefined;

  return {
    snapshot: recomputeSnapshot({
      ...snapshot,
      rosterImportIssueQueue: snapshot.rosterImportIssueQueue.map((issue) =>
        issue.id === input.id
          ? {
              ...issue,
              status: input.status,
              updatedAt: now,
              resolvedAt: now,
              resolvedByName: snapshot.user.name,
              resolutionNote
            }
          : issue
      )
    }),
    auditLog: [
      createAuditLogEntry("roster.import_issue.updated", "roster_import", input.id, {
        status: input.status,
        resolutionNote: resolutionNote ?? null
      }),
      ...auditLog
    ]
  };
}
