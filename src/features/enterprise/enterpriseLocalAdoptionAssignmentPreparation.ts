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

const LOCAL_ADOPTION_ASSIGNMENT_DUE_EXTENSION_MS = 7 * 24 * 60 * 60 * 1000;

function localAdoptionDueAt(input: { assignment: Pick<Assignment, "dueAt">; nowMs: number }): string {
  const dueAtMs = new Date(input.assignment.dueAt).getTime();

  if (Number.isFinite(dueAtMs) && dueAtMs >= input.nowMs) {
    return input.assignment.dueAt;
  }

  return new Date(input.nowMs + LOCAL_ADOPTION_ASSIGNMENT_DUE_EXTENSION_MS).toISOString();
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
        dueAt: localAdoptionDueAt({ assignment, nowMs }),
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
          dueAt: localAdoptionDueAt({ assignment, nowMs }),
          resourceId: assignment.resource?.id ?? `${assignment.id}_adoption_resource`,
          note
        })
      ),
      ...auditLog
    ]
  };
}
