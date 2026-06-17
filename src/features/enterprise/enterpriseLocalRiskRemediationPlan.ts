import {
  AdminNotification,
  AuditLogEntry,
  CreateRiskRemediationPlanInput,
  CreateRiskRemediationPlanResult,
  EnterpriseRiskItem,
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "./types";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";

export interface BuildLocalRiskRemediationPlanInput {
  snapshot: EnterpriseSnapshot;
  selectedRisks: EnterpriseRiskItem[];
  notifications: AdminNotification[];
  existingNotifications: AdminNotification[];
  actorId: string;
  now?: string;
  note?: string;
}

export interface BuildLocalRiskRemediationPlanFromAuditInput {
  snapshot: EnterpriseSnapshot;
  register: EnterpriseRiskRegister;
  auditLog: AuditLogEntry[];
  actorId: string;
  now?: string;
}

export interface RunLocalRiskRemediationPlanCreationInput {
  input?: CreateRiskRemediationPlanInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  register: EnterpriseRiskRegister;
  actorId: string;
  now?: string;
  notificationIdForRisk?: (risk: EnterpriseRiskItem) => string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalRiskRemediationPlanCreationResult
  extends CreateRiskRemediationPlanResult {
  auditLog: AuditLogEntry[];
  notifications: AdminNotification[];
  selectedRisks: EnterpriseRiskItem[];
}

export function localRiskNotificationCategory(
  category: EnterpriseRiskItem["category"]
): AdminNotification["category"] {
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

export function localRiskNotificationEntityType(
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

export function selectLocalRiskRemediationItems(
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

export function localRiskNotificationKey(input: {
  category: AdminNotification["category"];
  entityType?: AdminNotification["entityType"];
  entityId?: string;
  title: string;
}): string {
  return `${input.category}:${input.entityType ?? "none"}:${input.entityId ?? "none"}:${input.title}`;
}

function uniqueLocalRiskStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)));
}

export function buildLocalRiskRemediationPlan({
  snapshot,
  selectedRisks,
  notifications,
  existingNotifications,
  actorId,
  now = new Date().toISOString(),
  note
}: BuildLocalRiskRemediationPlanInput): CreateRiskRemediationPlanResult["plan"] {
  const notificationByKey = new Map(
    [...notifications, ...existingNotifications].map((notification) => [
      localRiskNotificationKey({
        category: notification.category,
        entityType: notification.entityType,
        entityId: notification.entityId,
        title: notification.title
      }),
      notification
    ])
  );
  const actions = selectedRisks.map((risk) => {
    const category = localRiskNotificationCategory(risk.category);
    const entityType = localRiskNotificationEntityType(risk.entityType);
    const title = `Risk remediation: ${risk.title}`;
    const notification = notificationByKey.get(
      localRiskNotificationKey({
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
    tenantId: snapshot.tenant.id,
    generatedAt: now,
    createdById: actorId,
    createdByName: snapshot.user.name,
    selectedRiskCount: selectedRisks.length,
    critical: selectedRisks.filter((risk) => risk.severity === "critical").length,
    warning: selectedRisks.filter((risk) => risk.severity === "warning").length,
    info: selectedRisks.filter((risk) => risk.severity === "info").length,
    notificationsCreated: notifications.length,
    recommendedSequence: uniqueLocalRiskStrings([
      "Assign accountable owners for all critical risk items.",
      ...selectedRisks.map((risk) => risk.recommendedAction),
      "Run the enterprise risk register again after remediation evidence is captured."
    ]).slice(0, 8),
    actions,
    note: note?.trim() || undefined
  };
}

export function buildLocalRiskRemediationPlanFromAudit({
  snapshot,
  register,
  auditLog,
  actorId,
  now
}: BuildLocalRiskRemediationPlanFromAuditInput): CreateRiskRemediationPlanResult["plan"] | undefined {
  const latestPlanAudit = auditLog.find((entry) => entry.action === "risk.remediation_plan.created");

  if (!latestPlanAudit) {
    return undefined;
  }

  const selectedRiskCount = Number(latestPlanAudit.metadata?.selectedRiskCount ?? 0);
  const selectedRisks = register.items
    .filter((risk) => risk.status === "open" || risk.severity === "critical")
    .slice(0, Math.max(0, selectedRiskCount));

  return buildLocalRiskRemediationPlan({
    snapshot,
    selectedRisks,
    notifications: [],
    existingNotifications: snapshot.adminNotifications,
    actorId,
    now,
    note: "Latest remediation plan reconstructed from audit evidence."
  });
}

export function runLocalRiskRemediationPlanCreation({
  input = {},
  snapshot,
  auditLog,
  register,
  actorId,
  now = new Date().toISOString(),
  notificationIdForRisk = () => `notification_risk_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`,
  createAuditLogEntry
}: RunLocalRiskRemediationPlanCreationInput): RunLocalRiskRemediationPlanCreationResult {
  const selectedRisks = selectLocalRiskRemediationItems(register, input);
  const shouldNotifyOwners = input.notifyOwners !== false;
  const existingNotificationKeys = new Set(
    snapshot.adminNotifications
      .filter((notification) => notification.status !== "resolved")
      .map((notification) =>
        localRiskNotificationKey({
          category: notification.category,
          entityType: notification.entityType,
          entityId: notification.entityId,
          title: notification.title
        })
      )
  );
  const notifications: AdminNotification[] = shouldNotifyOwners
    ? selectedRisks.flatMap((risk) => {
        const category = localRiskNotificationCategory(risk.category);
        const entityType = localRiskNotificationEntityType(risk.entityType);
        const title = `Risk remediation: ${risk.title}`;
        const entityId = risk.entityId ?? risk.id;
        const notificationKey = localRiskNotificationKey({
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
            id: notificationIdForRisk(risk),
            tenantId: snapshot.tenant.id,
            category,
            severity: risk.severity,
            status: "unread",
            title,
            message: risk.recommendedAction,
            entityType,
            entityId,
            createdAt: now
          } satisfies AdminNotification
        ];
      })
    : [];
  const plan = buildLocalRiskRemediationPlan({
    snapshot,
    selectedRisks,
    notifications,
    existingNotifications: snapshot.adminNotifications,
    actorId,
    now,
    note: input.note
  });
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    adminNotifications: notifications.length
      ? [...notifications, ...snapshot.adminNotifications]
      : snapshot.adminNotifications
  });
  const nextAuditLog = [
    createAuditLogEntry("risk.remediation_plan.created", "enterprise", nextSnapshot.tenant.id, {
      selectedRiskCount: selectedRisks.length,
      critical: plan.critical,
      warning: plan.warning,
      notificationsCreated: notifications.length,
      notifyOwners: shouldNotifyOwners
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    register,
    plan,
    notifications,
    selectedRisks
  };
}
