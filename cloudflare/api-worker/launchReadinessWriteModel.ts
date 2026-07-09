import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerImplementationStepStatus } from "./implementationChecklistPrimitives";
import type { WorkerPolicyReadinessHardeningInput } from "./launchInputPrimitives";
import type { WorkerLaunchApprovalWorkOrdersInput } from "./launchApprovalWorkOrdersPrimitives";
import type { WorkerTenantLaunchActivationInput } from "./tenantLaunchActivationPrimitives";

/**
 * Slice S27 extracts the launch readiness / launch approval / adoption /
 * renewal / policy readiness mutation chain from the Worker shell.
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
type WorkerImplementationStepCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training";
type EnterpriseReportType =
  | "usage_summary"
  | "audit_activity"
  | "capacity_planning"
  | "launch_operations"
  | "access_review_evidence"
  | "launch_evidence"
  | "renewal_evidence"
  | "trust_evidence"
  | "procurement_readiness"
  | "enterprise_evidence_bundle";
type EnterpriseReportFormat = "csv" | "json";
type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";
type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";
type LaunchWorkOrderVisibleScope = "tenant" | "organization_unit";
type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";
type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
type OrganizationUnitType = "district" | "school" | "department";
type PolicySeverity = "info" | "warning" | "critical";
type PolicyViolationStatus = "open" | "acknowledged" | "resolved";
type ReportExportStatus = "queued" | "completed" | "failed";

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

type WorkerRenewalReadinessHardeningInput = WorkerAdoptionReadinessHardeningInput & {
  completeOpenWorkOrders?: boolean;
  exportFormat?: EnterpriseReportFormat;
};

type WorkerTenantLaunchSignOffInput = {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings: boolean;
  note?: string;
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
    requirements?: WorkerLaunchApprovalRequirement[];
    remediationActions: number;
    status: "blocked" | "ready" | "warning" | string;
    warnings: number;
  };
  launchReadiness: LaunchReadinessReport;
  ownerSignOff: JsonObject & {
    status: "pending" | "signed_off" | string;
  };
};

type WorkerCustomerSuccessMilestone = JsonObject & {
  id: string;
  ownerRole: EnterpriseRole;
  status: "blocked" | "completed" | "in_progress" | "not_started";
  title: string;
};

type WorkerCustomerSuccessMilestoneInput = {
  id: string;
  note?: string;
  status: WorkerCustomerSuccessMilestone["status"];
};

type WorkerCustomerSuccessPlan = JsonObject & {
  lifecycleStage: string;
  milestones: WorkerCustomerSuccessMilestone[];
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

type WorkerRenewalEvidencePacket = JsonObject;

type WorkerRenewalReadinessHardeningResult = {
  adoptionReadiness: WorkerAdoptionReadinessHardeningResult<PolicyReadinessEvidencePackets>;
  completedMilestoneIds: string[];
  completedWorkOrderIds: string[];
  procurementReadiness: PolicyReadinessEvidencePackets["procurementReadiness"];
  renewalEvidence: WorkerRenewalEvidencePacket;
  reportExportIds: string[];
  trustEvidence: PolicyReadinessEvidencePackets["trustEvidence"];
};

type WorkerReportExportCreateInput = {
  format: EnterpriseReportFormat;
  periodEnd?: string;
  periodStart?: string;
  reportType: EnterpriseReportType;
};

type WorkerReportExportMetrics = {
  criticalRiskCount: number;
  recordCount: number;
  remediationActionCount: number;
  riskCount: number;
};

type WorkerReportExport = JsonObject & {
  completedAt: string;
  createdAt: string;
  format: EnterpriseReportFormat;
  id: string;
  periodEnd: string;
  periodStart: string;
  reportType: EnterpriseReportType;
  status: ReportExportStatus;
  tenantId: string;
};

type WorkerAdminNotification = JsonObject & {
  category: string;
  createdAt: string;
  id: string;
  message: string;
  severity: string;
  status: string;
  tenantId: string;
  title: string;
};

type WorkerTenantHealthScore = JsonObject & {
  generatedAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
  score: number;
  status: string;
};

type WorkerOrganizationUnit = JsonObject & {
  id: string;
  name: string;
  status: OrganizationUnitStatus;
  type: OrganizationUnitType;
  uuid?: string;
};

type LaunchWorkOrder = JsonObject & {
  category: LaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: LaunchWorkOrderPriority;
  slaStatus?: LaunchWorkOrderSlaStatus;
  sourceApprovalRequirementId?: string;
  sourcePolicyViolationId?: string;
  status: LaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

type WorkerLaunchWorkOrderUpdateInput = {
  dueAt?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  priority?: LaunchWorkOrderPriority;
  status?: LaunchWorkOrderStatus;
};

type LaunchWorkOrderQueueSummary = JsonObject & {
  canManageAll: boolean;
  tenantId: string;
  total: number;
  visibleScope: LaunchWorkOrderVisibleScope;
  workOrders: LaunchWorkOrder[];
};

type PolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";

type WorkerPolicyViolation = JsonObject & {
  action: PolicyAction;
  actorId: string;
  actorName: string;
  createdAt: string;
  decisionId: string;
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

type WorkerPolicyViolationStatusInput = {
  resolutionNote?: string;
  status: Exclude<PolicyViolationStatus, "open">;
};

type WorkerLaunchApprovalRequirement = JsonObject & {
  id: string;
  organizationUnitId?: string;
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
  analyticsReadModelSql: string;
  applyWorkerCustomerSuccessMilestoneUpdate(input: {
    milestone: WorkerCustomerSuccessMilestone;
    now: string;
    request: WorkerCustomerSuccessMilestoneInput;
  }): WorkerCustomerSuccessMilestone;
  buildAuditIntegrityReportFromRows(rows: QueryResultRow[], tenantExternalKey: string): Promise<unknown>;
  applyWorkerLaunchWorkOrderUpdate(input: {
    authority: WorkerSessionAuthority;
    now: string;
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    workOrder: LaunchWorkOrder;
  }): LaunchWorkOrder;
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
  buildLaunchWorkOrderQueueSummary(input: {
    authority: WorkerSessionAuthority;
    organizationUnits: WorkerOrganizationUnit[];
    policy: unknown;
    tenantExternalKey: string;
    workOrders: LaunchWorkOrder[];
  }): LaunchWorkOrderQueueSummary;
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
  buildWorkerLaunchApprovalRequirementWorkOrder(input: {
    authority: WorkerSessionAuthority;
    note?: string;
    now: string;
    nowMs: number;
    organizationUnits: WorkerOrganizationUnit[];
    requirement: WorkerLaunchApprovalRequirement;
    tenantExternalKey: string;
  }): LaunchWorkOrder;
  buildWorkerLaunchEvidencePacket(input: JsonObject): Promise<WorkerLaunchEvidencePacket>;
  buildWorkerPolicyRemediationEvidence(
    policyViolations: WorkerPolicyViolation[],
    launchWorkOrders: LaunchWorkOrder[]
  ): unknown;
  buildWorkerPolicyViolationWorkOrder(input: {
    authority: WorkerSessionAuthority;
    note: string;
    now: string;
    organizationUnits: WorkerOrganizationUnit[];
    tenantExternalKey: string;
    violation: WorkerPolicyViolation;
  }): LaunchWorkOrder;
  buildWorkerRenewalEvidencePacket(input: JsonObject): WorkerRenewalEvidencePacket;
  buildWorkerReportExport(input: {
    authority: WorkerSessionAuthority;
    id: string;
    metrics: WorkerReportExportMetrics;
    now: string;
    periodEnd: string;
    periodStart: string;
    requestBody: WorkerReportExportCreateInput;
    tenantExternalKey: string;
  }): WorkerReportExport;
  buildWorkerRiskRegister(input: JsonObject): Promise<unknown>;
  canManageAllLaunchWorkOrdersForAuthority(authority: WorkerSessionAuthority): boolean;
  commitTenantLaunchGateAuditAndReject(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    code: string;
    createdAt: Date;
    entityId: string;
    metadata: AuditMetadata;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<never>;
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
  customerSuccessPlanFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerCustomerSuccessPlan>;
  customerSuccessMilestoneUpdatedAuditMetadata(input: {
    previousMilestone: WorkerCustomerSuccessMilestone;
    request: WorkerCustomerSuccessMilestoneInput;
    updatedMilestone: WorkerCustomerSuccessMilestone;
  }): AuditMetadata;
  defaultWorkerAdoptionReadinessNote(input: {
    authority: WorkerSessionAuthority;
    requestBody: WorkerAdoptionReadinessHardeningInput;
  }): string;
  defaultWorkerPolicyReadinessNote(authority: WorkerSessionAuthority): string;
  generatedWorkerReportExportExternalKey(): string;
  hardenLmsReadinessInTransaction(input: TransactionInput<JsonObject>): Promise<WorkerLmsReadinessHardeningResult>;
  implementationReadinessFromRow(row: QueryResultRow | undefined): Promise<LaunchReadinessReport>;
  implementationReadinessReadModelSql: string;
  implementationReadinessRowFromQueryRow(row: QueryResultRow): QueryResultRow;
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
  launchApprovalWorkOrderCreatedAuditMetadata(workOrder: LaunchWorkOrder): AuditMetadata;
  launchApprovalWorkOrdersCreatedAuditMetadata(input: {
    approvalGateStatus: string;
    requirementsToCreate: WorkerLaunchApprovalRequirement[];
    skippedRequirementIds: string[];
    workOrders: LaunchWorkOrder[];
  }): AuditMetadata;
  launchReadinessChecklistItemsForUpdateSql: string;
  launchReadinessPendingApprovalsForUpdateSql: string;
  launchReadinessReviewTasksForPendingApprovalsForUpdateSql: string;
  launchWorkOrderFromRow(row: QueryResultRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  launchWorkOrderQueueReadModelSql: string;
  launchWorkOrderRowFromQueryRow(row: QueryResultRow): QueryResultRow;
  launchWorkOrderSlaReviewForUpdateSql: string;
  launchWorkOrderUpdatedAuditMetadata(input: {
    requestBody: WorkerLaunchWorkOrderUpdateInput;
    workOrder: LaunchWorkOrder;
  }): AuditMetadata;
  isLaunchWorkOrderVisibleToAuthority(input: {
    authority: WorkerSessionAuthority;
    organizationUnits: WorkerOrganizationUnit[];
    workOrder: LaunchWorkOrder;
  }): boolean;
  policyViolationForStatusForUpdateSql: string;
  policyViolationFromRow(
    row: UsageOperationalRecordRow,
    tenantExternalKey: string
  ): Promise<WorkerPolicyViolation>;
  policyViolationRecordWrite?(input: {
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
  publishAdoptionReadinessAssignmentsInTransaction(input: TransactionInput<WorkerAdoptionReadinessHardeningInput> & {
    note: string;
  }): Promise<WorkerAdoptionAssignmentReadiness>;
  readPolicyReadinessEvidencePacketsInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<EvidencePackets>;
  readWorkerReportExportMetrics(input: {
    client: PostgresClientLike;
    periodEnd: string;
    periodStart: string;
    reportType: EnterpriseReportType;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerReportExportMetrics>;
  renewalEvidenceCustomerSuccessPlanSql: string;
  renewalEvidenceOperationalRecordTypes: readonly string[];
  reviewTaskFromOperationalRecordRow(
    row: OperationalRecordDigestRow,
    tenantExternalKey: string
  ): Promise<ReviewTask>;
  resolveLaunchWorkOrderOrganizationUnitUuid(input: {
    client: PostgresClientLike;
    existingOrganizationUnitUuid?: string | null;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<string>;
  resolvedWorkerPolicyReadinessViolationIds(input: {
    directlyResolvedViolationIds: string[];
    policyViolations: Map<string, WorkerPolicyViolation>;
    workOrders: LaunchWorkOrder[];
  }): string[];
  riskRegisterOperationalReadModelSql: string;
  riskRegisterTenantProfileFromRow(row: QueryResultRow | undefined, tenantExternalKey: string): unknown;
  riskRegisterTenantProfileSql: string;
  riskRegisterVerifiedOperationalRows(rows: QueryResultRow[], tenantExternalKey: string): Promise<QueryResultRow[]>;
  selectActiveWorkerPolicyWorkOrders(workOrders: LaunchWorkOrder[]): LaunchWorkOrder[];
  selectUnresolvedWorkerPolicyViolations(
    violations: Iterable<WorkerPolicyViolation>
  ): WorkerPolicyViolation[];
  selectWorkerLaunchApprovalRequirementsForWorkOrders(input: {
    existingWorkOrders: LaunchWorkOrder[];
    requirements: WorkerLaunchApprovalRequirement[];
  }): {
    requirementsToCreate: WorkerLaunchApprovalRequirement[];
    skippedRequirementIds: string[];
  };
  selectWorkerPolicyViolationsForWorkOrders(input: {
    existingWorkOrders: LaunchWorkOrder[];
    violations: WorkerPolicyViolation[];
  }): {
    skippedViolationIds: string[];
    violationsToCreate: WorkerPolicyViolation[];
  };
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
  tenantLaunchBlockedAuditMetadata(input: JsonObject): AuditMetadata;
  tenantLaunchCriticalRiskBlockedAuditMetadata(input: JsonObject): AuditMetadata;
  tenantLaunchSignOffAuditMetadata(input: JsonObject): AuditMetadata;
  tenantLaunchWarningAcknowledgementAuditMetadata(input: JsonObject): AuditMetadata;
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
  tenantPlanForUpdateSql: string;
  tenantPlanFromRow(row: QueryResultRow): WorkerTenantPlanUpdateInput;
  tenantPlanUpdatedAuditMetadata(plan: WorkerTenantPlanUpdateInput): AuditMetadata;
  tenantPlanUpdateSql: string;
  tenantPlanUsageFromRow(row: QueryResultRow | undefined): unknown;
  tenantPlanUsageSql: string;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  usageOperationalRecordRowFromQueryRow(row: QueryResultRow, recordType: string): UsageOperationalRecordRow;
  usageReportAuditActionActivitySql: string;
  usageReportAuditCountSql: string;
  usageReportAuditRoleActivitySql: string;
  usageReportBlockedPlanEventsCountSql: string;
  usageReportFromRows(input: JsonObject): Promise<unknown>;
  usageReportOpenPolicyViolationsCountSql: string;
  usageReportPlanUsageSql: string;
  usageReportRecentAuditSql: string;
  usageReportRecentPlanLimitEventsSql: string;
  usageReportRecentPolicyViolationsSql: string;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerLaunchApprovalWorkOrderNotification(input: {
    now: string;
    tenantExternalKey: string;
    workOrder: LaunchWorkOrder;
  }): WorkerAdminNotification;
  workerLaunchReadinessBlockedCheckTitles(readiness: LaunchReadinessReport): string[];
  workerLaunchReadinessWarningCheckTitles(readiness: LaunchReadinessReport): string[];
  workerTenantHealthReviewNotification(input: {
    now: string;
    tenantExternalKey: string;
    tenantHealth: WorkerTenantHealthScore;
  }): Promise<WorkerAdminNotification | undefined>;
  workerImplementationChecklistRecordWrite(input: {
    item: WorkerImplementationChecklistItem;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerLaunchWorkOrderRecordWrite(input: {
    occurredAt: string;
    workOrder: LaunchWorkOrder;
  }): WorkerOperationalRecordWrite;
  workerOrganizationUnitFromRow(row: QueryResultRow): WorkerOrganizationUnit;
  workerPolicyViolationRecordWrite(input: {
    occurredAt: string;
    violation: WorkerPolicyViolation;
  }): WorkerOperationalRecordWrite;
  workerPolicyViolationWorkOrderNotification(input: {
    now: string;
    tenantExternalKey: string;
    workOrder: LaunchWorkOrder;
  }): WorkerAdminNotification;
  workerReportExportPeriod(input: {
    now: Date;
    requestBody: WorkerReportExportCreateInput;
  }): {
    periodEnd: string;
    periodStart: string;
  };
  workerReportExportRecordWrite(input: {
    occurredAt: string;
    reportExport: WorkerReportExport;
  }): WorkerOperationalRecordWrite;
  reportExportCompletedAuditMetadata(reportExport: WorkerReportExport): AuditMetadata;
  reportExportRequestedAuditMetadata(reportExport: WorkerReportExport): AuditMetadata;
  timestampMs(value: unknown): number | undefined;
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
  hardenRenewalReadinessInPostgres(
    input: WriteModelInput<Config, WorkerRenewalReadinessHardeningInput>
  ): Promise<WorkerRenewalReadinessHardeningResult>;
  hardenPolicyReadinessInPostgres(
    input: WriteModelInput<Config, WorkerPolicyReadinessHardeningInput>
  ): Promise<{
    completedWorkOrderIds: string[];
    createdWorkOrderIds: string[];
    openPolicyViolations: number;
    resolvedViolationIds: string[];
  } & EvidencePackets>;
  createLaunchApprovalWorkOrdersInPostgres(
    input: WriteModelInput<Config, WorkerLaunchApprovalWorkOrdersInput>
  ): Promise<{
    packet: WorkerLaunchEvidencePacket;
    queue: LaunchWorkOrderQueueSummary;
    skippedRequirementIds: string[];
    workOrders: LaunchWorkOrder[];
  }>;
  activateTenantLaunchInPostgres(
    input: WriteModelInput<Config, WorkerTenantLaunchActivationInput>
  ): Promise<void>;
  signOffTenantLaunchInPostgres(
    input: WriteModelInput<Config, WorkerTenantLaunchSignOffInput>
  ): Promise<void>;
} {
  const {
    adoptionReadinessHardenedAuditMetadata,
    aiSafetyEvaluationFromRow,
    aiSafetyEvaluationRowFromQueryRow,
    aiSafetyEvaluationsReadModelSql,
    analyticsReadModelSql,
    appendAuditLogEntry: appendWorkerAuditLogEntry,
    applyWorkerCustomerSuccessMilestoneUpdate,
    applyWorkerImplementationChecklistStatusUpdate,
    applyWorkerLaunchWorkOrderUpdate,
    applyWorkerPolicyViolationStatusUpdate,
    applyWorkerTenantHealthReview,
    approvalRequestFromOperationalRow,
    approvalStatusAuditMetadata,
    assertTenantPlanCapacity,
    assertWorkerPermission,
    auditLogEntriesFromRows,
    auditLogIntegrityReadModelSql,
    authorizeWorkerSessionForRoute,
    buildLaunchWorkOrderQueueSummary,
    buildAuditIntegrityReportFromRows,
    buildWorkerApprovalStatusArtifacts,
    buildWorkerLaunchApprovalRequirementWorkOrder,
    buildWorkerLaunchEvidencePacket,
    buildWorkerPolicyRemediationEvidence,
    buildWorkerPolicyViolationWorkOrder,
    buildWorkerRenewalEvidencePacket,
    buildWorkerReportExport,
    buildWorkerRiskRegister,
    canManageAllLaunchWorkOrdersForAuthority,
    commitTenantLaunchGateAuditAndReject,
    completeAdoptionReadinessMilestonesInTransaction,
    createAuthorizationError,
    customerSuccessMilestoneUpdatedAuditMetadata,
    customerSuccessMilestoneRecordWrite,
    customerSuccessPlanFromRow,
    customerSuccessPlanForUpdateSql,
    customerSuccessPlanFromRowForUpdate,
    defaultWorkerAdoptionReadinessNote,
    defaultWorkerPolicyReadinessNote,
    generatedWorkerReportExportExternalKey,
    hardenLmsReadinessInTransaction,
    implementationReadinessFromRow,
    implementationReadinessReadModelSql,
    implementationReadinessRowFromQueryRow,
    implementationChecklistAuditMetadata,
    implementationChecklistItemFromOperationalRow,
    isLaunchWorkOrderVisibleToAuthority,
    launchApprovalWorkOrderCreatedAuditMetadata,
    launchApprovalWorkOrdersCreatedAuditMetadata,
    launchEvidenceOperationalRecordTypes,
    launchEvidenceTenantProfileFromRow,
    launchEvidenceTenantProfileSql,
    launchOperationsPolicyFromRow,
    launchOperationsPolicyReadModelSql,
    launchReadinessChecklistItemsForUpdateSql,
    launchReadinessPendingApprovalsForUpdateSql,
    launchReadinessReviewTasksForPendingApprovalsForUpdateSql,
    launchWorkOrderFromRow,
    launchWorkOrderOrganizationUnitsSql,
    launchWorkOrderQueueReadModelSql,
    launchWorkOrderRowFromQueryRow,
    launchWorkOrderSlaReviewForUpdateSql,
    launchWorkOrderUpdatedAuditMetadata,
    policyViolationForStatusForUpdateSql,
    policyViolationFromRow,
    policyViolationStatusAuditAction,
    policyViolationStatusAuditMetadata,
    policyViolationsForWorkOrdersForUpdateSql,
    policyViolationWorkOrderCreatedAuditMetadata,
    policyViolationWorkOrdersCreatedAuditMetadata,
    publishAdoptionReadinessAssignmentsInTransaction,
    readPolicyReadinessEvidencePacketsInTransaction,
    readWorkerReportExportMetrics,
    renewalEvidenceCustomerSuccessPlanSql,
    renewalEvidenceOperationalRecordTypes,
    requiredSessionProof,
    resolveLaunchWorkOrderOrganizationUnitUuid,
    resolvedWorkerPolicyReadinessViolationIds,
    reviewTaskFromOperationalRecordRow,
    riskRegisterOperationalReadModelSql,
    riskRegisterTenantProfileFromRow,
    riskRegisterTenantProfileSql,
    riskRegisterVerifiedOperationalRows,
    selectActiveWorkerPolicyWorkOrders,
    selectUnresolvedWorkerPolicyViolations,
    selectWorkerLaunchApprovalRequirementsForWorkOrders,
    selectWorkerPolicyViolationsForWorkOrders,
    serviceName,
    syncWorkerTemplateApprovalStatus,
    templateAssignmentConnectedLmsIntegrationSql,
    tenantExternalKeyToUuid,
    tenantLaunchActivatedAuditMetadata,
    tenantLaunchActivationTenantProfileForUpdateSql,
    tenantLaunchActivationUpdateSql,
    tenantLaunchBlockedAuditMetadata,
    tenantLaunchCriticalRiskBlockedAuditMetadata,
    tenantLaunchSignOffAuditMetadata,
    tenantLaunchWarningAcknowledgementAuditMetadata,
    tenantHealthForUpdateSql,
    tenantHealthFromRowForUpdate,
    tenantHealthRecordWrite,
    tenantHealthReviewAuditMetadata,
    tenantPlanForUpdateSql,
    tenantPlanFromRow,
    tenantPlanUpdatedAuditMetadata,
    tenantPlanUpdateSql,
    tenantPlanUsageFromRow,
    tenantPlanUsageSql,
    upsertOperationalRecord: upsertWorkerOperationalRecord,
    usageOperationalRecordRowFromQueryRow,
    usageReportAuditActionActivitySql,
    usageReportAuditCountSql,
    usageReportAuditRoleActivitySql,
    usageReportBlockedPlanEventsCountSql,
    usageReportFromRows,
    usageReportOpenPolicyViolationsCountSql,
    usageReportPlanUsageSql,
    usageReportRecentAuditSql,
    usageReportRecentPlanLimitEventsSql,
    usageReportRecentPolicyViolationsSql,
    workerAdminNotificationRecordWrite,
    workerLaunchApprovalWorkOrderNotification,
    workerLaunchReadinessBlockedCheckTitles,
    workerLaunchReadinessWarningCheckTitles,
    workerTenantHealthReviewNotification,
    workerImplementationChecklistRecordWrite,
    workerLaunchWorkOrderRecordWrite,
    workerOrganizationUnitFromRow,
    workerPolicyViolationRecordWrite,
    workerPolicyViolationWorkOrderNotification,
    workerReportExportPeriod,
    workerReportExportRecordWrite,
    reportExportCompletedAuditMetadata,
    reportExportRequestedAuditMetadata,
    timestampMs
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


  function defaultWorkerRenewalReadinessNote(input: {
    authority: WorkerSessionAuthority;
    requestBody: WorkerRenewalReadinessHardeningInput;
  }): string {
    return input.requestBody.note?.trim() ||
      `Renewal evidence readiness hardened by ${input.authority.userName}.`;
  }

  function workerRenewalReportExportTypes(): EnterpriseReportType[] {
    return [
      "renewal_evidence",
      "procurement_readiness",
      "trust_evidence"
    ];
  }

  async function createReportExportInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerReportExportCreateInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerReportExport> {
    await assertWorkerPermission({
      client: input.client,
      permission: "reports.export",
      roles: input.authority.roles,
      tenantUuid: input.tenantUuid
    });

    const period = workerReportExportPeriod({
      now: input.now,
      requestBody: input.requestBody
    });
    const metrics = await readWorkerReportExportMetrics({
      client: input.client,
      periodEnd: period.periodEnd,
      periodStart: period.periodStart,
      reportType: input.requestBody.reportType,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    const occurredAt = input.now.toISOString();
    const reportExport = buildWorkerReportExport({
      authority: input.authority,
      id: generatedWorkerReportExportExternalKey(),
      metrics,
      now: occurredAt,
      periodEnd: period.periodEnd,
      periodStart: period.periodStart,
      requestBody: input.requestBody,
      tenantExternalKey: input.tenantExternalKey
    });

    await upsertWorkerOperationalRecord({
      client: input.client,
      record: workerReportExportRecordWrite({
        occurredAt,
        reportExport
      }),
      tenantUuid: input.tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "report.export.completed",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: reportExport.id,
      entityType: "report_export",
      metadata: reportExportCompletedAuditMetadata(reportExport),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "report.export.requested",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: reportExport.id,
      entityType: "report_export",
      metadata: reportExportRequestedAuditMetadata(reportExport),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return reportExport;
  }

  async function reviewTenantHealthInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{
    adminNotification?: WorkerAdminNotification;
    tenantHealth: WorkerTenantHealthScore;
  }> {
    await assertWorkerPermission({
      client: input.client,
      permission: "implementation.manage",
      roles: input.authority.roles,
      tenantUuid: input.tenantUuid
    });

    const tenantHealthResult = await input.client.query(tenantHealthForUpdateSql, [
      input.tenantUuid
    ]);
    const existingRow = tenantHealthResult.rows[0] as UsageOperationalRecordRow | undefined;

    if (!existingRow) {
      throw createAuthorizationError(404, "tenant_health_not_found");
    }

    const existingHealth = await tenantHealthFromRowForUpdate(
      existingRow,
      input.tenantExternalKey
    );
    const nowIso = input.now.toISOString();
    const reviewedHealth = applyWorkerTenantHealthReview({
      actorName: input.authority.userName,
      now: nowIso,
      tenantHealth: existingHealth
    });
    const adminNotification = await workerTenantHealthReviewNotification({
      now: nowIso,
      tenantExternalKey: input.tenantExternalKey,
      tenantHealth: reviewedHealth
    });

    await upsertWorkerOperationalRecord({
      client: input.client,
      record: tenantHealthRecordWrite({
        occurredAt: nowIso,
        tenantExternalKey: input.tenantExternalKey,
        tenantHealth: reviewedHealth
      }),
      tenantUuid: input.tenantUuid
    });

    if (adminNotification) {
      await upsertWorkerOperationalRecord({
        client: input.client,
        record: workerAdminNotificationRecordWrite({
          notification: adminNotification,
          occurredAt: nowIso
        }),
        tenantUuid: input.tenantUuid
      });
    }

    await appendWorkerAuditLogEntry({
      action: "tenant.health.reviewed",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: input.tenantExternalKey,
      entityType: "tenant_health",
      metadata: tenantHealthReviewAuditMetadata(reviewedHealth),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return {
      ...(adminNotification ? { adminNotification } : {}),
      tenantHealth: reviewedHealth
    };
  }

  async function completeRenewalMilestoneInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    note: string;
    now: Date;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<string[]> {
    await assertWorkerPermission({
      client: input.client,
      permission: "implementation.manage",
      roles: input.authority.roles,
      tenantUuid: input.tenantUuid
    });

    const planResult = await input.client.query(customerSuccessPlanForUpdateSql, [
      input.tenantUuid
    ]);
    const existingRow = planResult.rows[0] as UsageOperationalRecordRow | undefined;

    if (!existingRow) {
      throw createAuthorizationError(404, "customer_success_plan_not_found");
    }

    const existingPlan = await customerSuccessPlanFromRowForUpdate(
      existingRow,
      input.tenantExternalKey
    );
    const existingMilestone = existingPlan.milestones.find(
      (milestone) => milestone.id === "success_renewal_packet"
    );

    if (!existingMilestone || existingMilestone.status === "completed") {
      return [];
    }

    const nowIso = input.now.toISOString();
    const updatedMilestone = applyWorkerCustomerSuccessMilestoneUpdate({
      milestone: existingMilestone,
      now: nowIso,
      request: {
        id: existingMilestone.id,
        note: input.note,
        status: "completed"
      }
    });
    const updatedPlan: WorkerCustomerSuccessPlan = {
      ...existingPlan,
      milestones: existingPlan.milestones.map((milestone) =>
        milestone.id === updatedMilestone.id ? updatedMilestone : milestone
      ),
      updatedAt: nowIso
    };

    await upsertWorkerOperationalRecord({
      client: input.client,
      record: customerSuccessMilestoneRecordWrite({
        externalKey: existingRow.external_key,
        occurredAt: nowIso,
        plan: updatedPlan,
        status: existingRow.status,
        title: existingRow.title
      }),
      tenantUuid: input.tenantUuid
    });
    await appendWorkerAuditLogEntry({
      action: "success.milestone.updated",
      authority: input.authority,
      client: input.client,
      createdAt: input.now,
      entityId: updatedMilestone.id,
      entityType: "success_plan",
      metadata: {
        ...customerSuccessMilestoneUpdatedAuditMetadata({
          previousMilestone: existingMilestone,
          request: {
            id: existingMilestone.id,
            note: input.note,
            status: "completed"
          },
          updatedMilestone
        }),
        hardening: true
      },
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid: input.tenantUuid
    });

    return [updatedMilestone.id];
  }

  async function completeRenewalOpenWorkOrdersInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    note: string;
    now: Date;
    request: Request;
    requestBody: WorkerRenewalReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<string[]> {
    if (input.requestBody.completeOpenWorkOrders === false) {
      return [];
    }

    await assertWorkerPermission({
      client: input.client,
      permission: "implementation.manage",
      roles: input.authority.roles,
      tenantUuid: input.tenantUuid
    });

    const organizationUnitResult = await input.client.query(launchWorkOrderOrganizationUnitsSql, [
      input.tenantUuid
    ]);
    const organizationUnits = organizationUnitResult.rows.map(workerOrganizationUnitFromRow);
    const workOrderResult = await input.client.query(launchWorkOrderSlaReviewForUpdateSql, [
      input.tenantUuid
    ]);
    const nowIso = input.now.toISOString();
    const completedWorkOrderIds: string[] = [];

    for (const row of workOrderResult.rows) {
      const workOrderRow = row as LaunchWorkOrderRow & {
        organization_unit_uuid?: string | null;
      };
      const workOrder = launchWorkOrderFromRow(
        launchWorkOrderRowFromQueryRow(workOrderRow),
        input.tenantExternalKey
      );

      if (
        workOrder.status === "completed" ||
        !isLaunchWorkOrderVisibleToAuthority({
          authority: input.authority,
          organizationUnits,
          workOrder
        })
      ) {
        continue;
      }

      const requestBody: WorkerLaunchWorkOrderUpdateInput = {
        note: input.note,
        status: "completed"
      };
      const organizationUnitUuid = await resolveLaunchWorkOrderOrganizationUnitUuid({
        client: input.client,
        existingOrganizationUnitUuid: workOrderRow.organization_unit_uuid,
        organizationUnitId: workOrder.organizationUnitId,
        tenantUuid: input.tenantUuid
      });
      const shouldResolvePolicyViolation = Boolean(workOrder.sourcePolicyViolationId);
      let resolvedPolicyViolation: WorkerPolicyViolation | undefined;

      if (shouldResolvePolicyViolation && workOrder.sourcePolicyViolationId) {
        const violationResult = await input.client.query(policyViolationForStatusForUpdateSql, [
          input.tenantUuid,
          workOrder.sourcePolicyViolationId
        ]);
        const existingRow = violationResult.rows[0] as UsageOperationalRecordRow | undefined;
        const linkedViolation = existingRow
          ? await policyViolationFromRow(existingRow, input.tenantExternalKey)
          : undefined;

        if (!linkedViolation) {
          throw createAuthorizationError(409, "launch_work_order_policy_violation_not_found");
        }

        if (linkedViolation.status !== "resolved") {
          resolvedPolicyViolation = {
            ...linkedViolation,
            resolutionNote: `${input.note} Remediated through renewal readiness work order ${workOrder.id}.`,
            resolvedAt: nowIso,
            resolvedBy: input.authority.userName,
            status: "resolved"
          };
        }
      }

      const updatedWorkOrder = applyWorkerLaunchWorkOrderUpdate({
        authority: input.authority,
        now: nowIso,
        requestBody,
        workOrder
      });

      await upsertWorkerOperationalRecord({
        client: input.client,
        organizationUnitUuid,
        record: workerLaunchWorkOrderRecordWrite({
          occurredAt: nowIso,
          workOrder: updatedWorkOrder
        }),
        tenantUuid: input.tenantUuid
      });

      if (resolvedPolicyViolation) {
        await upsertWorkerOperationalRecord({
          client: input.client,
          record: workerPolicyViolationRecordWrite({
            occurredAt: nowIso,
            violation: resolvedPolicyViolation
          }),
          tenantUuid: input.tenantUuid
        });
        await appendWorkerAuditLogEntry({
          action: "policy.violation.resolved",
          authority: input.authority,
          client: input.client,
          createdAt: input.now,
          entityId: resolvedPolicyViolation.id,
          entityType: "policy_violation",
          metadata: {
            resolutionNote: resolvedPolicyViolation.resolutionNote ?? null,
            sourceWorkOrderId: workOrder.id,
            status: "resolved"
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid: input.tenantUuid
        });
      }

      await appendWorkerAuditLogEntry({
        action: "launch.work_order.updated",
        authority: input.authority,
        client: input.client,
        createdAt: input.now,
        entityId: updatedWorkOrder.id,
        entityType: "launch_work_order",
        metadata: {
          ...launchWorkOrderUpdatedAuditMetadata({
            requestBody,
            workOrder
          }),
          hardening: true
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid: input.tenantUuid
      });
      completedWorkOrderIds.push(updatedWorkOrder.id);
    }

    return completedWorkOrderIds;
  }

  async function readRenewalEvidenceInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    generatedAt: Date;
    periodEnd: string;
    periodStart: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerRenewalEvidencePacket> {
    await assertWorkerPermission({
      client: input.client,
      permission: "reports.export",
      roles: input.authority.roles,
      tenantUuid: input.tenantUuid
    });

    const periodValues = [input.tenantUuid, input.periodStart, input.periodEnd] as const;
    const tenantProfileResult = await input.client.query(riskRegisterTenantProfileSql, [
      input.tenantUuid
    ]);
    const launchPolicyResult = await input.client.query(launchOperationsPolicyReadModelSql, [
      input.tenantUuid
    ]);
    const readinessResult = await input.client.query(implementationReadinessReadModelSql, [
      input.tenantUuid
    ]);
    const analyticsResult = await input.client.query(analyticsReadModelSql, [input.tenantUuid]);
    const planUsageResult = await input.client.query(usageReportPlanUsageSql, [input.tenantUuid]);
    const auditCountResult = await input.client.query(usageReportAuditCountSql, periodValues);
    const actionActivityResult = await input.client.query(
      usageReportAuditActionActivitySql,
      periodValues
    );
    const roleActivityResult = await input.client.query(
      usageReportAuditRoleActivitySql,
      periodValues
    );
    const recentAuditResult = await input.client.query(usageReportRecentAuditSql, periodValues);
    const blockedPlanEventsCountResult = await input.client.query(
      usageReportBlockedPlanEventsCountSql,
      periodValues
    );
    const planLimitResult = await input.client.query(
      usageReportRecentPlanLimitEventsSql,
      periodValues
    );
    const openPolicyViolationsCountResult = await input.client.query(
      usageReportOpenPolicyViolationsCountSql,
      periodValues
    );
    const policyViolationResult = await input.client.query(
      usageReportRecentPolicyViolationsSql,
      periodValues
    );
    const operationalResult = await input.client.query(riskRegisterOperationalReadModelSql, [
      input.tenantUuid,
      [...renewalEvidenceOperationalRecordTypes]
    ]);
    const launchWorkOrderResult = await input.client.query(launchWorkOrderQueueReadModelSql, [
      input.tenantUuid
    ]);
    const customerSuccessPlanResult = await input.client.query(renewalEvidenceCustomerSuccessPlanSql, [
      input.tenantUuid
    ]);
    const auditIntegrityResult = await input.client.query(auditLogIntegrityReadModelSql, [
      input.tenantUuid
    ]);
    const aiSafetyResult = await input.client.query(aiSafetyEvaluationsReadModelSql, [
      input.tenantUuid
    ]);
    const operationalRows = await riskRegisterVerifiedOperationalRows(
      operationalResult.rows,
      input.tenantExternalKey
    );
    const readiness = await implementationReadinessFromRow(
      readinessResult.rows[0]
        ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
        : undefined
    );
    const usageReport = await usageReportFromRows({
      actionActivityRows: actionActivityResult.rows,
      analyticsRow: analyticsResult.rows[0],
      auditCountRow: auditCountResult.rows[0],
      blockedPlanEventsCountRow: blockedPlanEventsCountResult.rows[0],
      openPolicyViolationsCountRow: openPolicyViolationsCountResult.rows[0],
      periodEnd: input.periodEnd,
      periodStart: input.periodStart,
      planLimitRows: planLimitResult.rows,
      planUsageRow: planUsageResult.rows[0],
      policyViolationRows: policyViolationResult.rows,
      recentAuditRows: recentAuditResult.rows,
      roleActivityRows: roleActivityResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    const launchWorkOrders = launchWorkOrderResult.rows.map((row) =>
      launchWorkOrderFromRow(row as LaunchWorkOrderRow, input.tenantExternalKey)
    );
    const policyViolations = await Promise.all(
      operationalRows
        .filter((row) => row.record_type === "policy_violation")
        .map((row) => policyViolationFromRow(row as UsageOperationalRecordRow, input.tenantExternalKey))
    );
    const auditLog = auditLogEntriesFromRows(
      auditIntegrityResult.rows,
      input.tenantExternalKey
    );
    const auditIntegrity = await buildAuditIntegrityReportFromRows(
      auditIntegrityResult.rows,
      input.tenantExternalKey
    );
    const tenantProfile = riskRegisterTenantProfileFromRow(
      tenantProfileResult.rows[0],
      input.tenantExternalKey
    );
    const riskRegister = await buildWorkerRiskRegister({
      aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      ),
      generatedAt: input.generatedAt.toISOString(),
      operationalRows,
      policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile
    });
    const customerSuccessPlan = await customerSuccessPlanFromRow(
      usageOperationalRecordRowFromQueryRow(
        customerSuccessPlanResult.rows[0] ?? {},
        "customer_success_plan"
      ),
      input.tenantExternalKey
    );

    return buildWorkerRenewalEvidencePacket({
      auditIntegrity,
      auditLog,
      customerSuccessPlan,
      generatedAt: input.generatedAt.toISOString(),
      launchReadiness: readiness,
      policyRemediationEvidence: buildWorkerPolicyRemediationEvidence(
        policyViolations,
        launchWorkOrders
      ),
      riskRegister,
      tenantExternalKey: input.tenantExternalKey,
      tenantProfile,
      usageReport
    });
  }

  function renewalReadinessHardenedAuditMetadata(input: {
    completedMilestoneIds: string[];
    completedWorkOrderIds: string[];
    exportFormat: EnterpriseReportFormat;
    note: string;
    reportExportIds: string[];
  }): Record<string, string | number> {
    return {
      completedMilestones: input.completedMilestoneIds.length,
      completedWorkOrders: input.completedWorkOrderIds.length,
      exportFormat: input.exportFormat,
      note: input.note,
      reportExports: input.reportExportIds.length
    };
  }

  async function hardenRenewalReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerRenewalReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerRenewalReadinessHardeningResult> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName,
      beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
      clientEndError: "renewal_readiness_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "renewal_readiness_hardening_write_model_rollback_failed",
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

      const note = defaultWorkerRenewalReadinessNote({
        authority,
        requestBody: input.requestBody
      });
      const exportFormat = input.requestBody.exportFormat ?? "json";
      const adoptionReadiness = await hardenAdoptionReadinessInTransaction({
        authority,
        client,
        now: input.now,
        request: input.request,
        requestBody: {
          ...(typeof input.requestBody.acknowledgeCriticalRisks === "boolean"
            ? { acknowledgeCriticalRisks: input.requestBody.acknowledgeCriticalRisks }
            : {}),
          ...(typeof input.requestBody.acknowledgeWarnings === "boolean"
            ? { acknowledgeWarnings: input.requestBody.acknowledgeWarnings }
            : {}),
          ...(typeof input.requestBody.activateBilling === "boolean"
            ? { activateBilling: input.requestBody.activateBilling }
            : {}),
          completeTeacherEnablement: input.requestBody.completeTeacherEnablement ?? true,
          ...(input.requestBody.lmsIntegrationId
            ? { lmsIntegrationId: input.requestBody.lmsIntegrationId }
            : {}),
          note,
          publishAssignments: input.requestBody.publishAssignments ?? true,
          ...(typeof input.requestBody.syncAssignmentsToLms === "boolean"
            ? { syncAssignmentsToLms: input.requestBody.syncAssignmentsToLms }
            : {})
        },
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      }) as WorkerAdoptionReadinessHardeningResult<EvidencePackets>;
      const completedWorkOrderIds = await completeRenewalOpenWorkOrdersInTransaction({
        authority,
        client,
        note,
        now: input.now,
        request: input.request,
        requestBody: input.requestBody,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      const completedMilestoneIds = await completeRenewalMilestoneInTransaction({
        authority,
        client,
        note,
        now: input.now,
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      await reviewTenantHealthInTransaction({
        authority,
        client,
        now: input.now,
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      const reportExports: WorkerReportExport[] = [];

      for (const reportType of workerRenewalReportExportTypes()) {
        reportExports.push(await createReportExportInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: {
            format: exportFormat,
            reportType
          },
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        }));
      }

      const reportExportIds = reportExports.map((reportExport) => reportExport.id);
      await appendWorkerAuditLogEntry({
        action: "renewal.readiness_hardened",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: renewalReadinessHardenedAuditMetadata({
          completedMilestoneIds,
          completedWorkOrderIds,
          exportFormat,
          note,
          reportExportIds
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      const renewalPeriod = workerReportExportPeriod({
        now: input.now,
        requestBody: {
          format: exportFormat,
          reportType: "renewal_evidence"
        }
      });
      const renewalEvidence = await readRenewalEvidenceInTransaction({
        authority,
        client,
        generatedAt: input.now,
        periodEnd: renewalPeriod.periodEnd,
        periodStart: renewalPeriod.periodStart,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
        authority,
        client,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      return {
        adoptionReadiness,
        completedMilestoneIds,
        completedWorkOrderIds,
        procurementReadiness: evidencePackets.procurementReadiness,
        renewalEvidence,
        reportExportIds,
        trustEvidence: evidencePackets.trustEvidence
      };
      }
    });
  }

  async function hardenPolicyReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerPolicyReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }) {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName,
      clientEndError: "policy_readiness_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "policy_readiness_hardening_write_model_rollback_failed",
      run: async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
      const authority = await authorizeWorkerSessionForRoute({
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

      if (!canManageAllLaunchWorkOrdersForAuthority(authority)) {
        throw createAuthorizationError(403, "policy_readiness_hardening_scope_denied");
      }

      const note = input.requestBody.note?.trim() || defaultWorkerPolicyReadinessNote(authority);
      const organizationUnitResult = await client.query(launchWorkOrderOrganizationUnitsSql, [
        tenantUuid
      ]);
      const violationResult = await client.query(policyViolationsForWorkOrdersForUpdateSql, [
        tenantUuid,
        null
      ]);
      const workOrderResult = await client.query(launchWorkOrderSlaReviewForUpdateSql, [
        tenantUuid
      ]);
      const organizationUnits = organizationUnitResult.rows.map(workerOrganizationUnitFromRow);
      const workOrderRows = workOrderResult.rows.map((row) =>
        row as LaunchWorkOrderRow & { organization_unit_uuid?: string | null }
      );
      const existingWorkOrders = workOrderRows.map((row) =>
        launchWorkOrderFromRow(row, input.tenantExternalKey)
      );
      const workOrderRowsById = new Map(
        existingWorkOrders.map((workOrder, index) => [workOrder.id, workOrderRows[index]])
      );
      const policyViolations = await Promise.all(
        violationResult.rows.map((row) =>
          policyViolationFromRow(row as UsageOperationalRecordRow, input.tenantExternalKey)
        )
      );
      const policyViolationsById = new Map(
        policyViolations.map((violation) => [violation.id, violation])
      );
      const { skippedViolationIds, violationsToCreate } =
        selectWorkerPolicyViolationsForWorkOrders({
          existingWorkOrders,
          violations: policyViolations
        });
      const nowIso = input.now.toISOString();
      const createdWorkOrders = violationsToCreate.map((violation) =>
        buildWorkerPolicyViolationWorkOrder({
          authority,
          note,
          now: nowIso,
          organizationUnits,
          tenantExternalKey: input.tenantExternalKey,
          violation
        })
      );
      const createdWorkOrderOrganizationUnitUuids = new Map<string, string>();
      const notifications = createdWorkOrders.map((workOrder) =>
        workerPolicyViolationWorkOrderNotification({
          now: nowIso,
          tenantExternalKey: input.tenantExternalKey,
          workOrder
        })
      );

      for (const workOrder of createdWorkOrders) {
        const organizationUnitUuid = await resolveLaunchWorkOrderOrganizationUnitUuid({
          client,
          organizationUnitId: workOrder.organizationUnitId,
          tenantUuid
        });

        createdWorkOrderOrganizationUnitUuids.set(workOrder.id, organizationUnitUuid);
        await upsertWorkerOperationalRecord({
          client,
          organizationUnitUuid,
          record: workerLaunchWorkOrderRecordWrite({
            occurredAt: nowIso,
            workOrder
          }),
          tenantUuid
        });
      }

      for (const notification of notifications) {
        await upsertWorkerOperationalRecord({
          client,
          record: workerAdminNotificationRecordWrite({
            notification,
            occurredAt: nowIso
          }),
          tenantUuid
        });
      }

      if (createdWorkOrders.length) {
        await appendWorkerAuditLogEntry({
          action: "policy.violation.work_orders.created",
          authority,
          client,
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          entityType: "enterprise",
          metadata: policyViolationWorkOrdersCreatedAuditMetadata({
            skippedViolationIds,
            violationsToCreate,
            workOrders: createdWorkOrders
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        for (const workOrder of createdWorkOrders) {
          await appendWorkerAuditLogEntry({
            action: "launch.work_order.created",
            authority,
            client,
            createdAt: input.now,
            entityId: workOrder.id,
            entityType: "launch_work_order",
            metadata: policyViolationWorkOrderCreatedAuditMetadata(workOrder),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }
      }

      const activePolicyWorkOrders = selectActiveWorkerPolicyWorkOrders([
        ...createdWorkOrders,
        ...existingWorkOrders
      ]);
      const completedWorkOrderIds: string[] = [];

      for (const workOrder of activePolicyWorkOrders) {
        const requestBody: WorkerLaunchWorkOrderUpdateInput = {
          note,
          status: "completed"
        };
        const organizationUnitUuid =
          createdWorkOrderOrganizationUnitUuids.get(workOrder.id) ??
          await resolveLaunchWorkOrderOrganizationUnitUuid({
            client,
            existingOrganizationUnitUuid: workOrderRowsById.get(workOrder.id)?.organization_unit_uuid,
            organizationUnitId: workOrder.organizationUnitId,
            tenantUuid
          });
        const linkedViolationId = workOrder.sourcePolicyViolationId;
        const linkedViolation = linkedViolationId
          ? policyViolationsById.get(linkedViolationId)
          : undefined;
        let resolvedPolicyViolation: WorkerPolicyViolation | undefined;

        if (linkedViolationId && !linkedViolation) {
          throw createAuthorizationError(409, "launch_work_order_policy_violation_not_found");
        }

        if (linkedViolation && linkedViolation.status !== "resolved") {
          resolvedPolicyViolation = {
            ...linkedViolation,
            resolutionNote: `${note} Remediated through work order ${workOrder.id}.`,
            resolvedAt: nowIso,
            resolvedBy: authority.userName,
            status: "resolved"
          };
          policyViolationsById.set(resolvedPolicyViolation.id, resolvedPolicyViolation);
        }

        const updatedWorkOrder = applyWorkerLaunchWorkOrderUpdate({
          authority,
          now: nowIso,
          requestBody,
          workOrder
        });

        await upsertWorkerOperationalRecord({
          client,
          organizationUnitUuid,
          record: workerLaunchWorkOrderRecordWrite({
            occurredAt: nowIso,
            workOrder: updatedWorkOrder
          }),
          tenantUuid
        });

        if (resolvedPolicyViolation) {
          await upsertWorkerOperationalRecord({
            client,
            record: workerPolicyViolationRecordWrite({
              occurredAt: nowIso,
              violation: resolvedPolicyViolation
            }),
            tenantUuid
          });
        }

        await appendWorkerAuditLogEntry({
          action: "launch.work_order.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedWorkOrder.id,
          entityType: "launch_work_order",
          metadata: launchWorkOrderUpdatedAuditMetadata({
            requestBody,
            workOrder
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        if (resolvedPolicyViolation) {
          await appendWorkerAuditLogEntry({
            action: "policy.violation.resolved",
            authority,
            client,
            createdAt: input.now,
            entityId: resolvedPolicyViolation.id,
            entityType: "policy_violation",
            metadata: {
              resolutionNote: note,
              sourceWorkOrderId: workOrder.id,
              status: "resolved"
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        completedWorkOrderIds.push(workOrder.id);
      }

      const directlyResolvedViolationIds: string[] = [];

      for (const violation of selectUnresolvedWorkerPolicyViolations(policyViolationsById.values())) {
        const requestBody: WorkerPolicyViolationStatusInput = {
          resolutionNote: note,
          status: "resolved"
        };
        const resolvedViolation = applyWorkerPolicyViolationStatusUpdate({
          actorName: authority.userName,
          now: nowIso,
          request: requestBody,
          violation
        });

        policyViolationsById.set(resolvedViolation.id, resolvedViolation);
        await upsertWorkerOperationalRecord({
          client,
          record: workerPolicyViolationRecordWrite({
            occurredAt: nowIso,
            violation: resolvedViolation
          }),
          tenantUuid
        });
        await appendWorkerAuditLogEntry({
          action: policyViolationStatusAuditAction(requestBody),
          authority,
          client,
          createdAt: input.now,
          entityId: resolvedViolation.id,
          entityType: "policy_violation",
          metadata: policyViolationStatusAuditMetadata({
            request: requestBody,
            violation
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        directlyResolvedViolationIds.push(resolvedViolation.id);
      }

      const evidencePackets = await readPolicyReadinessEvidencePacketsInTransaction({
        authority,
        client,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      return {
        completedWorkOrderIds,
        createdWorkOrderIds: createdWorkOrders.map((workOrder) => workOrder.id),
        openPolicyViolations: selectUnresolvedWorkerPolicyViolations(
          policyViolationsById.values()
        ).length,
        resolvedViolationIds: resolvedWorkerPolicyReadinessViolationIds({
          directlyResolvedViolationIds,
          policyViolations: policyViolationsById,
          workOrders: activePolicyWorkOrders
        }),
        ...evidencePackets
      };
      }
    });
  }

  async function createLaunchApprovalWorkOrdersInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchApprovalWorkOrdersInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    packet: WorkerLaunchEvidencePacket;
    queue: LaunchWorkOrderQueueSummary;
    skippedRequirementIds: string[];
    workOrders: LaunchWorkOrder[];
  }> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName,
      clientEndError: "launch_approval_work_order_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_approval_work_order_write_model_rollback_failed",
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
        throw createAuthorizationError(403, "launch_approval_work_order_scope_denied");
      }

      const tenantProfileResult = await client.query(launchEvidenceTenantProfileSql, [tenantUuid]);
      const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
      const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
      const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
        tenantUuid,
        [...launchEvidenceOperationalRecordTypes]
      ]);
      const workOrderResult = await client.query(launchWorkOrderSlaReviewForUpdateSql, [
        tenantUuid
      ]);
      const organizationUnitResult = await client.query(launchWorkOrderOrganizationUnitsSql, [
        tenantUuid
      ]);
      const auditResult = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
      const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
      const nowIso = input.now.toISOString();
      const nowMs = timestampMs(nowIso) ?? input.now.getTime();
      const tenantProfile = launchEvidenceTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      );
      const readiness = await implementationReadinessFromRow(
        readinessResult.rows[0]
          ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
          : undefined
      );
      const operationalRows = await riskRegisterVerifiedOperationalRows(
        operationalResult.rows,
        input.tenantExternalKey
      );
      const existingWorkOrders = workOrderResult.rows.map((row) =>
        launchWorkOrderFromRow(launchWorkOrderRowFromQueryRow(row), input.tenantExternalKey)
      );
      const organizationUnits = organizationUnitResult.rows.map(workerOrganizationUnitFromRow);
      const auditIntegrity = await buildAuditIntegrityReportFromRows(
        auditResult.rows,
        input.tenantExternalKey
      );
      const auditLog = auditLogEntriesFromRows(auditResult.rows, input.tenantExternalKey);
      const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      );
      const launchPolicy = launchOperationsPolicyFromRow(launchPolicyResult.rows[0]);
      const riskRegister = await buildWorkerRiskRegister({
        aiSafetyEvaluations,
        generatedAt: nowIso,
        operationalRows,
        policy: launchPolicy,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });
      const packet = await buildWorkerLaunchEvidencePacket({
        aiSafetyEvaluations,
        auditIntegrity,
        auditLog,
        generatedAt: nowIso,
        launchWorkOrders: existingWorkOrders,
        operationalRows,
        readiness,
        riskRegister,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });
      const { requirementsToCreate, skippedRequirementIds } =
        selectWorkerLaunchApprovalRequirementsForWorkOrders({
          existingWorkOrders,
          requirements: packet.approvalGate.requirements ?? []
        });

      if (!requirementsToCreate.length) {
        const queue = buildLaunchWorkOrderQueueSummary({
          authority,
          organizationUnits,
          policy: launchPolicy,
          tenantExternalKey: input.tenantExternalKey,
          workOrders: existingWorkOrders
        });

        return {
          packet,
          queue,
          skippedRequirementIds,
          workOrders: []
        };
      }

      const workOrders = requirementsToCreate.map((requirement) =>
        buildWorkerLaunchApprovalRequirementWorkOrder({
          authority,
          note: input.requestBody.note,
          now: nowIso,
          nowMs,
          organizationUnits,
          requirement,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      const notifications = workOrders.map((workOrder) =>
        workerLaunchApprovalWorkOrderNotification({
          now: nowIso,
          tenantExternalKey: input.tenantExternalKey,
          workOrder
        })
      );

      for (const workOrder of workOrders) {
        const organizationUnitUuid = await resolveLaunchWorkOrderOrganizationUnitUuid({
          client,
          organizationUnitId: workOrder.organizationUnitId,
          tenantUuid
        });

        await upsertWorkerOperationalRecord({
          client,
          organizationUnitUuid,
          record: workerLaunchWorkOrderRecordWrite({
            occurredAt: nowIso,
            workOrder
          }),
          tenantUuid
        });
      }

      for (const notification of notifications) {
        await upsertWorkerOperationalRecord({
          client,
          record: workerAdminNotificationRecordWrite({
            notification,
            occurredAt: nowIso
          }),
          tenantUuid
        });
      }

      await appendWorkerAuditLogEntry({
        action: "launch.approval_work_orders.created",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: launchApprovalWorkOrdersCreatedAuditMetadata({
          approvalGateStatus: packet.approvalGate.status,
          requirementsToCreate,
          skippedRequirementIds,
          workOrders
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      for (const workOrder of workOrders) {
        await appendWorkerAuditLogEntry({
          action: "launch.work_order.created",
          authority,
          client,
          createdAt: input.now,
          entityId: workOrder.id,
          entityType: "launch_work_order",
          metadata: launchApprovalWorkOrderCreatedAuditMetadata(workOrder),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      const allLaunchWorkOrders = [...workOrders, ...existingWorkOrders];
      const responsePacket = await buildWorkerLaunchEvidencePacket({
        aiSafetyEvaluations,
        auditIntegrity,
        auditLog,
        generatedAt: nowIso,
        launchWorkOrders: allLaunchWorkOrders,
        operationalRows,
        readiness,
        riskRegister,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });
      const queue = buildLaunchWorkOrderQueueSummary({
        authority,
        organizationUnits,
        policy: launchPolicy,
        tenantExternalKey: input.tenantExternalKey,
        workOrders: allLaunchWorkOrders
      });

      return {
        packet: responsePacket,
        queue,
        skippedRequirementIds,
        workOrders
      };
      }
    });
  }

  async function activateTenantLaunchInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantLaunchActivationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<void> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName,
      clientEndError: "tenant_launch_activation_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_launch_activation_write_model_rollback_failed",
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

      const tenantProfileResult = await client.query(
        tenantLaunchActivationTenantProfileForUpdateSql,
        [tenantUuid, input.tenantExternalKey]
      );
      const tenantProfile = launchEvidenceTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      );

      if (tenantProfile.status === "active") {
        return;
      }

      if (tenantProfile.status !== "implementation") {
        throw createAuthorizationError(409, "tenant_launch_activation_status_blocked");
      }

      const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
      const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
      const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
        tenantUuid,
        [...launchEvidenceOperationalRecordTypes]
      ]);
      const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [
        tenantUuid
      ]);
      const auditResult = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
      const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
      const nowIso = input.now.toISOString();
      const readiness = await implementationReadinessFromRow(
        readinessResult.rows[0]
          ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
          : undefined
      );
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
      const auditLog = auditLogEntriesFromRows(auditResult.rows, input.tenantExternalKey);
      const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      );
      const riskRegister = await buildWorkerRiskRegister({
        aiSafetyEvaluations,
        generatedAt: nowIso,
        operationalRows,
        policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });
      const packet = await buildWorkerLaunchEvidencePacket({
        aiSafetyEvaluations,
        auditIntegrity,
        auditLog,
        generatedAt: nowIso,
        launchWorkOrders,
        operationalRows,
        readiness,
        riskRegister,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });

      if (!readiness.ready) {
        const blockedChecks = workerLaunchReadinessBlockedCheckTitles(readiness);

        await commitTenantLaunchGateAuditAndReject({
          action: "tenant.launch.blocked",
          authority,
          client,
          code: "tenant_launch_readiness_blocked",
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          metadata: tenantLaunchBlockedAuditMetadata({
            blockedChecks,
            readiness
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      const warningChecks = workerLaunchReadinessWarningCheckTitles(readiness);

      if (readiness.warnings > 0 && !input.requestBody.acknowledgeWarnings) {
        await commitTenantLaunchGateAuditAndReject({
          action: "tenant.launch.warning_acknowledgement_required",
          authority,
          client,
          code: "tenant_launch_warning_acknowledgement_required",
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          metadata: tenantLaunchWarningAcknowledgementAuditMetadata({
            readiness,
            warningChecks
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      if (packet.approvalGate.criticalRisks > 0 && packet.approvalGate.remediationActions <= 0) {
        await commitTenantLaunchGateAuditAndReject({
          action: "tenant.launch.blocked",
          authority,
          client,
          code: "tenant_launch_critical_risk_remediation_required",
          createdAt: input.now,
          entityId: input.tenantExternalKey,
          metadata: tenantLaunchCriticalRiskBlockedAuditMetadata({
            criticalRisks: packet.approvalGate.criticalRisks,
            readiness,
            remediationActions: packet.approvalGate.remediationActions
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }

      const updateResult = await client.query(tenantLaunchActivationUpdateSql, [
        tenantUuid,
        nowIso,
        input.tenantExternalKey
      ]);
      const activatedProfile = launchEvidenceTenantProfileFromRow(
        updateResult.rows[0],
        input.tenantExternalKey
      );

      if (activatedProfile.status !== "active") {
        throw new Error("tenant_launch_activation_not_persisted");
      }

      await appendWorkerAuditLogEntry({
        action: "tenant.launch.activated",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: tenantLaunchActivatedAuditMetadata({
          acknowledgeWarnings: input.requestBody.acknowledgeWarnings,
          criticalRisks: packet.approvalGate.criticalRisks,
          readiness,
          remediationActions: packet.approvalGate.remediationActions,
          warningChecks
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      }
    });
  }

  async function signOffTenantLaunchInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantLaunchSignOffInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<void> {
    const sessionProof = requiredSessionProof(input.request);
    const tenantUuid = await tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName,
      clientEndError: "tenant_launch_sign_off_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_launch_sign_off_write_model_rollback_failed",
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

      const tenantProfileResult = await client.query(
        tenantLaunchActivationTenantProfileForUpdateSql,
        [tenantUuid, input.tenantExternalKey]
      );
      const tenantProfile = launchEvidenceTenantProfileFromRow(
        tenantProfileResult.rows[0],
        input.tenantExternalKey
      );
      const launchPolicyResult = await client.query(launchOperationsPolicyReadModelSql, [tenantUuid]);
      const readinessResult = await client.query(implementationReadinessReadModelSql, [tenantUuid]);
      const operationalResult = await client.query(riskRegisterOperationalReadModelSql, [
        tenantUuid,
        [...launchEvidenceOperationalRecordTypes]
      ]);
      const launchWorkOrderResult = await client.query(launchWorkOrderQueueReadModelSql, [
        tenantUuid
      ]);
      const auditResult = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
      const aiSafetyResult = await client.query(aiSafetyEvaluationsReadModelSql, [tenantUuid]);
      const nowIso = input.now.toISOString();
      const readiness = await implementationReadinessFromRow(
        readinessResult.rows[0]
          ? implementationReadinessRowFromQueryRow(readinessResult.rows[0])
          : undefined
      );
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
      const auditLog = auditLogEntriesFromRows(auditResult.rows, input.tenantExternalKey);
      const aiSafetyEvaluations = aiSafetyResult.rows.map((row) =>
        aiSafetyEvaluationFromRow(aiSafetyEvaluationRowFromQueryRow(row), input.tenantExternalKey)
      );
      const riskRegister = await buildWorkerRiskRegister({
        aiSafetyEvaluations,
        generatedAt: nowIso,
        operationalRows,
        policy: launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });
      const packet = await buildWorkerLaunchEvidencePacket({
        aiSafetyEvaluations,
        auditIntegrity,
        auditLog,
        generatedAt: nowIso,
        launchWorkOrders,
        operationalRows,
        readiness,
        riskRegister,
        tenantExternalKey: input.tenantExternalKey,
        tenantProfile
      });

      if (packet.ownerSignOff.status === "signed_off") {
        return;
      }

      if (packet.approvalGate.status === "blocked") {
        throw createAuthorizationError(409, "tenant_launch_sign_off_gate_blocked");
      }

      if (packet.approvalGate.warnings > 0 && !input.requestBody.acknowledgeWarnings) {
        throw createAuthorizationError(
          409,
          "tenant_launch_sign_off_warning_acknowledgement_required"
        );
      }

      if (
        packet.approvalGate.criticalRisks > 0 &&
        !input.requestBody.acknowledgeCriticalRisks
      ) {
        throw createAuthorizationError(
          409,
          "tenant_launch_sign_off_critical_risk_acknowledgement_required"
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
      await appendWorkerAuditLogEntry({
        action: "tenant.launch.signed_off",
        authority,
        client,
        createdAt: input.now,
        entityId: input.tenantExternalKey,
        entityType: "enterprise",
        metadata: tenantLaunchSignOffAuditMetadata({
          packet,
          requestBody: input.requestBody
        }),
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
      }
    });
  }

  return {
    activateTenantLaunchInPostgres,
    createLaunchApprovalWorkOrdersInPostgres,
    hardenAdoptionReadinessInPostgres,
    hardenAdoptionReadinessInTransaction,
    hardenLaunchApprovalInPostgres,
    hardenLaunchReadinessInPostgres,
    hardenPolicyReadinessInPostgres,
    hardenRenewalReadinessInPostgres,
    signOffTenantLaunchInPostgres
  };
}
