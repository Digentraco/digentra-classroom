import { assignmentLmsSyncPayloadError } from "./assignmentDeliveryPrimitives";
import type {
  WorkerLmsIntegration,
  WorkerStudentAssignment,
  WorkerTemplateAssignmentClassroom
} from "./assignmentWriteModel";
import type { LmsSyncRun } from "./lmsSyncWriteModel";
import type { WorkerSessionAuthority } from "./sessionAuthority";

function workerHasTenantWideAssignmentLmsSyncRole(
  authority: WorkerSessionAuthority
): boolean {
  return authority.roles.some((role) =>
    role === "owner" ||
    role === "school_admin" ||
    role === "curriculum_lead"
  );
}

export function assertAssignmentLmsSyncActorScope(input: {
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
}): void {
  if (workerHasTenantWideAssignmentLmsSyncRole(input.authority)) {
    return;
  }

  if (input.classroom.teacherExternalKey !== input.authority.userExternalKey) {
    throw assignmentLmsSyncPayloadError(403, "teacher_assignment_scope_denied");
  }
}

export function createWorkerAssignmentLmsSyncRun(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  externalUrl: string;
  integration: WorkerLmsIntegration;
  now: string;
  tenantExternalKey: string;
}): LmsSyncRun {
  return {
    assignmentId: input.assignment.id,
    assignmentTitle: input.assignment.title,
    attempt: 1,
    classroomId: input.assignment.classroomId,
    classroomName: input.classroom.name,
    completedAt: input.now,
    externalUrl: input.externalUrl,
    id: `lms_run_${input.assignment.id}_${Date.parse(input.now)}_${crypto.randomUUID().slice(0, 8)}`,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    maxAttempts: 3,
    queuedAt: input.now,
    startedAt: input.now,
    status: "synced",
    tenantId: input.tenantExternalKey,
    triggeredById: input.authority.userExternalKey,
    triggeredByName: input.authority.userName
  };
}

export function assignmentLmsSyncedAuditMetadata(input: {
  externalUrl: string;
  integration: WorkerLmsIntegration;
}): Record<string, string> {
  return {
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    lmsExternalUrl: input.externalUrl
  };
}

export function applyWorkerRetriedLmsSyncRun(input: {
  assignment: WorkerStudentAssignment;
  authority: WorkerSessionAuthority;
  externalUrl: string;
  integration: WorkerLmsIntegration;
  now: string;
  run: LmsSyncRun;
}): LmsSyncRun {
  const {
    errorMessage: _errorMessage,
    nextRetryAt: _nextRetryAt,
    ...run
  } = input.run;

  return {
    ...run,
    assignmentId: input.assignment.id,
    assignmentTitle: input.assignment.title,
    attempt: input.run.attempt + 1,
    completedAt: input.now,
    externalUrl: input.externalUrl,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    startedAt: input.now,
    status: "synced",
    triggeredById: input.authority.userExternalKey,
    triggeredByName: input.authority.userName
  };
}

export function assignmentLmsSyncRetryAuditMetadata(input: {
  integration: WorkerLmsIntegration;
  nextAttempt: number;
  runId: string;
}): Record<string, number | string> {
  return {
    attempt: input.nextAttempt,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    runId: input.runId
  };
}

export function defaultWorkerLmsReadinessNote(
  authority: WorkerSessionAuthority
): string {
  return `LMS readiness hardened by ${authority.userName}; retryable sync issues and ready classroom assignments were reconciled.`;
}

export function lmsReadinessHardenedAuditMetadata(input: {
  completedChecklistItemIds: string[];
  integration: WorkerLmsIntegration;
  note: string;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
}): Record<string, number | string> {
  return {
    completedChecklistItems: input.completedChecklistItemIds.length,
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    note: input.note,
    retriedRuns: input.retriedRunIds.length,
    syncedAssignments: input.syncedAssignmentIds.length
  };
}
