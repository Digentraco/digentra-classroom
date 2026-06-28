import { EnterpriseApiError } from "./enterpriseApiErrors";
import type {
  DataSubjectRequest,
  DataSubjectRequestStatus,
  DataSubjectRequestType,
  EnterpriseSnapshot
} from "./types";

export type EnterpriseDataSubjectRequestMutationWireResult = {
  request: DataSubjectRequest;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseDataSubjectRequestMutationResult = {
  request: DataSubjectRequest;
  snapshot: EnterpriseSnapshot;
};

const dataSubjectRequestTypes = new Set<DataSubjectRequestType>([
  "access",
  "export",
  "correction",
  "deletion"
]);

const dataSubjectRequestStatuses = new Set<DataSubjectRequestStatus>([
  "open",
  "in_review",
  "fulfilled",
  "rejected"
]);

const dataSubjectRequestAllowedKeys = new Set([
  "createdAt",
  "id",
  "reason",
  "requesterName",
  "requestType",
  "resolvedAt",
  "resolvedByName",
  "status",
  "studentId",
  "studentName",
  "tenantId",
  "updatedAt"
]);

const sensitiveFieldPattern =
  /(access[_-]?token|api[_-]?key|authorization|bearer|client[_-]?secret|connection[_-]?string|cookie|credential|csrf|database[_-]?url|id[_-]?token|jwt|oauth|password|private[_-]?key|refresh[_-]?token|saml|secret|session[_-]?(cookie|id|token)|signature|token|vault[_-]?ref|webhook[_-]?secret|xsrf)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function optionalString(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === "string" && value.trim().length > 0);
}

function assertNoSensitiveFields(value: unknown, depth = 0): void {
  if (depth > 8 || !isRecord(value)) {
    return;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    if (sensitiveFieldPattern.test(key)) {
      throw new EnterpriseApiError("Enterprise data subject request response contained a sensitive field.");
    }

    if (Array.isArray(entryValue)) {
      for (const item of entryValue) {
        assertNoSensitiveFields(item, depth + 1);
      }
    } else {
      assertNoSensitiveFields(entryValue, depth + 1);
    }
  }
}

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  const snapshot = value as {
    dataSubjectRequests?: unknown;
    tenant?: unknown;
    user?: unknown;
  };

  return (
    isRecord(value) &&
    Array.isArray(snapshot.dataSubjectRequests) &&
    isRecord(snapshot.tenant) &&
    isRecord(snapshot.user)
  );
}

function timestampMs(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? parsed : undefined;
}

function assertDataSubjectRequestWireResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseDataSubjectRequestMutationWireResult
): asserts result is EnterpriseDataSubjectRequestMutationWireResult & {
  request: DataSubjectRequest;
} {
  const request = result.request;

  assertNoSensitiveFields({ request });

  if (!isRecord(request)) {
    throw new EnterpriseApiError("Enterprise data subject request response was malformed.");
  }

  if (Object.keys(request).some((key) => !dataSubjectRequestAllowedKeys.has(key))) {
    throw new EnterpriseApiError("Enterprise data subject request response contained unsupported fields.");
  }

  const createdAtMs = timestampMs(request.createdAt);
  const updatedAtMs = timestampMs(request.updatedAt);
  const resolvedAtMs = timestampMs(request.resolvedAt);
  const nowWithSkew = Date.now() + 300_000;
  const terminal = request.status === "fulfilled" || request.status === "rejected";
  const knownStudent = previousSnapshot.students.find(
    (student) => student.id === request.studentId
  );

  if (
    !nonEmptyString(request.id) ||
    request.tenantId !== previousSnapshot.tenant.id ||
    !nonEmptyString(request.studentId) ||
    !nonEmptyString(request.studentName) ||
    !nonEmptyString(request.requesterName) ||
    !dataSubjectRequestTypes.has(request.requestType) ||
    !dataSubjectRequestStatuses.has(request.status) ||
    !nonEmptyString(request.createdAt) ||
    !optionalString(request.updatedAt) ||
    !optionalString(request.reason) ||
    !optionalString(request.resolvedAt) ||
    !optionalString(request.resolvedByName) ||
    createdAtMs === undefined ||
    createdAtMs > nowWithSkew ||
    (updatedAtMs !== undefined && updatedAtMs < createdAtMs) ||
    (updatedAtMs !== undefined && updatedAtMs > nowWithSkew) ||
    (resolvedAtMs !== undefined && resolvedAtMs < createdAtMs) ||
    (resolvedAtMs !== undefined && resolvedAtMs > nowWithSkew) ||
    (terminal && (!request.resolvedAt || !request.resolvedByName)) ||
    (!terminal && (request.resolvedAt || request.resolvedByName)) ||
    (knownStudent?.tenantId && knownStudent.tenantId !== request.tenantId)
  ) {
    throw new EnterpriseApiError("Enterprise data subject request response was malformed.");
  }
}

export function hydrateEnterpriseDataSubjectRequestMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseDataSubjectRequestMutationWireResult
): EnterpriseDataSubjectRequestMutationResult {
  if (isEnterpriseSnapshot(result.snapshot)) {
    assertDataSubjectRequestWireResult(previousSnapshot, result);

    return {
      request: result.request,
      snapshot: result.snapshot
    };
  }

  assertDataSubjectRequestWireResult(previousSnapshot, result);

  const existingIndex = previousSnapshot.dataSubjectRequests.findIndex(
    (candidate) => candidate.id === result.request.id
  );
  const dataSubjectRequests =
    existingIndex === -1
      ? [result.request, ...previousSnapshot.dataSubjectRequests]
      : previousSnapshot.dataSubjectRequests.map((candidate) =>
          candidate.id === result.request.id ? result.request : candidate
        );

  return {
    request: result.request,
    snapshot: {
      ...previousSnapshot,
      dataSubjectRequests
    }
  };
}
