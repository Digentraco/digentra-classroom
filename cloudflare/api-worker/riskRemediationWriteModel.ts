import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerAdminNotificationStatus } from "./adminNotificationPrimitives";
import type { WorkerCreateRiskRemediationPlanInput } from "./riskRemediationPlanPrimitives";

export type { WorkerCreateRiskRemediationPlanInput } from "./riskRemediationPlanPrimitives";

/**
 * Slice S30 extracts the risk remediation write boundary. The risk register
 * read model remains injected because the read route and launch readiness
 * domains still share it.
 */

type AuditMetadata = Record<string, boolean | null | number | string>;
type JsonObject = Record<string, unknown>;
type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";
type WorkerAdminNotificationCategory =
  | "roster_sync"
  | "roster_import"
  | "launch_readiness"
  | "customer_success"
  | "review_queue"
  | "incident_response"
  | "service_health"
  | "security"
  | "policy"
  | "billing";
type WorkerRiskSeverity = "info" | "warning" | "critical";
type WorkerRiskStatus = "open" | "watch" | "resolved";
type WorkerRiskCategory =
  | "ai_safety"
  | "policy"
  | "launch"
  | "security"
  | "incident_response"
  | "service_health"
  | "continuity"
  | "legal_privacy"
  | "support_sla"
  | "accessibility"
  | "billing"
  | "capacity"
  | "data_governance"
  | "customer_health";

export type WorkerSessionAuthority = JsonObject & {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerOperationalRecordWrite = JsonObject & {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export type UsageOperationalRecordRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version?: string | null;
  payload_sha256?: string | null;
  record_type?: string | null;
  severity?: string | null;
  status?: string | null;
  title?: string | null;
  updated_at?: Date | string | null;
};

export type WorkerAdminNotification = {
  category: WorkerAdminNotificationCategory;
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: WorkerAdminNotificationSeverity;
  status: WorkerAdminNotificationStatus;
  tenantId: string;
  title: string;
};

export type WorkerRiskItem = {
  category: WorkerRiskCategory;
  detectedAt: string;
  entityId?: string;
  entityType?: string;
  evidence?: string;
  id: string;
  message: string;
  ownerRole?: EnterpriseRole;
  recommendedAction: string;
  severity: WorkerRiskSeverity;
  status: WorkerRiskStatus;
  title: string;
};

export type WorkerRiskRegister = {
  critical: number;
  generatedAt: string;
  info: number;
  items: WorkerRiskItem[];
  open: number;
  resolved: number;
  tenantId: string;
  topRisks: WorkerRiskItem[];
  total: number;
  warning: number;
  watch: number;
};

export type WorkerRiskRemediationPlan = {
  actions: {
    category: WorkerRiskCategory;
    entityId?: string;
    entityType?: string;
    notificationId?: string;
    ownerRole?: EnterpriseRole;
    recommendedAction: string;
    riskId: string;
    severity: WorkerRiskSeverity;
    status: WorkerRiskStatus;
    title: string;
  }[];
  createdById: string;
  createdByName: string;
  critical: number;
  generatedAt: string;
  info: number;
  note?: string;
  notificationsCreated: number;
  recommendedSequence: string[];
  selectedRiskCount: number;
  tenantId: string;
  warning: number;
};

export type RiskRegisterTenantProfile = JsonObject;
export type LaunchOperationsPolicy = JsonObject;
export type WorkerAiSafetyEvaluation = JsonObject;
export type WorkerAiSafetyEvaluationRow = QueryResultRow;

type WorkerRiskRemediationPlanWriteInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  generatedAt: Date;
  request: Request;
  requestBody: WorkerCreateRiskRemediationPlanInput;
  requestId: string;
  tenantExternalKey: string;
};

export type RiskRemediationWriteModelDependencies<Config> = {
  adminNotificationFromOperationalRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): Promise<WorkerAdminNotification>;
  aiSafetyEvaluationFromRow(
    row: WorkerAiSafetyEvaluationRow,
    tenantExternalKey: string
  ): WorkerAiSafetyEvaluation;
  aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): WorkerAiSafetyEvaluationRow;
  aiSafetyEvaluationsReadModelSql: string;
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: AuditMetadata;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "implementation.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildRiskRegister(input: {
    aiSafetyEvaluations: WorkerAiSafetyEvaluation[];
    generatedAt: string;
    operationalRows: UsageOperationalRecordRow[];
    policy: LaunchOperationsPolicy;
    tenantExternalKey: string;
    tenantProfile: RiskRegisterTenantProfile;
  }): Promise<WorkerRiskRegister>;
  createAuthorizationError(status: WorkerAuthorizationStatus, code: string): Error;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchOperationsPolicy;
  launchOperationsPolicyReadModelSql: string;
  requiredSessionProof(request: Request): string;
  riskRegisterOperationalReadModelSql: string;
  riskRegisterOperationalRecordTypes: readonly string[];
  riskRegisterTenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): RiskRegisterTenantProfile;
  riskRegisterVerifiedOperationalRows(
    rows: QueryResultRow[],
    tenantExternalKey: string
  ): Promise<UsageOperationalRecordRow[]>;
  serviceName: string;
  sha256Hex(input: string): Promise<string>;
  tenantExternalKeyToUuid(kind: "enterprise_tenant", externalKey: string): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
};

const riskRemediationTenantProfileForUpdateSql = `
SELECT external_key, name, billing_status, settings
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
FOR UPDATE
`;
const riskRemediationActiveAdminNotificationsForUpdateSql = `
SELECT external_key, record_type, status, title, severity, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'admin_notification'
  AND COALESCE(records.status, 'unread') <> 'resolved'
  AND records.deleted_at IS NULL
ORDER BY records.updated_at DESC, records.external_key ASC
FOR UPDATE OF records
`;

function workerRiskNotificationCategory(
  category: WorkerRiskCategory
): WorkerAdminNotificationCategory {
  if (category === "launch") {
    return "launch_readiness";
  }

  if (category === "billing" || category === "capacity") {
    return "billing";
  }

  if (category === "customer_health") {
    return "customer_success";
  }

  if (category === "security" || category === "incident_response" || category === "service_health") {
    return category === "security" ? "security" : category;
  }

  return "policy";
}

function workerRiskNotificationEntityType(entityType?: string): string | undefined {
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

function workerRiskNotificationKey(input: {
  category: WorkerAdminNotificationCategory;
  entityId?: string;
  entityType?: string;
  title: string;
}): string {
  return `${input.category}:${input.entityType ?? "none"}:${input.entityId ?? "none"}:${input.title}`;
}

function selectWorkerRiskRemediationItems(
  input: WorkerCreateRiskRemediationPlanInput,
  register: WorkerRiskRegister
): WorkerRiskItem[] {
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

async function workerRiskNotificationId(
  dependencies: { sha256Hex(input: string): Promise<string> },
  input: {
    entityId: string;
    tenantExternalKey: string;
    title: string;
  }
): Promise<string> {
  const hash = await dependencies.sha256Hex([
    input.tenantExternalKey,
    input.entityId,
    input.title
  ].join(":"));

  return `notification_risk_${hash.slice(0, 32)}`;
}

async function buildWorkerRiskRemediationNotifications(input: {
  activeNotifications: WorkerAdminNotification[];
  now: string;
  requestBody: WorkerCreateRiskRemediationPlanInput;
  selectedRisks: WorkerRiskItem[];
  sha256Hex(input: string): Promise<string>;
  tenantExternalKey: string;
}): Promise<WorkerAdminNotification[]> {
  if (input.requestBody.notifyOwners === false) {
    return [];
  }

  const activeNotificationKeys = new Set(
    input.activeNotifications
      .filter((notification) => notification.status !== "resolved")
      .map((notification) =>
        workerRiskNotificationKey({
          category: notification.category,
          entityId: notification.entityId,
          entityType: notification.entityType,
          title: notification.title
        })
      )
  );
  const notifications: WorkerAdminNotification[] = [];

  for (const risk of input.selectedRisks) {
    const category = workerRiskNotificationCategory(risk.category);
    const entityType = workerRiskNotificationEntityType(risk.entityType);
    const entityId = risk.entityId ?? risk.id;
    const title = `Risk remediation: ${risk.title}`;
    const notificationKey = workerRiskNotificationKey({
      category,
      entityId,
      entityType,
      title
    });

    if (activeNotificationKeys.has(notificationKey)) {
      continue;
    }

    activeNotificationKeys.add(notificationKey);
    notifications.push({
      category,
      createdAt: input.now,
      entityId,
      ...(entityType ? { entityType } : {}),
      id: await workerRiskNotificationId(input, {
        entityId,
        tenantExternalKey: input.tenantExternalKey,
        title
      }),
      message: risk.recommendedAction,
      severity: risk.severity,
      status: "unread",
      tenantId: input.tenantExternalKey,
      title
    });
  }

  return notifications;
}

function uniqueWorkerRiskStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)));
}

function buildWorkerRiskRemediationPlanForRequest(input: {
  activeNotifications: WorkerAdminNotification[];
  authority: WorkerSessionAuthority;
  generatedAt: string;
  notifications: WorkerAdminNotification[];
  requestBody: WorkerCreateRiskRemediationPlanInput;
  selectedRisks: WorkerRiskItem[];
  tenantExternalKey: string;
}): WorkerRiskRemediationPlan {
  const notificationByKey = new Map(
    [...input.notifications, ...input.activeNotifications].map((notification) => [
      workerRiskNotificationKey({
        category: notification.category,
        entityId: notification.entityId,
        entityType: notification.entityType,
        title: notification.title
      }),
      notification
    ])
  );
  const actions: WorkerRiskRemediationPlan["actions"] = input.selectedRisks.map((risk) => {
    const category = workerRiskNotificationCategory(risk.category);
    const entityType = workerRiskNotificationEntityType(risk.entityType);
    const title = `Risk remediation: ${risk.title}`;
    const notification = notificationByKey.get(
      workerRiskNotificationKey({
        category,
        entityId: risk.entityId ?? risk.id,
        entityType,
        title
      })
    );

    return {
      category: risk.category,
      ...(risk.entityId ? { entityId: risk.entityId } : {}),
      ...(risk.entityType ? { entityType: risk.entityType } : {}),
      ...(notification ? { notificationId: notification.id } : {}),
      ...(risk.ownerRole ? { ownerRole: risk.ownerRole } : {}),
      recommendedAction: risk.recommendedAction,
      riskId: risk.id,
      severity: risk.severity,
      status: risk.status,
      title: risk.title
    };
  });

  return {
    actions,
    createdById: input.authority.userExternalKey,
    createdByName: input.authority.userName,
    critical: input.selectedRisks.filter((risk) => risk.severity === "critical").length,
    generatedAt: input.generatedAt,
    info: input.selectedRisks.filter((risk) => risk.severity === "info").length,
    ...(input.requestBody.note ? { note: input.requestBody.note } : {}),
    notificationsCreated: input.notifications.length,
    recommendedSequence: uniqueWorkerRiskStrings([
      "Assign accountable owners for all critical risk items.",
      ...input.selectedRisks.map((risk) => risk.recommendedAction),
      "Run the enterprise risk register again after remediation evidence is captured."
    ]).slice(0, 8),
    selectedRiskCount: input.selectedRisks.length,
    tenantId: input.tenantExternalKey,
    warning: input.selectedRisks.filter((risk) => risk.severity === "warning").length
  };
}

function workerRiskRemediationAuditMetadata(input: {
  notificationsCreated: number;
  plan: WorkerRiskRemediationPlan;
  shouldNotifyOwners: boolean;
}): Record<string, string | number | boolean | null> {
  return {
    critical: input.plan.critical,
    notificationsCreated: input.notificationsCreated,
    notifyOwners: input.shouldNotifyOwners,
    selectedRiskCount: input.plan.selectedRiskCount,
    warning: input.plan.warning
  };
}

export function createRiskRemediationWriteModel<Config>(
  dependencies: RiskRemediationWriteModelDependencies<Config>
) {
  async function createRiskRemediationPlanInPostgres(
    input: WorkerRiskRemediationPlanWriteInput<Config>
  ): Promise<{
    notifications: WorkerAdminNotification[];
    plan: WorkerRiskRemediationPlan;
    register: WorkerRiskRegister;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "risk_remediation_plan_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "risk_remediation_plan_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.generatedAt,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantProfileResult = await client.query(riskRemediationTenantProfileForUpdateSql, [
          tenantUuid
        ]);
        const tenantProfileRow = tenantProfileResult.rows[0];

        if (!tenantProfileRow) {
          throw dependencies.createAuthorizationError(404, "tenant_not_found");
        }

        const launchPolicyResult = await client.query(
          dependencies.launchOperationsPolicyReadModelSql,
          [tenantUuid]
        );
        const operationalResult = await client.query(
          dependencies.riskRegisterOperationalReadModelSql,
          [tenantUuid, [...dependencies.riskRegisterOperationalRecordTypes]]
        );
        const aiSafetyResult = await client.query(dependencies.aiSafetyEvaluationsReadModelSql, [
          tenantUuid
        ]);
        const activeNotificationResult = await client.query(
          riskRemediationActiveAdminNotificationsForUpdateSql,
          [tenantUuid]
        );
        const operationalRows = await dependencies.riskRegisterVerifiedOperationalRows(
          operationalResult.rows,
          input.tenantExternalKey
        );
        const activeNotifications = await Promise.all(
          activeNotificationResult.rows.map((row) =>
            dependencies.adminNotificationFromOperationalRow({
              row,
              tenantExternalKey: input.tenantExternalKey
            })
          )
        );
        const generatedAt = input.generatedAt.toISOString();
        const register = await dependencies.buildRiskRegister({
          aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
            dependencies.aiSafetyEvaluationFromRow(
              dependencies.aiSafetyEvaluationRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          generatedAt,
          operationalRows,
          policy: dependencies.launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.riskRegisterTenantProfileFromRow(
            tenantProfileRow,
            input.tenantExternalKey
          )
        });
        const selectedRisks = selectWorkerRiskRemediationItems(input.requestBody, register);
        const notifications = await buildWorkerRiskRemediationNotifications({
          activeNotifications,
          now: generatedAt,
          requestBody: input.requestBody,
          selectedRisks,
          sha256Hex: dependencies.sha256Hex,
          tenantExternalKey: input.tenantExternalKey
        });
        const plan = buildWorkerRiskRemediationPlanForRequest({
          activeNotifications,
          authority,
          generatedAt,
          notifications,
          requestBody: input.requestBody,
          selectedRisks,
          tenantExternalKey: input.tenantExternalKey
        });

        for (const notification of notifications) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.workerAdminNotificationRecordWrite({
              notification,
              occurredAt: generatedAt
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "risk.remediation_plan.created",
          authority,
          client,
          createdAt: input.generatedAt,
          entityId: input.tenantExternalKey,
          entityType: "enterprise",
          metadata: workerRiskRemediationAuditMetadata({
            notificationsCreated: notifications.length,
            plan,
            shouldNotifyOwners: input.requestBody.notifyOwners !== false
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          notifications,
          plan,
          register
        };
      }
    });
  }

  return {
    createRiskRemediationPlanInPostgres
  };
}
