import {
  GeneratedResource,
  ResourceGovernanceMetadata,
  ResourceType,
  Subject
} from "@/features/resource-generation/types";

export type WorkspaceMode = "teacher" | "student" | "school" | "creator";

export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type SeatStatus = "active" | "invited" | "suspended" | "deprovisioned";

export type StudentAccountStatus = "active" | "suspended" | "deprovisioned";

export type AssignmentStatus =
  | "draft"
  | "assigned"
  | "in_progress"
  | "submitted"
  | "reviewed"
  | "closed";

export type AssignmentDeliveryStatus = "not_ready" | "ready" | "delivered" | "closed" | "blocked";

export type AssignmentDeliveryAction = "publish" | "close" | "remind";

export type StudentSubmissionStatus = "not_started" | "submitted" | "reviewed" | "returned";

export type ProgressRiskLevel = "low" | "medium" | "high";

export type MasteryBand = "developing" | "approaching" | "secure" | "advanced";

export type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
export type ApprovalRequestType = "resource" | "template_version" | "session_policy_exception";
export type SessionPolicyExceptionApprovalStatus = "pending" | "approved" | "rejected";

export type IntegrationStatus = "not_connected" | "connected" | "needs_attention";

export type TemplateVisibility = "private" | "school" | "district";

export type TemplateLifecycleStatus = "published" | "needs_review" | "archived";

export type TemplateGovernanceStatus = "school_safe" | "needs_review" | "blocked";

export type TemplateUseContext = "preview" | "resource_creation" | "assignment" | "export";

export type UserSessionStatus = "active" | "revoked" | "expired";

export type AccessReviewStatus = "open" | "completed";

export type AccessReviewFindingSeverity = "info" | "warning" | "critical";

export type EnterpriseInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export type TenantPlan = "pilot" | "school" | "district" | "enterprise";

export type TenantStatus = "implementation" | "active" | "suspended";

export type BillingStatus = "trialing" | "active" | "past_due" | "paused";

export type ImplementationStepStatus = "not_started" | "in_progress" | "blocked" | "completed";

export type LaunchReadinessCheckStatus = "passed" | "warning" | "blocked";

export type ImplementationStepCategory =
  | "tenant_setup"
  | "identity_security"
  | "organization"
  | "roster"
  | "billing"
  | "data_governance"
  | "lms"
  | "training";

export type PlanLimitMetric =
  | "teacher_seats"
  | "students"
  | "organization_teacher_seats"
  | "organization_students";

export type PlanLimitEventStatus = "warning" | "blocked" | "resolved";

export type RosterImportSource = "csv" | "sis" | "manual";

export type RosterImportMode = "dry_run" | "apply";

export type RosterImportStatus = "validated" | "applied" | "blocked";

export type RosterImportIssueLevel = "warning" | "error";

export type RosterImportRowType = "teacher" | "classroom" | "student";

export type RosterSyncFrequency = "manual" | "hourly" | "daily" | "weekly";

export type RosterSyncJobStatus = "scheduled" | "paused" | "running" | "needs_attention";

export type RosterSyncRunStatus = "completed" | "blocked" | "failed";

export type RosterImportIssueStatus = "open" | "resolved" | "ignored";

export type IdpDirectoryUserStatus = "active" | "suspended" | "deleted";

export type LmsSyncRunStatus = "queued" | "synced" | "failed" | "retrying";

export type AdminNotificationSeverity = "info" | "warning" | "critical";

export type AdminNotificationStatus = "unread" | "read" | "resolved";

export type AdminNotificationCategory =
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

export type ReviewTaskStatus = "open" | "in_progress" | "completed" | "overdue" | "blocked";

export type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";

export type ReviewTaskType =
  | "resource_approval"
  | "template_version_approval"
  | "session_policy_exception_approval";

export type TenantHealthStatus = "healthy" | "watch" | "at_risk" | "critical";

export type TenantHealthSignalStatus = "positive" | "watch" | "risk";

export type EnterpriseServiceHealthStatus = "operational" | "degraded" | "down" | "maintenance";

export type EnterpriseServiceHealthCategory =
  | "core_api"
  | "ai_generation"
  | "pdf_export"
  | "lms_sync"
  | "identity"
  | "roster"
  | "reports"
  | "storage";

export type EnterpriseContinuityStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseBackupRunStatus = "completed" | "failed" | "running";

export type EnterpriseBackupScope =
  | "tenant_state"
  | "audit_log"
  | "resources"
  | "student_records"
  | "reports";

export type EnterpriseRestoreDrillStatus = "passed" | "failed" | "scheduled" | "needs_review";

export type EnterpriseLegalDocumentStatus = "accepted" | "pending" | "needs_review" | "expired";

export type EnterpriseLegalDocumentCategory =
  | "dpa"
  | "privacy_notice"
  | "subprocessor_list"
  | "data_processing_terms"
  | "security_addendum";

export type EnterpriseLegalPrivacyStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseSupportCaseStatus =
  | "open"
  | "in_progress"
  | "waiting_on_customer"
  | "resolved"
  | "closed";

export type EnterpriseSupportCasePriority = "p1" | "p2" | "p3" | "p4";

export type EnterpriseSupportCaseCategory =
  | "technical"
  | "billing"
  | "training"
  | "content_quality"
  | "security"
  | "privacy"
  | "lms";

export type EnterpriseSupportChannel = "admin_portal" | "email" | "chat" | "phone";

export type EnterpriseSupportSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";

export type EnterpriseSupportSlaReadinessStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseAccessibilityArtifactStatus = "ready" | "needs_review" | "blocked";

export type EnterpriseAccessibilityArtifactCategory =
  | "wcag_ui"
  | "keyboard_navigation"
  | "screen_reader"
  | "pdf_accessibility"
  | "language_access"
  | "print_accessibility";

export type EnterpriseAccessibilityReadinessStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseProcurementReadinessStatus = "ready" | "needs_attention" | "blocked";

export type EnterpriseRiskSeverity = "info" | "warning" | "critical";

export type EnterpriseRiskStatus = "open" | "watch" | "resolved";

export type EnterpriseRiskCategory =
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

export type CustomerSuccessLifecycleStage =
  | "implementation"
  | "launch"
  | "adoption"
  | "renewal";

export type CustomerSuccessMilestoneStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "blocked";

export type OrganizationUnitType = "district" | "school" | "department";

export type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";

export type PolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";

export type PolicyRuleEffect = "allow" | "require_approval" | "block";

export type PolicyRuleStatus = "enabled" | "disabled";

export type PolicySeverity = "info" | "warning" | "critical";

export type PolicyViolationStatus = "open" | "acknowledged" | "resolved";

export type DataExportScope = "tenant" | "resources" | "students" | "audit";

export type DataExportStatus = "queued" | "completed" | "failed";

export type DataExportFormat = "json" | "csv";

export type EnterprisePaperSize = "letter" | "a4";

export type EnterprisePdfTheme = "clean" | "kid_friendly" | "low_ink";

export type EnterpriseReportType =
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

export type EnterpriseReportFormat = "json" | "csv";

export type RetentionRunMode = "dry_run" | "apply";

export type DataRetentionStatus = "completed" | "failed";

export type DataSubjectRequestType = "access" | "export" | "correction" | "deletion";

export type DataSubjectRequestStatus = "open" | "in_review" | "fulfilled" | "rejected";

export type EnterprisePermission =
  | "enterprise.read"
  | "workspace.manage"
  | "resource.generate"
  | "resource.export_pdf"
  | "assignment.create"
  | "assignment.lms_sync"
  | "assignment.review"
  | "approval.submit"
  | "approval.review"
  | "template.publish"
  | "curriculum.manage"
  | "roster.manage"
  | "analytics.read"
  | "security.manage"
  | "audit.read"
  | "data.manage"
  | "billing.manage"
  | "reports.export"
  | "implementation.manage"
  | "branding.manage"
  | "student.access";

export type AuditAction =
  | "workspace.mode.updated"
  | "ai.safety.evaluated"
  | "ai.safety.reviewed"
  | "assignment.created"
  | "assignment.adoption_prepared"
  | "assignment.delivery.updated"
  | "assignment.reminder.sent"
  | "assignment.lms_synced"
  | "assignment.lms_sync.failed"
  | "assignment.lms_sync.retry"
  | "lms.readiness_hardened"
  | "assignment.rubric.updated"
  | "curriculum.standard.created"
  | "curriculum.standard.updated"
  | "assignment.submission.created"
  | "assignment.submission.reviewed"
  | "approval.submitted"
  | "review.task.created"
  | "review.task.completed"
  | "teacher.invited"
  | "teacher.deprovisioned"
  | "classroom.created"
  | "student.created"
  | "student.deprovisioned"
  | "roster.import.validated"
  | "roster.import.applied"
  | "roster.import.blocked"
  | "roster.sync.scheduled"
  | "roster.sync.run"
  | "roster.import_issue.updated"
  | "roster.import.idempotent_replay"
  | "admin.notification.updated"
  | "tenant.health.reviewed"
  | "success.milestone.updated"
  | "sso.updated"
  | "sso.claim_mapping.upserted"
  | "sso.claims.evaluated"
  | "idp.directory_sync.scheduled"
  | "idp.directory_sync.run"
  | "idp.directory_sync.webhook_received"
  | "idp.directory_event.queued"
  | "idp.directory_event.replay_ignored"
  | "idp.directory_event.retried"
  | "idp.directory_event.dead_lettered"
  | "tenant.security.updated"
  | "organization_unit.created"
  | "organization_unit.updated"
  | "district_launch.unit_action"
  | "launch.approval_work_orders.created"
  | "launch.work_order.created"
  | "launch.work_order.updated"
  | "launch.work_order.sla_reviewed"
  | "launch.sla_monitor.run"
  | "launch.operations_policy.updated"
  | "risk.remediation_plan.created"
  | "incident.created"
  | "incident.updated"
  | "incident.runbook_step.updated"
  | "incident.work_order.created"
  | "service.health.checked"
  | "support.case.reviewed"
  | "policy.rule.updated"
  | "policy.decision.recorded"
  | "policy.violation.work_orders.created"
  | "policy.violation.acknowledged"
  | "policy.violation.resolved"
  | "invitation.created"
  | "invitation.accepted"
  | "invitation.revoked"
  | "session.created"
  | "session.credential_reissued"
  | "session.blocked"
  | "session.policy_exception.requested"
  | "session.policy_exception.reviewed"
  | "data.export.requested"
  | "data.export.completed"
  | "data.retention.run"
  | "data.subject_request.created"
  | "data.subject_request.updated"
  | "billing.plan.updated"
  | "plan.limit.warning"
  | "plan.limit.blocked"
  | "plan.limit.resolved"
  | "report.export.requested"
  | "report.export.completed"
  | "implementation.step.updated"
  | "tenant.launch.blocked"
  | "tenant.launch.warning_acknowledgement_required"
  | "tenant.launch.activated"
  | "tenant.launch.signed_off"
  | "branding.updated"
  | "export.policy.updated"
  | "rbac.role_permissions.updated"
  | "rbac.user_roles.updated"
  | "access.review.created"
  | "access.review.completed"
  | "session.revoked"
  | "approval.status.updated"
  | "student.assignments.read"
  | "template.published"
  | "template.governance.updated"
  | "template.used"
  | "template.assignment.created"
  | "template.version.created"
  | "template.version.rollback"
  | "enterprise.snapshot.read"
  | "enterprise.audit.read";

export interface EnterpriseUser {
  id: string;
  tenantId?: string;
  name: string;
  email: string;
  roles: EnterpriseRole[];
  mode: WorkspaceMode;
}

export interface SchoolBranding {
  displayName: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
  accentColor?: string;
  footerNote: string;
}

export interface TenantExportPolicy {
  defaultPaperSize: EnterprisePaperSize;
  defaultPdfTheme: EnterprisePdfTheme;
  forceSchoolBranding: boolean;
  allowTeacherPdfThemeOverride: boolean;
  includeTeacherReviewNote: boolean;
  includeFooterNote: boolean;
  watermarkLabel?: string;
  updatedAt?: string;
}

export interface LaunchOperationsPolicy {
  dueSoonHours: number;
  escalateOverdueHours: number;
  autoReviewEnabled: boolean;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
  updatedAt?: string;
}

export interface UpdateSchoolBrandingInput {
  displayName: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
  accentColor?: string;
  footerNote: string;
}

export interface UpdateTenantExportPolicyInput {
  defaultPaperSize: EnterprisePaperSize;
  defaultPdfTheme: EnterprisePdfTheme;
  forceSchoolBranding: boolean;
  allowTeacherPdfThemeOverride: boolean;
  includeTeacherReviewNote: boolean;
  includeFooterNote: boolean;
  watermarkLabel?: string;
}

export interface UpdateLaunchOperationsPolicyInput {
  dueSoonHours: number;
  escalateOverdueHours: number;
  autoReviewEnabled: boolean;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
}

export interface TenantAccount {
  id: string;
  name: string;
  legalName?: string;
  plan: TenantPlan;
  status: TenantStatus;
  billingStatus: BillingStatus;
  billingEmail?: string;
  externalCustomerId?: string;
  primaryDomain: string;
  dataRegion: string;
  seatLimit: number;
  studentLimit: number;
  contractStartAt: string;
  renewalAt: string;
}

export interface UpdateTenantPlanInput {
  plan: TenantPlan;
  billingStatus: BillingStatus;
  billingEmail?: string;
  seatLimit: number;
  studentLimit: number;
  renewalAt: string;
}

export interface OrganizationUnit {
  id: string;
  tenantId?: string;
  name: string;
  type: OrganizationUnitType;
  status: OrganizationUnitStatus;
  parentId?: string;
  domain?: string;
  gradeBands: string[];
  adminUserIds: string[];
  teacherSeatLimit: number;
  studentLimit: number;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateOrganizationUnitInput {
  name: string;
  type: OrganizationUnitType;
  status?: OrganizationUnitStatus;
  parentId?: string;
  domain?: string;
  gradeBands: string[];
  adminUserIds: string[];
  teacherSeatLimit: number;
  studentLimit: number;
}

export interface UpdateOrganizationUnitInput extends CreateOrganizationUnitInput {
  id: string;
  status: OrganizationUnitStatus;
}

export interface TeacherSeat {
  id: string;
  tenantId?: string;
  name: string;
  email: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  status: SeatStatus;
  resourcesCreated: number;
  lastActiveAt: string;
  deprovisionedAt?: string;
  deprovisionedByName?: string;
  deprovisionReason?: string;
}

export interface CreateTeacherSeatInput {
  name: string;
  email: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
}

export interface StudentAccount {
  id: string;
  tenantId?: string;
  name: string;
  gradeLevel: string;
  classroomId: string;
  organizationUnitId?: string;
  status: StudentAccountStatus;
  activeAssignments: number;
  deprovisionedAt?: string;
  deprovisionedByName?: string;
  deprovisionReason?: string;
}

export interface ClassroomGroup {
  id: string;
  tenantId?: string;
  name: string;
  gradeLevel: string;
  organizationUnitId?: string;
  teacherId: string;
  studentCount: number;
  subjectFocus: Subject[];
}

export interface CreateClassroomInput {
  name: string;
  gradeLevel: string;
  organizationUnitId?: string;
  teacherId: string;
  studentCount?: number;
  subjectFocus: Subject[];
}

export interface CreateStudentInput {
  name: string;
  gradeLevel: string;
  classroomId: string;
  organizationUnitId?: string;
}

export interface DeprovisionEnterpriseUserInput {
  userId: string;
  userType: "teacher" | "student";
  reason: string;
}

export interface DeprovisionEnterpriseUserResult {
  snapshot: EnterpriseSnapshot;
  userId: string;
  userType: DeprovisionEnterpriseUserInput["userType"];
  revokedSessionIds: string[];
  affectedAssignmentIds: string[];
  notificationId?: string;
}

export interface RosterImportTeacherRow {
  name: string;
  email: string;
  organizationUnitId?: string;
  roles?: EnterpriseRole[];
}

export interface RosterImportClassroomRow {
  name: string;
  gradeLevel: string;
  organizationUnitId?: string;
  teacherId?: string;
  teacherEmail?: string;
  studentCount?: number;
  subjectFocus: Subject[];
}

export interface RosterImportStudentRow {
  name: string;
  gradeLevel: string;
  classroomId?: string;
  classroomName?: string;
  organizationUnitId?: string;
}

export interface RunRosterImportInput {
  source: RosterImportSource;
  mode: RosterImportMode;
  idempotencyKey?: string;
  teachers?: RosterImportTeacherRow[];
  classrooms?: RosterImportClassroomRow[];
  students?: RosterImportStudentRow[];
}

export interface RosterImportIssue {
  rowType: RosterImportRowType;
  rowIndex: number;
  level: RosterImportIssueLevel;
  field?: string;
  message: string;
}

export interface RosterImportSummary {
  teachersToCreate: number;
  teachersSkipped: number;
  classroomsToCreate: number;
  classroomsSkipped: number;
  studentsToCreate: number;
  studentsSkipped: number;
  warnings: number;
  errors: number;
  conflicts: number;
}

export interface RosterImportRun {
  id: string;
  tenantId: string;
  source: RosterImportSource;
  mode: RosterImportMode;
  status: RosterImportStatus;
  summary: RosterImportSummary;
  issues: RosterImportIssue[];
  idempotencyKey?: string;
  payloadHash?: string;
  idempotentReplayOf?: string;
  requestedById: string;
  requestedByName: string;
  createdAt: string;
  appliedAt?: string;
}

export interface RosterImportResult {
  snapshot: EnterpriseSnapshot;
  importRun: RosterImportRun;
}

export interface RosterSyncJob {
  id: string;
  tenantId: string;
  source: Exclude<RosterImportSource, "manual">;
  providerName: string;
  enabled: boolean;
  frequency: RosterSyncFrequency;
  mode: RosterImportMode;
  status: RosterSyncJobStatus;
  nextRunAt?: string;
  lastRunAt?: string;
  lastRunStatus?: RosterSyncRunStatus;
  samplePayload: Omit<RunRosterImportInput, "mode" | "source">;
  updatedAt: string;
}

export interface UpsertRosterSyncJobInput {
  id?: string;
  source: Exclude<RosterImportSource, "manual">;
  providerName: string;
  enabled: boolean;
  frequency: RosterSyncFrequency;
  mode: RosterImportMode;
  nextRunAt?: string;
  samplePayload: Omit<RunRosterImportInput, "mode" | "source">;
}

export interface RosterSyncRun {
  id: string;
  tenantId: string;
  jobId: string;
  providerName: string;
  source: Exclude<RosterImportSource, "manual">;
  mode: RosterImportMode;
  status: RosterSyncRunStatus;
  importRunId?: string;
  summary: RosterImportSummary;
  issueCount: number;
  startedAt: string;
  completedAt: string;
  errorMessage?: string;
}

export interface RunRosterSyncJobInput {
  jobId: string;
}

export interface RosterImportIssueQueueItem {
  id: string;
  tenantId: string;
  importRunId: string;
  issue: RosterImportIssue;
  status: RosterImportIssueStatus;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  resolutionNote?: string;
}

export interface UpdateRosterImportIssueInput {
  id: string;
  status: Exclude<RosterImportIssueStatus, "open">;
  resolutionNote?: string;
}

export interface AdminNotification {
  id: string;
  tenantId: string;
  category: AdminNotificationCategory;
  severity: AdminNotificationSeverity;
  status: AdminNotificationStatus;
  title: string;
  message: string;
  entityType?: AuditLogEntry["entityType"];
  entityId?: string;
  createdAt: string;
  readAt?: string;
  resolvedAt?: string;
}

export interface UpdateAdminNotificationInput {
  id: string;
  status: Exclude<AdminNotificationStatus, "unread">;
}

export interface ReviewTask {
  id: string;
  tenantId?: string;
  approvalId: string;
  approvalRequestType: ApprovalRequestType;
  title: string;
  taskType: ReviewTaskType;
  status: ReviewTaskStatus;
  priority: ReviewTaskPriority;
  assignedRole: EnterpriseRole;
  assignedToUserId?: string;
  assignedToName?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  dueAt: string;
  createdAt: string;
  completedAt?: string;
  completedById?: string;
  completedByName?: string;
  sourceTemplateId?: string;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  notificationId?: string;
  slaHours: number;
  escalationNote?: string;
}

export interface ReviewTaskQueueSummary {
  tenantId: string;
  generatedAt: string;
  open: number;
  inProgress: number;
  overdue: number;
  urgent: number;
  completed: number;
  averageHoursOpen: number;
  tasks: ReviewTask[];
}

export interface RosterSyncJobRunResult {
  snapshot: EnterpriseSnapshot;
  syncRun: RosterSyncRun;
  importRun: RosterImportRun;
}

export interface IdpDirectoryUserRow {
  externalId?: string;
  email: string;
  name?: string;
  status: IdpDirectoryUserStatus;
  groups?: string[];
  claims?: Record<string, SsoClaimValue>;
  organizationUnitId?: string;
}

export type IdentityProviderDirectoryAdapter =
  | "generic_scim"
  | "google_workspace"
  | "microsoft_entra"
  | "okta_scim";

export interface RunIdentityProviderDirectorySyncInput {
  providerName: string;
  adapter?: IdentityProviderDirectoryAdapter;
  mode: RosterImportMode;
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers?: boolean;
  jobId?: string;
  trigger?: IdentityProviderDirectorySyncTrigger;
}

export type IdentityProviderDirectorySyncTrigger = "manual" | "scheduled" | "webhook";

export interface IdentityProviderDirectorySyncIssue {
  rowIndex: number;
  level: RosterImportIssueLevel;
  email?: string;
  message: string;
}

export interface IdentityProviderDirectorySyncSummary {
  usersSeen: number;
  staffToCreate: number;
  staffToUpdate: number;
  staffToDeprovision: number;
  sessionsToRevoke: number;
  skipped: number;
  warnings: number;
  errors: number;
}

export interface IdentityProviderDirectorySyncRun {
  id: string;
  tenantId: string;
  jobId?: string;
  providerName: string;
  mode: RosterImportMode;
  trigger?: IdentityProviderDirectorySyncTrigger;
  status: RosterSyncRunStatus;
  summary: IdentityProviderDirectorySyncSummary;
  issues: IdentityProviderDirectorySyncIssue[];
  requestedById: string;
  requestedByName: string;
  createdAt: string;
  appliedAt?: string;
}

export interface IdentityProviderDirectorySyncResult {
  snapshot: EnterpriseSnapshot;
  syncRun: IdentityProviderDirectorySyncRun;
}

export interface IdentityProviderDirectorySyncJob {
  id: string;
  tenantId: string;
  providerName: string;
  adapter: IdentityProviderDirectoryAdapter;
  enabled: boolean;
  frequency: RosterSyncFrequency;
  mode: RosterImportMode;
  status: RosterSyncJobStatus;
  nextRunAt?: string;
  lastRunAt?: string;
  lastRunStatus?: RosterSyncRunStatus;
  deprovisionMissingUsers: boolean;
  webhookEnabled: boolean;
  webhookSecretConfigured: boolean;
  webhookSecretHash?: string;
  webhookSecretPreview?: string;
  webhookSecret?: string;
  sampleUsers: IdpDirectoryUserRow[];
  updatedAt: string;
}

export interface UpsertIdentityProviderDirectorySyncJobInput {
  id?: string;
  providerName: string;
  adapter?: IdentityProviderDirectoryAdapter;
  enabled: boolean;
  frequency: RosterSyncFrequency;
  mode: RosterImportMode;
  nextRunAt?: string;
  deprovisionMissingUsers?: boolean;
  webhookEnabled?: boolean;
  webhookSecret?: string;
  sampleUsers: IdpDirectoryUserRow[];
}

export interface RunIdentityProviderDirectorySyncJobInput {
  jobId: string;
  trigger?: Exclude<IdentityProviderDirectorySyncTrigger, "webhook">;
}

export interface IdentityProviderDirectorySyncJobRunResult extends IdentityProviderDirectorySyncResult {
  job: IdentityProviderDirectorySyncJob;
  event?: IdentityProviderDirectoryEventQueueItem;
}

export interface RunIdentityProviderDirectoryWebhookInput {
  jobId: string;
  timestamp: string;
  signature: string;
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers?: boolean;
}

export type IdentityProviderDirectoryEventStatus =
  | "queued"
  | "processing"
  | "completed"
  | "retrying"
  | "dead_letter";

export interface IdentityProviderDirectoryEventQueueItem {
  id: string;
  tenantId: string;
  jobId: string;
  providerName: string;
  adapter: IdentityProviderDirectoryAdapter;
  trigger: IdentityProviderDirectorySyncTrigger;
  mode: RosterImportMode;
  status: IdentityProviderDirectoryEventStatus;
  users: IdpDirectoryUserRow[];
  deprovisionMissingUsers: boolean;
  payloadHash: string;
  webhookReplayKey?: string;
  webhookTimestamp?: string;
  userCount: number;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt?: string;
  syncRunId?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  deadLetteredAt?: string;
}

export interface RetryIdentityProviderDirectoryEventInput {
  eventId: string;
}

export interface IdentityProviderDirectoryEventRetryResult {
  snapshot: EnterpriseSnapshot;
  event: IdentityProviderDirectoryEventQueueItem;
  syncRun?: IdentityProviderDirectorySyncRun;
  job?: IdentityProviderDirectorySyncJob;
}

export type EnterpriseIdpDirectoryReadinessStatus = "ready" | "needs_attention" | "blocked";

export interface EnterpriseIdpDirectoryReadinessSummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseIdpDirectoryReadinessStatus;
  jobsTotal: number;
  enabledJobs: number;
  syncRunsTotal: number;
  completedRuns: number;
  blockedRuns: number;
  queuedEvents: number;
  retryingEvents: number;
  deadLetterEvents: number;
  webhookConfigured: boolean;
  latestRunStatus?: IdentityProviderDirectorySyncRun["status"];
  latestRunAt?: string;
  evidence: string[];
  recommendedActions: string[];
}

export interface HardenEnterpriseIdpDirectoryInput {
  providerName?: string;
  adapter?: IdentityProviderDirectoryAdapter;
  staffEmailDomain?: string;
  adminGroup?: string;
  organizationUnitId?: string;
}

export interface HardenEnterpriseIdpDirectoryResult {
  snapshot: EnterpriseSnapshot;
  idpDirectoryReadiness: EnterpriseIdpDirectoryReadinessSummary;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  dryRun: IdentityProviderDirectorySyncRun;
  applyRun?: IdentityProviderDirectorySyncRun;
}

export interface Assignment {
  id: string;
  tenantId?: string;
  title: string;
  classroomId: string;
  resourceType: ResourceType;
  dueAt: string;
  status: AssignmentStatus;
  deliveryStatus: AssignmentDeliveryStatus;
  studentVisible: boolean;
  deliveryReadiness: AssignmentDeliveryReadiness;
  studentCompletionRate: number;
  resource?: GeneratedResource;
  organizationUnitId?: string;
  approvalId?: string;
  approvalStatus?: ApprovalStatus;
  policyDecisionId?: string;
  deliveredAt?: string;
  closedAt?: string;
  lastReminderAt?: string;
  deliveryNote?: string;
  submittedCount?: number;
  reviewedCount?: number;
  averageScore?: number;
  standardIds?: string[];
  rubric?: AssignmentRubric;
  sourceTemplateId?: string;
  sourceTemplateTitle?: string;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  lmsSyncStatus?: "not_synced" | "synced" | "failed";
  lmsIntegrationId?: string;
  lmsName?: LmsIntegration["name"];
  lmsSyncedAt?: string;
  lmsExternalUrl?: string;
}

export interface CreateAssignmentInput {
  title: string;
  classroomId: string;
  resourceType: ResourceType;
  dueAt: string;
  resource: GeneratedResource;
  approvalId?: string;
}

export interface SyncAssignmentToLmsInput {
  assignmentId: string;
  integrationId: string;
}

export interface RetryLmsSyncRunInput {
  runId: string;
  integrationId?: string;
}

export interface HardenEnterpriseLmsReadinessInput {
  integrationId?: string;
  syncDeliveredAssignments?: boolean;
  retryFailedRuns?: boolean;
  completeChecklist?: boolean;
  note?: string;
}

export interface HardenEnterpriseLmsReadinessResult {
  snapshot: EnterpriseSnapshot;
  integrationId: string;
  syncedAssignmentIds: string[];
  retriedRunIds: string[];
  completedChecklistItemIds: string[];
  lmsSyncQueue: LmsSyncQueueSummary;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface AssignmentDeliveryReadiness {
  status: AssignmentDeliveryStatus;
  studentVisible: boolean;
  resourceReady: boolean;
  approvalReady: boolean;
  lmsReady: boolean;
  dueDateReady: boolean;
  blockers: string[];
  warnings: string[];
  recommendedActions: string[];
}

export interface UpdateAssignmentDeliveryInput {
  assignmentId: string;
  action: AssignmentDeliveryAction;
  note?: string;
}

export interface CurriculumStandard {
  id: string;
  tenantId?: string;
  code: string;
  subject: Subject;
  gradeBand: string;
  strand?: string;
  description: string;
}

export interface CreateCurriculumStandardInput {
  code: string;
  subject: Subject;
  gradeBand: string;
  strand?: string;
  description: string;
}

export interface UpdateCurriculumStandardInput extends CreateCurriculumStandardInput {
  id: string;
}

export interface CurriculumCoverageSubjectSummary {
  subject: Subject;
  standards: number;
  coveredStandards: number;
  assessedStandards: number;
  coverageRate: number;
  masteryRate: number;
  gapCount: number;
}

export interface CurriculumCoverageReport {
  tenantId: string;
  generatedAt: string;
  standards: number;
  coveredStandards: number;
  assessedStandards: number;
  coverageRate: number;
  masteryRate: number;
  gapStandards: CurriculumStandard[];
  needsEvidenceStandards: CurriculumStandard[];
  subjectSummaries: CurriculumCoverageSubjectSummary[];
}

export interface AssignmentRubricCriterion {
  id: string;
  label: string;
  description: string;
  maxScore: number;
  standardIds: string[];
}

export interface AssignmentRubric {
  id: string;
  tenantId?: string;
  assignmentId: string;
  title: string;
  criteria: AssignmentRubricCriterion[];
  standardIds: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface RubricCriterionScore {
  criterionId: string;
  label: string;
  score: number;
  maxScore: number;
  feedback?: string;
  standardIds: string[];
}

export interface UpsertAssignmentRubricInput {
  assignmentId: string;
  title: string;
  standardIds: string[];
  criteria: {
    id?: string;
    label: string;
    description: string;
    maxScore: number;
    standardIds: string[];
  }[];
}

export interface StudentSubmission {
  id: string;
  tenantId: string;
  assignmentId: string;
  studentId: string;
  studentName: string;
  classroomId: string;
  status: StudentSubmissionStatus;
  responseText: string;
  submittedAt: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  score?: number;
  maxScore: number;
  masteryBand?: MasteryBand;
  rubricScores?: RubricCriterionScore[];
  feedback?: string;
  returnedAt?: string;
}

export interface CreateStudentSubmissionInput {
  assignmentId: string;
  studentId: string;
  responseText: string;
}

export interface ReviewStudentSubmissionInput {
  submissionId: string;
  score: number;
  maxScore: number;
  feedback: string;
  rubricScores?: {
    criterionId: string;
    score: number;
    feedback?: string;
  }[];
  returnToStudent?: boolean;
}

export interface ApprovalRequest {
  id: string;
  tenantId?: string;
  requestType?: ApprovalRequestType;
  title: string;
  requesterId?: string;
  requesterName: string;
  resourceType: ResourceType;
  subject: Subject;
  status: ApprovalStatus;
  submittedAt: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  riskFlags: string[];
  resource?: GeneratedResource;
  reviewerNote?: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
}

export interface CreateApprovalRequestInput {
  requestType?: ApprovalRequestType;
  title: string;
  resourceType: ResourceType;
  subject: Subject;
  riskFlags: string[];
  resource: GeneratedResource;
  organizationUnitId?: string;
  reviewerNote?: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
}

export interface UsageAnalytics {
  resourcesGeneratedThisMonth: number;
  pdfExportsThisMonth: number;
  activeTeachers: number;
  activeStudents: number;
  approvalQueueCount: number;
  averageGenerationSeconds: number;
  byResourceType: {
    resourceType: ResourceType;
    count: number;
  }[];
}

export interface StudentProgressSummary {
  studentId: string;
  studentName: string;
  classroomId: string;
  classroomName: string;
  gradeLevel: string;
  completionRate: number;
  assignmentCount: number;
  visibleAssignments: number;
  overdueAssignments: number;
  masteryBand: MasteryBand;
  riskLevel: ProgressRiskLevel;
  interventionFlags: string[];
  lastActivityAt?: string;
}

export interface ClassroomProgressSummary {
  classroomId: string;
  classroomName: string;
  teacherId: string;
  teacherName: string;
  gradeLevel: string;
  subjectFocus: Subject[];
  studentCount: number;
  activeAssignments: number;
  averageCompletionRate: number;
  deliveredAssignments: number;
  overdueAssignments: number;
  masteryBand: MasteryBand;
  riskLevel: ProgressRiskLevel;
  interventionFlags: string[];
}

export interface SubjectProgressSummary {
  subject: Subject;
  assignmentCount: number;
  averageCompletionRate: number;
  deliveredAssignments: number;
  masteryBand: MasteryBand;
  riskLevel: ProgressRiskLevel;
}

export interface StandardProgressSummary {
  standardId: string;
  code: string;
  subject: Subject;
  gradeBand: string;
  description: string;
  reviewedSubmissions: number;
  averageScore: number;
  masteryBand: MasteryBand;
  riskLevel: ProgressRiskLevel;
}

export interface EnterpriseProgressAnalytics {
  tenantId: string;
  generatedAt: string;
  averageCompletionRate: number;
  deliveredAssignments: number;
  visibleAssignments: number;
  overdueAssignments: number;
  studentsAtRisk: number;
  classroomsAtRisk: number;
  masteryBand: MasteryBand;
  riskLevel: ProgressRiskLevel;
  interventionFlags: string[];
  studentSummaries: StudentProgressSummary[];
  classroomSummaries: ClassroomProgressSummary[];
  subjectSummaries: SubjectProgressSummary[];
  standardSummaries: StandardProgressSummary[];
}

export interface LmsIntegration {
  id: string;
  name: "Google Classroom" | "Canvas" | "Schoology" | "Moodle";
  status: IntegrationStatus;
  description: string;
}

export interface LmsSyncRun {
  id: string;
  tenantId?: string;
  assignmentId: string;
  assignmentTitle: string;
  classroomId?: string;
  classroomName?: string;
  integrationId: string;
  integrationName: LmsIntegration["name"];
  status: LmsSyncRunStatus;
  attempt: number;
  maxAttempts: number;
  queuedAt: string;
  startedAt?: string;
  completedAt?: string;
  nextRetryAt?: string;
  externalUrl?: string;
  errorMessage?: string;
  triggeredById?: string;
  triggeredByName?: string;
}

export interface LmsSyncQueueSummary {
  tenantId: string;
  generatedAt: string;
  queued: number;
  failed: number;
  synced: number;
  retrying: number;
  retryable: number;
  runs: LmsSyncRun[];
}

export interface AiSafetyEvaluation {
  id: string;
  tenantId?: string;
  resourceId: string;
  resourceTitle: string;
  resourceType: string;
  subject: string;
  gradeLevel: string;
  status: ResourceGovernanceMetadata["status"];
  riskLevel: ResourceGovernanceMetadata["riskLevel"];
  flags: ResourceGovernanceMetadata["flags"];
  teacherReviewRequired: boolean;
  checkedAt: string;
  generatedById?: string;
  generatedByName?: string;
  modelProvider: ResourceGovernanceMetadata["modelProvider"];
  promptPolicyVersion: string;
  inputFingerprint: string;
  sourceTopic: string;
}

export interface AiSafetyEvaluationSummary {
  tenantId: string;
  generatedAt: string;
  total: number;
  cleared: number;
  needsReview: number;
  blocked: number;
  highRisk: number;
  evaluations: AiSafetyEvaluation[];
}

export interface HardenEnterpriseAiSafetyInput {
  reviewNote?: string;
}

export interface HardenEnterpriseAiSafetyResult {
  snapshot: EnterpriseSnapshot;
  reviewedEvaluationIds: string[];
  aiSafetySummary: AiSafetyEvaluationSummary;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface SsoConfiguration {
  provider: "Google Workspace" | "Microsoft Entra ID" | "SAML";
  status: IntegrationStatus;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
}

export type EnterpriseSsoReadinessStatus = "ready" | "needs_attention" | "blocked";

export type SsoClaimMappingStatus = "enabled" | "disabled";

export type SsoClaimMatchType = "email_domain" | "group" | "claim";

export type SsoClaimValue = string | string[] | boolean | number;

export interface SsoClaimMapping {
  id: string;
  tenantId: string;
  status: SsoClaimMappingStatus;
  matchType: SsoClaimMatchType;
  claimKey?: string;
  matchValue: string;
  assignedRoles: EnterpriseRole[];
  organizationUnitId?: string;
  organizationUnitName?: string;
  allowStudentAccess?: boolean;
  createdAt: string;
  updatedAt: string;
  updatedByName: string;
}

export interface RolePermissionMatrixItem {
  role: EnterpriseRole;
  label: string;
  description: string;
  permissions: EnterprisePermission[];
  locked?: boolean;
}

export interface EnterpriseSession {
  id: string;
  tenantId?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  roles: EnterpriseRole[];
  deviceName: string;
  deviceTrustLevel?: "managed" | "trusted" | "untrusted";
  deviceTrustAttestedAt?: string;
  ipAddress: string;
  status: UserSessionStatus;
  createdAt: string;
  lastSeenAt: string;
  reauthRequiredAt?: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface SessionPolicyExceptionApproval {
  id: string;
  tenantId: string;
  sessionId: string;
  userId: string;
  userName: string;
  deviceName: string;
  ipAddress: string;
  riskLevel: "medium" | "high" | "critical";
  riskScore: number;
  reasonCodes: string[];
  recommendedAction: string;
  exceptionTtlHours: number;
  privilegedSession: boolean;
  mobileRecoveryRequired: boolean;
  status: SessionPolicyExceptionApprovalStatus;
  requestedById: string;
  requestedByName: string;
  createdAt: string;
  reviewDueAt: string;
  exceptionExpiresAt?: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewerNote?: string;
}

export interface CreateSessionPolicyExceptionApprovalInput {
  sessionId: string;
  reviewerNote?: string;
}

export interface UpdateSessionPolicyExceptionApprovalInput {
  id: string;
  status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
  reviewerNote?: string;
}

export interface SessionPolicyExceptionApprovalResult {
  snapshot: EnterpriseSnapshot;
  approval: SessionPolicyExceptionApproval;
}

export interface AccessReviewFinding {
  id: string;
  severity: AccessReviewFindingSeverity;
  userId?: string;
  userName?: string;
  userType: "owner" | "teacher" | "student" | "session" | "role";
  issue: string;
  recommendedAction: string;
  status: "open" | "resolved";
}

export interface AccessReview {
  id: string;
  tenantId: string;
  status: AccessReviewStatus;
  periodStart: string;
  periodEnd: string;
  reviewerId: string;
  reviewerName: string;
  reviewerRoles: EnterpriseRole[];
  createdAt: string;
  completedAt?: string;
  completionNote?: string;
  totalStaffAccounts: number;
  totalStudentAccounts: number;
  activeSessions: number;
  privilegedAccounts: number;
  deprovisionedAccounts: number;
  findings: AccessReviewFinding[];
  resolvedFindingCount?: number;
}

export interface CreateAccessReviewInput {
  periodStart?: string;
  periodEnd?: string;
}

export interface CompleteAccessReviewInput {
  id: string;
  completionNote: string;
  resolvedFindingIds?: string[];
}

export interface AccessReviewResult {
  snapshot: EnterpriseSnapshot;
  review: AccessReview;
}

export interface HardenEnterpriseAccessReviewInput {
  periodStart?: string;
  periodEnd?: string;
  completionNote?: string;
}

export interface HardenEnterpriseAccessReviewResult {
  snapshot: EnterpriseSnapshot;
  review: AccessReview;
  createdReview: boolean;
  completedReview: boolean;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface EnterpriseInvitation {
  id: string;
  tenantId: string;
  email: string;
  name?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  status: EnterpriseInvitationStatus;
  tokenPreview: string;
  invitedById: string;
  invitedByName: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string;
  acceptedByUserId?: string;
  revokedAt?: string;
  revokedByName?: string;
}

export interface CreateEnterpriseInvitationInput {
  email: string;
  name?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  expiresInDays: number;
}

export interface AcceptEnterpriseInvitationInput {
  invitationId: string;
  acceptanceCode: string;
  deviceName: string;
}

export interface CreateEnterpriseDemoSessionInput {
  userId: string;
  deviceName: string;
}

export interface CreateEnterpriseSsoSessionInput {
  email: string;
  name?: string;
  claims: Record<string, SsoClaimValue>;
  deviceName: string;
  idToken?: string;
}

export interface EnterpriseAuthResult {
  snapshot: EnterpriseSnapshot;
  session: EnterpriseSession;
  sessionToken?: string;
  ssoEvaluation?: SsoClaimsEvaluation;
}

export interface EnterpriseSessionIssuanceResult extends EnterpriseAuthResult {
  sessionToken: string;
}

export interface TenantSecurityPolicy {
  allowedEmailDomains: string[];
  requireApprovalBeforeSharing: boolean;
  allowStudentSelfAccess: boolean;
  defaultTemplateVisibility: TemplateVisibility;
  dataRetentionDays: number;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  legalHoldUpdatedAt?: string;
  legalHoldUpdatedByName?: string;
  updatedAt?: string;
}

export interface CompliancePolicyRule {
  id: string;
  tenantId?: string;
  name: string;
  description: string;
  action: PolicyAction;
  effect: PolicyRuleEffect;
  status: PolicyRuleStatus;
  severity: PolicySeverity;
  organizationUnitIds?: string[];
  version?: number;
  previousVersion?: number;
  approvalStatus?: PolicyRuleApprovalStatus;
  effectiveAt?: string;
  approvedAt?: string;
  approvedByName?: string;
  changeSummary?: string;
  rollbackVersion?: number;
  versionHistory?: CompliancePolicyRuleVersion[];
  updatedAt?: string;
}

export type PolicyRuleApprovalStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected";

export interface CompliancePolicyRuleVersion {
  version: number;
  status: PolicyRuleStatus;
  effect: PolicyRuleEffect;
  severity: PolicySeverity;
  organizationUnitIds?: string[];
  approvalStatus: PolicyRuleApprovalStatus;
  effectiveAt?: string;
  approvedAt?: string;
  approvedByName?: string;
  changeSummary?: string;
  createdAt: string;
}

export interface PolicyDecision {
  id: string;
  tenantId: string;
  requestId?: string;
  action: PolicyAction;
  effect: PolicyRuleEffect;
  allowed: boolean;
  requiresApproval: boolean;
  actorId: string;
  actorName: string;
  entityType: AuditLogEntry["entityType"] | "resource" | "source";
  entityId?: string;
  ruleIds: string[];
  reasons: string[];
  createdAt: string;
}

export interface PolicyViolation {
  id: string;
  tenantId: string;
  decisionId: string;
  action: PolicyAction;
  severity: PolicySeverity;
  status: PolicyViolationStatus;
  actorId: string;
  actorName: string;
  entityType: PolicyDecision["entityType"];
  entityId?: string;
  reasons: string[];
  createdAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface UpdatePolicyViolationStatusInput {
  status: Exclude<PolicyViolationStatus, "open">;
  resolutionNote?: string;
}

export interface UpdateSsoInput {
  provider: SsoConfiguration["provider"];
  status: IntegrationStatus;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
}

export interface UpsertSsoClaimMappingInput {
  id?: string;
  status: SsoClaimMappingStatus;
  matchType: SsoClaimMatchType;
  claimKey?: string;
  matchValue: string;
  assignedRoles: EnterpriseRole[];
  organizationUnitId?: string;
  allowStudentAccess?: boolean;
}

export interface EnterpriseSsoReadinessSummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseSsoReadinessStatus;
  provider: SsoConfiguration["provider"];
  providerStatus: IntegrationStatus;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
  enabledMappings: number;
  staffMappings: number;
  adminMappings: number;
  activeStaffSessions: number;
  blockedSessionAttempts: number;
  latestEvaluationAt?: string;
  latestSsoSessionAt?: string;
  evidence: string[];
  recommendedActions: string[];
}

export interface HardenEnterpriseSsoInput {
  provider?: SsoConfiguration["provider"];
  staffEmailDomain?: string;
  adminGroup?: string;
  organizationUnitId?: string;
}

export interface HardenEnterpriseSsoResult {
  snapshot: EnterpriseSnapshot;
  ssoReadiness: EnterpriseSsoReadinessSummary;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
}

export interface EvaluateSsoClaimsInput {
  email: string;
  claims: Record<string, SsoClaimValue>;
}

export interface SsoClaimsEvaluation {
  tenantId: string;
  email: string;
  matchedMappingIds: string[];
  assignedRoles: EnterpriseRole[];
  organizationUnitId?: string;
  organizationUnitName?: string;
  allowed: boolean;
  blockReason?: string;
  normalizedClaims: Record<string, SsoClaimValue>;
}

export interface UpdateTenantSecurityInput {
  allowedEmailDomains: string[];
  requireApprovalBeforeSharing: boolean;
  allowStudentSelfAccess: boolean;
  defaultTemplateVisibility: TemplateVisibility;
  dataRetentionDays: number;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
}

export interface DataExportRequest {
  id: string;
  tenantId: string;
  scope: DataExportScope;
  format: DataExportFormat;
  status: DataExportStatus;
  requestedById: string;
  requestedByName: string;
  studentId?: string;
  organizationUnitId?: string;
  recordCount: number;
  downloadUrl?: string;
  createdAt: string;
  completedAt?: string;
  failureReason?: string;
}

export interface DataRetentionSummary {
  auditLog: number;
  policyDecisions: number;
  policyViolations: number;
  expiredSessions: number;
  expiredInvitations: number;
}

export interface DataRetentionRun {
  id: string;
  tenantId: string;
  mode: RetentionRunMode;
  status: DataRetentionStatus;
  retentionDays: number;
  cutoffDate: string;
  summary: DataRetentionSummary;
  removed: DataRetentionSummary;
  legalHoldEnabled?: boolean;
  legalHoldReason?: string;
  startedById: string;
  startedByName: string;
  createdAt: string;
  completedAt: string;
}

export interface DataSubjectRequest {
  id: string;
  tenantId: string;
  studentId: string;
  studentName: string;
  requesterName: string;
  requestType: DataSubjectRequestType;
  status: DataSubjectRequestStatus;
  reason?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  resolvedByName?: string;
}

export interface ImplementationChecklistItem {
  id: string;
  tenantId: string;
  category: ImplementationStepCategory;
  title: string;
  description: string;
  ownerRole: EnterpriseRole;
  status: ImplementationStepStatus;
  required: boolean;
  dueAt?: string;
  blockerNote?: string;
  completedAt?: string;
  updatedAt?: string;
}

export interface ImplementationChecklistSummary {
  total: number;
  completed: number;
  blocked: number;
  requiredRemaining: number;
  percentComplete: number;
  nextMilestone?: string;
}

export interface LaunchReadinessCheck {
  id: string;
  category:
    | ImplementationStepCategory
    | "capacity"
    | "compliance"
    | "branding"
    | "ai_governance"
    | "review_queue";
  title: string;
  status: LaunchReadinessCheckStatus;
  blocking: boolean;
  message: string;
  evidence?: string;
}

export interface LaunchReadinessReport {
  ready: boolean;
  generatedAt: string;
  blockers: number;
  warnings: number;
  requiredSteps: number;
  completedRequiredSteps: number;
  checks: LaunchReadinessCheck[];
}

export interface TenantHealthSignal {
  id: string;
  label: string;
  status: TenantHealthSignalStatus;
  scoreImpact: number;
  message: string;
  evidence?: string;
}

export interface TenantHealthScore {
  score: number;
  status: TenantHealthStatus;
  generatedAt: string;
  renewalAt: string;
  daysToRenewal: number;
  signals: TenantHealthSignal[];
  recommendedActions: string[];
  reviewedAt?: string;
  reviewedByName?: string;
}

export interface EnterpriseServiceHealthCheck {
  id: string;
  tenantId: string;
  name: string;
  category: EnterpriseServiceHealthCategory;
  status: EnterpriseServiceHealthStatus;
  uptimePercent: number;
  latencyMs: number;
  checkedAt: string;
  ownerRole: EnterpriseRole;
  evidence: string[];
  openIncidentId?: string;
  action?: string;
}

export interface EnterpriseServiceHealthSummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseServiceHealthStatus;
  servicesTotal: number;
  operational: number;
  degraded: number;
  down: number;
  maintenance: number;
  averageUptimePercent: number;
  p95LatencyMs: number;
  checks: EnterpriseServiceHealthCheck[];
  recommendedActions: string[];
}

export interface EnterpriseContinuityBackupRun {
  id: string;
  tenantId: string;
  scope: EnterpriseBackupScope;
  status: EnterpriseBackupRunStatus;
  startedAt: string;
  completedAt?: string;
  storageRegion: string;
  encrypted: boolean;
  retentionUntil: string;
  rpoMinutes: number;
  recordCount: number;
  checksum?: string;
  evidence: string[];
  failureReason?: string;
}

export interface EnterpriseRestoreDrill {
  id: string;
  tenantId: string;
  backupRunId: string;
  status: EnterpriseRestoreDrillStatus;
  testedAt?: string;
  scheduledAt?: string;
  nextDueAt?: string;
  testedByName?: string;
  restoreDrillCadenceDays?: number;
  rtoMinutes?: number;
  recoveredRecords: number;
  validationSummary: string;
  evidence: string[];
  action?: string;
}

export interface EnterpriseContinuitySummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseContinuityStatus;
  backupRuns: number;
  completedBackups: number;
  failedBackups: number;
  encryptedBackups: number;
  retainedBackups: number;
  latestBackupAt?: string;
  latestRestoreDrillAt?: string;
  latestRestoreDrillStatus?: EnterpriseRestoreDrillStatus;
  rpoMinutes?: number;
  rtoMinutes?: number;
  backups: EnterpriseContinuityBackupRun[];
  restoreDrills: EnterpriseRestoreDrill[];
  recommendedActions: string[];
}

export interface EnterpriseLegalDocument {
  id: string;
  tenantId: string;
  category: EnterpriseLegalDocumentCategory;
  title: string;
  status: EnterpriseLegalDocumentStatus;
  version: string;
  ownerRole: EnterpriseRole;
  effectiveAt?: string;
  acceptedAt?: string;
  expiresAt?: string;
  reviewedAt?: string;
  evidence: string[];
  action?: string;
}

export interface EnterpriseLegalPrivacySummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseLegalPrivacyStatus;
  documentsTotal: number;
  accepted: number;
  pending: number;
  needsReview: number;
  expired: number;
  latestAcceptedAt?: string;
  documents: EnterpriseLegalDocument[];
  recommendedActions: string[];
}

export interface EnterpriseSupportCase {
  id: string;
  tenantId: string;
  title: string;
  description: string;
  category: EnterpriseSupportCaseCategory;
  priority: EnterpriseSupportCasePriority;
  status: EnterpriseSupportCaseStatus;
  channel: EnterpriseSupportChannel;
  requesterName: string;
  requesterRole: EnterpriseRole;
  ownerRole: EnterpriseRole;
  ownerName?: string;
  createdAt: string;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  firstRespondedAt?: string;
  resolvedAt?: string;
  slaStatus?: EnterpriseSupportSlaStatus;
  escalationLevel?: number;
  evidence: string[];
  action?: string;
}

export interface EnterpriseSupportSlaSummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseSupportSlaReadinessStatus;
  casesTotal: number;
  active: number;
  resolved: number;
  p1: number;
  p2: number;
  dueSoon: number;
  breached: number;
  averageFirstResponseMinutes?: number;
  latestCaseAt?: string;
  cases: EnterpriseSupportCase[];
  recommendedActions: string[];
}

export interface EnterpriseAccessibilityArtifact {
  id: string;
  tenantId: string;
  category: EnterpriseAccessibilityArtifactCategory;
  title: string;
  status: EnterpriseAccessibilityArtifactStatus;
  standard: string;
  ownerRole: EnterpriseRole;
  reviewedAt?: string;
  dueAt?: string;
  evidence: string[];
  action?: string;
}

export interface EnterpriseAccessibilitySummary {
  tenantId: string;
  generatedAt: string;
  status: EnterpriseAccessibilityReadinessStatus;
  artifactsTotal: number;
  ready: number;
  needsReview: number;
  blocked: number;
  latestReviewAt?: string;
  artifacts: EnterpriseAccessibilityArtifact[];
  recommendedActions: string[];
}

export interface EnterpriseProcurementEvidenceItem {
  id: string;
  label: string;
  status: EnterpriseProcurementReadinessStatus;
  ownerRole: EnterpriseRole;
  evidence: string[];
  action?: string;
}

export interface EnterpriseProcurementReadinessPacket {
  tenantId: string;
  tenantName: string;
  generatedAt: string;
  status: EnterpriseProcurementReadinessStatus;
  score: number;
  buyerSummary: string[];
  evidenceItems: EnterpriseProcurementEvidenceItem[];
  requiredActions: string[];
  legalPrivacy: EnterpriseLegalPrivacySummary;
  accessibility: EnterpriseAccessibilitySummary;
  supportSla: EnterpriseSupportSlaSummary;
  serviceHealth: EnterpriseServiceHealthSummary;
  continuity: EnterpriseContinuitySummary;
  auditIntegrity: AuditIntegrityReport;
  trustEvidenceScore: number;
}

export interface EnterpriseRiskItem {
  id: string;
  category: EnterpriseRiskCategory;
  severity: EnterpriseRiskSeverity;
  status: EnterpriseRiskStatus;
  title: string;
  message: string;
  evidence?: string;
  entityType?: string;
  entityId?: string;
  ownerRole?: EnterpriseRole;
  recommendedAction: string;
  detectedAt: string;
}

export interface EnterpriseRiskRegister {
  tenantId: string;
  generatedAt: string;
  total: number;
  critical: number;
  warning: number;
  info: number;
  open: number;
  watch: number;
  resolved: number;
  topRisks: EnterpriseRiskItem[];
  items: EnterpriseRiskItem[];
}

export interface EnterpriseRiskRemediationAction {
  riskId: string;
  category: EnterpriseRiskCategory;
  severity: EnterpriseRiskSeverity;
  status: EnterpriseRiskStatus;
  title: string;
  ownerRole?: EnterpriseRole;
  entityType?: string;
  entityId?: string;
  recommendedAction: string;
  notificationId?: string;
}

export interface CreateRiskRemediationPlanInput {
  riskIds?: string[];
  includeWatchItems?: boolean;
  notifyOwners?: boolean;
  note?: string;
}

export interface EnterpriseRiskRemediationPlan {
  tenantId: string;
  generatedAt: string;
  createdById: string;
  createdByName: string;
  selectedRiskCount: number;
  critical: number;
  warning: number;
  info: number;
  notificationsCreated: number;
  recommendedSequence: string[];
  actions: EnterpriseRiskRemediationAction[];
  note?: string;
}

export interface CreateRiskRemediationPlanResult {
  snapshot: EnterpriseSnapshot;
  register: EnterpriseRiskRegister;
  plan: EnterpriseRiskRemediationPlan;
}

export type EnterpriseIncidentSeverity = "sev1" | "sev2" | "sev3" | "sev4";

export type EnterpriseIncidentStatus =
  | "open"
  | "triaging"
  | "mitigating"
  | "resolved"
  | "postmortem_required";

export type EnterpriseIncidentCategory =
  | "availability"
  | "security"
  | "identity"
  | "data_governance"
  | "ai_safety"
  | "content_delivery"
  | "lms_sync"
  | "policy"
  | "billing";

export type EnterpriseIncidentRunbookStepStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "blocked";

export type EnterpriseIncidentSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";

export interface EnterpriseIncidentRunbookStep {
  id: string;
  title: string;
  ownerRole: EnterpriseRole;
  status: EnterpriseIncidentRunbookStepStatus;
  dueAt: string;
  evidence?: string;
  completedAt?: string;
}

export interface EnterpriseIncidentTimelineEvent {
  id: string;
  type: "created" | "status_changed" | "owner_changed" | "runbook_updated" | "work_order_created";
  actorId: string;
  actorName: string;
  message: string;
  createdAt: string;
}

export interface EnterpriseIncident {
  id: string;
  tenantId: string;
  title: string;
  description: string;
  category: EnterpriseIncidentCategory;
  severity: EnterpriseIncidentSeverity;
  status: EnterpriseIncidentStatus;
  impact: string;
  ownerRole: EnterpriseRole;
  ownerUserId?: string;
  ownerName?: string;
  sourceEntityType?: AuditLogEntry["entityType"] | string;
  sourceEntityId?: string;
  notificationId?: string;
  workOrderId?: string;
  dueAt: string;
  slaStatus?: EnterpriseIncidentSlaStatus;
  slaBreachedAt?: string;
  runbookSteps: EnterpriseIncidentRunbookStep[];
  timeline: EnterpriseIncidentTimelineEvent[];
  createdAt: string;
  updatedAt?: string;
  acknowledgedAt?: string;
  mitigatedAt?: string;
  resolvedAt?: string;
}

export interface CreateEnterpriseIncidentInput {
  title: string;
  description: string;
  category: EnterpriseIncidentCategory;
  severity: EnterpriseIncidentSeverity;
  impact?: string;
  ownerRole?: EnterpriseRole;
  ownerUserId?: string;
  sourceEntityType?: EnterpriseIncident["sourceEntityType"];
  sourceEntityId?: string;
  createWorkOrder?: boolean;
  note?: string;
}

export interface UpdateEnterpriseIncidentInput {
  id: string;
  status?: EnterpriseIncidentStatus;
  severity?: EnterpriseIncidentSeverity;
  ownerUserId?: string;
  ownerName?: string;
  runbookStepId?: string;
  runbookStepStatus?: EnterpriseIncidentRunbookStepStatus;
  evidence?: string;
  note?: string;
}

export interface EnterpriseIncidentQueueSummary {
  tenantId: string;
  generatedAt: string;
  total: number;
  active: number;
  open: number;
  triaging: number;
  mitigating: number;
  postmortemRequired: number;
  resolved: number;
  sev1: number;
  sev2: number;
  dueSoon: number;
  breached: number;
  incidents: EnterpriseIncident[];
}

export interface EnterpriseIncidentMutationResult {
  snapshot: EnterpriseSnapshot;
  incident: EnterpriseIncident;
  queue: EnterpriseIncidentQueueSummary;
  workOrder?: LaunchWorkOrder;
}

export interface CustomerSuccessMilestone {
  id: string;
  title: string;
  ownerRole: EnterpriseRole;
  status: CustomerSuccessMilestoneStatus;
  dueAt?: string;
  note?: string;
  completedAt?: string;
  updatedAt?: string;
}

export interface CustomerSuccessPlan {
  tenantId: string;
  ownerName: string;
  lifecycleStage: CustomerSuccessLifecycleStage;
  goals: string[];
  milestones: CustomerSuccessMilestone[];
  updatedAt: string;
}

export interface UpdateCustomerSuccessMilestoneInput {
  id: string;
  status: CustomerSuccessMilestoneStatus;
  note?: string;
}

export interface OrganizationPlanUsage {
  organizationUnitId: string;
  organizationUnitName: string;
  teacherSeatsUsed: number;
  teacherSeatLimit: number;
  studentsUsed: number;
  studentLimit: number;
}

export interface PlanUsageSnapshot {
  tenantId: string;
  plan: TenantPlan;
  billingStatus: BillingStatus;
  teacherSeatsUsed: number;
  activeTeacherSeats: number;
  invitedTeacherSeats: number;
  teacherSeatLimit: number;
  studentsUsed: number;
  studentLimit: number;
  organizationUsage: OrganizationPlanUsage[];
  updatedAt: string;
}

export interface PlanLimitEvent {
  id: string;
  tenantId: string;
  metric: PlanLimitMetric;
  status: PlanLimitEventStatus;
  message: string;
  currentValue: number;
  limitValue: number;
  organizationUnitId?: string;
  organizationUnitName?: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedByName?: string;
}

export interface EnterpriseReportSummary {
  resourcesGenerated: number;
  pdfExports: number;
  activeTeachers: number;
  activeStudents: number;
  approvalQueueCount: number;
  averageGenerationSeconds: number;
  auditEvents: number;
  blockedPlanEvents: number;
  openPolicyViolations: number;
}

export interface EnterpriseReportBreakdownItem {
  label: string;
  count: number;
}

export interface EnterpriseUsageReport {
  tenantId: string;
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  summary: EnterpriseReportSummary;
  resourceMix: UsageAnalytics["byResourceType"];
  actionActivity: EnterpriseReportBreakdownItem[];
  roleActivity: EnterpriseReportBreakdownItem[];
  capacity: PlanUsageSnapshot;
  recentAudit: AuditLogEntry[];
  recentPolicyViolations: PolicyViolation[];
  recentLimitEvents: PlanLimitEvent[];
}

export type RenewalEvidenceReadinessStatus = "ready" | "needs_attention" | "blocked";

export interface RenewalEvidenceRisk {
  id: string;
  label: string;
  severity: "info" | "warning" | "critical";
  message: string;
  evidence?: string;
}

export interface RenewalEvidenceSection {
  heading: string;
  items: string[];
}

export interface PolicyRemediationEvidenceItem {
  violationId: string;
  decisionId: string;
  action: PolicyAction;
  severity: PolicySeverity;
  status: PolicyViolationStatus;
  actorName: string;
  entityType: PolicyDecision["entityType"];
  entityId?: string;
  reasons: string[];
  createdAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
  workOrderId?: string;
  workOrderTitle?: string;
  workOrderStatus?: LaunchWorkOrderStatus;
  workOrderPriority?: LaunchWorkOrderPriority;
  workOrderOwnerName?: string;
  workOrderDueAt?: string;
  workOrderCompletedAt?: string;
  workOrderAuditId?: string;
  workOrderAuditAt?: string;
  resolutionAuditId?: string;
  resolutionAuditAt?: string;
}

export interface PolicyRemediationEvidence {
  openViolations: number;
  criticalOpenViolations: number;
  resolvedViolations: number;
  activeWorkOrders: number;
  completedWorkOrders: number;
  unresolvedWithoutWorkOrder: number;
  latestResolutionAt?: string;
  items: PolicyRemediationEvidenceItem[];
}

export interface EnterpriseRenewalEvidencePacket {
  tenantId: string;
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  renewalAt: string;
  daysToRenewal: number;
  readinessStatus: RenewalEvidenceReadinessStatus;
  readinessScore: number;
  executiveSummary: string[];
  proofPoints: string[];
  risks: RenewalEvidenceRisk[];
  requiredActions: string[];
  sections: RenewalEvidenceSection[];
  riskRegister: EnterpriseRiskRegister;
  riskRemediationPlan?: EnterpriseRiskRemediationPlan;
  policyRemediationEvidence: PolicyRemediationEvidence;
  auditIntegrity: AuditIntegrityReport;
  usageSummary: EnterpriseReportSummary;
  tenantHealth: TenantHealthScore;
  launchReadiness: LaunchReadinessReport;
  customerSuccessPlan: CustomerSuccessPlan;
  capacity: PlanUsageSnapshot;
}

export type LaunchEvidenceStatus =
  | "blocked"
  | "warning_ack_required"
  | "ready_for_signoff"
  | "signed_off";

export interface LaunchEvidenceItem {
  id: string;
  label: string;
  status: LaunchReadinessCheckStatus | CustomerSuccessMilestoneStatus | "complete" | "open";
  message: string;
  evidence?: string;
}

export interface LaunchOwnerSignOff {
  status: "not_ready" | "ready" | "signed_off";
  required: boolean;
  signedOffAt?: string;
  signedOffById?: string;
  signedOffByName?: string;
  note?: string;
  warningsAcknowledged: boolean;
  criticalRisksAcknowledged: boolean;
}

export interface LaunchCustomerSuccessHandoff {
  ownerName: string;
  lifecycleStage: CustomerSuccessLifecycleStage;
  openMilestones: number;
  blockedMilestones: number;
  nextMilestone?: string;
  recommendedActions: string[];
}

export type LaunchApprovalGateStatus = "clear" | "approval_required" | "blocked";

export interface LaunchApprovalGateRequirement {
  id: string;
  label: string;
  status: "met" | "required" | "blocked";
  ownerRole: EnterpriseRole;
  message: string;
  evidence?: string;
}

export interface LaunchApprovalGate {
  status: LaunchApprovalGateStatus;
  requiredApproverRoles: EnterpriseRole[];
  criticalRisks: number;
  launchBlockers: number;
  remediationActions: number;
  warnings: number;
  requirements: LaunchApprovalGateRequirement[];
  recommendedActions: string[];
}

export interface LaunchEvidencePacket {
  tenantId: string;
  tenantName: string;
  generatedAt: string;
  launchStatus: LaunchEvidenceStatus;
  activationStatus: TenantStatus;
  launchReadiness: LaunchReadinessReport;
  implementationSummary: ImplementationChecklistSummary;
  ownerSignOff: LaunchOwnerSignOff;
  approvalGate: LaunchApprovalGate;
  customerSuccessHandoff: LaunchCustomerSuccessHandoff;
  evidenceItems: LaunchEvidenceItem[];
  auditTrail: AuditLogEntry[];
  aiSafetySummary: {
    total: number;
    needsReview: number;
    blocked: number;
    highRisk: number;
  };
  reviewQueueSummary: {
    open: number;
    overdue: number;
    urgent: number;
  };
  policyRemediationEvidence: PolicyRemediationEvidence;
  auditIntegrity: AuditIntegrityReport;
  exportSummary: {
    reportExports: number;
    latestExportAt?: string;
  };
  recommendedActions: string[];
}

export type TrustEvidenceStatus = "ready" | "needs_attention" | "blocked";

export type TrustEvidenceControlStatus = "met" | "needs_attention" | "blocked";

export type TrustEvidenceControlCategory =
  | "identity"
  | "security"
  | "data"
  | "governance"
  | "operations"
  | "accessibility"
  | "content_safety";

export interface EnterpriseTrustEvidenceControl {
  id: string;
  label: string;
  category: TrustEvidenceControlCategory;
  status: TrustEvidenceControlStatus;
  ownerRole: EnterpriseRole;
  evidence: string[];
  action?: string;
}

export interface EnterpriseTrustEvidenceSection {
  heading: string;
  status: TrustEvidenceStatus;
  summary: string;
  evidence: string[];
  risks?: string[];
}

export interface EnterpriseTrustEvidencePacket {
  tenantId: string;
  tenantName: string;
  generatedAt: string;
  status: TrustEvidenceStatus;
  score: number;
  executiveSummary: string[];
  controls: EnterpriseTrustEvidenceControl[];
  sections: EnterpriseTrustEvidenceSection[];
  recommendedActions: string[];
  auditIntegrity: AuditIntegrityReport;
  launchReadiness: LaunchReadinessReport;
  identitySummary: {
    ssoStatus: IntegrationStatus;
    ssoProvider: SsoConfiguration["provider"];
    enforcedForStaff: boolean;
    enabledClaimMappings: number;
    directorySyncJobs: number;
    directorySyncRuns: number;
    directoryEventsQueued: number;
    directoryEventsRetrying: number;
    directoryEventsDeadLetter: number;
    webhookConfigured: boolean;
    latestDirectorySyncStatus?: IdentityProviderDirectorySyncRun["status"];
    latestDirectorySyncAt?: string;
  };
  rosterSummary: {
    activeTeachers: number;
    deprovisionedTeachers: number;
    activeStudents: number;
    rosterSyncRuns: number;
    openImportIssues: number;
  };
  dataGovernanceSummary: {
    retentionDays: number;
    legalHoldEnabled: boolean;
    retentionRuns: number;
    dataExports: number;
    openDataSubjectRequests: number;
    latestRetentionRunAt?: string;
  };
  policySummary: {
    enabledPolicies: number;
    openViolations: number;
    criticalOpenViolations: number;
    activeWorkOrders: number;
    completedWorkOrders: number;
  };
  accessibilitySummary: {
    status: EnterpriseAccessibilityReadinessStatus;
    artifactsTotal: number;
    ready: number;
    needsReview: number;
    blocked: number;
    latestReviewAt?: string;
  };
  operationsSummary: {
    activeIncidents: number;
    sev1Incidents: number;
    sev2Incidents: number;
    breachedIncidentSlas: number;
    postmortemRequired: number;
    launchWorkOrdersOpen: number;
    launchWorkOrdersBreached: number;
    serviceHealthStatus: EnterpriseServiceHealthStatus;
    degradedServices: number;
    downServices: number;
    averageServiceUptimePercent: number;
    continuityStatus: EnterpriseContinuityStatus;
    failedBackups: number;
    latestBackupAt?: string;
    latestRestoreDrillAt?: string;
    legalPrivacyStatus: EnterpriseLegalPrivacyStatus;
    legalDocumentsPending: number;
    legalDocumentsExpired: number;
    supportSlaStatus: EnterpriseSupportSlaReadinessStatus;
    supportCasesActive: number;
    supportCasesDueSoon: number;
    supportCasesBreached: number;
    latestIncidentAt?: string;
    latestSupportCaseAt?: string;
  };
  reportExportSummary: {
    total: number;
    latestExportAt?: string;
  };
}

export type DistrictLaunchUnitStatus = "blocked" | "needs_attention" | "ready" | "launched";

export interface DistrictLaunchUnitSummary {
  organizationUnitId: string;
  organizationUnitName: string;
  type: OrganizationUnitType;
  organizationStatus: OrganizationUnitStatus;
  launchStatus: DistrictLaunchUnitStatus;
  teacherSeatsUsed: number;
  teacherSeatLimit: number;
  studentsUsed: number;
  studentLimit: number;
  classrooms: number;
  activeAssignments: number;
  deliveredAssignments: number;
  averageCompletionRate: number;
  openReviewTasks: number;
  overdueReviewTasks: number;
  aiSafetyNeedsReview: number;
  blockers: string[];
  warnings: string[];
  recommendedActions: string[];
}

export interface DistrictLaunchConsole {
  tenantId: string;
  tenantName: string;
  generatedAt: string;
  overallStatus: DistrictLaunchUnitStatus;
  totalUnits: number;
  schoolUnits: number;
  activeSchools: number;
  blockedUnits: number;
  needsAttentionUnits: number;
  readyUnits: number;
  launchedUnits: number;
  openReviewTasks: number;
  overdueReviewTasks: number;
  aiSafetyNeedsReview: number;
  aiSafetyBlocked: number;
  launchBlockers: number;
  capacityWarnings: number;
  topRisks: string[];
  recommendedActions: string[];
  unitSummaries: DistrictLaunchUnitSummary[];
}

export type DistrictLaunchUnitAction =
  | "activate_unit"
  | "pause_unit"
  | "create_capacity_plan"
  | "open_review_triage";

export interface DistrictLaunchUnitActionInput {
  organizationUnitId: string;
  action: DistrictLaunchUnitAction;
  note?: string;
}

export interface DistrictLaunchUnitActionResult {
  snapshot: EnterpriseSnapshot;
  console: DistrictLaunchConsole;
  workOrder?: LaunchWorkOrder;
}

export type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";

export type LaunchWorkOrderPriority = "normal" | "high" | "urgent";

export type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";

export type LaunchWorkOrderVisibleScope = "tenant" | "organization_unit";

export type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";

export type LaunchWorkOrderSlaEventType =
  | "due_soon"
  | "overdue"
  | "breach_escalated"
  | "due_date_changed";

export interface LaunchWorkOrderAssignmentEvent {
  id: string;
  actorId: string;
  actorName: string;
  previousOwnerUserId?: string;
  previousOwnerName?: string;
  nextOwnerUserId: string;
  nextOwnerName: string;
  note?: string;
  createdAt: string;
}

export interface LaunchWorkOrderEscalationEvent {
  id: string;
  level: number;
  actorId: string;
  actorName: string;
  reason: string;
  notificationId?: string;
  createdAt: string;
}

export interface LaunchWorkOrderSlaEvent {
  id: string;
  type: LaunchWorkOrderSlaEventType;
  actorId: string;
  actorName: string;
  message: string;
  previousDueAt?: string;
  nextDueAt?: string;
  notificationId?: string;
  createdAt: string;
}

export interface LaunchWorkOrder {
  id: string;
  tenantId: string;
  organizationUnitId: string;
  organizationUnitName: string;
  category: LaunchWorkOrderCategory;
  title: string;
  description: string;
  priority: LaunchWorkOrderPriority;
  status: LaunchWorkOrderStatus;
  ownerUserId?: string;
  ownerName?: string;
  dueAt: string;
  sourceAction?: DistrictLaunchUnitAction;
  sourceApprovalRequirementId?: string;
  sourcePolicyViolationId?: string;
  sourceNotificationId?: string;
  assignmentHistory?: LaunchWorkOrderAssignmentEvent[];
  escalationLevel?: number;
  escalationHistory?: LaunchWorkOrderEscalationEvent[];
  slaStatus?: LaunchWorkOrderSlaStatus;
  slaBreachedAt?: string;
  slaEvents?: LaunchWorkOrderSlaEvent[];
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
}

export interface UpdateLaunchWorkOrderInput {
  id: string;
  status?: LaunchWorkOrderStatus;
  priority?: LaunchWorkOrderPriority;
  ownerUserId?: string;
  ownerName?: string;
  dueAt?: string;
  note?: string;
}

export interface ReviewLaunchWorkOrderSlaInput {
  dueSoonHours?: number;
  escalateOverdueHours?: number;
  note?: string;
}

export interface LaunchWorkOrderSlaReviewResult {
  snapshot: EnterpriseSnapshot;
  queue: LaunchWorkOrderQueueSummary;
  reviewedAt: string;
  eventsCreated: number;
  notificationsCreated: number;
  escalated: number;
}

export type LaunchSlaMonitorTrigger = "manual" | "scheduled";

export type LaunchSlaMonitorStatus = "completed" | "skipped" | "failed";

export interface LaunchSlaMonitorDigest {
  id: string;
  tenantId: string;
  trigger: LaunchSlaMonitorTrigger;
  status: LaunchSlaMonitorStatus;
  actorId: string;
  actorName: string;
  policy: LaunchOperationsPolicy;
  dueSoon: number;
  overdue: number;
  breached: number;
  eventsCreated: number;
  notificationsCreated: number;
  escalated: number;
  workOrderIds: string[];
  note?: string;
  recommendedActions: string[];
  runtimeMs?: number;
  timeoutMs?: number;
  failureReason?: string;
  createdAt: string;
}

export interface RunLaunchSlaMonitorInput {
  trigger?: LaunchSlaMonitorTrigger;
  note?: string;
}

export interface LaunchSlaMonitorRunResult {
  snapshot: EnterpriseSnapshot;
  queue: LaunchWorkOrderQueueSummary;
  digest: LaunchSlaMonitorDigest;
}

export interface LaunchWorkOrderQueueSummary {
  tenantId: string;
  generatedAt: string;
  visibleScope: LaunchWorkOrderVisibleScope;
  visibleOrganizationUnitId?: string;
  visibleOrganizationUnitName?: string;
  canManageAll: boolean;
  total: number;
  open: number;
  inProgress: number;
  blocked: number;
  completed: number;
  overdue: number;
  dueSoon: number;
  breached: number;
  urgent: number;
  unassigned: number;
  assignedToMe: number;
  averageHoursOpen: number;
  maxEscalationLevel: number;
  slaReviewRecommended: boolean;
  workOrders: LaunchWorkOrder[];
}

export interface CreateLaunchApprovalWorkOrdersInput {
  note?: string;
}

export interface CreatePolicyViolationWorkOrdersInput {
  violationIds?: string[];
  note?: string;
}

export interface LaunchApprovalWorkOrderResult {
  snapshot: EnterpriseSnapshot;
  packet: LaunchEvidencePacket;
  queue: LaunchWorkOrderQueueSummary;
  workOrders: LaunchWorkOrder[];
  skippedRequirementIds: string[];
}

export interface PolicyViolationWorkOrderResult {
  snapshot: EnterpriseSnapshot;
  queue: LaunchWorkOrderQueueSummary;
  workOrders: LaunchWorkOrder[];
  skippedViolationIds: string[];
}

export interface HardenEnterprisePolicyReadinessInput {
  note?: string;
}

export interface HardenEnterprisePolicyReadinessResult {
  snapshot: EnterpriseSnapshot;
  createdWorkOrderIds: string[];
  completedWorkOrderIds: string[];
  resolvedViolationIds: string[];
  openPolicyViolations: number;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface SignOffTenantLaunchInput {
  acknowledgeWarnings: boolean;
  acknowledgeCriticalRisks?: boolean;
  note?: string;
}

export interface EnterpriseReportExport {
  id: string;
  tenantId: string;
  reportType: EnterpriseReportType;
  format: EnterpriseReportFormat;
  status: DataExportStatus;
  requestedById: string;
  requestedByName: string;
  periodStart: string;
  periodEnd: string;
  recordCount: number;
  riskCount?: number;
  criticalRiskCount?: number;
  remediationActionCount?: number;
  downloadUrl?: string;
  createdAt: string;
  completedAt?: string;
  failureReason?: string;
}

export interface CreateDataExportRequestInput {
  scope: DataExportScope;
  format: DataExportFormat;
  studentId?: string;
  organizationUnitId?: string;
}

export interface EnterpriseReportPeriodInput {
  periodStart?: string;
  periodEnd?: string;
}

export interface CreateEnterpriseReportExportInput extends EnterpriseReportPeriodInput {
  reportType: EnterpriseReportType;
  format: EnterpriseReportFormat;
}

export interface RunDataRetentionInput {
  mode: RetentionRunMode;
}

export interface CreateDataSubjectRequestInput {
  studentId: string;
  requesterName: string;
  requestType: DataSubjectRequestType;
  reason?: string;
}

export interface UpdateDataSubjectRequestInput {
  id: string;
  status: DataSubjectRequestStatus;
}

export interface HardenEnterpriseDataGovernanceInput {
  subjectRequestStatus: Extract<DataSubjectRequestStatus, "fulfilled" | "rejected">;
}

export interface HardenEnterpriseDataGovernanceResult {
  snapshot: EnterpriseSnapshot;
  updatedRequestIds: string[];
  openDataSubjectRequests: number;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface UpdateImplementationChecklistItemInput {
  id: string;
  status: ImplementationStepStatus;
  blockerNote?: string;
}

export interface HardenEnterpriseLaunchReadinessInput {
  note?: string;
  activateBilling?: boolean;
}

export interface HardenEnterpriseLaunchReadinessResult {
  snapshot: EnterpriseSnapshot;
  completedChecklistItemIds: string[];
  approvedApprovalIds: string[];
  completedReviewTaskIds: string[];
  billingActivated: boolean;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface HardenEnterpriseLaunchApprovalInput extends HardenEnterpriseLaunchReadinessInput {
  acknowledgeWarnings?: boolean;
  acknowledgeCriticalRisks?: boolean;
}

export interface HardenEnterpriseLaunchApprovalResult {
  snapshot: EnterpriseSnapshot;
  completedChecklistItemIds: string[];
  approvedApprovalIds: string[];
  completedReviewTaskIds: string[];
  billingActivated: boolean;
  tenantActivated: boolean;
  ownerSignedOff: boolean;
  launchEvidence: LaunchEvidencePacket;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface HardenEnterpriseAdoptionReadinessInput extends HardenEnterpriseLaunchApprovalInput {
  publishAssignments?: boolean;
  completeTeacherEnablement?: boolean;
  syncAssignmentsToLms?: boolean;
  lmsIntegrationId?: string;
}

export interface HardenEnterpriseAdoptionReadinessResult {
  snapshot: EnterpriseSnapshot;
  completedMilestoneIds: string[];
  publishedAssignmentIds: string[];
  skippedAssignmentIds: string[];
  lmsReadiness?: HardenEnterpriseLmsReadinessResult;
  launchApproval: HardenEnterpriseLaunchApprovalResult;
  launchEvidence: LaunchEvidencePacket;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface HardenEnterpriseRenewalReadinessInput extends HardenEnterpriseAdoptionReadinessInput {
  completeOpenWorkOrders?: boolean;
  exportFormat?: EnterpriseReportFormat;
}

export interface HardenEnterpriseRenewalReadinessResult {
  snapshot: EnterpriseSnapshot;
  completedMilestoneIds: string[];
  completedWorkOrderIds: string[];
  reportExportIds: string[];
  adoptionReadiness: HardenEnterpriseAdoptionReadinessResult;
  renewalEvidence: EnterpriseRenewalEvidencePacket;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export interface ActivateTenantLaunchInput {
  acknowledgeWarnings?: boolean;
}

export interface UpdateCompliancePolicyRuleInput {
  id: string;
  status: PolicyRuleStatus;
  effect: PolicyRuleEffect;
  severity: PolicySeverity;
  organizationUnitIds?: string[];
  approvalStatus?: PolicyRuleApprovalStatus;
  effectiveAt?: string;
  changeSummary?: string;
  rollbackVersion?: number;
}

export interface UpdateRolePermissionsInput {
  role: EnterpriseRole;
  permissions: EnterprisePermission[];
}

export interface UpdateUserRolesInput {
  userId: string;
  roles: EnterpriseRole[];
}

export interface TemplateLibraryItem {
  id: string;
  tenantId?: string;
  title: string;
  version: number;
  currentVersionId?: string;
  resourceType: ResourceType;
  subject: Subject;
  gradeBand: string;
  visibility: TemplateVisibility;
  lifecycleStatus: TemplateLifecycleStatus;
  governanceStatus: TemplateGovernanceStatus;
  organizationUnitId?: string;
  organizationUnitName?: string;
  approved: boolean;
  sourceApprovalId?: string;
  sourceApprovalStatus?: ApprovalStatus;
  currentVersionApprovalId?: string;
  currentVersionApprovalStatus?: ApprovalStatus;
  approvedVersionId?: string;
  approvedVersion?: number;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  usageCount: number;
  lastUsedAt?: string;
  lastUsedByName?: string;
  lastAssignedAt?: string;
  lastAssignedClassroomId?: string;
  lastAssignedByName?: string;
  tags: string[];
  governanceNote?: string;
  reviewDueAt?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  standardIds?: string[];
  rubric?: AssignmentRubric;
  versionHistory?: TemplateVersionSnapshot[];
  changeSummary?: string;
  versionCreatedAt?: string;
  versionCreatedById?: string;
  versionCreatedByName?: string;
  rollbackOfVersionId?: string;
  createdAt?: string;
  createdById?: string;
  createdByName?: string;
}

export interface TemplateVersionSnapshot {
  id: string;
  tenantId?: string;
  templateId: string;
  version: number;
  title: string;
  resourceType: ResourceType;
  subject: Subject;
  gradeBand: string;
  visibility: TemplateVisibility;
  lifecycleStatus: TemplateLifecycleStatus;
  governanceStatus: TemplateGovernanceStatus;
  approved: boolean;
  sourceApprovalId?: string;
  sourceApprovalStatus?: ApprovalStatus;
  approvalId?: string;
  approvalStatus?: ApprovalStatus;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  tags: string[];
  governanceNote?: string;
  reviewDueAt?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  standardIds?: string[];
  rubric?: AssignmentRubric;
  changeSummary: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  rollbackOfVersionId?: string;
}

export interface PublishTemplateInput {
  approvalId: string;
  title: string;
  gradeBand: string;
  visibility: TemplateVisibility;
  organizationUnitId?: string;
}

export interface UseTemplateInput {
  id: string;
  useContext: TemplateUseContext;
}

export interface UpdateTemplateGovernanceInput {
  id: string;
  visibility?: TemplateVisibility;
  lifecycleStatus?: TemplateLifecycleStatus;
  governanceStatus?: TemplateGovernanceStatus;
  organizationUnitId?: string;
  governanceNote?: string;
  tags?: string[];
  reviewDueAt?: string;
}

export interface CreateTemplateVersionInput {
  id: string;
  title?: string;
  governanceNote?: string;
  tags?: string[];
  reviewDueAt?: string;
  changeSummary: string;
}

export interface RollbackTemplateVersionInput {
  id: string;
  versionId: string;
  rollbackNote?: string;
}

export type TemplateAssignmentPipelineStatus =
  | "created"
  | "needs_review"
  | "blocked";

export interface TemplateAssignmentPipelineInput {
  templateId: string;
  classroomId: string;
  dueAt: string;
  title?: string;
  attachRubric: boolean;
  publishImmediately?: boolean;
  syncToLms?: boolean;
  lmsIntegrationId?: string;
}

export interface TemplateAssignmentPipelineResult {
  snapshot: EnterpriseSnapshot;
  assignment: Assignment;
  template: TemplateLibraryItem;
  status: TemplateAssignmentPipelineStatus;
  blockers: string[];
  warnings: string[];
}

export interface TemplateAssignmentLineageItem {
  assignmentId: string;
  title: string;
  classroomId: string;
  classroomName?: string;
  teacherName?: string;
  dueAt: string;
  status: Assignment["status"];
  deliveryStatus: Assignment["deliveryStatus"];
  studentVisible: boolean;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  lmsSyncStatus?: Assignment["lmsSyncStatus"];
  createdAt?: string;
}

export interface TemplateLineageReport {
  tenantId: string;
  generatedAt: string;
  template: TemplateLibraryItem;
  versions: TemplateVersionSnapshot[];
  assignments: TemplateAssignmentLineageItem[];
  totalAssignments: number;
  latestAssignmentAt?: string;
  rollbackAvailable: boolean;
}

export interface TemplateVersionMutationResult {
  snapshot: EnterpriseSnapshot;
  template: TemplateLibraryItem;
  lineage: TemplateLineageReport;
  approval?: ApprovalRequest;
}

export interface AuditLogEntry {
  id: string;
  tenantId?: string;
  requestId?: string;
  actorId: string;
  actorName: string;
  actorRoles: EnterpriseRole[];
  action: AuditAction;
  entityType:
    | "workspace"
    | "approval"
    | "assignment"
    | "teacher"
    | "classroom"
    | "student"
    | "roster_import"
    | "roster_sync"
    | "notification"
    | "review_task"
    | "ai_safety_evaluation"
    | "template"
    | "curriculum_standard"
    | "organization_unit"
    | "invitation"
    | "data_export"
    | "retention_run"
    | "data_subject_request"
    | "report_export"
    | "implementation_step"
    | "launch_work_order"
    | "branding"
    | "export_policy"
    | "billing"
    | "plan_limit"
    | "policy"
    | "policy_violation"
    | "tenant_health"
    | "success_plan"
    | "role"
    | "session"
    | "sso_claim_mapping"
    | "idp_directory_sync_job"
    | "idp_directory_event"
    | "idp_directory_sync"
    | "enterprise_incident"
    | "service_health"
    | "support_case"
    | "accessibility_artifact"
    | "enterprise";
  entityId?: string;
  createdAt: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, string | number | boolean | null>;
  previousHash?: string;
  hash?: string;
}

export interface AuditIntegrityReport {
  checkedAt: string;
  valid: boolean;
  totalEntries: number;
  sealedEntries: number;
  latestHash?: string;
  firstInvalidEntryId?: string;
  firstInvalidReason?: string;
}

export interface EnterpriseSnapshot {
  user: EnterpriseUser;
  branding: SchoolBranding;
  exportPolicy: TenantExportPolicy;
  launchOperationsPolicy: LaunchOperationsPolicy;
  tenant: TenantAccount;
  organizationUnits: OrganizationUnit[];
  teachers: TeacherSeat[];
  students: StudentAccount[];
  classrooms: ClassroomGroup[];
  curriculumStandards: CurriculumStandard[];
  assignments: Assignment[];
  studentSubmissions: StudentSubmission[];
  approvals: ApprovalRequest[];
  analytics: UsageAnalytics;
  integrations: LmsIntegration[];
  lmsSyncRuns: LmsSyncRun[];
  aiSafetyEvaluations: AiSafetyEvaluation[];
  sso: SsoConfiguration;
  ssoClaimMappings: SsoClaimMapping[];
  idpDirectorySyncJobs: IdentityProviderDirectorySyncJob[];
  idpDirectoryEventQueue: IdentityProviderDirectoryEventQueueItem[];
  idpDirectorySyncRuns: IdentityProviderDirectorySyncRun[];
  securityPolicy: TenantSecurityPolicy;
  implementationChecklist: ImplementationChecklistItem[];
  implementationSummary: ImplementationChecklistSummary;
  launchReadiness: LaunchReadinessReport;
  launchSlaDigests: LaunchSlaMonitorDigest[];
  tenantHealth: TenantHealthScore;
  serviceHealthChecks: EnterpriseServiceHealthCheck[];
  continuityBackups: EnterpriseContinuityBackupRun[];
  restoreDrills: EnterpriseRestoreDrill[];
  legalDocuments: EnterpriseLegalDocument[];
  supportCases: EnterpriseSupportCase[];
  accessibilityArtifacts: EnterpriseAccessibilityArtifact[];
  customerSuccessPlan: CustomerSuccessPlan;
  dataExports: DataExportRequest[];
  reportExports: EnterpriseReportExport[];
  retentionRuns: DataRetentionRun[];
  dataSubjectRequests: DataSubjectRequest[];
  planUsage: PlanUsageSnapshot;
  planLimitEvents: PlanLimitEvent[];
  rosterImportRuns: RosterImportRun[];
  rosterSyncJobs: RosterSyncJob[];
  rosterSyncRuns: RosterSyncRun[];
  rosterImportIssueQueue: RosterImportIssueQueueItem[];
  adminNotifications: AdminNotification[];
  enterpriseIncidents: EnterpriseIncident[];
  launchWorkOrders: LaunchWorkOrder[];
  reviewTasks: ReviewTask[];
  sessionPolicyExceptionApprovals: SessionPolicyExceptionApproval[];
  compliancePolicies: CompliancePolicyRule[];
  policyDecisions: PolicyDecision[];
  policyViolations: PolicyViolation[];
  rolePermissions: RolePermissionMatrixItem[];
  accessReviews: AccessReview[];
  sessions: EnterpriseSession[];
  invitations: EnterpriseInvitation[];
  templates: TemplateLibraryItem[];
}
