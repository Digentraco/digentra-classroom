import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type {
  ApprovalStatus,
  Assignment,
  AssignmentDeliveryReadiness,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision,
  PolicyViolation,
  UpdateAssignmentDeliveryInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpdateAssignmentDeliveryInput } from "./enterpriseLearningValidation";
import type { PolicyContext } from "./enterprisePolicyDecision";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

type ResourceGovernance = NonNullable<GeneratedResource["governance"]>;

export interface ApplyAssignmentDeliveryActionInput {
  assignment: Assignment;
  input: UpdateAssignmentDeliveryInput;
  now: string;
  snapshot: EnterpriseSnapshot;
}

export interface AssignmentDeliveryActionApplication {
  assignment: Assignment;
  auditAction: Extract<AuditAction, "assignment.delivery.updated" | "assignment.reminder.sent">;
  deliveryStatus: Assignment["deliveryStatus"];
  snapshot: EnterpriseSnapshot;
  studentVisible: boolean;
}

export interface AssignmentDeliveryPolicyPreflightDependencies<Actor> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertOperationalPolicyGateClear: (
    snapshot: EnterpriseSnapshot,
    input: {
      actions: PolicyAction[];
      entityId?: string;
      entityType?: PolicyViolation["entityType"];
      label: string;
    }
  ) => PolicyViolation[];
  assertPolicyAllowed: (decision: PolicyDecision) => void;
}

export interface AssignmentDeliveryPolicyPreflightResult {
  policyDecision?: PolicyDecision;
  policyGateViolations: PolicyViolation[];
}

export interface AssignmentDeliveryWorkflowActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface AssignmentDeliveryWorkflowDependencies<
  Actor extends AssignmentDeliveryWorkflowActor
> extends AssignmentDeliveryPolicyPreflightDependencies<Actor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistAssignmentDeliveryMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function resourceSafetyStatusForPolicy(
  resource: GeneratedResource | undefined
): ResourceGovernance["status"] {
  return resource?.governance?.status ?? "needs_review";
}

export function resourceSafetyRiskForPolicy(
  resource: GeneratedResource | undefined
): ResourceGovernance["riskLevel"] {
  return resource?.governance?.riskLevel ?? "medium";
}

export function resourceSafetyReviewFlags(resource: GeneratedResource | undefined): string[] {
  if (!resource?.governance) {
    return ["AI safety evaluation missing; curriculum review must verify suitability."];
  }

  const prefix =
    resource.governance.status === "blocked"
      ? "AI safety blocked"
      : resource.governance.status === "needs_review"
        ? "AI safety review"
        : "AI safety cleared";
  const flags = resource.governance.flags.map((flag) => `${prefix}: ${flag.message}`);

  return flags.length
    ? flags
    : [`${prefix}: ${resource.governance.riskLevel} risk.`];
}

export function resourceSafetyGateForDelivery(
  resource: GeneratedResource | undefined,
  approvalStatus?: ApprovalStatus
): {
  blockers: string[];
  warnings: string[];
  recommendedActions: string[];
} {
  if (!resource) {
    return {
      blockers: [],
      warnings: [],
      recommendedActions: []
    };
  }

  if (!resource.governance) {
    return {
      blockers:
        approvalStatus === "approved"
          ? []
          : ["AI safety evaluation is missing; curriculum review is required before delivery."],
      warnings: ["Resource has no AI safety provenance metadata."],
      recommendedActions: ["Submit the resource for curriculum review before student delivery."]
    };
  }

  if (resource.governance.status === "blocked") {
    return {
      blockers: [
        `AI safety blocked this resource: ${
          resource.governance.flags[0]?.message ?? "administrator review is required."
        }`
      ],
      warnings: [],
      recommendedActions: ["Revise the source prompt or create a safer replacement resource."]
    };
  }

  if (resource.governance.status === "needs_review" && approvalStatus !== "approved") {
    return {
      blockers: ["AI safety review is required before this resource can be delivered."],
      warnings: resource.governance.flags.map((flag) => flag.message),
      recommendedActions: ["Submit the resource for approval and wait for curriculum review."]
    };
  }

  return {
    blockers: [],
    warnings:
      resource.governance.status === "needs_review"
        ? ["AI safety flags were reviewed through the approval workflow."]
        : [],
    recommendedActions: []
  };
}

export function computeAssignmentDeliveryReadiness(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  currentTimeMs = Date.now()
): AssignmentDeliveryReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const recommendedActions: string[] = [];
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const resourceReady = Boolean(assignment.resource);
  const safetyGate = resourceSafetyGateForDelivery(
    assignment.resource,
    assignment.approvalStatus
  );
  const approvalReady =
    !snapshot.securityPolicy.requireApprovalBeforeSharing ||
    assignment.approvalStatus === "approved";
  const connectedIntegration = snapshot.integrations.find(
    (integration) => integration.status === "connected"
  );
  const lmsReady = assignment.lmsSyncStatus === "synced" || Boolean(connectedIntegration);
  const dueTime = new Date(assignment.dueAt).getTime();
  const dueDateReady = Number.isFinite(dueTime) && dueTime >= currentTimeMs;
  const deliveredAtMs = assignment.deliveredAt ? new Date(assignment.deliveredAt).getTime() : NaN;
  const studentDeliveryRequested = Boolean(
    assignment.studentVisible || assignment.deliveryStatus === "delivered"
  );
  const persistedStudentDelivery = Boolean(
    (assignment.studentVisible || assignment.deliveryStatus === "delivered") &&
      Number.isFinite(deliveredAtMs) &&
      deliveredAtMs < currentTimeMs
  );

  if (!classroom) {
    blockers.push("Classroom is missing.");
  }

  if (!resourceReady) {
    blockers.push("Attach a generated resource before delivery.");
    recommendedActions.push("Open the assignment draft and attach a classroom-ready resource.");
  }

  blockers.push(...safetyGate.blockers);
  warnings.push(...safetyGate.warnings);
  recommendedActions.push(...safetyGate.recommendedActions);

  if (!approvalReady) {
    blockers.push("Approved curriculum review is required before students can see this assignment.");
    recommendedActions.push("Submit or approve the resource before publishing.");
  }

  if (!snapshot.securityPolicy.allowStudentSelfAccess) {
    blockers.push("Student self-access is disabled for this tenant.");
    recommendedActions.push("Enable student access in tenant security policy or deliver through LMS only.");
  }

  if (!persistedStudentDelivery && !dueDateReady) {
    blockers.push("Due date must be in the future before publishing.");
    recommendedActions.push("Set a future due date.");
  }

  if (!lmsReady) {
    warnings.push("LMS is not connected or synced.");
    recommendedActions.push("Connect or sync an LMS integration before classroom handoff.");
  }

  const studentVisible = Boolean(
    !blockers.length &&
      studentDeliveryRequested
  );
  const status =
    assignment.status === "closed" || assignment.deliveryStatus === "closed"
      ? "closed"
      : blockers.length
        ? assignment.deliveryStatus === "delivered"
          ? "blocked"
          : "not_ready"
        : studentVisible
          ? "delivered"
          : "ready";

  return {
    status,
    studentVisible,
    resourceReady,
    approvalReady,
    lmsReady,
    dueDateReady,
    blockers,
    warnings,
    recommendedActions: Array.from(new Set(recommendedActions)).slice(0, 5)
  };
}

export async function runAssignmentDeliveryPolicyPreflight<Actor>(input: {
  action: UpdateAssignmentDeliveryInput["action"];
  actor: Actor;
  assignment: Assignment;
  dependencies: AssignmentDeliveryPolicyPreflightDependencies<Actor>;
  snapshot: EnterpriseSnapshot;
}): Promise<AssignmentDeliveryPolicyPreflightResult> {
  if (input.action !== "publish") {
    return {
      policyGateViolations: []
    };
  }

  const classroom = input.snapshot.classrooms.find(
    (item) => item.id === input.assignment.classroomId
  );
  const policyDecision = await input.dependencies.applyPolicyDecision(
    "assignment.deliver",
    input.actor,
    {
      entityType: "assignment",
      entityId: input.assignment.id,
      organizationUnitId: classroom?.organizationUnitId,
      classroomId: input.assignment.classroomId,
      resourceId: input.assignment.resource?.id,
      approvalStatus: input.assignment.approvalStatus,
      resourceSafetyStatus: resourceSafetyStatusForPolicy(input.assignment.resource),
      resourceSafetyRiskLevel: resourceSafetyRiskForPolicy(input.assignment.resource),
      hasResource: Boolean(input.assignment.resource)
    }
  );

  input.dependencies.assertPolicyAllowed(policyDecision);

  return {
    policyDecision,
    policyGateViolations: input.dependencies.assertOperationalPolicyGateClear(input.snapshot, {
      label: "assignment delivery",
      actions: ["assignment.deliver"],
      entityType: "assignment",
      entityId: input.assignment.id
    })
  };
}

export function assertAssignmentDeliveryActionAllowed(input: {
  action: UpdateAssignmentDeliveryInput["action"];
  assignment: Assignment;
  readiness: AssignmentDeliveryReadiness;
}): void {
  if (input.action === "publish" && input.readiness.blockers.length) {
    throw new EnterpriseRepositoryError(
      409,
      `Assignment is not ready for student delivery: ${input.readiness.blockers.join(" ")}`
    );
  }

  if (input.action === "remind" && !input.assignment.studentVisible) {
    throw new EnterpriseRepositoryError(
      409,
      "Assignment must be delivered before reminders can be sent."
    );
  }
}

export function applyAssignmentDeliveryAction(
  input: ApplyAssignmentDeliveryActionInput
): AssignmentDeliveryActionApplication {
  const deliveryState = assignmentDeliveryStateForAction({
    action: input.input.action,
    assignment: input.assignment,
    now: input.now
  });
  let updatedAssignment: Assignment | undefined;
  const assignments = input.snapshot.assignments.map((item) => {
    if (item.id !== input.input.assignmentId) {
      return item;
    }

    const nextAssignment = {
      ...item,
      status: deliveryState.status,
      deliveryStatus: deliveryState.deliveryStatus,
      studentVisible: deliveryState.studentVisible,
      deliveredAt: deliveryState.deliveredAt,
      closedAt: deliveryState.closedAt,
      lastReminderAt: deliveryState.lastReminderAt,
      deliveryNote: input.input.note?.trim() || item.deliveryNote
    } as Assignment;
    const nextReadiness = computeAssignmentDeliveryReadiness(
      {
        ...input.snapshot,
        assignments: input.snapshot.assignments
      },
      nextAssignment
    );

    updatedAssignment = {
      ...nextAssignment,
      deliveryReadiness:
        input.input.action === "close"
          ? {
              ...nextReadiness,
              status: "closed" as const,
              studentVisible: false
            }
          : nextReadiness,
      deliveryStatus:
        input.input.action === "close"
          ? "closed"
          : input.input.action === "publish"
            ? "delivered"
            : nextReadiness.status,
      studentVisible: input.input.action === "close" ? false : nextReadiness.studentVisible
    };

    return updatedAssignment;
  });

  const assignment = updatedAssignment ?? input.assignment;

  return {
    assignment,
    auditAction:
      input.input.action === "remind" ? "assignment.reminder.sent" : "assignment.delivery.updated",
    deliveryStatus: deliveryState.deliveryStatus,
    snapshot: {
      ...input.snapshot,
      assignments
    },
    studentVisible: deliveryState.studentVisible
  };
}

export function assignmentDeliveryAuditMetadata(input: {
  action: UpdateAssignmentDeliveryInput["action"];
  complianceGateViolationIds: string[];
  deliveryStatus: Assignment["deliveryStatus"];
  note?: string;
  policyDecisionId?: string;
  studentVisible: boolean;
}): Record<string, boolean | null | string> {
  return {
    action: input.action,
    deliveryStatus: input.deliveryStatus,
    studentVisible: input.studentVisible,
    note: input.note?.trim() || null,
    policyDecisionId: input.policyDecisionId || null,
    complianceGateViolationIds: input.complianceGateViolationIds.join(",")
  };
}

function shouldUsePostgresAuthoritativeAssignmentDeliveryPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAssignmentDeliveryPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAssignmentDeliveryMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAssignmentDeliveryPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAssignmentDeliveryMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative assignment delivery update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runAssignmentDeliveryUpdateWorkflow<
  Actor extends AssignmentDeliveryWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AssignmentDeliveryWorkflowDependencies<Actor>;
  request: UpdateAssignmentDeliveryInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateAssignmentDeliveryInput(input.request);
  const usePostgresAuthoritativePersistence = assertAssignmentDeliveryPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistAssignmentDeliveryMutationToPostgres:
      input.dependencies.persistAssignmentDeliveryMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const source = resolveAssignmentDeliverySource({
    actor: input.actor,
    assertTenantScoped: input.dependencies.assertTenantScoped,
    request,
    snapshot: baselineSnapshot
  });
  const { policyDecision, policyGateViolations } =
    await runAssignmentDeliveryPolicyPreflight({
      action: request.action,
      actor: input.actor,
      assignment: source.assignment,
      dependencies: input.dependencies,
      snapshot: baselineSnapshot
    });

  assertAssignmentDeliveryActionAllowed({
    action: request.action,
    assignment: source.assignment,
    readiness: source.readiness
  });

  const now = new Date().toISOString();
  if (usePostgresAuthoritativePersistence) {
    const deliveryAction = applyAssignmentDeliveryAction({
      assignment: source.assignment,
      input: request,
      now,
      snapshot: baselineSnapshot
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        deliveryAction.auditAction,
        "assignment",
        request.assignmentId,
        assignmentDeliveryAuditMetadata({
          action: request.action,
          complianceGateViolationIds: policyGateViolations.map((violation) => violation.id),
          deliveryStatus: deliveryAction.deliveryStatus,
          note: request.note,
          policyDecisionId: policyDecision?.id,
          studentVisible: deliveryAction.studentVisible
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistAssignmentDeliveryMutationToPostgres!({
        auditLog,
        snapshot: deliveryAction.snapshot
      });
    const persistedAssignment = persistedSnapshot.assignments.find(
      (item) => item.id === request.assignmentId
    );

    if (!persistedAssignment) {
      throw new EnterpriseRepositoryError(500, "Assignment delivery update was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedAssignment.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          integrations: input.baseSnapshot.integrations,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    const liveSource = resolveAssignmentDeliverySource({
      actor: input.actor,
      assertTenantScoped: input.dependencies.assertTenantScoped,
      request,
      snapshot: liveSnapshot
    });
    const livePolicyGateViolations =
      request.action === "publish"
        ? input.dependencies.assertOperationalPolicyGateClear(liveSnapshot, {
            label: "assignment delivery",
            actions: ["assignment.deliver"],
            entityType: "assignment",
            entityId: liveSource.assignment.id
          })
        : policyGateViolations;

    assertAssignmentDeliveryActionAllowed({
      action: request.action,
      assignment: liveSource.assignment,
      readiness: liveSource.readiness
    });

    const deliveryAction = applyAssignmentDeliveryAction({
      assignment: liveSource.assignment,
      input: request,
      now,
      snapshot: liveSnapshot
    });

    return {
      ...stateToUpdate,
      snapshot: deliveryAction.snapshot,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          deliveryAction.auditAction,
          "assignment",
          request.assignmentId,
          assignmentDeliveryAuditMetadata({
            action: request.action,
            complianceGateViolationIds: livePolicyGateViolations.map((violation) => violation.id),
            deliveryStatus: deliveryAction.deliveryStatus,
            note: request.note,
            policyDecisionId: policyDecision?.id,
            studentVisible: deliveryAction.studentVisible
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function assignmentDeliveryStateForAction(input: {
  action: UpdateAssignmentDeliveryInput["action"];
  assignment: Assignment;
  now: string;
}): Pick<
  Assignment,
  "closedAt" | "deliveredAt" | "deliveryStatus" | "lastReminderAt" | "status" | "studentVisible"
> {
  if (input.action === "publish") {
    return {
      closedAt: input.assignment.closedAt,
      deliveredAt: input.assignment.deliveredAt ?? input.now,
      deliveryStatus: "delivered",
      lastReminderAt: input.assignment.lastReminderAt,
      status: input.assignment.status === "draft" ? "assigned" : input.assignment.status,
      studentVisible: true
    };
  }

  if (input.action === "close") {
    return {
      closedAt: input.now,
      deliveredAt: input.assignment.deliveredAt,
      deliveryStatus: "closed",
      lastReminderAt: input.assignment.lastReminderAt,
      status: "closed",
      studentVisible: false
    };
  }

  return {
    closedAt: input.assignment.closedAt,
    deliveredAt: input.assignment.deliveredAt,
    deliveryStatus: input.assignment.deliveryStatus,
    lastReminderAt: input.now,
    status: input.assignment.status,
    studentVisible: input.assignment.studentVisible
  };
}

function resolveAssignmentDeliverySource<Actor extends AssignmentDeliveryWorkflowActor>(input: {
  actor: Actor;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  request: UpdateAssignmentDeliveryInput;
  snapshot: EnterpriseSnapshot;
}): { assignment: Assignment; readiness: AssignmentDeliveryReadiness } {
  const assignment = input.snapshot.assignments.find(
    (item) => item.id === input.request.assignmentId
  );

  if (!assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  input.assertTenantScoped(input.actor, assignment.tenantId);

  return {
    assignment,
    readiness: computeAssignmentDeliveryReadiness(input.snapshot, assignment)
  };
}
