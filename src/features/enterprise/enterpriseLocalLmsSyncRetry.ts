import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot,
  RetryLmsSyncRunInput
} from "./types";

export interface RunLocalLmsSyncRetryInput {
  input: RetryLmsSyncRunInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  currentTimeMs?: number;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalLmsSyncRetryResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalLmsSyncRetry({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  currentTimeMs = Date.now(),
  createAuditLogEntry
}: RunLocalLmsSyncRetryInput): RunLocalLmsSyncRetryResult {
  const run = snapshot.lmsSyncRuns.find((item) => item.id === input.runId);

  if (!run) {
    throw new EnterpriseApiError("LMS sync run was not found.");
  }

  if (run.status === "synced") {
    throw new EnterpriseApiError("LMS sync run is already synced.");
  }

  if (run.attempt >= run.maxAttempts) {
    throw new EnterpriseApiError("LMS sync retry limit has been reached.");
  }

  const assignment = snapshot.assignments.find((item) => item.id === run.assignmentId);
  const integration = snapshot.integrations.find(
    (item) => item.id === (input.integrationId ?? run.integrationId)
  );

  if (!assignment || !integration || integration.status !== "connected") {
    throw new EnterpriseApiError("Assignment and connected LMS integration are required.");
  }

  const lmsExternalUrl = `https://classroom.example.digentra.local/assignments/${assignment.id}`;
  const nextAttempt = run.attempt + 1;
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    assignments: snapshot.assignments.map((item) =>
      item.id === assignment.id
        ? (() => {
            const nextAssignment = {
              ...item,
              lmsSyncStatus: "synced",
              lmsIntegrationId: integration.id,
              lmsName: integration.name,
              lmsSyncedAt: now,
              lmsExternalUrl
            } as Assignment;
            const deliveryReadiness = buildLocalAssignmentReadiness(snapshot, nextAssignment, currentTimeMs);

            return {
              ...nextAssignment,
              deliveryReadiness,
              deliveryStatus:
                nextAssignment.deliveryStatus === "closed"
                  ? "closed"
                  : nextAssignment.studentVisible
                    ? "delivered"
                    : deliveryReadiness.status
            };
          })()
        : item
    ),
    lmsSyncRuns: snapshot.lmsSyncRuns.map((item) =>
      item.id === run.id
        ? {
            ...item,
            integrationId: integration.id,
            integrationName: integration.name,
            status: "synced" as const,
            attempt: nextAttempt,
            startedAt: now,
            completedAt: now,
            nextRetryAt: undefined,
            externalUrl: lmsExternalUrl,
            errorMessage: undefined,
            triggeredById: snapshot.user.id,
            triggeredByName: snapshot.user.name
          }
        : item
    )
  });
  const nextAuditLog = [
    createAuditLogEntry("assignment.lms_sync.retry", "assignment", assignment.id, {
      runId: run.id,
      attempt: nextAttempt,
      integrationId: integration.id,
      integrationName: integration.name
    }),
    createAuditLogEntry("assignment.lms_synced", "assignment", assignment.id, {
      integrationId: integration.id,
      integrationName: integration.name,
      lmsExternalUrl
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
