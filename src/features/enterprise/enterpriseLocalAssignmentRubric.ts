import { EnterpriseApiError } from "./enterpriseApiErrors";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AssignmentRubric,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpsertAssignmentRubricInput
} from "./types";

export interface RunLocalAssignmentRubricUpsertInput {
  input: UpsertAssignmentRubricInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  rubricId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAssignmentRubricUpsertResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  rubric: AssignmentRubric;
}

export function runLocalAssignmentRubricUpsert({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  rubricId,
  createAuditLogEntry
}: RunLocalAssignmentRubricUpsertInput): RunLocalAssignmentRubricUpsertResult {
  const assignment = snapshot.assignments.find((item) => item.id === input.assignmentId);

  if (!assignment) {
    throw new EnterpriseApiError("Assignment was not found.");
  }

  const knownStandardIds = new Set(snapshot.curriculumStandards.map((standard) => standard.id));
  const standardIds = Array.from(
    new Set([
      ...input.standardIds,
      ...input.criteria.flatMap((criterion) => criterion.standardIds)
    ])
  );
  const unknownStandardIds = standardIds.filter((id) => !knownStandardIds.has(id));

  if (unknownStandardIds.length) {
    throw new EnterpriseApiError(`Unknown curriculum standard id(s): ${unknownStandardIds.join(", ")}`);
  }

  const rubric: AssignmentRubric = {
    id: assignment.rubric?.id ?? rubricId ?? `local_rubric_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    assignmentId: assignment.id,
    title: input.title.trim(),
    standardIds,
    createdAt: assignment.rubric?.createdAt ?? now,
    updatedAt: now,
    criteria: input.criteria.map((criterion, index) => ({
      id: criterion.id?.trim() || `local_crit_${Date.now()}_${index}`,
      label: criterion.label.trim(),
      description: criterion.description.trim(),
      maxScore: Math.max(1, Math.round(criterion.maxScore)),
      standardIds: Array.from(new Set(criterion.standardIds))
    }))
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    assignments: snapshot.assignments.map((item) =>
      item.id === assignment.id
        ? {
            ...item,
            rubric,
            standardIds
          }
        : item
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("assignment.rubric.updated", "assignment", assignment.id, {
        rubricId: rubric.id,
        criteria: rubric.criteria.length,
        standards: rubric.standardIds.length
      }),
      ...auditLog
    ],
    rubric
  };
}
