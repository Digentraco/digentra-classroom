import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerAdminNotificationStatus } from "./adminNotificationPrimitives";
import type { WorkerPolicyViolationStatusInput } from "./policyViolationStatusPrimitives";
import type { WorkerPolicyViolationWorkOrdersInput } from "./policyViolationWorkOrderPrimitives";

export type { WorkerPolicyViolationStatusInput } from "./policyViolationStatusPrimitives";
export type { WorkerPolicyViolationWorkOrdersInput } from "./policyViolationWorkOrderPrimitives";

/**
 * Slice S28 extracts the customer-success and compliance write boundary:
 * tenant health review, customer success milestone updates, compliance policy
 * rule lifecycle updates, policy violation status updates, and policy
 * remediation work-order creation.
 *
 * Several helpers here are intentionally still injected because S27 launch
 * readiness uses the same domain helpers. Those shared helpers stay owned by
 * the Worker shell until a later shared-helper consolidation slice.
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
type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";
type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";
type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";
type LaunchWorkOrderSlaEventType =
  | "due_soon"
  | "overdue"
  | "breach_escalated"
  | "due_date_changed";
type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
type OrganizationUnitType = "district" | "school" | "department";
type PolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
type PolicyRuleApprovalStatus = "draft" | "pending_approval" | "approved" | "rejected";
type PolicyRuleEffect = "allow" | "block" | "require_approval";
type PolicyRuleStatus = "enabled" | "disabled";
type PolicySeverity = "info" | "warning" | "critical";
type PolicyViolationStatus = "open" | "acknowledged" | "resolved";
type WorkerCustomerSuccessLifecycleStage = "implementation" | "launch" | "adoption" | "renewal";
type WorkerCustomerSuccessMilestoneStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "blocked";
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
type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";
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

export type WorkerTenantHealthSignal = {
  evidence?: string;
  id: string;
  label: string;
  message: string;
  scoreImpact?: number;
  status: "positive" | "watch" | "risk";
};

export type WorkerTenantHealthScore = {
  daysToRenewal: number;
  generatedAt: string;
  recommendedActions: string[];
  renewalAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
  score: number;
  signals: WorkerTenantHealthSignal[];
  status: "healthy" | "watch" | "at_risk" | "critical";
  tenantId?: string;
};

export type WorkerCustomerSuccessMilestone = {
  completedAt?: string;
  dueAt?: string;
  id: string;
  note?: string;
  ownerRole: EnterpriseRole;
  status: WorkerCustomerSuccessMilestoneStatus;
  title: string;
  updatedAt?: string;
};

export type WorkerCustomerSuccessPlan = {
  goals: string[];
  lifecycleStage: WorkerCustomerSuccessLifecycleStage;
  milestones: WorkerCustomerSuccessMilestone[];
  ownerName: string;
  tenantId: string;
  updatedAt: string;
};

export type WorkerCustomerSuccessMilestoneInput = {
  id: string;
  note?: string;
  status: WorkerCustomerSuccessMilestoneStatus;
};

export type WorkerCompliancePolicyRuleVersion = {
  approvedAt?: string;
  approvedByName?: string;
  approvalStatus: PolicyRuleApprovalStatus;
  changeSummary?: string;
  createdAt: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  organizationUnitIds?: string[];
  severity: PolicySeverity;
  status: PolicyRuleStatus;
  version: number;
};

export type WorkerCompliancePolicyRule = {
  action: PolicyAction;
  approvedAt?: string;
  approvedByName?: string;
  approvalStatus?: PolicyRuleApprovalStatus;
  changeSummary?: string;
  description: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  id: string;
  name: string;
  organizationUnitIds?: string[];
  previousVersion?: number;
  rollbackVersion?: number;
  severity: PolicySeverity;
  status: PolicyRuleStatus;
  tenantId?: string;
  updatedAt?: string;
  version?: number;
  versionHistory?: WorkerCompliancePolicyRuleVersion[];
};

export type WorkerCompliancePolicyRuleInput = {
  approvalStatus?: PolicyRuleApprovalStatus;
  changeSummary?: string;
  effect: PolicyRuleEffect;
  effectiveAt?: string;
  id: string;
  organizationUnitIds?: string[];
  rollbackVersion?: number;
  severity: PolicySeverity;
  status: PolicyRuleStatus;
};

export type WorkerPolicyViolation = {
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  action: PolicyAction;
  actorId: string;
  actorName: string;
  createdAt: string;
  decisionId: string;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  severity: PolicySeverity;
  status: PolicyViolationStatus;
  tenantId: string;
};

export type WorkerOrganizationUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  type: OrganizationUnitType;
};

export type LaunchWorkOrderAssignmentEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  nextOwnerName: string;
  nextOwnerUserId: string;
  note?: string;
  previousOwnerName?: string;
  previousOwnerUserId?: string;
};

export type LaunchWorkOrderEscalationEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  level: number;
  notificationId?: string;
  reason: string;
};

export type LaunchWorkOrderSlaEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  nextDueAt?: string;
  notificationId?: string;
  previousDueAt?: string;
  type: LaunchWorkOrderSlaEventType;
};

export type LaunchWorkOrder = {
  assignmentHistory?: LaunchWorkOrderAssignmentEvent[];
  category: LaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  escalationHistory?: LaunchWorkOrderEscalationEvent[];
  escalationLevel?: number;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: LaunchWorkOrderPriority;
  slaBreachedAt?: string;
  slaEvents?: LaunchWorkOrderSlaEvent[];
  slaStatus?: LaunchWorkOrderSlaStatus;
  sourceAction?: string;
  sourceApprovalRequirementId?: string;
  sourceNotificationId?: string;
  sourcePolicyViolationId?: string;
  status: LaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

export type LaunchWorkOrderQueueSummary = {
  assignedToMe: number;
  averageHoursOpen: number;
  blocked: number;
  breached: number;
  canManageAll: boolean;
  completed: number;
  dueSoon: number;
  generatedAt: string;
  inProgress: number;
  maxEscalationLevel: number;
  open: number;
  overdue: number;
  slaReviewRecommended: boolean;
  tenantId: string;
  total: number;
  unassigned: number;
  urgent: number;
  visibleOrganizationUnitId?: string;
};

export type CustomerComplianceWriteModelDependencies<Config> = {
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
  applyCompliancePolicyRuleLifecycleUpdate(input: {
    actorName?: string;
    existingRule: WorkerCompliancePolicyRule;
    organizationUnitIds?: string[];
    request: WorkerCompliancePolicyRuleInput;
    rollbackTarget?: WorkerCompliancePolicyRuleVersion;
    updatedAt: string;
  }): WorkerCompliancePolicyRule;
  applyWorkerCustomerSuccessMilestoneUpdate(input: {
    milestone: WorkerCustomerSuccessMilestone;
    now: string;
    request: WorkerCustomerSuccessMilestoneInput;
  }): WorkerCustomerSuccessMilestone;
  applyWorkerPolicyViolationStatusUpdate(input: {
    actorName: string;
    now: string;
    request: WorkerPolicyViolationStatusInput;
    violation: WorkerPolicyViolation;
  }): WorkerPolicyViolation;
  applyWorkerTenantHealthReview(input: {
    actorName: string;
    now: string;
    tenantHealth: WorkerTenantHealthScore;
  }): WorkerTenantHealthScore;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: string;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildLaunchWorkOrderQueueSummary(input: {
    authority: WorkerSessionAuthority;
    organizationUnits: WorkerOrganizationUnit[];
    policy: unknown;
    tenantExternalKey: string;
    workOrders: LaunchWorkOrder[];
  }): LaunchWorkOrderQueueSummary;
  buildWorkerPolicyViolationWorkOrder(input: {
    authority: WorkerSessionAuthority;
    note?: string;
    now: string;
    organizationUnits: WorkerOrganizationUnit[];
    tenantExternalKey: string;
    violation: WorkerPolicyViolation;
  }): LaunchWorkOrder;
  canManageAllLaunchWorkOrdersForAuthority(authority: WorkerSessionAuthority): boolean;
  compliancePolicyOrganizationUnitCountSql: string;
  compliancePolicyRuleForUpdateSql: string;
  compliancePolicyRuleFromRow(input: {
    row: UsageOperationalRecordRow;
    ruleId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCompliancePolicyRule>;
  createAuthorizationError(status: WorkerAuthorizationStatus, code: string): Error;
  customerSuccessMilestoneRecordWrite(input: {
    externalKey: string;
    occurredAt: string;
    plan: WorkerCustomerSuccessPlan;
    status: string | null | undefined;
    title: string | null | undefined;
  }): WorkerOperationalRecordWrite;
  customerSuccessMilestoneUpdatedAuditMetadata(input: {
    previousMilestone: WorkerCustomerSuccessMilestone;
    request: WorkerCustomerSuccessMilestoneInput;
    updatedMilestone: WorkerCustomerSuccessMilestone;
  }): AuditMetadata;
  customerSuccessPlanForUpdateSql: string;
  customerSuccessPlanFromRowForUpdate(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerCustomerSuccessPlan>;
  findCompliancePolicyRollbackVersion(input: {
    rule: WorkerCompliancePolicyRule;
    rollbackVersion?: number;
    updatedAt: string;
  }): WorkerCompliancePolicyRuleVersion | undefined;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): unknown;
  launchOperationsPolicyReadModelSql: string;
  launchWorkOrderFromRow(row: QueryResultRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): QueryResultRow;
  launchWorkOrderSlaReviewForUpdateSql: string;
  policyViolationForStatusForUpdateSql: string;
  policyViolationFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerPolicyViolation>;
  policyViolationRecordWrite(input: {
    occurredAt: string;
    violation: WorkerPolicyViolation;
  }): WorkerOperationalRecordWrite;
  policyViolationStatusAuditAction(request: WorkerPolicyViolationStatusInput): string;
  policyViolationStatusAuditMetadata(input: {
    request: WorkerPolicyViolationStatusInput;
    violation: WorkerPolicyViolation;
  }): AuditMetadata;
  policyViolationsForWorkOrdersForUpdateSql: string;
  policyViolationWorkOrderCreatedAuditMetadata(workOrder: LaunchWorkOrder): AuditMetadata;
  policyViolationWorkOrdersCreatedAuditMetadata(input: {
    skippedViolationIds: string[];
    violationsToCreate: WorkerPolicyViolation[];
    workOrders: LaunchWorkOrder[];
  }): AuditMetadata;
  requiredSessionProof(request: Request): string;
  resolveLaunchWorkOrderOrganizationUnitUuid(input: {
    client: PostgresClientLike;
    existingOrganizationUnitUuid?: string | null;
    organizationUnitId: string;
    tenantUuid: string;
  }): Promise<string>;
  selectWorkerPolicyViolationsForWorkOrders(input: {
    existingWorkOrders: LaunchWorkOrder[];
    requestedViolationIds: Set<string>;
    violations: WorkerPolicyViolation[];
  }): {
    skippedViolationIds: string[];
    violationsToCreate: WorkerPolicyViolation[];
  };
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantHealthForUpdateSql: string;
  tenantHealthFromRowForUpdate(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerTenantHealthScore>;
  tenantHealthRecordWrite(input: {
    occurredAt: string;
    tenantExternalKey: string;
    tenantHealth: WorkerTenantHealthScore;
  }): WorkerOperationalRecordWrite;
  tenantHealthReviewAuditMetadata(tenantHealth: WorkerTenantHealthScore): AuditMetadata;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerLaunchWorkOrderRecordWrite(input: {
    occurredAt: string;
    workOrder: LaunchWorkOrder;
  }): WorkerOperationalRecordWrite;
  workerOrganizationUnitFromRow(row: QueryResultRow): WorkerOrganizationUnit;
  workerPolicyViolationWorkOrderNotification(input: {
    now: string;
    tenantExternalKey: string;
    workOrder: LaunchWorkOrder;
  }): WorkerAdminNotification;
  workerTenantHealthReviewNotification(input: {
    now: string;
    tenantExternalKey: string;
    tenantHealth: WorkerTenantHealthScore;
  }): Promise<WorkerAdminNotification | undefined>;
};

function rowCount(row: QueryResultRow | undefined, key: string): number {
  const value = row?.[key];

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function compliancePolicyRuleRecordWrite(input: {
  occurredAt: string;
  rule: WorkerCompliancePolicyRule;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.rule.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.rule },
    recordType: "compliance_policy",
    relatedEntityId: input.rule.id,
    relatedEntityType: "policy",
    severity: input.rule.severity,
    status: input.rule.status,
    title: input.rule.name
  };
}

function compliancePolicyRuleUpdatedAuditMetadata(input: {
  organizationUnitIds?: string[];
  request: WorkerCompliancePolicyRuleInput;
  rollbackTarget?: WorkerCompliancePolicyRuleVersion;
  updatedRule: WorkerCompliancePolicyRule;
}): AuditMetadata {
  return {
    approvalStatus: input.updatedRule.approvalStatus ?? null,
    approvedByName: input.updatedRule.approvedByName ?? null,
    changeSummary: input.updatedRule.changeSummary ?? null,
    effect: input.updatedRule.effect,
    effectiveAt: input.updatedRule.effectiveAt ?? null,
    organizationUnitIds: input.updatedRule.organizationUnitIds?.join(",") || null,
    previousVersion: input.updatedRule.previousVersion ?? null,
    requestedOrganizationUnitIds: input.organizationUnitIds?.join(",") || null,
    rollbackTargetStatus: input.rollbackTarget?.status ?? null,
    rollbackVersion: input.request.rollbackVersion ?? null,
    severity: input.updatedRule.severity,
    status: input.updatedRule.status,
    version: input.updatedRule.version ?? null
  };
}

export function createCustomerComplianceWriteModel<Config>(
  dependencies: CustomerComplianceWriteModelDependencies<Config>
): {
  createPolicyViolationWorkOrdersInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerPolicyViolationWorkOrdersInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    queue: LaunchWorkOrderQueueSummary;
    skippedViolationIds: string[];
    workOrders: LaunchWorkOrder[];
  }>;
  reviewTenantHealthInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    adminNotification?: WorkerAdminNotification;
    tenantHealth: WorkerTenantHealthScore;
  }>;
  updateCompliancePolicyRuleInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    policyRuleId: string;
    request: Request;
    requestBody: WorkerCompliancePolicyRuleInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCompliancePolicyRule>;
  updateCustomerSuccessMilestoneInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    milestoneId: string;
    now: Date;
    request: Request;
    requestBody: WorkerCustomerSuccessMilestoneInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    customerSuccessPlan: WorkerCustomerSuccessPlan;
    milestone: WorkerCustomerSuccessMilestone;
  }>;
  updatePolicyViolationStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    policyViolationId: string;
    request: Request;
    requestBody: WorkerPolicyViolationStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerPolicyViolation>;
} {
  async function assertCompliancePolicyOrganizationUnitScope(input: {
    client: PostgresClientLike;
    organizationUnitIds?: string[];
    tenantUuid: string;
  }): Promise<void> {
    if (!input.organizationUnitIds?.length) {
      return;
    }

    const result = await input.client.query(dependencies.compliancePolicyOrganizationUnitCountSql, [
      input.tenantUuid,
      input.organizationUnitIds
    ]);
    const matchingCount = rowCount(result.rows[0], "matching_count");

    if (matchingCount !== input.organizationUnitIds.length) {
      throw dependencies.createAuthorizationError(404, "organization_unit_not_found");
    }
  }

  async function reviewTenantHealthInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    adminNotification?: WorkerAdminNotification;
    tenantHealth: WorkerTenantHealthScore;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "tenant_health_review_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_health_review_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantHealthResult = await client.query(dependencies.tenantHealthForUpdateSql, [
          tenantUuid
        ]);
        const existingRow = tenantHealthResult.rows[0] as UsageOperationalRecordRow | undefined;

        if (!existingRow) {
          throw dependencies.createAuthorizationError(404, "tenant_health_not_found");
        }

        const existingHealth = await dependencies.tenantHealthFromRowForUpdate(
          existingRow,
          input.tenantExternalKey
        );
        const nowIso = input.now.toISOString();
        const reviewedHealth = dependencies.applyWorkerTenantHealthReview({
          actorName: authority.userName,
          now: nowIso,
          tenantHealth: existingHealth
        });
        const adminNotification = await dependencies.workerTenantHealthReviewNotification({
          now: nowIso,
          tenantExternalKey: input.tenantExternalKey,
          tenantHealth: reviewedHealth
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.tenantHealthRecordWrite({
            occurredAt: nowIso,
            tenantExternalKey: input.tenantExternalKey,
            tenantHealth: reviewedHealth
          }),
          tenantUuid
        });

        if (adminNotification) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.workerAdminNotificationRecordWrite({
              notification: adminNotification,
              occurredAt: nowIso
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "tenant.health.reviewed",
          authority,
          client,
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          entityType: "tenant_health",
          metadata: dependencies.tenantHealthReviewAuditMetadata(reviewedHealth),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          ...(adminNotification ? { adminNotification } : {}),
          tenantHealth: reviewedHealth
        };
      }
    });
  }

  async function updateCustomerSuccessMilestoneInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    milestoneId: string;
    now: Date;
    request: Request;
    requestBody: WorkerCustomerSuccessMilestoneInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    customerSuccessPlan: WorkerCustomerSuccessPlan;
    milestone: WorkerCustomerSuccessMilestone;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "customer_success_milestone_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "customer_success_milestone_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const planResult = await client.query(dependencies.customerSuccessPlanForUpdateSql, [
          tenantUuid
        ]);
        const existingRow = planResult.rows[0] as UsageOperationalRecordRow | undefined;

        if (!existingRow) {
          throw dependencies.createAuthorizationError(404, "customer_success_plan_not_found");
        }

        const existingPlan = await dependencies.customerSuccessPlanFromRowForUpdate(
          existingRow,
          input.tenantExternalKey
        );
        const existingMilestone = existingPlan.milestones.find(
          (milestone) => milestone.id === input.milestoneId
        );

        if (!existingMilestone) {
          throw dependencies.createAuthorizationError(404, "customer_success_milestone_not_found");
        }

        const nowIso = input.now.toISOString();
        const updatedMilestone = dependencies.applyWorkerCustomerSuccessMilestoneUpdate({
          milestone: existingMilestone,
          now: nowIso,
          request: input.requestBody
        });
        const updatedPlan: WorkerCustomerSuccessPlan = {
          ...existingPlan,
          milestones: existingPlan.milestones.map((milestone) =>
            milestone.id === input.milestoneId ? updatedMilestone : milestone
          ),
          updatedAt: nowIso
        };

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.customerSuccessMilestoneRecordWrite({
            externalKey: existingRow.external_key,
            occurredAt: nowIso,
            plan: updatedPlan,
            status: existingRow.status,
            title: existingRow.title
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "success.milestone.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedMilestone.id,
          entityType: "success_plan",
          metadata: dependencies.customerSuccessMilestoneUpdatedAuditMetadata({
            previousMilestone: existingMilestone,
            request: input.requestBody,
            updatedMilestone
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          customerSuccessPlan: updatedPlan,
          milestone: updatedMilestone
        };
      }
    });
  }

  async function updateCompliancePolicyRuleInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    policyRuleId: string;
    request: Request;
    requestBody: WorkerCompliancePolicyRuleInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCompliancePolicyRule> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "compliance_policy_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "compliance_policy_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const ruleResult = await client.query(dependencies.compliancePolicyRuleForUpdateSql, [
          tenantUuid,
          input.policyRuleId
        ]);
        const existingRow = ruleResult.rows[0] as UsageOperationalRecordRow | undefined;

        if (!existingRow) {
          throw dependencies.createAuthorizationError(404, "compliance_policy_rule_not_found");
        }

        const existingRule = await dependencies.compliancePolicyRuleFromRow({
          row: existingRow,
          ruleId: input.policyRuleId,
          tenantExternalKey: input.tenantExternalKey
        });
        const rollbackTarget = dependencies.findCompliancePolicyRollbackVersion({
          rule: existingRule,
          rollbackVersion: input.requestBody.rollbackVersion,
          updatedAt: input.now.toISOString()
        });

        if (input.requestBody.rollbackVersion && !rollbackTarget) {
          throw dependencies.createAuthorizationError(
            409,
            "compliance_policy_rollback_version_not_found"
          );
        }

        const scopedOrganizationUnitIds =
          rollbackTarget?.organizationUnitIds ?? input.requestBody.organizationUnitIds;

        await assertCompliancePolicyOrganizationUnitScope({
          client,
          organizationUnitIds: scopedOrganizationUnitIds,
          tenantUuid
        });

        const updatedRule = dependencies.applyCompliancePolicyRuleLifecycleUpdate({
          actorName: authority.userName,
          existingRule,
          organizationUnitIds: input.requestBody.organizationUnitIds,
          request: input.requestBody,
          rollbackTarget,
          updatedAt: input.now.toISOString()
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: compliancePolicyRuleRecordWrite({
            occurredAt: updatedRule.updatedAt ?? input.now.toISOString(),
            rule: updatedRule
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "policy.rule.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedRule.id,
          entityType: "policy",
          metadata: compliancePolicyRuleUpdatedAuditMetadata({
            organizationUnitIds: input.requestBody.organizationUnitIds,
            request: input.requestBody,
            rollbackTarget,
            updatedRule
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return updatedRule;
      }
    });
  }

  async function updatePolicyViolationStatusInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    policyViolationId: string;
    request: Request;
    requestBody: WorkerPolicyViolationStatusInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerPolicyViolation> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "policy_violation_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "policy_violation_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const violationResult = await client.query(dependencies.policyViolationForStatusForUpdateSql, [
          tenantUuid,
          input.policyViolationId
        ]);
        const existingRow = violationResult.rows[0] as UsageOperationalRecordRow | undefined;
        const existingViolation = existingRow
          ? await dependencies.policyViolationFromRow(existingRow, input.tenantExternalKey)
          : undefined;

        if (!existingRow || !existingViolation) {
          throw dependencies.createAuthorizationError(404, "policy_violation_not_found");
        }

        if (
          existingRow.external_key !== input.policyViolationId ||
          existingViolation.id !== input.policyViolationId
        ) {
          throw new Error("invalid_policy_violation_authority");
        }

        const occurredAt = input.now.toISOString();
        const violation = dependencies.applyWorkerPolicyViolationStatusUpdate({
          actorName: authority.userName,
          now: occurredAt,
          request: input.requestBody,
          violation: existingViolation
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.policyViolationRecordWrite({
            occurredAt,
            violation
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: dependencies.policyViolationStatusAuditAction(input.requestBody),
          authority,
          client,
          createdAt: input.now,
          entityId: violation.id,
          entityType: "policy_violation",
          metadata: dependencies.policyViolationStatusAuditMetadata({
            request: input.requestBody,
            violation: existingViolation
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return violation;
      }
    });
  }

  async function createPolicyViolationWorkOrdersInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerPolicyViolationWorkOrdersInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    queue: LaunchWorkOrderQueueSummary;
    skippedViolationIds: string[];
    workOrders: LaunchWorkOrder[];
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "policy_violation_work_order_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "policy_violation_work_order_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        if (!dependencies.canManageAllLaunchWorkOrdersForAuthority(authority)) {
          throw dependencies.createAuthorizationError(
            403,
            "policy_violation_work_order_scope_denied"
          );
        }

        const requestedViolationIds = new Set(input.requestBody.violationIds ?? []);
        const requestedViolationIdList = requestedViolationIds.size
          ? [...requestedViolationIds]
          : null;
        const organizationUnitResult = await client.query(
          dependencies.launchWorkOrderOrganizationUnitsSql,
          [tenantUuid]
        );
        const policyResult = await client.query(dependencies.launchOperationsPolicyReadModelSql, [
          tenantUuid
        ]);
        const violationResult = await client.query(
          dependencies.policyViolationsForWorkOrdersForUpdateSql,
          [tenantUuid, requestedViolationIdList]
        );
        const workOrderResult = await client.query(
          dependencies.launchWorkOrderSlaReviewForUpdateSql,
          [tenantUuid]
        );
        const organizationUnits = organizationUnitResult.rows.map(
          dependencies.workerOrganizationUnitFromRow
        );
        const existingWorkOrders = workOrderResult.rows.map((row) =>
          dependencies.launchWorkOrderFromRow(
            dependencies.launchWorkOrderRowFromQueryRow(row),
            input.tenantExternalKey
          )
        );
        const policyViolations = await Promise.all(
          violationResult.rows.map((row) =>
            dependencies.policyViolationFromRow(row as UsageOperationalRecordRow, input.tenantExternalKey)
          )
        );
        const { skippedViolationIds, violationsToCreate } =
          dependencies.selectWorkerPolicyViolationsForWorkOrders({
            existingWorkOrders,
            requestedViolationIds,
            violations: policyViolations
          });
        const nowIso = input.now.toISOString();
        const workOrders = violationsToCreate.map((violation) =>
          dependencies.buildWorkerPolicyViolationWorkOrder({
            authority,
            note: input.requestBody.note,
            now: nowIso,
            organizationUnits,
            tenantExternalKey: input.tenantExternalKey,
            violation
          })
        );
        const notifications = workOrders.map((workOrder) =>
          dependencies.workerPolicyViolationWorkOrderNotification({
            now: nowIso,
            tenantExternalKey: input.tenantExternalKey,
            workOrder
          })
        );

        for (const workOrder of workOrders) {
          const organizationUnitUuid =
            await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
              client,
              organizationUnitId: workOrder.organizationUnitId,
              tenantUuid
            });

          await dependencies.upsertOperationalRecord({
            client,
            organizationUnitUuid,
            record: dependencies.workerLaunchWorkOrderRecordWrite({
              occurredAt: nowIso,
              workOrder
            }),
            tenantUuid
          });
        }

        for (const notification of notifications) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.workerAdminNotificationRecordWrite({
              notification,
              occurredAt: nowIso
            }),
            tenantUuid
          });
        }

        if (workOrders.length) {
          await dependencies.appendAuditLogEntry({
            action: "policy.violation.work_orders.created",
            authority,
            client,
            createdAt: input.now,
            entityId: input.tenantExternalKey,
            entityType: "enterprise",
            metadata: dependencies.policyViolationWorkOrdersCreatedAuditMetadata({
              skippedViolationIds,
              violationsToCreate,
              workOrders
            }),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });

          for (const workOrder of workOrders) {
            await dependencies.appendAuditLogEntry({
              action: "launch.work_order.created",
              authority,
              client,
              createdAt: input.now,
              entityId: workOrder.id,
              entityType: "launch_work_order",
              metadata: dependencies.policyViolationWorkOrderCreatedAuditMetadata(workOrder),
              request: input.request,
              requestId: input.requestId,
              tenantExternalKey: input.tenantExternalKey,
              tenantUuid
            });
          }
        }

        const queue = dependencies.buildLaunchWorkOrderQueueSummary({
          authority,
          organizationUnits,
          policy: dependencies.launchOperationsPolicyFromRow(policyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          workOrders: [...workOrders, ...existingWorkOrders]
        });

        return {
          queue,
          skippedViolationIds,
          workOrders
        };
      }
    });
  }

  return {
    createPolicyViolationWorkOrdersInPostgres,
    reviewTenantHealthInPostgres,
    updateCompliancePolicyRuleInPostgres,
    updateCustomerSuccessMilestoneInPostgres,
    updatePolicyViolationStatusInPostgres
  };
}
