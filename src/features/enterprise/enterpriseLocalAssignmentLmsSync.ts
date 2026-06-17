import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot,
  LmsSyncRun,
  SyncAssignmentToLmsInput
} from "./types";

export interface RunLocalAssignmentLmsSyncInput {
  input: SyncAssignmentToLmsInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  currentTimeMs?: number;
  syncRunId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAssignmentLmsSyncResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  syncRun: LmsSyncRun;
}

function createLocalAssignmentLmsSyncRun(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  integrationId: string,
  status: LmsSyncRun["status"],
  options: {
    now: string;
    syncRunId: string;
    errorMessage?: string;
    externalUrl?: string;
    attempt?: number;
  }
): LmsSyncRun {
  const integration = snapshot.integrations.find((item) => item.id === integrationId);
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const nowMs = new Date(options.now).getTime();

  return {
    id: options.syncRunId,
    tenantId: snapshot.tenant.id,
    assignmentId: assignment.id,
    assignmentTitle: assignment.title,
    classroomId: assignment.classroomId,
    classroomName: classroom?.name,
    integrationId,
    integrationName: integration?.name ?? assignment.lmsName ?? "Google Classroom",
    status,
    attempt: options.attempt ?? 1,
    maxAttempts: 3,
    queuedAt: options.now,
    startedAt: options.now,
    completedAt: status === "queued" || status === "retrying" ? undefined : options.now,
    nextRetryAt:
      status === "failed" ? new Date(nowMs + 30 * 60 * 1000).toISOString() : undefined,
    externalUrl: options.externalUrl,
    errorMessage: options.errorMessage,
    triggeredById: snapshot.user.id,
    triggeredByName: snapshot.user.name
  };
}

export function runLocalAssignmentLmsSync({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  currentTimeMs = new Date(now).getTime(),
  syncRunId = `local_lms_run_${Date.now()}`,
  createAuditLogEntry
}: RunLocalAssignmentLmsSyncInput): RunLocalAssignmentLmsSyncResult {
  const assignment = snapshot.assignments.find(
    (item) => item.id === input.assignmentId
  );
  const integration = snapshot.integrations.find(
    (item) => item.id === input.integrationId
  );

  if (!assignment || !integration || integration.status !== "connected") {
    throw new EnterpriseApiError("Assignment and connected LMS integration are required.");
  }

  const lmsExternalUrl = `https://classroom.example.digentra.local/assignments/${assignment.id}`;
  const syncRun = createLocalAssignmentLmsSyncRun(
    snapshot,
    assignment,
    integration.id,
    "synced",
    {
      now,
      syncRunId,
      externalUrl: lmsExternalUrl
    }
  );
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    lmsSyncRuns: [syncRun, ...snapshot.lmsSyncRuns],
    assignments: snapshot.assignments.map((item) =>
      item.id === input.assignmentId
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
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("assignment.lms_synced", "assignment", assignment.id, {
        integrationId: integration.id,
        integrationName: integration.name,
        lmsExternalUrl
      }),
      ...auditLog
    ],
    syncRun
  };
}
