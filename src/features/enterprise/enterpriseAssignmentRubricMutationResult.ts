import type { AssignmentRubric, EnterpriseSnapshot } from "./types";

export type EnterpriseAssignmentRubricMutationWireResult = {
  assignmentId: string;
  rubric: AssignmentRubric;
  snapshot?: EnterpriseSnapshot;
  standardIds: string[];
};

export type EnterpriseAssignmentRubricMutationResult = {
  assignmentId: string;
  rubric: AssignmentRubric;
  snapshot: EnterpriseSnapshot;
  standardIds: string[];
};

const assignmentRubricAllowedKeys = new Set([
  "assignmentId",
  "createdAt",
  "criteria",
  "id",
  "standardIds",
  "tenantId",
  "title",
  "updatedAt"
]);

const assignmentRubricCriterionAllowedKeys = new Set([
  "description",
  "id",
  "label",
  "maxScore",
  "standardIds"
]);

const sensitiveAssignmentRubricKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveAssignmentRubricKeyPattern.test(key) || hasSensitiveKey(child)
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

function isAssignmentRubricCriterion(value: unknown): boolean {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    Object.keys(value).every((key) => assignmentRubricCriterionAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.label === "string" &&
    typeof value.description === "string" &&
    typeof value.maxScore === "number" &&
    Number.isFinite(value.maxScore) &&
    isStringArray(value.standardIds)
  );
}

function isAssignmentRubric(value: unknown): value is AssignmentRubric {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    Object.keys(value).every((key) => assignmentRubricAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.assignmentId === "string" &&
    typeof value.title === "string" &&
    typeof value.createdAt === "string" &&
    (value.updatedAt === undefined || typeof value.updatedAt === "string") &&
    (value.tenantId === undefined || typeof value.tenantId === "string") &&
    isStringArray(value.standardIds) &&
    Array.isArray(value.criteria) &&
    value.criteria.every(isAssignmentRubricCriterion)
  );
}

export function hydrateEnterpriseAssignmentRubricMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseAssignmentRubricMutationWireResult
): EnterpriseAssignmentRubricMutationResult {
  if (
    !isAssignmentRubric(result.rubric) ||
    typeof result.assignmentId !== "string" ||
    !isStringArray(result.standardIds) ||
    result.rubric.assignmentId !== result.assignmentId
  ) {
    throw new Error("Invalid enterprise assignment rubric mutation result.");
  }

  if (isEnterpriseSnapshot(result.snapshot)) {
    return {
      assignmentId: result.assignmentId,
      rubric: result.rubric,
      snapshot: result.snapshot,
      standardIds: result.standardIds
    };
  }

  const existingAssignment = previousSnapshot.assignments.find(
    (candidate) => candidate.id === result.assignmentId
  );

  if (!existingAssignment) {
    throw new Error("Assignment rubric mutation cannot hydrate a missing assignment.");
  }

  return {
    assignmentId: result.assignmentId,
    rubric: result.rubric,
    snapshot: {
      ...previousSnapshot,
      assignments: previousSnapshot.assignments.map((assignment) =>
        assignment.id === result.assignmentId
          ? {
              ...assignment,
              rubric: result.rubric,
              standardIds: result.standardIds
            }
          : assignment
      )
    },
    standardIds: result.standardIds
  };
}
