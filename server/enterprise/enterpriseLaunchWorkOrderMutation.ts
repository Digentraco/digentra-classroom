import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  LaunchWorkOrderAssignmentEvent,
  LaunchWorkOrderEscalationEvent,
  PolicyViolation,
  TeacherSeat,
  UpdateLaunchWorkOrderInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  canManageAllLaunchWorkOrders,
  organizationScopeIds,
  type LaunchWorkOrderScopeActor
} from "./enterpriseLaunchWorkOrderScope";
import { validateUpdateLaunchWorkOrderInput } from "./enterpriseLaunchWorkOrderValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

export interface LaunchWorkOrderMutationActor extends LaunchWorkOrderScopeActor {
  name: string;
  tenantId: string;
}

interface LaunchWorkOrderTargetOwner {
  id: string;
  name: string;
  organizationUnitId?: string;
  status: TeacherSeat["status"];
}

export interface LaunchWorkOrderMutationPreparation {
  assignmentEvent?: LaunchWorkOrderAssignmentEvent;
  escalationEvent?: LaunchWorkOrderEscalationEvent;
  escalationNotification?: AdminNotification;
  linkedPolicyViolation?: PolicyViolation;
  now: string;
  policyResolutionNote?: string;
  shouldResolvePolicyViolation: boolean;
  targetOwner?: LaunchWorkOrderTargetOwner;
}

export interface ApplyLaunchWorkOrderMutationSnapshotPatchInput {
  actorName: string;
  mutation: UpdateLaunchWorkOrderInput;
  preparation: LaunchWorkOrderMutationPreparation;
  snapshot: EnterpriseSnapshot;
  workOrder: LaunchWorkOrder;
}

export interface ApplyLaunchWorkOrderMutationStatePatchInput {
  actorName: string;
  auditEntries: AuditLogEntry[];
  mutation: UpdateLaunchWorkOrderInput;
  preparation: LaunchWorkOrderMutationPreparation;
  state: EnterpriseStateFile;
  workOrder: LaunchWorkOrder;
}

export interface LaunchWorkOrderUpdateWorkflowDependencies<
  Actor extends LaunchWorkOrderMutationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isLaunchWorkOrderVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    workOrder: LaunchWorkOrder
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  persistLaunchWorkOrderUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeLaunchWorkOrderUpdatePersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLaunchWorkOrderUpdatePersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistLaunchWorkOrderUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLaunchWorkOrderUpdatePersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative launch work-order update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistLaunchWorkOrderUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative launch work-order update persistence is required in production."
    );
  }

  return true;
}

function validateLaunchWorkOrderMutationActor<
  Actor extends LaunchWorkOrderMutationActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise launch work-order update actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertLaunchWorkOrderUpdateSnapshotTenantScoped(input: {
  actor: LaunchWorkOrderMutationActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

export function prepareLaunchWorkOrderMutation(input: {
  actor: LaunchWorkOrderMutationActor;
  mutation: UpdateLaunchWorkOrderInput;
  now?: string;
  snapshot: EnterpriseSnapshot;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderMutationPreparation {
  const linkedPolicyViolation = input.workOrder.sourcePolicyViolationId
    ? input.snapshot.policyViolations.find(
        (violation) => violation.id === input.workOrder.sourcePolicyViolationId
      )
    : undefined;
  const shouldResolvePolicyViolation =
    input.mutation.status === "completed" &&
    Boolean(linkedPolicyViolation) &&
    linkedPolicyViolation?.status !== "resolved";
  const policyResolutionNote = input.mutation.note?.trim();

  if (
    input.mutation.status === "completed" &&
    input.workOrder.sourcePolicyViolationId &&
    !linkedPolicyViolation
  ) {
    throw new EnterpriseRepositoryError(409, "Linked policy violation was not found.");
  }

  if (shouldResolvePolicyViolation && !policyResolutionNote) {
    throw new EnterpriseRepositoryError(
      400,
      "Policy remediation work orders require a completion note before resolving the linked violation."
    );
  }

  const targetOwner = resolveLaunchWorkOrderTargetOwner(input);
  const now = input.now ?? new Date().toISOString();
  const escalationNotification = launchWorkOrderEscalationNotification({
    actor: input.actor,
    mutation: input.mutation,
    now,
    workOrder: input.workOrder
  });
  const assignmentEvent = launchWorkOrderAssignmentEvent({
    actor: input.actor,
    mutation: input.mutation,
    now,
    targetOwner,
    workOrder: input.workOrder
  });
  const escalationEvent = launchWorkOrderEscalationEvent({
    actor: input.actor,
    escalationNotification,
    mutation: input.mutation,
    now,
    workOrder: input.workOrder
  });

  return {
    assignmentEvent,
    escalationEvent,
    escalationNotification,
    linkedPolicyViolation,
    now,
    policyResolutionNote,
    shouldResolvePolicyViolation,
    targetOwner
  };
}

export function applyLaunchWorkOrderMutation(input: {
  assignmentEvent?: LaunchWorkOrderAssignmentEvent;
  escalationEvent?: LaunchWorkOrderEscalationEvent;
  mutation: UpdateLaunchWorkOrderInput;
  now: string;
  targetOwner?: LaunchWorkOrderTargetOwner;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrder {
  return {
    ...input.workOrder,
    status: input.mutation.status ?? input.workOrder.status,
    priority: input.mutation.priority ?? input.workOrder.priority,
    ownerUserId: input.targetOwner?.id ?? input.workOrder.ownerUserId,
    ownerName: input.targetOwner?.name ?? input.workOrder.ownerName,
    dueAt: input.mutation.dueAt ?? input.workOrder.dueAt,
    assignmentHistory: input.assignmentEvent
      ? [input.assignmentEvent, ...(input.workOrder.assignmentHistory ?? [])]
      : input.workOrder.assignmentHistory,
    escalationLevel: input.escalationEvent?.level ?? input.workOrder.escalationLevel,
    escalationHistory: input.escalationEvent
      ? [input.escalationEvent, ...(input.workOrder.escalationHistory ?? [])]
      : input.workOrder.escalationHistory,
    updatedAt: input.now,
    completedAt:
      input.mutation.status === undefined
        ? input.workOrder.completedAt
        : input.mutation.status === "completed"
          ? input.now
          : undefined
  };
}

export function applyLaunchWorkOrderMutationSnapshotPatch(
  input: ApplyLaunchWorkOrderMutationSnapshotPatchInput
): EnterpriseSnapshot {
  const {
    assignmentEvent,
    escalationEvent,
    escalationNotification,
    linkedPolicyViolation,
    now,
    policyResolutionNote,
    shouldResolvePolicyViolation,
    targetOwner
  } = input.preparation;

  return {
    ...input.snapshot,
    policyViolations:
      shouldResolvePolicyViolation && linkedPolicyViolation
        ? input.snapshot.policyViolations.map((violation) =>
            violation.id === linkedPolicyViolation.id
              ? {
                  ...violation,
                  status: "resolved",
                  resolvedAt: now,
                  resolvedBy: input.actorName,
                  resolutionNote: `${policyResolutionNote ?? ""} Remediated through work order ${input.workOrder.id}.`
                }
              : violation
          )
        : input.snapshot.policyViolations,
    launchWorkOrders: input.snapshot.launchWorkOrders.map((item) =>
      item.id === input.mutation.id
        ? applyLaunchWorkOrderMutation({
            assignmentEvent,
            escalationEvent,
            mutation: input.mutation,
            now,
            targetOwner,
            workOrder: item
          })
        : item
    ),
    adminNotifications: escalationNotification
      ? [escalationNotification, ...input.snapshot.adminNotifications]
      : input.snapshot.adminNotifications
  };
}

export function applyLaunchWorkOrderMutationStatePatch(
  input: ApplyLaunchWorkOrderMutationStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyLaunchWorkOrderMutationSnapshotPatch({
      actorName: input.actorName,
      mutation: input.mutation,
      preparation: input.preparation,
      snapshot: input.state.snapshot,
      workOrder: input.workOrder
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function launchWorkOrderUpdatedAuditMetadata(input: {
  mutation: UpdateLaunchWorkOrderInput;
  preparation: LaunchWorkOrderMutationPreparation;
  workOrder: LaunchWorkOrder;
}): Record<string, boolean | null | number | string> {
  return {
    previousStatus: input.workOrder.status,
    status: input.mutation.status ?? input.workOrder.status,
    priority: input.mutation.priority ?? input.workOrder.priority,
    ownerName: input.preparation.targetOwner?.name ?? input.workOrder.ownerName ?? null,
    dueAt: input.mutation.dueAt ?? input.workOrder.dueAt ?? null,
    note: input.mutation.note?.trim() || null,
    escalationNotificationId: input.preparation.escalationNotification?.id ?? null,
    assignmentEventId: input.preparation.assignmentEvent?.id ?? null,
    escalationLevel:
      input.preparation.escalationEvent?.level ?? input.workOrder.escalationLevel ?? 0,
    sourcePolicyViolationId: input.workOrder.sourcePolicyViolationId ?? null,
    policyViolationResolved: input.preparation.shouldResolvePolicyViolation
  };
}

export function launchWorkOrderPolicyViolationResolvedAuditMetadata(input: {
  policyResolutionNote?: string;
  workOrder: LaunchWorkOrder;
}): Record<string, null | string> {
  return {
    status: "resolved",
    resolutionNote: input.policyResolutionNote || null,
    sourceWorkOrderId: input.workOrder.id
  };
}

export async function runLaunchWorkOrderUpdateWorkflow<
  Actor extends LaunchWorkOrderMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchWorkOrderUpdateWorkflowDependencies<Actor>;
  request: UpdateLaunchWorkOrderInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateLaunchWorkOrderInput(input.request);
  const actor = validateLaunchWorkOrderMutationActor(input.actor);
  if (input.baseSnapshot) {
    assertLaunchWorkOrderUpdateSnapshotTenantScoped({
      actor,
      label: "Launch work-order update base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertLaunchWorkOrderUpdatePersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistLaunchWorkOrderUpdateToPostgres:
        input.dependencies.persistLaunchWorkOrderUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertLaunchWorkOrderUpdateSnapshotTenantScoped({
    actor,
    label: "Launch work-order update baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);
  const workOrder = baselineSnapshot.launchWorkOrders.find(
    (item) => item.id === request.id
  );

  if (!workOrder) {
    throw new EnterpriseRepositoryError(404, "Launch work order was not found.");
  }

  input.dependencies.assertTenantScoped(actor, workOrder.tenantId);

  if (
    !input.dependencies.isLaunchWorkOrderVisibleToActor(
      baselineSnapshot,
      actor,
      workOrder
    )
  ) {
    throw new EnterpriseRepositoryError(403, "Actor cannot manage this launch work order scope.");
  }

  if (usePostgresAuthoritativePersistence) {
    const mutationPreparation = prepareLaunchWorkOrderMutation({
      actor,
      mutation: request,
      snapshot: baselineSnapshot,
      workOrder
    });
    const auditEntries = [
      input.dependencies.createAuditLogEntry(
        actor,
        "launch.work_order.updated",
        "launch_work_order",
        request.id,
        launchWorkOrderUpdatedAuditMetadata({
          mutation: request,
          preparation: mutationPreparation,
          workOrder
        })
      ),
      ...(mutationPreparation.shouldResolvePolicyViolation &&
      mutationPreparation.linkedPolicyViolation
        ? [
            input.dependencies.createAuditLogEntry(
              actor,
              "policy.violation.resolved",
              "policy_violation",
              mutationPreparation.linkedPolicyViolation.id,
              launchWorkOrderPolicyViolationResolvedAuditMetadata({
                policyResolutionNote: mutationPreparation.policyResolutionNote,
                workOrder
              })
            )
          ]
        : [])
    ];
    const snapshot = applyLaunchWorkOrderMutationSnapshotPatch({
      actorName: actor.name,
      mutation: request,
      preparation: mutationPreparation,
      snapshot: baselineSnapshot,
      workOrder
    });
    assertLaunchWorkOrderUpdateSnapshotTenantScoped({
      actor,
      label: "Launch work-order update persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot = await input.dependencies.persistLaunchWorkOrderUpdateToPostgres!({
      auditLog: auditEntries,
      snapshot
    });
    assertLaunchWorkOrderUpdateSnapshotTenantScoped({
      actor,
      label: "Persisted launch work-order update snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          launchWorkOrders: input.baseSnapshot.launchWorkOrders,
          policyViolations: input.baseSnapshot.policyViolations,
          teachers: input.baseSnapshot.teachers
        }
      : stateToUpdate.snapshot;
    assertLaunchWorkOrderUpdateSnapshotTenantScoped({
      actor,
      label: "Launch work-order update live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    const liveWorkOrder = liveSnapshot.launchWorkOrders.find(
      (item) => item.id === request.id
    );

    if (!liveWorkOrder) {
      throw new EnterpriseRepositoryError(404, "Launch work order was not found.");
    }

    input.dependencies.assertTenantScoped(actor, liveWorkOrder.tenantId);

    if (
      !input.dependencies.isLaunchWorkOrderVisibleToActor(
        liveSnapshot,
        actor,
        liveWorkOrder
      )
    ) {
      throw new EnterpriseRepositoryError(403, "Actor cannot manage this launch work order scope.");
    }

    const mutationPreparation = prepareLaunchWorkOrderMutation({
      actor,
      mutation: request,
      snapshot: liveSnapshot,
      workOrder: liveWorkOrder
    });
    const auditEntries = [
      input.dependencies.createAuditLogEntry(
        actor,
        "launch.work_order.updated",
        "launch_work_order",
        request.id,
        launchWorkOrderUpdatedAuditMetadata({
          mutation: request,
          preparation: mutationPreparation,
          workOrder: liveWorkOrder
        })
      ),
      ...(mutationPreparation.shouldResolvePolicyViolation &&
      mutationPreparation.linkedPolicyViolation
        ? [
            input.dependencies.createAuditLogEntry(
              actor,
              "policy.violation.resolved",
              "policy_violation",
              mutationPreparation.linkedPolicyViolation.id,
              launchWorkOrderPolicyViolationResolvedAuditMetadata({
                policyResolutionNote: mutationPreparation.policyResolutionNote,
                workOrder: liveWorkOrder
              })
            )
          ]
        : [])
    ];

    return applyLaunchWorkOrderMutationStatePatch({
      actorName: actor.name,
      auditEntries,
      mutation: request,
      preparation: mutationPreparation,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      workOrder: liveWorkOrder
    });
  });

  return state.snapshot;
}

function resolveLaunchWorkOrderTargetOwner(input: {
  actor: LaunchWorkOrderMutationActor;
  mutation: UpdateLaunchWorkOrderInput;
  snapshot: EnterpriseSnapshot;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderTargetOwner | undefined {
  const ownerChangeRequested =
    input.mutation.ownerUserId !== undefined || input.mutation.ownerName !== undefined;

  if (ownerChangeRequested && !input.mutation.ownerUserId) {
    throw new EnterpriseRepositoryError(400, "Owner assignment requires a known enterprise user id.");
  }

  if (
    ownerChangeRequested &&
    input.mutation.ownerUserId !== input.actor.id &&
    !canManageAllLaunchWorkOrders(input.actor)
  ) {
    throw new EnterpriseRepositoryError(403, "Scoped actors can only assign launch work orders to themselves.");
  }

  const targetOwner =
    input.mutation.ownerUserId === input.snapshot.user.id
      ? {
          id: input.snapshot.user.id,
          name: input.snapshot.user.name,
          organizationUnitId: undefined,
          status: "active" as const
        }
      : input.mutation.ownerUserId
        ? input.snapshot.teachers.find((teacher) => teacher.id === input.mutation.ownerUserId)
        : undefined;

  if (ownerChangeRequested && !targetOwner) {
    throw new EnterpriseRepositoryError(404, "Launch work order owner was not found.");
  }

  if (targetOwner && targetOwner.status !== "active") {
    throw new EnterpriseRepositoryError(409, "Inactive users cannot own launch work orders.");
  }

  if (targetOwner?.organizationUnitId) {
    const targetUnit = input.snapshot.organizationUnits.find(
      (unit) => unit.id === targetOwner.organizationUnitId
    );
    const targetScopeIds = targetUnit ? organizationScopeIds(input.snapshot, targetUnit) : new Set<string>();

    if (!targetScopeIds.has(input.workOrder.organizationUnitId)) {
      throw new EnterpriseRepositoryError(
        409,
        "Launch work order owner must belong to the work order organization scope."
      );
    }
  }

  return targetOwner;
}

function launchWorkOrderEscalationNotification(input: {
  actor: LaunchWorkOrderMutationActor;
  mutation: UpdateLaunchWorkOrderInput;
  now: string;
  workOrder: LaunchWorkOrder;
}): AdminNotification | undefined {
  return input.mutation.status === "blocked" && input.workOrder.status !== "blocked"
    ? {
        id: `notification_launch_work_order_blocked_${Date.now()}_${randomUUID().slice(0, 8)}`,
        tenantId: input.actor.tenantId,
        category: "launch_readiness",
        severity: "critical",
        status: "unread",
        title: `Launch work order blocked: ${input.workOrder.title}`,
        message:
          input.mutation.note?.trim() ||
          `${input.workOrder.organizationUnitName} has a blocked launch work order that needs escalation.`,
        entityType: "launch_work_order",
        entityId: input.workOrder.id,
        createdAt: input.now
      }
    : undefined;
}

function launchWorkOrderAssignmentEvent(input: {
  actor: LaunchWorkOrderMutationActor;
  mutation: UpdateLaunchWorkOrderInput;
  now: string;
  targetOwner?: LaunchWorkOrderTargetOwner;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderAssignmentEvent | undefined {
  const ownerChangeRequested =
    input.mutation.ownerUserId !== undefined || input.mutation.ownerName !== undefined;

  return ownerChangeRequested && input.targetOwner
    ? {
        id: `launch_assignment_${Date.now()}_${randomUUID().slice(0, 8)}`,
        actorId: input.actor.id,
        actorName: input.actor.name,
        previousOwnerUserId: input.workOrder.ownerUserId,
        previousOwnerName: input.workOrder.ownerName,
        nextOwnerUserId: input.targetOwner.id,
        nextOwnerName: input.targetOwner.name,
        note: input.mutation.note?.trim() || undefined,
        createdAt: input.now
      }
    : undefined;
}

function launchWorkOrderEscalationEvent(input: {
  actor: LaunchWorkOrderMutationActor;
  escalationNotification?: AdminNotification;
  mutation: UpdateLaunchWorkOrderInput;
  now: string;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrderEscalationEvent | undefined {
  return input.escalationNotification
    ? {
        id: `launch_escalation_${Date.now()}_${randomUUID().slice(0, 8)}`,
        level: (input.workOrder.escalationLevel ?? 0) + 1,
        actorId: input.actor.id,
        actorName: input.actor.name,
        reason:
          input.mutation.note?.trim() ||
          `${input.workOrder.organizationUnitName} has a blocked launch work order.`,
        notificationId: input.escalationNotification.id,
        createdAt: input.now
      }
    : undefined;
}
