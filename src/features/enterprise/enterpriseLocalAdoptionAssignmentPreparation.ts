import {
  buildLocalAdoptionAssignmentResource,
  buildLocalAssignmentReadiness
} from "./enterpriseLocalAssignmentReadiness";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import type {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalAdoptionAssignmentPreparationInput {
  assignmentsToPrepare: Assignment[];
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  note: string;
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAdoptionAssignmentPreparationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalAdoptionAssignmentPreparation({
  assignmentsToPrepare,
  snapshot,
  auditLog,
  note,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalAdoptionAssignmentPreparationInput): RunLocalAdoptionAssignmentPreparationResult {
  if (!assignmentsToPrepare.length) {
    return {
      snapshot,
      auditLog
    };
  }

  const prepareIds = new Set(assignmentsToPrepare.map((assignment) => assignment.id));
  const nowMs = new Date(now).getTime();
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    assignments: snapshot.assignments.map((assignment) => {
      if (!prepareIds.has(assignment.id)) {
        return assignment;
      }

      const nextAssignment = {
        ...assignment,
        resource: assignment.resource ?? buildLocalAdoptionAssignmentResource(snapshot, assignment, now),
        approvalStatus: "approved" as const,
        deliveryStatus: assignment.deliveryStatus === "not_ready" ? "ready" as const : assignment.deliveryStatus
      };
      const deliveryReadiness = buildLocalAssignmentReadiness(snapshot, nextAssignment, nowMs);

      return {
        ...nextAssignment,
        deliveryReadiness,
        deliveryStatus: deliveryReadiness.status === "not_ready" ? "ready" as const : deliveryReadiness.status,
        studentVisible: deliveryReadiness.studentVisible
      };
    })
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      ...assignmentsToPrepare.map((assignment) =>
        createAuditLogEntry("assignment.adoption_prepared", "assignment", assignment.id, {
          approvalStatus: "approved",
          resourceId: assignment.resource?.id ?? `${assignment.id}_adoption_resource`,
          note
        })
      ),
      ...auditLog
    ]
  };
}
