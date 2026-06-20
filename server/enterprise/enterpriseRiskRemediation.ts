import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AdminNotificationCategory,
  AuditAction,
  AuditLogEntry,
  CreateRiskRemediationPlanInput,
  CreateRiskRemediationPlanResult,
  EnterpriseRiskItem,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateCreateRiskRemediationPlanInput,
  validateEnterpriseOperationsActor
} from "./enterpriseOperationsValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface EnterpriseRiskRemediationActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface RiskRemediationPlanCreationArtifacts {
  notifications: AdminNotification[];
  plan: CreateRiskRemediationPlanResult["plan"];
  selectedRisks: EnterpriseRiskItem[];
  shouldNotifyOwners: boolean;
}

export interface RiskRemediationPlanCreationWorkflowDependencies<
  Actor extends EnterpriseRiskRemediationActor
> {
  buildEnterpriseRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
  persistRiskRemediationPlanToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}

function shouldUsePostgresAuthoritativeRiskRemediationPlanPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertRiskRemediationSnapshotTenantScoped(
  actor: EnterpriseRiskRemediationActor,
  snapshot: EnterpriseSnapshot,
  label = "Risk remediation snapshot"
): void {
  if (actor.tenantId !== snapshot.tenant.id) {
    throw new EnterpriseRepositoryError(
      403,
      `${label} is not scoped to the acting tenant.`
    );
  }
}

function validateRiskRemediationActor<Actor extends EnterpriseRiskRemediationActor>(
  actor: Actor
): Actor {
  const validatedActor = validateEnterpriseOperationsActor(
    actor,
    "Enterprise risk remediation actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertPostgresRiskRemediationPersistenceAuthority<
  Actor extends EnterpriseRiskRemediationActor
>(input: {
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RiskRemediationPlanCreationWorkflowDependencies<Actor>;
}): input is {
  baseSnapshot: EnterpriseSnapshot;
  dependencies: RiskRemediationPlanCreationWorkflowDependencies<Actor> & {
    persistRiskRemediationPlanToPostgres: NonNullable<
      RiskRemediationPlanCreationWorkflowDependencies<Actor>["persistRiskRemediationPlanToPostgres"]
    >;
  };
} {
  if (!shouldUsePostgresAuthoritativeRiskRemediationPlanPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.dependencies.persistRiskRemediationPlanToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL persistence adapter."
    );
  }

  return true;
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)));
}

export function riskNotificationCategory(
  category: EnterpriseRiskItem["category"]
): AdminNotificationCategory {
  if (category === "launch") {
    return "launch_readiness";
  }

  if (category === "billing" || category === "capacity") {
    return "billing";
  }

  if (category === "customer_health") {
    return "customer_success";
  }

  return "policy";
}

export function riskNotificationEntityType(
  entityType?: string
): AdminNotification["entityType"] | undefined {
  if (
    entityType === "ai_safety_evaluation" ||
    entityType === "policy_violation" ||
    entityType === "launch_work_order" ||
    entityType === "data_subject_request" ||
    entityType === "tenant_health"
  ) {
    return entityType;
  }

  if (entityType === "plan_limit_event") {
    return "plan_limit";
  }

  if (entityType === "launch_readiness_check") {
    return "implementation_step";
  }

  if (
    entityType === "sso_configuration" ||
    entityType === "security_policy" ||
    entityType === "tenant_account" ||
    entityType === "launch_sla_monitor_digest"
  ) {
    return "enterprise";
  }

  return undefined;
}

export function selectRiskRemediationItems(
  register: EnterpriseRiskRegister,
  input: CreateRiskRemediationPlanInput
): EnterpriseRiskItem[] {
  const requestedIds = new Set(input.riskIds ?? []);
  const candidates = requestedIds.size
    ? register.items.filter((risk) => requestedIds.has(risk.id))
    : register.items.filter(
        (risk) =>
          risk.status === "open" ||
          risk.severity === "critical" ||
          (input.includeWatchItems && risk.status === "watch")
      );

  return candidates.slice(0, 12);
}

export function buildRiskNotificationKey(input: {
  category: AdminNotificationCategory;
  entityType?: AdminNotification["entityType"];
  entityId?: string;
  title: string;
}): string {
  return `${input.category}:${input.entityType ?? "none"}:${input.entityId ?? "none"}:${input.title}`;
}

export function buildRiskRemediationPlan(input: {
  snapshot: EnterpriseSnapshot;
  actor: EnterpriseRiskRemediationActor;
  selectedRisks: EnterpriseRiskItem[];
  notifications: AdminNotification[];
  existingNotifications: AdminNotification[];
  note?: string;
}): CreateRiskRemediationPlanResult["plan"] {
  const notificationByKey = new Map(
    [...input.notifications, ...input.existingNotifications].map((notification) => [
      buildRiskNotificationKey({
        category: notification.category,
        entityType: notification.entityType,
        entityId: notification.entityId,
        title: notification.title
      }),
      notification
    ])
  );
  const actions = input.selectedRisks.map((risk) => {
    const category = riskNotificationCategory(risk.category);
    const entityType = riskNotificationEntityType(risk.entityType);
    const title = `Risk remediation: ${risk.title}`;
    const notification = notificationByKey.get(
      buildRiskNotificationKey({
        category,
        entityType,
        entityId: risk.entityId ?? risk.id,
        title
      })
    );

    return {
      riskId: risk.id,
      category: risk.category,
      severity: risk.severity,
      status: risk.status,
      title: risk.title,
      ownerRole: risk.ownerRole,
      entityType: risk.entityType,
      entityId: risk.entityId,
      recommendedAction: risk.recommendedAction,
      notificationId: notification?.id
    };
  });

  return {
    tenantId: input.snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    createdById: input.actor.id,
    createdByName: input.actor.name,
    selectedRiskCount: input.selectedRisks.length,
    critical: input.selectedRisks.filter((risk) => risk.severity === "critical").length,
    warning: input.selectedRisks.filter((risk) => risk.severity === "warning").length,
    info: input.selectedRisks.filter((risk) => risk.severity === "info").length,
    notificationsCreated: input.notifications.length,
    recommendedSequence: uniqueStrings([
      "Assign accountable owners for all critical risk items.",
      ...input.selectedRisks.map((risk) => risk.recommendedAction),
      "Run the enterprise risk register again after remediation evidence is captured."
    ]).slice(0, 8),
    actions,
    note: input.note?.trim() || undefined
  };
}

export function buildRiskRemediationPlanCreationArtifacts(input: {
  actor: EnterpriseRiskRemediationActor;
  idFactory?: () => string;
  now?: string;
  planInput: CreateRiskRemediationPlanInput;
  register: EnterpriseRiskRegister;
  snapshot: EnterpriseSnapshot;
}): RiskRemediationPlanCreationArtifacts {
  const selectedRisks = selectRiskRemediationItems(input.register, input.planInput);
  const shouldNotifyOwners = input.planInput.notifyOwners !== false;
  const existingNotificationKeys = new Set(
    input.snapshot.adminNotifications
      .filter((notification) => notification.status !== "resolved")
      .map((notification) =>
        buildRiskNotificationKey({
          category: notification.category,
          entityType: notification.entityType,
          entityId: notification.entityId,
          title: notification.title
        })
      )
  );
  const now = input.now ?? new Date().toISOString();
  const notifications: AdminNotification[] = shouldNotifyOwners
    ? selectedRisks.flatMap((risk) => {
        const category = riskNotificationCategory(risk.category);
        const entityType = riskNotificationEntityType(risk.entityType);
        const title = `Risk remediation: ${risk.title}`;
        const entityId = risk.entityId ?? risk.id;
        const notificationKey = buildRiskNotificationKey({
          category,
          entityType,
          entityId,
          title
        });

        if (existingNotificationKeys.has(notificationKey)) {
          return [];
        }

        existingNotificationKeys.add(notificationKey);

        return [
          {
            id: input.idFactory?.() ?? defaultRiskNotificationId(),
            tenantId: input.snapshot.tenant.id,
            category,
            severity: risk.severity,
            status: "unread",
            title,
            message: risk.recommendedAction,
            entityType,
            entityId,
            createdAt: now
          }
        ];
      })
    : [];
  const plan = buildRiskRemediationPlan({
    snapshot: input.snapshot,
    actor: input.actor,
    selectedRisks,
    notifications,
    existingNotifications: input.snapshot.adminNotifications,
    note: input.planInput.note
  });

  return {
    notifications,
    plan,
    selectedRisks,
    shouldNotifyOwners
  };
}

export function applyRiskRemediationPlanCreationSnapshotPatch(input: {
  notifications: AdminNotification[];
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    adminNotifications: input.notifications.length
      ? [...input.notifications, ...input.snapshot.adminNotifications]
      : input.snapshot.adminNotifications
  };
}

export function riskRemediationPlanCreatedAuditMetadata(input: {
  notificationsCreated: number;
  plan: CreateRiskRemediationPlanResult["plan"];
  selectedRiskCount: number;
  shouldNotifyOwners: boolean;
}): Record<string, boolean | number> {
  return {
    critical: input.plan.critical,
    notificationsCreated: input.notificationsCreated,
    notifyOwners: input.shouldNotifyOwners,
    selectedRiskCount: input.selectedRiskCount,
    warning: input.plan.warning
  };
}

export async function runRiskRemediationPlanCreationWorkflow<
  Actor extends EnterpriseRiskRemediationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RiskRemediationPlanCreationWorkflowDependencies<Actor>;
  request: CreateRiskRemediationPlanInput;
}): Promise<CreateRiskRemediationPlanResult> {
  const request = validateCreateRiskRemediationPlanInput(input.request);
  const actor = validateRiskRemediationActor(input.actor);
  const usePostgresAuthoritativePersistence = assertPostgresRiskRemediationPersistenceAuthority(input);

  if (usePostgresAuthoritativePersistence) {
    assertRiskRemediationSnapshotTenantScoped(
      actor,
      input.baseSnapshot,
      "Risk remediation base snapshot"
    );
    const register = input.dependencies.buildEnterpriseRiskRegister(input.baseSnapshot);
    const artifacts = buildRiskRemediationPlanCreationArtifacts({
      snapshot: input.baseSnapshot,
      actor,
      planInput: request,
      register
    });
    const patchedSnapshot = applyRiskRemediationPlanCreationSnapshotPatch({
      notifications: artifacts.notifications,
      snapshot: input.baseSnapshot
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "risk.remediation_plan.created",
        "enterprise",
        input.baseSnapshot.tenant.id,
        riskRemediationPlanCreatedAuditMetadata({
          notificationsCreated: artifacts.notifications.length,
          plan: artifacts.plan,
          selectedRiskCount: artifacts.selectedRisks.length,
          shouldNotifyOwners: artifacts.shouldNotifyOwners
        })
      )
    ];
    const persistedSnapshot = await input.dependencies.persistRiskRemediationPlanToPostgres({
      auditLog,
      snapshot: patchedSnapshot
    });
    assertRiskRemediationSnapshotTenantScoped(
      actor,
      persistedSnapshot,
      "Persisted risk remediation snapshot"
    );

    return {
      snapshot: persistedSnapshot,
      register: input.dependencies.buildEnterpriseRiskRegister(persistedSnapshot),
      plan: artifacts.plan
    };
  }

  let plan: CreateRiskRemediationPlanResult["plan"] | undefined;

  if (input.baseSnapshot) {
    assertRiskRemediationSnapshotTenantScoped(
      actor,
      input.baseSnapshot,
      "Risk remediation base snapshot"
    );
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;

    assertRiskRemediationSnapshotTenantScoped(
      actor,
      liveSnapshot,
      "Risk remediation live snapshot"
    );

    const register = input.dependencies.buildEnterpriseRiskRegister(liveSnapshot);
    const artifacts = buildRiskRemediationPlanCreationArtifacts({
      snapshot: liveSnapshot,
      actor,
      planInput: request,
      register
    });
    plan = artifacts.plan;

    return {
      ...stateToUpdate,
      snapshot: applyRiskRemediationPlanCreationSnapshotPatch({
        notifications: artifacts.notifications,
        snapshot: liveSnapshot
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "risk.remediation_plan.created",
          "enterprise",
          liveSnapshot.tenant.id,
          riskRemediationPlanCreatedAuditMetadata({
            notificationsCreated: artifacts.notifications.length,
            plan: artifacts.plan,
            selectedRiskCount: artifacts.selectedRisks.length,
            shouldNotifyOwners: artifacts.shouldNotifyOwners
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  const register = input.dependencies.buildEnterpriseRiskRegister(state.snapshot);

  return {
    snapshot: state.snapshot,
    register,
    plan:
      plan ??
      buildRiskRemediationPlan({
        snapshot: state.snapshot,
        actor,
        selectedRisks: [],
        notifications: [],
        existingNotifications: state.snapshot.adminNotifications,
        note: request.note
      })
  };
}

export function buildRiskRemediationPlanFromAudit(
  snapshot: EnterpriseSnapshot,
  register: EnterpriseRiskRegister,
  auditLog: AuditLogEntry[]
): EnterpriseRiskRemediationPlan | undefined {
  const latestPlanAudit = auditLog.find((entry) => entry.action === "risk.remediation_plan.created");

  if (!latestPlanAudit) {
    return undefined;
  }

  const selectedRiskCount = Number(latestPlanAudit.metadata?.selectedRiskCount ?? 0);
  const selectedRisks = register.items
    .filter((risk) => risk.status === "open" || risk.severity === "critical")
    .slice(0, Math.max(0, selectedRiskCount));

  return buildRiskRemediationPlan({
    snapshot,
    actor: {
      id: latestPlanAudit.actorId,
      tenantId: latestPlanAudit.tenantId ?? snapshot.tenant.id,
      name: latestPlanAudit.actorName
    },
    selectedRisks,
    notifications: [],
    existingNotifications: snapshot.adminNotifications,
    note: "Latest remediation plan reconstructed from audit evidence."
  });
}

function defaultRiskNotificationId(): string {
  return `notification_risk_${Date.now()}_${randomUUID().slice(0, 8)}`;
}
