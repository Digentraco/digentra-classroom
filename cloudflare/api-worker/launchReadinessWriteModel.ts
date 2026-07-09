import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S27a extracts the launch readiness / launch approval / adoption
 * readiness mutation chain. Renewal, policy-readiness, launch approval work
 * orders, activation, and sign-off stay in the Worker shell until S27b.
 */

type JsonObject = Record<string, unknown>;
type AuditMetadata = Record<string, boolean | null | number | string>;
type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
type ApprovalRequestType = "resource" | "template_version" | "session_policy_exception";
type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";
type ReviewTaskStatus = "open" | "in_progress" | "completed" | "overdue" | "blocked";
type ReviewTaskType =
  | "resource_approval"
  | "template_version_approval"
  | "session_policy_exception_approval";
type WorkerImplementationStepStatus = "not_started" | "in_progress" | "blocked" | "completed";
type WorkerImplementationStepCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training";

type WorkerAuditLogEntry = JsonObject & {
  id: string;
};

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

export type ImplementationChecklistOperationalRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
  status?: string | null;
  title?: string | null;
  updated_at?: Date | string | null;
};

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
  status?: string | null;
  title?: string | null;
};

export type UsageOperationalRecordRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
  severity?: string | null;
  status?: string | null;
  title?: string | null;
  updated_at?: Date | string | null;
};

export type LaunchWorkOrderRow = QueryResultRow & {
  external_key: string;
  organization_unit_external_key?: string | null;
  organization_unit_name?: string | null;
  organization_unit_uuid?: string | null;
  payload?: unknown;
  status?: string | null;
  title?: string | null;
};

type WorkerImplementationChecklistItem = JsonObject & {
  blockerNote?: string;
  category: WorkerImplementationStepCategory;
  completedAt?: string;
  description: string;
  dueAt?: string;
  id: string;
  ownerRole: EnterpriseRole;
  required: boolean;
  status: WorkerImplementationStepStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

type LaunchReadinessCheckStatus = "blocked" | "passed" | "warning";

type LaunchReadinessCheck = {
  blocking: boolean;
  category: string;
  evidence?: string;
  id: string;
  message: string;
  status: LaunchReadinessCheckStatus;
  title: string;
};

export type LaunchReadinessReport = JsonObject & {
  blockers: number;
  checks: LaunchReadinessCheck[];
  completedRequiredSteps: number;
  generatedAt: string;
  ready: boolean;
  requiredSteps: number;
  warnings: number;
};

type WorkerLaunchReadinessHardeningInput = {
  activateBilling?: boolean;
  note?: string;
};

type WorkerLaunchApprovalHardeningInput = WorkerLaunchReadinessHardeningInput & {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings?: boolean;
};

export type WorkerAdoptionReadinessHardeningInput = WorkerLaunchApprovalHardeningInput & {
  completeTeacherEnablement?: boolean;
  lmsIntegrationId?: string;
  publishAssignments?: boolean;
  syncAssignmentsToLms?: boolean;
};

type WorkerTenantPlanUpdateInput = JsonObject & {
  billingEmail?: string | null;
  billingStatus: string;
  plan: string;
  renewalAt?: string | null;
  seatLimit: number;
  studentLimit: number;
};

type WorkerApprovalRequest = JsonObject & {
  id: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  requestType: ApprovalRequestType;
  requesterId?: string;
  requesterName: string;
  resource?: Record<string, unknown>;
  resourceType: string;
  reviewerNote?: string;
  riskFlags: string[];
  status: ApprovalStatus;
  subject: string;
  submittedAt: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
  tenantId: string;
  title: string;
};

type ReviewTask = JsonObject & {
  approvalId: string;
  approvalRequestType: ApprovalRequestType;
  assignedRole: EnterpriseRole;
  assignedToName?: string;
  assignedToUserId?: string;
  completedAt?: string;
  completedById?: string;
  completedByName?: string;
  createdAt: string;
  dueAt: string;
  escalationNote?: string;
  id: string;
  notificationId?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  priority: ReviewTaskPriority;
  slaHours: number;
  sourceTemplateId?: string;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  status: ReviewTaskStatus;
  taskType: ReviewTaskType;
  tenantId: string;
  title: string;
};

type LaunchEvidenceTenantProfile = JsonObject & {
  status: string;
};

type WorkerLaunchEvidencePacket = JsonObject & {
  approvalGate: JsonObject & {
    criticalRisks: number;
    remediationActions: number;
    status: "blocked" | "ready" | "warning" | string;
    warnings: number;
  };
  launchReadiness: LaunchReadinessReport;
  ownerSignOff: JsonObject & {
    status: "pending" | "signed_off" | string;
  };
};

type WorkerCustomerSuccessPlan = JsonObject & {
  lifecycleStage: string;
  updatedAt: string;
};

type WorkerLmsReadinessHardeningResult = JsonObject;

type WorkerAdoptionAssignmentReadiness = {
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
};

type PolicyReadinessEvidencePackets = {
  procurementReadiness: unknown;
  trustEvidence: unknown;
};

type WorkerLaunchReadinessHardeningResult<EvidencePackets extends PolicyReadinessEvidencePackets> = {
  approvedApprovalIds: string[];
  billingActivated: boolean;
  completedChecklistItemIds: string[];
  completedReviewTaskIds: string[];
  procurementReadiness: EvidencePackets["procurementReadiness"];
  trustEvidence: EvidencePackets["trustEvidence"];
};

type WorkerLaunchApprovalHardeningResult<EvidencePackets extends PolicyReadinessEvidencePackets> =
  WorkerLaunchReadinessHardeningResult<EvidencePackets> & {
    launchEvidence: WorkerLaunchEvidencePacket;
    ownerSignedOff: boolean;
    tenantActivated: boolean;
  };

type WorkerAdoptionReadinessHardeningResult<EvidencePackets extends PolicyReadinessEvidencePackets> = {
  completedMilestoneIds: string[];
  launchApproval: WorkerLaunchApprovalHardeningResult<EvidencePackets>;
  launchEvidence: WorkerLaunchEvidencePacket;
  lmsReadiness?: WorkerLmsReadinessHardeningResult;
  procurementReadiness: EvidencePackets["procurementReadiness"];
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
  trustEvidence: EvidencePackets["trustEvidence"];
};

type WriteModelInput<Config, RequestBody> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

type TransactionInput<RequestBody> = {
  authority: WorkerSessionAuthority;
  client: PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
};

export type LaunchReadinessWriteModelDependencies<Config, EvidencePackets extends PolicyReadinessEvidencePackets> = {
  adoptionReadinessHardenedAuditMetadata(input: {
    completedMilestoneIds: string[];
    lmsReadiness?: WorkerLmsReadinessHardeningResult;
    note: string;
    publishedAssignmentIds: string[];
    skippedAssignmentIds: string[];
  }): AuditMetadata;
  aiSafetyEvaluationFromRow(row: QueryResultRow, tenantExternalKey: string): unknown;
  aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): QueryResultRow;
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
  }): Promise<WorkerAuditLogEntry>;
  applyWorkerImplementationChecklistStatusUpdate(input: {
    item: WorkerImplementationChecklistItem;
    now: string;
    request: { status: "completed" };
  }): WorkerImplementationChecklistItem;
  approvalRequestFromOperationalRow(input: {
    approvalId: string;
    row: OperationalRecordDigestRow;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest>;
  approvalStatusAuditMetadata(approval: WorkerApprovalRequest, status: string): AuditMetadata;
  assertTenantPlanCapacity(input: {
    requestBody: WorkerTenantPlanUpdateInput;
    usage: unknown;
  }): void;
  assertWorkerPermission(input: {
    client: PostgresClientLike;
    permission: string;
    roles: string[];
    tenantUuid: string;
  }): Promise<void>;
  auditLogEntriesFromRows(rows: QueryResultRow[], tenantExternalKey: string): WorkerAuditLogEntry[];
  auditLogIntegrityReadModelSql: string;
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
  buildAuditIntegrityReportFromRows(rows: QueryResultRow[], tenantExternalKey: string): Promise<unknown>;
  buildWorkerApprovalStatusArtifacts(input: {
    approval: WorkerApprovalRequest;
    authority: WorkerSessionAuthority;
    now: Date;
    reviewTasks: ReviewTask[];
    status: "approved";
  }): {
    approval: WorkerApprovalRequest;
    notifications: WorkerOperationalRecordWrite[];
    tasks: WorkerOperationalRecordWrite[];
  };
  buildWorkerLaunchEvidencePacket(input: JsonObject): Promise<WorkerLaunchEvidencePacket>;
  buildWorkerRiskRegister(input: JsonObject): Promise<unknown>;
  canManageAllLaunchWorkOrdersForAuthority(authority: WorkerSessionAuthority): boolean;
  completeAdoptionReadinessMilestonesInTransaction(input: TransactionInput<WorkerAdoptionReadinessHardeningInput> & {
    note: string;
  }): Promise<string[]>;
  createAuthorizationError(status: WorkerAuthorizationStatus, code: string): Error;
  customerSuccessMilestoneRecordWrite(input: {
    externalKey: string;
    occurredAt: string;
    plan: WorkerCustomerSuccessPlan;
    status: string | null | undefined;
    title: string | null | undefined;
  }): WorkerOperationalRecordWrite;
  customerSuccessPlanForUpdateSql: string;
  customerSuccessPlanFromRowForUpdate(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerCustomerSuccessPlan>;
  defaultWorkerAdoptionReadinessNote(input: {
    authority: WorkerSessionAuthority;
    requestBody: WorkerAdoptionReadinessHardeningInput;
  }): string;
  hardenLmsReadinessInTransaction(input: TransactionInput<JsonObject>): Promise<WorkerLmsReadinessHardeningResult>;
  implementationChecklistAuditMetadata(
    existingItem: WorkerImplementationChecklistItem,
    request: { status: "completed" }
  ): AuditMetadata;
  implementationChecklistItemFromOperationalRow(input: {
    row: ImplementationChecklistOperationalRow;
    tenantExternalKey: string;
  }): Promise<WorkerImplementationChecklistItem>;
  launchEvidenceOperationalRecordTypes: readonly string[];
  launchEvidenceTenantProfileFromRow(row: QueryResultRow | undefined, tenantExternalKey: string): LaunchEvidenceTenantProfile;
  launchEvidenceTenantProfileSql: string;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): unknown;
  launchOperationsPolicyReadModelSql: string;
  launchReadinessChecklistItemsForUpdateSql: string;
  launchReadinessPendingApprovalsForUpdateSql: string;
  launchReadinessReviewTasksForPendingApprovalsForUpdateSql: string;
  launchWorkOrderFromRow(row: QueryResultRow, tenantExternalKey: string): unknown;
  launchWorkOrderQueueReadModelSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): QueryResultRow;
  publishAdoptionReadinessAssignmentsInTransaction(input: TransactionInput<WorkerAdoptionReadinessHardeningInput> & {
    note: string;
  }): Promise<WorkerAdoptionAssignmentReadiness>;
  readPolicyReadinessEvidencePacketsInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EvidencePackets>;
  reviewTaskFromOperationalRecordRow(
    row: OperationalRecordDigestRow,
    tenantExternalKey: string
  ): Promise<ReviewTask>;
  riskRegisterOperationalReadModelSql: string;
  riskRegisterVerifiedOperationalRows(rows: QueryResultRow[], tenantExternalKey: string): Promise<QueryResultRow[]>;
  serviceName: string;
  syncWorkerTemplateApprovalStatus(input: {
    approval: WorkerApprovalRequest;
    client: PostgresClientLike;
    now: Date;
    status: "approved";
    tenantUuid: string;
  }): Promise<void>;
  templateAssignmentConnectedLmsIntegrationSql: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantLaunchActivatedAuditMetadata(input: JsonObject): AuditMetadata;
  tenantLaunchActivationTenantProfileForUpdateSql: string;
  tenantLaunchActivationUpdateSql: string;
  tenantLaunchSignOffAuditMetadata(input: JsonObject): AuditMetadata;
  tenantPlanForUpdateSql: string;
  tenantPlanFromRow(row: QueryResultRow): WorkerTenantPlanUpdateInput;
  tenantPlanUpdatedAuditMetadata(plan: WorkerTenantPlanUpdateInput): AuditMetadata;
  tenantPlanUpdateSql: string;
  tenantPlanUsageFromRow(row: QueryResultRow | undefined): unknown;
  tenantPlanUsageSql: string;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  workerLaunchReadinessWarningCheckTitles(readiness: LaunchReadinessReport): string[];
  workerImplementationChecklistRecordWrite(input: {
    item: WorkerImplementationChecklistItem;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  requiredSessionProof(request: Request): string;
};

export function createLaunchReadinessWriteModel<
  Config,
  EvidencePackets extends PolicyReadinessEvidencePackets
>(
  dependencies: LaunchReadinessWriteModelDependencies<Config, EvidencePackets>
): {
  hardenAdoptionReadinessInPostgres(
    input: WriteModelInput<Config, WorkerAdoptionReadinessHardeningInput>
  ): Promise<WorkerAdoptionReadinessHardeningResult<EvidencePackets>>;
  hardenAdoptionReadinessInTransaction(
    input: TransactionInput<WorkerAdoptionReadinessHardeningInput>
  ): Promise<WorkerAdoptionReadinessHardeningResult<EvidencePackets>>;
  hardenLaunchApprovalInPostgres(
    input: WriteModelInput<Config, WorkerLaunchApprovalHardeningInput>
  ): Promise<WorkerLaunchApprovalHardeningResult<EvidencePackets>>;
  hardenLaunchReadinessInPostgres(
    input: WriteModelInput<Config, WorkerLaunchReadinessHardeningInput>
  ): Promise<WorkerLaunchReadinessHardeningResult<EvidencePackets>>;
} {
  const {
    adoptionReadinessHardenedAuditMetadata,
    aiSafetyEvaluationFromRow,
    aiSafetyEvaluationRowFromQueryRow,
    aiSafetyEvaluationsReadModelSql,
    appendAuditLogEntry: appendWorkerAuditLogEntry,
    applyWorkerImplementationChecklistStatusUpdate,
    approvalRequestFromOperationalRow,
    approvalStatusAuditMetadata,
    assertTenantPlanCapacity,
    assertWorkerPermission,
    auditLogEntriesFromRows,
    auditLogIntegrityReadModelSql,
    authorizeWorkerSessionForRoute,
    buildAuditIntegrityReportFromRows,
    buildWorkerApprovalStatusArtifacts,
    buildWorkerLaunchEvidencePacket,
    buildWorkerRiskRegister,
    canManageAllLaunchWorkOrdersForAuthority,
    completeAdoptionReadinessMilestonesInTransaction,
    createAuthorizationError,
    customerSuccessMilestoneRecordWrite,
    customerSuccessPlanForUpdateSql,
    customerSuccessPlanFromRowForUpdate,
    defaultWorkerAdoptionReadinessNote,
    hardenLmsReadinessInTransaction,
    implementationChecklistAuditMetadata,
    implementationChecklistItemFromOperationalRow,
    launchEvidenceOperationalRecordTypes,
    launchEvidenceTenantProfileFromRow,
    launchEvidenceTenantProfileSql,
    launchOperationsPolicyFromRow,
    launchOperationsPolicyReadModelSql,
    launchReadinessChecklistItemsForUpdateSql,
    launchReadinessPendingApprovalsForUpdateSql,
    launchReadinessReviewTasksForPendingApprovalsForUpdateSql,
    launchWorkOrderFromRow,
    launchWorkOrderQueueReadModelSql,
    launchWorkOrderRowFromQueryRow,
    publishAdoptionReadinessAssignmentsInTransaction,
    readPolicyReadinessEvidencePacketsInTransaction,
    requiredSessionProof,
    reviewTaskFromOperationalRecordRow,
    riskRegisterOperationalReadModelSql,
    riskRegisterVerifiedOperationalRows,
    serviceName,
    syncWorkerTemplateApprovalStatus,
    templateAssignmentConnectedLmsIntegrationSql,
    tenantExternalKeyToUuid,
    tenantLaunchActivatedAuditMetadata,
    tenantLaunchActivationTenantProfileForUpdateSql,
    tenantLaunchActivationUpdateSql,
    tenantLaunchSignOffAuditMetadata,
    tenantPlanForUpdateSql,
    tenantPlanFromRow,
    tenantPlanUpdatedAuditMetadata,
    tenantPlanUpdateSql,
    tenantPlanUsageFromRow,
    tenantPlanUsageSql,
    upsertOperationalRecord: upsertWorkerOperationalRecord,
    workerLaunchReadinessWarningCheckTitles,
    workerImplementationChecklistRecordWrite
  } = dependencies;

  function defaultWorkerLaunchReadinessNote(authority: WorkerSessionAuthority): string {
    return `Launch readiness hardened by ${authority.userName}; required checklist, review queue, and billing readiness were verified.`;
  }

  function launchReadinessHardeningAuditMetadata(input: {
    approvedApprovalIds: string[];
    billingActivated: boolean;
    completedChecklistItemIds: string[];
    completedReviewTaskIds: string[];
    note: string;
  }): Record<string, string | number | boolean | null> {
    return {
      approvedApprovals: input.approvedApprovalIds.length,
      billingActivated: input.billingActivated,
      completedChecklistItems: input.completedChecklistItemIds.length,
      completedReviewTasks: input.completedReviewTaskIds.length,
      note: input.note
    };
  }

  function buildWorkerLaunchReadinessFromChecklistItems(input: {
    generatedAt: string;
    items: WorkerImplementationChecklistItem[];
  }): LaunchReadinessReport {
    const requiredSteps = input.items.filter((item) => item.required);
    const checks = input.items.map((item): LaunchReadinessCheck => {
      const complete = item.status === "completed";
      const status: LaunchReadinessCheckStatus = complete
        ? "passed"
        : item.required
          ? "blocked"
          : "warning";

      return {
        blocking: item.required,
        category: item.category,
        evidence: complete
          ? item.completedAt ?? item.updatedAt
          : item.blockerNote ?? item.dueAt,
        id: item.id,
        message: complete
          ? `${item.title} is complete.`
          : item.required
            ? `${item.title} must be completed before launch sign-off.`
            : `${item.title} is still recommended before launch sign-off.`,
        status,
        title: item.title
      };
    });
    const blockers = checks.filter((check) => check.blocking && check.status === "blocked").length;
    const warnings = checks.filter((check) => check.status === "warning").length;

    return {
      blockers,
      checks,
      completedRequiredSteps: requiredSteps.filter((item) => item.status === "completed").length,
      generatedAt: input.generatedAt,
      ready: blockers === 0,
      requiredSteps: requiredSteps.length,
      warnings
    };
  }

  async function readWorkerLaunchEvidencePacketInTransaction(input: {
    auditEntries?: WorkerAuditLogEntry[];
    client: PostgresClientLike;
    generatedAt: string;
    readiness: LaunchReadinessReport;
    tenantExternalKey: string;
    tenantProfile: LaunchEvidenceTenantProfile;
    tenantUuid: string;
  }): Promise<WorkerLaunchEvidencePacket> {
    const launchPolicyResult = await input.client.query(launchOperationsPolicyReadModelSql, [
      input.tenantUuid
    ]);
    const operationalResult = await input.client.query(riskRegisterOperationalReadModelSql, [
      input.tenantUuid,
      [...launchEvidenceOperationalRecordTypes]
    ]);
    const launchWorkOrderResult = await input.client.query(launchWorkOrderQueueReadModelSql, [
      input.tenantUuid
    ]);
    const auditResult = await input.client.query(auditLogIntegrityReadModelSql, [input.tenantUuid]);
    const aiSafetyResult = await input.client.query(aiSafetyEvaluationsReadModelSql, [input.tenantUuid]);
    const operationalRows = await riskRegisterVerifiedOperationalRows(
      operationalResult.rows,
      input.tenantExternalKey
    );
    const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
      launchWorkOrderFromRow(launchWorkOrderRowFromQueryRow(row), input.tenantExternalKey)
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditResult.rows,
      input.tenantExternalKey
    );
    const existingAuditLog = auditLogEntriesFromRows(auditResult.rows, input.tenantExternalKey);
    const extraAuditEntries = input.auditEntries ?? [];
    const extraAuditEntryIds = new Set(extraAuditEntries.map((entry) => entry.id));
    const auditLog = [
      ...extraAuditEntries,
      ...existingAuditLog.filter((entry) => !extraAuditEntryIds.has(entry.id))
    ];
    const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
      aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
    );
    const riskRegister = await buildWorkerRiskRegister({
      aiSafetyEvaluations,
      generatedAt: input.generatedAt,
      operationalRows,
      policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: input.tenantProfile
    });

    return buildWorkerLaunchEvidencePacket({
      aiSafetyEvaluations,
      auditIntegrity,
      auditLog,
      generatedAt: input.generatedAt,
      launchWorkOrders,
      operationalRows,
      readiness: input.readiness,
      riskRegister,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile: input.tenantProfile
    });
  }

  function launchApprovalHardeningAuditMetadata(input: {
    billingActivated: boolean;
    completedChecklistItemIds: string[];
    ownerSignedOff: boolean;
    tenantActivated: boolean;
  }): Record<string, string | number | boolean | null> {
    return {
      billingActivated: input.billingActivated,
      completedChecklistItems: input.completedChecklistItemIds.length,
      ownerSignedOff: input.ownerSignedOff,
      tenantActivated: input.tenantActivated
    };
  }

  async function hardenLaunchReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchReadinessHardeningResult<EvidencePackets>> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "launch_readiness_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_readiness_hardening_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await authorizeWorkerSessionForRoute({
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

        if (!canManageAllLaunchWorkOrdersForAuthority(authority)) {
          throw createAuthorizationError(403, "launch_readiness_hardening_scope_denied");
        }

        const nowIso = input.now.toISOString();
        const note = input.requestBody.note?.trim() || defaultWorkerLaunchReadinessNote(authority);
        const checklistResult = await client.query(launchReadinessChecklistItemsForUpdateSql, [
          tenantUuid
        ]);
        const checklistItems = await Promise.all(
          checklistResult.rows.map((row) =>
            implementationChecklistItemFromOperationalRow({
              row: row as ImplementationChecklistOperationalRow,
              tenantExternalKey: input.tenantExternalKey
            })
          )
        );
        const requiredChecklistItems = checklistItems.filter(
          (item) => item.required && item.status !== "completed"
        );
        const completedChecklistItemIds: string[] = [];

        for (const existingItem of requiredChecklistItems) {
          const item = applyWorkerImplementationChecklistStatusUpdate({
            item: existingItem,
            now: nowIso,
            request: {
              status: "completed"
            }
          });

          await upsertWorkerOperationalRecord({
            client,
            record: workerImplementationChecklistRecordWrite({
              item,
              occurredAt: nowIso
            }),
            tenantUuid
          });
          await appendWorkerAuditLogEntry({
            action: "implementation.step.updated",
            authority,
            client,
            createdAt: input.now,
            entityId: item.id,
            entityType: "implementation_step",
            metadata: {
              ...implementationChecklistAuditMetadata(existingItem, { status: "completed" }),
              hardening: true
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          completedChecklistItemIds.push(item.id);
        }

        const approvalResult = await client.query(launchReadinessPendingApprovalsForUpdateSql, [
          tenantUuid
        ]);
        const approvals = await Promise.all(
          approvalResult.rows.map((row) =>
            approvalRequestFromOperationalRow({
              approvalId: String(row.external_key),
              row: row as OperationalRecordDigestRow,
              tenantExternalKey: input.tenantExternalKey
            })
          )
        );
        const approvalIds = approvals.map((approval) => approval.id);
        const taskResult = approvalIds.length
          ? await client.query(launchReadinessReviewTasksForPendingApprovalsForUpdateSql, [
              tenantUuid,
              approvalIds
            ])
          : { rows: [] as QueryResultRow[] };
        const reviewTasks = await Promise.all(
          taskResult.rows.map((row) =>
            reviewTaskFromOperationalRecordRow(
              row as OperationalRecordDigestRow,
              input.tenantExternalKey
            )
          )
        );
        const reviewTasksByApprovalId = new Map<string, ReviewTask[]>();

        for (const task of reviewTasks) {
          const tasks = reviewTasksByApprovalId.get(task.approvalId) ?? [];
          tasks.push(task);
          reviewTasksByApprovalId.set(task.approvalId, tasks);
        }

        const approvedApprovalIds: string[] = [];
        const completedReviewTaskIds: string[] = [];

        for (const approval of approvals) {
          const artifacts = buildWorkerApprovalStatusArtifacts({
            approval,
            authority,
            now: input.now,
            reviewTasks: reviewTasksByApprovalId.get(approval.id) ?? [],
            status: "approved"
          });

          await upsertWorkerOperationalRecord({
            client,
            record: {
              completedAt: nowIso,
              externalKey: artifacts.approval.id,
              occurredAt: artifacts.approval.submittedAt,
              orderIndex: 0,
              payload: { ...artifacts.approval },
              recordType: "approval_request",
              status: artifacts.approval.status,
              title: artifacts.approval.title
            },
            tenantUuid
          });

          for (const task of artifacts.tasks) {
            await upsertWorkerOperationalRecord({
              client,
              record: task,
              tenantUuid
            });
            completedReviewTaskIds.push(task.externalKey);
          }

          for (const notification of artifacts.notifications) {
            await upsertWorkerOperationalRecord({
              client,
              record: notification,
              tenantUuid
            });
          }

          await syncWorkerTemplateApprovalStatus({
            approval: artifacts.approval,
            client,
            now: input.now,
            status: "approved",
            tenantUuid
          });

          for (const task of artifacts.tasks) {
            await appendWorkerAuditLogEntry({
              action: "review.task.completed",
              authority,
              client,
              createdAt: input.now,
              entityId: task.externalKey,
              entityType: "review_task",
              metadata: {
                approvalId: artifacts.approval.id,
                approvalStatus: "approved",
                completedAt: nowIso,
                hardening: true
              },
              request: input.request,
              requestId: input.requestId,
              tenantExternalKey: input.tenantExternalKey,
              tenantUuid
            });
          }

          await appendWorkerAuditLogEntry({
            action: "approval.status.updated",
            authority,
            client,
            createdAt: input.now,
            entityId: artifacts.approval.id,
            entityType: "approval_request",
            metadata: {
              ...approvalStatusAuditMetadata(approval, "approved"),
              hardening: true
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
          approvedApprovalIds.push(artifacts.approval.id);
        }

        let billingActivated = false;

        if (input.requestBody.activateBilling !== false) {
          const tenantResult = await client.query(tenantPlanForUpdateSql, [
            tenantUuid,
            input.tenantExternalKey
          ]);

          if (tenantResult.rows.length === 0) {
            throw createAuthorizationError(404, "tenant_plan_not_found");
          }

          const currentPlan = tenantPlanFromRow(tenantResult.rows[0]);

          if (currentPlan.billingStatus !== "active") {
            await assertWorkerPermission({
              client,
              permission: "billing.manage",
              roles: authority.roles,
              tenantUuid
            });
            const requestBody: WorkerTenantPlanUpdateInput = {
              ...currentPlan,
              billingStatus: "active",
              billingEmail: currentPlan.billingEmail ?? "billing@northview.edu"
            };
            const usageResult = await client.query(tenantPlanUsageSql, [tenantUuid]);

            assertTenantPlanCapacity({
              requestBody,
              usage: tenantPlanUsageFromRow(usageResult.rows[0])
            });

            const updateResult = await client.query(tenantPlanUpdateSql, [
              tenantUuid,
              requestBody.plan,
              requestBody.billingStatus,
              requestBody.billingEmail ?? null,
              requestBody.seatLimit,
              requestBody.studentLimit,
              requestBody.renewalAt,
              input.tenantExternalKey
            ]);

            if (updateResult.rows.length === 0) {
              throw createAuthorizationError(404, "tenant_plan_not_found");
            }

            const persistedPlan = tenantPlanFromRow(updateResult.rows[0]);

            await appendWorkerAuditLogEntry({
              action: "billing.plan.updated",
              authority,
              client,
              createdAt: input.now,
              entityId: "tenant-plan",
              entityType: "billing",
              metadata: {
                ...tenantPlanUpdatedAuditMetadata(persistedPlan),
                hardening: true
              },
              request: input.request,
              requestId: input.requestId,
              tenantExternalKey: input.tenantExternalKey,
              tenantUuid
            });
            billingActivated = true;
          }
        }

        const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
          authority,
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        await appendWorkerAuditLogEntry({
          action: "launch.readiness.hardened",
          authority,
          client,
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          entityType: "enterprise",
          metadata: launchReadinessHardeningAuditMetadata({
            approvedApprovalIds,
            billingActivated,
            completedChecklistItemIds,
            completedReviewTaskIds,
            note
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          approvedApprovalIds,
          billingActivated,
          completedChecklistItemIds,
          completedReviewTaskIds,
          ...evidencePackets
        };
      }
    });
  }

  async function hardenLaunchApprovalInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchApprovalHardeningInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerLaunchApprovalHardeningResult<EvidencePackets>> {
    const { authority, client, tenantUuid } = input;

    await assertWorkerPermission({
      client,
      permission: "implementation.manage",
      roles: authority.roles,
      tenantUuid
    });

    if (!canManageAllLaunchWorkOrdersForAuthority(authority)) {
      throw createAuthorizationError(403, "launch_approval_hardening_scope_denied");
    }

    const nowIso = input.now.toISOString();
    const note = input.requestBody.note?.trim() || defaultWorkerLaunchReadinessNote(authority);
    const checklistResult = await client.query(launchReadinessChecklistItemsForUpdateSql, [
      tenantUuid
    ]);
    const checklistItems = await Promise.all(
      checklistResult.rows.map((row) =>
        implementationChecklistItemFromOperationalRow({
          row: row as ImplementationChecklistOperationalRow,
          tenantExternalKey: input.tenantExternalKey
        })
      )
    );
    const nextChecklistItems: WorkerImplementationChecklistItem[] = [];
    const completedChecklistItemIds: string[] = [];

    for (const existingItem of checklistItems) {
      if (!existingItem.required || existingItem.status === "completed") {
        nextChecklistItems.push(existingItem);
        continue;
      }

      const item = applyWorkerImplementationChecklistStatusUpdate({
        item: existingItem,
        now: nowIso,
        request: {
          status: "completed"
        }
      });

      await upsertWorkerOperationalRecord({
        client,
        record: workerImplementationChecklistRecordWrite({
          item,
          occurredAt: nowIso
        }),
        tenantUuid
      });
      await appendWorkerAuditLogEntry({
        action: "implementation.step.updated",
        authority,
        client,
        createdAt: input.now,
        entityId: item.id,
        entityType: "implementation_step",
        metadata: {
          ...implementationChecklistAuditMetadata(existingItem, { status: "completed" }),
          hardening: true
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      completedChecklistItemIds.push(item.id);
      nextChecklistItems.push(item);
    }

    const readiness = buildWorkerLaunchReadinessFromChecklistItems({
      generatedAt: nowIso,
      items: nextChecklistItems
    });

    await upsertWorkerOperationalRecord({
      client,
      record: {
        completedAt: readiness.ready ? nowIso : null,
        externalKey: "launch_readiness",
        occurredAt: nowIso,
        orderIndex: 0,
        payload: {
          ...readiness,
          tenantId: input.tenantExternalKey
        },
        recordType: "launch_readiness",
        status: readiness.ready ? "ready" : "blocked",
        title: "Launch readiness"
      },
      tenantUuid
    });

    const approvalResult = await client.query(launchReadinessPendingApprovalsForUpdateSql, [
      tenantUuid
    ]);
    const approvals = await Promise.all(
      approvalResult.rows.map((row) =>
        approvalRequestFromOperationalRow({
          approvalId: String(row.external_key),
          row: row as OperationalRecordDigestRow,
          tenantExternalKey: input.tenantExternalKey
        })
      )
    );
    const approvalIds = approvals.map((approval) => approval.id);
    const taskResult = approvalIds.length
      ? await client.query(launchReadinessReviewTasksForPendingApprovalsForUpdateSql, [
          tenantUuid,
          approvalIds
        ])
      : { rows: [] as QueryResultRow[] };
    const reviewTasks = await Promise.all(
      taskResult.rows.map((row) =>
        reviewTaskFromOperationalRecordRow(
          row as OperationalRecordDigestRow,
          input.tenantExternalKey
        )
      )
    );
    const reviewTasksByApprovalId = new Map<string, ReviewTask[]>();

    for (const task of reviewTasks) {
      const tasks = reviewTasksByApprovalId.get(task.approvalId) ?? [];
      tasks.push(task);
      reviewTasksByApprovalId.set(task.approvalId, tasks);
    }

    const approvedApprovalIds: string[] = [];
    const completedReviewTaskIds: string[] = [];

    for (const approval of approvals) {
      const artifacts = buildWorkerApprovalStatusArtifacts({
        approval,
        authority,
        now: input.now,
        reviewTasks: reviewTasksByApprovalId.get(approval.id) ?? [],
        status: "approved"
      });

      await upsertWorkerOperationalRecord({
        client,
        record: {
          completedAt: nowIso,
          externalKey: artifacts.approval.id,
          occurredAt: artifacts.approval.submittedAt,
          orderIndex: 0,
          payload: { ...artifacts.approval },
          recordType: "approval_request",
          status: artifacts.approval.status,
          title: artifacts.approval.title
        },
        tenantUuid
      });

      for (const task of artifacts.tasks) {
        await upsertWorkerOperationalRecord({
          client,
          record: task,
          tenantUuid
        });
        completedReviewTaskIds.push(task.externalKey);
      }

      for (const notification of artifacts.notifications) {
        await upsertWorkerOperationalRecord({
          client,
          record: notification,
          tenantUuid
        });
      }

      await syncWorkerTemplateApprovalStatus({
        approval: artifacts.approval,
        client,
        now: input.now,
        status: "approved",
        tenantUuid
      });

      for (const task of artifacts.tasks) {
        await appendWorkerAuditLogEntry({
          action: "review.task.completed",
          authority,
          client,
          createdAt: input.now,
          entityId: task.externalKey,
          entityType: "review_task",
          metadata: {
            approvalId: artifacts.approval.id,
            approvalStatus: "approved",
            completedAt: nowIso,
            hardening: true
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      await appendWorkerAuditLogEntry({
        action: "approval.status.updated",
        authority,
        client,
        createdAt: input.now,
        entityId: artifacts.approval.id,
        entityType: "approval_request",
        metadata: {
          ...approvalStatusAuditMetadata(approval, "approved"),
          hardening: true
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      approvedApprovalIds.push(artifacts.approval.id);
    }

    let billingActivated = false;

    if (input.requestBody.activateBilling !== false) {
      const tenantResult = await client.query(tenantPlanForUpdateSql, [
        tenantUuid,
        input.tenantExternalKey
      ]);

      if (tenantResult.rows.length === 0) {
        throw createAuthorizationError(404, "tenant_plan_not_found");
      }

      const currentPlan = tenantPlanFromRow(tenantResult.rows[0]);

      if (currentPlan.billingStatus !== "active") {
        await assertWorkerPermission({
          client,
          permission: "billing.manage",
          roles: authority.roles,
          tenantUuid
        });
        const requestBody: WorkerTenantPlanUpdateInput = {
          ...currentPlan,
          billingStatus: "active",
          billingEmail: currentPlan.billingEmail ?? "billing@northview.edu"
        };
        const usageResult = await client.query(tenantPlanUsageSql, [tenantUuid]);

        assertTenantPlanCapacity({
          requestBody,
          usage: tenantPlanUsageFromRow(usageResult.rows[0])
        });

        const updateResult = await client.query(tenantPlanUpdateSql, [
          tenantUuid,
          requestBody.plan,
          requestBody.billingStatus,
          requestBody.billingEmail ?? null,
          requestBody.seatLimit,
          requestBody.studentLimit,
          requestBody.renewalAt,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw createAuthorizationError(404, "tenant_plan_not_found");
        }

        const persistedPlan = tenantPlanFromRow(updateResult.rows[0]);

        await appendWorkerAuditLogEntry({
          action: "billing.plan.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "tenant-plan",
          entityType: "billing",
          metadata: {
            ...tenantPlanUpdatedAuditMetadata(persistedPlan),
            hardening: true
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        billingActivated = true;
      }
    }

    const auditEntries: WorkerAuditLogEntry[] = [];
    const readinessAuditEntry = await appendWorkerAuditLogEntry({
      action: "launch.readiness.hardened",
      authority,
      client,
      createdAt: input.now,
      entityId: input.tenantExternalKey,
      entityType: "enterprise",
      metadata: launchReadinessHardeningAuditMetadata({
        approvedApprovalIds,
        billingActivated,
        completedChecklistItemIds,
        completedReviewTaskIds,
        note
      }),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    auditEntries.push(readinessAuditEntry);

    const tenantProfileResult = await client.query(
      tenantLaunchActivationTenantProfileForUpdateSql,
      [tenantUuid, input.tenantExternalKey]
    );
    let tenantProfile = launchEvidenceTenantProfileFromRow(
      tenantProfileResult.rows[0],
      input.tenantExternalKey
    );
    let tenantActivated = false;

    if (tenantProfile.status !== "active") {
      if (tenantProfile.status !== "implementation") {
        throw createAuthorizationError(409, "launch_approval_activation_status_blocked");
      }

      if (!readiness.ready) {
        throw createAuthorizationError(409, "launch_approval_readiness_blocked");
      }

      const activationGatePacket = await readWorkerLaunchEvidencePacketInTransaction({
        auditEntries,
        client,
        generatedAt: nowIso,
        readiness,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile,
        tenantUuid
      });
      const warningChecks = workerLaunchReadinessWarningCheckTitles(readiness);

      if (readiness.warnings > 0 && input.requestBody.acknowledgeWarnings === false) {
        throw createAuthorizationError(409, "launch_approval_warning_acknowledgement_required");
      }

      if (
        activationGatePacket.approvalGate.criticalRisks > 0 &&
        activationGatePacket.approvalGate.remediationActions <= 0
      ) {
        throw createAuthorizationError(409, "launch_approval_critical_risk_remediation_required");
      }

      const updateResult = await client.query(tenantLaunchActivationUpdateSql, [
        tenantUuid,
        nowIso,
        input.tenantExternalKey
      ]);
      tenantProfile = launchEvidenceTenantProfileFromRow(
        updateResult.rows[0],
        input.tenantExternalKey
      );

      if (tenantProfile.status !== "active") {
        throw new Error("launch_approval_activation_not_persisted");
      }

      const activationAuditEntry = await appendWorkerAuditLogEntry({
        action: "tenant.launch.activated",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: tenantLaunchActivatedAuditMetadata({
          acknowledgeWarnings: input.requestBody.acknowledgeWarnings ?? true,
          criticalRisks: activationGatePacket.approvalGate.criticalRisks,
          readiness,
          remediationActions: activationGatePacket.approvalGate.remediationActions,
          warningChecks
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      auditEntries.push(activationAuditEntry);
      tenantActivated = true;
    }

    let launchEvidence = await readWorkerLaunchEvidencePacketInTransaction({
      auditEntries,
      client,
      generatedAt: nowIso,
      readiness,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile,
      tenantUuid
    });
    let ownerSignedOff = false;

    if (launchEvidence.ownerSignOff.status !== "signed_off") {
      if (launchEvidence.approvalGate.status === "blocked") {
        throw createAuthorizationError(409, "launch_approval_sign_off_gate_blocked");
      }

      if (
        launchEvidence.approvalGate.warnings > 0 &&
        input.requestBody.acknowledgeWarnings === false
      ) {
        throw createAuthorizationError(
          409,
          "launch_approval_sign_off_warning_acknowledgement_required"
        );
      }

      if (
        launchEvidence.approvalGate.criticalRisks > 0 &&
        input.requestBody.acknowledgeCriticalRisks === false
      ) {
        throw createAuthorizationError(
          409,
          "launch_approval_sign_off_critical_risk_acknowledgement_required"
        );
      }

      const planResult = await client.query(customerSuccessPlanForUpdateSql, [tenantUuid]);
      const existingRow = planResult.rows[0] as UsageOperationalRecordRow | undefined;

      if (!existingRow) {
        throw createAuthorizationError(404, "customer_success_plan_not_found");
      }

      const existingPlan = await customerSuccessPlanFromRowForUpdate(
        existingRow,
        input.tenantExternalKey
      );
      const updatedPlan: WorkerCustomerSuccessPlan = {
        ...existingPlan,
        lifecycleStage: "adoption",
        updatedAt: nowIso
      };

      await upsertWorkerOperationalRecord({
        client,
        record: customerSuccessMilestoneRecordWrite({
          externalKey: existingRow.external_key,
          occurredAt: nowIso,
          plan: updatedPlan,
          status: existingRow.status,
          title: existingRow.title
        }),
        tenantUuid
      });
      const signOffAuditEntry = await appendWorkerAuditLogEntry({
        action: "tenant.launch.signed_off",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: tenantLaunchSignOffAuditMetadata({
          packet: launchEvidence,
          requestBody: {
            acknowledgeCriticalRisks: input.requestBody.acknowledgeCriticalRisks ?? true,
            acknowledgeWarnings: input.requestBody.acknowledgeWarnings ?? true,
            note
          }
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      auditEntries.push(signOffAuditEntry);
      ownerSignedOff = true;
      launchEvidence = await readWorkerLaunchEvidencePacketInTransaction({
        auditEntries,
        client,
        generatedAt: nowIso,
        readiness,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile,
        tenantUuid
      });
    }

    const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
      authority,
      client,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    await appendWorkerAuditLogEntry({
      action: "launch.approval.hardened",
      authority,
      client,
      createdAt: input.now,
      entityId: input.tenantExternalKey,
      entityType: "enterprise",
      metadata: launchApprovalHardeningAuditMetadata({
        billingActivated,
        completedChecklistItemIds,
        ownerSignedOff,
        tenantActivated
      }),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    return {
      approvedApprovalIds,
      billingActivated,
      completedChecklistItemIds,
      completedReviewTaskIds,
      launchEvidence,
      ownerSignedOff,
      tenantActivated,
      ...evidencePackets
    };
  }

  async function hardenLaunchApprovalInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchApprovalHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLaunchApprovalHardeningResult<EvidencePackets>> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "launch_approval_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_approval_hardening_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await authorizeWorkerSessionForRoute({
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

        return hardenLaunchApprovalInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  async function hardenAdoptionReadinessInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAdoptionReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerAdoptionReadinessHardeningResult<EvidencePackets>> {
    const note = defaultWorkerAdoptionReadinessNote({
      authority: input.authority,
      requestBody: input.requestBody
    });
    const launchApproval = await hardenLaunchApprovalInTransaction({
      authority: input.authority,
      client: input.client,
      now: input.now,
      request: input.request,
      requestBody: input.requestBody,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const completedMilestoneIds = await completeAdoptionReadinessMilestonesInTransaction({
      authority: input.authority,
      client: input.client,
      note,
      now: input.now,
      request: input.request,
      requestBody: input.requestBody,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const assignmentReadiness = await publishAdoptionReadinessAssignmentsInTransaction({
      authority: input.authority,
      client: input.client,
      note,
      now: input.now,
      request: input.request,
      requestBody: input.requestBody,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    let lmsReadiness: WorkerLmsReadinessHardeningResult | undefined;

    if (input.requestBody.syncAssignmentsToLms !== false) {
      const shouldAttemptLmsReadiness = input.requestBody.lmsIntegrationId
        ? true
        : Boolean((await input.client.query(templateAssignmentConnectedLmsIntegrationSql, [
            input.tenantUuid
          ])).rows[0]);

      if (shouldAttemptLmsReadiness) {
        lmsReadiness = await hardenLmsReadinessInTransaction({
          authority: input.authority,
          client: input.client,
          now: input.now,
          request: input.request,
          requestBody: {
            completeChecklist: true,
            ...(input.requestBody.lmsIntegrationId
              ? { integrationId: input.requestBody.lmsIntegrationId }
              : {}),
            note,
            retryFailedRuns: true,
            syncDeliveredAssignments: true
          },
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: input.tenantUuid
        });
      }
    }

    const adoptionAuditEntry = await appendWorkerAuditLogEntry({
      action: "adoption.readiness_hardened",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: input.tenantExternalKey,
      entityType: "enterprise",
      metadata: adoptionReadinessHardenedAuditMetadata({
        completedMilestoneIds,
        lmsReadiness,
        note,
        publishedAssignmentIds: assignmentReadiness.publishedAssignmentIds,
        skippedAssignmentIds: assignmentReadiness.skippedAssignmentIds
      }),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const tenantProfileResult = await input.client.query(launchEvidenceTenantProfileSql, [
      input.tenantUuid
    ]);
    const tenantProfile = launchEvidenceTenantProfileFromRow(
      tenantProfileResult.rows[0],
      input.tenantExternalKey
    );
    const launchEvidence = await readWorkerLaunchEvidencePacketInTransaction({
      auditEntries: [adoptionAuditEntry],
      client: input.client,
      generatedAt: input.now.toISOString(),
      readiness: launchApproval.launchEvidence.launchReadiness,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile,
      tenantUuid: input.tenantUuid
    });
    const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
      authority: input.authority,
      client: input.client,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return {
      completedMilestoneIds,
      launchApproval,
      launchEvidence,
      ...(lmsReadiness ? { lmsReadiness } : {}),
      procurementReadiness: evidencePackets.procurementReadiness,
      publishedAssignmentIds: assignmentReadiness.publishedAssignmentIds,
      skippedAssignmentIds: assignmentReadiness.skippedAssignmentIds,
      trustEvidence: evidencePackets.trustEvidence
    };
  }

  async function hardenAdoptionReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAdoptionReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAdoptionReadinessHardeningResult<EvidencePackets>> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "adoption_readiness_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "adoption_readiness_hardening_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await authorizeWorkerSessionForRoute({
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

        return hardenAdoptionReadinessInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  return {
    hardenAdoptionReadinessInPostgres,
    hardenAdoptionReadinessInTransaction,
    hardenLaunchApprovalInPostgres,
    hardenLaunchReadinessInPostgres
  };
}
