import type { QueryResultRow } from "pg";
import {
  isDataSubjectRequestType,
  type DataSubjectRequestType
} from "./dataSubjectRequestCreatePrimitives";
import type {
  AccessReview,
  AccessReviewFinding,
  AccessReviewFindingSeverity,
  AccessReviewStatus,
  AdminNotification,
  AdminNotificationCategory,
  AdminNotificationSeverity,
  AdminNotificationStatus,
  AiSafetyEvaluation,
  ApprovalRequest,
  ApprovalRequestType,
  ApprovalStatus,
  Assignment,
  AssignmentDeliveryReadiness,
  AssignmentDeliveryStatus,
  AssignmentStatus,
  BillingStatus,
  ClassroomGroup,
  CompliancePolicyRule,
  CompliancePolicyRuleVersion,
  CurriculumStandard,
  DataExportFormat,
  DataExportRequest,
  DataExportScope,
  DataExportStatus,
  DataRetentionRun,
  DataRetentionStatus,
  DataRetentionSummary,
  DataSubjectRequest,
  DataSubjectRequestStatus,
  DistrictLaunchUnitAction,
  CustomerSuccessLifecycleStage,
  CustomerSuccessMilestone,
  CustomerSuccessMilestoneStatus,
  CustomerSuccessPlan,
  EnterpriseAccessibilityArtifact,
  EnterpriseAccessibilityArtifactCategory,
  EnterpriseAccessibilityArtifactStatus,
  EnterpriseBackupRunStatus,
  EnterpriseBackupScope,
  EnterpriseContinuityBackupRun,
  EnterpriseIncident,
  EnterpriseIncidentCategory,
  EnterpriseIncidentRunbookStep,
  EnterpriseIncidentRunbookStepStatus,
  EnterpriseIncidentSeverity,
  EnterpriseIncidentSlaStatus,
  EnterpriseIncidentStatus,
  EnterpriseIncidentTimelineEvent,
  EnterpriseInvitation,
  EnterpriseLegalDocument,
  EnterpriseLegalDocumentCategory,
  EnterpriseLegalDocumentStatus,
  EnterprisePermission,
  EnterpriseInvitationStatus,
  EnterpriseReportExport,
  EnterpriseReportFormat,
  EnterpriseReportType,
  EnterpriseRestoreDrill,
  EnterpriseRestoreDrillStatus,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseServiceHealthCategory,
  EnterpriseServiceHealthCheck,
  EnterpriseServiceHealthStatus,
  EnterpriseSnapshot,
  EnterpriseSupportCase,
  EnterpriseSupportCaseCategory,
  EnterpriseSupportCasePriority,
  EnterpriseSupportCaseStatus,
  EnterpriseSupportChannel,
  EnterpriseSupportSlaStatus,
  EnterpriseUser,
  IdentityProviderDirectoryAdapter,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectoryEventStatus,
  IdentityProviderDirectorySyncIssue,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun,
  IdentityProviderDirectorySyncTrigger,
  IdpDirectoryUserRow,
  IdpDirectoryUserStatus,
  IntegrationStatus,
  ImplementationChecklistItem,
  ImplementationChecklistSummary,
  ImplementationStepCategory,
  ImplementationStepStatus,
  LaunchReadinessCheck,
  LaunchReadinessCheckStatus,
  LaunchReadinessReport,
  LaunchSlaMonitorDigest,
  LaunchSlaMonitorStatus,
  LaunchSlaMonitorTrigger,
  LaunchWorkOrder,
  LaunchWorkOrderAssignmentEvent,
  LaunchWorkOrderCategory,
  LaunchWorkOrderEscalationEvent,
  LaunchWorkOrderPriority,
  LaunchWorkOrderSlaEvent,
  LaunchWorkOrderSlaEventType,
  LaunchWorkOrderSlaStatus,
  LaunchWorkOrderStatus,
  LmsIntegration,
  LmsSyncRun,
  LmsSyncRunStatus,
  LaunchOperationsPolicy,
  OrganizationPlanUsage,
  OrganizationUnit,
  OrganizationUnitStatus,
  OrganizationUnitType,
  PlanLimitEvent,
  PlanLimitEventStatus,
  PlanLimitMetric,
  PlanUsageSnapshot,
  PolicyDecision,
  PolicyViolation,
  RolePermissionMatrixItem,
  RosterImportClassroomRow,
  RosterImportIssue,
  RosterImportIssueQueueItem,
  RosterImportIssueLevel,
  RosterImportIssueStatus,
  RosterImportMode,
  RosterImportRowType,
  RosterImportRun,
  RosterImportSource,
  RosterImportStudentRow,
  RosterImportSummary,
  RosterImportTeacherRow,
  RosterSyncFrequency,
  RosterSyncJob,
  RosterSyncJobStatus,
  RosterSyncRun,
  RosterSyncRunStatus,
  RunRosterImportInput,
  SchoolBranding,
  SeatStatus,
  ReviewTask,
  ReviewTaskPriority,
  ReviewTaskStatus,
  ReviewTaskType,
  MasteryBand,
  SessionPolicyExceptionApproval,
  SessionPolicyExceptionApprovalStatus,
  SsoClaimValue,
  SsoClaimMapping,
  SsoClaimMappingStatus,
  SsoClaimMatchType,
  SsoConfiguration,
  StudentAccount,
  StudentAccountStatus,
  StudentSubmission,
  StudentSubmissionStatus,
  TenantExportPolicy,
  TenantSecurityPolicy,
  TenantAccount,
  TenantPlan,
  TenantStatus,
  TeacherSeat,
  TemplateGovernanceStatus,
  TemplateLibraryItem,
  TemplateLifecycleStatus,
  TemplateVisibility,
  TenantHealthScore,
  TenantHealthSignal,
  TenantHealthSignalStatus,
  TenantHealthStatus,
  RetentionRunMode,
  UsageAnalytics,
  UserSessionStatus,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import type {
  ColorMode,
  DetailLevel,
  Difficulty,
  GeneratedResource,
  ResourceInput,
  ResourceType,
  Subject,
  VisualStyle
} from "../../src/features/resource-generation/types";

export type SnapshotPostgresQueryResult = {
  rows: QueryResultRow[];
};

export type SnapshotPostgresClientLike = {
  connect(): Promise<unknown>;
  end(): Promise<void>;
  query(text: string, values?: readonly unknown[]): Promise<SnapshotPostgresQueryResult>;
};

export type SnapshotReadModelSessionAuthority = {
  roles: string[];
  userExternalKey: string;
};

export type SnapshotReadModelLogEntry = {
  error: string;
  errorType: string;
  service: string;
};

export type SnapshotReadModelAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 503;

export type SnapshotReadModelDependencies<
  TSessionPayload,
  TSessionAuthority extends SnapshotReadModelSessionAuthority
> = {
  assertPermission(input: {
    client: SnapshotPostgresClientLike;
    permission: string;
    roles: string[];
    tenantUuid: string;
  }): Promise<void>;
  assertTokenMatchesSessionAuthority(input: {
    audience: string;
    authority: TSessionAuthority;
    payload: TSessionPayload | undefined;
    tenantExternalKey: string;
  }): void;
  afterSessionAuthorized?(input: {
    authority: TSessionAuthority;
    client: SnapshotPostgresClientLike;
    payload: TSessionPayload | undefined;
    request: Request;
    sessionProof: string;
    sessionTokenHash: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<void>;
  createAuthorizationError(status: SnapshotReadModelAuthorizationStatus, code: string): Error;
  createPostgresClient(connectionString: string): SnapshotPostgresClientLike;
  errorType(error: unknown): string;
  logError(entry: SnapshotReadModelLogEntry): void;
  readSessionAuthority(input: {
    client: SnapshotPostgresClientLike;
    sessionTokenHash: string;
    tenantUuid: string;
  }): Promise<TSessionAuthority>;
  requestSessionProof(request: Request): string | undefined;
  serviceName: string;
  sessionTokenHash(token: string): Promise<string>;
  sessionTokenPayload(token: string): TSessionPayload | undefined;
  tenantExternalKeyToUuid(scope: string, legacyId: string | undefined): Promise<string>;
};

export type WorkerSnapshotCoreTenantRow = QueryResultRow & {
  billing_status: string | null;
  created_at: Date | string;
  external_key: string | null;
  id: string;
  name: string | null;
  plan: string | null;
  region: string | null;
  settings: unknown;
  status: string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotCoreOrganizationUnitRow = QueryResultRow & {
  created_at: Date | string;
  domain: string | null;
  external_key: string | null;
  grade_bands: unknown;
  id: string;
  name: string | null;
  parent_external_key: string | null;
  settings: unknown;
  status: string | null;
  type: string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotUserRow = QueryResultRow & {
  created_at: Date | string;
  deprovisioned_at: Date | string | null;
  email: string | null;
  external_key: string | null;
  id: string;
  metadata: unknown;
  name: string | null;
  organization_unit_external_key: string | null;
  roles: string[] | null;
  status: string | null;
  updated_at: Date | string;
  user_type: "staff" | "student" | "service" | string;
};

export type WorkerSnapshotSessionRow = QueryResultRow & {
  created_at: Date | string;
  device_name: string | null;
  expires_at: Date | string;
  external_key: string | null;
  id: string;
  ip_address: string | null;
  last_seen_at: Date | string;
  metadata: unknown;
  revoked_at: Date | string | null;
  roles: string[] | null;
  status: string | null;
  token_hash: string | null;
  user_email: string | null;
  user_external_key: string | null;
  user_id: string | null;
  user_name: string | null;
};

export type WorkerSnapshotClassroomRow = QueryResultRow & {
  external_key: string | null;
  grade_level: string | null;
  id: string;
  name: string | null;
  organization_unit_external_key: string | null;
  student_count: number | null;
  subject_focus: unknown;
  teacher_external_key: string | null;
  teacher_user_id: string | null;
};

export type WorkerSnapshotInvitationRow = QueryResultRow & {
  accepted_at: Date | string | null;
  accepted_by_external_key: string | null;
  created_at: Date | string;
  email: string | null;
  expires_at: Date | string;
  external_key: string | null;
  id: string;
  invited_by_external_key: string | null;
  invited_by_name: string | null;
  invited_by_user_id: string | null;
  metadata: unknown;
  name: string | null;
  organization_unit_external_key: string | null;
  revoked_at: Date | string | null;
  roles: unknown;
  status: string | null;
  token_preview: string | null;
};

export type WorkerSnapshotAccessReviewRow = QueryResultRow & {
  active_sessions: number | null;
  completed_at: Date | string | null;
  completion_note: string | null;
  created_at: Date | string;
  deprovisioned_accounts: number | null;
  external_key: string | null;
  findings: unknown;
  id: string;
  period_end: Date | string;
  period_start: Date | string;
  privileged_accounts: number | null;
  resolved_finding_count: number | null;
  reviewer_external_key: string | null;
  reviewer_name: string | null;
  reviewer_roles: unknown;
  reviewer_user_id: string | null;
  status: string | null;
  total_staff_accounts: number | null;
  total_student_accounts: number | null;
};

export type WorkerSnapshotResourceRow = QueryResultRow & {
  content: unknown;
  created_at: Date | string;
  external_key: string | null;
  governance: unknown;
  grade_level: string | null;
  id: string;
  input: unknown;
  resource_type: string | null;
  subject: string | null;
  title: string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotTemplateRow = QueryResultRow & {
  created_at: Date | string;
  current_version: number | null;
  external_key: string | null;
  governance: unknown;
  id: string;
  lifecycle_status: string | null;
  name: string | null;
  owner_external_key: string | null;
  owner_name: string | null;
  template: unknown;
  updated_at: Date | string;
  visibility: string | null;
};

export type WorkerSnapshotAssignmentRow = QueryResultRow & {
  created_at: Date | string;
  created_by_external_key: string | null;
  created_by_name: string | null;
  delivery_status: string | null;
  due_at: Date | string | null;
  external_key: string | null;
  has_created_by_reference: boolean | null;
  has_organization_unit_reference: boolean | null;
  id: string;
  organization_unit_external_key: string | null;
  resource_external_key: string | null;
  resource_id: string;
  settings: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotStudentSubmissionRow = QueryResultRow & {
  assignment_external_key: string | null;
  assignment_settings: unknown;
  created_at: Date | string;
  external_key: string | null;
  feedback: unknown;
  has_reviewer_reference: boolean | null;
  id: string;
  response: unknown;
  reviewed_at: Date | string | null;
  reviewed_by_external_key: string | null;
  reviewed_by_name: string | null;
  status: string | null;
  student_external_key: string | null;
  student_name: string | null;
  submitted_at: Date | string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotOperationalRecordRow = QueryResultRow & {
  external_key: string | null;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type WorkerSnapshotIntegrationRow = QueryResultRow & {
  config: unknown;
  created_at: Date | string;
  external_key: string | null;
  id: string;
  provider_key: string | null;
  status: string | null;
  updated_at: Date | string;
};

export type WorkerSnapshotAiSafetyEvaluationRow = QueryResultRow & {
  completed_at: Date | string | null;
  created_at: Date | string;
  external_key: string | null;
  id: string | null;
  input: unknown;
  output: unknown;
  prompt_hash: string | null;
  provider_key: string | null;
  requested_by_external_key: string | null;
  requested_by_name: string | null;
  requested_by_user_id: string | null;
};

export type WorkerSnapshotPolicyDecisionRow = QueryResultRow & {
  action: string | null;
  actor_external_key: string | null;
  actor_name: string | null;
  actor_user_id: string | null;
  context: unknown;
  created_at: Date | string;
  effect: string | null;
  external_key: string | null;
  id: string | null;
  reasons: unknown;
};

export type WorkerSnapshotCoreAuthority<
  TSessionAuthority extends SnapshotReadModelSessionAuthority
> = {
  accessReviews: AccessReview[];
  accessibilityArtifacts: EnterpriseAccessibilityArtifact[];
  actor: TSessionAuthority;
  adminNotifications: AdminNotification[];
  aiSafetyEvaluations: AiSafetyEvaluation[];
  analytics: UsageAnalytics;
  approvals: ApprovalRequest[];
  assignments: Assignment[];
  branding: SchoolBranding;
  classrooms: ClassroomGroup[];
  curriculumStandards: CurriculumStandard[];
  dataExports: DataExportRequest[];
  dataSubjectRequests: DataSubjectRequest[];
  enterpriseIncidents: EnterpriseIncident[];
  exportPolicy: TenantExportPolicy;
  idpDirectoryEventQueue: IdentityProviderDirectoryEventQueueItem[];
  idpDirectorySyncJobs: IdentityProviderDirectorySyncJob[];
  idpDirectorySyncRuns: IdentityProviderDirectorySyncRun[];
  implementationChecklist: ImplementationChecklistItem[];
  implementationSummary: ImplementationChecklistSummary;
  integrations: LmsIntegration[];
  invitations: EnterpriseInvitation[];
  launchOperationsPolicy: LaunchOperationsPolicy;
  launchReadiness: LaunchReadinessReport;
  launchSlaDigests: LaunchSlaMonitorDigest[];
  launchWorkOrders: LaunchWorkOrder[];
  legalDocuments: EnterpriseLegalDocument[];
  lmsSyncRuns: LmsSyncRun[];
  organizationUnits: OrganizationUnit[];
  planLimitEvents: PlanLimitEvent[];
  planUsage: PlanUsageSnapshot;
  policyDecisions: PolicyDecision[];
  policyViolations: PolicyViolation[];
  compliancePolicies: CompliancePolicyRule[];
  continuityBackups: EnterpriseContinuityBackupRun[];
  reportExports: EnterpriseReportExport[];
  retentionRuns: DataRetentionRun[];
  restoreDrills: EnterpriseRestoreDrill[];
  resources: GeneratedResource[];
  reviewTasks: ReviewTask[];
  rolePermissions: RolePermissionMatrixItem[];
  rosterImportIssueQueue: RosterImportIssueQueueItem[];
  rosterImportRuns: RosterImportRun[];
  rosterSyncJobs: RosterSyncJob[];
  rosterSyncRuns: RosterSyncRun[];
  rootUser: EnterpriseUser;
  securityPolicy: TenantSecurityPolicy;
  serviceHealthChecks: EnterpriseServiceHealthCheck[];
  sessionPolicyExceptionApprovals: SessionPolicyExceptionApproval[];
  sessions: EnterpriseSession[];
  sso: SsoConfiguration;
  ssoClaimMappings: SsoClaimMapping[];
  students: StudentAccount[];
  studentSubmissions: StudentSubmission[];
  supportCases: EnterpriseSupportCase[];
  templates: TemplateLibraryItem[];
  teachers: TeacherSeat[];
  tenant: TenantAccount;
  tenantHealth: TenantHealthScore;
  customerSuccessPlan: CustomerSuccessPlan;
  user: EnterpriseUser;
};

export function enterpriseSnapshotFromCoreAuthority<
  TSessionAuthority extends SnapshotReadModelSessionAuthority
>(authority: WorkerSnapshotCoreAuthority<TSessionAuthority>): EnterpriseSnapshot {
  return {
    user: authority.user,
    branding: authority.branding,
    exportPolicy: authority.exportPolicy,
    launchOperationsPolicy: authority.launchOperationsPolicy,
    tenant: authority.tenant,
    organizationUnits: authority.organizationUnits,
    teachers: authority.teachers,
    students: authority.students,
    classrooms: authority.classrooms,
    curriculumStandards: authority.curriculumStandards,
    assignments: authority.assignments,
    studentSubmissions: authority.studentSubmissions,
    approvals: authority.approvals,
    analytics: authority.analytics,
    integrations: authority.integrations,
    lmsSyncRuns: authority.lmsSyncRuns,
    aiSafetyEvaluations: authority.aiSafetyEvaluations,
    sso: authority.sso,
    ssoClaimMappings: authority.ssoClaimMappings,
    idpDirectorySyncJobs: authority.idpDirectorySyncJobs,
    idpDirectoryEventQueue: authority.idpDirectoryEventQueue,
    idpDirectorySyncRuns: authority.idpDirectorySyncRuns,
    securityPolicy: authority.securityPolicy,
    implementationChecklist: authority.implementationChecklist,
    implementationSummary: authority.implementationSummary,
    launchReadiness: authority.launchReadiness,
    launchSlaDigests: authority.launchSlaDigests,
    tenantHealth: authority.tenantHealth,
    serviceHealthChecks: authority.serviceHealthChecks,
    continuityBackups: authority.continuityBackups,
    restoreDrills: authority.restoreDrills,
    legalDocuments: authority.legalDocuments,
    supportCases: authority.supportCases,
    accessibilityArtifacts: authority.accessibilityArtifacts,
    customerSuccessPlan: authority.customerSuccessPlan,
    dataExports: authority.dataExports,
    reportExports: authority.reportExports,
    retentionRuns: authority.retentionRuns,
    dataSubjectRequests: authority.dataSubjectRequests,
    planUsage: authority.planUsage,
    planLimitEvents: authority.planLimitEvents,
    rosterImportRuns: authority.rosterImportRuns,
    rosterSyncJobs: authority.rosterSyncJobs,
    rosterSyncRuns: authority.rosterSyncRuns,
    rosterImportIssueQueue: authority.rosterImportIssueQueue,
    adminNotifications: authority.adminNotifications,
    enterpriseIncidents: authority.enterpriseIncidents,
    launchWorkOrders: authority.launchWorkOrders,
    reviewTasks: authority.reviewTasks,
    sessionPolicyExceptionApprovals: authority.sessionPolicyExceptionApprovals,
    compliancePolicies: authority.compliancePolicies,
    policyDecisions: authority.policyDecisions,
    policyViolations: authority.policyViolations,
    rolePermissions: authority.rolePermissions,
    accessReviews: authority.accessReviews,
    sessions: authority.sessions,
    invitations: authority.invitations,
    templates: authority.templates
  };
}

export const snapshotTenantCoreReadModelSql = `
SELECT id::text AS id, external_key, name, status, plan, billing_status, region,
  settings, created_at, updated_at
FROM enterprise_tenants
WHERE id = $1
  AND deleted_at IS NULL
LIMIT 1
`;

export const snapshotOrganizationUnitsCoreReadModelSql = `
SELECT unit.id::text AS id, unit.external_key, unit.name, unit.type, unit.status,
  unit.domain::text AS domain, unit.grade_bands, unit.settings,
  parent.external_key AS parent_external_key,
  unit.created_at, unit.updated_at
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
WHERE unit.tenant_id = $1
  AND unit.deleted_at IS NULL
ORDER BY unit.type ASC, unit.name ASC, unit.external_key ASC
`;

export const snapshotUsersCoreReadModelSql = `
SELECT users.id::text AS id, users.external_key,
  COALESCE(users.email::text, duplicate_email_owner.email::text) AS email,
  users.name,
  users.user_type, users.status, org.external_key AS organization_unit_external_key,
  users.metadata, users.deprovisioned_at, users.created_at, users.updated_at,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units org
  ON org.id = users.organization_unit_id
  AND org.tenant_id = users.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_users duplicate_email_owner
  ON duplicate_email_owner.tenant_id = users.tenant_id
  AND duplicate_email_owner.external_key = NULLIF(btrim(users.metadata->>'duplicateEmailOwnerId'), '')
  AND duplicate_email_owner.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.deleted_at IS NULL
GROUP BY users.id, org.external_key, duplicate_email_owner.email
ORDER BY users.created_at ASC, users.name ASC
`;

export const snapshotSessionsCoreReadModelSql = `
SELECT sessions.id::text AS id, sessions.external_key, users.id::text AS user_id,
  users.external_key AS user_external_key,
  users.email::text AS user_email, users.name AS user_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles,
  sessions.status, sessions.device_name, sessions.ip_address::text AS ip_address,
  sessions.created_at, sessions.last_seen_at, sessions.expires_at,
  sessions.revoked_at, sessions.token_hash, sessions.metadata
FROM enterprise_sessions sessions
LEFT JOIN enterprise_users users
  ON users.id = sessions.user_id
  AND users.tenant_id = sessions.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = sessions.tenant_id
WHERE sessions.tenant_id = $1
GROUP BY sessions.id, sessions.external_key, users.id, users.external_key, users.email, users.name
ORDER BY sessions.last_seen_at DESC
`;

export const snapshotClassroomsCoreReadModelSql = `
SELECT classrooms.id::text AS id, classrooms.external_key,
  org.external_key AS organization_unit_external_key,
  teachers.id::text AS teacher_user_id,
  teachers.external_key AS teacher_external_key,
  classrooms.name, classrooms.grade_level, classrooms.student_count,
  classrooms.subject_focus
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units org
  ON org.id = classrooms.organization_unit_id
  AND org.tenant_id = classrooms.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
ORDER BY classrooms.name ASC, classrooms.external_key ASC
`;

export const snapshotInvitationsCoreReadModelSql = `
SELECT invitations.id::text AS id, invitations.external_key,
  org.external_key AS organization_unit_external_key,
  invited_by.id::text AS invited_by_user_id,
  invited_by.external_key AS invited_by_external_key,
  invited_by.name AS invited_by_name,
  accepted_by.external_key AS accepted_by_external_key,
  invitations.email::text AS email, invitations.name, invitations.roles,
  invitations.status, invitations.token_preview, invitations.expires_at,
  invitations.accepted_at, invitations.revoked_at, invitations.metadata,
  invitations.created_at
FROM enterprise_invitations invitations
LEFT JOIN enterprise_organization_units org
  ON org.id = invitations.organization_unit_id
  AND org.tenant_id = invitations.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_users invited_by
  ON invited_by.id = invitations.invited_by_user_id
  AND invited_by.tenant_id = invitations.tenant_id
  AND invited_by.deleted_at IS NULL
LEFT JOIN enterprise_users accepted_by
  ON accepted_by.id = invitations.accepted_by_user_id
  AND accepted_by.tenant_id = invitations.tenant_id
  AND accepted_by.deleted_at IS NULL
WHERE invitations.tenant_id = $1
  AND invitations.deleted_at IS NULL
ORDER BY invitations.created_at DESC, invitations.external_key ASC
`;

export const snapshotAccessReviewsCoreReadModelSql = `
SELECT reviews.id::text AS id, reviews.external_key,
  reviewers.id::text AS reviewer_user_id,
  reviewers.external_key AS reviewer_external_key,
  reviews.status, reviews.period_start, reviews.period_end,
  reviews.reviewer_name, reviews.reviewer_roles,
  reviews.total_staff_accounts, reviews.total_student_accounts,
  reviews.active_sessions, reviews.privileged_accounts,
  reviews.deprovisioned_accounts, reviews.findings,
  reviews.resolved_finding_count, reviews.completion_note,
  reviews.completed_at, reviews.created_at
FROM enterprise_access_reviews reviews
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = reviews.reviewer_user_id
  AND reviewers.tenant_id = reviews.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE reviews.tenant_id = $1
  AND reviews.deleted_at IS NULL
ORDER BY reviews.period_end DESC, reviews.created_at DESC
`;

export const snapshotResourcesCoreReadModelSql = `
SELECT resources.id::text AS id, resources.external_key, resources.title,
  resources.resource_type, resources.subject, resources.grade_level,
  resources.input, resources.content, resources.governance,
  resources.created_at, resources.updated_at
FROM enterprise_resources resources
WHERE resources.tenant_id = $1
  AND resources.deleted_at IS NULL
ORDER BY resources.created_at DESC, resources.title ASC
`;

export const snapshotTemplatesCoreReadModelSql = `
SELECT templates.id::text AS id, templates.external_key,
  owners.external_key AS owner_external_key,
  owners.name AS owner_name,
  templates.name, templates.visibility, templates.lifecycle_status,
  templates.current_version, templates.template, templates.governance,
  templates.created_at, templates.updated_at
FROM enterprise_resource_templates templates
LEFT JOIN enterprise_users owners
  ON owners.id = templates.owner_user_id
  AND owners.tenant_id = templates.tenant_id
  AND owners.deleted_at IS NULL
WHERE templates.tenant_id = $1
  AND templates.deleted_at IS NULL
ORDER BY templates.updated_at DESC, templates.name ASC
`;

export const snapshotAssignmentsCoreReadModelSql = `
SELECT assignments.id::text AS id, assignments.external_key, assignments.resource_id::text,
  resources.external_key AS resource_external_key,
  creators.external_key AS created_by_external_key,
  creators.name AS created_by_name,
  (assignments.created_by_user_id IS NOT NULL) AS has_created_by_reference,
  org.external_key AS organization_unit_external_key,
  (assignments.organization_unit_id IS NOT NULL) AS has_organization_unit_reference,
  assignments.title, assignments.status, assignments.delivery_status,
  assignments.due_at, assignments.settings, assignments.created_at, assignments.updated_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
LEFT JOIN enterprise_users creators
  ON creators.id = assignments.created_by_user_id
  AND creators.tenant_id = assignments.tenant_id
  AND creators.deleted_at IS NULL
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
`;

export const snapshotStudentSubmissionsCoreReadModelSql = `
SELECT submissions.id::text AS id, submissions.external_key,
  assignments.external_key AS assignment_external_key,
  assignments.settings AS assignment_settings,
  students.external_key AS student_external_key,
  students.name AS student_name,
  reviewers.external_key AS reviewed_by_external_key,
  reviewers.name AS reviewed_by_name,
  (submissions.reviewed_by_user_id IS NOT NULL) AS has_reviewer_reference,
  submissions.status, submissions.response, submissions.feedback,
  submissions.submitted_at, submissions.reviewed_at,
  submissions.created_at, submissions.updated_at
FROM enterprise_student_submissions submissions
LEFT JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
LEFT JOIN enterprise_users students
  ON students.id = submissions.student_user_id
  AND students.tenant_id = submissions.tenant_id
  AND students.deleted_at IS NULL
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = submissions.reviewed_by_user_id
  AND reviewers.tenant_id = submissions.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.deleted_at IS NULL
ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
`;

export const snapshotApprovalsOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'approval_request'
ORDER BY order_index ASC NULLS LAST, occurred_at DESC NULLS LAST, updated_at DESC
`;

export const snapshotAnalyticsOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'analytics_snapshot'
ORDER BY updated_at DESC, external_key ASC
LIMIT 1
`;

export const snapshotCurriculumStandardsOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'curriculum_standard'
ORDER BY order_index ASC NULLS LAST, external_key ASC
`;

export const snapshotLmsSyncRunsOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'lms_sync_run'
ORDER BY order_index ASC NULLS LAST, updated_at DESC, external_key ASC
`;

export const snapshotSsoClaimMappingsOperationalReadModelSql = `
SELECT external_key, status, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'sso_claim_mapping'
ORDER BY order_index ASC NULLS LAST, updated_at DESC, external_key ASC
`;

export const snapshotIdpDirectoryOperationalRecordTypes = [
  "idp_directory_sync_run",
  "idp_directory_sync_job",
  "idp_directory_event"
] as const;
const snapshotIdpDirectoryOperationalRecordTypeSet = new Set<string>(
  snapshotIdpDirectoryOperationalRecordTypes
);

export const snapshotIdpDirectoryOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'idp_directory_sync_run' THEN 0
    WHEN 'idp_directory_sync_job' THEN 1
    ELSE 2
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotRosterOperationalRecordTypes = [
  "roster_import_run",
  "roster_sync_job",
  "roster_sync_run",
  "roster_import_issue"
] as const;
const snapshotRosterOperationalRecordTypeSet = new Set<string>(
  snapshotRosterOperationalRecordTypes
);

export const snapshotRosterOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'roster_import_run' THEN 0
    WHEN 'roster_sync_job' THEN 1
    WHEN 'roster_sync_run' THEN 2
    ELSE 3
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotOperationsEvidenceOperationalRecordTypes = [
  "service_health_check",
  "continuity_backup",
  "restore_drill"
] as const;
const snapshotOperationsEvidenceOperationalRecordTypeSet = new Set<string>(
  snapshotOperationsEvidenceOperationalRecordTypes
);

export const snapshotOperationsEvidenceOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'service_health_check' THEN 0
    WHEN 'continuity_backup' THEN 1
    ELSE 2
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotComplianceEvidenceOperationalRecordTypes = [
  "legal_document",
  "support_case",
  "accessibility_artifact"
] as const;
const snapshotComplianceEvidenceOperationalRecordTypeSet = new Set<string>(
  snapshotComplianceEvidenceOperationalRecordTypes
);

export const snapshotComplianceEvidenceOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'legal_document' THEN 0
    WHEN 'support_case' THEN 1
    ELSE 2
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotDataGovernanceBillingOperationalRecordTypes = [
  "plan_usage_snapshot",
  "plan_limit_event",
  "data_export",
  "report_export",
  "data_retention_run",
  "data_subject_request"
] as const;
const snapshotDataGovernanceBillingOperationalRecordTypeSet = new Set<string>(
  snapshotDataGovernanceBillingOperationalRecordTypes
);

export const snapshotDataGovernanceBillingOperationalReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'plan_usage_snapshot' THEN 0
    WHEN 'plan_limit_event' THEN 1
    WHEN 'data_export' THEN 2
    WHEN 'report_export' THEN 3
    WHEN 'data_retention_run' THEN 4
    ELSE 5
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotOperationalWorkflowRecordTypes = [
  "admin_notification",
  "enterprise_incident",
  "launch_work_order",
  "review_task",
  "session_policy_exception_approval"
] as const;
const snapshotOperationalWorkflowRecordTypeSet = new Set<string>(
  snapshotOperationalWorkflowRecordTypes
);

export const snapshotOperationalWorkflowReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'admin_notification' THEN 0
    WHEN 'enterprise_incident' THEN 1
    WHEN 'launch_work_order' THEN 2
    WHEN 'review_task' THEN 3
    ELSE 4
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotImplementationLifecycleRecordTypes = [
  "implementation_checklist_item",
  "implementation_summary",
  "launch_readiness",
  "launch_sla_digest",
  "tenant_health",
  "customer_success_plan"
] as const;
const snapshotImplementationLifecycleRecordTypeSet = new Set<string>(
  snapshotImplementationLifecycleRecordTypes
);

export const snapshotImplementationLifecycleReadModelSql = `
SELECT external_key, status, title, record_type, payload, payload_sha256,
  payload_integrity_version, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = ANY($2::text[])
ORDER BY
  CASE record_type
    WHEN 'implementation_checklist_item' THEN 0
    WHEN 'implementation_summary' THEN 1
    WHEN 'launch_readiness' THEN 2
    WHEN 'launch_sla_digest' THEN 3
    WHEN 'tenant_health' THEN 4
    ELSE 5
  END,
  order_index ASC NULLS LAST,
  updated_at DESC,
  external_key ASC
`;

export const snapshotRolePermissionsOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'role_permission'
ORDER BY order_index ASC NULLS LAST, external_key ASC
`;

export const snapshotPolicyViolationsOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'policy_violation'
ORDER BY order_index ASC NULLS LAST, occurred_at DESC NULLS LAST, updated_at DESC
`;

export const snapshotCompliancePoliciesOperationalReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND deleted_at IS NULL
  AND record_type = 'compliance_policy'
ORDER BY order_index ASC NULLS LAST, external_key ASC
`;

export const snapshotIntegrationsCoreReadModelSql = `
SELECT id::text AS id, external_key, provider_key, status, config, created_at, updated_at
FROM enterprise_integrations
WHERE tenant_id = $1
  AND integration_type = 'lms'
  AND deleted_at IS NULL
ORDER BY provider_key ASC
`;

export const snapshotAiSafetyEvaluationsCoreReadModelSql = `
SELECT jobs.id::text AS id, jobs.external_key,
  jobs.requested_by_user_id::text AS requested_by_user_id,
  requesters.external_key AS requested_by_external_key,
  requesters.name AS requested_by_name,
  jobs.provider_key, jobs.prompt_hash, jobs.input, jobs.output,
  jobs.created_at, jobs.completed_at
FROM enterprise_ai_generation_jobs jobs
LEFT JOIN enterprise_users requesters
  ON requesters.id = jobs.requested_by_user_id
  AND requesters.tenant_id = jobs.tenant_id
  AND requesters.deleted_at IS NULL
WHERE jobs.tenant_id = $1
  AND jobs.metadata ? 'aiSafetyEvaluationId'
ORDER BY jobs.completed_at DESC NULLS LAST, jobs.created_at DESC
`;

export const snapshotPolicyDecisionsCoreReadModelSql = `
SELECT decisions.id::text AS id, decisions.external_key,
  decisions.actor_user_id::text AS actor_user_id,
  actors.external_key AS actor_external_key,
  actors.name AS actor_name,
  decisions.action, decisions.effect, decisions.reasons,
  decisions.context, decisions.created_at
FROM enterprise_policy_decisions decisions
LEFT JOIN enterprise_users actors
  ON actors.id = decisions.actor_user_id
  AND actors.tenant_id = decisions.tenant_id
  AND actors.deleted_at IS NULL
WHERE decisions.tenant_id = $1
ORDER BY decisions.created_at DESC
`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isoTimestamp(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function requiredIsoTimestamp(value: unknown, authorityName: string): string {
  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new Error(`${authorityName}_timestamp_invalid`);
  }

  return timestamp;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function requiredString(value: unknown, authorityName: string): string {
  const text = optionalString(value);

  if (!text) {
    throw new Error(`${authorityName}_text_authority_missing`);
  }

  return text;
}

function requiredNonNegativeNumber(value: unknown, authorityName: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return value;
}

function requiredNonNegativeInteger(value: unknown, authorityName: string): number {
  const numeric = requiredNonNegativeNumber(value, authorityName);

  if (Math.trunc(numeric) !== numeric) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return numeric;
}

function stringArrayFrom(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

function canonicalOperationalRecordPayload(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalOperationalRecordPayload).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalOperationalRecordPayload(record[key])}`)
      .join(",")}}`;
  }

  return value === undefined ? "null" : JSON.stringify(value);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function assertSnapshotOperationalRecordPayloadDigest(
  row: WorkerSnapshotOperationalRecordRow,
  expectedRecordType: string
): Promise<void> {
  if (row.record_type !== expectedRecordType) {
    throw new Error("snapshot_operational_record_type_authority_invalid");
  }

  if (row.payload_integrity_version !== "canonical-json-sha256-v1") {
    throw new Error("snapshot_operational_record_integrity_version_authority_invalid");
  }

  if (!row.payload_sha256) {
    throw new Error("snapshot_operational_record_payload_digest_authority_missing");
  }

  const digest = await sha256Hex(canonicalOperationalRecordPayload(row.payload));

  if (row.payload_sha256 !== digest) {
    throw new Error("snapshot_operational_record_payload_digest_authority_invalid");
  }
}

async function assertSnapshotOperationalRecordPayloadDigests(
  rows: QueryResultRow[],
  expectedRecordType: string
): Promise<void> {
  await Promise.all(
    rows.map((row) =>
      assertSnapshotOperationalRecordPayloadDigest(
        row as WorkerSnapshotOperationalRecordRow,
        expectedRecordType
      )
    )
  );
}

async function assertSnapshotOperationalRecordPayloadDigestsByType(
  rows: QueryResultRow[],
  expectedRecordTypes: ReadonlySet<string>
): Promise<void> {
  await Promise.all(
    rows.map((row) => {
      const record = row as WorkerSnapshotOperationalRecordRow;
      const recordType = nonEmptyString(record.record_type);

      if (!recordType || !expectedRecordTypes.has(recordType)) {
        throw new Error("snapshot_operational_record_type_authority_invalid");
      }

      return assertSnapshotOperationalRecordPayloadDigest(record, recordType);
    })
  );
}

const tenantPlans = new Set<TenantPlan>(["pilot", "school", "district", "enterprise"]);
const tenantStatuses = new Set<TenantStatus>(["implementation", "active", "suspended"]);
const billingStatuses = new Set<BillingStatus>(["trialing", "active", "past_due", "paused"]);
const organizationUnitTypes = new Set<OrganizationUnitType>(["district", "school", "department"]);
const organizationUnitStatuses = new Set<OrganizationUnitStatus>([
  "implementation",
  "active",
  "paused",
  "archived"
]);
const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const enterpriseRoleList: EnterpriseRole[] = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
];
const enterprisePermissions = new Set<EnterprisePermission>([
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
]);
const seatStatuses = new Set<SeatStatus>(["active", "invited", "suspended", "deprovisioned"]);
const studentAccountStatuses = new Set<StudentAccountStatus>([
  "active",
  "suspended",
  "deprovisioned"
]);
const invitationStatuses = new Set<EnterpriseInvitationStatus>([
  "pending",
  "accepted",
  "revoked",
  "expired"
]);
const accessReviewStatuses = new Set<AccessReviewStatus>(["open", "completed"]);
const accessReviewFindingSeverities = new Set<AccessReviewFindingSeverity>([
  "info",
  "warning",
  "critical"
]);
const accessReviewFindingUserTypes = new Set<AccessReviewFinding["userType"]>([
  "owner",
  "teacher",
  "student",
  "session",
  "role"
]);
const accessReviewFindingStatuses = new Set<AccessReviewFinding["status"]>([
  "open",
  "resolved"
]);
const approvalRequestTypes = new Set<ApprovalRequestType>([
  "resource",
  "template_version",
  "session_policy_exception"
]);
const integrationStatuses = new Set<IntegrationStatus>([
  "not_connected",
  "connected",
  "needs_attention"
]);
const ssoProviders = new Set<SsoConfiguration["provider"]>([
  "Google Workspace",
  "Microsoft Entra ID",
  "SAML"
]);
const ssoClaimMappingStatuses = new Set<SsoClaimMappingStatus>(["enabled", "disabled"]);
const ssoClaimMatchTypes = new Set<SsoClaimMatchType>(["email_domain", "group", "claim"]);
const idpDirectoryAdapters = new Set<IdentityProviderDirectoryAdapter>([
  "generic_scim",
  "google_workspace",
  "microsoft_entra",
  "okta_scim"
]);
const idpDirectoryEventStatuses = new Set<IdentityProviderDirectoryEventStatus>([
  "queued",
  "processing",
  "completed",
  "retrying",
  "dead_letter"
]);
const idpDirectorySyncTriggers = new Set<IdentityProviderDirectorySyncTrigger>([
  "manual",
  "scheduled",
  "webhook"
]);
const idpDirectoryUserStatuses = new Set<IdpDirectoryUserStatus>([
  "active",
  "suspended",
  "deleted"
]);
const rosterImportIssueLevels = new Set<RosterImportIssueLevel>(["warning", "error"]);
const rosterImportIssueStatuses = new Set<RosterImportIssueStatus>([
  "ignored",
  "open",
  "resolved"
]);
const rosterImportModes = new Set<RosterImportMode>(["dry_run", "apply"]);
const rosterImportRowTypes = new Set<RosterImportRowType>(["classroom", "student", "teacher"]);
const rosterImportSources = new Set<RosterImportSource>(["csv", "manual", "sis"]);
const rosterSyncSources = new Set<Exclude<RosterImportSource, "manual">>(["csv", "sis"]);
const rosterSyncFrequencies = new Set<RosterSyncFrequency>([
  "manual",
  "hourly",
  "daily",
  "weekly"
]);
const rosterSyncJobStatuses = new Set<RosterSyncJobStatus>([
  "scheduled",
  "paused",
  "running",
  "needs_attention"
]);
const rosterSyncRunStatuses = new Set<RosterSyncRunStatus>([
  "completed",
  "blocked",
  "failed"
]);
const serviceHealthCategories = new Set<EnterpriseServiceHealthCategory>([
  "ai_generation",
  "core_api",
  "identity",
  "lms_sync",
  "pdf_export",
  "reports",
  "roster",
  "storage"
]);
const serviceHealthStatuses = new Set<EnterpriseServiceHealthStatus>([
  "operational",
  "degraded",
  "down",
  "maintenance"
]);
const backupRunStatuses = new Set<EnterpriseBackupRunStatus>([
  "completed",
  "failed",
  "running"
]);
const backupScopes = new Set<EnterpriseBackupScope>([
  "audit_log",
  "reports",
  "resources",
  "student_records",
  "tenant_state"
]);
const restoreDrillStatuses = new Set<EnterpriseRestoreDrillStatus>([
  "failed",
  "needs_review",
  "passed",
  "scheduled"
]);
const legalDocumentCategories = new Set<EnterpriseLegalDocumentCategory>([
  "data_processing_terms",
  "dpa",
  "privacy_notice",
  "security_addendum",
  "subprocessor_list"
]);
const legalDocumentStatuses = new Set<EnterpriseLegalDocumentStatus>([
  "accepted",
  "expired",
  "needs_review",
  "pending"
]);
const supportCaseCategories = new Set<EnterpriseSupportCaseCategory>([
  "billing",
  "content_quality",
  "lms",
  "privacy",
  "security",
  "technical",
  "training"
]);
const supportCasePriorities = new Set<EnterpriseSupportCasePriority>(["p1", "p2", "p3", "p4"]);
const supportCaseStatuses = new Set<EnterpriseSupportCaseStatus>([
  "closed",
  "in_progress",
  "open",
  "resolved",
  "waiting_on_customer"
]);
const supportChannels = new Set<EnterpriseSupportChannel>([
  "admin_portal",
  "chat",
  "email",
  "phone"
]);
const supportSlaStatuses = new Set<EnterpriseSupportSlaStatus>([
  "breached",
  "due_soon",
  "on_track",
  "resolved"
]);
const accessibilityArtifactCategories = new Set<EnterpriseAccessibilityArtifactCategory>([
  "keyboard_navigation",
  "language_access",
  "pdf_accessibility",
  "print_accessibility",
  "screen_reader",
  "wcag_ui"
]);
const accessibilityArtifactStatuses = new Set<EnterpriseAccessibilityArtifactStatus>([
  "blocked",
  "needs_review",
  "ready"
]);
const dataExportScopes = new Set<DataExportScope>(["audit", "resources", "students", "tenant"]);
const dataExportStatuses = new Set<DataExportStatus>(["completed", "failed", "queued"]);
const dataExportFormats = new Set<DataExportFormat>(["csv", "json"]);
const enterpriseReportTypes = new Set<EnterpriseReportType>([
  "access_review_evidence",
  "audit_activity",
  "capacity_planning",
  "enterprise_evidence_bundle",
  "launch_evidence",
  "launch_operations",
  "procurement_readiness",
  "renewal_evidence",
  "trust_evidence",
  "usage_summary"
]);
const enterpriseReportFormats = new Set<EnterpriseReportFormat>(["csv", "json"]);
const retentionRunModes = new Set<RetentionRunMode>(["apply", "dry_run"]);
const dataRetentionStatuses = new Set<DataRetentionStatus>(["completed", "failed"]);
const dataSubjectRequestStatuses = new Set<DataSubjectRequestStatus>([
  "fulfilled",
  "in_review",
  "open",
  "rejected"
]);
const adminNotificationCategories = new Set<AdminNotificationCategory>([
  "roster_sync",
  "roster_import",
  "launch_readiness",
  "customer_success",
  "review_queue",
  "incident_response",
  "service_health",
  "security",
  "policy",
  "billing"
]);
const adminNotificationSeverities = new Set<AdminNotificationSeverity>([
  "info",
  "warning",
  "critical"
]);
const adminNotificationStatuses = new Set<AdminNotificationStatus>([
  "read",
  "resolved",
  "unread"
]);
const reviewTaskStatuses = new Set<ReviewTaskStatus>([
  "blocked",
  "completed",
  "in_progress",
  "open",
  "overdue"
]);
const reviewTaskPriorities = new Set<ReviewTaskPriority>([
  "high",
  "low",
  "normal",
  "urgent"
]);
const reviewTaskTypes = new Set<ReviewTaskType>([
  "resource_approval",
  "session_policy_exception_approval",
  "template_version_approval"
]);
const sessionPolicyExceptionApprovalStatuses = new Set<SessionPolicyExceptionApprovalStatus>([
  "approved",
  "pending",
  "rejected"
]);
const sessionPolicyExceptionRiskLevels = new Set<SessionPolicyExceptionApproval["riskLevel"]>([
  "critical",
  "high",
  "medium"
]);
const enterpriseIncidentSeverities = new Set<EnterpriseIncidentSeverity>([
  "sev1",
  "sev2",
  "sev3",
  "sev4"
]);
const enterpriseIncidentStatuses = new Set<EnterpriseIncidentStatus>([
  "mitigating",
  "open",
  "postmortem_required",
  "resolved",
  "triaging"
]);
const enterpriseIncidentCategories = new Set<EnterpriseIncidentCategory>([
  "ai_safety",
  "availability",
  "billing",
  "content_delivery",
  "data_governance",
  "identity",
  "lms_sync",
  "policy",
  "security"
]);
const enterpriseIncidentRunbookStepStatuses = new Set<EnterpriseIncidentRunbookStepStatus>([
  "blocked",
  "completed",
  "in_progress",
  "pending"
]);
const enterpriseIncidentSlaStatuses = new Set<EnterpriseIncidentSlaStatus>([
  "breached",
  "due_soon",
  "on_track",
  "resolved"
]);
const enterpriseIncidentTimelineEventTypes = new Set<EnterpriseIncidentTimelineEvent["type"]>([
  "created",
  "owner_changed",
  "runbook_updated",
  "status_changed",
  "work_order_created"
]);
const launchWorkOrderCategories = new Set<LaunchWorkOrderCategory>([
  "capacity_plan",
  "evidence_handoff",
  "incident_response",
  "policy_remediation",
  "review_triage",
  "unit_activation"
]);
const launchWorkOrderPriorities = new Set<LaunchWorkOrderPriority>([
  "high",
  "normal",
  "urgent"
]);
const launchWorkOrderStatuses = new Set<LaunchWorkOrderStatus>([
  "blocked",
  "completed",
  "in_progress",
  "open"
]);
const launchWorkOrderSlaStatuses = new Set<LaunchWorkOrderSlaStatus>([
  "breached",
  "due_soon",
  "on_track",
  "overdue"
]);
const launchWorkOrderSlaEventTypes = new Set<LaunchWorkOrderSlaEventType>([
  "breach_escalated",
  "due_date_changed",
  "due_soon",
  "overdue"
]);
const districtLaunchUnitActions = new Set<DistrictLaunchUnitAction>([
  "activate_unit",
  "create_capacity_plan",
  "open_review_triage",
  "pause_unit"
]);
const implementationStepCategories = new Set<ImplementationStepCategory>([
  "billing",
  "data_governance",
  "identity_security",
  "lms",
  "organization",
  "roster",
  "tenant_setup",
  "training"
]);
const implementationStepStatuses = new Set<ImplementationStepStatus>([
  "blocked",
  "completed",
  "in_progress",
  "not_started"
]);
const launchReadinessCheckStatuses = new Set<LaunchReadinessCheckStatus>([
  "blocked",
  "passed",
  "warning"
]);
const launchReadinessCheckCategories = new Set<LaunchReadinessCheck["category"]>([
  "ai_governance",
  "billing",
  "branding",
  "capacity",
  "compliance",
  "data_governance",
  "identity_security",
  "lms",
  "organization",
  "review_queue",
  "roster",
  "tenant_setup",
  "training"
]);
const launchSlaMonitorTriggers = new Set<LaunchSlaMonitorTrigger>([
  "manual",
  "scheduled"
]);
const launchSlaMonitorStatuses = new Set<LaunchSlaMonitorStatus>([
  "completed",
  "failed",
  "skipped"
]);
const tenantHealthStatuses = new Set<TenantHealthStatus>([
  "at_risk",
  "critical",
  "healthy",
  "watch"
]);
const tenantHealthSignalStatuses = new Set<TenantHealthSignalStatus>([
  "positive",
  "risk",
  "watch"
]);
const customerSuccessLifecycleStages = new Set<CustomerSuccessLifecycleStage>([
  "adoption",
  "implementation",
  "launch",
  "renewal"
]);
const customerSuccessMilestoneStatuses = new Set<CustomerSuccessMilestoneStatus>([
  "blocked",
  "completed",
  "in_progress",
  "not_started"
]);
const planLimitMetrics = new Set<PlanLimitMetric>([
  "organization_students",
  "organization_teacher_seats",
  "students",
  "teacher_seats"
]);
const planLimitEventStatuses = new Set<PlanLimitEventStatus>([
  "blocked",
  "resolved",
  "warning"
]);
const lmsIntegrationNames = new Set<LmsIntegration["name"]>([
  "Google Classroom",
  "Canvas",
  "Schoology",
  "Moodle"
]);
const paperSizes = new Set<TenantExportPolicy["defaultPaperSize"]>(["letter", "a4"]);
const pdfThemes = new Set<TenantExportPolicy["defaultPdfTheme"]>([
  "clean",
  "kid_friendly",
  "low_ink"
]);
const assignmentStatuses = new Set<AssignmentStatus>([
  "draft",
  "assigned",
  "in_progress",
  "submitted",
  "reviewed",
  "closed"
]);
const assignmentDeliveryStatuses = new Set<AssignmentDeliveryStatus>([
  "not_ready",
  "ready",
  "delivered",
  "closed",
  "blocked"
]);
const approvalStatuses = new Set<ApprovalStatus>([
  "pending",
  "approved",
  "changes_requested",
  "rejected"
]);
const lmsNames = new Set<NonNullable<Assignment["lmsName"]>>([
  "Google Classroom",
  "Canvas",
  "Schoology",
  "Moodle"
]);
const lmsSyncStatuses = new Set<NonNullable<Assignment["lmsSyncStatus"]>>([
  "not_synced",
  "synced",
  "failed"
]);
const lmsSyncRunStatuses = new Set<LmsSyncRunStatus>([
  "queued",
  "synced",
  "failed",
  "retrying"
]);
const studentSubmissionStatuses = new Set<StudentSubmissionStatus>([
  "not_started",
  "submitted",
  "reviewed",
  "returned"
]);
const masteryBands = new Set<MasteryBand>([
  "developing",
  "approaching",
  "secure",
  "advanced"
]);
const workspaceModes = new Set<WorkspaceMode>(["teacher", "student", "school", "creator"]);
const sessionStatuses = new Set<UserSessionStatus>(["active", "revoked", "expired"]);
const subjects = new Set<Subject>([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
const resourceTypes = new Set<ResourceType>([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);
const difficulties = new Set<Difficulty>(["easy", "medium", "hard"]);
const detailLevels = new Set<DetailLevel>(["short", "standard", "detailed"]);
const visualStyles = new Set<VisualStyle>([
  "clean",
  "kid_friendly",
  "minimal",
  "illustrated",
  "low_ink"
]);
const colorModes = new Set<ColorMode>(["color", "black_white", "low_ink"]);
const templateVisibilities = new Set<TemplateVisibility>(["private", "school", "district"]);
const templateLifecycleStatuses = new Set<TemplateLifecycleStatus>([
  "published",
  "needs_review",
  "archived"
]);
const templateGovernanceStatuses = new Set<TemplateGovernanceStatus>([
  "school_safe",
  "needs_review",
  "blocked"
]);
const aiSafetyStatuses = new Set<AiSafetyEvaluation["status"]>([
  "cleared",
  "needs_review",
  "blocked"
]);
const aiSafetyRiskLevels = new Set<AiSafetyEvaluation["riskLevel"]>([
  "low",
  "medium",
  "high"
]);
const aiSafetyModelProviders = new Set<AiSafetyEvaluation["modelProvider"]>([
  "demo",
  "openai",
  "fal",
  "google",
  "fallback"
]);
const aiSafetyFlagSeverities = new Set<AiSafetyEvaluation["flags"][number]["severity"]>([
  "info",
  "warning",
  "critical"
]);
const policyActions = new Set<PolicyDecision["action"]>([
  "resource.generate",
  "resource.share",
  "assignment.create",
  "assignment.deliver",
  "template.publish",
  "student.access",
  "source.import"
]);
const policyEffects = new Set<PolicyDecision["effect"]>([
  "allow",
  "require_approval",
  "block"
]);
const policySeverities = new Set<PolicyViolation["severity"]>([
  "info",
  "warning",
  "critical"
]);
const policyViolationStatuses = new Set<PolicyViolation["status"]>([
  "open",
  "acknowledged",
  "resolved"
]);
const policyRuleStatuses = new Set<CompliancePolicyRule["status"]>(["enabled", "disabled"]);
const policyRuleApprovalStatuses = new Set<NonNullable<CompliancePolicyRule["approvalStatus"]>>([
  "draft",
  "pending_approval",
  "approved",
  "rejected"
]);
const policyEntityTypes = new Set<PolicyDecision["entityType"]>([
  "workspace",
  "approval",
  "assignment",
  "teacher",
  "classroom",
  "student",
  "roster_import",
  "roster_sync",
  "notification",
  "review_task",
  "ai_safety_evaluation",
  "template",
  "curriculum_standard",
  "organization_unit",
  "invitation",
  "data_export",
  "retention_run",
  "data_subject_request",
  "report_export",
  "implementation_step",
  "launch_work_order",
  "branding",
  "export_policy",
  "billing",
  "plan_limit",
  "policy",
  "policy_violation",
  "tenant_health",
  "success_plan",
  "role",
  "session",
  "sso_claim_mapping",
  "idp_directory_sync_job",
  "idp_directory_event",
  "idp_directory_sync",
  "enterprise_incident",
  "service_health",
  "support_case",
  "accessibility_artifact",
  "enterprise",
  "resource",
  "source"
]);

function requiredEnumValue<T extends string>(
  value: unknown,
  values: Set<T>,
  authorityName: string
): T {
  if (typeof value === "string" && values.has(value as T)) {
    return value as T;
  }

  throw new Error(`${authorityName}_authority_invalid`);
}

function requiredDataSubjectRequestType(value: unknown): DataSubjectRequestType {
  if (isDataSubjectRequestType(value)) {
    return value;
  }

  throw new Error("snapshot_data_subject_request_type_authority_invalid");
}

function requiredRoleArray(value: unknown, authorityName: string): EnterpriseRole[] {
  const roles = stringArrayFrom(value);

  if (!roles.length || !roles.every((role) => enterpriseRoles.has(role as EnterpriseRole))) {
    throw new Error(`${authorityName}_roles_authority_invalid`);
  }

  return roles as EnterpriseRole[];
}

function requiredBoolean(value: unknown, authorityName: string): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  throw new Error(`${authorityName}_boolean_authority_invalid`);
}

function requiredRecord(value: unknown, authorityName: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return value;
}

function requiredStringArray(value: unknown, authorityName: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return value.map((item) => requiredString(item, authorityName));
}

function requiredNonEmptyStringArray(value: unknown, authorityName: string): string[] {
  const items = requiredStringArray(value, authorityName);

  if (!items.length) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return items;
}

function requiredRecordArray(value: unknown, authorityName: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return value.map((item) => requiredRecord(item, authorityName));
}

function optionalSettingString(value: unknown, authorityName: string): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "string") {
    return optionalString(value);
  }

  throw new Error(`${authorityName}_text_authority_invalid`);
}

function optionalSettingTimestamp(value: unknown, authorityName: string): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredIsoTimestamp(value, authorityName);
}

function optionalSettingNonNegativeNumber(
  value: unknown,
  authorityName: string
): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredNonNegativeNumber(value, authorityName);
}

function optionalSettingPositiveInteger(value: unknown, authorityName: string): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredPositiveInteger(value, authorityName);
}

function requiredCompletionRate(value: unknown, authorityName: string): number {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;

  if (Number.isFinite(numeric) && numeric >= 0 && numeric <= 1) {
    return numeric;
  }

  throw new Error(`${authorityName}_number_authority_invalid`);
}

function requiredPositiveNumber(value: unknown, authorityName: string): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  throw new Error(`${authorityName}_number_authority_invalid`);
}

function requiredDeliveryReadiness(
  value: unknown,
  authorityName: string
): AssignmentDeliveryReadiness {
  const readiness = requiredRecord(value, authorityName);

  return {
    approvalReady: requiredBoolean(readiness.approvalReady, `${authorityName}_approval_ready`),
    blockers: requiredStringArray(readiness.blockers, `${authorityName}_blockers`),
    dueDateReady: requiredBoolean(readiness.dueDateReady, `${authorityName}_due_date_ready`),
    lmsReady: requiredBoolean(readiness.lmsReady, `${authorityName}_lms_ready`),
    recommendedActions: requiredStringArray(
      readiness.recommendedActions,
      `${authorityName}_recommended_actions`
    ),
    resourceReady: requiredBoolean(readiness.resourceReady, `${authorityName}_resource_ready`),
    status: requiredEnumValue(
      readiness.status,
      assignmentDeliveryStatuses,
      `${authorityName}_status`
    ),
    studentVisible: requiredBoolean(
      readiness.studentVisible,
      `${authorityName}_student_visible`
    ),
    warnings: requiredStringArray(readiness.warnings, `${authorityName}_warnings`)
  };
}

function optionalAssignmentRubric(
  value: unknown,
  authorityName: string
): Assignment["rubric"] {
  if (value === undefined || value === null) {
    return undefined;
  }

  const rubric = requiredRecord(value, authorityName);

  return {
    assignmentId: requiredString(rubric.assignmentId, `${authorityName}_assignment_id`),
    createdAt: requiredIsoTimestamp(rubric.createdAt, `${authorityName}_created_at`),
    criteria: requiredRecordArray(rubric.criteria, `${authorityName}_criteria`).map(
      (criterion) => ({
        description: requiredString(criterion.description, `${authorityName}_criterion_description`),
        id: requiredString(criterion.id, `${authorityName}_criterion_id`),
        label: requiredString(criterion.label, `${authorityName}_criterion_label`),
        maxScore: requiredPositiveNumber(
          criterion.maxScore,
          `${authorityName}_criterion_max_score`
        ),
        standardIds: requiredStringArray(
          criterion.standardIds,
          `${authorityName}_criterion_standard_ids`
        )
      })
    ),
    id: requiredString(rubric.id, `${authorityName}_id`),
    standardIds: requiredStringArray(rubric.standardIds, `${authorityName}_standard_ids`),
    tenantId: optionalSettingString(rubric.tenantId, `${authorityName}_tenant_id`),
    title: requiredString(rubric.title, `${authorityName}_title`),
    updatedAt: optionalSettingTimestamp(rubric.updatedAt, `${authorityName}_updated_at`)
  };
}

function conditionalRecordText(
  record: Record<string, unknown>,
  key: string,
  authorityName: string,
  required: boolean
): string | undefined {
  return required
    ? requiredString(record[key], authorityName)
    : optionalSettingString(record[key], authorityName);
}

function conditionalTimestamp(
  value: unknown,
  authorityName: string,
  required: boolean
): string | undefined {
  return required
    ? requiredIsoTimestamp(value, authorityName)
    : optionalSettingTimestamp(value, authorityName);
}

function conditionalRecordNonNegativeNumber(
  record: Record<string, unknown>,
  key: string,
  authorityName: string,
  required: boolean
): number | undefined {
  return required
    ? requiredNonNegativeNumber(record[key], authorityName)
    : optionalSettingNonNegativeNumber(record[key], authorityName);
}

function conditionalRecordPositiveNumber(
  record: Record<string, unknown>,
  key: string,
  authorityName: string,
  required: boolean
): number | undefined {
  const value = record[key];

  if (required) {
    return requiredPositiveNumber(value, authorityName);
  }

  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredPositiveNumber(value, authorityName);
}

function optionalRubricScores(
  value: unknown,
  authorityName: string
): StudentSubmission["rubricScores"] {
  if (value === undefined || value === null) {
    return undefined;
  }

  const scores = requiredRecordArray(value, authorityName).map((score) => ({
    criterionId: requiredString(score.criterionId, `${authorityName}_criterion_id`),
    feedback: optionalSettingString(score.feedback, `${authorityName}_feedback`),
    label: requiredString(score.label, `${authorityName}_label`),
    maxScore: requiredPositiveNumber(score.maxScore, `${authorityName}_max_score`),
    score: requiredNonNegativeNumber(score.score, `${authorityName}_score`),
    standardIds: requiredStringArray(score.standardIds, `${authorityName}_standard_ids`)
  }));

  for (const score of scores) {
    if (score.score > score.maxScore) {
      throw new Error(`${authorityName}_score_authority_invalid`);
    }
  }

  return scores.length ? scores : undefined;
}

export function snapshotTenantCoreRowFromQueryRow(
  row: QueryResultRow | undefined,
  tenantExternalKey: string
): WorkerSnapshotCoreTenantRow {
  const tenantRow = row as WorkerSnapshotCoreTenantRow | undefined;
  const externalKey = nonEmptyString(tenantRow?.external_key);
  const name = nonEmptyString(tenantRow?.name);
  const status = nonEmptyString(tenantRow?.status);
  const createdAt = isoTimestamp(tenantRow?.created_at);
  const updatedAt = isoTimestamp(tenantRow?.updated_at);

  if (
    !tenantRow ||
    externalKey !== tenantExternalKey ||
    !name ||
    !status ||
    !createdAt ||
    !updatedAt ||
    !isRecord(tenantRow.settings)
  ) {
    throw new Error("snapshot_tenant_core_authority_invalid");
  }

  return tenantRow;
}

export function snapshotTenantFromCoreRow(row: WorkerSnapshotCoreTenantRow): TenantAccount {
  const settings = isRecord(row.settings) ? row.settings : {};

  return {
    id: requiredString(row.external_key, "snapshot_tenant_external_key"),
    name: requiredString(row.name, "snapshot_tenant_name"),
    legalName: optionalString(settings.legalName),
    plan: requiredEnumValue(row.plan, tenantPlans, "snapshot_tenant_plan"),
    status: requiredEnumValue(row.status, tenantStatuses, "snapshot_tenant_status"),
    billingStatus: requiredEnumValue(
      row.billing_status,
      billingStatuses,
      "snapshot_tenant_billing_status"
    ),
    billingEmail: optionalString(settings.billingEmail),
    externalCustomerId: optionalString(settings.externalCustomerId),
    primaryDomain: requiredString(settings.primaryDomain, "snapshot_tenant_primary_domain"),
    dataRegion: requiredString(row.region, "snapshot_tenant_data_region"),
    seatLimit: requiredNonNegativeNumber(settings.seatLimit, "snapshot_tenant_seat_limit"),
    studentLimit: requiredNonNegativeNumber(
      settings.studentLimit,
      "snapshot_tenant_student_limit"
    ),
    contractStartAt: requiredIsoTimestamp(
      settings.contractStartAt,
      "snapshot_tenant_contract_start_at"
    ),
    renewalAt: requiredIsoTimestamp(settings.renewalAt, "snapshot_tenant_renewal_at")
  };
}

export function snapshotBrandingFromTenantRow(row: WorkerSnapshotCoreTenantRow): SchoolBranding {
  const settings = requiredRecord(row.settings, "snapshot_tenant_settings");
  const branding = requiredRecord(settings.branding, "snapshot_tenant_branding");

  return {
    accentColor: optionalString(branding.accentColor),
    displayName: requiredString(branding.displayName, "snapshot_branding_display_name"),
    footerNote: requiredString(branding.footerNote, "snapshot_branding_footer_note"),
    logoUrl: optionalString(branding.logoUrl),
    primaryColor: requiredString(branding.primaryColor, "snapshot_branding_primary_color"),
    secondaryColor: optionalString(branding.secondaryColor)
  };
}

export function snapshotExportPolicyFromTenantRow(
  row: WorkerSnapshotCoreTenantRow
): TenantExportPolicy {
  const settings = requiredRecord(row.settings, "snapshot_tenant_settings");
  const exportPolicy = requiredRecord(settings.exportPolicy, "snapshot_tenant_export_policy");

  return {
    allowTeacherPdfThemeOverride: requiredBoolean(
      exportPolicy.allowTeacherPdfThemeOverride,
      "snapshot_export_policy_teacher_override"
    ),
    defaultPaperSize: requiredEnumValue(
      exportPolicy.defaultPaperSize,
      paperSizes,
      "snapshot_export_policy_paper_size"
    ),
    defaultPdfTheme: requiredEnumValue(
      exportPolicy.defaultPdfTheme,
      pdfThemes,
      "snapshot_export_policy_pdf_theme"
    ),
    forceSchoolBranding: requiredBoolean(
      exportPolicy.forceSchoolBranding,
      "snapshot_export_policy_force_branding"
    ),
    includeFooterNote: requiredBoolean(
      exportPolicy.includeFooterNote,
      "snapshot_export_policy_footer_note"
    ),
    includeTeacherReviewNote: requiredBoolean(
      exportPolicy.includeTeacherReviewNote,
      "snapshot_export_policy_teacher_review_note"
    ),
    updatedAt: optionalSettingTimestamp(exportPolicy.updatedAt, "snapshot_export_policy_updated_at"),
    watermarkLabel: optionalString(exportPolicy.watermarkLabel)
  };
}

export function snapshotLaunchOperationsPolicyFromTenantRow(
  row: WorkerSnapshotCoreTenantRow
): LaunchOperationsPolicy {
  const settings = requiredRecord(row.settings, "snapshot_tenant_settings");
  const policy = requiredRecord(
    settings.launchOperationsPolicy,
    "snapshot_tenant_launch_operations_policy"
  );

  return {
    autoReviewEnabled: requiredBoolean(
      policy.autoReviewEnabled,
      "snapshot_launch_operations_auto_review"
    ),
    dueSoonHours: requiredPositiveNumber(
      policy.dueSoonHours,
      "snapshot_launch_operations_due_soon_hours"
    ),
    escalateOverdueHours: requiredPositiveNumber(
      policy.escalateOverdueHours,
      "snapshot_launch_operations_escalate_overdue_hours"
    ),
    notifyOnDueSoon: requiredBoolean(
      policy.notifyOnDueSoon,
      "snapshot_launch_operations_notify_due_soon"
    ),
    notifyOnOverdue: requiredBoolean(
      policy.notifyOnOverdue,
      "snapshot_launch_operations_notify_overdue"
    ),
    updatedAt: optionalSettingTimestamp(
      policy.updatedAt,
      "snapshot_launch_operations_updated_at"
    )
  };
}

export function snapshotSsoFromTenantRow(row: WorkerSnapshotCoreTenantRow): SsoConfiguration {
  const settings = requiredRecord(row.settings, "snapshot_tenant_settings");
  const sso = requiredRecord(settings.sso, "snapshot_tenant_sso");

  return {
    enforcedForStaff: requiredBoolean(sso.enforcedForStaff, "snapshot_sso_staff_enforced"),
    enforcedForStudents: requiredBoolean(
      sso.enforcedForStudents,
      "snapshot_sso_students_enforced"
    ),
    provider: requiredEnumValue(sso.provider, ssoProviders, "snapshot_sso_provider"),
    status: requiredEnumValue(sso.status, integrationStatuses, "snapshot_sso_status")
  };
}

export function snapshotSecurityPolicyFromTenantRow(
  row: WorkerSnapshotCoreTenantRow
): TenantSecurityPolicy {
  const settings = requiredRecord(row.settings, "snapshot_tenant_settings");
  const policy = requiredRecord(settings.securityPolicy, "snapshot_tenant_security_policy");

  return {
    allowStudentSelfAccess: requiredBoolean(
      policy.allowStudentSelfAccess,
      "snapshot_security_policy_student_self_access"
    ),
    allowedEmailDomains: requiredStringArray(
      policy.allowedEmailDomains,
      "snapshot_security_policy_allowed_email_domains"
    ),
    dataRetentionDays: requiredPositiveInteger(
      policy.dataRetentionDays,
      "snapshot_security_policy_data_retention_days"
    ),
    defaultTemplateVisibility: requiredEnumValue(
      policy.defaultTemplateVisibility,
      templateVisibilities,
      "snapshot_security_policy_template_visibility"
    ),
    legalHoldEnabled: requiredBoolean(
      policy.legalHoldEnabled,
      "snapshot_security_policy_legal_hold_enabled"
    ),
    legalHoldReason: optionalString(policy.legalHoldReason),
    legalHoldUpdatedAt: optionalSettingTimestamp(
      policy.legalHoldUpdatedAt,
      "snapshot_security_policy_legal_hold_updated_at"
    ),
    legalHoldUpdatedByName: optionalString(policy.legalHoldUpdatedByName),
    requireApprovalBeforeSharing: requiredBoolean(
      policy.requireApprovalBeforeSharing,
      "snapshot_security_policy_share_approval"
    ),
    updatedAt: optionalSettingTimestamp(policy.updatedAt, "snapshot_security_policy_updated_at")
  };
}

export function snapshotOrganizationUnitRowsFromQueryRows(
  rows: QueryResultRow[]
): WorkerSnapshotCoreOrganizationUnitRow[] {
  const organizationUnitRows = rows.map((row) => row as WorkerSnapshotCoreOrganizationUnitRow);

  if (organizationUnitRows.length === 0) {
    throw new Error("snapshot_organization_unit_core_authority_missing");
  }

  for (const row of organizationUnitRows) {
    const externalKey = nonEmptyString(row.external_key);
    const name = nonEmptyString(row.name);
    const type = nonEmptyString(row.type);
    const status = nonEmptyString(row.status);
    const createdAt = isoTimestamp(row.created_at);
    const updatedAt = isoTimestamp(row.updated_at);

    if (
      !externalKey ||
      !name ||
      !type ||
      !status ||
      !createdAt ||
      !updatedAt ||
      !isRecord(row.settings)
    ) {
      throw new Error("snapshot_organization_unit_core_authority_invalid");
    }
  }

  return organizationUnitRows;
}

export function snapshotOrganizationUnitsFromRows(
  rows: WorkerSnapshotCoreOrganizationUnitRow[],
  tenantExternalKey: string
): OrganizationUnit[] {
  return rows.map((row) => {
    const settings = isRecord(row.settings) ? row.settings : {};

    return {
      id: requiredString(row.external_key ?? row.id, "snapshot_organization_unit_id"),
      tenantId: tenantExternalKey,
      name: requiredString(row.name, "snapshot_organization_unit_name"),
      type: requiredEnumValue(
        row.type,
        organizationUnitTypes,
        "snapshot_organization_unit_type"
      ),
      status: requiredEnumValue(
        row.status,
        organizationUnitStatuses,
        "snapshot_organization_unit_status"
      ),
      parentId: optionalString(row.parent_external_key),
      domain: optionalString(row.domain),
      gradeBands: stringArrayFrom(row.grade_bands),
      adminUserIds: stringArrayFrom(settings.adminUserIds),
      teacherSeatLimit:
        typeof settings.teacherSeatLimit === "number" && Number.isFinite(settings.teacherSeatLimit)
          ? requiredNonNegativeNumber(
              settings.teacherSeatLimit,
              "snapshot_organization_unit_teacher_seat_limit"
            )
          : 0,
      studentLimit:
        typeof settings.studentLimit === "number" && Number.isFinite(settings.studentLimit)
          ? requiredNonNegativeNumber(
              settings.studentLimit,
              "snapshot_organization_unit_student_limit"
            )
          : 0,
      createdAt: requiredIsoTimestamp(row.created_at, "snapshot_organization_unit_created_at"),
      updatedAt: requiredIsoTimestamp(row.updated_at, "snapshot_organization_unit_updated_at")
    };
  });
}

export function snapshotRootUserFromUserRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): EnterpriseUser {
  const userRows = rows.map((row) => row as WorkerSnapshotUserRow);
  const rootUserRow = userRows.find((row) => stringArrayFrom(row.roles).includes("owner"));

  if (!rootUserRow) {
    throw new Error("snapshot_root_user_authority_missing");
  }

  const metadata = isRecord(rootUserRow.metadata) ? rootUserRow.metadata : {};

  return {
    id: requiredString(rootUserRow.external_key, "snapshot_root_user_external_key"),
    tenantId: tenantExternalKey,
    name: requiredString(rootUserRow.name, "snapshot_root_user_name"),
    email: requiredString(rootUserRow.email, "snapshot_root_user_email"),
    roles: requiredRoleArray(rootUserRow.roles, "snapshot_root_user"),
    mode: requiredEnumValue(metadata.mode, workspaceModes, "snapshot_root_user_mode")
  };
}

export function snapshotCurrentUserFromUserRows(input: {
  authority: SnapshotReadModelSessionAuthority;
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): EnterpriseUser {
  const currentUserExternalKey = requiredString(
    input.authority.userExternalKey,
    "snapshot_current_user_session_external_key"
  );
  const userRows = input.rows.map((row) => row as WorkerSnapshotUserRow);
  const currentUserRow = userRows.find((row) => row.external_key === currentUserExternalKey);

  if (!currentUserRow) {
    throw new Error("snapshot_current_user_authority_missing");
  }

  if (currentUserRow.status !== "active" || currentUserRow.deprovisioned_at) {
    throw new Error("snapshot_current_user_authority_invalid");
  }

  const roles = requiredRoleArray(currentUserRow.roles, "snapshot_current_user");
  const authorityRoles = requiredRoleArray(
    input.authority.roles,
    "snapshot_current_user_session"
  );
  const currentRoleSet = new Set(roles);

  if (!authorityRoles.every((role) => currentRoleSet.has(role))) {
    throw new Error("snapshot_current_user_role_authority_mismatch");
  }

  const metadata = isRecord(currentUserRow.metadata) ? currentUserRow.metadata : {};

  return {
    id: requiredString(currentUserRow.external_key, "snapshot_current_user_external_key"),
    tenantId: input.tenantExternalKey,
    name: requiredString(currentUserRow.name, "snapshot_current_user_name"),
    email: requiredString(currentUserRow.email, "snapshot_current_user_email"),
    roles,
    mode: requiredEnumValue(metadata.mode, workspaceModes, "snapshot_current_user_mode")
  };
}

export function snapshotTeacherSeatsFromUserRows(
  rows: QueryResultRow[],
  tenantExternalKey: string,
  rootUserId: string
): TeacherSeat[] {
  return rows
    .map((row) => row as WorkerSnapshotUserRow)
    .filter((row) => row.user_type === "staff" && (row.external_key ?? row.id) !== rootUserId)
    .map((row) => {
      const metadata = isRecord(row.metadata) ? row.metadata : {};
      const status = requiredEnumValue(row.status, seatStatuses, "snapshot_teacher_status");

      return {
        id: requiredString(row.external_key ?? row.id, "snapshot_teacher_external_key"),
        tenantId: tenantExternalKey,
        name: requiredString(row.name, "snapshot_teacher_name"),
        email: requiredString(row.email, "snapshot_teacher_email"),
        organizationUnitId: optionalString(row.organization_unit_external_key),
        roles: requiredRoleArray(row.roles, "snapshot_teacher"),
        status,
        resourcesCreated:
          typeof metadata.resourcesCreated === "number" &&
          Number.isFinite(metadata.resourcesCreated)
            ? requiredNonNegativeNumber(
                metadata.resourcesCreated,
                "snapshot_teacher_resources_created"
              )
            : 0,
        lastActiveAt:
          optionalString(metadata.lastActiveAt) ??
          requiredIsoTimestamp(row.updated_at, "snapshot_teacher_last_active_at"),
        deprovisionedAt: row.deprovisioned_at
          ? requiredIsoTimestamp(row.deprovisioned_at, "snapshot_teacher_deprovisioned_at")
          : undefined,
        deprovisionedByName: optionalString(metadata.deprovisionedByName),
        deprovisionReason: optionalString(metadata.deprovisionReason)
      };
    });
}

export function snapshotStudentAccountsFromUserRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): StudentAccount[] {
  return rows
    .map((row) => row as WorkerSnapshotUserRow)
    .filter((row) => row.user_type === "student")
    .map((row) => {
      const metadata = isRecord(row.metadata) ? row.metadata : {};
      const status = requiredEnumValue(
        row.status,
        studentAccountStatuses,
        "snapshot_student_status"
      );

      return {
        id: requiredString(row.external_key ?? row.id, "snapshot_student_external_key"),
        tenantId: tenantExternalKey,
        name: requiredString(row.name, "snapshot_student_name"),
        gradeLevel: requiredString(metadata.gradeLevel, "snapshot_student_grade_level"),
        classroomId: requiredString(metadata.classroomId, "snapshot_student_classroom_id"),
        organizationUnitId: optionalString(row.organization_unit_external_key),
        status,
        activeAssignments:
          typeof metadata.activeAssignments === "number" &&
          Number.isFinite(metadata.activeAssignments)
            ? requiredNonNegativeNumber(
                metadata.activeAssignments,
                "snapshot_student_active_assignments"
              )
            : 0,
        deprovisionedAt: row.deprovisioned_at
          ? requiredIsoTimestamp(row.deprovisioned_at, "snapshot_student_deprovisioned_at")
          : undefined,
        deprovisionedByName: optionalString(metadata.deprovisionedByName),
        deprovisionReason: optionalString(metadata.deprovisionReason)
      };
    });
}

function requiredSubjectArray(value: unknown, authorityName: string): Subject[] {
  if (!Array.isArray(value)) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  const subjectList = value.filter((item): item is string => typeof item === "string");

  if (
    subjectList.length !== value.length ||
    !subjectList.every((subject) => subjects.has(subject as Subject))
  ) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return subjectList as Subject[];
}

function requiredResourceSubject(value: unknown, authorityName: string): Subject {
  return requiredEnumValue(value, subjects, authorityName);
}

function requiredResourceType(value: unknown, authorityName: string): ResourceType {
  return requiredEnumValue(value, resourceTypes, authorityName);
}

function optionalEnumValue<T extends string>(
  value: unknown,
  values: Set<T>,
  fallback: T
): T {
  return typeof value === "string" && values.has(value as T) ? value as T : fallback;
}

function optionalSettingEnumValue<T extends string>(
  value: unknown,
  values: Set<T>,
  authorityName: string
): T | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredEnumValue(value, values, authorityName);
}

function optionalPositiveInteger(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  const integer = Math.trunc(value);

  return integer > 0 ? integer : fallback;
}

function requiredPositiveInteger(value: unknown, authorityName: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  const integer = Math.trunc(value);

  if (integer <= 0 || integer !== value) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return integer;
}

function optionalNonNegativeNumber(value: unknown, authorityName: string, fallback: number): number {
  if (value === undefined || value === null) {
    return fallback;
  }

  return requiredNonNegativeNumber(value, authorityName);
}

function optionalStringArray(value: unknown, authorityName: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return value.map((item) => requiredString(item, authorityName));
}

function requiredGeneratedResourceRecord(value: unknown, authorityName: string): GeneratedResource {
  const resource = requiredRecord(value, authorityName) as Partial<GeneratedResource>;
  const title = requiredString(resource.title, `${authorityName}_title`);
  const gradeLevel = requiredString(resource.gradeLevel, `${authorityName}_grade_level`);
  const subject = requiredResourceSubject(resource.subject, `${authorityName}_subject`);
  const resourceType = requiredResourceType(resource.resourceType, `${authorityName}_resource_type`);

  return {
    ...resource,
    id: requiredString(resource.id, `${authorityName}_id`),
    title,
    subtitle: optionalString(resource.subtitle),
    gradeLevel,
    subject,
    resourceType,
    teacherNote: optionalString(resource.teacherNote),
    studentInstructions: optionalString(resource.studentInstructions),
    sections: typedArrayFrom<GeneratedResource["sections"][number]>(resource.sections),
    questions: typedArrayFrom<NonNullable<GeneratedResource["questions"]>[number]>(
      resource.questions
    ),
    vocabulary: typedArrayFrom<NonNullable<GeneratedResource["vocabulary"]>[number]>(
      resource.vocabulary
    ),
    answerKey: typedArrayFrom<NonNullable<GeneratedResource["answerKey"]>[number]>(
      resource.answerKey
    ),
    governance: isRecord(resource.governance) ? resource.governance : undefined,
    createdAt: requiredIsoTimestamp(resource.createdAt, `${authorityName}_created_at`),
    input: snapshotResourceInputFrom(resource.input, {
      gradeLevel,
      resourceType,
      subject,
      title
    })
  };
}

function snapshotResourceInputFrom(
  value: unknown,
  authority: {
    gradeLevel: string;
    resourceType: ResourceType;
    subject: Subject;
    title: string;
  }
): ResourceInput {
  const input = isRecord(value) ? value : {};

  return {
    colorMode: optionalEnumValue(input.colorMode, colorModes, "black_white"),
    detailLevel: optionalEnumValue(input.detailLevel, detailLevels, "standard"),
    difficulty: optionalEnumValue(input.difficulty, difficulties, "medium"),
    gradeLevel: authority.gradeLevel,
    includeAnswerKey: typeof input.includeAnswerKey === "boolean" ? input.includeAnswerKey : true,
    questionCount: optionalPositiveInteger(input.questionCount, 10),
    resourceType: authority.resourceType,
    subject: authority.subject,
    topic: optionalString(input.topic) ?? authority.title,
    visualStyle: optionalEnumValue(input.visualStyle, visualStyles, "clean")
  };
}

function typedArrayFrom<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function compactRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) && Object.keys(value).length > 0 ? value : undefined;
}

export function snapshotResourcesFromRows(rows: QueryResultRow[]): GeneratedResource[] {
  return rows.map((row) => {
    const resourceRow = row as WorkerSnapshotResourceRow;
    const content = isRecord(resourceRow.content) ? resourceRow.content as Partial<GeneratedResource> : {};
    const input = {
      ...(isRecord(resourceRow.input) ? resourceRow.input : {}),
      ...(isRecord(content.input) ? content.input : {})
    };
    const title = requiredString(resourceRow.title, "snapshot_resource_title");
    const gradeLevel = requiredString(resourceRow.grade_level, "snapshot_resource_grade_level");
    const subject = requiredResourceSubject(resourceRow.subject, "snapshot_resource_subject");
    const resourceType = requiredResourceType(
      resourceRow.resource_type,
      "snapshot_resource_type"
    );

    return {
      ...content,
      id: requiredString(
        resourceRow.external_key ?? resourceRow.id,
        "snapshot_resource_external_key"
      ),
      title,
      subtitle: optionalString(content.subtitle),
      gradeLevel,
      subject,
      resourceType,
      teacherNote: optionalString(content.teacherNote),
      studentInstructions: optionalString(content.studentInstructions),
      sections: typedArrayFrom<GeneratedResource["sections"][number]>(content.sections),
      questions: typedArrayFrom<NonNullable<GeneratedResource["questions"]>[number]>(
        content.questions
      ),
      vocabulary: typedArrayFrom<NonNullable<GeneratedResource["vocabulary"]>[number]>(
        content.vocabulary
      ),
      answerKey: typedArrayFrom<NonNullable<GeneratedResource["answerKey"]>[number]>(
        content.answerKey
      ),
      governance: (
        compactRecord(resourceRow.governance) ??
        (isRecord(content.governance) ? content.governance : undefined)
      ) as GeneratedResource["governance"],
      createdAt: requiredIsoTimestamp(resourceRow.created_at, "snapshot_resource_created_at"),
      input: snapshotResourceInputFrom(input, {
        gradeLevel,
        resourceType,
        subject,
        title
      })
    };
  });
}

export function snapshotTemplatesFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): TemplateLibraryItem[] {
  return rows.map((row) => {
    const templateRow = row as WorkerSnapshotTemplateRow;
    const storedTemplate = isRecord(templateRow.template)
      ? templateRow.template as Partial<TemplateLibraryItem>
      : {};
    const governance = isRecord(templateRow.governance) ? templateRow.governance : {};
    const resource = storedTemplate.resource
      ? requiredGeneratedResourceRecord(storedTemplate.resource, "snapshot_template_resource")
      : undefined;
    const resourceType = requiredResourceType(
      storedTemplate.resourceType ?? resource?.input?.resourceType,
      "snapshot_template_resource_type"
    );
    const subject = requiredResourceSubject(
      storedTemplate.subject ?? resource?.input?.subject,
      "snapshot_template_subject"
    );
    const gradeBand = requiredString(
      storedTemplate.gradeBand ?? resource?.gradeLevel,
      "snapshot_template_grade_band"
    );
    const governanceStatus = requiredEnumValue(
      governance.governanceStatus ?? storedTemplate.governanceStatus,
      templateGovernanceStatuses,
      "snapshot_template_governance_status"
    );

    return {
      ...storedTemplate,
      id: requiredString(
        templateRow.external_key ?? templateRow.id,
        "snapshot_template_external_key"
      ),
      tenantId: tenantExternalKey,
      title: requiredString(templateRow.name, "snapshot_template_title"),
      version: requiredPositiveInteger(
        templateRow.current_version,
        "snapshot_template_version"
      ),
      resourceType,
      subject,
      gradeBand,
      visibility: requiredEnumValue(
        templateRow.visibility,
        templateVisibilities,
        "snapshot_template_visibility"
      ),
      lifecycleStatus: requiredEnumValue(
        templateRow.lifecycle_status,
        templateLifecycleStatuses,
        "snapshot_template_lifecycle_status"
      ),
      governanceStatus,
      approved: templateRow.lifecycle_status === "published",
      sourceApprovalId: optionalString(governance.sourceApprovalId),
      usageCount: optionalNonNegativeNumber(
        storedTemplate.usageCount,
        "snapshot_template_usage_count",
        0
      ),
      tags: optionalStringArray(
        governance.tags ?? storedTemplate.tags,
        "snapshot_template_tags"
      ),
      resource,
      createdAt: requiredIsoTimestamp(templateRow.created_at, "snapshot_template_created_at"),
      createdById: requiredString(templateRow.owner_external_key, "snapshot_template_owner_id"),
      createdByName: requiredString(templateRow.owner_name, "snapshot_template_owner_name")
    };
  });
}

function assignmentResourceTypeFrom(resource: GeneratedResource): ResourceType {
  return requiredResourceType(resource.input.resourceType, "snapshot_assignment_resource_type");
}

function assignmentOrganizationUnitAuthority(row: WorkerSnapshotAssignmentRow): string | undefined {
  if (row.has_organization_unit_reference) {
    return requiredString(
      row.organization_unit_external_key,
      "snapshot_assignment_organization_unit_id"
    );
  }

  return optionalString(row.organization_unit_external_key);
}

function assertAssignmentCreatorAuthority(row: WorkerSnapshotAssignmentRow): void {
  if (!row.has_created_by_reference) {
    return;
  }

  requiredString(row.created_by_external_key, "snapshot_assignment_creator_id");
  requiredString(row.created_by_name, "snapshot_assignment_creator_name");
}

export function snapshotAssignmentsFromRows(input: {
  resources: GeneratedResource[];
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): Assignment[] {
  const resourcesByExternalKey = new Map(input.resources.map((resource) => [resource.id, resource]));

  return input.rows.map((row) => {
    const assignmentRow = row as WorkerSnapshotAssignmentRow;
    const settings = requiredRecord(assignmentRow.settings, "snapshot_assignment_settings");
    const lms = assignmentRow.settings && isRecord(settings.lms) ? settings.lms : {};
    const resourceExternalKey = requiredString(
      assignmentRow.resource_external_key,
      "snapshot_assignment_resource_id"
    );
    const resource = resourcesByExternalKey.get(resourceExternalKey);

    if (!resource) {
      throw new Error("snapshot_assignment_resource_authority_missing");
    }

    assertAssignmentCreatorAuthority(assignmentRow);

    return {
      approvalId: optionalSettingString(settings.approvalId, "snapshot_assignment_approval_id"),
      approvalStatus: settings.approvalStatus === undefined || settings.approvalStatus === null
        ? undefined
        : requiredEnumValue(
            settings.approvalStatus,
            approvalStatuses,
            "snapshot_assignment_approval_status"
          ),
      averageScore: optionalSettingNonNegativeNumber(
        settings.averageScore,
        "snapshot_assignment_average_score"
      ),
      classroomId: requiredString(settings.classroomId, "snapshot_assignment_classroom_id"),
      closedAt: optionalSettingTimestamp(settings.closedAt, "snapshot_assignment_closed_at"),
      deliveredAt: optionalSettingTimestamp(
        settings.deliveredAt,
        "snapshot_assignment_delivered_at"
      ),
      deliveryNote: optionalSettingString(settings.deliveryNote, "snapshot_assignment_delivery_note"),
      deliveryReadiness: requiredDeliveryReadiness(
        settings.deliveryReadiness,
        "snapshot_assignment_delivery_readiness"
      ),
      deliveryStatus: requiredEnumValue(
        assignmentRow.delivery_status,
        assignmentDeliveryStatuses,
        "snapshot_assignment_delivery_status"
      ),
      dueAt: requiredIsoTimestamp(assignmentRow.due_at, "snapshot_assignment_due_at"),
      id: requiredString(
        assignmentRow.external_key ?? assignmentRow.id,
        "snapshot_assignment_external_key"
      ),
      lastReminderAt: optionalSettingTimestamp(
        settings.lastReminderAt,
        "snapshot_assignment_last_reminder_at"
      ),
      lmsExternalUrl: optionalSettingString(lms.externalUrl, "snapshot_assignment_lms_url"),
      lmsIntegrationId: optionalSettingString(
        lms.integrationId,
        "snapshot_assignment_lms_integration_id"
      ),
      lmsName: lms.name === undefined || lms.name === null
        ? undefined
        : requiredEnumValue(lms.name, lmsNames, "snapshot_assignment_lms_name"),
      lmsSyncStatus: lms.status === undefined || lms.status === null
        ? undefined
        : requiredEnumValue(lms.status, lmsSyncStatuses, "snapshot_assignment_lms_status"),
      lmsSyncedAt: optionalSettingTimestamp(
        lms.syncedAt,
        "snapshot_assignment_lms_synced_at"
      ),
      organizationUnitId: assignmentOrganizationUnitAuthority(assignmentRow),
      policyDecisionId: optionalSettingString(
        settings.policyDecisionId,
        "snapshot_assignment_policy_decision_id"
      ),
      resource,
      resourceType: assignmentResourceTypeFrom(resource),
      reviewedCount: optionalSettingNonNegativeNumber(
        settings.reviewedCount,
        "snapshot_assignment_reviewed_count"
      ),
      rubric: optionalAssignmentRubric(settings.rubric, "snapshot_assignment_rubric"),
      sourceTemplateId: optionalSettingString(
        settings.sourceTemplateId,
        "snapshot_assignment_source_template_id"
      ),
      sourceTemplateTitle: optionalSettingString(
        settings.sourceTemplateTitle,
        "snapshot_assignment_source_template_title"
      ),
      sourceTemplateVersion: optionalSettingPositiveInteger(
        settings.sourceTemplateVersion,
        "snapshot_assignment_source_template_version"
      ),
      sourceTemplateVersionId: optionalSettingString(
        settings.sourceTemplateVersionId,
        "snapshot_assignment_source_template_version_id"
      ),
      standardIds: optionalStringArray(settings.standardIds, "snapshot_assignment_standard_ids"),
      status: requiredEnumValue(
        assignmentRow.status,
        assignmentStatuses,
        "snapshot_assignment_status"
      ),
      studentCompletionRate: requiredCompletionRate(
        settings.studentCompletionRate,
        "snapshot_assignment_student_completion_rate"
      ),
      studentVisible: requiredBoolean(
        settings.studentVisible,
        "snapshot_assignment_student_visible"
      ),
      submittedCount: optionalSettingNonNegativeNumber(
        settings.submittedCount,
        "snapshot_assignment_submitted_count"
      ),
      tenantId: input.tenantExternalKey,
      title: requiredString(assignmentRow.title, "snapshot_assignment_title")
    };
  });
}

function reviewerAuthority(input: {
  reviewRequired: boolean;
  row: WorkerSnapshotStudentSubmissionRow;
}): { id?: string; name?: string } {
  const required =
    input.reviewRequired ||
    Boolean(input.row.reviewed_at) ||
    Boolean(input.row.has_reviewer_reference);

  if (!required) {
    return {
      id: optionalString(input.row.reviewed_by_external_key),
      name: optionalString(input.row.reviewed_by_name)
    };
  }

  return {
    id: requiredString(
      input.row.reviewed_by_external_key,
      "snapshot_submission_reviewer_id"
    ),
    name: requiredString(input.row.reviewed_by_name, "snapshot_submission_reviewer_name")
  };
}

export function snapshotStudentSubmissionsFromRows(input: {
  assignments: Assignment[];
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): StudentSubmission[] {
  const assignmentsById = new Map(input.assignments.map((assignment) => [assignment.id, assignment]));

  return input.rows.map((row) => {
    const submissionRow = row as WorkerSnapshotStudentSubmissionRow;
    const response = requiredRecord(submissionRow.response, "snapshot_submission_response");
    const feedback = requiredRecord(submissionRow.feedback, "snapshot_submission_feedback");
    const assignmentSettings = requiredRecord(
      submissionRow.assignment_settings,
      "snapshot_submission_assignment_settings"
    );
    const status = requiredEnumValue(
      submissionRow.status,
      studentSubmissionStatuses,
      "snapshot_submission_status"
    );
    const responseRequired =
      status === "submitted" || status === "reviewed" || status === "returned";
    const reviewRequired = status === "reviewed" || status === "returned";
    const assignmentId = requiredString(
      submissionRow.assignment_external_key,
      "snapshot_submission_assignment_id"
    );
    const assignment = assignmentsById.get(assignmentId);

    if (!assignment) {
      throw new Error("snapshot_submission_assignment_authority_missing");
    }

    const classroomId = requiredString(
      assignmentSettings.classroomId,
      "snapshot_submission_classroom_id"
    );

    if (classroomId !== assignment.classroomId) {
      throw new Error("snapshot_submission_assignment_classroom_authority_mismatch");
    }

    const reviewer = reviewerAuthority({ reviewRequired, row: submissionRow });
    const reviewedAt = conditionalTimestamp(
      submissionRow.reviewed_at,
      "snapshot_submission_reviewed_at",
      reviewRequired
    );
    const score = conditionalRecordNonNegativeNumber(
      feedback,
      "score",
      "snapshot_submission_score",
      reviewRequired
    );
    const maxScore = conditionalRecordPositiveNumber(
      feedback,
      "maxScore",
      "snapshot_submission_max_score",
      reviewRequired
    ) ?? 0;

    if (reviewRequired && score !== undefined && score > maxScore) {
      throw new Error("snapshot_submission_score_authority_invalid");
    }

    return {
      assignmentId,
      classroomId,
      feedback: conditionalRecordText(
        feedback,
        "feedback",
        "snapshot_submission_feedback_text",
        status === "returned"
      ),
      id: requiredString(
        submissionRow.external_key ?? submissionRow.id,
        "snapshot_submission_external_key"
      ),
      masteryBand: feedback.masteryBand === undefined || feedback.masteryBand === null
        ? undefined
        : requiredEnumValue(
            feedback.masteryBand,
            masteryBands,
            "snapshot_submission_mastery_band"
          ),
      maxScore,
      responseText: conditionalRecordText(
        response,
        "responseText",
        "snapshot_submission_response_text",
        responseRequired
      ) ?? "",
      returnedAt: status === "returned" ? reviewedAt : undefined,
      reviewedAt,
      reviewedById: reviewer.id,
      reviewedByName: reviewer.name,
      rubricScores: optionalRubricScores(
        feedback.rubricScores,
        "snapshot_submission_rubric_scores"
      ),
      score,
      status,
      studentId: requiredString(
        submissionRow.student_external_key,
        "snapshot_submission_student_id"
      ),
      studentName: requiredString(submissionRow.student_name, "snapshot_submission_student_name"),
      submittedAt: conditionalTimestamp(
        submissionRow.submitted_at,
        "snapshot_submission_submitted_at",
        responseRequired
      ) ?? requiredIsoTimestamp(submissionRow.created_at, "snapshot_submission_created_at"),
      tenantId: input.tenantExternalKey
    };
  });
}

export function snapshotApprovalsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): ApprovalRequest[] {
  return input.rows.map((row) => {
    const approvalRow = row as WorkerSnapshotOperationalRecordRow;
    const payload = requiredRecord(approvalRow.payload, "snapshot_approval_payload");
    const externalKey = requiredString(
      approvalRow.external_key,
      "snapshot_approval_external_key"
    );
    const id = requiredString(payload.id, "snapshot_approval_id");
    const tenantId = optionalSettingString(payload.tenantId, "snapshot_approval_tenant_id");

    if (id !== externalKey) {
      throw new Error("snapshot_approval_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_approval_tenant_authority_mismatch");
    }

    return {
      id,
      tenantId: input.tenantExternalKey,
      requestType: optionalSettingEnumValue(
        payload.requestType,
        approvalRequestTypes,
        "snapshot_approval_request_type"
      ),
      title: requiredString(payload.title, "snapshot_approval_title"),
      requesterId: optionalSettingString(payload.requesterId, "snapshot_approval_requester_id"),
      requesterName: requiredString(
        payload.requesterName,
        "snapshot_approval_requester_name"
      ),
      resourceType: requiredResourceType(
        payload.resourceType,
        "snapshot_approval_resource_type"
      ),
      subject: requiredResourceSubject(payload.subject, "snapshot_approval_subject"),
      status: requiredEnumValue(payload.status, approvalStatuses, "snapshot_approval_status"),
      submittedAt: requiredIsoTimestamp(
        payload.submittedAt,
        "snapshot_approval_submitted_at"
      ),
      organizationUnitId: optionalSettingString(
        payload.organizationUnitId,
        "snapshot_approval_organization_unit_id"
      ),
      organizationUnitName: optionalSettingString(
        payload.organizationUnitName,
        "snapshot_approval_organization_unit_name"
      ),
      riskFlags: requiredStringArray(payload.riskFlags, "snapshot_approval_risk_flags"),
      resource: payload.resource === undefined || payload.resource === null
        ? undefined
        : requiredGeneratedResourceRecord(payload.resource, "snapshot_approval_resource"),
      reviewerNote: optionalSettingString(payload.reviewerNote, "snapshot_approval_reviewer_note"),
      templateId: optionalSettingString(payload.templateId, "snapshot_approval_template_id"),
      templateTitle: optionalSettingString(
        payload.templateTitle,
        "snapshot_approval_template_title"
      ),
      templateVersion: optionalSettingPositiveInteger(
        payload.templateVersion,
        "snapshot_approval_template_version"
      ),
      templateVersionId: optionalSettingString(
        payload.templateVersionId,
        "snapshot_approval_template_version_id"
      )
    };
  });
}

export function snapshotAnalyticsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): UsageAnalytics {
  if (input.rows.length !== 1) {
    throw new Error("snapshot_analytics_singleton_authority_missing");
  }

  const row = input.rows[0] as WorkerSnapshotOperationalRecordRow;
  const payload = requiredRecord(row.payload, "snapshot_analytics_payload");
  const tenantId = optionalSettingString(payload.tenantId, "snapshot_analytics_tenant_id");

  if (row.external_key !== "analytics_snapshot") {
    throw new Error("snapshot_analytics_external_key_authority_mismatch");
  }

  if (tenantId && tenantId !== input.tenantExternalKey) {
    throw new Error("snapshot_analytics_tenant_authority_mismatch");
  }

  return {
    activeStudents: requiredNonNegativeInteger(
      payload.activeStudents,
      "snapshot_analytics_active_students"
    ),
    activeTeachers: requiredNonNegativeInteger(
      payload.activeTeachers,
      "snapshot_analytics_active_teachers"
    ),
    approvalQueueCount: requiredNonNegativeInteger(
      payload.approvalQueueCount,
      "snapshot_analytics_approval_queue_count"
    ),
    averageGenerationSeconds: requiredNonNegativeNumber(
      payload.averageGenerationSeconds,
      "snapshot_analytics_average_generation_seconds"
    ),
    byResourceType: requiredRecordArray(
      payload.byResourceType,
      "snapshot_analytics_by_resource_type"
    ).map((item) => ({
      count: requiredNonNegativeInteger(item.count, "snapshot_analytics_resource_type_count"),
      resourceType: requiredResourceType(
        item.resourceType,
        "snapshot_analytics_resource_type"
      )
    })),
    pdfExportsThisMonth: requiredNonNegativeInteger(
      payload.pdfExportsThisMonth,
      "snapshot_analytics_pdf_exports_this_month"
    ),
    resourcesGeneratedThisMonth: requiredNonNegativeInteger(
      payload.resourcesGeneratedThisMonth,
      "snapshot_analytics_resources_generated_this_month"
    )
  };
}

export function snapshotCurriculumStandardsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): CurriculumStandard[] {
  if (!input.rows.length) {
    throw new Error("snapshot_curriculum_standard_collection_authority_missing");
  }

  return input.rows.map((row) => {
    const standardRow = row as WorkerSnapshotOperationalRecordRow;
    const payload = requiredRecord(
      standardRow.payload,
      "snapshot_curriculum_standard_payload"
    );
    const externalKey = requiredString(
      standardRow.external_key,
      "snapshot_curriculum_standard_external_key"
    );
    const id = requiredString(payload.id ?? externalKey, "snapshot_curriculum_standard_id");
    const tenantId = optionalSettingString(
      payload.tenantId,
      "snapshot_curriculum_standard_tenant_id"
    );

    if (id !== externalKey) {
      throw new Error("snapshot_curriculum_standard_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_curriculum_standard_tenant_authority_mismatch");
    }

    return {
      code: requiredString(payload.code, "snapshot_curriculum_standard_code"),
      description: requiredString(
        payload.description,
        "snapshot_curriculum_standard_description"
      ),
      gradeBand: requiredString(
        payload.gradeBand,
        "snapshot_curriculum_standard_grade_band"
      ),
      id,
      strand: optionalSettingString(
        payload.strand,
        "snapshot_curriculum_standard_strand"
      ),
      subject: requiredResourceSubject(
        payload.subject,
        "snapshot_curriculum_standard_subject"
      ),
      tenantId: input.tenantExternalKey
    };
  });
}

export function snapshotLmsSyncRunsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): LmsSyncRun[] {
  return input.rows.map((row) => {
    const lmsRow = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
      updated_at?: unknown;
    };
    const payload = requiredRecord(lmsRow.payload, "snapshot_lms_sync_run_payload");
    const externalKey = requiredString(
      lmsRow.external_key,
      "snapshot_lms_sync_run_external_key"
    );
    const id = requiredString(payload.id, "snapshot_lms_sync_run_id");
    const tenantId = optionalSettingString(payload.tenantId, "snapshot_lms_sync_run_tenant_id");

    if (id !== externalKey) {
      throw new Error("snapshot_lms_sync_run_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_lms_sync_run_tenant_authority_mismatch");
    }

    const status = requiredEnumValue(
      payload.status,
      lmsSyncRunStatuses,
      "snapshot_lms_sync_run_status"
    );
    const rowStatus = optionalSettingEnumValue(
      lmsRow.status,
      lmsSyncRunStatuses,
      "snapshot_lms_sync_run_row_status"
    );

    if (rowStatus && rowStatus !== status) {
      throw new Error("snapshot_lms_sync_run_status_authority_mismatch");
    }

    const assignmentTitle = requiredString(
      payload.assignmentTitle,
      "snapshot_lms_sync_run_assignment_title"
    );
    const rowTitle = optionalSettingString(lmsRow.title, "snapshot_lms_sync_run_row_title");

    if (rowTitle && rowTitle !== assignmentTitle) {
      throw new Error("snapshot_lms_sync_run_title_authority_mismatch");
    }

    const attempt = requiredPositiveInteger(payload.attempt, "snapshot_lms_sync_run_attempt");
    const maxAttempts = requiredPositiveInteger(
      payload.maxAttempts,
      "snapshot_lms_sync_run_max_attempts"
    );

    if (attempt > maxAttempts) {
      throw new Error("snapshot_lms_sync_run_attempt_authority_invalid");
    }

    const queuedAt = requiredIsoTimestamp(payload.queuedAt, "snapshot_lms_sync_run_queued_at");
    const startedAt = optionalSettingTimestamp(
      payload.startedAt,
      "snapshot_lms_sync_run_started_at"
    );
    const completedAt = optionalSettingTimestamp(
      payload.completedAt,
      "snapshot_lms_sync_run_completed_at"
    );
    const nextRetryAt = optionalSettingTimestamp(
      payload.nextRetryAt,
      "snapshot_lms_sync_run_next_retry_at"
    );
    const errorMessage = optionalSettingString(
      payload.errorMessage,
      "snapshot_lms_sync_run_error_message"
    );
    const externalUrl = optionalSettingString(
      payload.externalUrl,
      "snapshot_lms_sync_run_external_url"
    );

    if (externalUrl) {
      try {
        if (new URL(externalUrl).protocol !== "https:") {
          throw new Error("snapshot_lms_sync_run_external_url_authority_invalid");
        }
      } catch {
        throw new Error("snapshot_lms_sync_run_external_url_authority_invalid");
      }
    }

    if (
      (startedAt && Date.parse(startedAt) < Date.parse(queuedAt)) ||
      (completedAt && Date.parse(completedAt) < Date.parse(startedAt ?? queuedAt)) ||
      (nextRetryAt && Date.parse(nextRetryAt) < Date.parse(completedAt ?? startedAt ?? queuedAt))
    ) {
      throw new Error("snapshot_lms_sync_run_temporal_authority_invalid");
    }

    if (
      (status === "queued" && (startedAt || completedAt || nextRetryAt || errorMessage)) ||
      (status === "synced" && !completedAt) ||
      (status === "failed" && !errorMessage) ||
      (status === "retrying" && (!errorMessage || !nextRetryAt))
    ) {
      throw new Error("snapshot_lms_sync_run_lifecycle_authority_invalid");
    }

    const triggeredById = optionalSettingString(
      payload.triggeredById,
      "snapshot_lms_sync_run_triggered_by_id"
    );
    const triggeredByName = optionalSettingString(
      payload.triggeredByName,
      "snapshot_lms_sync_run_triggered_by_name"
    );

    if ((triggeredById && !triggeredByName) || (!triggeredById && triggeredByName)) {
      throw new Error("snapshot_lms_sync_run_triggered_by_authority_invalid");
    }

    return {
      assignmentId: requiredString(
        payload.assignmentId,
        "snapshot_lms_sync_run_assignment_id"
      ),
      assignmentTitle,
      attempt,
      classroomId: optionalSettingString(
        payload.classroomId,
        "snapshot_lms_sync_run_classroom_id"
      ),
      classroomName: optionalSettingString(
        payload.classroomName,
        "snapshot_lms_sync_run_classroom_name"
      ),
      completedAt,
      errorMessage,
      externalUrl,
      id,
      integrationId: requiredString(
        payload.integrationId,
        "snapshot_lms_sync_run_integration_id"
      ),
      integrationName: requiredEnumValue(
        payload.integrationName,
        lmsNames,
        "snapshot_lms_sync_run_integration_name"
      ),
      maxAttempts,
      nextRetryAt,
      queuedAt,
      startedAt,
      status,
      tenantId: input.tenantExternalKey,
      triggeredById,
      triggeredByName
    };
  });
}

export function snapshotSsoClaimMappingsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SsoClaimMapping[] {
  return input.rows.map((row) => {
    const mappingRow = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      updated_at?: unknown;
    };
    const payload = requiredRecord(mappingRow.payload, "snapshot_sso_claim_mapping_payload");
    const externalKey = requiredString(
      mappingRow.external_key,
      "snapshot_sso_claim_mapping_external_key"
    );
    const id = requiredString(payload.id, "snapshot_sso_claim_mapping_id");
    const tenantId = optionalSettingString(
      payload.tenantId,
      "snapshot_sso_claim_mapping_tenant_id"
    );

    if (id !== externalKey) {
      throw new Error("snapshot_sso_claim_mapping_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_sso_claim_mapping_tenant_authority_mismatch");
    }

    const status = requiredEnumValue(
      payload.status,
      ssoClaimMappingStatuses,
      "snapshot_sso_claim_mapping_status"
    );
    const rowStatus = optionalSettingEnumValue(
      mappingRow.status,
      ssoClaimMappingStatuses,
      "snapshot_sso_claim_mapping_row_status"
    );

    if (rowStatus && rowStatus !== status) {
      throw new Error("snapshot_sso_claim_mapping_status_authority_mismatch");
    }

    const matchType = requiredEnumValue(
      payload.matchType,
      ssoClaimMatchTypes,
      "snapshot_sso_claim_mapping_match_type"
    );
    const claimKey = optionalSettingString(
      payload.claimKey,
      "snapshot_sso_claim_mapping_claim_key"
    );

    if (matchType === "claim" && !claimKey) {
      throw new Error("snapshot_sso_claim_mapping_claim_key_authority_missing");
    }

    const assignedRoles = requiredRoleArray(
      payload.assignedRoles,
      "snapshot_sso_claim_mapping_assigned"
    );

    if (new Set(assignedRoles).size !== assignedRoles.length) {
      throw new Error("snapshot_sso_claim_mapping_roles_authority_invalid");
    }

    const createdAt = requiredIsoTimestamp(
      payload.createdAt,
      "snapshot_sso_claim_mapping_created_at"
    );
    const updatedAt = requiredIsoTimestamp(
      payload.updatedAt,
      "snapshot_sso_claim_mapping_updated_at"
    );

    if (Date.parse(updatedAt) < Date.parse(createdAt)) {
      throw new Error("snapshot_sso_claim_mapping_temporal_authority_invalid");
    }

    const organizationUnitId = optionalSettingString(
      payload.organizationUnitId,
      "snapshot_sso_claim_mapping_organization_unit_id"
    );
    const organizationUnitName = optionalSettingString(
      payload.organizationUnitName,
      "snapshot_sso_claim_mapping_organization_unit_name"
    );

    if ((organizationUnitId && !organizationUnitName) || (!organizationUnitId && organizationUnitName)) {
      throw new Error("snapshot_sso_claim_mapping_organization_unit_authority_invalid");
    }

    const allowStudentAccess =
      payload.allowStudentAccess === undefined ||
      payload.allowStudentAccess === null ||
      payload.allowStudentAccess === ""
        ? undefined
        : requiredBoolean(
            payload.allowStudentAccess,
            "snapshot_sso_claim_mapping_allow_student_access"
          );

    return {
      allowStudentAccess,
      assignedRoles,
      claimKey,
      createdAt,
      id,
      matchType,
      matchValue: requiredString(payload.matchValue, "snapshot_sso_claim_mapping_match_value"),
      organizationUnitId,
      organizationUnitName,
      status,
      tenantId: input.tenantExternalKey,
      updatedAt,
      updatedByName: requiredString(
        payload.updatedByName,
        "snapshot_sso_claim_mapping_updated_by_name"
      )
    };
  });
}

type SnapshotIdpDirectoryCollections = Pick<
  WorkerSnapshotCoreAuthority<SnapshotReadModelSessionAuthority>,
  "idpDirectoryEventQueue" | "idpDirectorySyncJobs" | "idpDirectorySyncRuns"
>;

const idpDirectoryForbiddenJobSecretFields = new Set([
  "webhookSecret",
  "webhookSecretHash",
  "webhookSecretPreview"
]);

function assertNoIdpDirectoryJobSecretFields(payload: Record<string, unknown>): void {
  for (const field of idpDirectoryForbiddenJobSecretFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      throw new Error("snapshot_idp_directory_sync_job_secret_authority_invalid");
    }
  }
}

function snapshotSsoClaimValueFrom(value: unknown, authorityName: string): SsoClaimValue {
  if (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return value;
  }

  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value;
  }

  throw new Error(`${authorityName}_authority_invalid`);
}

function optionalSsoClaimsRecord(
  value: unknown,
  authorityName: string
): Record<string, SsoClaimValue> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const claims = requiredRecord(value, authorityName);

  return Object.fromEntries(
    Object.entries(claims).map(([key, claimValue]) => [
      key,
      snapshotSsoClaimValueFrom(claimValue, `${authorityName}_${key}`)
    ])
  );
}

function snapshotIdpDirectoryUsersFromValue(
  value: unknown,
  authorityName: string
): IdpDirectoryUserRow[] {
  return requiredRecordArray(value, authorityName).map((user, index) => ({
    claims: optionalSsoClaimsRecord(user.claims, `${authorityName}_${index}_claims`),
    email: requiredString(user.email, `${authorityName}_${index}_email`),
    externalId: optionalSettingString(user.externalId, `${authorityName}_${index}_external_id`),
    groups: optionalUniqueStringArray(user.groups, `${authorityName}_${index}_groups`),
    name: optionalSettingString(user.name, `${authorityName}_${index}_name`),
    organizationUnitId: optionalSettingString(
      user.organizationUnitId,
      `${authorityName}_${index}_organization_unit_id`
    ),
    status: requiredEnumValue(
      user.status,
      idpDirectoryUserStatuses,
      `${authorityName}_${index}_status`
    )
  }));
}

function snapshotIdpDirectorySummaryFromPayload(
  value: unknown,
  authorityName: string
): IdentityProviderDirectorySyncRun["summary"] {
  const summary = requiredRecord(value, authorityName);

  return {
    errors: requiredNonNegativeInteger(summary.errors, `${authorityName}_errors`),
    sessionsToRevoke: requiredNonNegativeInteger(
      summary.sessionsToRevoke,
      `${authorityName}_sessions_to_revoke`
    ),
    skipped: requiredNonNegativeInteger(summary.skipped, `${authorityName}_skipped`),
    staffToCreate: requiredNonNegativeInteger(
      summary.staffToCreate,
      `${authorityName}_staff_to_create`
    ),
    staffToDeprovision: requiredNonNegativeInteger(
      summary.staffToDeprovision,
      `${authorityName}_staff_to_deprovision`
    ),
    staffToUpdate: requiredNonNegativeInteger(
      summary.staffToUpdate,
      `${authorityName}_staff_to_update`
    ),
    usersSeen: requiredNonNegativeInteger(summary.usersSeen, `${authorityName}_users_seen`),
    warnings: requiredNonNegativeInteger(summary.warnings, `${authorityName}_warnings`)
  };
}

function snapshotIdpDirectoryIssuesFromPayload(
  value: unknown,
  authorityName: string
): IdentityProviderDirectorySyncIssue[] {
  return requiredRecordArray(value, authorityName).map((issue, index) => ({
    email: optionalSettingString(issue.email, `${authorityName}_${index}_email`),
    level: requiredEnumValue(
      issue.level,
      rosterImportIssueLevels,
      `${authorityName}_${index}_level`
    ),
    message: requiredString(issue.message, `${authorityName}_${index}_message`),
    rowIndex: requiredNonNegativeInteger(issue.rowIndex, `${authorityName}_${index}_row_index`)
  }));
}

function snapshotOperationalPayloadIdentity(input: {
  authorityName: string;
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): string {
  const externalKey = requiredString(input.row.external_key, `${input.authorityName}_external_key`);
  const id = requiredString(input.payload.id, `${input.authorityName}_id`);
  const tenantId = optionalSettingString(input.payload.tenantId, `${input.authorityName}_tenant_id`);

  if (id !== externalKey) {
    throw new Error(`${input.authorityName}_external_key_authority_mismatch`);
  }

  if (tenantId && tenantId !== input.tenantExternalKey) {
    throw new Error(`${input.authorityName}_tenant_authority_mismatch`);
  }

  return id;
}

function snapshotIdpDirectorySyncJobFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): IdentityProviderDirectorySyncJob {
  assertNoIdpDirectoryJobSecretFields(input.payload);

  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_idp_directory_sync_job",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    rosterSyncJobStatuses,
    "snapshot_idp_directory_sync_job_status"
  );
  const rowStatus = optionalSettingEnumValue(
    input.row.status,
    rosterSyncJobStatuses,
    "snapshot_idp_directory_sync_job_row_status"
  );

  if (rowStatus && rowStatus !== status) {
    throw new Error("snapshot_idp_directory_sync_job_status_authority_mismatch");
  }

  const nextRunAt = optionalSettingTimestamp(
    input.payload.nextRunAt,
    "snapshot_idp_directory_sync_job_next_run_at"
  );
  const lastRunAt = optionalSettingTimestamp(
    input.payload.lastRunAt,
    "snapshot_idp_directory_sync_job_last_run_at"
  );

  return {
    adapter: requiredEnumValue(
      input.payload.adapter,
      idpDirectoryAdapters,
      "snapshot_idp_directory_sync_job_adapter"
    ),
    deprovisionMissingUsers: requiredBoolean(
      input.payload.deprovisionMissingUsers,
      "snapshot_idp_directory_sync_job_deprovision_missing_users"
    ),
    enabled: requiredBoolean(input.payload.enabled, "snapshot_idp_directory_sync_job_enabled"),
    frequency: requiredEnumValue(
      input.payload.frequency,
      rosterSyncFrequencies,
      "snapshot_idp_directory_sync_job_frequency"
    ),
    id,
    lastRunAt,
    lastRunStatus: optionalSettingEnumValue(
      input.payload.lastRunStatus,
      rosterSyncRunStatuses,
      "snapshot_idp_directory_sync_job_last_run_status"
    ),
    mode: requiredEnumValue(
      input.payload.mode,
      rosterImportModes,
      "snapshot_idp_directory_sync_job_mode"
    ),
    nextRunAt,
    providerName: requiredString(
      input.payload.providerName,
      "snapshot_idp_directory_sync_job_provider_name"
    ),
    sampleUsers: snapshotIdpDirectoryUsersFromValue(
      input.payload.sampleUsers,
      "snapshot_idp_directory_sync_job_sample_users"
    ),
    status,
    tenantId: input.tenantExternalKey,
    updatedAt: requiredIsoTimestamp(
      input.payload.updatedAt,
      "snapshot_idp_directory_sync_job_updated_at"
    ),
    webhookEnabled: requiredBoolean(
      input.payload.webhookEnabled,
      "snapshot_idp_directory_sync_job_webhook_enabled"
    ),
    webhookSecretConfigured: requiredBoolean(
      input.payload.webhookSecretConfigured,
      "snapshot_idp_directory_sync_job_webhook_secret_configured"
    )
  };
}

function snapshotIdpDirectorySyncRunFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): IdentityProviderDirectorySyncRun {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_idp_directory_sync_run",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    rosterSyncRunStatuses,
    "snapshot_idp_directory_sync_run_status"
  );
  const rowStatus = optionalSettingEnumValue(
    input.row.status,
    rosterSyncRunStatuses,
    "snapshot_idp_directory_sync_run_row_status"
  );

  if (rowStatus && rowStatus !== status) {
    throw new Error("snapshot_idp_directory_sync_run_status_authority_mismatch");
  }

  const mode = requiredEnumValue(
    input.payload.mode,
    rosterImportModes,
    "snapshot_idp_directory_sync_run_mode"
  );
  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_idp_directory_sync_run_created_at"
  );
  const appliedAt = optionalSettingTimestamp(
    input.payload.appliedAt,
    "snapshot_idp_directory_sync_run_applied_at"
  );

  if (appliedAt && Date.parse(appliedAt) < Date.parse(createdAt)) {
    throw new Error("snapshot_idp_directory_sync_run_temporal_authority_invalid");
  }

  if (mode === "apply" && status === "completed" && !appliedAt) {
    throw new Error("snapshot_idp_directory_sync_run_lifecycle_authority_invalid");
  }

  return {
    appliedAt,
    createdAt,
    id,
    issues: snapshotIdpDirectoryIssuesFromPayload(
      input.payload.issues,
      "snapshot_idp_directory_sync_run_issues"
    ),
    jobId: optionalSettingString(input.payload.jobId, "snapshot_idp_directory_sync_run_job_id"),
    mode,
    providerName: requiredString(
      input.payload.providerName,
      "snapshot_idp_directory_sync_run_provider_name"
    ),
    requestedById: requiredString(
      input.payload.requestedById,
      "snapshot_idp_directory_sync_run_requested_by_id"
    ),
    requestedByName: requiredString(
      input.payload.requestedByName,
      "snapshot_idp_directory_sync_run_requested_by_name"
    ),
    status,
    summary: snapshotIdpDirectorySummaryFromPayload(
      input.payload.summary,
      "snapshot_idp_directory_sync_run_summary"
    ),
    tenantId: input.tenantExternalKey,
    trigger: optionalSettingEnumValue(
      input.payload.trigger,
      idpDirectorySyncTriggers,
      "snapshot_idp_directory_sync_run_trigger"
    )
  };
}

function snapshotIdpDirectoryEventFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): IdentityProviderDirectoryEventQueueItem {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_idp_directory_event",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    idpDirectoryEventStatuses,
    "snapshot_idp_directory_event_status"
  );
  const rowStatus = optionalSettingEnumValue(
    input.row.status,
    idpDirectoryEventStatuses,
    "snapshot_idp_directory_event_row_status"
  );

  if (rowStatus && rowStatus !== status) {
    throw new Error("snapshot_idp_directory_event_status_authority_mismatch");
  }

  const users = snapshotIdpDirectoryUsersFromValue(
    input.payload.users,
    "snapshot_idp_directory_event_users"
  );
  const userCount = requiredNonNegativeInteger(
    input.payload.userCount,
    "snapshot_idp_directory_event_user_count"
  );

  if (userCount !== users.length) {
    throw new Error("snapshot_idp_directory_event_user_count_authority_mismatch");
  }

  const attempts = requiredNonNegativeInteger(
    input.payload.attempts,
    "snapshot_idp_directory_event_attempts"
  );
  const maxAttempts = requiredPositiveInteger(
    input.payload.maxAttempts,
    "snapshot_idp_directory_event_max_attempts"
  );

  if (attempts > maxAttempts) {
    throw new Error("snapshot_idp_directory_event_attempt_authority_invalid");
  }

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_idp_directory_event_created_at"
  );
  const updatedAt = requiredIsoTimestamp(
    input.payload.updatedAt,
    "snapshot_idp_directory_event_updated_at"
  );
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_idp_directory_event_completed_at"
  );
  const deadLetteredAt = optionalSettingTimestamp(
    input.payload.deadLetteredAt,
    "snapshot_idp_directory_event_dead_lettered_at"
  );
  const nextAttemptAt = optionalSettingTimestamp(
    input.payload.nextAttemptAt,
    "snapshot_idp_directory_event_next_attempt_at"
  );
  const lastError = optionalSettingString(
    input.payload.lastError,
    "snapshot_idp_directory_event_last_error"
  );
  const syncRunId = optionalSettingString(
    input.payload.syncRunId,
    "snapshot_idp_directory_event_sync_run_id"
  );

  if (
    Date.parse(updatedAt) < Date.parse(createdAt) ||
    (completedAt && Date.parse(completedAt) < Date.parse(createdAt)) ||
    (deadLetteredAt && Date.parse(deadLetteredAt) < Date.parse(createdAt))
  ) {
    throw new Error("snapshot_idp_directory_event_temporal_authority_invalid");
  }

  if (
    (status === "completed" && (!completedAt || !syncRunId)) ||
    (status === "retrying" && (!lastError || !nextAttemptAt)) ||
    (status === "dead_letter" && (!lastError || !deadLetteredAt))
  ) {
    throw new Error("snapshot_idp_directory_event_lifecycle_authority_invalid");
  }

  return {
    adapter: requiredEnumValue(
      input.payload.adapter,
      idpDirectoryAdapters,
      "snapshot_idp_directory_event_adapter"
    ),
    attempts,
    completedAt,
    createdAt,
    deadLetteredAt,
    deprovisionMissingUsers: requiredBoolean(
      input.payload.deprovisionMissingUsers,
      "snapshot_idp_directory_event_deprovision_missing_users"
    ),
    id,
    jobId: requiredString(input.payload.jobId, "snapshot_idp_directory_event_job_id"),
    lastError,
    maxAttempts,
    mode: requiredEnumValue(
      input.payload.mode,
      rosterImportModes,
      "snapshot_idp_directory_event_mode"
    ),
    nextAttemptAt,
    payloadHash: requiredString(
      input.payload.payloadHash,
      "snapshot_idp_directory_event_payload_hash"
    ),
    providerName: requiredString(
      input.payload.providerName,
      "snapshot_idp_directory_event_provider_name"
    ),
    status,
    syncRunId,
    tenantId: input.tenantExternalKey,
    trigger: requiredEnumValue(
      input.payload.trigger,
      idpDirectorySyncTriggers,
      "snapshot_idp_directory_event_trigger"
    ),
    updatedAt,
    userCount,
    users,
    webhookReplayKey: optionalSettingString(
      input.payload.webhookReplayKey,
      "snapshot_idp_directory_event_webhook_replay_key"
    ),
    webhookTimestamp: optionalSettingTimestamp(
      input.payload.webhookTimestamp,
      "snapshot_idp_directory_event_webhook_timestamp"
    )
  };
}

export function snapshotIdpDirectoryCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotIdpDirectoryCollections {
  const collections: SnapshotIdpDirectoryCollections = {
    idpDirectoryEventQueue: [],
    idpDirectorySyncJobs: [],
    idpDirectorySyncRuns: []
  };

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_idp_directory_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotIdpDirectoryOperationalRecordTypeSet,
      "snapshot_idp_directory_record_type"
    );

    if (recordType === "idp_directory_sync_job") {
      collections.idpDirectorySyncJobs.push(
        snapshotIdpDirectorySyncJobFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "idp_directory_sync_run") {
      collections.idpDirectorySyncRuns.push(
        snapshotIdpDirectorySyncRunFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.idpDirectoryEventQueue.push(
      snapshotIdpDirectoryEventFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  return collections;
}

type SnapshotOperationsEvidenceCollections = {
  continuityBackups: EnterpriseContinuityBackupRun[];
  restoreDrills: EnterpriseRestoreDrill[];
  serviceHealthChecks: EnterpriseServiceHealthCheck[];
};

function assertSnapshotRowStatusMatches<T extends string>(input: {
  authorityName: string;
  payloadStatus: T;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  statuses: Set<T>;
}): void {
  const rowStatus = optionalSettingEnumValue(
    input.row.status,
    input.statuses,
    `${input.authorityName}_row_status`
  );

  if (rowStatus && rowStatus !== input.payloadStatus) {
    throw new Error(`${input.authorityName}_status_authority_mismatch`);
  }
}

type SnapshotRosterCollections = Pick<
  WorkerSnapshotCoreAuthority<SnapshotReadModelSessionAuthority>,
  "rosterImportIssueQueue" | "rosterImportRuns" | "rosterSyncJobs" | "rosterSyncRuns"
>;

const rosterSecretPayloadKeys = new Set([
  "accesstoken",
  "apikey",
  "clientsecret",
  "password",
  "privatekey",
  "refreshtoken",
  "secret",
  "token",
  "webhooksecret"
]);

function assertNoRosterSecretPayloadFields(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach((item) => assertNoRosterSecretPayloadFields(item));
    return;
  }

  if (!value || typeof value !== "object") {
    return;
  }

  for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");

    if (
      rosterSecretPayloadKeys.has(normalizedKey) &&
      nestedValue !== undefined &&
      nestedValue !== null &&
      nestedValue !== ""
    ) {
      throw new Error("snapshot_roster_payload_secret_authority_invalid");
    }

    assertNoRosterSecretPayloadFields(nestedValue);
  }
}

function optionalRecordArray(value: unknown, authorityName: string): Record<string, unknown>[] {
  if (value === undefined || value === null) {
    return [];
  }

  return requiredRecordArray(value, authorityName);
}

function snapshotRosterImportSummaryFromPayload(
  value: unknown,
  authorityName: string
): RosterImportSummary {
  const summary = requiredRecord(value, authorityName);

  return {
    classroomsSkipped: requiredNonNegativeInteger(
      summary.classroomsSkipped,
      `${authorityName}_classrooms_skipped`
    ),
    classroomsToCreate: requiredNonNegativeInteger(
      summary.classroomsToCreate,
      `${authorityName}_classrooms_to_create`
    ),
    conflicts: requiredNonNegativeInteger(summary.conflicts, `${authorityName}_conflicts`),
    errors: requiredNonNegativeInteger(summary.errors, `${authorityName}_errors`),
    studentsSkipped: requiredNonNegativeInteger(
      summary.studentsSkipped,
      `${authorityName}_students_skipped`
    ),
    studentsToCreate: requiredNonNegativeInteger(
      summary.studentsToCreate,
      `${authorityName}_students_to_create`
    ),
    teachersSkipped: requiredNonNegativeInteger(
      summary.teachersSkipped,
      `${authorityName}_teachers_skipped`
    ),
    teachersToCreate: requiredNonNegativeInteger(
      summary.teachersToCreate,
      `${authorityName}_teachers_to_create`
    ),
    warnings: requiredNonNegativeInteger(summary.warnings, `${authorityName}_warnings`)
  };
}

function snapshotRosterImportIssueFromPayload(
  value: unknown,
  authorityName: string
): RosterImportIssue {
  const issue = requiredRecord(value, authorityName);

  return {
    field: optionalSettingString(issue.field, `${authorityName}_field`),
    level: requiredEnumValue(issue.level, rosterImportIssueLevels, `${authorityName}_level`),
    message: requiredString(issue.message, `${authorityName}_message`),
    rowIndex: requiredNonNegativeInteger(issue.rowIndex, `${authorityName}_row_index`),
    rowType: requiredEnumValue(issue.rowType, rosterImportRowTypes, `${authorityName}_row_type`)
  };
}

function assertRosterSummaryMatchesIssues(input: {
  issues: RosterImportIssue[];
  summary: RosterImportSummary;
}): void {
  const warnings = input.issues.filter((issue) => issue.level === "warning").length;
  const errors = input.issues.filter((issue) => issue.level === "error").length;

  if (input.summary.warnings !== warnings || input.summary.errors !== errors) {
    throw new Error("snapshot_roster_import_run_summary_authority_mismatch");
  }
}

function snapshotRosterImportTeacherRowsFromValue(
  value: unknown,
  authorityName: string
): RosterImportTeacherRow[] {
  return optionalRecordArray(value, authorityName).map((teacher, index) => {
    const email = requiredString(teacher.email, `${authorityName}_${index}_email`).toLowerCase();

    if (!email.includes("@")) {
      throw new Error(`${authorityName}_${index}_email_authority_invalid`);
    }

    return {
      email,
      name: requiredString(teacher.name, `${authorityName}_${index}_name`),
      organizationUnitId: optionalSettingString(
        teacher.organizationUnitId,
        `${authorityName}_${index}_organization_unit_id`
      ),
      roles:
        teacher.roles === undefined || teacher.roles === null
          ? undefined
          : requiredRoleArray(teacher.roles, `${authorityName}_${index}`)
    };
  });
}

function snapshotRosterImportClassroomRowsFromValue(
  value: unknown,
  authorityName: string
): RosterImportClassroomRow[] {
  return optionalRecordArray(value, authorityName).map((classroom, index) => {
    const teacherId = optionalSettingString(
      classroom.teacherId,
      `${authorityName}_${index}_teacher_id`
    );
    const teacherEmail = optionalSettingString(
      classroom.teacherEmail,
      `${authorityName}_${index}_teacher_email`
    );
    const subjectFocus = requiredSubjectArray(
      classroom.subjectFocus,
      `${authorityName}_${index}_subject_focus`
    );

    if (!subjectFocus.length) {
      throw new Error(`${authorityName}_${index}_subject_focus_authority_invalid`);
    }

    if (teacherEmail && !teacherEmail.includes("@")) {
      throw new Error(`${authorityName}_${index}_teacher_email_authority_invalid`);
    }

    return {
      gradeLevel: requiredString(classroom.gradeLevel, `${authorityName}_${index}_grade_level`),
      name: requiredString(classroom.name, `${authorityName}_${index}_name`),
      organizationUnitId: optionalSettingString(
        classroom.organizationUnitId,
        `${authorityName}_${index}_organization_unit_id`
      ),
      studentCount: optionalSettingNonNegativeInteger(
        classroom.studentCount,
        `${authorityName}_${index}_student_count`
      ),
      subjectFocus,
      teacherEmail,
      teacherId
    };
  });
}

function snapshotRosterImportStudentRowsFromValue(
  value: unknown,
  authorityName: string
): RosterImportStudentRow[] {
  return optionalRecordArray(value, authorityName).map((student, index) => {
    const classroomId = optionalSettingString(
      student.classroomId,
      `${authorityName}_${index}_classroom_id`
    );
    const classroomName = optionalSettingString(
      student.classroomName,
      `${authorityName}_${index}_classroom_name`
    );

    if (!classroomId && !classroomName) {
      throw new Error(`${authorityName}_${index}_classroom_authority_missing`);
    }

    return {
      classroomId,
      classroomName,
      gradeLevel: requiredString(student.gradeLevel, `${authorityName}_${index}_grade_level`),
      name: requiredString(student.name, `${authorityName}_${index}_name`),
      organizationUnitId: optionalSettingString(
        student.organizationUnitId,
        `${authorityName}_${index}_organization_unit_id`
      )
    };
  });
}

function snapshotRosterImportSamplePayloadFromPayload(
  value: unknown,
  authorityName: string
): Omit<RunRosterImportInput, "mode" | "source"> {
  const payload = requiredRecord(value, authorityName);
  const teachers = snapshotRosterImportTeacherRowsFromValue(
    payload.teachers,
    `${authorityName}_teachers`
  );
  const classrooms = snapshotRosterImportClassroomRowsFromValue(
    payload.classrooms,
    `${authorityName}_classrooms`
  );
  const students = snapshotRosterImportStudentRowsFromValue(
    payload.students,
    `${authorityName}_students`
  );

  return {
    classrooms,
    idempotencyKey: optionalSettingString(payload.idempotencyKey, `${authorityName}_idempotency_key`),
    students,
    teachers
  };
}

function snapshotRosterImportRunFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): RosterImportRun {
  assertNoRosterSecretPayloadFields(input.payload);

  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_roster_import_run",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    new Set<RosterImportRun["status"]>(["applied", "blocked", "validated"]),
    "snapshot_roster_import_run_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_roster_import_run",
    payloadStatus: status,
    row: input.row,
    statuses: new Set<RosterImportRun["status"]>(["applied", "blocked", "validated"])
  });

  const mode = requiredEnumValue(
    input.payload.mode,
    rosterImportModes,
    "snapshot_roster_import_run_mode"
  );
  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_roster_import_run_created_at"
  );
  const appliedAt = optionalSettingTimestamp(
    input.payload.appliedAt,
    "snapshot_roster_import_run_applied_at"
  );
  const issues = requiredRecordArray(
    input.payload.issues,
    "snapshot_roster_import_run_issues"
  ).map((issue, index) =>
    snapshotRosterImportIssueFromPayload(issue, `snapshot_roster_import_run_issue_${index}`)
  );
  const summary = snapshotRosterImportSummaryFromPayload(
    input.payload.summary,
    "snapshot_roster_import_run_summary"
  );

  assertRosterSummaryMatchesIssues({
    issues,
    summary
  });

  if (
    (appliedAt && Date.parse(appliedAt) < Date.parse(createdAt)) ||
    (status === "applied" && (mode !== "apply" || !appliedAt || summary.errors > 0)) ||
    (status === "validated" && (mode !== "dry_run" || appliedAt || summary.errors > 0)) ||
    (status === "blocked" && (appliedAt || summary.errors === 0))
  ) {
    throw new Error("snapshot_roster_import_run_lifecycle_authority_invalid");
  }

  return {
    appliedAt,
    createdAt,
    id,
    idempotencyKey: optionalSettingString(
      input.payload.idempotencyKey,
      "snapshot_roster_import_run_idempotency_key"
    ),
    idempotentReplayOf: optionalSettingString(
      input.payload.idempotentReplayOf,
      "snapshot_roster_import_run_idempotent_replay_of"
    ),
    issues,
    mode,
    payloadHash: optionalSettingString(
      input.payload.payloadHash,
      "snapshot_roster_import_run_payload_hash"
    ),
    requestedById: requiredString(
      input.payload.requestedById,
      "snapshot_roster_import_run_requested_by_id"
    ),
    requestedByName: requiredString(
      input.payload.requestedByName,
      "snapshot_roster_import_run_requested_by_name"
    ),
    source: requiredEnumValue(
      input.payload.source,
      rosterImportSources,
      "snapshot_roster_import_run_source"
    ),
    status,
    summary,
    tenantId: input.tenantExternalKey
  };
}

function snapshotRosterSyncJobFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): RosterSyncJob {
  assertNoRosterSecretPayloadFields(input.payload);

  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_roster_sync_job",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    rosterSyncJobStatuses,
    "snapshot_roster_sync_job_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_roster_sync_job",
    payloadStatus: status,
    row: input.row,
    statuses: rosterSyncJobStatuses
  });

  const enabled = requiredBoolean(input.payload.enabled, "snapshot_roster_sync_job_enabled");
  const frequency = requiredEnumValue(
    input.payload.frequency,
    rosterSyncFrequencies,
    "snapshot_roster_sync_job_frequency"
  );
  const lastRunAt = optionalSettingTimestamp(
    input.payload.lastRunAt,
    "snapshot_roster_sync_job_last_run_at"
  );
  const lastRunStatus = optionalSettingEnumValue(
    input.payload.lastRunStatus,
    rosterSyncRunStatuses,
    "snapshot_roster_sync_job_last_run_status"
  );
  const nextRunAt = optionalSettingTimestamp(
    input.payload.nextRunAt,
    "snapshot_roster_sync_job_next_run_at"
  );
  const samplePayload = snapshotRosterImportSamplePayloadFromPayload(
    input.payload.samplePayload,
    "snapshot_roster_sync_job_sample_payload"
  );
  const sampleCount =
    (samplePayload.teachers?.length ?? 0) +
    (samplePayload.classrooms?.length ?? 0) +
    (samplePayload.students?.length ?? 0);

  if (
    (enabled && status === "paused") ||
    (!enabled && status !== "paused") ||
    (lastRunStatus && !lastRunAt) ||
    (enabled && frequency !== "manual" && !nextRunAt) ||
    (enabled && frequency !== "manual" && sampleCount === 0)
  ) {
    throw new Error("snapshot_roster_sync_job_lifecycle_authority_invalid");
  }

  return {
    enabled,
    frequency,
    id,
    lastRunAt,
    lastRunStatus,
    mode: requiredEnumValue(input.payload.mode, rosterImportModes, "snapshot_roster_sync_job_mode"),
    nextRunAt,
    providerName: requiredString(
      input.payload.providerName,
      "snapshot_roster_sync_job_provider_name"
    ),
    samplePayload,
    source: requiredEnumValue(
      input.payload.source,
      rosterSyncSources,
      "snapshot_roster_sync_job_source"
    ),
    status,
    tenantId: input.tenantExternalKey,
    updatedAt: requiredIsoTimestamp(
      input.payload.updatedAt,
      "snapshot_roster_sync_job_updated_at"
    )
  };
}

function snapshotRosterSyncRunFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): RosterSyncRun {
  assertNoRosterSecretPayloadFields(input.payload);

  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_roster_sync_run",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    rosterSyncRunStatuses,
    "snapshot_roster_sync_run_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_roster_sync_run",
    payloadStatus: status,
    row: input.row,
    statuses: rosterSyncRunStatuses
  });

  const startedAt = requiredIsoTimestamp(
    input.payload.startedAt,
    "snapshot_roster_sync_run_started_at"
  );
  const completedAt = requiredIsoTimestamp(
    input.payload.completedAt,
    "snapshot_roster_sync_run_completed_at"
  );
  const summary = snapshotRosterImportSummaryFromPayload(
    input.payload.summary,
    "snapshot_roster_sync_run_summary"
  );
  const issueCount = requiredNonNegativeInteger(
    input.payload.issueCount,
    "snapshot_roster_sync_run_issue_count"
  );
  const importRunId = optionalSettingString(
    input.payload.importRunId,
    "snapshot_roster_sync_run_import_run_id"
  );
  const errorMessage = optionalSettingString(
    input.payload.errorMessage,
    "snapshot_roster_sync_run_error_message"
  );

  if (
    Date.parse(completedAt) < Date.parse(startedAt) ||
    issueCount !== summary.errors + summary.warnings ||
    ((status === "completed" || status === "blocked") && !importRunId) ||
    (status === "completed" && errorMessage) ||
    ((status === "blocked" || status === "failed") && !errorMessage)
  ) {
    throw new Error("snapshot_roster_sync_run_lifecycle_authority_invalid");
  }

  return {
    completedAt,
    errorMessage,
    id,
    importRunId,
    issueCount,
    jobId: requiredString(input.payload.jobId, "snapshot_roster_sync_run_job_id"),
    mode: requiredEnumValue(input.payload.mode, rosterImportModes, "snapshot_roster_sync_run_mode"),
    providerName: requiredString(
      input.payload.providerName,
      "snapshot_roster_sync_run_provider_name"
    ),
    source: requiredEnumValue(
      input.payload.source,
      rosterSyncSources,
      "snapshot_roster_sync_run_source"
    ),
    startedAt,
    status,
    summary,
    tenantId: input.tenantExternalKey
  };
}

function snapshotRosterImportIssueQueueItemFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): RosterImportIssueQueueItem {
  assertNoRosterSecretPayloadFields(input.payload);

  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_roster_import_issue",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    rosterImportIssueStatuses,
    "snapshot_roster_import_issue_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_roster_import_issue",
    payloadStatus: status,
    row: input.row,
    statuses: rosterImportIssueStatuses
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_roster_import_issue_created_at"
  );
  const updatedAt = optionalSettingTimestamp(
    input.payload.updatedAt,
    "snapshot_roster_import_issue_updated_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_roster_import_issue_resolved_at"
  );
  const resolvedByName = optionalSettingString(
    input.payload.resolvedByName,
    "snapshot_roster_import_issue_resolved_by_name"
  );
  const resolutionNote = optionalSettingString(
    input.payload.resolutionNote,
    "snapshot_roster_import_issue_resolution_note"
  );

  if (
    (updatedAt && Date.parse(updatedAt) < Date.parse(createdAt)) ||
    (resolvedAt && Date.parse(resolvedAt) < Date.parse(createdAt)) ||
    (status === "open" && (resolvedAt || resolvedByName || resolutionNote)) ||
    (status !== "open" && (!updatedAt || !resolvedAt || !resolvedByName || !resolutionNote))
  ) {
    throw new Error("snapshot_roster_import_issue_lifecycle_authority_invalid");
  }

  return {
    createdAt,
    id,
    importRunId: requiredString(
      input.payload.importRunId,
      "snapshot_roster_import_issue_import_run_id"
    ),
    issue: snapshotRosterImportIssueFromPayload(
      input.payload.issue,
      "snapshot_roster_import_issue_payload"
    ),
    resolvedAt,
    resolvedByName,
    resolutionNote,
    status,
    tenantId: input.tenantExternalKey,
    updatedAt
  };
}

export function snapshotRosterCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotRosterCollections {
  const collections: SnapshotRosterCollections = {
    rosterImportIssueQueue: [],
    rosterImportRuns: [],
    rosterSyncJobs: [],
    rosterSyncRuns: []
  };

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_roster_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotRosterOperationalRecordTypeSet,
      "snapshot_roster_record_type"
    );

    if (recordType === "roster_import_run") {
      collections.rosterImportRuns.push(
        snapshotRosterImportRunFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "roster_sync_job") {
      collections.rosterSyncJobs.push(
        snapshotRosterSyncJobFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "roster_sync_run") {
      collections.rosterSyncRuns.push(
        snapshotRosterSyncRunFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.rosterImportIssueQueue.push(
      snapshotRosterImportIssueQueueItemFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  return collections;
}

function requiredPercent(value: unknown, authorityName: string): number {
  const numeric = requiredNonNegativeNumber(value, authorityName);

  if (numeric > 100) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return numeric;
}

function snapshotServiceHealthCheckFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): EnterpriseServiceHealthCheck {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_service_health_check",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    serviceHealthStatuses,
    "snapshot_service_health_check_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_service_health_check",
    payloadStatus: status,
    row: input.row,
    statuses: serviceHealthStatuses
  });

  const name = requiredString(input.payload.name, "snapshot_service_health_check_name");
  const rowTitle = optionalSettingString(input.row.title, "snapshot_service_health_check_row_title");

  if (rowTitle && rowTitle !== name) {
    throw new Error("snapshot_service_health_check_title_authority_mismatch");
  }

  const action = optionalSettingString(
    input.payload.action,
    "snapshot_service_health_check_action"
  );
  const openIncidentId = optionalSettingString(
    input.payload.openIncidentId,
    "snapshot_service_health_check_open_incident_id"
  );

  if ((status === "degraded" || status === "down") && !action && !openIncidentId) {
    throw new Error("snapshot_service_health_check_lifecycle_authority_invalid");
  }

  return {
    action,
    category: requiredEnumValue(
      input.payload.category,
      serviceHealthCategories,
      "snapshot_service_health_check_category"
    ),
    checkedAt: requiredIsoTimestamp(
      input.payload.checkedAt,
      "snapshot_service_health_check_checked_at"
    ),
    evidence: requiredNonEmptyStringArray(
      input.payload.evidence,
      "snapshot_service_health_check_evidence"
    ),
    id,
    latencyMs: requiredNonNegativeNumber(
      input.payload.latencyMs,
      "snapshot_service_health_check_latency_ms"
    ),
    name,
    openIncidentId,
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_service_health_check_owner_role"
    ),
    status,
    tenantId: input.tenantExternalKey,
    uptimePercent: requiredPercent(
      input.payload.uptimePercent,
      "snapshot_service_health_check_uptime_percent"
    )
  };
}

function snapshotContinuityBackupFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): EnterpriseContinuityBackupRun {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_continuity_backup",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    backupRunStatuses,
    "snapshot_continuity_backup_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_continuity_backup",
    payloadStatus: status,
    row: input.row,
    statuses: backupRunStatuses
  });

  const startedAt = requiredIsoTimestamp(
    input.payload.startedAt,
    "snapshot_continuity_backup_started_at"
  );
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_continuity_backup_completed_at"
  );
  const retentionUntil = requiredIsoTimestamp(
    input.payload.retentionUntil,
    "snapshot_continuity_backup_retention_until"
  );
  const failureReason = optionalSettingString(
    input.payload.failureReason,
    "snapshot_continuity_backup_failure_reason"
  );
  const checksum = optionalSettingString(input.payload.checksum, "snapshot_continuity_backup_checksum");

  if (
    (completedAt && Date.parse(completedAt) < Date.parse(startedAt)) ||
    Date.parse(retentionUntil) <= Date.parse(startedAt)
  ) {
    throw new Error("snapshot_continuity_backup_temporal_authority_invalid");
  }

  if (
    (status === "completed" && (!completedAt || !checksum)) ||
    (status === "failed" && !failureReason) ||
    (status === "running" && completedAt)
  ) {
    throw new Error("snapshot_continuity_backup_lifecycle_authority_invalid");
  }

  return {
    checksum,
    completedAt,
    encrypted: requiredBoolean(input.payload.encrypted, "snapshot_continuity_backup_encrypted"),
    evidence: requiredNonEmptyStringArray(
      input.payload.evidence,
      "snapshot_continuity_backup_evidence"
    ),
    failureReason,
    id,
    recordCount: requiredNonNegativeInteger(
      input.payload.recordCount,
      "snapshot_continuity_backup_record_count"
    ),
    retentionUntil,
    rpoMinutes: requiredNonNegativeInteger(
      input.payload.rpoMinutes,
      "snapshot_continuity_backup_rpo_minutes"
    ),
    scope: requiredEnumValue(
      input.payload.scope,
      backupScopes,
      "snapshot_continuity_backup_scope"
    ),
    startedAt,
    status,
    storageRegion: requiredString(
      input.payload.storageRegion,
      "snapshot_continuity_backup_storage_region"
    ),
    tenantId: input.tenantExternalKey
  };
}

function snapshotRestoreDrillFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): EnterpriseRestoreDrill {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_restore_drill",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    restoreDrillStatuses,
    "snapshot_restore_drill_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_restore_drill",
    payloadStatus: status,
    row: input.row,
    statuses: restoreDrillStatuses
  });

  const testedAt = optionalSettingTimestamp(input.payload.testedAt, "snapshot_restore_drill_tested_at");
  const scheduledAt = optionalSettingTimestamp(
    input.payload.scheduledAt,
    "snapshot_restore_drill_scheduled_at"
  );
  const nextDueAt = optionalSettingTimestamp(
    input.payload.nextDueAt,
    "snapshot_restore_drill_next_due_at"
  );
  const action = optionalSettingString(input.payload.action, "snapshot_restore_drill_action");
  const rtoMinutes = optionalSettingPositiveInteger(
    input.payload.rtoMinutes,
    "snapshot_restore_drill_rto_minutes"
  );
  const restoreDrillCadenceDays = optionalSettingPositiveInteger(
    input.payload.restoreDrillCadenceDays,
    "snapshot_restore_drill_cadence_days"
  );

  if (
    (testedAt && scheduledAt && Date.parse(testedAt) < Date.parse(scheduledAt)) ||
    (nextDueAt && testedAt && Date.parse(nextDueAt) <= Date.parse(testedAt))
  ) {
    throw new Error("snapshot_restore_drill_temporal_authority_invalid");
  }

  if (
    ((status === "passed" || status === "failed") && (!testedAt || !rtoMinutes)) ||
    (status === "failed" && !action) ||
    ((status === "scheduled" || status === "needs_review") && !action)
  ) {
    throw new Error("snapshot_restore_drill_lifecycle_authority_invalid");
  }

  return {
    action,
    backupRunId: requiredString(input.payload.backupRunId, "snapshot_restore_drill_backup_run_id"),
    evidence: requiredNonEmptyStringArray(
      input.payload.evidence,
      "snapshot_restore_drill_evidence"
    ),
    id,
    nextDueAt,
    recoveredRecords: requiredNonNegativeInteger(
      input.payload.recoveredRecords,
      "snapshot_restore_drill_recovered_records"
    ),
    restoreDrillCadenceDays,
    rtoMinutes,
    scheduledAt,
    status,
    tenantId: input.tenantExternalKey,
    testedAt,
    testedByName: optionalSettingString(
      input.payload.testedByName,
      "snapshot_restore_drill_tested_by_name"
    ),
    validationSummary: requiredString(
      input.payload.validationSummary,
      "snapshot_restore_drill_validation_summary"
    )
  };
}

export function snapshotOperationsEvidenceCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotOperationsEvidenceCollections {
  const collections: SnapshotOperationsEvidenceCollections = {
    continuityBackups: [],
    restoreDrills: [],
    serviceHealthChecks: []
  };

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_operations_evidence_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotOperationsEvidenceOperationalRecordTypeSet,
      "snapshot_operations_evidence_record_type"
    );

    if (recordType === "service_health_check") {
      collections.serviceHealthChecks.push(
        snapshotServiceHealthCheckFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "continuity_backup") {
      collections.continuityBackups.push(
        snapshotContinuityBackupFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.restoreDrills.push(
      snapshotRestoreDrillFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  return collections;
}

type SnapshotComplianceEvidenceCollections = {
  accessibilityArtifacts: EnterpriseAccessibilityArtifact[];
  legalDocuments: EnterpriseLegalDocument[];
  supportCases: EnterpriseSupportCase[];
};

function optionalSettingNonNegativeInteger(
  value: unknown,
  authorityName: string
): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredNonNegativeInteger(value, authorityName);
}

function assertSnapshotRowTitleMatches(input: {
  authorityName: string;
  row: WorkerSnapshotOperationalRecordRow & { title?: unknown };
  title: string;
}): void {
  const rowTitle = optionalSettingString(input.row.title, `${input.authorityName}_row_title`);

  if (rowTitle && rowTitle !== input.title) {
    throw new Error(`${input.authorityName}_title_authority_mismatch`);
  }
}

function snapshotLegalDocumentFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): EnterpriseLegalDocument {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_legal_document",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    legalDocumentStatuses,
    "snapshot_legal_document_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_legal_document",
    payloadStatus: status,
    row: input.row,
    statuses: legalDocumentStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_legal_document_title");
  const effectiveAt = optionalSettingTimestamp(
    input.payload.effectiveAt,
    "snapshot_legal_document_effective_at"
  );
  const acceptedAt = optionalSettingTimestamp(
    input.payload.acceptedAt,
    "snapshot_legal_document_accepted_at"
  );
  const expiresAt = optionalSettingTimestamp(
    input.payload.expiresAt,
    "snapshot_legal_document_expires_at"
  );
  const reviewedAt = optionalSettingTimestamp(
    input.payload.reviewedAt,
    "snapshot_legal_document_reviewed_at"
  );
  const action = optionalSettingString(input.payload.action, "snapshot_legal_document_action");

  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_legal_document",
    row: input.row,
    title
  });

  if (
    (effectiveAt && acceptedAt && Date.parse(acceptedAt) < Date.parse(effectiveAt)) ||
    (effectiveAt && reviewedAt && Date.parse(reviewedAt) < Date.parse(effectiveAt)) ||
    (effectiveAt && expiresAt && Date.parse(expiresAt) <= Date.parse(effectiveAt))
  ) {
    throw new Error("snapshot_legal_document_temporal_authority_invalid");
  }

  if (
    (status === "accepted" && (!effectiveAt || !acceptedAt)) ||
    (status === "expired" && (!expiresAt || !action)) ||
    ((status === "pending" || status === "needs_review") && !action)
  ) {
    throw new Error("snapshot_legal_document_lifecycle_authority_invalid");
  }

  return {
    acceptedAt,
    action,
    category: requiredEnumValue(
      input.payload.category,
      legalDocumentCategories,
      "snapshot_legal_document_category"
    ),
    effectiveAt,
    evidence: requiredNonEmptyStringArray(
      input.payload.evidence,
      "snapshot_legal_document_evidence"
    ),
    expiresAt,
    id,
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_legal_document_owner_role"
    ),
    reviewedAt,
    status,
    tenantId: input.tenantExternalKey,
    title,
    version: requiredString(input.payload.version, "snapshot_legal_document_version")
  };
}

function snapshotSupportCaseFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): EnterpriseSupportCase {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_support_case",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    supportCaseStatuses,
    "snapshot_support_case_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_support_case",
    payloadStatus: status,
    row: input.row,
    statuses: supportCaseStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_support_case_title");
  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_support_case_created_at"
  );
  const firstResponseDueAt = requiredIsoTimestamp(
    input.payload.firstResponseDueAt,
    "snapshot_support_case_first_response_due_at"
  );
  const resolutionDueAt = requiredIsoTimestamp(
    input.payload.resolutionDueAt,
    "snapshot_support_case_resolution_due_at"
  );
  const firstRespondedAt = optionalSettingTimestamp(
    input.payload.firstRespondedAt,
    "snapshot_support_case_first_responded_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_support_case_resolved_at"
  );
  const slaStatus = optionalSettingEnumValue(
    input.payload.slaStatus,
    supportSlaStatuses,
    "snapshot_support_case_sla_status"
  );
  const action = optionalSettingString(input.payload.action, "snapshot_support_case_action");

  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_support_case",
    row: input.row,
    title
  });

  if (
    Date.parse(firstResponseDueAt) < Date.parse(createdAt) ||
    Date.parse(resolutionDueAt) < Date.parse(firstResponseDueAt) ||
    (firstRespondedAt && Date.parse(firstRespondedAt) < Date.parse(createdAt)) ||
    (resolvedAt && Date.parse(resolvedAt) < Date.parse(createdAt))
  ) {
    throw new Error("snapshot_support_case_temporal_authority_invalid");
  }

  if (
    ((status === "resolved" || status === "closed") && (!resolvedAt || !firstRespondedAt)) ||
    ((status === "in_progress" || status === "waiting_on_customer") && !firstRespondedAt) ||
    ((status === "open" || status === "in_progress" || status === "waiting_on_customer") &&
      resolvedAt) ||
    ((status === "resolved" || status === "closed") && slaStatus && slaStatus !== "resolved") ||
    ((status === "open" || status === "in_progress" || status === "waiting_on_customer") &&
      slaStatus === "resolved") ||
    (slaStatus === "breached" && !action)
  ) {
    throw new Error("snapshot_support_case_lifecycle_authority_invalid");
  }

  return {
    action,
    category: requiredEnumValue(
      input.payload.category,
      supportCaseCategories,
      "snapshot_support_case_category"
    ),
    channel: requiredEnumValue(
      input.payload.channel,
      supportChannels,
      "snapshot_support_case_channel"
    ),
    createdAt,
    description: requiredString(input.payload.description, "snapshot_support_case_description"),
    escalationLevel: optionalSettingNonNegativeInteger(
      input.payload.escalationLevel,
      "snapshot_support_case_escalation_level"
    ),
    evidence: requiredNonEmptyStringArray(input.payload.evidence, "snapshot_support_case_evidence"),
    firstRespondedAt,
    firstResponseDueAt,
    id,
    ownerName: optionalSettingString(input.payload.ownerName, "snapshot_support_case_owner_name"),
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_support_case_owner_role"
    ),
    priority: requiredEnumValue(
      input.payload.priority,
      supportCasePriorities,
      "snapshot_support_case_priority"
    ),
    requesterName: requiredString(
      input.payload.requesterName,
      "snapshot_support_case_requester_name"
    ),
    requesterRole: requiredEnumValue(
      input.payload.requesterRole,
      enterpriseRoles,
      "snapshot_support_case_requester_role"
    ),
    resolvedAt,
    resolutionDueAt,
    slaStatus,
    status,
    tenantId: input.tenantExternalKey,
    title
  };
}

function snapshotAccessibilityArtifactFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): EnterpriseAccessibilityArtifact {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_accessibility_artifact",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    accessibilityArtifactStatuses,
    "snapshot_accessibility_artifact_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_accessibility_artifact",
    payloadStatus: status,
    row: input.row,
    statuses: accessibilityArtifactStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_accessibility_artifact_title");
  const reviewedAt = optionalSettingTimestamp(
    input.payload.reviewedAt,
    "snapshot_accessibility_artifact_reviewed_at"
  );
  const dueAt = optionalSettingTimestamp(
    input.payload.dueAt,
    "snapshot_accessibility_artifact_due_at"
  );
  const action = optionalSettingString(
    input.payload.action,
    "snapshot_accessibility_artifact_action"
  );

  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_accessibility_artifact",
    row: input.row,
    title
  });

  if (
    (status === "ready" && !reviewedAt) ||
    ((status === "blocked" || status === "needs_review") && !action)
  ) {
    throw new Error("snapshot_accessibility_artifact_lifecycle_authority_invalid");
  }

  return {
    action,
    category: requiredEnumValue(
      input.payload.category,
      accessibilityArtifactCategories,
      "snapshot_accessibility_artifact_category"
    ),
    dueAt,
    evidence: requiredNonEmptyStringArray(
      input.payload.evidence,
      "snapshot_accessibility_artifact_evidence"
    ),
    id,
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_accessibility_artifact_owner_role"
    ),
    reviewedAt,
    standard: requiredString(input.payload.standard, "snapshot_accessibility_artifact_standard"),
    status,
    tenantId: input.tenantExternalKey,
    title
  };
}

export function snapshotComplianceEvidenceCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotComplianceEvidenceCollections {
  const collections: SnapshotComplianceEvidenceCollections = {
    accessibilityArtifacts: [],
    legalDocuments: [],
    supportCases: []
  };

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_compliance_evidence_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotComplianceEvidenceOperationalRecordTypeSet,
      "snapshot_compliance_evidence_record_type"
    );

    if (recordType === "legal_document") {
      collections.legalDocuments.push(
        snapshotLegalDocumentFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "support_case") {
      collections.supportCases.push(
        snapshotSupportCaseFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.accessibilityArtifacts.push(
      snapshotAccessibilityArtifactFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  return collections;
}

type SnapshotDataGovernanceBillingCollections = {
  dataExports: DataExportRequest[];
  dataSubjectRequests: DataSubjectRequest[];
  planLimitEvents: PlanLimitEvent[];
  planUsage: PlanUsageSnapshot;
  reportExports: EnterpriseReportExport[];
  retentionRuns: DataRetentionRun[];
};

function snapshotOrganizationPlanUsageFromValue(
  value: unknown,
  authorityName: string
): OrganizationPlanUsage {
  const item = requiredRecord(value, authorityName);
  const teacherSeatsUsed = requiredNonNegativeInteger(
    item.teacherSeatsUsed,
    `${authorityName}_teacher_seats_used`
  );
  const teacherSeatLimit = requiredNonNegativeInteger(
    item.teacherSeatLimit,
    `${authorityName}_teacher_seat_limit`
  );
  const studentsUsed = requiredNonNegativeInteger(
    item.studentsUsed,
    `${authorityName}_students_used`
  );
  const studentLimit = requiredNonNegativeInteger(
    item.studentLimit,
    `${authorityName}_student_limit`
  );

  if (teacherSeatsUsed > teacherSeatLimit || studentsUsed > studentLimit) {
    throw new Error("snapshot_plan_usage_limit_authority_invalid");
  }

  return {
    organizationUnitId: requiredString(
      item.organizationUnitId,
      `${authorityName}_organization_unit_id`
    ),
    organizationUnitName: requiredString(
      item.organizationUnitName,
      `${authorityName}_organization_unit_name`
    ),
    studentLimit,
    studentsUsed,
    teacherSeatLimit,
    teacherSeatsUsed
  };
}

function snapshotPlanUsageFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): PlanUsageSnapshot {
  const rowExternalKey = requiredString(
    input.row.external_key,
    "snapshot_plan_usage_external_key"
  );
  const payloadTenantId = optionalSettingString(
    input.payload.tenantId,
    "snapshot_plan_usage_tenant_id"
  );

  if (rowExternalKey !== "plan_usage_snapshot" || payloadTenantId !== input.tenantExternalKey) {
    throw new Error("snapshot_plan_usage_identity_authority_invalid");
  }

  const teacherSeatsUsed = requiredNonNegativeInteger(
    input.payload.teacherSeatsUsed,
    "snapshot_plan_usage_teacher_seats_used"
  );
  const activeTeacherSeats = requiredNonNegativeInteger(
    input.payload.activeTeacherSeats,
    "snapshot_plan_usage_active_teacher_seats"
  );
  const invitedTeacherSeats = requiredNonNegativeInteger(
    input.payload.invitedTeacherSeats,
    "snapshot_plan_usage_invited_teacher_seats"
  );
  const teacherSeatLimit = requiredNonNegativeInteger(
    input.payload.teacherSeatLimit,
    "snapshot_plan_usage_teacher_seat_limit"
  );
  const studentsUsed = requiredNonNegativeInteger(
    input.payload.studentsUsed,
    "snapshot_plan_usage_students_used"
  );
  const studentLimit = requiredNonNegativeInteger(
    input.payload.studentLimit,
    "snapshot_plan_usage_student_limit"
  );
  const organizationUsage = requiredRecordArray(
    input.payload.organizationUsage,
    "snapshot_plan_usage_organization_usage"
  ).map((item, index) =>
    snapshotOrganizationPlanUsageFromValue(item, `snapshot_plan_usage_organization_usage_${index}`)
  );

  if (
    activeTeacherSeats + invitedTeacherSeats > teacherSeatsUsed ||
    teacherSeatsUsed > teacherSeatLimit ||
    studentsUsed > studentLimit ||
    organizationUsage.reduce((sum, item) => sum + item.teacherSeatsUsed, 0) > teacherSeatsUsed ||
    organizationUsage.reduce((sum, item) => sum + item.studentsUsed, 0) > studentsUsed
  ) {
    throw new Error("snapshot_plan_usage_limit_authority_invalid");
  }

  return {
    activeTeacherSeats,
    billingStatus: requiredEnumValue(
      input.payload.billingStatus,
      billingStatuses,
      "snapshot_plan_usage_billing_status"
    ),
    invitedTeacherSeats,
    organizationUsage,
    plan: requiredEnumValue(input.payload.plan, tenantPlans, "snapshot_plan_usage_plan"),
    studentLimit,
    studentsUsed,
    teacherSeatLimit,
    teacherSeatsUsed,
    tenantId: input.tenantExternalKey,
    updatedAt: requiredIsoTimestamp(input.payload.updatedAt, "snapshot_plan_usage_updated_at")
  };
}

function snapshotPlanLimitEventFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): PlanLimitEvent {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_plan_limit_event",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    planLimitEventStatuses,
    "snapshot_plan_limit_event_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_plan_limit_event",
    payloadStatus: status,
    row: input.row,
    statuses: planLimitEventStatuses
  });

  const currentValue = requiredNonNegativeInteger(
    input.payload.currentValue,
    "snapshot_plan_limit_event_current_value"
  );
  const limitValue = requiredNonNegativeInteger(
    input.payload.limitValue,
    "snapshot_plan_limit_event_limit_value"
  );
  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_plan_limit_event_created_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_plan_limit_event_resolved_at"
  );
  const resolvedByName = optionalSettingString(
    input.payload.resolvedByName,
    "snapshot_plan_limit_event_resolved_by_name"
  );
  const organizationUnitId = optionalSettingString(
    input.payload.organizationUnitId,
    "snapshot_plan_limit_event_organization_unit_id"
  );
  const organizationUnitName = optionalSettingString(
    input.payload.organizationUnitName,
    "snapshot_plan_limit_event_organization_unit_name"
  );

  if (
    (resolvedAt && Date.parse(resolvedAt) < Date.parse(createdAt)) ||
    ((status === "warning" || status === "blocked") && currentValue <= limitValue) ||
    (status === "resolved" && (!resolvedAt || !resolvedByName)) ||
    (status !== "resolved" && (resolvedAt || resolvedByName)) ||
    Boolean(organizationUnitId) !== Boolean(organizationUnitName)
  ) {
    throw new Error("snapshot_plan_limit_event_lifecycle_authority_invalid");
  }

  return {
    createdAt,
    currentValue,
    id,
    limitValue,
    message: requiredString(input.payload.message, "snapshot_plan_limit_event_message"),
    metric: requiredEnumValue(
      input.payload.metric,
      planLimitMetrics,
      "snapshot_plan_limit_event_metric"
    ),
    organizationUnitId,
    organizationUnitName,
    resolvedAt,
    resolvedByName,
    status,
    tenantId: input.tenantExternalKey
  };
}

function snapshotDataExportFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): DataExportRequest {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_data_export",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    dataExportStatuses,
    "snapshot_data_export_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_data_export",
    payloadStatus: status,
    row: input.row,
    statuses: dataExportStatuses
  });

  const createdAt = requiredIsoTimestamp(input.payload.createdAt, "snapshot_data_export_created_at");
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_data_export_completed_at"
  );
  const downloadUrl = optionalSettingString(
    input.payload.downloadUrl,
    "snapshot_data_export_download_url"
  );
  const failureReason = optionalSettingString(
    input.payload.failureReason,
    "snapshot_data_export_failure_reason"
  );

  if (
    (completedAt && Date.parse(completedAt) < Date.parse(createdAt)) ||
    (status === "completed" && (!completedAt || !downloadUrl || failureReason)) ||
    (status === "failed" && (!completedAt || !failureReason || downloadUrl)) ||
    (status === "queued" && (completedAt || downloadUrl || failureReason))
  ) {
    throw new Error("snapshot_data_export_lifecycle_authority_invalid");
  }

  return {
    completedAt,
    downloadUrl,
    failureReason,
    format: requiredEnumValue(
      input.payload.format,
      dataExportFormats,
      "snapshot_data_export_format"
    ),
    id,
    organizationUnitId: optionalSettingString(
      input.payload.organizationUnitId,
      "snapshot_data_export_organization_unit_id"
    ),
    recordCount: requiredNonNegativeInteger(
      input.payload.recordCount,
      "snapshot_data_export_record_count"
    ),
    requestedById: requiredString(
      input.payload.requestedById,
      "snapshot_data_export_requested_by_id"
    ),
    requestedByName: requiredString(
      input.payload.requestedByName,
      "snapshot_data_export_requested_by_name"
    ),
    scope: requiredEnumValue(input.payload.scope, dataExportScopes, "snapshot_data_export_scope"),
    status,
    studentId: optionalSettingString(input.payload.studentId, "snapshot_data_export_student_id"),
    tenantId: input.tenantExternalKey,
    createdAt
  };
}

function snapshotReportExportFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): EnterpriseReportExport {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_report_export",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    dataExportStatuses,
    "snapshot_report_export_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_report_export",
    payloadStatus: status,
    row: input.row,
    statuses: dataExportStatuses
  });

  const periodStart = requiredIsoTimestamp(
    input.payload.periodStart,
    "snapshot_report_export_period_start"
  );
  const periodEnd = requiredIsoTimestamp(
    input.payload.periodEnd,
    "snapshot_report_export_period_end"
  );
  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_report_export_created_at"
  );
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_report_export_completed_at"
  );
  const downloadUrl = optionalSettingString(
    input.payload.downloadUrl,
    "snapshot_report_export_download_url"
  );
  const failureReason = optionalSettingString(
    input.payload.failureReason,
    "snapshot_report_export_failure_reason"
  );

  if (
    Date.parse(periodEnd) < Date.parse(periodStart) ||
    (completedAt && Date.parse(completedAt) < Date.parse(createdAt))
  ) {
    throw new Error("snapshot_report_export_temporal_authority_invalid");
  }

  if (
    (status === "completed" && (!completedAt || !downloadUrl || failureReason)) ||
    (status === "failed" && (!completedAt || !failureReason || downloadUrl)) ||
    (status === "queued" && (completedAt || downloadUrl || failureReason))
  ) {
    throw new Error("snapshot_report_export_lifecycle_authority_invalid");
  }

  return {
    completedAt,
    criticalRiskCount: optionalSettingNonNegativeInteger(
      input.payload.criticalRiskCount,
      "snapshot_report_export_critical_risk_count"
    ),
    downloadUrl,
    failureReason,
    format: requiredEnumValue(
      input.payload.format,
      enterpriseReportFormats,
      "snapshot_report_export_format"
    ),
    id,
    periodEnd,
    periodStart,
    recordCount: requiredNonNegativeInteger(
      input.payload.recordCount,
      "snapshot_report_export_record_count"
    ),
    remediationActionCount: optionalSettingNonNegativeInteger(
      input.payload.remediationActionCount,
      "snapshot_report_export_remediation_action_count"
    ),
    reportType: requiredEnumValue(
      input.payload.reportType,
      enterpriseReportTypes,
      "snapshot_report_export_type"
    ),
    requestedById: requiredString(
      input.payload.requestedById,
      "snapshot_report_export_requested_by_id"
    ),
    requestedByName: requiredString(
      input.payload.requestedByName,
      "snapshot_report_export_requested_by_name"
    ),
    riskCount: optionalSettingNonNegativeInteger(
      input.payload.riskCount,
      "snapshot_report_export_risk_count"
    ),
    status,
    tenantId: input.tenantExternalKey,
    createdAt
  };
}

function snapshotRetentionSummaryFromPayload(
  value: unknown,
  authorityName: string
): DataRetentionSummary {
  const summary = requiredRecord(value, authorityName);

  return {
    auditLog: requiredNonNegativeInteger(summary.auditLog, `${authorityName}_audit_log`),
    expiredInvitations: requiredNonNegativeInteger(
      summary.expiredInvitations,
      `${authorityName}_expired_invitations`
    ),
    expiredSessions: requiredNonNegativeInteger(
      summary.expiredSessions,
      `${authorityName}_expired_sessions`
    ),
    policyDecisions: requiredNonNegativeInteger(
      summary.policyDecisions,
      `${authorityName}_policy_decisions`
    ),
    policyViolations: requiredNonNegativeInteger(
      summary.policyViolations,
      `${authorityName}_policy_violations`
    )
  };
}

function snapshotRetentionRunFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): DataRetentionRun {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_retention_run",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    dataRetentionStatuses,
    "snapshot_retention_run_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_retention_run",
    payloadStatus: status,
    row: input.row,
    statuses: dataRetentionStatuses
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_retention_run_created_at"
  );
  const completedAt = requiredIsoTimestamp(
    input.payload.completedAt,
    "snapshot_retention_run_completed_at"
  );
  const cutoffDate = requiredIsoTimestamp(
    input.payload.cutoffDate,
    "snapshot_retention_run_cutoff_date"
  );
  const legalHoldEnabled =
    input.payload.legalHoldEnabled === undefined
      ? undefined
      : requiredBoolean(
          input.payload.legalHoldEnabled,
          "snapshot_retention_run_legal_hold_enabled"
        );
  const legalHoldReason = optionalSettingString(
    input.payload.legalHoldReason,
    "snapshot_retention_run_legal_hold_reason"
  );

  if (
    Date.parse(completedAt) < Date.parse(createdAt) ||
    Date.parse(cutoffDate) > Date.parse(createdAt) ||
    (legalHoldEnabled === true && !legalHoldReason) ||
    (legalHoldEnabled === false && legalHoldReason)
  ) {
    throw new Error("snapshot_retention_run_lifecycle_authority_invalid");
  }

  return {
    completedAt,
    createdAt,
    cutoffDate,
    id,
    legalHoldEnabled,
    legalHoldReason,
    mode: requiredEnumValue(input.payload.mode, retentionRunModes, "snapshot_retention_run_mode"),
    removed: snapshotRetentionSummaryFromPayload(
      input.payload.removed,
      "snapshot_retention_run_removed"
    ),
    retentionDays: requiredPositiveInteger(
      input.payload.retentionDays,
      "snapshot_retention_run_retention_days"
    ),
    startedById: requiredString(
      input.payload.startedById,
      "snapshot_retention_run_started_by_id"
    ),
    startedByName: requiredString(
      input.payload.startedByName,
      "snapshot_retention_run_started_by_name"
    ),
    status,
    summary: snapshotRetentionSummaryFromPayload(
      input.payload.summary,
      "snapshot_retention_run_summary"
    ),
    tenantId: input.tenantExternalKey
  };
}

function snapshotDataSubjectRequestFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): DataSubjectRequest {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_data_subject_request",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    dataSubjectRequestStatuses,
    "snapshot_data_subject_request_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_data_subject_request",
    payloadStatus: status,
    row: input.row,
    statuses: dataSubjectRequestStatuses
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_data_subject_request_created_at"
  );
  const updatedAt = optionalSettingTimestamp(
    input.payload.updatedAt,
    "snapshot_data_subject_request_updated_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_data_subject_request_resolved_at"
  );
  const resolvedByName = optionalSettingString(
    input.payload.resolvedByName,
    "snapshot_data_subject_request_resolved_by_name"
  );

  if (
    (updatedAt && Date.parse(updatedAt) < Date.parse(createdAt)) ||
    (resolvedAt && Date.parse(resolvedAt) < Date.parse(createdAt)) ||
    ((status === "fulfilled" || status === "rejected") && (!resolvedAt || !resolvedByName)) ||
    ((status === "open" || status === "in_review") && (resolvedAt || resolvedByName))
  ) {
    throw new Error("snapshot_data_subject_request_lifecycle_authority_invalid");
  }

  return {
    createdAt,
    id,
    reason: optionalSettingString(input.payload.reason, "snapshot_data_subject_request_reason"),
    requestType: requiredDataSubjectRequestType(input.payload.requestType),
    requesterName: requiredString(
      input.payload.requesterName,
      "snapshot_data_subject_request_requester_name"
    ),
    resolvedAt,
    resolvedByName,
    status,
    studentId: requiredString(
      input.payload.studentId,
      "snapshot_data_subject_request_student_id"
    ),
    studentName: requiredString(
      input.payload.studentName,
      "snapshot_data_subject_request_student_name"
    ),
    tenantId: input.tenantExternalKey,
    updatedAt
  };
}

export function snapshotDataGovernanceBillingCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotDataGovernanceBillingCollections {
  const collections: Omit<SnapshotDataGovernanceBillingCollections, "planUsage"> = {
    dataExports: [],
    dataSubjectRequests: [],
    planLimitEvents: [],
    reportExports: [],
    retentionRuns: []
  };
  let planUsage: PlanUsageSnapshot | undefined;

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_data_governance_billing_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotDataGovernanceBillingOperationalRecordTypeSet,
      "snapshot_data_governance_billing_record_type"
    );

    if (recordType === "plan_usage_snapshot") {
      if (planUsage) {
        throw new Error("snapshot_plan_usage_singleton_authority_invalid");
      }

      planUsage = snapshotPlanUsageFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      });
      continue;
    }

    if (recordType === "plan_limit_event") {
      collections.planLimitEvents.push(
        snapshotPlanLimitEventFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "data_export") {
      collections.dataExports.push(
        snapshotDataExportFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "report_export") {
      collections.reportExports.push(
        snapshotReportExportFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "data_retention_run") {
      collections.retentionRuns.push(
        snapshotRetentionRunFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.dataSubjectRequests.push(
      snapshotDataSubjectRequestFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  if (!planUsage) {
    throw new Error("snapshot_plan_usage_singleton_authority_missing");
  }

  return {
    ...collections,
    planUsage
  };
}

type SnapshotOperationalWorkflowCollections = Pick<
  WorkerSnapshotCoreAuthority<SnapshotReadModelSessionAuthority>,
  | "adminNotifications"
  | "enterpriseIncidents"
  | "launchWorkOrders"
  | "reviewTasks"
  | "sessionPolicyExceptionApprovals"
>;

function assertSnapshotTimestampOnOrAfter(input: {
  authorityName: string;
  candidate: string | undefined;
  minimum: string;
}): void {
  if (input.candidate && Date.parse(input.candidate) < Date.parse(input.minimum)) {
    throw new Error(`${input.authorityName}_temporal_authority_invalid`);
  }
}

function assertSnapshotOptionalIdentityPair(input: {
  authorityName: string;
  left: string | undefined;
  right: string | undefined;
}): void {
  if (Boolean(input.left) !== Boolean(input.right)) {
    throw new Error(`${input.authorityName}_identity_authority_invalid`);
  }
}

function requiredUniqueNonEmptyStringArray(value: unknown, authorityName: string): string[] {
  const items = requiredNonEmptyStringArray(value, authorityName);

  if (new Set(items).size !== items.length) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return items;
}

function snapshotAdminNotificationFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): AdminNotification {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_admin_notification",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    adminNotificationStatuses,
    "snapshot_admin_notification_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_admin_notification",
    payloadStatus: status,
    row: input.row,
    statuses: adminNotificationStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_admin_notification_title");
  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_admin_notification",
    row: input.row,
    title
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_admin_notification_created_at"
  );
  const readAt = optionalSettingTimestamp(
    input.payload.readAt,
    "snapshot_admin_notification_read_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_admin_notification_resolved_at"
  );
  const entityType = optionalSettingString(
    input.payload.entityType,
    "snapshot_admin_notification_entity_type"
  ) as AdminNotification["entityType"] | undefined;
  const entityId = optionalSettingString(
    input.payload.entityId,
    "snapshot_admin_notification_entity_id"
  );

  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_admin_notification_read",
    candidate: readAt,
    minimum: createdAt
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_admin_notification_resolved",
    candidate: resolvedAt,
    minimum: createdAt
  });

  if (
    Boolean(entityType) !== Boolean(entityId) ||
    (readAt && resolvedAt && Date.parse(readAt) > Date.parse(resolvedAt)) ||
    (status === "unread" && (readAt || resolvedAt)) ||
    (status === "read" && (!readAt || resolvedAt)) ||
    (status === "resolved" && !resolvedAt)
  ) {
    throw new Error("snapshot_admin_notification_lifecycle_authority_invalid");
  }

  return {
    category: requiredEnumValue(
      input.payload.category,
      adminNotificationCategories,
      "snapshot_admin_notification_category"
    ),
    createdAt,
    entityId,
    entityType,
    id,
    message: requiredString(input.payload.message, "snapshot_admin_notification_message"),
    readAt,
    resolvedAt,
    severity: requiredEnumValue(
      input.payload.severity,
      adminNotificationSeverities,
      "snapshot_admin_notification_severity"
    ),
    status,
    tenantId: input.tenantExternalKey,
    title
  };
}

function snapshotReviewTaskFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): ReviewTask {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_review_task",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    reviewTaskStatuses,
    "snapshot_review_task_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_review_task",
    payloadStatus: status,
    row: input.row,
    statuses: reviewTaskStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_review_task_title");
  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_review_task",
    row: input.row,
    title
  });

  const createdAt = requiredIsoTimestamp(input.payload.createdAt, "snapshot_review_task_created_at");
  const dueAt = requiredIsoTimestamp(input.payload.dueAt, "snapshot_review_task_due_at");
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_review_task_completed_at"
  );
  const assignedToUserId = optionalSettingString(
    input.payload.assignedToUserId,
    "snapshot_review_task_assigned_to_user_id"
  );
  const assignedToName = optionalSettingString(
    input.payload.assignedToName,
    "snapshot_review_task_assigned_to_name"
  );
  const completedById = optionalSettingString(
    input.payload.completedById,
    "snapshot_review_task_completed_by_id"
  );
  const completedByName = optionalSettingString(
    input.payload.completedByName,
    "snapshot_review_task_completed_by_name"
  );
  const escalationNote = optionalSettingString(
    input.payload.escalationNote,
    "snapshot_review_task_escalation_note"
  );

  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_review_task_assignment",
    left: assignedToUserId,
    right: assignedToName
  });
  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_review_task_completion",
    left: completedById,
    right: completedByName
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_review_task_due",
    candidate: dueAt,
    minimum: createdAt
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_review_task_completed",
    candidate: completedAt,
    minimum: createdAt
  });

  if (
    (status === "completed" && (!completedAt || !completedById || !completedByName)) ||
    (status !== "completed" && (completedAt || completedById || completedByName)) ||
    (status === "blocked" && !escalationNote)
  ) {
    throw new Error("snapshot_review_task_lifecycle_authority_invalid");
  }

  const organizationUnitId = optionalSettingString(
    input.payload.organizationUnitId,
    "snapshot_review_task_organization_unit_id"
  );
  const organizationUnitName = optionalSettingString(
    input.payload.organizationUnitName,
    "snapshot_review_task_organization_unit_name"
  );

  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_review_task_organization_unit",
    left: organizationUnitId,
    right: organizationUnitName
  });

  return {
    approvalId: requiredString(input.payload.approvalId, "snapshot_review_task_approval_id"),
    approvalRequestType: requiredEnumValue(
      input.payload.approvalRequestType,
      approvalRequestTypes,
      "snapshot_review_task_approval_request_type"
    ),
    assignedRole: requiredEnumValue(
      input.payload.assignedRole,
      enterpriseRoles,
      "snapshot_review_task_assigned_role"
    ),
    assignedToName,
    assignedToUserId,
    completedAt,
    completedById,
    completedByName,
    createdAt,
    dueAt,
    escalationNote,
    id,
    notificationId: optionalSettingString(
      input.payload.notificationId,
      "snapshot_review_task_notification_id"
    ),
    organizationUnitId,
    organizationUnitName,
    priority: requiredEnumValue(
      input.payload.priority,
      reviewTaskPriorities,
      "snapshot_review_task_priority"
    ),
    slaHours: requiredPositiveInteger(input.payload.slaHours, "snapshot_review_task_sla_hours"),
    sourceTemplateId: optionalSettingString(
      input.payload.sourceTemplateId,
      "snapshot_review_task_source_template_id"
    ),
    sourceTemplateVersion: optionalSettingNonNegativeInteger(
      input.payload.sourceTemplateVersion,
      "snapshot_review_task_source_template_version"
    ),
    sourceTemplateVersionId: optionalSettingString(
      input.payload.sourceTemplateVersionId,
      "snapshot_review_task_source_template_version_id"
    ),
    status,
    taskType: requiredEnumValue(
      input.payload.taskType,
      reviewTaskTypes,
      "snapshot_review_task_type"
    ),
    tenantId: input.tenantExternalKey,
    title
  };
}

function snapshotSessionPolicyExceptionApprovalFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): SessionPolicyExceptionApproval {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_session_policy_exception_approval",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    sessionPolicyExceptionApprovalStatuses,
    "snapshot_session_policy_exception_approval_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_session_policy_exception_approval",
    payloadStatus: status,
    row: input.row,
    statuses: sessionPolicyExceptionApprovalStatuses
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_session_policy_exception_approval_created_at"
  );
  const reviewDueAt = requiredIsoTimestamp(
    input.payload.reviewDueAt,
    "snapshot_session_policy_exception_approval_review_due_at"
  );
  const exceptionExpiresAt = optionalSettingTimestamp(
    input.payload.exceptionExpiresAt,
    "snapshot_session_policy_exception_approval_exception_expires_at"
  );
  const reviewedAt = optionalSettingTimestamp(
    input.payload.reviewedAt,
    "snapshot_session_policy_exception_approval_reviewed_at"
  );
  const reviewedById = optionalSettingString(
    input.payload.reviewedById,
    "snapshot_session_policy_exception_approval_reviewed_by_id"
  );
  const reviewedByName = optionalSettingString(
    input.payload.reviewedByName,
    "snapshot_session_policy_exception_approval_reviewed_by_name"
  );
  const reviewerNote = optionalSettingString(
    input.payload.reviewerNote,
    "snapshot_session_policy_exception_approval_reviewer_note"
  );

  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_session_policy_exception_approval_reviewer",
    left: reviewedById,
    right: reviewedByName
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_session_policy_exception_approval_review_due",
    candidate: reviewDueAt,
    minimum: createdAt
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_session_policy_exception_approval_reviewed",
    candidate: reviewedAt,
    minimum: createdAt
  });
  assertSnapshotTimestampOnOrAfter({
    authorityName: "snapshot_session_policy_exception_approval_exception_expires",
    candidate: exceptionExpiresAt,
    minimum: reviewedAt ?? createdAt
  });

  if (
    (status === "pending" &&
      (exceptionExpiresAt || reviewedAt || reviewedById || reviewedByName || reviewerNote)) ||
    (status === "approved" &&
      (!exceptionExpiresAt || !reviewedAt || !reviewedById || !reviewedByName || !reviewerNote)) ||
    (status === "rejected" &&
      (exceptionExpiresAt || !reviewedAt || !reviewedById || !reviewedByName || !reviewerNote))
  ) {
    throw new Error("snapshot_session_policy_exception_approval_lifecycle_authority_invalid");
  }

  return {
    createdAt,
    deviceName: requiredString(
      input.payload.deviceName,
      "snapshot_session_policy_exception_approval_device_name"
    ),
    exceptionExpiresAt,
    exceptionTtlHours: requiredPositiveInteger(
      input.payload.exceptionTtlHours,
      "snapshot_session_policy_exception_approval_exception_ttl_hours"
    ),
    id,
    ipAddress: requiredString(
      input.payload.ipAddress,
      "snapshot_session_policy_exception_approval_ip_address"
    ),
    mobileRecoveryRequired: requiredBoolean(
      input.payload.mobileRecoveryRequired,
      "snapshot_session_policy_exception_approval_mobile_recovery_required"
    ),
    privilegedSession: requiredBoolean(
      input.payload.privilegedSession,
      "snapshot_session_policy_exception_approval_privileged_session"
    ),
    reasonCodes: requiredUniqueNonEmptyStringArray(
      input.payload.reasonCodes,
      "snapshot_session_policy_exception_approval_reason_codes"
    ),
    recommendedAction: requiredString(
      input.payload.recommendedAction,
      "snapshot_session_policy_exception_approval_recommended_action"
    ),
    requestedById: requiredString(
      input.payload.requestedById,
      "snapshot_session_policy_exception_approval_requested_by_id"
    ),
    requestedByName: requiredString(
      input.payload.requestedByName,
      "snapshot_session_policy_exception_approval_requested_by_name"
    ),
    reviewDueAt,
    reviewedAt,
    reviewedById,
    reviewedByName,
    reviewerNote,
    riskLevel: requiredEnumValue(
      input.payload.riskLevel,
      sessionPolicyExceptionRiskLevels,
      "snapshot_session_policy_exception_approval_risk_level"
    ),
    riskScore: requiredPercent(
      input.payload.riskScore,
      "snapshot_session_policy_exception_approval_risk_score"
    ),
    sessionId: requiredString(
      input.payload.sessionId,
      "snapshot_session_policy_exception_approval_session_id"
    ),
    status,
    tenantId: input.tenantExternalKey,
    userId: requiredString(
      input.payload.userId,
      "snapshot_session_policy_exception_approval_user_id"
    ),
    userName: requiredString(
      input.payload.userName,
      "snapshot_session_policy_exception_approval_user_name"
    )
  };
}

function snapshotEnterpriseIncidentRunbookStepsFromPayload(
  value: unknown,
  authorityName: string,
  incidentCreatedAt: string
): EnterpriseIncidentRunbookStep[] {
  const steps = requiredRecordArray(value, authorityName).map((step, index) => {
    const status = requiredEnumValue(
      step.status,
      enterpriseIncidentRunbookStepStatuses,
      `${authorityName}_${index}_status`
    );
    const dueAt = requiredIsoTimestamp(step.dueAt, `${authorityName}_${index}_due_at`);
    const completedAt = optionalSettingTimestamp(
      step.completedAt,
      `${authorityName}_${index}_completed_at`
    );
    const evidence = optionalSettingString(step.evidence, `${authorityName}_${index}_evidence`);

    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_due`,
      candidate: dueAt,
      minimum: incidentCreatedAt
    });
    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_completed`,
      candidate: completedAt,
      minimum: incidentCreatedAt
    });

    if (
      (status === "completed" && (!completedAt || !evidence)) ||
      (status !== "completed" && completedAt) ||
      (status === "blocked" && !evidence)
    ) {
      throw new Error("snapshot_enterprise_incident_runbook_lifecycle_authority_invalid");
    }

    return {
      completedAt,
      dueAt,
      evidence,
      id: requiredString(step.id, `${authorityName}_${index}_id`),
      ownerRole: requiredEnumValue(
        step.ownerRole,
        enterpriseRoles,
        `${authorityName}_${index}_owner_role`
      ),
      status,
      title: requiredString(step.title, `${authorityName}_${index}_title`)
    };
  });

  if (!steps.length) {
    throw new Error("snapshot_enterprise_incident_runbook_lifecycle_authority_invalid");
  }

  return steps;
}

function snapshotEnterpriseIncidentTimelineFromPayload(
  value: unknown,
  authorityName: string,
  incidentCreatedAt: string
): EnterpriseIncidentTimelineEvent[] {
  const events = requiredRecordArray(value, authorityName).map((event, index) => {
    const createdAt = requiredIsoTimestamp(event.createdAt, `${authorityName}_${index}_created_at`);

    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_created`,
      candidate: createdAt,
      minimum: incidentCreatedAt
    });

    return {
      actorId: requiredString(event.actorId, `${authorityName}_${index}_actor_id`),
      actorName: requiredString(event.actorName, `${authorityName}_${index}_actor_name`),
      createdAt,
      id: requiredString(event.id, `${authorityName}_${index}_id`),
      message: requiredString(event.message, `${authorityName}_${index}_message`),
      type: requiredEnumValue(
        event.type,
        enterpriseIncidentTimelineEventTypes,
        `${authorityName}_${index}_type`
      )
    };
  });

  if (!events.some((event) => event.type === "created")) {
    throw new Error("snapshot_enterprise_incident_timeline_authority_invalid");
  }

  return events;
}

function snapshotEnterpriseIncidentFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): EnterpriseIncident {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_enterprise_incident",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    enterpriseIncidentStatuses,
    "snapshot_enterprise_incident_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_enterprise_incident",
    payloadStatus: status,
    row: input.row,
    statuses: enterpriseIncidentStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_enterprise_incident_title");
  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_enterprise_incident",
    row: input.row,
    title
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_enterprise_incident_created_at"
  );
  const dueAt = requiredIsoTimestamp(input.payload.dueAt, "snapshot_enterprise_incident_due_at");
  const updatedAt = optionalSettingTimestamp(
    input.payload.updatedAt,
    "snapshot_enterprise_incident_updated_at"
  );
  const acknowledgedAt = optionalSettingTimestamp(
    input.payload.acknowledgedAt,
    "snapshot_enterprise_incident_acknowledged_at"
  );
  const mitigatedAt = optionalSettingTimestamp(
    input.payload.mitigatedAt,
    "snapshot_enterprise_incident_mitigated_at"
  );
  const resolvedAt = optionalSettingTimestamp(
    input.payload.resolvedAt,
    "snapshot_enterprise_incident_resolved_at"
  );
  const slaBreachedAt = optionalSettingTimestamp(
    input.payload.slaBreachedAt,
    "snapshot_enterprise_incident_sla_breached_at"
  );
  const slaStatus = optionalSettingEnumValue(
    input.payload.slaStatus,
    enterpriseIncidentSlaStatuses,
    "snapshot_enterprise_incident_sla_status"
  );
  const ownerUserId = optionalSettingString(
    input.payload.ownerUserId,
    "snapshot_enterprise_incident_owner_user_id"
  );
  const ownerName = optionalSettingString(
    input.payload.ownerName,
    "snapshot_enterprise_incident_owner_name"
  );

  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_enterprise_incident_owner",
    left: ownerUserId,
    right: ownerName
  });

  for (const [authorityName, candidate] of [
    ["snapshot_enterprise_incident_due", dueAt],
    ["snapshot_enterprise_incident_updated", updatedAt],
    ["snapshot_enterprise_incident_acknowledged", acknowledgedAt],
    ["snapshot_enterprise_incident_mitigated", mitigatedAt],
    ["snapshot_enterprise_incident_resolved", resolvedAt],
    ["snapshot_enterprise_incident_sla_breached", slaBreachedAt]
  ] as const) {
    assertSnapshotTimestampOnOrAfter({
      authorityName,
      candidate,
      minimum: createdAt
    });
  }

  if (
    (status === "resolved" && (!resolvedAt || (slaStatus && slaStatus !== "resolved"))) ||
    (status !== "resolved" && slaStatus === "resolved") ||
    (status === "postmortem_required" && !resolvedAt) ||
    (status !== "resolved" && status !== "postmortem_required" && resolvedAt) ||
    (slaStatus === "breached" && !slaBreachedAt)
  ) {
    throw new Error("snapshot_enterprise_incident_lifecycle_authority_invalid");
  }

  return {
    acknowledgedAt,
    category: requiredEnumValue(
      input.payload.category,
      enterpriseIncidentCategories,
      "snapshot_enterprise_incident_category"
    ),
    createdAt,
    description: requiredString(
      input.payload.description,
      "snapshot_enterprise_incident_description"
    ),
    dueAt,
    id,
    impact: requiredString(input.payload.impact, "snapshot_enterprise_incident_impact"),
    mitigatedAt,
    notificationId: optionalSettingString(
      input.payload.notificationId,
      "snapshot_enterprise_incident_notification_id"
    ),
    ownerName,
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_enterprise_incident_owner_role"
    ),
    ownerUserId,
    resolvedAt,
    runbookSteps: snapshotEnterpriseIncidentRunbookStepsFromPayload(
      input.payload.runbookSteps,
      "snapshot_enterprise_incident_runbook_steps",
      createdAt
    ),
    severity: requiredEnumValue(
      input.payload.severity,
      enterpriseIncidentSeverities,
      "snapshot_enterprise_incident_severity"
    ),
    slaBreachedAt,
    slaStatus,
    sourceEntityId: optionalSettingString(
      input.payload.sourceEntityId,
      "snapshot_enterprise_incident_source_entity_id"
    ),
    sourceEntityType: optionalSettingString(
      input.payload.sourceEntityType,
      "snapshot_enterprise_incident_source_entity_type"
    ),
    status,
    tenantId: input.tenantExternalKey,
    timeline: snapshotEnterpriseIncidentTimelineFromPayload(
      input.payload.timeline,
      "snapshot_enterprise_incident_timeline",
      createdAt
    ),
    title,
    updatedAt,
    workOrderId: optionalSettingString(
      input.payload.workOrderId,
      "snapshot_enterprise_incident_work_order_id"
    )
  };
}

function snapshotLaunchWorkOrderAssignmentHistoryFromPayload(
  value: unknown,
  authorityName: string,
  workOrderCreatedAt: string
): LaunchWorkOrderAssignmentEvent[] | undefined {
  const events = optionalRecordArray(value, authorityName).map((event, index) => {
    const previousOwnerUserId = optionalSettingString(
      event.previousOwnerUserId,
      `${authorityName}_${index}_previous_owner_user_id`
    );
    const previousOwnerName = optionalSettingString(
      event.previousOwnerName,
      `${authorityName}_${index}_previous_owner_name`
    );
    const createdAt = requiredIsoTimestamp(event.createdAt, `${authorityName}_${index}_created_at`);

    assertSnapshotOptionalIdentityPair({
      authorityName: `${authorityName}_${index}_previous_owner`,
      left: previousOwnerUserId,
      right: previousOwnerName
    });
    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_created`,
      candidate: createdAt,
      minimum: workOrderCreatedAt
    });

    return {
      actorId: requiredString(event.actorId, `${authorityName}_${index}_actor_id`),
      actorName: requiredString(event.actorName, `${authorityName}_${index}_actor_name`),
      createdAt,
      id: requiredString(event.id, `${authorityName}_${index}_id`),
      nextOwnerName: requiredString(event.nextOwnerName, `${authorityName}_${index}_next_owner_name`),
      nextOwnerUserId: requiredString(
        event.nextOwnerUserId,
        `${authorityName}_${index}_next_owner_user_id`
      ),
      note: optionalSettingString(event.note, `${authorityName}_${index}_note`),
      previousOwnerName,
      previousOwnerUserId
    };
  });

  return events.length ? events : undefined;
}

function snapshotLaunchWorkOrderEscalationHistoryFromPayload(
  value: unknown,
  authorityName: string,
  workOrderCreatedAt: string
): LaunchWorkOrderEscalationEvent[] | undefined {
  const events = optionalRecordArray(value, authorityName).map((event, index) => {
    const createdAt = requiredIsoTimestamp(event.createdAt, `${authorityName}_${index}_created_at`);
    const level = requiredPositiveInteger(event.level, `${authorityName}_${index}_level`);

    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_created`,
      candidate: createdAt,
      minimum: workOrderCreatedAt
    });

    return {
      actorId: requiredString(event.actorId, `${authorityName}_${index}_actor_id`),
      actorName: requiredString(event.actorName, `${authorityName}_${index}_actor_name`),
      createdAt,
      id: requiredString(event.id, `${authorityName}_${index}_id`),
      level,
      notificationId: optionalSettingString(
        event.notificationId,
        `${authorityName}_${index}_notification_id`
      ),
      reason: requiredString(event.reason, `${authorityName}_${index}_reason`)
    };
  });

  return events.length ? events : undefined;
}

function snapshotLaunchWorkOrderSlaEventsFromPayload(
  value: unknown,
  authorityName: string,
  workOrderCreatedAt: string
): LaunchWorkOrderSlaEvent[] | undefined {
  const events = optionalRecordArray(value, authorityName).map((event, index) => {
    const createdAt = requiredIsoTimestamp(event.createdAt, `${authorityName}_${index}_created_at`);
    const previousDueAt = optionalSettingTimestamp(
      event.previousDueAt,
      `${authorityName}_${index}_previous_due_at`
    );
    const nextDueAt = optionalSettingTimestamp(
      event.nextDueAt,
      `${authorityName}_${index}_next_due_at`
    );
    const type = requiredEnumValue(
      event.type,
      launchWorkOrderSlaEventTypes,
      `${authorityName}_${index}_type`
    );

    assertSnapshotTimestampOnOrAfter({
      authorityName: `${authorityName}_${index}_created`,
      candidate: createdAt,
      minimum: workOrderCreatedAt
    });

    if (type === "due_date_changed" && (!previousDueAt || !nextDueAt)) {
      throw new Error("snapshot_launch_work_order_sla_event_lifecycle_authority_invalid");
    }

    return {
      actorId: requiredString(event.actorId, `${authorityName}_${index}_actor_id`),
      actorName: requiredString(event.actorName, `${authorityName}_${index}_actor_name`),
      createdAt,
      id: requiredString(event.id, `${authorityName}_${index}_id`),
      message: requiredString(event.message, `${authorityName}_${index}_message`),
      nextDueAt,
      notificationId: optionalSettingString(
        event.notificationId,
        `${authorityName}_${index}_notification_id`
      ),
      previousDueAt,
      type
    };
  });

  return events.length ? events : undefined;
}

function snapshotLaunchWorkOrderFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): LaunchWorkOrder {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_launch_work_order",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    launchWorkOrderStatuses,
    "snapshot_launch_work_order_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_launch_work_order",
    payloadStatus: status,
    row: input.row,
    statuses: launchWorkOrderStatuses
  });

  const title = requiredString(input.payload.title, "snapshot_launch_work_order_title");
  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_launch_work_order",
    row: input.row,
    title
  });

  const createdAt = requiredIsoTimestamp(
    input.payload.createdAt,
    "snapshot_launch_work_order_created_at"
  );
  const dueAt = requiredIsoTimestamp(input.payload.dueAt, "snapshot_launch_work_order_due_at");
  const updatedAt = optionalSettingTimestamp(
    input.payload.updatedAt,
    "snapshot_launch_work_order_updated_at"
  );
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_launch_work_order_completed_at"
  );
  const slaBreachedAt = optionalSettingTimestamp(
    input.payload.slaBreachedAt,
    "snapshot_launch_work_order_sla_breached_at"
  );
  const slaStatus = optionalSettingEnumValue(
    input.payload.slaStatus,
    launchWorkOrderSlaStatuses,
    "snapshot_launch_work_order_sla_status"
  );
  const ownerUserId = optionalSettingString(
    input.payload.ownerUserId,
    "snapshot_launch_work_order_owner_user_id"
  );
  const ownerName = optionalSettingString(
    input.payload.ownerName,
    "snapshot_launch_work_order_owner_name"
  );

  assertSnapshotOptionalIdentityPair({
    authorityName: "snapshot_launch_work_order_owner",
    left: ownerUserId,
    right: ownerName
  });

  for (const [authorityName, candidate] of [
    ["snapshot_launch_work_order_due", dueAt],
    ["snapshot_launch_work_order_updated", updatedAt],
    ["snapshot_launch_work_order_completed", completedAt],
    ["snapshot_launch_work_order_sla_breached", slaBreachedAt]
  ] as const) {
    assertSnapshotTimestampOnOrAfter({
      authorityName,
      candidate,
      minimum: createdAt
    });
  }

  if (
    (status === "completed" && !completedAt) ||
    (status !== "completed" && completedAt) ||
    (slaStatus === "breached" && !slaBreachedAt)
  ) {
    throw new Error("snapshot_launch_work_order_lifecycle_authority_invalid");
  }

  const escalationHistory = snapshotLaunchWorkOrderEscalationHistoryFromPayload(
    input.payload.escalationHistory,
    "snapshot_launch_work_order_escalation_history",
    createdAt
  );
  const escalationLevel = optionalSettingNonNegativeInteger(
    input.payload.escalationLevel,
    "snapshot_launch_work_order_escalation_level"
  );
  const maxEscalationHistoryLevel = Math.max(
    0,
    ...(escalationHistory ?? []).map((event) => event.level)
  );

  if (
    (status === "blocked" && !escalationLevel && !escalationHistory?.length) ||
    (escalationLevel !== undefined && escalationLevel < maxEscalationHistoryLevel)
  ) {
    throw new Error("snapshot_launch_work_order_escalation_authority_invalid");
  }

  return {
    assignmentHistory: snapshotLaunchWorkOrderAssignmentHistoryFromPayload(
      input.payload.assignmentHistory,
      "snapshot_launch_work_order_assignment_history",
      createdAt
    ),
    category: requiredEnumValue(
      input.payload.category,
      launchWorkOrderCategories,
      "snapshot_launch_work_order_category"
    ),
    completedAt,
    createdAt,
    description: requiredString(
      input.payload.description,
      "snapshot_launch_work_order_description"
    ),
    dueAt,
    escalationHistory,
    escalationLevel,
    id,
    organizationUnitId: requiredString(
      input.payload.organizationUnitId,
      "snapshot_launch_work_order_organization_unit_id"
    ),
    organizationUnitName: requiredString(
      input.payload.organizationUnitName,
      "snapshot_launch_work_order_organization_unit_name"
    ),
    ownerName,
    ownerUserId,
    priority: requiredEnumValue(
      input.payload.priority,
      launchWorkOrderPriorities,
      "snapshot_launch_work_order_priority"
    ),
    slaBreachedAt,
    slaEvents: snapshotLaunchWorkOrderSlaEventsFromPayload(
      input.payload.slaEvents,
      "snapshot_launch_work_order_sla_events",
      createdAt
    ),
    slaStatus,
    sourceAction: optionalSettingEnumValue(
      input.payload.sourceAction,
      districtLaunchUnitActions,
      "snapshot_launch_work_order_source_action"
    ),
    sourceApprovalRequirementId: optionalSettingString(
      input.payload.sourceApprovalRequirementId,
      "snapshot_launch_work_order_source_approval_requirement_id"
    ),
    sourceNotificationId: optionalSettingString(
      input.payload.sourceNotificationId,
      "snapshot_launch_work_order_source_notification_id"
    ),
    sourcePolicyViolationId: optionalSettingString(
      input.payload.sourcePolicyViolationId,
      "snapshot_launch_work_order_source_policy_violation_id"
    ),
    status,
    tenantId: input.tenantExternalKey,
    title,
    updatedAt
  };
}

export function snapshotOperationalWorkflowCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotOperationalWorkflowCollections {
  const collections: SnapshotOperationalWorkflowCollections = {
    adminNotifications: [],
    enterpriseIncidents: [],
    launchWorkOrders: [],
    reviewTasks: [],
    sessionPolicyExceptionApprovals: []
  };

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_operational_workflow_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotOperationalWorkflowRecordTypeSet,
      "snapshot_operational_workflow_record_type"
    );

    if (recordType === "admin_notification") {
      collections.adminNotifications.push(
        snapshotAdminNotificationFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "enterprise_incident") {
      collections.enterpriseIncidents.push(
        snapshotEnterpriseIncidentFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "launch_work_order") {
      collections.launchWorkOrders.push(
        snapshotLaunchWorkOrderFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "review_task") {
      collections.reviewTasks.push(
        snapshotReviewTaskFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    collections.sessionPolicyExceptionApprovals.push(
      snapshotSessionPolicyExceptionApprovalFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      })
    );
  }

  return collections;
}

type SnapshotImplementationLifecycleCollections = Pick<
  WorkerSnapshotCoreAuthority<SnapshotReadModelSessionAuthority>,
  | "customerSuccessPlan"
  | "implementationChecklist"
  | "implementationSummary"
  | "launchReadiness"
  | "launchSlaDigests"
  | "tenantHealth"
>;

function requiredFiniteNumber(value: unknown, authorityName: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return value;
}

function requiredBoundedNumber(
  value: unknown,
  authorityName: string,
  min: number,
  max: number
): number {
  const numeric = requiredFiniteNumber(value, authorityName);

  if (numeric < min || numeric > max) {
    throw new Error(`${authorityName}_number_authority_invalid`);
  }

  return numeric;
}

function requiredUniqueStringArray(value: unknown, authorityName: string): string[] {
  const items = requiredStringArray(value, authorityName);

  if (new Set(items).size !== items.length) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return items;
}

function assertSnapshotSingletonPayloadIdentity(input: {
  authorityName: string;
  expectedExternalKey: string;
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): void {
  const externalKey = requiredString(input.row.external_key, `${input.authorityName}_external_key`);
  const tenantId = requiredString(input.payload.tenantId, `${input.authorityName}_tenant_id`);

  if (externalKey !== input.expectedExternalKey || tenantId !== input.tenantExternalKey) {
    throw new Error(`${input.authorityName}_identity_authority_invalid`);
  }
}

function snapshotImplementationChecklistItemFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown; title?: unknown };
  tenantExternalKey: string;
}): ImplementationChecklistItem {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_implementation_checklist_item",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    implementationStepStatuses,
    "snapshot_implementation_checklist_item_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_implementation_checklist_item",
    payloadStatus: status,
    row: input.row,
    statuses: implementationStepStatuses
  });

  const title = requiredString(
    input.payload.title,
    "snapshot_implementation_checklist_item_title"
  );
  assertSnapshotRowTitleMatches({
    authorityName: "snapshot_implementation_checklist_item",
    row: input.row,
    title
  });

  const dueAt = optionalSettingTimestamp(
    input.payload.dueAt,
    "snapshot_implementation_checklist_item_due_at"
  );
  const completedAt = optionalSettingTimestamp(
    input.payload.completedAt,
    "snapshot_implementation_checklist_item_completed_at"
  );
  const updatedAt = optionalSettingTimestamp(
    input.payload.updatedAt,
    "snapshot_implementation_checklist_item_updated_at"
  );
  const blockerNote = optionalSettingString(
    input.payload.blockerNote,
    "snapshot_implementation_checklist_item_blocker_note"
  );

  if (
    (completedAt && updatedAt && Date.parse(updatedAt) < Date.parse(completedAt)) ||
    (status === "completed" && !completedAt) ||
    (status !== "completed" && completedAt) ||
    (status === "blocked" && !blockerNote) ||
    (status !== "blocked" && blockerNote)
  ) {
    throw new Error("snapshot_implementation_checklist_item_lifecycle_authority_invalid");
  }

  return {
    blockerNote,
    category: requiredEnumValue(
      input.payload.category,
      implementationStepCategories,
      "snapshot_implementation_checklist_item_category"
    ),
    completedAt,
    description: requiredString(
      input.payload.description,
      "snapshot_implementation_checklist_item_description"
    ),
    dueAt,
    id,
    ownerRole: requiredEnumValue(
      input.payload.ownerRole,
      enterpriseRoles,
      "snapshot_implementation_checklist_item_owner_role"
    ),
    required: requiredBoolean(
      input.payload.required,
      "snapshot_implementation_checklist_item_required"
    ),
    status,
    tenantId: input.tenantExternalKey,
    title,
    updatedAt
  };
}

function snapshotImplementationSummaryFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): ImplementationChecklistSummary {
  assertSnapshotSingletonPayloadIdentity({
    authorityName: "snapshot_implementation_summary",
    expectedExternalKey: "implementation_summary",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });

  const total = requiredNonNegativeInteger(input.payload.total, "snapshot_implementation_summary_total");
  const completed = requiredNonNegativeInteger(
    input.payload.completed,
    "snapshot_implementation_summary_completed"
  );
  const blocked = requiredNonNegativeInteger(
    input.payload.blocked,
    "snapshot_implementation_summary_blocked"
  );
  const requiredRemaining = requiredNonNegativeInteger(
    input.payload.requiredRemaining,
    "snapshot_implementation_summary_required_remaining"
  );
  const percentComplete = requiredPercent(
    input.payload.percentComplete,
    "snapshot_implementation_summary_percent_complete"
  );

  if (completed + blocked > total || requiredRemaining > total) {
    throw new Error("snapshot_implementation_summary_lifecycle_authority_invalid");
  }

  return {
    blocked,
    completed,
    nextMilestone: optionalSettingString(
      input.payload.nextMilestone,
      "snapshot_implementation_summary_next_milestone"
    ),
    percentComplete,
    requiredRemaining,
    total
  };
}

function snapshotLaunchReadinessCheckFromPayload(
  value: unknown,
  authorityName: string
): LaunchReadinessCheck {
  const check = requiredRecord(value, authorityName);
  const status = requiredEnumValue(
    check.status,
    launchReadinessCheckStatuses,
    `${authorityName}_status`
  );
  const blocking = requiredBoolean(check.blocking, `${authorityName}_blocking`);
  const evidence = optionalSettingString(check.evidence, `${authorityName}_evidence`);

  if ((status === "blocked" && !blocking) || (status !== "passed" && !evidence)) {
    throw new Error("snapshot_launch_readiness_check_lifecycle_authority_invalid");
  }

  return {
    blocking,
    category: requiredEnumValue(
      check.category,
      launchReadinessCheckCategories,
      `${authorityName}_category`
    ),
    evidence,
    id: requiredString(check.id, `${authorityName}_id`),
    message: requiredString(check.message, `${authorityName}_message`),
    status,
    title: requiredString(check.title, `${authorityName}_title`)
  };
}

function snapshotLaunchReadinessFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): LaunchReadinessReport {
  assertSnapshotSingletonPayloadIdentity({
    authorityName: "snapshot_launch_readiness",
    expectedExternalKey: "launch_readiness",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });

  const checks = requiredRecordArray(
    input.payload.checks,
    "snapshot_launch_readiness_checks"
  ).map((check, index) =>
    snapshotLaunchReadinessCheckFromPayload(check, `snapshot_launch_readiness_check_${index}`)
  );
  const blockers = requiredNonNegativeInteger(
    input.payload.blockers,
    "snapshot_launch_readiness_blockers"
  );
  const warnings = requiredNonNegativeInteger(
    input.payload.warnings,
    "snapshot_launch_readiness_warnings"
  );
  const requiredSteps = requiredNonNegativeInteger(
    input.payload.requiredSteps,
    "snapshot_launch_readiness_required_steps"
  );
  const completedRequiredSteps = requiredNonNegativeInteger(
    input.payload.completedRequiredSteps,
    "snapshot_launch_readiness_completed_required_steps"
  );
  const actualBlockers = checks.filter(
    (check) => check.blocking && check.status === "blocked"
  ).length;
  const actualWarnings = checks.filter((check) => check.status === "warning").length;
  const ready = requiredBoolean(input.payload.ready, "snapshot_launch_readiness_ready");

  if (
    blockers !== actualBlockers ||
    warnings !== actualWarnings ||
    completedRequiredSteps > requiredSteps ||
    ready !== (blockers === 0) ||
    (requiredSteps > 0 && !checks.length)
  ) {
    throw new Error("snapshot_launch_readiness_counter_authority_invalid");
  }

  return {
    blockers,
    checks,
    completedRequiredSteps,
    generatedAt: requiredIsoTimestamp(
      input.payload.generatedAt,
      "snapshot_launch_readiness_generated_at"
    ),
    ready,
    requiredSteps,
    warnings
  };
}

function snapshotLaunchOperationsPolicyFromPayload(
  value: unknown,
  authorityName: string
): LaunchOperationsPolicy {
  const policy = requiredRecord(value, authorityName);

  return {
    autoReviewEnabled: requiredBoolean(
      policy.autoReviewEnabled,
      `${authorityName}_auto_review_enabled`
    ),
    dueSoonHours: requiredPositiveInteger(policy.dueSoonHours, `${authorityName}_due_soon_hours`),
    escalateOverdueHours: requiredPositiveInteger(
      policy.escalateOverdueHours,
      `${authorityName}_escalate_overdue_hours`
    ),
    notifyOnDueSoon: requiredBoolean(policy.notifyOnDueSoon, `${authorityName}_notify_on_due_soon`),
    notifyOnOverdue: requiredBoolean(policy.notifyOnOverdue, `${authorityName}_notify_on_overdue`),
    updatedAt: optionalSettingTimestamp(policy.updatedAt, `${authorityName}_updated_at`)
  };
}

function snapshotLaunchSlaDigestFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): LaunchSlaMonitorDigest {
  const id = snapshotOperationalPayloadIdentity({
    authorityName: "snapshot_launch_sla_digest",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });
  const status = requiredEnumValue(
    input.payload.status,
    launchSlaMonitorStatuses,
    "snapshot_launch_sla_digest_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_launch_sla_digest",
    payloadStatus: status,
    row: input.row,
    statuses: launchSlaMonitorStatuses
  });

  const failureReason = optionalSettingString(
    input.payload.failureReason,
    "snapshot_launch_sla_digest_failure_reason"
  );
  const runtimeMs = optionalSettingNonNegativeInteger(
    input.payload.runtimeMs,
    "snapshot_launch_sla_digest_runtime_ms"
  );
  const timeoutMs = optionalSettingNonNegativeInteger(
    input.payload.timeoutMs,
    "snapshot_launch_sla_digest_timeout_ms"
  );

  if (
    (status === "failed" && !failureReason) ||
    (status !== "failed" && failureReason) ||
    (runtimeMs !== undefined && timeoutMs !== undefined && runtimeMs > timeoutMs)
  ) {
    throw new Error("snapshot_launch_sla_digest_lifecycle_authority_invalid");
  }

  return {
    actorId: requiredString(input.payload.actorId, "snapshot_launch_sla_digest_actor_id"),
    actorName: requiredString(input.payload.actorName, "snapshot_launch_sla_digest_actor_name"),
    breached: requiredNonNegativeInteger(
      input.payload.breached,
      "snapshot_launch_sla_digest_breached"
    ),
    createdAt: requiredIsoTimestamp(
      input.payload.createdAt,
      "snapshot_launch_sla_digest_created_at"
    ),
    dueSoon: requiredNonNegativeInteger(
      input.payload.dueSoon,
      "snapshot_launch_sla_digest_due_soon"
    ),
    escalated: requiredNonNegativeInteger(
      input.payload.escalated,
      "snapshot_launch_sla_digest_escalated"
    ),
    eventsCreated: requiredNonNegativeInteger(
      input.payload.eventsCreated,
      "snapshot_launch_sla_digest_events_created"
    ),
    failureReason,
    id,
    note: optionalSettingString(input.payload.note, "snapshot_launch_sla_digest_note"),
    notificationsCreated: requiredNonNegativeInteger(
      input.payload.notificationsCreated,
      "snapshot_launch_sla_digest_notifications_created"
    ),
    overdue: requiredNonNegativeInteger(
      input.payload.overdue,
      "snapshot_launch_sla_digest_overdue"
    ),
    policy: snapshotLaunchOperationsPolicyFromPayload(
      input.payload.policy,
      "snapshot_launch_sla_digest_policy"
    ),
    recommendedActions: requiredStringArray(
      input.payload.recommendedActions,
      "snapshot_launch_sla_digest_recommended_actions"
    ),
    runtimeMs,
    status,
    tenantId: input.tenantExternalKey,
    timeoutMs,
    trigger: requiredEnumValue(
      input.payload.trigger,
      launchSlaMonitorTriggers,
      "snapshot_launch_sla_digest_trigger"
    ),
    workOrderIds: requiredUniqueStringArray(
      input.payload.workOrderIds,
      "snapshot_launch_sla_digest_work_order_ids"
    )
  };
}

function snapshotTenantHealthSignalFromPayload(
  value: unknown,
  authorityName: string
): TenantHealthSignal {
  const signal = requiredRecord(value, authorityName);
  const status = requiredEnumValue(
    signal.status,
    tenantHealthSignalStatuses,
    `${authorityName}_status`
  );
  const evidence = optionalSettingString(signal.evidence, `${authorityName}_evidence`);

  if (status !== "positive" && !evidence) {
    throw new Error("snapshot_tenant_health_signal_lifecycle_authority_invalid");
  }

  return {
    evidence,
    id: requiredString(signal.id, `${authorityName}_id`),
    label: requiredString(signal.label, `${authorityName}_label`),
    message: requiredString(signal.message, `${authorityName}_message`),
    scoreImpact: requiredBoundedNumber(signal.scoreImpact, `${authorityName}_score_impact`, -100, 100),
    status
  };
}

function snapshotTenantHealthFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow & { status?: unknown };
  tenantExternalKey: string;
}): TenantHealthScore {
  assertSnapshotSingletonPayloadIdentity({
    authorityName: "snapshot_tenant_health",
    expectedExternalKey: "tenant_health",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });

  const status = requiredEnumValue(
    input.payload.status,
    tenantHealthStatuses,
    "snapshot_tenant_health_status"
  );

  assertSnapshotRowStatusMatches({
    authorityName: "snapshot_tenant_health",
    payloadStatus: status,
    row: input.row,
    statuses: tenantHealthStatuses
  });

  const generatedAt = requiredIsoTimestamp(
    input.payload.generatedAt,
    "snapshot_tenant_health_generated_at"
  );
  const renewalAt = requiredIsoTimestamp(input.payload.renewalAt, "snapshot_tenant_health_renewal_at");
  const daysToRenewal = requiredNonNegativeInteger(
    input.payload.daysToRenewal,
    "snapshot_tenant_health_days_to_renewal"
  );
  const reviewedAt = optionalSettingTimestamp(
    input.payload.reviewedAt,
    "snapshot_tenant_health_reviewed_at"
  );
  const reviewedByName = optionalSettingString(
    input.payload.reviewedByName,
    "snapshot_tenant_health_reviewed_by_name"
  );
  const signals = requiredRecordArray(
    input.payload.signals,
    "snapshot_tenant_health_signals"
  ).map((signal, index) =>
    snapshotTenantHealthSignalFromPayload(signal, `snapshot_tenant_health_signal_${index}`)
  );
  const recommendedActions = requiredStringArray(
    input.payload.recommendedActions,
    "snapshot_tenant_health_recommended_actions"
  );
  const computedDaysToRenewal = Math.max(
    0,
    Math.ceil((Date.parse(renewalAt) - Date.parse(generatedAt)) / 86_400_000)
  );

  if (
    !signals.length ||
    daysToRenewal !== computedDaysToRenewal ||
    Boolean(reviewedAt) !== Boolean(reviewedByName) ||
    (status !== "healthy" && !recommendedActions.length)
  ) {
    throw new Error("snapshot_tenant_health_lifecycle_authority_invalid");
  }

  return {
    daysToRenewal,
    generatedAt,
    recommendedActions,
    renewalAt,
    reviewedAt,
    reviewedByName,
    score: requiredPercent(input.payload.score, "snapshot_tenant_health_score"),
    signals,
    status
  };
}

function snapshotCustomerSuccessMilestoneFromPayload(
  value: unknown,
  authorityName: string,
  planUpdatedAt: string
): CustomerSuccessMilestone {
  const milestone = requiredRecord(value, authorityName);
  const status = requiredEnumValue(
    milestone.status,
    customerSuccessMilestoneStatuses,
    `${authorityName}_status`
  );
  const dueAt = optionalSettingTimestamp(milestone.dueAt, `${authorityName}_due_at`);
  const completedAt = optionalSettingTimestamp(
    milestone.completedAt,
    `${authorityName}_completed_at`
  );
  const updatedAt = optionalSettingTimestamp(milestone.updatedAt, `${authorityName}_updated_at`);
  const note = optionalSettingString(milestone.note, `${authorityName}_note`);

  if (
    (completedAt && updatedAt && Date.parse(updatedAt) < Date.parse(completedAt)) ||
    (updatedAt && Date.parse(updatedAt) > Date.parse(planUpdatedAt)) ||
    (status === "completed" && !completedAt) ||
    (status !== "completed" && completedAt) ||
    (status === "blocked" && !note)
  ) {
    throw new Error("snapshot_customer_success_milestone_lifecycle_authority_invalid");
  }

  return {
    completedAt,
    dueAt,
    id: requiredString(milestone.id, `${authorityName}_id`),
    note,
    ownerRole: requiredEnumValue(
      milestone.ownerRole,
      enterpriseRoles,
      `${authorityName}_owner_role`
    ),
    status,
    title: requiredString(milestone.title, `${authorityName}_title`),
    updatedAt
  };
}

function snapshotCustomerSuccessPlanFromRow(input: {
  payload: Record<string, unknown>;
  row: WorkerSnapshotOperationalRecordRow;
  tenantExternalKey: string;
}): CustomerSuccessPlan {
  assertSnapshotSingletonPayloadIdentity({
    authorityName: "snapshot_customer_success_plan",
    expectedExternalKey: "customer_success_plan",
    payload: input.payload,
    row: input.row,
    tenantExternalKey: input.tenantExternalKey
  });

  const updatedAt = requiredIsoTimestamp(
    input.payload.updatedAt,
    "snapshot_customer_success_plan_updated_at"
  );
  const milestones = requiredRecordArray(
    input.payload.milestones,
    "snapshot_customer_success_plan_milestones"
  ).map((milestone, index) =>
    snapshotCustomerSuccessMilestoneFromPayload(
      milestone,
      `snapshot_customer_success_plan_milestone_${index}`,
      updatedAt
    )
  );
  const goals = requiredUniqueNonEmptyStringArray(
    input.payload.goals,
    "snapshot_customer_success_plan_goals"
  );

  if (!milestones.length) {
    throw new Error("snapshot_customer_success_plan_lifecycle_authority_invalid");
  }

  return {
    goals,
    lifecycleStage: requiredEnumValue(
      input.payload.lifecycleStage,
      customerSuccessLifecycleStages,
      "snapshot_customer_success_plan_lifecycle_stage"
    ),
    milestones,
    ownerName: requiredString(
      input.payload.ownerName,
      "snapshot_customer_success_plan_owner_name"
    ),
    tenantId: input.tenantExternalKey,
    updatedAt
  };
}

function assertSnapshotImplementationSummaryMatchesChecklist(input: {
  checklist: ImplementationChecklistItem[];
  summary: ImplementationChecklistSummary;
}): void {
  const completed = input.checklist.filter((item) => item.status === "completed").length;
  const blocked = input.checklist.filter((item) => item.status === "blocked").length;
  const requiredRemaining = input.checklist.filter(
    (item) => item.required && item.status !== "completed"
  ).length;
  const percentComplete = input.checklist.length
    ? Math.round((completed / input.checklist.length) * 100)
    : 0;

  if (
    input.summary.total !== input.checklist.length ||
    input.summary.completed !== completed ||
    input.summary.blocked !== blocked ||
    input.summary.requiredRemaining !== requiredRemaining ||
    input.summary.percentComplete !== percentComplete
  ) {
    throw new Error("snapshot_implementation_summary_collection_authority_invalid");
  }
}

function assertSnapshotLaunchReadinessMatchesChecklist(input: {
  checklist: ImplementationChecklistItem[];
  launchReadiness: LaunchReadinessReport;
}): void {
  const requiredSteps = input.checklist.filter((item) => item.required).length;
  const completedRequiredSteps = input.checklist.filter(
    (item) => item.required && item.status === "completed"
  ).length;

  if (
    input.launchReadiness.requiredSteps !== requiredSteps ||
    input.launchReadiness.completedRequiredSteps !== completedRequiredSteps
  ) {
    throw new Error("snapshot_launch_readiness_checklist_authority_invalid");
  }
}

export function snapshotImplementationLifecycleCollectionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): SnapshotImplementationLifecycleCollections {
  const implementationChecklist: ImplementationChecklistItem[] = [];
  const launchSlaDigests: LaunchSlaMonitorDigest[] = [];
  let customerSuccessPlan: CustomerSuccessPlan | undefined;
  let implementationSummary: ImplementationChecklistSummary | undefined;
  let launchReadiness: LaunchReadinessReport | undefined;
  let tenantHealth: TenantHealthScore | undefined;

  for (const row of input.rows) {
    const record = row as WorkerSnapshotOperationalRecordRow & {
      status?: unknown;
      title?: unknown;
    };
    const payload = requiredRecord(record.payload, "snapshot_implementation_lifecycle_payload");
    const recordType = requiredEnumValue(
      record.record_type,
      snapshotImplementationLifecycleRecordTypeSet,
      "snapshot_implementation_lifecycle_record_type"
    );

    if (recordType === "implementation_checklist_item") {
      implementationChecklist.push(
        snapshotImplementationChecklistItemFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "implementation_summary") {
      if (implementationSummary) {
        throw new Error("snapshot_implementation_summary_singleton_authority_invalid");
      }
      implementationSummary = snapshotImplementationSummaryFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      });
      continue;
    }

    if (recordType === "launch_readiness") {
      if (launchReadiness) {
        throw new Error("snapshot_launch_readiness_singleton_authority_invalid");
      }
      launchReadiness = snapshotLaunchReadinessFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      });
      continue;
    }

    if (recordType === "launch_sla_digest") {
      launchSlaDigests.push(
        snapshotLaunchSlaDigestFromRow({
          payload,
          row: record,
          tenantExternalKey: input.tenantExternalKey
        })
      );
      continue;
    }

    if (recordType === "tenant_health") {
      if (tenantHealth) {
        throw new Error("snapshot_tenant_health_singleton_authority_invalid");
      }
      tenantHealth = snapshotTenantHealthFromRow({
        payload,
        row: record,
        tenantExternalKey: input.tenantExternalKey
      });
      continue;
    }

    if (customerSuccessPlan) {
      throw new Error("snapshot_customer_success_plan_singleton_authority_invalid");
    }
    customerSuccessPlan = snapshotCustomerSuccessPlanFromRow({
      payload,
      row: record,
      tenantExternalKey: input.tenantExternalKey
    });
  }

  if (!implementationChecklist.length) {
    throw new Error("snapshot_implementation_checklist_collection_authority_missing");
  }

  if (!implementationSummary || !launchReadiness || !tenantHealth || !customerSuccessPlan) {
    throw new Error("snapshot_implementation_lifecycle_singleton_authority_missing");
  }

  assertSnapshotImplementationSummaryMatchesChecklist({
    checklist: implementationChecklist,
    summary: implementationSummary
  });
  assertSnapshotLaunchReadinessMatchesChecklist({
    checklist: implementationChecklist,
    launchReadiness
  });

  return {
    customerSuccessPlan,
    implementationChecklist,
    implementationSummary,
    launchReadiness,
    launchSlaDigests,
    tenantHealth
  };
}

function snapshotStableOperationalCollectionKey(
  row: WorkerSnapshotOperationalRecordRow,
  payload: Record<string, unknown>,
  authorityName: string
): string {
  return optionalString(payload.id) ??
    optionalString(payload.role) ??
    requiredString(row.external_key, authorityName);
}

function optionalUniqueStringArray(value: unknown, authorityName: string): string[] | undefined {
  const items = optionalStringArray(value, authorityName);

  if (!items.length) {
    return undefined;
  }

  const uniqueItems = Array.from(new Set(items));

  if (uniqueItems.length !== items.length) {
    throw new Error(`${authorityName}_authority_invalid`);
  }

  return uniqueItems;
}

function snapshotCompliancePolicyVersionFromRecord(
  value: unknown,
  authorityName: string
): CompliancePolicyRuleVersion {
  const version = requiredRecord(value, authorityName);

  return {
    approvalStatus: requiredEnumValue(
      version.approvalStatus,
      policyRuleApprovalStatuses,
      `${authorityName}_approval_status`
    ),
    approvedAt: optionalSettingTimestamp(version.approvedAt, `${authorityName}_approved_at`),
    approvedByName: optionalSettingString(
      version.approvedByName,
      `${authorityName}_approved_by_name`
    ),
    changeSummary: optionalSettingString(
      version.changeSummary,
      `${authorityName}_change_summary`
    ),
    createdAt: requiredIsoTimestamp(version.createdAt, `${authorityName}_created_at`),
    effect: requiredEnumValue(version.effect, policyEffects, `${authorityName}_effect`),
    effectiveAt: optionalSettingTimestamp(version.effectiveAt, `${authorityName}_effective_at`),
    organizationUnitIds: optionalUniqueStringArray(
      version.organizationUnitIds,
      `${authorityName}_organization_unit_ids`
    ),
    severity: requiredEnumValue(version.severity, policySeverities, `${authorityName}_severity`),
    status: requiredEnumValue(version.status, policyRuleStatuses, `${authorityName}_status`),
    version: requiredPositiveInteger(version.version, `${authorityName}_version`)
  };
}

export function snapshotCompliancePoliciesFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): CompliancePolicyRule[] {
  if (!input.rows.length) {
    throw new Error("snapshot_compliance_policy_collection_authority_missing");
  }

  return input.rows.map((row) => {
    const policyRow = row as WorkerSnapshotOperationalRecordRow;
    const payload = requiredRecord(policyRow.payload, "snapshot_compliance_policy_payload");
    const stableKey = snapshotStableOperationalCollectionKey(
      policyRow,
      payload,
      "snapshot_compliance_policy_external_key"
    );
    const id = requiredString(payload.id, "snapshot_compliance_policy_id");
    const tenantId = optionalSettingString(
      payload.tenantId,
      "snapshot_compliance_policy_tenant_id"
    );

    if (id !== stableKey) {
      throw new Error("snapshot_compliance_policy_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_compliance_policy_tenant_authority_mismatch");
    }

    const version = optionalSettingPositiveInteger(
      payload.version,
      "snapshot_compliance_policy_version"
    );
    const previousVersion = optionalSettingPositiveInteger(
      payload.previousVersion,
      "snapshot_compliance_policy_previous_version"
    );

    if (version !== undefined && previousVersion !== undefined && previousVersion >= version) {
      throw new Error("snapshot_compliance_policy_version_authority_invalid");
    }

    return {
      action: requiredEnumValue(
        payload.action,
        policyActions,
        "snapshot_compliance_policy_action"
      ),
      approvalStatus: optionalSettingEnumValue(
        payload.approvalStatus,
        policyRuleApprovalStatuses,
        "snapshot_compliance_policy_approval_status"
      ),
      approvedAt: optionalSettingTimestamp(
        payload.approvedAt,
        "snapshot_compliance_policy_approved_at"
      ),
      approvedByName: optionalSettingString(
        payload.approvedByName,
        "snapshot_compliance_policy_approved_by_name"
      ),
      changeSummary: optionalSettingString(
        payload.changeSummary,
        "snapshot_compliance_policy_change_summary"
      ),
      description: requiredString(payload.description, "snapshot_compliance_policy_description"),
      effect: requiredEnumValue(
        payload.effect,
        policyEffects,
        "snapshot_compliance_policy_effect"
      ),
      effectiveAt: optionalSettingTimestamp(
        payload.effectiveAt,
        "snapshot_compliance_policy_effective_at"
      ),
      id,
      name: requiredString(payload.name, "snapshot_compliance_policy_name"),
      organizationUnitIds: optionalUniqueStringArray(
        payload.organizationUnitIds,
        "snapshot_compliance_policy_organization_unit_ids"
      ),
      previousVersion,
      rollbackVersion: optionalSettingPositiveInteger(
        payload.rollbackVersion,
        "snapshot_compliance_policy_rollback_version"
      ),
      severity: requiredEnumValue(
        payload.severity,
        policySeverities,
        "snapshot_compliance_policy_severity"
      ),
      status: requiredEnumValue(
        payload.status,
        policyRuleStatuses,
        "snapshot_compliance_policy_status"
      ),
      tenantId: input.tenantExternalKey,
      updatedAt: optionalSettingTimestamp(
        payload.updatedAt,
        "snapshot_compliance_policy_updated_at"
      ),
      version,
      versionHistory: payload.versionHistory === undefined || payload.versionHistory === null
        ? undefined
        : requiredRecordArray(
            payload.versionHistory,
            "snapshot_compliance_policy_version_history"
          ).map((versionRecord) =>
            snapshotCompliancePolicyVersionFromRecord(
              versionRecord,
              "snapshot_compliance_policy_version_history"
            )
          )
    };
  });
}

export function snapshotPolicyViolationsFromRows(input: {
  policyDecisions: PolicyDecision[];
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): PolicyViolation[] {
  const decisionsById = new Map(
    input.policyDecisions.map((decision) => [decision.id, decision])
  );

  return input.rows.map((row) => {
    const violationRow = row as WorkerSnapshotOperationalRecordRow;
    const payload = requiredRecord(violationRow.payload, "snapshot_policy_violation_payload");
    const stableKey = snapshotStableOperationalCollectionKey(
      violationRow,
      payload,
      "snapshot_policy_violation_external_key"
    );
    const id = requiredString(payload.id, "snapshot_policy_violation_id");
    const tenantId = optionalSettingString(
      payload.tenantId,
      "snapshot_policy_violation_tenant_id"
    );
    const decisionId = requiredString(
      payload.decisionId,
      "snapshot_policy_violation_decision_id"
    );
    const decision = decisionsById.get(decisionId);

    if (id !== stableKey) {
      throw new Error("snapshot_policy_violation_external_key_authority_mismatch");
    }

    if (tenantId && tenantId !== input.tenantExternalKey) {
      throw new Error("snapshot_policy_violation_tenant_authority_mismatch");
    }

    if (!decision) {
      throw new Error("snapshot_policy_violation_decision_authority_missing");
    }

    const action = requiredEnumValue(
      payload.action,
      policyActions,
      "snapshot_policy_violation_action"
    );
    const actorId = requiredString(payload.actorId, "snapshot_policy_violation_actor_id");
    const actorName = requiredString(payload.actorName, "snapshot_policy_violation_actor_name");
    const entityType = requiredEnumValue(
      payload.entityType,
      policyEntityTypes,
      "snapshot_policy_violation_entity_type"
    );
    const entityId = optionalSettingString(
      payload.entityId,
      "snapshot_policy_violation_entity_id"
    );
    const reasons = requiredNonEmptyStringArray(
      payload.reasons,
      "snapshot_policy_violation_reasons"
    );
    const createdAt = requiredIsoTimestamp(
      payload.createdAt,
      "snapshot_policy_violation_created_at"
    );

    if (
      action !== decision.action ||
      actorId !== decision.actorId ||
      actorName !== decision.actorName ||
      entityType !== decision.entityType ||
      entityId !== decision.entityId ||
      createdAt !== decision.createdAt ||
      JSON.stringify(reasons) !== JSON.stringify(decision.reasons)
    ) {
      throw new Error("snapshot_policy_violation_decision_authority_mismatch");
    }

    const status = requiredEnumValue(
      payload.status,
      policyViolationStatuses,
      "snapshot_policy_violation_status"
    );
    const acknowledgedAt = optionalSettingTimestamp(
      payload.acknowledgedAt,
      "snapshot_policy_violation_acknowledged_at"
    );
    const acknowledgedBy = optionalSettingString(
      payload.acknowledgedBy,
      "snapshot_policy_violation_acknowledged_by"
    );
    const resolvedAt = optionalSettingTimestamp(
      payload.resolvedAt,
      "snapshot_policy_violation_resolved_at"
    );
    const resolvedBy = optionalSettingString(
      payload.resolvedBy,
      "snapshot_policy_violation_resolved_by"
    );
    const resolutionNote = optionalSettingString(
      payload.resolutionNote,
      "snapshot_policy_violation_resolution_note"
    );

    if (status === "open" && (
      acknowledgedAt ||
      acknowledgedBy ||
      resolvedAt ||
      resolvedBy ||
      resolutionNote
    )) {
      throw new Error("snapshot_policy_violation_lifecycle_authority_invalid");
    }

    if (status === "acknowledged" && (!acknowledgedAt || !acknowledgedBy || resolvedAt || resolvedBy)) {
      throw new Error("snapshot_policy_violation_lifecycle_authority_invalid");
    }

    if (status === "resolved" && (!resolvedAt || !resolvedBy || !resolutionNote)) {
      throw new Error("snapshot_policy_violation_lifecycle_authority_invalid");
    }

    return {
      acknowledgedAt,
      acknowledgedBy,
      action,
      actorId,
      actorName,
      createdAt,
      decisionId,
      entityId,
      entityType,
      id,
      reasons,
      resolutionNote,
      resolvedAt,
      resolvedBy,
      severity: requiredEnumValue(
        payload.severity,
        policySeverities,
        "snapshot_policy_violation_severity"
      ),
      status,
      tenantId: input.tenantExternalKey
    };
  });
}

function snapshotRolePermissionFromOperationalRow(
  row: WorkerSnapshotOperationalRecordRow
): RolePermissionMatrixItem {
  const payload = requiredRecord(row.payload, "snapshot_role_permission_payload");
  const stableKey = snapshotStableOperationalCollectionKey(
    row,
    payload,
    "snapshot_role_permission_external_key"
  );
  const role = requiredEnumValue(payload.role, enterpriseRoles, "snapshot_role_permission_role");

  if (stableKey !== row.external_key || stableKey !== role) {
    throw new Error("snapshot_role_permission_external_key_authority_mismatch");
  }

  const permissions = requiredNonEmptyStringArray(
    payload.permissions,
    "snapshot_role_permission_permissions"
  );
  const uniquePermissions = new Set(permissions);

  if (
    uniquePermissions.size !== permissions.length ||
    !permissions.every((permission) =>
      enterprisePermissions.has(permission as EnterprisePermission)
    )
  ) {
    throw new Error("snapshot_role_permission_permissions_authority_invalid");
  }

  return {
    description: requiredString(payload.description, "snapshot_role_permission_description"),
    label: requiredString(payload.label, "snapshot_role_permission_label"),
    locked: payload.locked === undefined || payload.locked === null
      ? undefined
      : requiredBoolean(payload.locked, "snapshot_role_permission_locked"),
    permissions: permissions as EnterprisePermission[],
    role
  };
}

export function snapshotRolePermissionsFromRows(rows: QueryResultRow[]): RolePermissionMatrixItem[] {
  const permissions = rows.map((row) =>
    snapshotRolePermissionFromOperationalRow(row as WorkerSnapshotOperationalRecordRow)
  );
  const roles = new Set(permissions.map((item) => item.role));
  const owner = permissions.find((item) => item.role === "owner");

  if (
    roles.size !== enterpriseRoleList.length ||
    !enterpriseRoleList.every((role) => roles.has(role)) ||
    owner?.locked !== true
  ) {
    throw new Error("snapshot_role_permission_matrix_authority_invalid");
  }

  return permissions;
}

export function snapshotIntegrationsFromRows(rows: QueryResultRow[]): LmsIntegration[] {
  return rows.map((row) => {
    const integrationRow = row as WorkerSnapshotIntegrationRow;
    const config = requiredRecord(integrationRow.config, "snapshot_integration_config");
    const status = requiredEnumValue(
      integrationRow.status,
      integrationStatuses,
      "snapshot_integration_status"
    );
    const configStatus = optionalSettingEnumValue(
      config.status,
      integrationStatuses,
      "snapshot_integration_config_status"
    );

    if (configStatus && configStatus !== status) {
      throw new Error("snapshot_integration_status_authority_mismatch");
    }

    return {
      id: requiredString(
        integrationRow.external_key ?? config.id ?? integrationRow.provider_key,
        "snapshot_integration_id"
      ),
      name: requiredEnumValue(
        config.name,
        lmsIntegrationNames,
        "snapshot_integration_name"
      ),
      status,
      description: requiredString(
        config.description,
        "snapshot_integration_description"
      )
    };
  });
}

function requiredAiSafetyFlags(value: unknown): AiSafetyEvaluation["flags"] {
  if (!Array.isArray(value)) {
    throw new Error("snapshot_ai_safety_flags_authority_invalid");
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error("snapshot_ai_safety_flag_authority_invalid");
    }

    return {
      code: requiredString(item.code, "snapshot_ai_safety_flag_code"),
      message: requiredString(item.message, "snapshot_ai_safety_flag_message"),
      severity: requiredEnumValue(
        item.severity,
        aiSafetyFlagSeverities,
        "snapshot_ai_safety_flag_severity"
      )
    };
  });
}

function snapshotAiSafetyRequesterAuthority(
  row: WorkerSnapshotAiSafetyEvaluationRow
): { id?: string; name?: string } {
  if (!optionalString(row.requested_by_user_id)) {
    return {};
  }

  return {
    id: requiredString(
      row.requested_by_external_key ?? row.requested_by_user_id,
      "snapshot_ai_safety_requester_id"
    ),
    name: requiredString(row.requested_by_name, "snapshot_ai_safety_requester_name")
  };
}

export function snapshotAiSafetyEvaluationsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): AiSafetyEvaluation[] {
  return input.rows.map((row) => {
    const evaluationRow = row as WorkerSnapshotAiSafetyEvaluationRow;
    const output = requiredRecord(evaluationRow.output, "snapshot_ai_safety_output");
    const sourceInput = isRecord(evaluationRow.input) ? evaluationRow.input : {};
    const requester = snapshotAiSafetyRequesterAuthority(evaluationRow);

    return {
      checkedAt: requiredIsoTimestamp(
        evaluationRow.completed_at ?? evaluationRow.created_at,
        "snapshot_ai_safety_checked_at"
      ),
      flags: requiredAiSafetyFlags(output.flags),
      generatedById: requester.id,
      generatedByName: requester.name,
      gradeLevel: requiredString(output.gradeLevel, "snapshot_ai_safety_grade_level"),
      id: requiredString(
        evaluationRow.external_key ?? evaluationRow.id,
        "snapshot_ai_safety_evaluation_id"
      ),
      inputFingerprint: requiredString(
        output.inputFingerprint ?? evaluationRow.prompt_hash,
        "snapshot_ai_safety_input_fingerprint"
      ),
      modelProvider: requiredEnumValue(
        evaluationRow.provider_key,
        aiSafetyModelProviders,
        "snapshot_ai_safety_model_provider"
      ),
      promptPolicyVersion: requiredString(
        output.promptPolicyVersion,
        "snapshot_ai_safety_prompt_policy_version"
      ),
      resourceId: requiredString(output.resourceId, "snapshot_ai_safety_resource_id"),
      resourceTitle: requiredString(output.resourceTitle, "snapshot_ai_safety_resource_title"),
      resourceType: requiredString(output.resourceType, "snapshot_ai_safety_resource_type"),
      riskLevel: requiredEnumValue(
        output.riskLevel,
        aiSafetyRiskLevels,
        "snapshot_ai_safety_risk_level"
      ),
      sourceTopic: requiredString(
        output.sourceTopic ?? sourceInput.sourceTopic,
        "snapshot_ai_safety_source_topic"
      ),
      status: requiredEnumValue(
        output.status,
        aiSafetyStatuses,
        "snapshot_ai_safety_status"
      ),
      subject: requiredString(output.subject, "snapshot_ai_safety_subject"),
      teacherReviewRequired: requiredBoolean(
        output.teacherReviewRequired,
        "snapshot_ai_safety_teacher_review_required"
      ),
      tenantId: input.tenantExternalKey
    };
  });
}

function snapshotPolicyDecisionActorAuthority(
  row: WorkerSnapshotPolicyDecisionRow
): { id: string; name: string } {
  if (!optionalString(row.actor_user_id)) {
    const context = isRecord(row.context) ? row.context : {};
    const legacyDecision = isRecord(context.legacyDecision) ? context.legacyDecision : {};
    const legacyActorId =
      optionalString(context.legacyActorId) ??
      optionalString(legacyDecision.actorId);
    const legacyActorName =
      optionalString(context.actorName) ??
      optionalString(legacyDecision.actorName);

    if (!legacyActorId) {
      return { id: "system", name: "System" };
    }

    return {
      id: legacyActorId,
      name: legacyActorName ?? legacyActorId
    };
  }

  return {
    id: requiredString(
      row.actor_external_key ?? row.actor_user_id,
      "snapshot_policy_decision_actor_id"
    ),
    name: requiredString(row.actor_name, "snapshot_policy_decision_actor_name")
  };
}

export function snapshotPolicyDecisionsFromRows(input: {
  rows: QueryResultRow[];
  tenantExternalKey: string;
}): PolicyDecision[] {
  return input.rows.map((row) => {
    const decisionRow = row as WorkerSnapshotPolicyDecisionRow;
    const context = requiredRecord(decisionRow.context, "snapshot_policy_decision_context");
    const effect = requiredEnumValue(
      decisionRow.effect,
      policyEffects,
      "snapshot_policy_decision_effect"
    );
    const allowed = requiredBoolean(context.allowed, "snapshot_policy_decision_allowed");
    const requiresApproval = requiredBoolean(
      context.requiresApproval,
      "snapshot_policy_decision_requires_approval"
    );

    if (allowed !== (effect === "allow")) {
      throw new Error("snapshot_policy_decision_allowed_effect_authority_mismatch");
    }

    if (requiresApproval !== (effect === "require_approval")) {
      throw new Error("snapshot_policy_decision_approval_effect_authority_mismatch");
    }

    const actor = snapshotPolicyDecisionActorAuthority(decisionRow);

    return {
      action: requiredEnumValue(
        decisionRow.action,
        policyActions,
        "snapshot_policy_decision_action"
      ),
      actorId: actor.id,
      actorName: actor.name,
      allowed,
      createdAt: requiredIsoTimestamp(
        decisionRow.created_at,
        "snapshot_policy_decision_created_at"
      ),
      effect,
      entityId: optionalString(context.entityId),
      entityType: requiredEnumValue(
        context.entityType,
        policyEntityTypes,
        "snapshot_policy_decision_entity_type"
      ),
      id: requiredString(
        decisionRow.external_key ?? decisionRow.id,
        "snapshot_policy_decision_id"
      ),
      reasons: requiredNonEmptyStringArray(
        decisionRow.reasons,
        "snapshot_policy_decision_reasons"
      ),
      requestId: optionalString(context.requestId),
      requiresApproval,
      ruleIds: requiredStringArray(
        context.ruleIds,
        "snapshot_policy_decision_rule_ids"
      ),
      tenantId: input.tenantExternalKey
    };
  });
}

function snapshotClassroomRowsFromQueryRows(rows: QueryResultRow[]): WorkerSnapshotClassroomRow[] {
  return rows.map((row) => row as WorkerSnapshotClassroomRow);
}

export function snapshotClassroomsFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): ClassroomGroup[] {
  return snapshotClassroomRowsFromQueryRows(rows).map((row) => ({
    id: requiredString(row.external_key ?? row.id, "snapshot_classroom_external_key"),
    tenantId: tenantExternalKey,
    name: requiredString(row.name, "snapshot_classroom_name"),
    gradeLevel: requiredString(row.grade_level, "snapshot_classroom_grade_level"),
    organizationUnitId: optionalString(row.organization_unit_external_key),
    teacherId: requiredString(
      row.teacher_external_key ?? row.teacher_user_id,
      "snapshot_classroom_teacher_id"
    ),
    studentCount: requiredNonNegativeNumber(row.student_count, "snapshot_classroom_student_count"),
    subjectFocus: requiredSubjectArray(row.subject_focus, "snapshot_classroom_subject_focus")
  }));
}

function snapshotInviterAuthority(row: WorkerSnapshotInvitationRow): { id: string; name: string } {
  return {
    id: requiredString(
      row.invited_by_external_key ?? row.invited_by_user_id,
      "snapshot_invitation_inviter_id"
    ),
    name: requiredString(row.invited_by_name, "snapshot_invitation_inviter_name")
  };
}

export function snapshotInvitationsFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): EnterpriseInvitation[] {
  return rows.map((row) => {
    const invitationRow = row as WorkerSnapshotInvitationRow;
    const metadata = isRecord(invitationRow.metadata) ? invitationRow.metadata : {};
    const inviter = snapshotInviterAuthority(invitationRow);

    return {
      id: requiredString(
        invitationRow.external_key ?? invitationRow.id,
        "snapshot_invitation_external_key"
      ),
      tenantId: tenantExternalKey,
      email: requiredString(invitationRow.email, "snapshot_invitation_email"),
      name: optionalString(invitationRow.name),
      roles: requiredRoleArray(invitationRow.roles, "snapshot_invitation"),
      organizationUnitId: optionalString(invitationRow.organization_unit_external_key),
      status: requiredEnumValue(
        invitationRow.status,
        invitationStatuses,
        "snapshot_invitation_status"
      ),
      tokenPreview: requiredString(
        invitationRow.token_preview,
        "snapshot_invitation_token_preview"
      ),
      invitedById: inviter.id,
      invitedByName: inviter.name,
      createdAt: requiredIsoTimestamp(invitationRow.created_at, "snapshot_invitation_created_at"),
      expiresAt: requiredIsoTimestamp(invitationRow.expires_at, "snapshot_invitation_expires_at"),
      acceptedAt: invitationRow.accepted_at
        ? requiredIsoTimestamp(invitationRow.accepted_at, "snapshot_invitation_accepted_at")
        : undefined,
      acceptedByUserId: optionalString(invitationRow.accepted_by_external_key),
      revokedAt: invitationRow.revoked_at
        ? requiredIsoTimestamp(invitationRow.revoked_at, "snapshot_invitation_revoked_at")
        : undefined,
      revokedByName: optionalString(metadata.revokedByName)
    };
  });
}

function snapshotAccessReviewReviewerAuthority(row: WorkerSnapshotAccessReviewRow): string {
  return requiredString(
    row.reviewer_external_key ?? row.reviewer_user_id,
    "snapshot_access_review_reviewer_id"
  );
}

function requiredAccessReviewFindings(value: unknown): AccessReviewFinding[] {
  if (!Array.isArray(value)) {
    throw new Error("snapshot_access_review_findings_authority_invalid");
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error("snapshot_access_review_finding_authority_invalid");
    }

    return {
      id: requiredString(item.id, "snapshot_access_review_finding_id"),
      severity: requiredEnumValue(
        item.severity,
        accessReviewFindingSeverities,
        "snapshot_access_review_finding_severity"
      ),
      userId: optionalString(item.userId),
      userName: optionalString(item.userName),
      userType: requiredEnumValue(
        item.userType,
        accessReviewFindingUserTypes,
        "snapshot_access_review_finding_user_type"
      ),
      issue: requiredString(item.issue, "snapshot_access_review_finding_issue"),
      recommendedAction: requiredString(
        item.recommendedAction,
        "snapshot_access_review_finding_recommended_action"
      ),
      status: requiredEnumValue(
        item.status,
        accessReviewFindingStatuses,
        "snapshot_access_review_finding_status"
      )
    };
  });
}

export function snapshotAccessReviewsFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): AccessReview[] {
  return rows.map((row) => {
    const reviewRow = row as WorkerSnapshotAccessReviewRow;

    return {
      id: requiredString(
        reviewRow.external_key ?? reviewRow.id,
        "snapshot_access_review_external_key"
      ),
      tenantId: tenantExternalKey,
      status: requiredEnumValue(
        reviewRow.status,
        accessReviewStatuses,
        "snapshot_access_review_status"
      ),
      periodStart: requiredIsoTimestamp(
        reviewRow.period_start,
        "snapshot_access_review_period_start"
      ),
      periodEnd: requiredIsoTimestamp(reviewRow.period_end, "snapshot_access_review_period_end"),
      reviewerId: snapshotAccessReviewReviewerAuthority(reviewRow),
      reviewerName: requiredString(reviewRow.reviewer_name, "snapshot_access_review_reviewer_name"),
      reviewerRoles: requiredRoleArray(reviewRow.reviewer_roles, "snapshot_access_review"),
      createdAt: requiredIsoTimestamp(reviewRow.created_at, "snapshot_access_review_created_at"),
      completedAt: reviewRow.completed_at
        ? requiredIsoTimestamp(reviewRow.completed_at, "snapshot_access_review_completed_at")
        : undefined,
      completionNote: optionalString(reviewRow.completion_note),
      totalStaffAccounts: requiredNonNegativeNumber(
        reviewRow.total_staff_accounts,
        "snapshot_access_review_total_staff_accounts"
      ),
      totalStudentAccounts: requiredNonNegativeNumber(
        reviewRow.total_student_accounts,
        "snapshot_access_review_total_student_accounts"
      ),
      activeSessions: requiredNonNegativeNumber(
        reviewRow.active_sessions,
        "snapshot_access_review_active_sessions"
      ),
      privilegedAccounts: requiredNonNegativeNumber(
        reviewRow.privileged_accounts,
        "snapshot_access_review_privileged_accounts"
      ),
      deprovisionedAccounts: requiredNonNegativeNumber(
        reviewRow.deprovisioned_accounts,
        "snapshot_access_review_deprovisioned_accounts"
      ),
      findings: requiredAccessReviewFindings(reviewRow.findings),
      resolvedFindingCount:
        reviewRow.resolved_finding_count === null
          ? undefined
          : requiredNonNegativeNumber(
              reviewRow.resolved_finding_count,
              "snapshot_access_review_resolved_finding_count"
            )
    };
  });
}

export function snapshotSessionsFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): EnterpriseSession[] {
  return rows.map((row) => {
    const sessionRow = row as WorkerSnapshotSessionRow;
    const metadata = isRecord(sessionRow.metadata) ? sessionRow.metadata : {};

    return {
      id: requiredString(sessionRow.external_key, "snapshot_session_external_key"),
      tenantId: tenantExternalKey,
      userId: requiredString(
        sessionRow.user_external_key ?? sessionRow.user_id,
        "snapshot_session_user_id"
      ),
      userName: requiredString(sessionRow.user_name, "snapshot_session_user_name"),
      userEmail: optionalString(sessionRow.user_email),
      roles: requiredRoleArray(sessionRow.roles, "snapshot_session"),
      deviceName: requiredString(sessionRow.device_name, "snapshot_session_device_name"),
      deviceTrustAttestedAt: optionalString(metadata.deviceTrustAttestedAt),
      deviceTrustLevel: optionalString(metadata.deviceTrustLevel) as EnterpriseSession["deviceTrustLevel"],
      ipAddress: optionalString(sessionRow.ip_address) ?? "",
      status: requiredEnumValue(sessionRow.status, sessionStatuses, "snapshot_session_status"),
      createdAt: requiredIsoTimestamp(sessionRow.created_at, "snapshot_session_created_at"),
      lastSeenAt: requiredIsoTimestamp(sessionRow.last_seen_at, "snapshot_session_last_seen_at"),
      reauthRequiredAt: optionalString(metadata.reauthRequiredAt),
      expiresAt: requiredIsoTimestamp(sessionRow.expires_at, "snapshot_session_expires_at"),
      revokedAt: sessionRow.revoked_at
        ? requiredIsoTimestamp(sessionRow.revoked_at, "snapshot_session_revoked_at")
        : undefined
    };
  });
}

export async function readEnterpriseSnapshotCoreAuthorityFromPostgres<
  TSessionPayload,
  TSessionAuthority extends SnapshotReadModelSessionAuthority
>(input: {
  audience: string;
  connectionString: string;
  dependencies: SnapshotReadModelDependencies<TSessionPayload, TSessionAuthority>;
  request: Request;
  tenantExternalKey: string;
}): Promise<WorkerSnapshotCoreAuthority<TSessionAuthority>> {
  const sessionProof = input.dependencies.requestSessionProof(input.request);

  if (!sessionProof) {
    throw input.dependencies.createAuthorizationError(401, "enterprise_session_required");
  }

  const tenantUuid = await input.dependencies.tenantExternalKeyToUuid(
    "enterprise_tenant",
    input.tenantExternalKey
  );
  const sessionTokenHash = await input.dependencies.sessionTokenHash(sessionProof);
  const sessionPayload = input.dependencies.sessionTokenPayload(sessionProof);
  const client = input.dependencies.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const authority = await input.dependencies.readSessionAuthority({
      client,
      sessionTokenHash,
      tenantUuid
    });

    input.dependencies.assertTokenMatchesSessionAuthority({
      audience: input.audience,
      authority,
      payload: sessionPayload,
      tenantExternalKey: input.tenantExternalKey
    });
    await input.dependencies.assertPermission({
      client,
      permission: "enterprise.read",
      roles: authority.roles,
      tenantUuid
    });
    await input.dependencies.afterSessionAuthorized?.({
      authority,
      client,
      payload: sessionPayload,
      request: input.request,
      sessionProof,
      sessionTokenHash,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    const tenantResult = await client.query(snapshotTenantCoreReadModelSql, [tenantUuid]);
    const organizationUnitResult = await client.query(snapshotOrganizationUnitsCoreReadModelSql, [
      tenantUuid
    ]);
    const userResult = await client.query(snapshotUsersCoreReadModelSql, [tenantUuid]);
    const sessionResult = await client.query(snapshotSessionsCoreReadModelSql, [tenantUuid]);
    const classroomResult = await client.query(snapshotClassroomsCoreReadModelSql, [tenantUuid]);
    const invitationResult = await client.query(snapshotInvitationsCoreReadModelSql, [tenantUuid]);
    const accessReviewResult = await client.query(snapshotAccessReviewsCoreReadModelSql, [
      tenantUuid
    ]);
    const resourceResult = await client.query(snapshotResourcesCoreReadModelSql, [tenantUuid]);
    const templateResult = await client.query(snapshotTemplatesCoreReadModelSql, [tenantUuid]);
    const assignmentResult = await client.query(snapshotAssignmentsCoreReadModelSql, [tenantUuid]);
    const studentSubmissionResult = await client.query(
      snapshotStudentSubmissionsCoreReadModelSql,
      [tenantUuid]
    );
    const integrationResult = await client.query(snapshotIntegrationsCoreReadModelSql, [
      tenantUuid
    ]);
    const aiSafetyEvaluationResult = await client.query(
      snapshotAiSafetyEvaluationsCoreReadModelSql,
      [tenantUuid]
    );
    const policyDecisionResult = await client.query(snapshotPolicyDecisionsCoreReadModelSql, [
      tenantUuid
    ]);
    const policyViolationResult = await client.query(
      snapshotPolicyViolationsOperationalReadModelSql,
      [tenantUuid]
    );
    const compliancePolicyResult = await client.query(
      snapshotCompliancePoliciesOperationalReadModelSql,
      [tenantUuid]
    );
    const rolePermissionResult = await client.query(
      snapshotRolePermissionsOperationalReadModelSql,
      [tenantUuid]
    );
    const approvalResult = await client.query(snapshotApprovalsOperationalReadModelSql, [
      tenantUuid
    ]);
    const analyticsResult = await client.query(snapshotAnalyticsOperationalReadModelSql, [
      tenantUuid
    ]);
    const curriculumStandardResult = await client.query(
      snapshotCurriculumStandardsOperationalReadModelSql,
      [tenantUuid]
    );
    const lmsSyncRunResult = await client.query(snapshotLmsSyncRunsOperationalReadModelSql, [
      tenantUuid
    ]);
    const ssoClaimMappingResult = await client.query(
      snapshotSsoClaimMappingsOperationalReadModelSql,
      [tenantUuid]
    );
    const idpDirectoryResult = await client.query(snapshotIdpDirectoryOperationalReadModelSql, [
      tenantUuid,
      [...snapshotIdpDirectoryOperationalRecordTypes]
    ]);
    const rosterResult = await client.query(snapshotRosterOperationalReadModelSql, [
      tenantUuid,
      [...snapshotRosterOperationalRecordTypes]
    ]);
    const operationsEvidenceResult = await client.query(
      snapshotOperationsEvidenceOperationalReadModelSql,
      [
        tenantUuid,
        [...snapshotOperationsEvidenceOperationalRecordTypes]
      ]
    );
    const complianceEvidenceResult = await client.query(
      snapshotComplianceEvidenceOperationalReadModelSql,
      [
        tenantUuid,
        [...snapshotComplianceEvidenceOperationalRecordTypes]
      ]
    );
    const dataGovernanceBillingResult = await client.query(
      snapshotDataGovernanceBillingOperationalReadModelSql,
      [
        tenantUuid,
        [...snapshotDataGovernanceBillingOperationalRecordTypes]
      ]
    );
    const operationalWorkflowResult = await client.query(
      snapshotOperationalWorkflowReadModelSql,
      [
        tenantUuid,
        [...snapshotOperationalWorkflowRecordTypes]
      ]
    );
    const implementationLifecycleResult = await client.query(
      snapshotImplementationLifecycleReadModelSql,
      [
        tenantUuid,
        [...snapshotImplementationLifecycleRecordTypes]
      ]
    );
    const tenantRow = snapshotTenantCoreRowFromQueryRow(
      tenantResult.rows[0],
      input.tenantExternalKey
    );
    const tenant = snapshotTenantFromCoreRow(tenantRow);
    const branding = snapshotBrandingFromTenantRow(tenantRow);
    const exportPolicy = snapshotExportPolicyFromTenantRow(tenantRow);
    const launchOperationsPolicy = snapshotLaunchOperationsPolicyFromTenantRow(tenantRow);
    const securityPolicy = snapshotSecurityPolicyFromTenantRow(tenantRow);
    const sso = snapshotSsoFromTenantRow(tenantRow);
    const organizationUnitRows = snapshotOrganizationUnitRowsFromQueryRows(
      organizationUnitResult.rows
    );
    const organizationUnits = snapshotOrganizationUnitsFromRows(
      organizationUnitRows,
      input.tenantExternalKey
    );
    const rootUser = snapshotRootUserFromUserRows(userResult.rows, input.tenantExternalKey);
    const user = snapshotCurrentUserFromUserRows({
      authority,
      rows: userResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    const teachers = snapshotTeacherSeatsFromUserRows(
      userResult.rows,
      input.tenantExternalKey,
      rootUser.id
    );
    const students = snapshotStudentAccountsFromUserRows(
      userResult.rows,
      input.tenantExternalKey
    );
    const sessions = snapshotSessionsFromRows(sessionResult.rows, input.tenantExternalKey);
    const classrooms = snapshotClassroomsFromRows(classroomResult.rows, input.tenantExternalKey);
    const invitations = snapshotInvitationsFromRows(
      invitationResult.rows,
      input.tenantExternalKey
    );
    const accessReviews = snapshotAccessReviewsFromRows(
      accessReviewResult.rows,
      input.tenantExternalKey
    );
    const resources = snapshotResourcesFromRows(resourceResult.rows);
    const templates = snapshotTemplatesFromRows(templateResult.rows, input.tenantExternalKey);
    const assignments = snapshotAssignmentsFromRows({
      resources,
      rows: assignmentResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    const studentSubmissions = snapshotStudentSubmissionsFromRows({
      assignments,
      rows: studentSubmissionResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    const integrations = snapshotIntegrationsFromRows(integrationResult.rows);
    const aiSafetyEvaluations = snapshotAiSafetyEvaluationsFromRows({
      rows: aiSafetyEvaluationResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    const policyDecisions = snapshotPolicyDecisionsFromRows({
      rows: policyDecisionResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      policyViolationResult.rows,
      "policy_violation"
    );
    const policyViolations = snapshotPolicyViolationsFromRows({
      policyDecisions,
      rows: policyViolationResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      compliancePolicyResult.rows,
      "compliance_policy"
    );
    const compliancePolicies = snapshotCompliancePoliciesFromRows({
      rows: compliancePolicyResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      rolePermissionResult.rows,
      "role_permission"
    );
    const rolePermissions = snapshotRolePermissionsFromRows(rolePermissionResult.rows);
    await assertSnapshotOperationalRecordPayloadDigests(approvalResult.rows, "approval_request");
    const approvals = snapshotApprovalsFromRows({
      rows: approvalResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      analyticsResult.rows,
      "analytics_snapshot"
    );
    const analytics = snapshotAnalyticsFromRows({
      rows: analyticsResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      curriculumStandardResult.rows,
      "curriculum_standard"
    );
    const curriculumStandards = snapshotCurriculumStandardsFromRows({
      rows: curriculumStandardResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      lmsSyncRunResult.rows,
      "lms_sync_run"
    );
    const lmsSyncRuns = snapshotLmsSyncRunsFromRows({
      rows: lmsSyncRunResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigests(
      ssoClaimMappingResult.rows,
      "sso_claim_mapping"
    );
    const ssoClaimMappings = snapshotSsoClaimMappingsFromRows({
      rows: ssoClaimMappingResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      idpDirectoryResult.rows,
      snapshotIdpDirectoryOperationalRecordTypeSet
    );
    const idpDirectoryCollections = snapshotIdpDirectoryCollectionsFromRows({
      rows: idpDirectoryResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      rosterResult.rows,
      snapshotRosterOperationalRecordTypeSet
    );
    const rosterCollections = snapshotRosterCollectionsFromRows({
      rows: rosterResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      operationsEvidenceResult.rows,
      snapshotOperationsEvidenceOperationalRecordTypeSet
    );
    const operationsEvidenceCollections = snapshotOperationsEvidenceCollectionsFromRows({
      rows: operationsEvidenceResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      complianceEvidenceResult.rows,
      snapshotComplianceEvidenceOperationalRecordTypeSet
    );
    const complianceEvidenceCollections = snapshotComplianceEvidenceCollectionsFromRows({
      rows: complianceEvidenceResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      dataGovernanceBillingResult.rows,
      snapshotDataGovernanceBillingOperationalRecordTypeSet
    );
    const dataGovernanceBillingCollections = snapshotDataGovernanceBillingCollectionsFromRows({
      rows: dataGovernanceBillingResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      operationalWorkflowResult.rows,
      snapshotOperationalWorkflowRecordTypeSet
    );
    const operationalWorkflowCollections = snapshotOperationalWorkflowCollectionsFromRows({
      rows: operationalWorkflowResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });
    await assertSnapshotOperationalRecordPayloadDigestsByType(
      implementationLifecycleResult.rows,
      snapshotImplementationLifecycleRecordTypeSet
    );
    const implementationLifecycleCollections = snapshotImplementationLifecycleCollectionsFromRows({
      rows: implementationLifecycleResult.rows,
      tenantExternalKey: input.tenantExternalKey
    });

    await client.query("COMMIT");
    inTransaction = false;

    return {
      accessReviews,
      actor: authority,
      aiSafetyEvaluations,
      analytics,
      approvals,
      assignments,
      branding,
      classrooms,
      compliancePolicies,
      ...complianceEvidenceCollections,
      ...dataGovernanceBillingCollections,
      ...operationalWorkflowCollections,
      ...operationsEvidenceCollections,
      curriculumStandards,
      exportPolicy,
      ...idpDirectoryCollections,
      ...implementationLifecycleCollections,
      integrations,
      invitations,
      launchOperationsPolicy,
      lmsSyncRuns,
      organizationUnits,
      policyDecisions,
      policyViolations,
      resources,
      rolePermissions,
      ...rosterCollections,
      rootUser,
      securityPolicy,
      sessions,
      sso,
      ssoClaimMappings,
      students,
      studentSubmissions,
      templates,
      teachers,
      tenant,
      user
    };
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        input.dependencies.logError({
          error: "snapshot_read_model_rollback_failed",
          errorType: input.dependencies.errorType(rollbackError),
          service: input.dependencies.serviceName
        });
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      input.dependencies.logError({
        error: "snapshot_read_model_client_end_failed",
        errorType: input.dependencies.errorType(endError),
        service: input.dependencies.serviceName
      });
    });
  }
}
