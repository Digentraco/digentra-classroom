import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateDataSubjectRequestInput,
  DataSubjectRequest,
  DataSubjectRequestStatus,
  EnterpriseSnapshot,
  StudentAccount,
  UpdateDataSubjectRequestInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface DataSubjectRequestMutationActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface DataSubjectRequestMutationWorkflowDependencies<
  Actor extends DataSubjectRequestMutationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  requestIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultDataSubjectRequestId(): string {
  return `dsr_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function findStudentOrThrow(
  snapshot: EnterpriseSnapshot,
  studentId: string
): StudentAccount {
  const student = snapshot.students.find((item) => item.id === studentId);

  if (!student) {
    throw new EnterpriseRepositoryError(404, "Student was not found.");
  }

  return student;
}

function findDataSubjectRequestOrThrow(
  snapshot: EnterpriseSnapshot,
  requestId: string
): DataSubjectRequest {
  const request = snapshot.dataSubjectRequests.find((item) => item.id === requestId);

  if (!request) {
    throw new EnterpriseRepositoryError(404, "Data subject request was not found.");
  }

  return request;
}

function isTerminalDataSubjectRequestStatus(status: DataSubjectRequestStatus): boolean {
  return status === "fulfilled" || status === "rejected";
}

export function buildDataSubjectRequest(input: {
  id: string;
  now: string;
  request: CreateDataSubjectRequestInput;
  student: StudentAccount;
  tenantId: string;
}): DataSubjectRequest {
  return {
    id: input.id,
    tenantId: input.tenantId,
    studentId: input.student.id,
    studentName: input.student.name,
    requesterName: input.request.requesterName.trim(),
    requestType: input.request.requestType,
    status: "open",
    reason: input.request.reason?.trim() || undefined,
    createdAt: input.now,
    updatedAt: input.now
  };
}

export function dataSubjectRequestCreatedAuditMetadata(
  request: DataSubjectRequest
): Record<string, string> {
  return {
    studentId: request.studentId,
    requestType: request.requestType
  };
}

export function applyDataSubjectRequestStatusUpdate(input: {
  actorName: string;
  now: string;
  request: DataSubjectRequest;
  status: DataSubjectRequestStatus;
}): DataSubjectRequest {
  const terminalStatus = isTerminalDataSubjectRequestStatus(input.status);

  return {
    ...input.request,
    status: input.status,
    updatedAt: input.now,
    resolvedAt: terminalStatus ? input.now : input.request.resolvedAt,
    resolvedByName: terminalStatus ? input.actorName : input.request.resolvedByName
  };
}

export function dataSubjectRequestUpdatedAuditMetadata(input: {
  now: string;
  status: DataSubjectRequestStatus;
}): Record<string, null | string> {
  return {
    status: input.status,
    resolvedAt: isTerminalDataSubjectRequestStatus(input.status) ? input.now : null
  };
}

export async function runDataSubjectRequestCreationWorkflow<
  Actor extends DataSubjectRequestMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataSubjectRequestMutationWorkflowDependencies<Actor>;
  request: CreateDataSubjectRequestInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const student = findStudentOrThrow(baselineSnapshot, input.request.studentId);
  input.dependencies.assertTenantScoped(input.actor, student.tenantId);
  const now = input.dependencies.now?.() ?? new Date().toISOString();

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const liveStudent = findStudentOrThrow(liveSnapshot, input.request.studentId);
    input.dependencies.assertTenantScoped(input.actor, liveStudent.tenantId);
    const request = buildDataSubjectRequest({
      id: input.dependencies.requestIdFactory?.() ?? defaultDataSubjectRequestId(),
      now,
      request: input.request,
      student: liveStudent,
      tenantId: input.actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        dataSubjectRequests: [request, ...liveSnapshot.dataSubjectRequests]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "data.subject_request.created",
          "data_subject_request",
          request.id,
          dataSubjectRequestCreatedAuditMetadata(request)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runDataSubjectRequestStatusUpdateWorkflow<
  Actor extends DataSubjectRequestMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataSubjectRequestMutationWorkflowDependencies<Actor>;
  request: UpdateDataSubjectRequestInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const request = findDataSubjectRequestOrThrow(baselineSnapshot, input.request.id);
  input.dependencies.assertTenantScoped(input.actor, request.tenantId);
  const now = input.dependencies.now?.() ?? new Date().toISOString();

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const liveRequest = findDataSubjectRequestOrThrow(
      liveSnapshot,
      input.request.id
    );
    input.dependencies.assertTenantScoped(input.actor, liveRequest.tenantId);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        dataSubjectRequests: liveSnapshot.dataSubjectRequests.map((item) =>
          item.id === input.request.id
            ? applyDataSubjectRequestStatusUpdate({
                actorName: input.actor.name,
                now,
                request: item,
                status: input.request.status
              })
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "data.subject_request.updated",
          "data_subject_request",
          input.request.id,
          dataSubjectRequestUpdatedAuditMetadata({
            now,
            status: input.request.status
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
