import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  CreateDataSubjectRequestInput,
  DataSubjectRequest,
  EnterpriseSnapshot,
  HardenEnterpriseDataGovernanceInput,
  UpdateDataSubjectRequestInput
} from "./types";

export interface RunLocalDataSubjectRequestCreationInput {
  input: CreateDataSubjectRequestInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  requestId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalDataSubjectRequestUpdateInput {
  input: UpdateDataSubjectRequestInput;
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

export interface RunLocalDataSubjectRequestMutationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  request: DataSubjectRequest;
}

export interface RunLocalDataGovernanceHardeningInput {
  input?: HardenEnterpriseDataGovernanceInput;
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

export interface RunLocalDataGovernanceHardeningResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  updatedRequestIds: string[];
  openDataSubjectRequests: number;
}

export function runLocalDataSubjectRequestCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  requestId = `local_dsr_${Date.now()}`,
  createAuditLogEntry
}: RunLocalDataSubjectRequestCreationInput): RunLocalDataSubjectRequestMutationResult {
  const student = snapshot.students.find((item) => item.id === input.studentId);

  if (!student) {
    throw new EnterpriseApiError("Student was not found.");
  }

  const request: DataSubjectRequest = {
    id: requestId,
    tenantId: snapshot.tenant.id,
    studentId: student.id,
    studentName: student.name,
    requesterName: input.requesterName,
    requestType: input.requestType,
    status: "open",
    reason: input.reason,
    createdAt: now,
    updatedAt: now
  };
  const nextSnapshot = {
    ...snapshot,
    dataSubjectRequests: [request, ...snapshot.dataSubjectRequests]
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("data.subject_request.created", "data_subject_request", request.id),
      ...auditLog
    ],
    request
  };
}

export function runLocalDataSubjectRequestUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalDataSubjectRequestUpdateInput): RunLocalDataSubjectRequestMutationResult {
  const existing = snapshot.dataSubjectRequests.find((request) => request.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Data subject request was not found.");
  }

  const isResolved = input.status === "fulfilled" || input.status === "rejected";
  const request: DataSubjectRequest = {
    ...existing,
    status: input.status,
    updatedAt: now,
    resolvedAt: isResolved ? now : existing.resolvedAt,
    resolvedByName: isResolved ? snapshot.user.name : existing.resolvedByName
  };
  const nextSnapshot = {
    ...snapshot,
    dataSubjectRequests: snapshot.dataSubjectRequests.map((item) =>
      item.id === input.id ? request : item
    )
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("data.subject_request.updated", "data_subject_request", input.id, {
        status: input.status
      }),
      ...auditLog
    ],
    request
  };
}

export function runLocalDataGovernanceHardening({
  input = {},
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalDataGovernanceHardeningInput): RunLocalDataGovernanceHardeningResult {
  const status = input.subjectRequestStatus ?? "fulfilled";
  const activeRequests = snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  );
  const activeRequestIds = new Set(activeRequests.map((request) => request.id));
  const nextDataSubjectRequests = snapshot.dataSubjectRequests.map((request) =>
    activeRequestIds.has(request.id)
      ? {
          ...request,
          status,
          updatedAt: now,
          resolvedAt: now,
          resolvedByName: snapshot.user.name
        }
      : request
  );

  return {
    snapshot: {
      ...snapshot,
      dataSubjectRequests: nextDataSubjectRequests
    },
    auditLog: [
      ...activeRequests.map((request) =>
        createAuditLogEntry("data.subject_request.updated", "data_subject_request", request.id, {
          status,
          resolvedAt: now,
          hardening: true
        })
      ),
      ...auditLog
    ],
    updatedRequestIds: [...activeRequestIds],
    openDataSubjectRequests: nextDataSubjectRequests.filter(
      (request) => request.status === "open" || request.status === "in_review"
    ).length
  };
}
