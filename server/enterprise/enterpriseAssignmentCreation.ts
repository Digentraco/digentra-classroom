import { randomUUID } from "crypto";
import type {
  ApprovalRequest,
  Assignment,
  AssignmentDeliveryReadiness,
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  CreateAssignmentInput,
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { PolicyContext } from "./enterprisePolicyDecision";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface DirectAssignmentCreationActor {
  tenantId: string;
}

export interface DirectAssignmentCreationWorkflowDependencies<
  Actor extends DirectAssignmentCreationActor
> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertPolicyAllowed: (decision: PolicyDecision) => void;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  assignmentIdFactory?: () => string;
  computeAssignmentDeliveryReadiness: (
    snapshot: EnterpriseSnapshot,
    assignment: Assignment
  ) => AssignmentDeliveryReadiness;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  resourceSafetyRiskForPolicy: (
    resource: CreateAssignmentInput["resource"]
  ) => PolicyContext["resourceSafetyRiskLevel"];
  resourceSafetyStatusForPolicy: (
    resource: CreateAssignmentInput["resource"]
  ) => PolicyContext["resourceSafetyStatus"];
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface DirectAssignmentCreationArtifacts {
  assignment: Assignment;
  assignmentId: string;
}

export function buildDirectAssignmentCreationArtifacts(input: {
  actor: DirectAssignmentCreationActor;
  approval?: ApprovalRequest;
  assignmentIdFactory?: () => string;
  classroom: ClassroomGroup;
  deliveryReadinessFactory: (assignment: Assignment) => AssignmentDeliveryReadiness;
  policyDecisionId: string;
  request: CreateAssignmentInput;
}): DirectAssignmentCreationArtifacts {
  const assignmentId = input.assignmentIdFactory?.() ?? defaultDirectAssignmentId();
  const assignment: Assignment = {
    id: assignmentId,
    tenantId: input.actor.tenantId,
    title: input.request.title,
    classroomId: input.request.classroomId,
    resourceType: input.request.resourceType,
    dueAt: input.request.dueAt,
    status: "assigned",
    deliveryStatus: "ready",
    studentVisible: false,
    deliveryReadiness: {
      status: "ready",
      studentVisible: false,
      resourceReady: Boolean(input.request.resource),
      approvalReady: input.approval?.status === "approved",
      lmsReady: false,
      dueDateReady: true,
      blockers: [],
      warnings: [],
      recommendedActions: []
    },
    studentCompletionRate: 0,
    organizationUnitId: input.classroom.organizationUnitId,
    approvalId: input.approval?.id,
    approvalStatus: input.approval?.status,
    policyDecisionId: input.policyDecisionId,
    resource: input.request.resource
  };
  const deliveryReadiness = input.deliveryReadinessFactory(assignment);

  return {
    assignmentId,
    assignment: {
      ...assignment,
      deliveryStatus: deliveryReadiness.status === "delivered" ? "ready" : deliveryReadiness.status,
      studentVisible: false,
      deliveryReadiness
    }
  };
}

export function applyDirectAssignmentCreationSnapshotPatch(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment
): EnterpriseSnapshot {
  return {
    ...snapshot,
    assignments: [assignment, ...snapshot.assignments]
  };
}

export function directAssignmentCreatedAuditMetadata(input: {
  approval?: ApprovalRequest;
  assignment: Assignment;
  request: CreateAssignmentInput;
}): Record<string, null | string> {
  return {
    approvalId: input.approval?.id || null,
    classroomId: input.request.classroomId,
    deliveryStatus: input.assignment.deliveryStatus,
    policyDecisionId: input.assignment.policyDecisionId ?? null,
    resourceId: input.request.resource.id,
    resourceType: input.request.resourceType
  };
}

export async function runDirectAssignmentCreationWorkflow<
  Actor extends DirectAssignmentCreationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DirectAssignmentCreationWorkflowDependencies<Actor>;
  request: CreateAssignmentInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const classroom = baselineSnapshot.classrooms.find(
    (item) => item.id === input.request.classroomId
  );

  if (!classroom) {
    throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, classroom.tenantId);
  const approval = input.request.approvalId
    ? baselineSnapshot.approvals.find((item) => item.id === input.request.approvalId)
    : baselineSnapshot.approvals.find(
        (item) => item.resource?.id === input.request.resource.id && item.status === "approved"
      );

  if (input.request.approvalId && !approval) {
    throw new EnterpriseRepositoryError(404, "Assignment approval request was not found.");
  }

  if (approval) {
    input.dependencies.assertTenantScoped(input.actor, approval.tenantId);
  }

  const decision = await input.dependencies.applyPolicyDecision("assignment.create", input.actor, {
    entityType: "classroom",
    entityId: classroom.id,
    organizationUnitId: classroom.organizationUnitId,
    classroomId: classroom.id,
    resourceId: input.request.resource.id,
    resourceSafetyStatus: input.dependencies.resourceSafetyStatusForPolicy(input.request.resource),
    resourceSafetyRiskLevel: input.dependencies.resourceSafetyRiskForPolicy(input.request.resource),
    approvalStatus: approval?.status
  });
  input.dependencies.assertPolicyAllowed(decision);

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          approvals: input.baseSnapshot.approvals,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          integrations: input.baseSnapshot.integrations,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    const latestClassroom = liveSnapshot.classrooms.find(
      (item) => item.id === input.request.classroomId
    );

    if (!latestClassroom) {
      throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, latestClassroom.tenantId);

    const latestApproval = input.request.approvalId
      ? liveSnapshot.approvals.find((item) => item.id === input.request.approvalId)
      : liveSnapshot.approvals.find(
          (item) =>
            item.resource?.id === input.request.resource.id && item.status === "approved"
        );

    if (input.request.approvalId && !latestApproval) {
      throw new EnterpriseRepositoryError(404, "Assignment approval request was not found.");
    }

    if (latestApproval) {
      input.dependencies.assertTenantScoped(input.actor, latestApproval.tenantId);
    }

    const { assignment } = buildDirectAssignmentCreationArtifacts({
      actor: input.actor,
      approval: latestApproval,
      assignmentIdFactory: input.dependencies.assignmentIdFactory,
      classroom: latestClassroom,
      deliveryReadinessFactory: (pendingAssignment) =>
        input.dependencies.computeAssignmentDeliveryReadiness(
          liveSnapshot,
          pendingAssignment
        ),
      policyDecisionId: decision.id,
      request: input.request
    });

    return {
      ...stateToUpdate,
      snapshot: applyDirectAssignmentCreationSnapshotPatch(
        liveSnapshot,
        assignment
      ),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.created",
          "assignment",
          assignment.id,
          directAssignmentCreatedAuditMetadata({
            approval: latestApproval,
            assignment,
            request: input.request
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function defaultDirectAssignmentId(): string {
  return `assign_${Date.now()}_${randomUUID().slice(0, 8)}`;
}
