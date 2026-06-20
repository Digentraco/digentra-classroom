import { randomUUID } from "crypto";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchOperationsPolicy,
  LaunchSlaMonitorDigest,
  LaunchSlaMonitorRunResult,
  LaunchSlaMonitorStatus,
  LaunchSlaMonitorTrigger,
  LaunchWorkOrderQueueSummary,
  LaunchWorkOrderSlaReviewResult,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput,
  UpdateLaunchOperationsPolicyInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  canManageAllLaunchWorkOrders,
  isLaunchWorkOrderVisibleToActor,
  type LaunchWorkOrderScopeActor
} from "./enterpriseLaunchWorkOrderScope";
import {
  applyLaunchWorkOrderSlaReview,
  launchWorkOrderSlaReviewAuditMetadata,
  launchWorkOrderSlaState
} from "./enterpriseLaunchWorkOrderSla";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateReviewLaunchWorkOrderSlaInput,
  validateRunLaunchSlaMonitorInput
} from "./enterpriseLaunchWorkOrderValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";
import { validateUpdateLaunchOperationsPolicyInput } from "./enterpriseTenantSettingsValidation";

const DEFAULT_LAUNCH_SLA_MONITOR_TIMEOUT_MS = 45_000;
const MIN_LAUNCH_SLA_MONITOR_TIMEOUT_MS = 1_000;
const MAX_LAUNCH_SLA_MONITOR_TIMEOUT_MS = 15 * 60_000;

export function resolveLaunchSlaMonitorTimeoutMs(
  env: { [key: string]: string | undefined } = process.env as {
    [key: string]: string | undefined;
  }
): number {
  const raw = env["LAUNCH_SLA_MONITOR_TIMEOUT_MS"]?.trim();

  if (!raw) {
    return DEFAULT_LAUNCH_SLA_MONITOR_TIMEOUT_MS;
  }

  const parsed = Number(raw);

  if (!Number.isInteger(parsed) || parsed < MIN_LAUNCH_SLA_MONITOR_TIMEOUT_MS) {
    return DEFAULT_LAUNCH_SLA_MONITOR_TIMEOUT_MS;
  }

  return Math.min(parsed, MAX_LAUNCH_SLA_MONITOR_TIMEOUT_MS);
}

export class LaunchSlaMonitorTimeoutError extends EnterpriseRepositoryError {
  constructor(
    public readonly result: LaunchSlaMonitorRunResult,
    public readonly timeoutMs: number
  ) {
    super(
      503,
      `Launch SLA monitor exceeded server-side timeout after ${timeoutMs}ms. Review the failed digest before retrying.`
    );
    this.name = "LaunchSlaMonitorTimeoutError";
  }
}

export interface LaunchOperationsActor extends LaunchWorkOrderScopeActor {
  tenantId: string;
  name: string;
}

export interface LaunchOperationsPolicyUpdateWorkflowDependencies<
  Actor extends LaunchOperationsActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistLaunchOperationsPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeLaunchOperationsPolicyPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLaunchOperationsPolicyPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistLaunchOperationsPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLaunchOperationsPolicyPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative launch operations policy update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistLaunchOperationsPolicyUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative launch operations policy persistence is required before updating launch operations policy in production."
    );
  }

  return true;
}

function validateLaunchOperationsPolicyActor<Actor extends LaunchOperationsActor>(
  actor: Actor
): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise launch operations policy actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertLaunchOperationsPolicySnapshotTenantScoped(input: {
  actor: LaunchOperationsActor;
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

export function normalizeLaunchOperationsPolicy(
  policy: Partial<LaunchOperationsPolicy> | undefined
): LaunchOperationsPolicy {
  const defaultPolicy = enterpriseSnapshot.launchOperationsPolicy;
  const dueSoonHours = Number.isFinite(policy?.dueSoonHours)
    ? Math.min(Math.max(Math.round(policy?.dueSoonHours ?? defaultPolicy.dueSoonHours), 1), 168)
    : defaultPolicy.dueSoonHours;
  const escalateOverdueHours = Number.isFinite(policy?.escalateOverdueHours)
    ? Math.min(
        Math.max(Math.round(policy?.escalateOverdueHours ?? defaultPolicy.escalateOverdueHours), 1),
        720
      )
    : defaultPolicy.escalateOverdueHours;

  return {
    ...defaultPolicy,
    ...policy,
    dueSoonHours,
    escalateOverdueHours,
    autoReviewEnabled: policy?.autoReviewEnabled ?? defaultPolicy.autoReviewEnabled,
    notifyOnDueSoon: policy?.notifyOnDueSoon ?? defaultPolicy.notifyOnDueSoon,
    notifyOnOverdue: policy?.notifyOnOverdue ?? defaultPolicy.notifyOnOverdue,
    updatedAt: policy?.updatedAt ?? defaultPolicy.updatedAt
  };
}

export function launchOperationsPolicyUpdatedAuditMetadata(
  policy: LaunchOperationsPolicy
): AuditLogEntry["metadata"] {
  return {
    dueSoonHours: policy.dueSoonHours,
    escalateOverdueHours: policy.escalateOverdueHours,
    autoReviewEnabled: policy.autoReviewEnabled,
    notifyOnDueSoon: policy.notifyOnDueSoon,
    notifyOnOverdue: policy.notifyOnOverdue
  };
}

export async function runLaunchOperationsPolicyUpdateWorkflow<
  Actor extends LaunchOperationsActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchOperationsPolicyUpdateWorkflowDependencies<Actor>;
  request: UpdateLaunchOperationsPolicyInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateLaunchOperationsPolicyInput(input.request);
  const actor = validateLaunchOperationsPolicyActor(input.actor);
  if (input.baseSnapshot) {
    assertLaunchOperationsPolicySnapshotTenantScoped({
      actor,
      label: "Launch operations policy base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertLaunchOperationsPolicyPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistLaunchOperationsPolicyUpdateToPostgres:
        input.dependencies.persistLaunchOperationsPolicyUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertLaunchOperationsPolicySnapshotTenantScoped({
    actor,
    label: "Launch operations policy baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  const launchOperationsPolicy = normalizeLaunchOperationsPolicy({
    ...request,
    updatedAt: new Date().toISOString()
  });
  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      launchOperationsPolicy
    };
    assertLaunchOperationsPolicySnapshotTenantScoped({
      actor,
      label: "Launch operations policy persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistLaunchOperationsPolicyUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "launch.operations_policy.updated",
            "enterprise",
            "launch-operations-policy",
            launchOperationsPolicyUpdatedAuditMetadata(launchOperationsPolicy)
          )
        ],
        snapshot
      });
    assertLaunchOperationsPolicySnapshotTenantScoped({
      actor,
      label: "Persisted launch operations policy snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertLaunchOperationsPolicySnapshotTenantScoped({
      actor,
      label: "Launch operations policy live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        launchOperationsPolicy
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "launch.operations_policy.updated",
          "enterprise",
          "launch-operations-policy",
          launchOperationsPolicyUpdatedAuditMetadata(launchOperationsPolicy)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export function buildLaunchWorkOrderQueueSummary(
  snapshot: EnterpriseSnapshot,
  actor?: LaunchWorkOrderScopeActor
): LaunchWorkOrderQueueSummary {
  const now = Date.now();
  const policy = normalizeLaunchOperationsPolicy(snapshot.launchOperationsPolicy);
  const canManageAll = actor ? canManageAllLaunchWorkOrders(actor) : true;
  const visibleScope = canManageAll ? "tenant" : "organization_unit";
  const visibleOrganizationUnit = actor?.organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === actor.organizationUnitId)
    : undefined;
  const visibleWorkOrders = actor
    ? snapshot.launchWorkOrders.filter((workOrder) =>
        isLaunchWorkOrderVisibleToActor(snapshot, actor, workOrder)
      )
    : snapshot.launchWorkOrders;
  const visibleWorkOrdersWithSla = visibleWorkOrders.map((workOrder) => ({
    ...workOrder,
    slaStatus: launchWorkOrderSlaState(
      workOrder,
      now,
      policy.dueSoonHours,
      policy.escalateOverdueHours
    ).status
  }));
  const activeWorkOrders = visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status !== "completed");
  const workOrders = visibleWorkOrdersWithSla
    .slice()
    .sort((a, b) => {
      const statusRank = { blocked: 0, open: 1, in_progress: 2, completed: 3 };
      const priorityRank = { urgent: 0, high: 1, normal: 2 };
      const statusDelta = statusRank[a.status] - statusRank[b.status];

      if (statusDelta !== 0) {
        return statusDelta;
      }

      const priorityDelta = priorityRank[a.priority] - priorityRank[b.priority];

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    });
  const openDurations = activeWorkOrders
    .map((workOrder) => now - new Date(workOrder.createdAt).getTime())
    .filter((duration) => Number.isFinite(duration) && duration >= 0);
  const averageHoursOpen = openDurations.length
    ? Math.round(openDurations.reduce((sum, duration) => sum + duration, 0) / openDurations.length / 36_000) / 100
    : 0;

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    visibleScope,
    visibleOrganizationUnitId: visibleOrganizationUnit?.id,
    visibleOrganizationUnitName: visibleOrganizationUnit?.name,
    canManageAll,
    total: visibleWorkOrdersWithSla.length,
    open: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "open").length,
    inProgress: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "in_progress").length,
    blocked: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "blocked").length,
    completed: visibleWorkOrdersWithSla.filter((workOrder) => workOrder.status === "completed").length,
    overdue: activeWorkOrders.filter((workOrder) => new Date(workOrder.dueAt).getTime() < now).length,
    dueSoon: activeWorkOrders.filter((workOrder) => workOrder.slaStatus === "due_soon").length,
    breached: activeWorkOrders.filter((workOrder) => workOrder.slaStatus === "breached").length,
    urgent: activeWorkOrders.filter((workOrder) => workOrder.priority === "urgent").length,
    unassigned: activeWorkOrders.filter((workOrder) => !workOrder.ownerUserId).length,
    assignedToMe: actor
      ? activeWorkOrders.filter((workOrder) => workOrder.ownerUserId === actor.id).length
      : 0,
    averageHoursOpen,
    maxEscalationLevel: Math.max(0, ...visibleWorkOrdersWithSla.map((workOrder) => workOrder.escalationLevel ?? 0)),
    slaReviewRecommended: activeWorkOrders.some((workOrder) =>
      ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    ),
    workOrders
  };
}

export function launchSlaMonitorRecommendedActions(
  queue: LaunchWorkOrderQueueSummary,
  status: LaunchSlaMonitorStatus
): string[] {
  if (status === "skipped") {
    return ["Enable launch SLA auto review before scheduled monitoring can run."];
  }

  if (status === "failed") {
    return [
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise LAUNCH_SLA_MONITOR_TIMEOUT_MS through controlled backend configuration."
    ];
  }

  const actions: string[] = [];

  if (queue.breached) {
    actions.push("Escalate breached launch work orders to the district implementation owner.");
  }

  if (queue.overdue) {
    actions.push("Clear overdue launch work orders before the next rollout checkpoint.");
  }

  if (queue.dueSoon) {
    actions.push("Confirm owners for due-soon launch work orders.");
  }

  if (queue.unassigned) {
    actions.push("Assign every open launch work order to an accountable owner.");
  }

  return actions.length ? actions : ["No launch SLA follow-up is required from this monitor run."];
}

export function launchSlaMonitorWorkOrderIds(queue: LaunchWorkOrderQueueSummary): string[] {
  return queue.workOrders
    .filter(
      (workOrder) =>
        workOrder.status !== "completed" &&
        ["due_soon", "overdue", "breached"].includes(workOrder.slaStatus ?? "on_track")
    )
    .slice(0, 50)
    .map((workOrder) => workOrder.id);
}

export interface LaunchWorkOrderSlaReviewWorkflowDependencies<
  Actor extends LaunchOperationsActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  nowMs?: () => number;
  persistLaunchWorkOrderSlaReviewToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeLaunchSlaPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLaunchSlaPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "monitor" | "review";
  persistLaunchSlaMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLaunchSlaPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative launch SLA ${input.operation} requires a PostgreSQL-backed base snapshot.`
    );
  }

  if (!input.persistLaunchSlaMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative launch SLA persistence is required before launch SLA ${input.operation} in production.`
    );
  }

  return true;
}

export async function runLaunchWorkOrderSlaReviewWorkflow<
  Actor extends LaunchOperationsActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchWorkOrderSlaReviewWorkflowDependencies<Actor>;
  request: ReviewLaunchWorkOrderSlaInput;
}): Promise<LaunchWorkOrderSlaReviewResult> {
  const request = validateReviewLaunchWorkOrderSlaInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertLaunchSlaPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "review",
      persistLaunchSlaMutationToPostgres:
        input.dependencies.persistLaunchWorkOrderSlaReviewToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const now = input.dependencies.nowMs?.() ?? Date.now();
  const reviewedAt = new Date(now).toISOString();
  let eventsCreated = 0;
  let escalated = 0;
  let notificationsCreated = 0;

  if (usePostgresAuthoritativePersistence) {
    const policy = normalizeLaunchOperationsPolicy(
      baselineSnapshot.launchOperationsPolicy
    );
    const dueSoonHours = request.dueSoonHours ?? policy.dueSoonHours;
    const escalateOverdueHours =
      request.escalateOverdueHours ?? policy.escalateOverdueHours;
    const review = applyLaunchWorkOrderSlaReview({
      actor: input.actor,
      isVisibleToActor: (workOrder) =>
        isLaunchWorkOrderVisibleToActor(baselineSnapshot, input.actor, workOrder),
      nowMs: now,
      policy,
      request: {
        ...request,
        dueSoonHours,
        escalateOverdueHours
      },
      reviewedAt,
      snapshot: baselineSnapshot
    });
    eventsCreated = review.eventsCreated;
    escalated = review.escalated;
    notificationsCreated = review.notifications.length;
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "launch.work_order.sla_reviewed",
        "enterprise",
        baselineSnapshot.tenant.id,
        launchWorkOrderSlaReviewAuditMetadata({
          dueSoonHours,
          escalateOverdueHours,
          eventsCreated,
          notificationsCreated,
          escalated,
          policy
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLaunchWorkOrderSlaReviewToPostgres!({
        auditLog,
        snapshot: review.snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return {
      snapshot: persistedSnapshot,
      queue: buildLaunchWorkOrderQueueSummary(persistedSnapshot, input.actor),
      reviewedAt,
      eventsCreated,
      notificationsCreated,
      escalated
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    const policy = normalizeLaunchOperationsPolicy(
      liveSnapshot.launchOperationsPolicy
    );
    const dueSoonHours = request.dueSoonHours ?? policy.dueSoonHours;
    const escalateOverdueHours =
      request.escalateOverdueHours ?? policy.escalateOverdueHours;
    const review = applyLaunchWorkOrderSlaReview({
      actor: input.actor,
      isVisibleToActor: (workOrder) =>
        isLaunchWorkOrderVisibleToActor(liveSnapshot, input.actor, workOrder),
      nowMs: now,
      policy,
      request: {
        ...request,
        dueSoonHours,
        escalateOverdueHours
      },
      reviewedAt,
      snapshot: liveSnapshot
    });
    eventsCreated = review.eventsCreated;
    escalated = review.escalated;
    notificationsCreated = review.notifications.length;

    return {
      ...stateToUpdate,
      snapshot: review.snapshot,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.work_order.sla_reviewed",
          "enterprise",
          liveSnapshot.tenant.id,
          launchWorkOrderSlaReviewAuditMetadata({
            dueSoonHours,
            escalateOverdueHours,
            eventsCreated,
            notificationsCreated,
            escalated,
            policy
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    queue: buildLaunchWorkOrderQueueSummary(state.snapshot, input.actor),
    reviewedAt,
    eventsCreated,
    notificationsCreated,
    escalated
  };
}

export function buildLaunchSlaMonitorDigest(input: {
  actor: LaunchOperationsActor;
  trigger: LaunchSlaMonitorTrigger;
  status: LaunchSlaMonitorStatus;
  policy: LaunchOperationsPolicy;
  queue: LaunchWorkOrderQueueSummary;
  eventsCreated: number;
  notificationsCreated: number;
  escalated: number;
  note?: string;
  runtimeMs?: number;
  timeoutMs?: number;
  failureReason?: string;
  createdAt: string;
}): LaunchSlaMonitorDigest {
  const skipped = input.status === "skipped" || input.status === "failed";

  return {
    id: `launch_sla_digest_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    trigger: input.trigger,
    status: input.status,
    actorId: input.actor.id,
    actorName: input.actor.name,
    policy: input.policy,
    dueSoon: input.queue.dueSoon,
    overdue: input.queue.overdue,
    breached: input.queue.breached,
    eventsCreated: input.eventsCreated,
    notificationsCreated: input.notificationsCreated,
    escalated: input.escalated,
    workOrderIds: skipped ? [] : launchSlaMonitorWorkOrderIds(input.queue),
    note: input.note,
    recommendedActions: launchSlaMonitorRecommendedActions(input.queue, input.status),
    runtimeMs: input.runtimeMs,
    timeoutMs: input.timeoutMs,
    failureReason: input.failureReason,
    createdAt: input.createdAt
  };
}

export function applyLaunchSlaMonitorDigestSnapshotPatch(
  snapshot: EnterpriseSnapshot,
  digest: LaunchSlaMonitorDigest
): EnterpriseSnapshot {
  return {
    ...snapshot,
    launchSlaDigests: [digest, ...(snapshot.launchSlaDigests ?? [])].slice(0, 50)
  };
}

export function launchSlaMonitorRunAuditMetadata(
  digest: LaunchSlaMonitorDigest
): Record<string, number | string> {
  return {
    breached: digest.breached,
    dueSoon: digest.dueSoon,
    escalated: digest.escalated,
    eventsCreated: digest.eventsCreated,
    notificationsCreated: digest.notificationsCreated,
    overdue: digest.overdue,
    status: digest.status,
    trigger: digest.trigger,
    ...(digest.runtimeMs === undefined ? {} : { runtimeMs: digest.runtimeMs }),
    ...(digest.timeoutMs === undefined ? {} : { timeoutMs: digest.timeoutMs }),
    ...(digest.failureReason ? { failureReason: digest.failureReason } : {}),
    workOrderCount: digest.workOrderIds.length
  };
}

export interface LaunchSlaMonitorWorkflowDependencies<
  Actor extends LaunchOperationsActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  reviewLaunchWorkOrderSla: (
    request: LaunchSlaMonitorReviewRequest,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<LaunchWorkOrderSlaReviewResult>;
  maxRuntimeMs?: number;
  nowMs?: () => number;
  persistLaunchSlaMonitorRunToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

type LaunchSlaMonitorReviewRequest = {
  dueSoonHours: number;
  escalateOverdueHours: number;
  note?: string;
};

export async function runLaunchSlaMonitorWorkflow<Actor extends LaunchOperationsActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchSlaMonitorWorkflowDependencies<Actor>;
  request: RunLaunchSlaMonitorInput;
}): Promise<LaunchSlaMonitorRunResult> {
  const request = validateRunLaunchSlaMonitorInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertLaunchSlaPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "monitor",
      persistLaunchSlaMutationToPostgres:
        input.dependencies.persistLaunchSlaMonitorRunToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const trigger = request.trigger ?? "manual";
  const policy = normalizeLaunchOperationsPolicy(baselineSnapshot.launchOperationsPolicy);
  const note = request.note?.trim() || undefined;
  const nowMs = input.dependencies.nowMs ?? Date.now;
  const startedAtMs = nowMs();
  const timeoutMs = input.dependencies.maxRuntimeMs;
  const createdAt = new Date(startedAtMs).toISOString();
  let digest: LaunchSlaMonitorDigest;
  let digestSnapshot = baselineSnapshot;
  let timedOut = false;

  function runtimeMs() {
    return Math.max(Math.round(nowMs() - startedAtMs), 0);
  }

  if (trigger === "scheduled" && !policy.autoReviewEnabled) {
    const queue = buildLaunchWorkOrderQueueSummary(baselineSnapshot, input.actor);
    digest = buildLaunchSlaMonitorDigest({
      actor: input.actor,
      trigger,
      status: "skipped",
      policy,
      queue,
      eventsCreated: 0,
      notificationsCreated: 0,
      escalated: 0,
      note: note ?? "Launch SLA auto review is paused.",
      runtimeMs: runtimeMs(),
      timeoutMs,
      createdAt
    });
  } else {
    try {
      const reviewPromise = input.dependencies.reviewLaunchWorkOrderSla(
        {
          dueSoonHours: policy.dueSoonHours,
          escalateOverdueHours: policy.escalateOverdueHours,
          note: note ?? "Launch SLA monitor reviewed work orders."
        },
        input.actor,
        baselineSnapshot
      );
      const reviewResult = timeoutMs
        ? await withLaunchSlaMonitorTimeout(reviewPromise, timeoutMs)
        : await reviewPromise;
      digestSnapshot = reviewResult.snapshot;
      digest = buildLaunchSlaMonitorDigest({
        actor: input.actor,
        trigger,
        status: "completed",
        policy,
        queue: reviewResult.queue,
        eventsCreated: reviewResult.eventsCreated,
        notificationsCreated: reviewResult.notificationsCreated,
        escalated: reviewResult.escalated,
        note,
        runtimeMs: runtimeMs(),
        timeoutMs,
        createdAt: reviewResult.reviewedAt
      });
    } catch (error) {
      if (!(error instanceof LaunchSlaMonitorDeadlineExceededError)) {
        throw error;
      }

      timedOut = true;
      const queue = buildLaunchWorkOrderQueueSummary(baselineSnapshot, input.actor);
      digest = buildLaunchSlaMonitorDigest({
        actor: input.actor,
        trigger,
        status: "failed",
        policy,
        queue,
        eventsCreated: 0,
        notificationsCreated: 0,
        escalated: 0,
        note:
          note ??
          `Launch SLA monitor timed out after ${error.timeoutMs}ms before completion.`,
        runtimeMs: runtimeMs(),
        timeoutMs: error.timeoutMs,
        failureReason: "server_timeout",
        createdAt: new Date(nowMs()).toISOString()
      });
    }
  }

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyLaunchSlaMonitorDigestSnapshotPatch(digestSnapshot, digest);
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "launch.sla_monitor.run",
        "enterprise",
        digestSnapshot.tenant.id,
        launchSlaMonitorRunAuditMetadata(digest)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLaunchSlaMonitorRunToPostgres!({
        auditLog,
        snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    const result = {
      snapshot: persistedSnapshot,
      queue: buildLaunchWorkOrderQueueSummary(persistedSnapshot, input.actor),
      digest
    };

    if (timedOut && timeoutMs) {
      throw new LaunchSlaMonitorTimeoutError(result, timeoutMs);
    }

    return result;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = digestSnapshot ?? stateToUpdate.snapshot;

    return {
      ...stateToUpdate,
      snapshot: applyLaunchSlaMonitorDigestSnapshotPatch(liveSnapshot, digest),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.sla_monitor.run",
          "enterprise",
          liveSnapshot.tenant.id,
          launchSlaMonitorRunAuditMetadata(digest)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  const result = {
    snapshot: state.snapshot,
    queue: buildLaunchWorkOrderQueueSummary(state.snapshot, input.actor),
    digest
  };

  if (timedOut && timeoutMs) {
    throw new LaunchSlaMonitorTimeoutError(result, timeoutMs);
  }

  return result;
}

class LaunchSlaMonitorDeadlineExceededError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`Launch SLA monitor deadline exceeded after ${timeoutMs}ms.`);
    this.name = "LaunchSlaMonitorDeadlineExceededError";
  }
}

async function withLaunchSlaMonitorTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          reject(new LaunchSlaMonitorDeadlineExceededError(timeoutMs));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}
