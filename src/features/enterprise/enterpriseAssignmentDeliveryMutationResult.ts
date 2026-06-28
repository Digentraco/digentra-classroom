import type {
  Assignment,
  AssignmentDeliveryReadiness,
  EnterpriseSnapshot
} from "./types";

export type EnterpriseAssignmentDeliveryMutationWireResult = {
  assignment: Assignment;
  blockers: string[];
  deliveryStatus: Assignment["deliveryStatus"];
  snapshot?: EnterpriseSnapshot;
  studentVisible: boolean;
  warnings: string[];
};

export type EnterpriseAssignmentDeliveryMutationResult = {
  assignment: Assignment;
  blockers: string[];
  deliveryStatus: Assignment["deliveryStatus"];
  snapshot: EnterpriseSnapshot;
  studentVisible: boolean;
  warnings: string[];
};

const assignmentDeliveryResultAllowedKeys = new Set([
  "assignment",
  "blockers",
  "deliveryStatus",
  "snapshot",
  "studentVisible",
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

const sensitiveAssignmentDeliveryKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveAssignmentDeliveryKeyPattern.test(key) || hasSensitiveKey(child)
  );
}

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    isRecord(value) &&
    Array.isArray(value.assignments) &&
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

function isAssignmentDeliveryWireResult(
  result: EnterpriseAssignmentDeliveryMutationWireResult
): result is EnterpriseAssignmentDeliveryMutationWireResult {
  return (
    isRecord(result) &&
    Object.keys(result).every((key) => assignmentDeliveryResultAllowedKeys.has(key)) &&
    isAssignment(result.assignment) &&
    isStringArray(result.blockers) &&
    isAssignmentDeliveryStatus(result.deliveryStatus) &&
    typeof result.studentVisible === "boolean" &&
    isStringArray(result.warnings) &&
    result.assignment.deliveryStatus === result.deliveryStatus &&
    result.assignment.studentVisible === result.studentVisible
  );
}

export function hydrateEnterpriseAssignmentDeliveryMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseAssignmentDeliveryMutationWireResult
): EnterpriseAssignmentDeliveryMutationResult {
  if (!isAssignmentDeliveryWireResult(result)) {
    throw new Error("Invalid enterprise assignment delivery mutation result.");
  }

  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      assignment: result.assignment,
      blockers: result.blockers,
      deliveryStatus: result.deliveryStatus,
      snapshot: result.snapshot,
      studentVisible: result.studentVisible,
      warnings: result.warnings
    };
  }

  const existingAssignment = previousSnapshot.assignments.find((candidate) =>
    candidate.id === result.assignment.id
  );

  if (!existingAssignment) {
    throw new Error("Assignment delivery mutation cannot hydrate a missing assignment.");
  }

  return {
    assignment: result.assignment,
    blockers: result.blockers,
    deliveryStatus: result.deliveryStatus,
    snapshot: {
      ...previousSnapshot,
      assignments: previousSnapshot.assignments.map((assignment) =>
        assignment.id === result.assignment.id ? result.assignment : assignment
      )
    },
    studentVisible: result.studentVisible,
    warnings: result.warnings
  };
}
