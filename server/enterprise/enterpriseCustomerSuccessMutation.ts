import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  CustomerSuccessMilestone,
  EnterpriseSnapshot,
  TenantHealthScore,
  UpdateCustomerSuccessMilestoneInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpdateCustomerSuccessMilestoneInput } from "./enterpriseOperationsValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface CustomerSuccessMutationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface CustomerSuccessMutationWorkflowDependencies<
  Actor extends CustomerSuccessMutationActor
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
  notificationIdFactory?: () => string;
  persistCustomerSuccessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultTenantHealthNotificationId(): string {
  return `notification_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function findCustomerSuccessMilestoneOrThrow(
  snapshot: EnterpriseSnapshot,
  milestoneId: string
): CustomerSuccessMilestone {
  const milestone = snapshot.customerSuccessPlan.milestones.find(
    (item) => item.id === milestoneId
  );

  if (!milestone) {
    throw new EnterpriseRepositoryError(404, "Customer success milestone was not found.");
  }

  return milestone;
}

function shouldUsePostgresAuthoritativeCustomerSuccessMutation(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertCustomerSuccessMutationAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "tenant health review" | "customer success milestone update";
  persistCustomerSuccessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeCustomerSuccessMutation()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistCustomerSuccessMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export function buildReviewedTenantHealth(input: {
  actorName: string;
  now: string;
  tenantHealth: TenantHealthScore;
}): TenantHealthScore {
  return {
    ...input.tenantHealth,
    reviewedAt: input.now,
    reviewedByName: input.actorName
  };
}

export function buildTenantHealthReviewNotification(input: {
  id: string;
  now: string;
  tenantId: string;
  tenantName: string;
  tenantHealth: TenantHealthScore;
}): AdminNotification | undefined {
  if (input.tenantHealth.status !== "critical" && input.tenantHealth.status !== "at_risk") {
    return undefined;
  }

  return {
    id: input.id,
    tenantId: input.tenantId,
    category: "customer_success",
    severity: input.tenantHealth.status === "critical" ? "critical" : "warning",
    status: "unread",
    title: "Customer health needs attention",
    message: `${input.tenantName} is ${input.tenantHealth.status.replace(/_/g, " ")} with a health score of ${input.tenantHealth.score}.`,
    entityType: "tenant_health",
    entityId: input.tenantId,
    createdAt: input.now
  };
}

export function tenantHealthReviewedAuditMetadata(
  tenantHealth: TenantHealthScore
): AuditLogEntry["metadata"] {
  return {
    score: tenantHealth.score,
    status: tenantHealth.status,
    daysToRenewal: tenantHealth.daysToRenewal
  };
}

export function applyCustomerSuccessMilestoneUpdate(input: {
  milestone: CustomerSuccessMilestone;
  now: string;
  request: UpdateCustomerSuccessMilestoneInput;
}): CustomerSuccessMilestone {
  return {
    ...input.milestone,
    status: input.request.status,
    note: input.request.note?.trim() || input.milestone.note,
    completedAt:
      input.request.status === "completed"
        ? input.milestone.completedAt ?? input.now
        : undefined,
    updatedAt: input.now
  };
}

export function customerSuccessMilestoneUpdatedAuditMetadata(
  request: UpdateCustomerSuccessMilestoneInput
): AuditLogEntry["metadata"] {
  return {
    status: request.status,
    note: request.note?.trim() || null
  };
}

export async function runTenantHealthReviewWorkflow<
  Actor extends CustomerSuccessMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CustomerSuccessMutationWorkflowDependencies<Actor>;
}): Promise<EnterpriseSnapshot> {
  const usePostgresAuthoritativePersistence = assertCustomerSuccessMutationAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "tenant health review",
    persistCustomerSuccessMutationToPostgres:
      input.dependencies.persistCustomerSuccessMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    const now = new Date().toISOString();
    const reviewedHealth = buildReviewedTenantHealth({
      actorName: input.actor.name,
      now,
      tenantHealth: baselineSnapshot.tenantHealth
    });
    const notification = buildTenantHealthReviewNotification({
      id:
        input.dependencies.notificationIdFactory?.() ??
        defaultTenantHealthNotificationId(),
      now,
      tenantId: input.actor.tenantId,
      tenantName: baselineSnapshot.tenant.name,
      tenantHealth: reviewedHealth
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      tenantHealth: reviewedHealth,
      adminNotifications: [
        ...(notification ? [notification] : []),
        ...baselineSnapshot.adminNotifications
      ]
    };
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "tenant.health.reviewed",
        "tenant_health",
        baselineSnapshot.tenant.id,
        tenantHealthReviewedAuditMetadata(reviewedHealth)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistCustomerSuccessMutationToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    const now = new Date().toISOString();
    const reviewedHealth = buildReviewedTenantHealth({
      actorName: input.actor.name,
      now,
      tenantHealth: liveSnapshot.tenantHealth
    });
    const notification = buildTenantHealthReviewNotification({
      id:
        input.dependencies.notificationIdFactory?.() ??
        defaultTenantHealthNotificationId(),
      now,
      tenantId: input.actor.tenantId,
      tenantName: liveSnapshot.tenant.name,
      tenantHealth: reviewedHealth
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        tenantHealth: reviewedHealth,
        adminNotifications: [
          ...(notification ? [notification] : []),
          ...liveSnapshot.adminNotifications
        ]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "tenant.health.reviewed",
          "tenant_health",
          liveSnapshot.tenant.id,
          tenantHealthReviewedAuditMetadata(reviewedHealth)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runCustomerSuccessMilestoneUpdateWorkflow<
  Actor extends CustomerSuccessMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CustomerSuccessMutationWorkflowDependencies<Actor>;
  request: UpdateCustomerSuccessMilestoneInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateCustomerSuccessMilestoneInput(input.request);
  const usePostgresAuthoritativePersistence = assertCustomerSuccessMutationAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "customer success milestone update",
    persistCustomerSuccessMutationToPostgres:
      input.dependencies.persistCustomerSuccessMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  findCustomerSuccessMilestoneOrThrow(baselineSnapshot, request.id);
  input.dependencies.assertTenantScoped(
    input.actor,
    baselineSnapshot.customerSuccessPlan.tenantId
  );

  if (usePostgresAuthoritativePersistence) {
    const now = new Date().toISOString();
    const updatedMilestone = applyCustomerSuccessMilestoneUpdate({
      milestone: findCustomerSuccessMilestoneOrThrow(baselineSnapshot, request.id),
      now,
      request
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      customerSuccessPlan: {
        ...baselineSnapshot.customerSuccessPlan,
        milestones: baselineSnapshot.customerSuccessPlan.milestones.map((milestone) =>
          milestone.id === request.id ? updatedMilestone : milestone
        ),
        updatedAt: now
      }
    };
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "success.milestone.updated",
        "success_plan",
        request.id,
        customerSuccessMilestoneUpdatedAuditMetadata(request)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistCustomerSuccessMutationToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(
      input.actor,
      persistedSnapshot.customerSuccessPlan.tenantId
    );
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          customerSuccessPlan: input.baseSnapshot.customerSuccessPlan
        }
      : stateToUpdate.snapshot;
    const liveMilestone = findCustomerSuccessMilestoneOrThrow(
      liveSnapshot,
      request.id
    );

    input.dependencies.assertTenantScoped(
      input.actor,
      liveSnapshot.customerSuccessPlan.tenantId
    );

    const now = new Date().toISOString();
    const updatedMilestone = applyCustomerSuccessMilestoneUpdate({
      milestone: liveMilestone,
      now,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        customerSuccessPlan: {
          ...liveSnapshot.customerSuccessPlan,
          milestones: liveSnapshot.customerSuccessPlan.milestones.map((milestone) =>
            milestone.id === request.id ? updatedMilestone : milestone
          ),
          updatedAt: now
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "success.milestone.updated",
          "success_plan",
          request.id,
          customerSuccessMilestoneUpdatedAuditMetadata(request)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
