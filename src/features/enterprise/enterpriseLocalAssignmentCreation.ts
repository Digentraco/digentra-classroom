import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import {
  Assignment,
  AuditLogEntry,
  CreateAssignmentInput,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalAssignmentCreationInput {
  input: CreateAssignmentInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  assignmentId?: string;
  currentTimeMs?: number;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAssignmentCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  assignment: Assignment;
}

export function runLocalAssignmentCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  assignmentId = `local_assign_${Date.now()}`,
  currentTimeMs = new Date(now).getTime(),
  createAuditLogEntry
}: RunLocalAssignmentCreationInput): RunLocalAssignmentCreationResult {
  const classroom = snapshot.classrooms.find((item) => item.id === input.classroomId);
  const approval = input.approvalId
    ? snapshot.approvals.find((item) => item.id === input.approvalId)
    : snapshot.approvals.find(
        (item) => item.resource?.id === input.resource.id && item.status === "approved"
      );

  if (snapshot.securityPolicy.requireApprovalBeforeSharing && approval?.status !== "approved") {
    throw new EnterpriseApiError(
      "Tenant policy requires approved curriculum review before assigning resources to a classroom."
    );
  }

  const assignment: Assignment = {
    id: assignmentId,
    tenantId: snapshot.tenant.id,
    title: input.title,
    classroomId: input.classroomId,
    resourceType: input.resourceType,
    dueAt: input.dueAt,
    status: "assigned",
    deliveryStatus: "ready",
    studentVisible: false,
    deliveryReadiness: {
      status: "ready",
      studentVisible: false,
      resourceReady: Boolean(input.resource),
      approvalReady: approval?.status === "approved",
      lmsReady: false,
      dueDateReady: true,
      blockers: [],
      warnings: [],
      recommendedActions: []
    },
    studentCompletionRate: 0,
    organizationUnitId: classroom?.organizationUnitId,
    approvalId: approval?.id,
    approvalStatus: approval?.status,
    resource: input.resource
  };
  const deliveryReadiness = buildLocalAssignmentReadiness(snapshot, assignment, currentTimeMs);
  const assignmentWithReadiness: Assignment = {
    ...assignment,
    deliveryStatus: deliveryReadiness.status === "delivered" ? "ready" : deliveryReadiness.status,
    deliveryReadiness,
    studentVisible: false
  };

  return {
    snapshot: {
      ...snapshot,
      assignments: [assignmentWithReadiness, ...snapshot.assignments]
    },
    auditLog: [
      createAuditLogEntry("assignment.created", "assignment", assignmentWithReadiness.id, {
        classroomId: input.classroomId,
        resourceId: input.resource.id,
        resourceType: input.resourceType,
        approvalId: approval?.id || null,
        deliveryStatus: assignmentWithReadiness.deliveryStatus
      }),
      ...auditLog
    ],
    assignment: assignmentWithReadiness
  };
}
