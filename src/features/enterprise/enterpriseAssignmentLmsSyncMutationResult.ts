import {
  hydrateEnterpriseAssignmentDeliveryMutationResult
} from "./enterpriseAssignmentDeliveryMutationResult";
import type {
  Assignment,
  EnterpriseSnapshot,
  LmsSyncRun,
  LmsSyncRunStatus
} from "./types";

export type EnterpriseAssignmentLmsSyncMutationWireResult = {
  assignment: Assignment;
  lmsSyncRun: LmsSyncRun;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseAssignmentLmsSyncMutationResult = {
  assignment: Assignment;
  lmsSyncRun: LmsSyncRun;
  snapshot: EnterpriseSnapshot;
};

const assignmentLmsSyncResultAllowedKeys = new Set([
  "assignment",
  "lmsSyncRun",
  "snapshot"
]);

const lmsSyncRunAllowedKeys = new Set([
  "assignmentId",
  "assignmentTitle",
  "attempt",
  "classroomId",
  "classroomName",
  "completedAt",
  "errorMessage",
  "externalUrl",
  "id",
  "integrationId",
  "integrationName",
  "maxAttempts",
  "nextRetryAt",
  "queuedAt",
  "startedAt",
  "status",
  "tenantId",
  "triggeredById",
  "triggeredByName"
]);

const lmsSyncRunStatuses = new Set<LmsSyncRunStatus>([
  "failed",
  "queued",
  "retrying",
  "synced"
]);

const sensitiveAssignmentLmsSyncKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveAssignmentLmsSyncKeyPattern.test(key) || hasSensitiveKey(child)
  );
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function isLmsSyncRun(value: unknown): value is LmsSyncRun {
  if (!isRecord(value) || hasSensitiveKey(value)) {
    return false;
  }

  return (
    Object.keys(value).every((key) => lmsSyncRunAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.assignmentId === "string" &&
    typeof value.assignmentTitle === "string" &&
    typeof value.integrationId === "string" &&
    typeof value.integrationName === "string" &&
    lmsSyncRunStatuses.has(value.status as LmsSyncRunStatus) &&
    typeof value.attempt === "number" &&
    Number.isInteger(value.attempt) &&
    value.attempt >= 1 &&
    typeof value.maxAttempts === "number" &&
    Number.isInteger(value.maxAttempts) &&
    value.maxAttempts >= value.attempt &&
    typeof value.queuedAt === "string" &&
    isOptionalString(value.classroomId) &&
    isOptionalString(value.classroomName) &&
    isOptionalString(value.completedAt) &&
    isOptionalString(value.errorMessage) &&
    isOptionalString(value.externalUrl) &&
    isOptionalString(value.nextRetryAt) &&
    isOptionalString(value.startedAt) &&
    isOptionalString(value.triggeredById) &&
    isOptionalString(value.triggeredByName)
  );
}

function isAssignmentLmsSyncWireResult(
  result: EnterpriseAssignmentLmsSyncMutationWireResult
): result is EnterpriseAssignmentLmsSyncMutationWireResult {
  return (
    isRecord(result) &&
    Object.keys(result).every((key) => assignmentLmsSyncResultAllowedKeys.has(key)) &&
    isLmsSyncRun(result.lmsSyncRun) &&
    result.lmsSyncRun.assignmentId === result.assignment?.id
  );
}

export function hydrateEnterpriseAssignmentLmsSyncMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseAssignmentLmsSyncMutationWireResult
): EnterpriseAssignmentLmsSyncMutationResult {
  if (!isAssignmentLmsSyncWireResult(result)) {
    throw new Error("Invalid enterprise assignment LMS sync mutation result.");
  }

  if (result.lmsSyncRun.tenantId !== previousSnapshot.tenant.id) {
    throw new Error("Assignment LMS sync mutation cannot hydrate a cross-tenant run.");
  }

  const deliveryHydration = hydrateEnterpriseAssignmentDeliveryMutationResult(
    previousSnapshot,
    {
      assignment: result.assignment,
      blockers: [],
      deliveryStatus: result.assignment.deliveryStatus,
      snapshot: result.snapshot,
      studentVisible: result.assignment.studentVisible,
      warnings: []
    }
  );

  if (result.snapshot) {
    return {
      assignment: result.assignment,
      lmsSyncRun: result.lmsSyncRun,
      snapshot: deliveryHydration.snapshot
    };
  }

  return {
    assignment: result.assignment,
    lmsSyncRun: result.lmsSyncRun,
    snapshot: {
      ...deliveryHydration.snapshot,
      lmsSyncRuns: [
        result.lmsSyncRun,
        ...previousSnapshot.lmsSyncRuns.filter((run) => run.id !== result.lmsSyncRun.id)
      ]
    }
  };
}
