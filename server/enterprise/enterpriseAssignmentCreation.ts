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
import {
  validateCreateAssignmentInput,
  validateLearningWorkflowActor,
  type LearningWorkflowActorContext
} from "./enterpriseLearningValidation";
import type { PolicyContext } from "./enterprisePolicyDecision";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export type DirectAssignmentCreationActor = LearningWorkflowActorContext;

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
  persistAssignmentCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeAssignmentCreationPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAssignmentCreationPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAssignmentCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAssignmentCreationPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAssignmentCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateDirectAssignmentCreationActor<Actor extends DirectAssignmentCreationActor>(
  actor: Actor
): Actor {
  const validated = validateLearningWorkflowActor(
    actor,
    "Enterprise assignment creation actor is invalid"
  );

  return {
    ...actor,
    id: validated.id,
    roles: validated.roles,
    tenantId: validated.tenantId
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
  const request = validateCreateAssignmentInput(input.request);
  const actor = validateDirectAssignmentCreationActor(input.actor);
  const usePostgresAuthoritativePersistence = assertAssignmentCreationPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistAssignmentCreationToPostgres: input.dependencies.persistAssignmentCreationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const classroom = baselineSnapshot.classrooms.find(
    (item) => item.id === request.classroomId
  );

  if (!classroom) {
    throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
  }

  input.dependencies.assertTenantScoped(actor, classroom.tenantId);
  const approval = request.approvalId
    ? baselineSnapshot.approvals.find((item) => item.id === request.approvalId)
    : baselineSnapshot.approvals.find(
        (item) => item.resource?.id === request.resource.id && item.status === "approved"
      );

  if (request.approvalId && !approval) {
    throw new EnterpriseRepositoryError(404, "Assignment approval request was not found.");
  }

  if (approval) {
    input.dependencies.assertTenantScoped(actor, approval.tenantId);
  }

  const decision = await input.dependencies.applyPolicyDecision("assignment.create", actor, {
    entityType: "classroom",
    entityId: classroom.id,
    organizationUnitId: classroom.organizationUnitId,
    classroomId: classroom.id,
    resourceId: request.resource.id,
    resourceSafetyStatus: input.dependencies.resourceSafetyStatusForPolicy(request.resource),
    resourceSafetyRiskLevel: input.dependencies.resourceSafetyRiskForPolicy(request.resource),
    approvalStatus: approval?.status
  });
  input.dependencies.assertPolicyAllowed(decision);

  if (usePostgresAuthoritativePersistence) {
    const { assignment } = buildDirectAssignmentCreationArtifacts({
      actor,
      approval,
      assignmentIdFactory: input.dependencies.assignmentIdFactory,
      classroom,
      deliveryReadinessFactory: (pendingAssignment) =>
        input.dependencies.computeAssignmentDeliveryReadiness(
          baselineSnapshot,
          pendingAssignment
        ),
      policyDecisionId: decision.id,
      request
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "assignment.created",
        "assignment",
        assignment.id,
        directAssignmentCreatedAuditMetadata({
          approval,
          assignment,
          request
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistAssignmentCreationToPostgres!({
        auditLog,
        snapshot: applyDirectAssignmentCreationSnapshotPatch(
          baselineSnapshot,
          assignment
        )
      });
    const persistedAssignment = persistedSnapshot.assignments.find(
      (item) => item.id === assignment.id
    );

    if (!persistedAssignment) {
      throw new EnterpriseRepositoryError(500, "Assignment creation was not persisted.");
    }

    input.dependencies.assertTenantScoped(actor, persistedAssignment.tenantId);

    return persistedSnapshot;
  }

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
      (item) => item.id === request.classroomId
    );

    if (!latestClassroom) {
      throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
    }

    input.dependencies.assertTenantScoped(actor, latestClassroom.tenantId);

    const latestApproval = request.approvalId
      ? liveSnapshot.approvals.find((item) => item.id === request.approvalId)
      : liveSnapshot.approvals.find(
          (item) =>
            item.resource?.id === request.resource.id && item.status === "approved"
        );

    if (request.approvalId && !latestApproval) {
      throw new EnterpriseRepositoryError(404, "Assignment approval request was not found.");
    }

    if (latestApproval) {
      input.dependencies.assertTenantScoped(actor, latestApproval.tenantId);
    }

    const { assignment } = buildDirectAssignmentCreationArtifacts({
      actor,
      approval: latestApproval,
      assignmentIdFactory: input.dependencies.assignmentIdFactory,
      classroom: latestClassroom,
      deliveryReadinessFactory: (pendingAssignment) =>
        input.dependencies.computeAssignmentDeliveryReadiness(
          liveSnapshot,
          pendingAssignment
        ),
      policyDecisionId: decision.id,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: applyDirectAssignmentCreationSnapshotPatch(
        liveSnapshot,
        assignment
      ),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "assignment.created",
          "assignment",
          assignment.id,
          directAssignmentCreatedAuditMetadata({
            approval: latestApproval,
            assignment,
            request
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
