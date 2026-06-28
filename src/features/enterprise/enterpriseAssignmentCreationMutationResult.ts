import type {
  Assignment,
  AssignmentDeliveryReadiness,
  EnterpriseSnapshot
} from "./types";

export type EnterpriseAssignmentCreationMutationWireResult = {
  assignment: Assignment;
  blockers: string[];
  snapshot?: EnterpriseSnapshot;
  status: "created" | "needs_review";
  warnings: string[];
};

export type EnterpriseAssignmentCreationMutationResult = {
  assignment: Assignment;
  blockers: string[];
  snapshot: EnterpriseSnapshot;
  status: "created" | "needs_review";
  warnings: string[];
};

const assignmentCreationResultAllowedKeys = new Set([
  "assignment",
  "blockers",
  "snapshot",
  "status",
  "warnings"
]);

const assignmentAllowedKeys = new Set([
  "approvalId",
  "approvalStatus",
  "averageScore",
  "classroomId",
  "closedAt",
  "deliveredAt",
  "deliveryNote",
  "deliveryReadiness",
  "deliveryStatus",
  "dueAt",
  "id",
  "lastReminderAt",
  "lmsExternalUrl",
  "lmsIntegrationId",
  "lmsName",
  "lmsSyncStatus",
  "lmsSyncedAt",
  "organizationUnitId",
  "policyDecisionId",
  "resource",
  "resourceType",
  "reviewedCount",
  "rubric",
  "sourceTemplateId",
  "sourceTemplateTitle",
  "sourceTemplateVersion",
  "sourceTemplateVersionId",
  "standardIds",
  "status",
  "studentCompletionRate",
  "studentVisible",
  "submittedCount",
  "tenantId",
  "title"
]);

const sensitiveAssignmentCreationKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveAssignmentCreationKeyPattern.test(key) || hasSensitiveKey(child)
  );
}

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    isRecord(value) &&
    Array.isArray(value.assignments) &&
    Array.isArray(value.classrooms) &&
    isRecord(value.tenant) &&
    isRecord(value.user)
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isAssignmentDeliveryStatus(value: unknown): value is Assignment["deliveryStatus"] {
  return (
    value === "not_ready" ||
    value === "ready" ||
    value === "delivered" ||
    value === "closed" ||
    value === "blocked"
  );
}

function isAssignmentStatus(value: unknown): value is Assignment["status"] {
  return (
    value === "draft" ||
    value === "assigned" ||
    value === "in_progress" ||
    value === "submitted" ||
    value === "reviewed" ||
    value === "closed"
  );
}

function isAssignmentCreationStatus(
  value: unknown
): value is EnterpriseAssignmentCreationMutationWireResult["status"] {
  return value === "created" || value === "needs_review";
}

function isAssignmentDeliveryReadiness(
  value: unknown
): value is AssignmentDeliveryReadiness {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    isAssignmentDeliveryStatus(value.status) &&
    typeof value.studentVisible === "boolean" &&
    typeof value.resourceReady === "boolean" &&
    typeof value.approvalReady === "boolean" &&
    typeof value.lmsReady === "boolean" &&
    typeof value.dueDateReady === "boolean" &&
    isStringArray(value.blockers) &&
    isStringArray(value.warnings) &&
    isStringArray(value.recommendedActions)
  );
}

function isAssignment(value: unknown): value is Assignment {
  if (!isRecord(value) || hasSensitiveKey(value)) {
    return false;
  }

  return (
    Object.keys(value).every((key) => assignmentAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.classroomId === "string" &&
    typeof value.resourceType === "string" &&
    typeof value.dueAt === "string" &&
    isAssignmentStatus(value.status) &&
    isAssignmentDeliveryStatus(value.deliveryStatus) &&
    typeof value.studentVisible === "boolean" &&
    isAssignmentDeliveryReadiness(value.deliveryReadiness) &&
    typeof value.studentCompletionRate === "number" &&
    Number.isFinite(value.studentCompletionRate) &&
    (value.standardIds === undefined || isStringArray(value.standardIds))
  );
}

function isAssignmentCreationWireResult(
  result: EnterpriseAssignmentCreationMutationWireResult
): result is EnterpriseAssignmentCreationMutationWireResult {
  return (
    isRecord(result) &&
    Object.keys(result).every((key) => assignmentCreationResultAllowedKeys.has(key)) &&
    isAssignment(result.assignment) &&
    isStringArray(result.blockers) &&
    isAssignmentCreationStatus(result.status) &&
    isStringArray(result.warnings) &&
    (result.status === "needs_review" || result.blockers.length === 0)
  );
}

export function hydrateEnterpriseAssignmentCreationMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseAssignmentCreationMutationWireResult
): EnterpriseAssignmentCreationMutationResult {
  if (!isAssignmentCreationWireResult(result)) {
    throw new Error("Invalid enterprise assignment creation mutation result.");
  }

  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      assignment: result.assignment,
      blockers: result.blockers,
      snapshot: result.snapshot,
      status: result.status,
      warnings: result.warnings
    };
  }

  if (result.assignment.tenantId !== previousSnapshot.tenant.id) {
    throw new Error("Assignment creation mutation cannot hydrate a cross-tenant assignment.");
  }

  const classroom = previousSnapshot.classrooms.find((candidate) =>
    candidate.id === result.assignment.classroomId
  );

  if (!classroom) {
    throw new Error("Assignment creation mutation cannot hydrate a missing classroom.");
  }

  if (
    result.assignment.organizationUnitId &&
    classroom.organizationUnitId &&
    result.assignment.organizationUnitId !== classroom.organizationUnitId
  ) {
    throw new Error("Assignment creation mutation cannot hydrate a cross-organization assignment.");
  }

  return {
    assignment: result.assignment,
    blockers: result.blockers,
    snapshot: {
      ...previousSnapshot,
      assignments: [
        result.assignment,
        ...previousSnapshot.assignments.filter((assignment) =>
          assignment.id !== result.assignment.id
        )
      ]
    },
    status: result.status,
    warnings: result.warnings
  };
}
