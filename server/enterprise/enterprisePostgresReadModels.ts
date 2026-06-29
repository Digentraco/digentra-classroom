import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresReadTransaction } from "../db/pool";
import {
  buildEnterpriseOperationalSnapshotPatch,
  OPERATIONAL_COLLECTION_DEFINITIONS,
  readEnterpriseOperationalRecordRows
} from "./enterprisePostgresOperationalRecords";
import { normalizeCompliancePolicies } from "./enterpriseRbacPolicyNormalization";
import type {
  AccessReview,
  AccessReviewStatus,
  AiSafetyEvaluation,
  Assignment,
  AssignmentDeliveryStatus,
  AssignmentStatus,
  AuditAction,
  AuditLogEntry,
  BillingStatus,
  ClassroomGroup,
  CompliancePolicyRule,
  EnterpriseInvitation,
  EnterpriseInvitationStatus,
  EnterprisePermission,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot,
  EnterpriseUser,
  IntegrationStatus,
  LmsIntegration,
  MasteryBand,
  OrganizationUnit,
  OrganizationUnitStatus,
  OrganizationUnitType,
  PolicyDecision,
  RolePermissionMatrixItem,
  SeatStatus,
  StudentAccount,
  StudentAccountStatus,
  StudentSubmission,
  StudentSubmissionStatus,
  TeacherSeat,
  TemplateGovernanceStatus,
  TemplateLibraryItem,
  TemplateLifecycleStatus,
  TemplateVisibility,
  TenantAccount,
  TenantPlan,
  TenantStatus,
  UserSessionStatus,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import type {
  GeneratedResource,
  ResourceInput,
  ResourceType,
  Subject
} from "../../src/features/resource-generation/types";
import {
  isEnterpriseProductionRuntime,
  type EnterpriseRuntimeEnvironment
} from "./enterpriseRuntimeBackend";
import { attachEnterpriseSessionAuthority } from "./enterpriseSessionAuthority";

type JsonMap = Record<string, unknown>;
type AuditMetadata = AuditLogEntry["metadata"];
type OperationalCollectionField = typeof OPERATIONAL_COLLECTION_DEFINITIONS[number]["field"];
type OperationalCollectionSnapshot = Pick<EnterpriseSnapshot, OperationalCollectionField>;
const RESOURCE_TYPES = new Set<ResourceType>([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);
const SUBJECTS = new Set<Subject>([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
const TEMPLATE_GOVERNANCE_STATUSES = new Set<TemplateGovernanceStatus>([
  "school_safe",
  "needs_review",
  "blocked"
]);
const ASSIGNMENT_STATUSES = new Set<AssignmentStatus>([
  "draft",
  "assigned",
  "in_progress",
  "submitted",
  "reviewed",
  "closed"
]);
const ASSIGNMENT_DELIVERY_STATUSES = new Set<AssignmentDeliveryStatus>([
  "not_ready",
  "ready",
  "delivered",
  "closed",
  "blocked"
]);
const SEAT_STATUSES = new Set<SeatStatus>([
  "active",
  "invited",
  "suspended",
  "deprovisioned"
]);
const STUDENT_ACCOUNT_STATUSES = new Set<StudentAccountStatus>([
  "active",
  "suspended",
  "deprovisioned"
]);
const TENANT_PLANS = new Set<TenantPlan>([
  "pilot",
  "school",
  "district",
  "enterprise"
]);
const TENANT_STATUSES = new Set<TenantStatus>([
  "implementation",
  "active",
  "suspended"
]);
const BILLING_STATUSES = new Set<BillingStatus>([
  "trialing",
  "active",
  "past_due",
  "paused"
]);
const WORKSPACE_MODES = new Set<WorkspaceMode>(["teacher", "student", "school", "creator"]);
const INTEGRATION_STATUSES = new Set<IntegrationStatus>([
  "not_connected",
  "connected",
  "needs_attention"
]);
const LMS_INTEGRATION_NAMES = new Set<LmsIntegration["name"]>([
  "Google Classroom",
  "Canvas",
  "Schoology",
  "Moodle"
]);
const AI_SAFETY_STATUSES = new Set<AiSafetyEvaluation["status"]>([
  "cleared",
  "needs_review",
  "blocked"
]);
const AI_SAFETY_RISK_LEVELS = new Set<AiSafetyEvaluation["riskLevel"]>([
  "low",
  "medium",
  "high"
]);
const AI_MODEL_PROVIDERS = new Set<AiSafetyEvaluation["modelProvider"]>([
  "demo",
  "openai",
  "fal",
  "google",
  "fallback"
]);
const AI_SAFETY_FLAG_SEVERITIES = new Set([
  "info",
  "warning",
  "critical"
]);
const POLICY_ACTIONS = new Set<PolicyDecision["action"]>([
  "resource.generate",
  "resource.share",
  "assignment.create",
  "assignment.deliver",
  "template.publish",
  "student.access",
  "source.import"
]);
const POLICY_EFFECTS = new Set<PolicyDecision["effect"]>([
  "allow",
  "require_approval",
  "block"
]);
const POLICY_RULE_STATUSES = new Set<CompliancePolicyRule["status"]>([
  "enabled",
  "disabled"
]);
const POLICY_SEVERITIES = new Set<CompliancePolicyRule["severity"]>([
  "info",
  "warning",
  "critical"
]);
const POLICY_ENTITY_TYPES = new Set<PolicyDecision["entityType"]>([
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
const ENTERPRISE_PERMISSIONS = new Set<EnterprisePermission>([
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

export type PostgresReadModelSourceKind =
  | "application_policy"
  | "operational_record"
  | "postgres_table"
  | "tenant_settings";

export interface PostgresSnapshotReadModelCoverage {
  field: keyof EnterpriseSnapshot;
  sourceKind: PostgresReadModelSourceKind;
  sourceTables: readonly string[];
}

export interface PostgresAuxiliaryReadModelCoverage {
  name: "auditLog" | "generatedResourceHistory";
  sourceKind: "postgres_table";
  sourceTables: readonly string[];
}

const operationalRecordSourceTable = ["enterprise_operational_records"] as const;
const tenantSettingsSourceTable = ["enterprise_tenants"] as const;

function snapshotCoverage(
  field: keyof EnterpriseSnapshot,
  sourceKind: PostgresReadModelSourceKind,
  sourceTables: readonly string[]
): PostgresSnapshotReadModelCoverage {
  return { field, sourceKind, sourceTables };
}

function postgresSnapshotField(
  field: keyof EnterpriseSnapshot,
  sourceTables: readonly string[]
): PostgresSnapshotReadModelCoverage {
  return snapshotCoverage(field, "postgres_table", sourceTables);
}

function operationalSnapshotField(
  field: keyof EnterpriseSnapshot
): PostgresSnapshotReadModelCoverage {
  return snapshotCoverage(field, "operational_record", operationalRecordSourceTable);
}

function tenantSettingsSnapshotField(
  field: keyof EnterpriseSnapshot
): PostgresSnapshotReadModelCoverage {
  return snapshotCoverage(field, "tenant_settings", tenantSettingsSourceTable);
}

export const POSTGRES_SNAPSHOT_READ_MODEL_COVERAGE = [
  postgresSnapshotField("user", ["enterprise_users", "enterprise_user_roles"]),
  tenantSettingsSnapshotField("branding"),
  tenantSettingsSnapshotField("exportPolicy"),
  tenantSettingsSnapshotField("launchOperationsPolicy"),
  postgresSnapshotField("tenant", ["enterprise_tenants"]),
  postgresSnapshotField("organizationUnits", ["enterprise_organization_units"]),
  postgresSnapshotField("teachers", [
    "enterprise_users",
    "enterprise_user_roles",
    "enterprise_organization_units"
  ]),
  postgresSnapshotField("students", [
    "enterprise_users",
    "enterprise_organization_units"
  ]),
  postgresSnapshotField("classrooms", [
    "enterprise_classrooms",
    "enterprise_organization_units",
    "enterprise_users"
  ]),
  operationalSnapshotField("curriculumStandards"),
  postgresSnapshotField("assignments", [
    "enterprise_assignments",
    "enterprise_resources",
    "enterprise_users",
    "enterprise_organization_units"
  ]),
  postgresSnapshotField("studentSubmissions", [
    "enterprise_student_submissions",
    "enterprise_assignments",
    "enterprise_users"
  ]),
  operationalSnapshotField("approvals"),
  operationalSnapshotField("analytics"),
  postgresSnapshotField("integrations", ["enterprise_integrations"]),
  operationalSnapshotField("lmsSyncRuns"),
  postgresSnapshotField("aiSafetyEvaluations", [
    "enterprise_ai_generation_jobs",
    "enterprise_users"
  ]),
  tenantSettingsSnapshotField("sso"),
  operationalSnapshotField("ssoClaimMappings"),
  operationalSnapshotField("idpDirectorySyncJobs"),
  operationalSnapshotField("idpDirectoryEventQueue"),
  operationalSnapshotField("idpDirectorySyncRuns"),
  tenantSettingsSnapshotField("securityPolicy"),
  operationalSnapshotField("implementationChecklist"),
  operationalSnapshotField("implementationSummary"),
  operationalSnapshotField("launchReadiness"),
  operationalSnapshotField("launchSlaDigests"),
  operationalSnapshotField("tenantHealth"),
  operationalSnapshotField("serviceHealthChecks"),
  operationalSnapshotField("continuityBackups"),
  operationalSnapshotField("restoreDrills"),
  operationalSnapshotField("legalDocuments"),
  operationalSnapshotField("supportCases"),
  operationalSnapshotField("accessibilityArtifacts"),
  operationalSnapshotField("customerSuccessPlan"),
  operationalSnapshotField("dataExports"),
  operationalSnapshotField("reportExports"),
  operationalSnapshotField("retentionRuns"),
  operationalSnapshotField("dataSubjectRequests"),
  operationalSnapshotField("planUsage"),
  operationalSnapshotField("planLimitEvents"),
  operationalSnapshotField("rosterImportRuns"),
  operationalSnapshotField("rosterSyncJobs"),
  operationalSnapshotField("rosterSyncRuns"),
  operationalSnapshotField("rosterImportIssueQueue"),
  operationalSnapshotField("adminNotifications"),
  operationalSnapshotField("enterpriseIncidents"),
  operationalSnapshotField("launchWorkOrders"),
  operationalSnapshotField("reviewTasks"),
  operationalSnapshotField("sessionPolicyExceptionApprovals"),
  operationalSnapshotField("compliancePolicies"),
  postgresSnapshotField("policyDecisions", [
    "enterprise_policy_decisions",
    "enterprise_users"
  ]),
  operationalSnapshotField("policyViolations"),
  operationalSnapshotField("rolePermissions"),
  postgresSnapshotField("accessReviews", [
    "enterprise_access_reviews",
    "enterprise_users"
  ]),
  postgresSnapshotField("sessions", [
    "enterprise_sessions",
    "enterprise_users",
    "enterprise_user_roles"
  ]),
  postgresSnapshotField("invitations", [
    "enterprise_invitations",
    "enterprise_organization_units",
    "enterprise_users"
  ]),
  postgresSnapshotField("templates", [
    "enterprise_resource_templates",
    "enterprise_users"
  ])
] as const satisfies readonly PostgresSnapshotReadModelCoverage[];

export const POSTGRES_AUXILIARY_READ_MODEL_COVERAGE = [
  {
    name: "auditLog",
    sourceKind: "postgres_table",
    sourceTables: [
      "enterprise_audit_log",
      "enterprise_tenants",
      "enterprise_users",
      "enterprise_user_roles"
    ]
  },
  {
    name: "generatedResourceHistory",
    sourceKind: "postgres_table",
    sourceTables: ["enterprise_resources"]
  }
] as const satisfies readonly PostgresAuxiliaryReadModelCoverage[];

const enterpriseRoles: EnterpriseRole[] = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
];

interface TenantRow {
  id: string;
  external_key: string;
  name: string;
  status: string;
  plan: string;
  billing_status: string;
  region: string;
  settings: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface OrganizationUnitRow {
  id: string;
  external_key: string | null;
  parent_external_key: string | null;
  name: string;
  type: string;
  status: string;
  domain: string | null;
  grade_bands: unknown;
  settings: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface UserRow {
  id: string;
  external_key: string | null;
  email: string | null;
  name: string;
  user_type: "staff" | "student" | "service";
  status: string;
  organization_unit_external_key: string | null;
  metadata: unknown;
  roles: string[] | null;
  deprovisioned_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface PostgresRootUserAuthorityRow {
  external_key: string | null;
  roles: string[] | null;
}

interface SessionRow {
  id: string;
  external_key: string | null;
  user_id: string | null;
  user_external_key: string | null;
  user_email: string | null;
  user_name: string | null;
  roles: string[] | null;
  status: string;
  device_name: string;
  ip_address: string | null;
  created_at: Date | string;
  last_seen_at: Date | string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  token_hash: string | null;
  metadata: unknown;
}

interface ClassroomRow {
  id: string;
  external_key: string | null;
  organization_unit_external_key: string | null;
  teacher_user_id: string | null;
  teacher_external_key: string | null;
  name: string;
  grade_level: string;
  student_count: number;
  subject_focus: unknown;
}

interface InvitationRow {
  id: string;
  external_key: string | null;
  organization_unit_external_key: string | null;
  invited_by_user_id: string | null;
  invited_by_external_key: string | null;
  invited_by_name: string | null;
  accepted_by_external_key: string | null;
  email: string;
  name: string | null;
  roles: unknown;
  status: string;
  token_preview: string;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
  metadata: unknown;
  created_at: Date | string;
}

interface AccessReviewRow {
  id: string;
  external_key: string | null;
  reviewer_user_id: string | null;
  reviewer_external_key: string | null;
  status: string;
  period_start: Date | string;
  period_end: Date | string;
  reviewer_name: string;
  reviewer_roles: unknown;
  total_staff_accounts: number;
  total_student_accounts: number;
  active_sessions: number;
  privileged_accounts: number;
  deprovisioned_accounts: number;
  findings: unknown;
  resolved_finding_count: number | null;
  completion_note: string | null;
  completed_at: Date | string | null;
  created_at: Date | string;
}

interface ResourceRow {
  id: string;
  external_key: string | null;
  title: string;
  resource_type: string;
  subject: string;
  grade_level: string;
  input: unknown;
  content: unknown;
  governance: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface PostgresGeneratedResourceHistoryOptions {
  limit?: number;
  source?: string;
}

export interface PostgresReadModelEnvironment extends EnterpriseRuntimeEnvironment {
  ENTERPRISE_RUNTIME_TENANT_ID?: string;
  [key: string]: string | undefined;
}

const TENANT_EXTERNAL_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,127}$/;

export function resolvePostgresReadTenantExternalKey(
  baseSnapshot?: EnterpriseSnapshot,
  env: PostgresReadModelEnvironment = process.env
): string {
  const configuredTenantExternalKey = env.ENTERPRISE_RUNTIME_TENANT_ID?.trim();

  if (!configuredTenantExternalKey && isEnterpriseProductionRuntime(env)) {
    throw new Error(
      "ENTERPRISE_RUNTIME_TENANT_ID is required for production PostgreSQL read models."
    );
  }

  if (!configuredTenantExternalKey && !baseSnapshot) {
    throw new Error(
      "ENTERPRISE_RUNTIME_TENANT_ID or an authoritative base snapshot is required for PostgreSQL read models."
    );
  }

  const tenantExternalKey = configuredTenantExternalKey || baseSnapshot?.tenant.id;

  if (!tenantExternalKey || !TENANT_EXTERNAL_KEY_PATTERN.test(tenantExternalKey)) {
    throw new Error(
      "ENTERPRISE_RUNTIME_TENANT_ID must be a server-side tenant external key."
    );
  }

  return tenantExternalKey;
}

interface TemplateRow {
  id: string;
  external_key: string | null;
  owner_external_key: string | null;
  owner_name: string | null;
  name: string;
  visibility: string;
  lifecycle_status: string;
  current_version: number;
  template: unknown;
  governance: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AssignmentRow {
  id: string;
  external_key: string | null;
  resource_id: string;
  resource_external_key: string | null;
  created_by_external_key: string | null;
  created_by_name: string | null;
  organization_unit_external_key: string | null;
  has_organization_unit_reference: boolean;
  title: string;
  status: string;
  delivery_status: string;
  due_at: Date | string | null;
  settings: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface StudentSubmissionRow {
  id: string;
  external_key: string | null;
  assignment_external_key: string | null;
  assignment_settings: unknown;
  student_external_key: string | null;
  student_name: string | null;
  reviewed_by_external_key: string | null;
  reviewed_by_name: string | null;
  status: string;
  response: unknown;
  feedback: unknown;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface IntegrationRow {
  id: string;
  external_key: string | null;
  provider_key: string;
  status: string;
  config: unknown;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AiSafetyEvaluationRow {
  id: string;
  external_key: string | null;
  requested_by_user_id: string | null;
  requested_by_external_key: string | null;
  requested_by_name: string | null;
  provider_key: string;
  model_id: string;
  external_request_id: string | null;
  prompt_hash: string | null;
  input: unknown;
  output: unknown;
  metadata: unknown;
  created_at: Date | string;
  completed_at: Date | string | null;
}

interface PolicyDecisionRow {
  id: string;
  external_key: string | null;
  actor_user_id: string | null;
  actor_external_key: string | null;
  actor_name: string | null;
  action: string;
  effect: string;
  reasons: unknown;
  context: unknown;
  created_at: Date | string;
}

interface AuditRow {
  id: string;
  external_key: string | null;
  tenant_external_key: string | null;
  actor_user_id: string | null;
  actor_external_key: string | null;
  actor_name: string | null;
  actor_roles: string[] | null;
  request_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: unknown;
  previous_hash: string | null;
  hash: string;
  created_at: Date | string;
}

function asRecord(value: unknown): JsonMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonMap;
  }

  return {};
}

function isEnterpriseRole(value: unknown): value is EnterpriseRole {
  return typeof value === "string" && enterpriseRoles.includes(value as EnterpriseRole);
}

function rolesFrom(value: unknown, fallback: EnterpriseRole[] = []): EnterpriseRole[] {
  const roles = Array.isArray(value) ? value : [];
  const validRoles = roles.filter(isEnterpriseRole);
  return validRoles.length > 0 ? validRoles : fallback;
}

const postgresUserRoleAuthorityErrors: Record<string, string> = {
  "root user": "PostgreSQL enterprise root user role authority is required for snapshot hydration.",
  "session user": "PostgreSQL enterprise session user role authority is required for snapshot hydration.",
  "staff user": "PostgreSQL enterprise staff user role authority is required for snapshot hydration."
};

export function resolvePostgresUserRoleAuthority(
  roles: unknown,
  authorityName: string
): EnterpriseRole[] {
  const validRoles = rolesFrom(roles);

  if (validRoles.length === 0) {
    throw new Error(
      postgresUserRoleAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} role authority is required for snapshot hydration.`
    );
  }

  return validRoles;
}

const postgresReferenceAuthorityErrors: Record<string, string> = {
  "assignment classroom": "PostgreSQL enterprise assignment classroom authority is required for snapshot hydration.",
  "assignment organization unit": "PostgreSQL enterprise assignment organization unit authority is required for snapshot hydration.",
  "assignment resource": "PostgreSQL enterprise assignment resource authority is required for snapshot hydration.",
  "access review reviewer": "PostgreSQL enterprise access-review reviewer authority is required for snapshot hydration.",
  "AI safety resource": "PostgreSQL enterprise AI safety resource authority is required for snapshot hydration.",
  "AI safety requester": "PostgreSQL enterprise AI safety requester authority is required for snapshot hydration.",
  "audit actor": "PostgreSQL enterprise audit actor authority is required for snapshot hydration.",
  "classroom teacher": "PostgreSQL enterprise classroom teacher authority is required for snapshot hydration.",
  "invitation inviter": "PostgreSQL enterprise invitation inviter authority is required for snapshot hydration.",
  "policy decision actor": "PostgreSQL enterprise policy decision actor authority is required for snapshot hydration.",
  "session user": "PostgreSQL enterprise session user authority is required for snapshot hydration.",
  "submission assignment": "PostgreSQL enterprise submission assignment authority is required for snapshot hydration.",
  "submission assignment classroom": "PostgreSQL enterprise submission assignment classroom authority is required for snapshot hydration.",
  "submission reviewer": "PostgreSQL enterprise submission reviewer authority is required for snapshot hydration.",
  "submission student": "PostgreSQL enterprise submission student authority is required for snapshot hydration.",
  "template owner": "PostgreSQL enterprise template owner authority is required for snapshot hydration.",
  "template resource": "PostgreSQL enterprise template resource authority is required for snapshot hydration."
};

export function resolvePostgresReferenceAuthority(
  value: unknown,
  authorityName: string
): string {
  const resolved = typeof value === "string" ? value.trim() : "";

  if (!resolved) {
    throw new Error(
      postgresReferenceAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return resolved;
}

export function resolvePostgresSettingsStringAuthority(
  settings: JsonMap,
  key: string,
  authorityName: string
): string {
  return resolvePostgresReferenceAuthority(settings[key], authorityName);
}

const postgresSettingAuthorityErrors: Record<string, string> = {
  "assignment delivery readiness": "PostgreSQL enterprise assignment delivery readiness authority is required for snapshot hydration.",
  "assignment student completion rate": "PostgreSQL enterprise assignment student completion rate authority is required for snapshot hydration.",
  "assignment student visibility": "PostgreSQL enterprise assignment student visibility authority is required for snapshot hydration."
};

export function resolvePostgresBooleanSettingAuthority(
  settings: JsonMap,
  key: string,
  authorityName: string
): boolean {
  const value = settings[key];

  if (typeof value === "boolean") {
    return value;
  }

  throw new Error(
    postgresSettingAuthorityErrors[authorityName] ??
      `PostgreSQL enterprise ${authorityName} setting authority is required for snapshot hydration.`
  );
}

export function resolvePostgresObjectSettingAuthority<T>(
  settings: JsonMap,
  key: string,
  authorityName: string
): T {
  const value = settings[key];

  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as T;
  }

  throw new Error(
    postgresSettingAuthorityErrors[authorityName] ??
      `PostgreSQL enterprise ${authorityName} setting authority is required for snapshot hydration.`
  );
}

export function resolvePostgresCompletionRateAuthority(
  settings: JsonMap,
  key: string,
  authorityName: string
): number {
  const value = settings[key];
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;

  if (Number.isFinite(numeric) && numeric >= 0 && numeric <= 1) {
    return numeric;
  }

  throw new Error(
    postgresSettingAuthorityErrors[authorityName] ??
      `PostgreSQL enterprise ${authorityName} setting authority is required for snapshot hydration.`
  );
}

export function resolvePostgresOptionalStringSettingAuthority(
  settings: JsonMap,
  key: string,
  authorityName: string
): string | undefined {
  const value = settings[key];

  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "string") {
    return value.trim() || undefined;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} setting authority must be a string for snapshot hydration.`
  );
}

export function resolvePostgresOptionalStringArraySettingAuthority(
  settings: JsonMap,
  key: string,
  authorityName: string
): string[] | undefined {
  const value = settings[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    const values = value.filter((item): item is string => typeof item === "string");
    return values.length > 0 ? values : undefined;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} setting authority must be a string array for snapshot hydration.`
  );
}

export function resolvePostgresOptionalObjectSettingAuthority<T>(
  settings: JsonMap,
  key: string,
  authorityName: string
): T | undefined {
  const value = settings[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as T;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} setting authority must be an object for snapshot hydration.`
  );
}

const postgresTextAuthorityErrors: Record<string, string> = {
  "AI safety resource title": "PostgreSQL enterprise AI safety resource title authority is required for snapshot hydration.",
  "AI safety requester name": "PostgreSQL enterprise AI safety requester name authority is required for snapshot hydration.",
  "assignment title": "PostgreSQL enterprise assignment title authority is required for snapshot hydration.",
  "audit actor name": "PostgreSQL enterprise audit actor name authority is required for snapshot hydration.",
  "invitation inviter name": "PostgreSQL enterprise invitation inviter name authority is required for snapshot hydration.",
  "policy decision actor name": "PostgreSQL enterprise policy decision actor name authority is required for snapshot hydration.",
  "root user email": "PostgreSQL enterprise root user email authority is required for snapshot hydration.",
  "session external key": "PostgreSQL enterprise session external-key authority is required for snapshot hydration.",
  "session user name": "PostgreSQL enterprise session user name authority is required for snapshot hydration.",
  "staff user email": "PostgreSQL enterprise staff user email authority is required for snapshot hydration.",
  "student classroom": "PostgreSQL enterprise student classroom authority is required for snapshot hydration.",
  "student grade level": "PostgreSQL enterprise student grade-level authority is required for snapshot hydration.",
  "submission reviewer name": "PostgreSQL enterprise submission reviewer name authority is required for snapshot hydration.",
  "submission student name": "PostgreSQL enterprise submission student name authority is required for snapshot hydration.",
  "tenant data region": "PostgreSQL enterprise tenant data-region authority is required for snapshot hydration.",
  "tenant primary domain": "PostgreSQL enterprise tenant primary-domain authority is required for snapshot hydration.",
  "template grade band": "PostgreSQL enterprise template grade band authority is required for snapshot hydration.",
  "template owner name": "PostgreSQL enterprise template owner name authority is required for snapshot hydration."
};

export function resolvePostgresTextAuthority(
  value: unknown,
  authorityName: string
): string {
  const resolved = typeof value === "string" ? value.trim() : "";

  if (!resolved) {
    throw new Error(
      postgresTextAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return resolved;
}

export function resolvePostgresSessionUserIdAuthority(row: {
  user_external_key: string | null;
  user_id: string | null;
}): string {
  const externalKey = optionalString(row.user_external_key);
  return resolvePostgresReferenceAuthority(
    externalKey ?? row.user_id,
    "session user"
  );
}

export function resolvePostgresInvitationInviterAuthority(row: {
  invited_by_external_key: string | null;
  invited_by_name: string | null;
  invited_by_user_id: string | null;
}): { id: string; name: string } {
  const externalKey = optionalString(row.invited_by_external_key);

  return {
    id: resolvePostgresReferenceAuthority(
      externalKey ?? row.invited_by_user_id,
      "invitation inviter"
    ),
    name: resolvePostgresTextAuthority(
      row.invited_by_name,
      "invitation inviter name"
    )
  };
}

export function resolvePostgresClassroomTeacherAuthority(row: {
  teacher_external_key: string | null;
  teacher_user_id: string | null;
}): string {
  const externalKey = optionalString(row.teacher_external_key);
  return resolvePostgresReferenceAuthority(
    externalKey ?? row.teacher_user_id,
    "classroom teacher"
  );
}

export function resolvePostgresAccessReviewReviewerAuthority(row: {
  reviewer_external_key: string | null;
  reviewer_user_id: string | null;
}): string {
  const externalKey = optionalString(row.reviewer_external_key);
  return resolvePostgresReferenceAuthority(
    externalKey ?? row.reviewer_user_id,
    "access review reviewer"
  );
}

export function resolvePostgresAuditActorAuthority(row: {
  actor_external_key: string | null;
  actor_name: string | null;
  actor_user_id: string | null;
}): { id: string; name: string } {
  if (!optionalString(row.actor_user_id)) {
    return { id: "system", name: "System" };
  }

  const externalKey = optionalString(row.actor_external_key);

  return {
    id: resolvePostgresReferenceAuthority(
      externalKey ?? row.actor_user_id,
      "audit actor"
    ),
    name: resolvePostgresTextAuthority(row.actor_name, "audit actor name")
  };
}

export function resolvePostgresPolicyDecisionActorAuthority(row: {
  actor_external_key: string | null;
  actor_name: string | null;
  actor_user_id: string | null;
  context?: unknown;
}): { id: string; name: string } {
  if (!optionalString(row.actor_user_id)) {
    const metadata = asRecord(row.context);
    const legacyDecisionContext = asRecord(metadata.legacyDecision);
    const legacyActorId =
      optionalString(metadata.legacyActorId) ??
      optionalString(legacyDecisionContext.actorId);
    const legacyActorName =
      optionalString(metadata.actorName) ??
      optionalString(legacyDecisionContext.actorName);

    if (!legacyActorId) {
      return { id: "system", name: "System" };
    }

    return {
      id: legacyActorId,
      name: legacyActorName ?? legacyActorId
    };
  }

  const externalKey = optionalString(row.actor_external_key);

  return {
    id: resolvePostgresReferenceAuthority(
      externalKey ?? row.actor_user_id,
      "policy decision actor"
    ),
    name: resolvePostgresTextAuthority(row.actor_name, "policy decision actor name")
  };
}

export function resolvePostgresAiSafetyRequesterAuthority(row: {
  requested_by_external_key: string | null;
  requested_by_name: string | null;
  requested_by_user_id: string | null;
}): { id?: string; name?: string } {
  if (!optionalString(row.requested_by_user_id)) {
    return {};
  }

  const externalKey = optionalString(row.requested_by_external_key);

  return {
    id: resolvePostgresReferenceAuthority(
      externalKey ?? row.requested_by_user_id,
      "AI safety requester"
    ),
    name: resolvePostgresTextAuthority(row.requested_by_name, "AI safety requester name")
  };
}

export function resolvePostgresPositiveIntegerAuthority(
  value: unknown,
  authorityName: string
): number {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
  );
}

export function resolvePostgresOptionalNumberAuthority(
  value: unknown,
  authorityName: string,
  options: { min?: number } = {}
): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const min = options.min ?? Number.NEGATIVE_INFINITY;

  if (typeof value === "number" && Number.isFinite(value) && value >= min) {
    return value;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} authority must be a number for snapshot hydration.`
  );
}

export function resolvePostgresRequiredNumberAuthority(
  value: unknown,
  authorityName: string,
  options: { min?: number } = {}
): number {
  const resolved = resolvePostgresOptionalNumberAuthority(value, authorityName, options);

  if (resolved === undefined) {
    throw new Error(
      `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return resolved;
}

export function resolvePostgresOptionalStringArrayAuthority(
  value: unknown,
  authorityName: string
): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value.length > 0 ? value : undefined;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} authority must be a string array for snapshot hydration.`
  );
}

export function resolvePostgresStringArrayAuthority(
  value: unknown,
  authorityName: string,
  options: { minItems?: number } = {}
): string[] {
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    if (value.length >= (options.minItems ?? 0)) {
      return value;
    }
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
  );
}

export function resolvePostgresBooleanAuthority(
  value: unknown,
  authorityName: string
): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
  );
}

export function resolvePostgresConditionalTextAuthority(
  source: JsonMap,
  key: string,
  authorityName: string,
  required: boolean
): string | undefined {
  const value = source[key];
  const resolved = typeof value === "string" ? value.trim() : "";

  if (resolved) {
    return resolved;
  }

  if (required) {
    throw new Error(
      `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return undefined;
}

export function resolvePostgresConditionalNumberAuthority(
  source: JsonMap,
  key: string,
  authorityName: string,
  required: boolean,
  options: { positive?: boolean } = {}
): number | undefined {
  const value = source[key];
  const resolved =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  const valid = Number.isFinite(resolved) &&
    resolved >= 0 &&
    (!options.positive || resolved > 0);

  if (valid) {
    return resolved;
  }

  if (required) {
    throw new Error(
      `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return undefined;
}

export function resolvePostgresConditionalTimestampAuthority(
  value: Date | string | null | undefined,
  authorityName: string,
  required: boolean
): string | undefined {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);

    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  if (required) {
    throw new Error(
      `PostgreSQL enterprise ${authorityName} timestamp authority is required for snapshot hydration.`
    );
  }

  return undefined;
}

export function resolvePostgresConditionalReferenceAuthority(
  value: unknown,
  authorityName: string,
  required: boolean
): string | undefined {
  const resolved = typeof value === "string" ? value.trim() : "";

  if (resolved) {
    return resolved;
  }

  if (required) {
    throw new Error(
      postgresReferenceAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return undefined;
}

export function resolvePostgresEntityAuthority<T>(
  value: T | undefined,
  authorityName: string
): T {
  if (!value) {
    throw new Error(
      postgresReferenceAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} authority is required for snapshot hydration.`
    );
  }

  return value;
}

const postgresTimestampAuthorityErrors: Record<string, string> = {
  "assignment due date": "PostgreSQL enterprise assignment due date authority is required for snapshot hydration.",
  "tenant contract-start-at": "PostgreSQL enterprise tenant contract-start-at authority is required for snapshot hydration.",
  "tenant renewal-at": "PostgreSQL enterprise tenant renewal-at authority is required for snapshot hydration."
};

export function resolvePostgresTimestampAuthority(
  value: Date | string | null | undefined,
  authorityName: string
): string {
  const parsed =
    value instanceof Date
      ? value
      : typeof value === "string" && value.trim()
        ? new Date(value)
        : undefined;

  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new Error(
      postgresTimestampAuthorityErrors[authorityName] ??
        `PostgreSQL enterprise ${authorityName} timestamp authority is required for snapshot hydration.`
    );
  }

  return parsed.toISOString();
}

export function resolvePostgresAssignmentResourceType(
  resource: Pick<GeneratedResource, "input">
): Assignment["resourceType"] {
  const value = resource.input?.resourceType;

  if (typeof value !== "string" || !RESOURCE_TYPES.has(value as ResourceType)) {
    throw new Error(
      "PostgreSQL enterprise assignment resource type authority is required for snapshot hydration."
    );
  }

  return value;
}

export function resolvePostgresResourceTypeAuthority(
  value: unknown
): ResourceType {
  const resolved = resolvePostgresTextAuthority(value, "resource type");

  if (!RESOURCE_TYPES.has(resolved as ResourceType)) {
    throw new Error(
      "PostgreSQL enterprise resource type authority is required for snapshot hydration."
    );
  }

  return resolved as ResourceType;
}

export function resolvePostgresResourceSubjectAuthority(
  value: unknown
): Subject {
  const resolved = resolvePostgresTextAuthority(value, "resource subject");

  if (!SUBJECTS.has(resolved as Subject)) {
    throw new Error(
      "PostgreSQL enterprise resource subject authority is required for snapshot hydration."
    );
  }

  return resolved as Subject;
}

export function resolvePostgresTemplateResourceTypeAuthority(
  value: unknown
): TemplateLibraryItem["resourceType"] {
  const resolved = resolvePostgresTextAuthority(value, "template resource type");

  if (!RESOURCE_TYPES.has(resolved as ResourceType)) {
    throw new Error(
      "PostgreSQL enterprise template resource type authority is required for snapshot hydration."
    );
  }

  return resolved as TemplateLibraryItem["resourceType"];
}

export function resolvePostgresTemplateSubjectAuthority(
  value: unknown
): TemplateLibraryItem["subject"] {
  const resolved = resolvePostgresTextAuthority(value, "template subject");

  if (!SUBJECTS.has(resolved as Subject)) {
    throw new Error(
      "PostgreSQL enterprise template subject authority is required for snapshot hydration."
    );
  }

  return resolved as TemplateLibraryItem["subject"];
}

export function resolvePostgresTemplateGovernanceStatusAuthority(
  value: unknown
): TemplateGovernanceStatus {
  const resolved = resolvePostgresTextAuthority(value, "template governance status");

  if (!TEMPLATE_GOVERNANCE_STATUSES.has(resolved as TemplateGovernanceStatus)) {
    throw new Error(
      "PostgreSQL enterprise template governance status authority is required for snapshot hydration."
    );
  }

  return resolved as TemplateGovernanceStatus;
}

export function resolvePostgresAssignmentStatusAuthority(
  value: unknown
): AssignmentStatus {
  const resolved = resolvePostgresTextAuthority(value, "assignment status");

  if (!ASSIGNMENT_STATUSES.has(resolved as AssignmentStatus)) {
    throw new Error(
      "PostgreSQL enterprise assignment status authority is required for snapshot hydration."
    );
  }

  return resolved as AssignmentStatus;
}

export function resolvePostgresAssignmentDeliveryStatusAuthority(
  value: unknown
): AssignmentDeliveryStatus {
  const resolved = resolvePostgresTextAuthority(value, "assignment delivery status");

  if (!ASSIGNMENT_DELIVERY_STATUSES.has(resolved as AssignmentDeliveryStatus)) {
    throw new Error(
      "PostgreSQL enterprise assignment delivery status authority is required for snapshot hydration."
    );
  }

  return resolved as AssignmentDeliveryStatus;
}

export function resolvePostgresSeatStatusAuthority(value: unknown): SeatStatus {
  const resolved = resolvePostgresTextAuthority(value, "staff user status");

  if (!SEAT_STATUSES.has(resolved as SeatStatus)) {
    throw new Error(
      "PostgreSQL enterprise staff user status authority is required for snapshot hydration."
    );
  }

  return resolved as SeatStatus;
}

export function resolvePostgresStudentAccountStatusAuthority(
  value: unknown
): StudentAccountStatus {
  const resolved = resolvePostgresTextAuthority(value, "student account status");

  if (!STUDENT_ACCOUNT_STATUSES.has(resolved as StudentAccountStatus)) {
    throw new Error(
      "PostgreSQL enterprise student account status authority is required for snapshot hydration."
    );
  }

  return resolved as StudentAccountStatus;
}

export function resolvePostgresTenantPlanAuthority(value: unknown): TenantPlan {
  const resolved = resolvePostgresTextAuthority(value, "tenant plan");

  if (!TENANT_PLANS.has(resolved as TenantPlan)) {
    throw new Error(
      "PostgreSQL enterprise tenant plan authority is required for snapshot hydration."
    );
  }

  return resolved as TenantPlan;
}

export function resolvePostgresTenantStatusAuthority(value: unknown): TenantStatus {
  const resolved = resolvePostgresTextAuthority(value, "tenant status");

  if (!TENANT_STATUSES.has(resolved as TenantStatus)) {
    throw new Error(
      "PostgreSQL enterprise tenant status authority is required for snapshot hydration."
    );
  }

  return resolved as TenantStatus;
}

export function resolvePostgresBillingStatusAuthority(value: unknown): BillingStatus {
  const resolved = resolvePostgresTextAuthority(value, "tenant billing status");

  if (!BILLING_STATUSES.has(resolved as BillingStatus)) {
    throw new Error(
      "PostgreSQL enterprise tenant billing-status authority is required for snapshot hydration."
    );
  }

  return resolved as BillingStatus;
}

export function resolvePostgresWorkspaceModeAuthority(value: unknown): WorkspaceMode {
  const resolved = resolvePostgresTextAuthority(value, "root user workspace mode");

  if (!WORKSPACE_MODES.has(resolved as WorkspaceMode)) {
    throw new Error(
      "PostgreSQL enterprise root user workspace-mode authority is required for snapshot hydration."
    );
  }

  return resolved as WorkspaceMode;
}

export function resolvePostgresIntegrationStatusAuthority(
  value: unknown
): IntegrationStatus {
  const resolved = resolvePostgresTextAuthority(value, "integration status");

  if (!INTEGRATION_STATUSES.has(resolved as IntegrationStatus)) {
    throw new Error(
      "PostgreSQL enterprise integration status authority is required for snapshot hydration."
    );
  }

  return resolved as IntegrationStatus;
}

export function resolvePostgresLmsIntegrationNameAuthority(
  value: unknown
): LmsIntegration["name"] {
  const resolved = resolvePostgresTextAuthority(value, "LMS integration name");

  if (!LMS_INTEGRATION_NAMES.has(resolved as LmsIntegration["name"])) {
    throw new Error(
      "PostgreSQL enterprise LMS integration name authority is required for snapshot hydration."
    );
  }

  return resolved as LmsIntegration["name"];
}

export function resolvePostgresAiSafetyStatusAuthority(
  value: unknown
): AiSafetyEvaluation["status"] {
  const resolved = resolvePostgresTextAuthority(value, "AI safety status");

  if (!AI_SAFETY_STATUSES.has(resolved as AiSafetyEvaluation["status"])) {
    throw new Error(
      "PostgreSQL enterprise AI safety status authority is required for snapshot hydration."
    );
  }

  return resolved as AiSafetyEvaluation["status"];
}

export function resolvePostgresAiSafetyRiskLevelAuthority(
  value: unknown
): AiSafetyEvaluation["riskLevel"] {
  const resolved = resolvePostgresTextAuthority(value, "AI safety risk level");

  if (!AI_SAFETY_RISK_LEVELS.has(resolved as AiSafetyEvaluation["riskLevel"])) {
    throw new Error(
      "PostgreSQL enterprise AI safety risk-level authority is required for snapshot hydration."
    );
  }

  return resolved as AiSafetyEvaluation["riskLevel"];
}

export function resolvePostgresAiModelProviderAuthority(
  value: unknown
): AiSafetyEvaluation["modelProvider"] {
  const resolved = resolvePostgresTextAuthority(value, "AI safety model provider");

  if (!AI_MODEL_PROVIDERS.has(resolved as AiSafetyEvaluation["modelProvider"])) {
    throw new Error(
      "PostgreSQL enterprise AI safety model-provider authority is required for snapshot hydration."
    );
  }

  return resolved as AiSafetyEvaluation["modelProvider"];
}

function isAiSafetyFlag(value: unknown): value is AiSafetyEvaluation["flags"][number] {
  const flag = asRecord(value);

  return typeof flag.code === "string" &&
    flag.code.trim().length > 0 &&
    typeof flag.message === "string" &&
    flag.message.trim().length > 0 &&
    typeof flag.severity === "string" &&
    AI_SAFETY_FLAG_SEVERITIES.has(flag.severity);
}

export function resolvePostgresAiSafetyFlagsAuthority(
  value: unknown
): AiSafetyEvaluation["flags"] {
  if (Array.isArray(value) && value.every(isAiSafetyFlag)) {
    return value;
  }

  throw new Error(
    "PostgreSQL enterprise AI safety flags authority is required for snapshot hydration."
  );
}

export function resolvePostgresPolicyActionAuthority(
  value: unknown
): PolicyDecision["action"] {
  const resolved = resolvePostgresTextAuthority(value, "policy decision action");

  if (!POLICY_ACTIONS.has(resolved as PolicyDecision["action"])) {
    throw new Error(
      "PostgreSQL enterprise policy decision action authority is required for snapshot hydration."
    );
  }

  return resolved as PolicyDecision["action"];
}

export function resolvePostgresPolicyEffectAuthority(
  value: unknown
): PolicyDecision["effect"] {
  const resolved = resolvePostgresTextAuthority(value, "policy decision effect");

  if (!POLICY_EFFECTS.has(resolved as PolicyDecision["effect"])) {
    throw new Error(
      "PostgreSQL enterprise policy decision effect authority is required for snapshot hydration."
    );
  }

  return resolved as PolicyDecision["effect"];
}

export function resolvePostgresPolicyEntityTypeAuthority(
  value: unknown
): PolicyDecision["entityType"] {
  const resolved = resolvePostgresTextAuthority(value, "policy decision entity type");

  if (!POLICY_ENTITY_TYPES.has(resolved as PolicyDecision["entityType"])) {
    throw new Error(
      "PostgreSQL enterprise policy decision entity-type authority is required for snapshot hydration."
    );
  }

  return resolved as PolicyDecision["entityType"];
}

function isPostgresCompliancePolicyRule(value: unknown): value is CompliancePolicyRule {
  const policy = asRecord(value);
  const organizationUnitIds = policy.organizationUnitIds;

  return typeof policy.id === "string" &&
    policy.id.trim().length > 0 &&
    typeof policy.name === "string" &&
    policy.name.trim().length > 0 &&
    typeof policy.description === "string" &&
    policy.description.trim().length > 0 &&
    typeof policy.action === "string" &&
    POLICY_ACTIONS.has(policy.action as CompliancePolicyRule["action"]) &&
    typeof policy.effect === "string" &&
    POLICY_EFFECTS.has(policy.effect as CompliancePolicyRule["effect"]) &&
    typeof policy.status === "string" &&
    POLICY_RULE_STATUSES.has(policy.status as CompliancePolicyRule["status"]) &&
    typeof policy.severity === "string" &&
    POLICY_SEVERITIES.has(policy.severity as CompliancePolicyRule["severity"]) &&
    (
      organizationUnitIds === undefined ||
      (
        Array.isArray(organizationUnitIds) &&
        organizationUnitIds.every((item) => typeof item === "string")
      )
    );
}

export function resolvePostgresCompliancePoliciesAuthority(
  value: unknown
): CompliancePolicyRule[] {
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(isPostgresCompliancePolicyRule)
  ) {
    return value;
  }

  throw new Error(
    "PostgreSQL enterprise compliance policy authority is required for snapshot hydration."
  );
}

export function resolvePostgresOperationalSingletonAuthority<T>(
  patch: Partial<EnterpriseSnapshot>,
  field: keyof EnterpriseSnapshot,
  authorityName: string
): T {
  const value = patch[field];

  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value as unknown as JsonMap).length > 0
  ) {
    return value as T;
  }

  throw new Error(
    `PostgreSQL enterprise ${authorityName} operational-record authority is required for snapshot hydration.`
  );
}

export function resolvePostgresOperationalCollectionAuthorities(
  patch: Partial<EnterpriseSnapshot>
): OperationalCollectionSnapshot {
  const collections: Partial<Record<OperationalCollectionField, unknown>> = {};

  for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
    const value = patch[definition.field];

    if (!Array.isArray(value)) {
      throw new Error(
        `PostgreSQL enterprise ${String(definition.field)} operational-record collection authority is required for snapshot hydration.`
      );
    }

    collections[definition.field] = value;
  }

  return collections as OperationalCollectionSnapshot;
}

function isRolePermissionMatrixItem(value: unknown): value is RolePermissionMatrixItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Partial<RolePermissionMatrixItem>;
  const permissions = record.permissions;

  return (
    enterpriseRoles.includes(record.role as EnterpriseRole) &&
    typeof record.label === "string" &&
    record.label.trim().length > 0 &&
    typeof record.description === "string" &&
    record.description.trim().length > 0 &&
    (record.locked === undefined || typeof record.locked === "boolean") &&
    Array.isArray(permissions) &&
    permissions.length > 0 &&
    new Set(permissions).size === permissions.length &&
    permissions.every((permission) =>
      ENTERPRISE_PERMISSIONS.has(permission as EnterprisePermission)
    )
  );
}

export function resolvePostgresRolePermissionsAuthority(
  value: unknown
): RolePermissionMatrixItem[] {
  if (!Array.isArray(value) || !value.every(isRolePermissionMatrixItem)) {
    throw new Error(
      "PostgreSQL enterprise role-permission operational-record authority is required for snapshot hydration."
    );
  }

  const roles = new Set(value.map((item) => item.role));
  const owner = value.find((item) => item.role === "owner");

  if (
    roles.size !== enterpriseRoles.length ||
    !enterpriseRoles.every((role) => roles.has(role)) ||
    owner?.locked !== true
  ) {
    throw new Error(
      "PostgreSQL enterprise role-permission operational-record authority is required for snapshot hydration."
    );
  }

  return value;
}

export function resolvePostgresRootUserAuthorityRow<
  Row extends PostgresRootUserAuthorityRow
>(baseSnapshot: EnterpriseSnapshot | undefined, userRows: readonly Row[]): Row {
  const baseRootUserId = baseSnapshot?.user.id;
  const rootUserRow =
    (baseRootUserId
      ? userRows.find((row) => row.external_key === baseRootUserId)
      : undefined) ??
    userRows.find((row) => rolesFrom(row.roles).includes("owner"));

  if (!rootUserRow) {
    throw new Error(
      "PostgreSQL enterprise root user authority is required for snapshot hydration."
    );
  }

  resolvePostgresUserRoleAuthority(rootUserRow.roles, "root user");

  return rootUserRow;
}

function stringArrayFrom(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function subjectArrayFrom(value: unknown): Subject[] {
  return stringArrayFrom(value) as Subject[];
}

function stringFrom(value: unknown, fallback = ""): string {
  return typeof value === "string" && value ? value : fallback;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function numberFrom(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function booleanFrom(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function isoFrom(
  value: Date | string | null | undefined,
  fallback = new Date().toISOString()
): string {
  if (value instanceof Date) {
    return value.toISOString();
  }

  return typeof value === "string" && value ? value : fallback;
}

function typedArrayFrom<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function compactObject<T extends JsonMap>(value: T): T | undefined {
  return Object.keys(value).length > 0 ? value : undefined;
}

function auditMetadataFrom(value: unknown): AuditMetadata {
  const metadata = asRecord(value);
  const entries = Object.entries(metadata).filter(([, item]) =>
    item === null ||
    typeof item === "string" ||
    typeof item === "number" ||
    typeof item === "boolean"
  );

  return entries.length > 0
    ? Object.fromEntries(entries) as AuditMetadata
    : undefined;
}

export function mapTenant(row: TenantRow): TenantAccount {
  const settings = asRecord(row.settings);

  return {
    id: row.external_key,
    name: row.name,
    legalName: optionalString(settings.legalName),
    plan: resolvePostgresTenantPlanAuthority(row.plan),
    status: resolvePostgresTenantStatusAuthority(row.status),
    billingStatus: resolvePostgresBillingStatusAuthority(row.billing_status),
    billingEmail: optionalString(settings.billingEmail),
    externalCustomerId: optionalString(settings.externalCustomerId),
    primaryDomain: resolvePostgresTextAuthority(settings.primaryDomain, "tenant primary domain"),
    dataRegion: resolvePostgresTextAuthority(row.region, "tenant data region"),
    seatLimit: resolvePostgresRequiredNumberAuthority(settings.seatLimit, "tenant seat limit", {
      min: 0
    }),
    studentLimit: resolvePostgresRequiredNumberAuthority(
      settings.studentLimit,
      "tenant student limit",
      { min: 0 }
    ),
    contractStartAt: resolvePostgresTimestampAuthority(
      settings.contractStartAt as Date | string | null | undefined,
      "tenant contract-start-at"
    ),
    renewalAt: resolvePostgresTimestampAuthority(
      settings.renewalAt as Date | string | null | undefined,
      "tenant renewal-at"
    )
  };
}

function mapOrganizationUnit(row: OrganizationUnitRow, tenantExternalKey: string): OrganizationUnit {
  const settings = asRecord(row.settings);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    type: row.type as OrganizationUnitType,
    status: row.status as OrganizationUnitStatus,
    parentId: row.parent_external_key ?? undefined,
    domain: row.domain ?? undefined,
    gradeBands: stringArrayFrom(row.grade_bands),
    adminUserIds: stringArrayFrom(settings.adminUserIds),
    teacherSeatLimit: numberFrom(settings.teacherSeatLimit, 0),
    studentLimit: numberFrom(settings.studentLimit, 0),
    createdAt: isoFrom(row.created_at),
    updatedAt: isoFrom(row.updated_at)
  };
}

export function mapEnterpriseUser(
  row: UserRow,
  tenantExternalKey: string
): EnterpriseUser {
  const metadata = asRecord(row.metadata);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    email: resolvePostgresTextAuthority(row.email, "root user email"),
    roles: resolvePostgresUserRoleAuthority(row.roles, "root user"),
    mode: resolvePostgresWorkspaceModeAuthority(metadata.mode)
  };
}

export function mapTeacherSeat(
  row: UserRow,
  tenantExternalKey: string
): TeacherSeat {
  const metadata = asRecord(row.metadata);
  const status = resolvePostgresSeatStatusAuthority(row.status);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    email: resolvePostgresTextAuthority(row.email, "staff user email"),
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    roles: resolvePostgresUserRoleAuthority(row.roles, "staff user"),
    status,
    resourcesCreated: resolvePostgresOptionalNumberAuthority(
      metadata.resourcesCreated,
      "staff user resources-created",
      { min: 0 }
    ) ?? 0,
    lastActiveAt: resolvePostgresConditionalTimestampAuthority(
      metadata.lastActiveAt as string | undefined,
      "staff user last-active-at",
      false
    ) ?? isoFrom(row.updated_at),
    deprovisionedAt: resolvePostgresConditionalTimestampAuthority(
      row.deprovisioned_at,
      "staff user deprovisioned-at",
      status === "deprovisioned"
    ),
    deprovisionedByName: optionalString(metadata.deprovisionedByName),
    deprovisionReason: optionalString(metadata.deprovisionReason)
  };
}

export function mapStudentAccount(
  row: UserRow,
  tenantExternalKey: string
): StudentAccount {
  const metadata = asRecord(row.metadata);
  const status = resolvePostgresStudentAccountStatusAuthority(row.status);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    gradeLevel: resolvePostgresTextAuthority(metadata.gradeLevel, "student grade level"),
    classroomId: resolvePostgresTextAuthority(metadata.classroomId, "student classroom"),
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    status,
    activeAssignments: resolvePostgresOptionalNumberAuthority(
      metadata.activeAssignments,
      "student active assignments",
      { min: 0 }
    ) ?? 0,
    deprovisionedAt: resolvePostgresConditionalTimestampAuthority(
      row.deprovisioned_at,
      "student deprovisioned-at",
      status === "deprovisioned"
    ),
    deprovisionedByName: optionalString(metadata.deprovisionedByName),
    deprovisionReason: optionalString(metadata.deprovisionReason)
  };
}

export function mapSession(row: SessionRow, tenantExternalKey: string): EnterpriseSession {
  const metadata = asRecord(row.metadata);
  const sessionExternalKeyAuthority = resolvePostgresTextAuthority(
    row.external_key,
    "session external key"
  );
  const sessionUserIdAuthority = resolvePostgresSessionUserIdAuthority(row);

  return {
    id: sessionExternalKeyAuthority,
    tenantId: tenantExternalKey,
    userId: sessionUserIdAuthority,
    userName: resolvePostgresTextAuthority(row.user_name, "session user name"),
    userEmail: optionalString(row.user_email),
    roles: resolvePostgresUserRoleAuthority(row.roles, "session user"),
    deviceName: row.device_name,
    deviceTrustAttestedAt: optionalString(metadata.deviceTrustAttestedAt),
    deviceTrustLevel: optionalString(metadata.deviceTrustLevel) as EnterpriseSession["deviceTrustLevel"],
    ipAddress: row.ip_address ?? "",
    status: row.status as UserSessionStatus,
    createdAt: isoFrom(row.created_at),
    lastSeenAt: isoFrom(row.last_seen_at),
    reauthRequiredAt: optionalString(metadata.reauthRequiredAt),
    expiresAt: isoFrom(row.expires_at),
    revokedAt: row.revoked_at ? isoFrom(row.revoked_at) : undefined
  };
}

export function mapClassroom(row: ClassroomRow, tenantExternalKey: string): ClassroomGroup {
  const classroomTeacherAuthority = resolvePostgresClassroomTeacherAuthority(row);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    gradeLevel: row.grade_level,
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    teacherId: classroomTeacherAuthority,
    studentCount: row.student_count,
    subjectFocus: subjectArrayFrom(row.subject_focus)
  };
}

export function mapInvitation(row: InvitationRow, tenantExternalKey: string): EnterpriseInvitation {
  const metadata = asRecord(row.metadata);
  const invitationInviterAuthority = resolvePostgresInvitationInviterAuthority(row);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    email: row.email,
    name: row.name ?? undefined,
    roles: rolesFrom(row.roles),
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    status: row.status as EnterpriseInvitationStatus,
    tokenPreview: row.token_preview,
    invitedById: invitationInviterAuthority.id,
    invitedByName: invitationInviterAuthority.name,
    createdAt: isoFrom(row.created_at),
    expiresAt: isoFrom(row.expires_at),
    acceptedAt: row.accepted_at ? isoFrom(row.accepted_at) : undefined,
    acceptedByUserId: row.accepted_by_external_key ?? undefined,
    revokedAt: row.revoked_at ? isoFrom(row.revoked_at) : undefined,
    revokedByName: optionalString(metadata.revokedByName)
  };
}

export function mapAccessReview(row: AccessReviewRow, tenantExternalKey: string): AccessReview {
  const accessReviewReviewerAuthority = resolvePostgresAccessReviewReviewerAuthority(row);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    status: row.status as AccessReviewStatus,
    periodStart: isoFrom(row.period_start),
    periodEnd: isoFrom(row.period_end),
    reviewerId: accessReviewReviewerAuthority,
    reviewerName: row.reviewer_name,
    reviewerRoles: rolesFrom(row.reviewer_roles),
    createdAt: isoFrom(row.created_at),
    completedAt: row.completed_at ? isoFrom(row.completed_at) : undefined,
    completionNote: row.completion_note ?? undefined,
    totalStaffAccounts: row.total_staff_accounts,
    totalStudentAccounts: row.total_student_accounts,
    activeSessions: row.active_sessions,
    privilegedAccounts: row.privileged_accounts,
    deprovisionedAccounts: row.deprovisioned_accounts,
    findings: Array.isArray(row.findings) ? row.findings as AccessReview["findings"] : [],
    resolvedFindingCount: row.resolved_finding_count ?? undefined
  };
}

function fallbackResourceInput(
  input: JsonMap,
  authority: {
    gradeLevel: string;
    resourceType: ResourceInput["resourceType"];
    subject: ResourceInput["subject"];
    title: string;
  }
): ResourceInput {
  return {
    colorMode: stringFrom(input.colorMode, "black_white") as ResourceInput["colorMode"],
    detailLevel: stringFrom(input.detailLevel, "standard") as ResourceInput["detailLevel"],
    difficulty: stringFrom(input.difficulty, "medium") as ResourceInput["difficulty"],
    gradeLevel: authority.gradeLevel,
    includeAnswerKey: booleanFrom(input.includeAnswerKey, true),
    questionCount: numberFrom(input.questionCount, 10),
    resourceType: authority.resourceType,
    subject: authority.subject,
    topic: stringFrom(input.topic, authority.title),
    visualStyle: stringFrom(input.visualStyle, "clean") as ResourceInput["visualStyle"]
  };
}

export function mapResource(row: ResourceRow): GeneratedResource {
  const content = asRecord(row.content) as Partial<GeneratedResource>;
  const input = {
    ...asRecord(row.input),
    ...asRecord(content.input)
  };
  const governance = (
    compactObject(asRecord(row.governance)) ??
    content.governance
  ) as GeneratedResource["governance"] | undefined;
  const resourceTitleAuthority = resolvePostgresTextAuthority(row.title, "resource title");
  const resourceGradeLevelAuthority = resolvePostgresTextAuthority(
    row.grade_level,
    "resource grade level"
  );
  const resourceSubjectAuthority = resolvePostgresResourceSubjectAuthority(row.subject);
  const resourceTypeAuthority = resolvePostgresResourceTypeAuthority(row.resource_type);
  const resourceCreatedAtAuthority = resolvePostgresTimestampAuthority(
    row.created_at,
    "resource created-at"
  );

  return {
    ...content,
    id: row.external_key ?? row.id,
    title: resourceTitleAuthority,
    subtitle: optionalString(content.subtitle),
    gradeLevel: resourceGradeLevelAuthority,
    subject: resourceSubjectAuthority,
    resourceType: resourceTypeAuthority,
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
    governance,
    createdAt: resourceCreatedAtAuthority,
    input: fallbackResourceInput(input, {
      gradeLevel: resourceGradeLevelAuthority,
      resourceType: resourceTypeAuthority,
      subject: resourceSubjectAuthority,
      title: resourceTitleAuthority
    })
  };
}

export function mapTemplate(
  row: TemplateRow,
  tenantExternalKey: string
): TemplateLibraryItem {
  const storedTemplate = asRecord(row.template) as Partial<TemplateLibraryItem>;
  const governance = asRecord(row.governance);
  const templateResourceAuthority = storedTemplate.resource
    ? resolvePostgresEntityAuthority(
        storedTemplate.resource as GeneratedResource,
        "template resource"
      )
    : undefined;
  const templateResourceTypeAuthority = resolvePostgresTemplateResourceTypeAuthority(
    storedTemplate.resourceType ?? templateResourceAuthority?.input?.resourceType
  );
  const templateSubjectAuthority = resolvePostgresTemplateSubjectAuthority(
    storedTemplate.subject ?? templateResourceAuthority?.input?.subject
  );
  const templateGradeBandAuthority = resolvePostgresTextAuthority(
    storedTemplate.gradeBand ?? templateResourceAuthority?.gradeLevel,
    "template grade band"
  );
  const templateGovernanceStatusAuthority =
    resolvePostgresTemplateGovernanceStatusAuthority(
      governance.governanceStatus ?? storedTemplate.governanceStatus
    );
  const templateUsageCountAuthority = resolvePostgresOptionalNumberAuthority(
    storedTemplate.usageCount,
    "template usage count",
    { min: 0 }
  ) ?? 0;
  const templateTagsAuthority = resolvePostgresOptionalStringArraySettingAuthority(
    governance,
    "tags",
    "template tags"
  ) ??
    resolvePostgresOptionalStringArrayAuthority(storedTemplate.tags, "template tags") ??
    [];
  const templateOwnerNameAuthority = resolvePostgresTextAuthority(
    row.owner_name,
    "template owner name"
  );

  return {
    ...storedTemplate,
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    title: resolvePostgresTextAuthority(row.name, "template title"),
    version: resolvePostgresPositiveIntegerAuthority(row.current_version, "template version"),
    resourceType: templateResourceTypeAuthority,
    subject: templateSubjectAuthority,
    gradeBand: templateGradeBandAuthority,
    visibility: row.visibility as TemplateVisibility,
    lifecycleStatus: row.lifecycle_status as TemplateLifecycleStatus,
    governanceStatus: templateGovernanceStatusAuthority,
    approved: row.lifecycle_status === "published",
    sourceApprovalId: optionalString(governance.sourceApprovalId),
    usageCount: templateUsageCountAuthority,
    tags: templateTagsAuthority,
    resource: templateResourceAuthority,
    createdAt: isoFrom(row.created_at),
    createdById: resolvePostgresReferenceAuthority(row.owner_external_key, "template owner"),
    createdByName: templateOwnerNameAuthority
  };
}

export function mapAssignment(
  row: AssignmentRow,
  resource: GeneratedResource | undefined,
  tenantExternalKey: string
): Assignment {
  const settings = asRecord(row.settings);
  const lms = asRecord(settings.lms);
  const classroomAuthority = resolvePostgresSettingsStringAuthority(
    settings,
    "classroomId",
    "assignment classroom"
  );
  const dueAtAuthority = resolvePostgresTimestampAuthority(row.due_at, "assignment due date");
  const studentVisibleAuthority = resolvePostgresBooleanSettingAuthority(
    settings,
    "studentVisible",
    "assignment student visibility"
  );
  const deliveryReadinessAuthority =
    resolvePostgresObjectSettingAuthority<Assignment["deliveryReadiness"]>(
      settings,
      "deliveryReadiness",
      "assignment delivery readiness"
    );
  const studentCompletionRateAuthority = resolvePostgresCompletionRateAuthority(
    settings,
    "studentCompletionRate",
    "assignment student completion rate"
  );
  const resourceAuthority = resolvePostgresEntityAuthority(
    resource,
    "assignment resource"
  );
  const resourceTypeAuthority = resolvePostgresAssignmentResourceType(resourceAuthority);
  const organizationUnitAuthority = resolvePostgresConditionalReferenceAuthority(
    row.organization_unit_external_key,
    "assignment organization unit",
    row.has_organization_unit_reference
  );

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    title: resolvePostgresTextAuthority(row.title, "assignment title"),
    classroomId: classroomAuthority,
    resourceType: resourceTypeAuthority,
    dueAt: dueAtAuthority,
    status: resolvePostgresAssignmentStatusAuthority(row.status),
    deliveryStatus: resolvePostgresAssignmentDeliveryStatusAuthority(row.delivery_status),
    studentVisible: studentVisibleAuthority,
    deliveryReadiness: deliveryReadinessAuthority,
    studentCompletionRate: studentCompletionRateAuthority,
    resource: resourceAuthority,
    organizationUnitId: organizationUnitAuthority,
    approvalId: resolvePostgresOptionalStringSettingAuthority(
      settings,
      "approvalId",
      "assignment approval"
    ),
    approvalStatus: resolvePostgresOptionalStringSettingAuthority(
      settings,
      "approvalStatus",
      "assignment approval status"
    ) as Assignment["approvalStatus"],
    policyDecisionId: resolvePostgresOptionalStringSettingAuthority(
      settings,
      "policyDecisionId",
      "assignment policy decision"
    ),
    standardIds: resolvePostgresOptionalStringArraySettingAuthority(
      settings,
      "standardIds",
      "assignment standards"
    ),
    rubric: resolvePostgresOptionalObjectSettingAuthority<Assignment["rubric"]>(
      settings,
      "rubric",
      "assignment rubric"
    ),
    lmsSyncStatus: resolvePostgresOptionalStringSettingAuthority(
      lms,
      "status",
      "assignment LMS status"
    ) as Assignment["lmsSyncStatus"],
    lmsIntegrationId: resolvePostgresOptionalStringSettingAuthority(
      lms,
      "integrationId",
      "assignment LMS integration"
    ),
    lmsName: resolvePostgresOptionalStringSettingAuthority(
      lms,
      "name",
      "assignment LMS name"
    ) as Assignment["lmsName"],
    lmsSyncedAt: resolvePostgresOptionalStringSettingAuthority(
      lms,
      "syncedAt",
      "assignment LMS synced timestamp"
    ),
    lmsExternalUrl: resolvePostgresOptionalStringSettingAuthority(
      lms,
      "externalUrl",
      "assignment LMS external URL"
    )
  };
}

export function mapStudentSubmission(
  row: StudentSubmissionRow,
  tenantExternalKey: string
): StudentSubmission {
  const response = asRecord(row.response);
  const feedback = asRecord(row.feedback);
  const assignmentSettings = asRecord(row.assignment_settings);
  const status = row.status as StudentSubmissionStatus;
  const responseRequired = status === "submitted" || status === "reviewed" || status === "returned";
  const reviewRequired = status === "reviewed" || status === "returned";
  const classroomAuthority = resolvePostgresSettingsStringAuthority(
    assignmentSettings,
    "classroomId",
    "submission assignment classroom"
  );
  const assignmentAuthority = resolvePostgresReferenceAuthority(
    row.assignment_external_key,
    "submission assignment"
  );
  const studentAuthority = resolvePostgresReferenceAuthority(
    row.student_external_key,
    "submission student"
  );
  const reviewerAuthority = resolvePostgresConditionalReferenceAuthority(
    row.reviewed_by_external_key,
    "submission reviewer",
    reviewRequired || Boolean(row.reviewed_at)
  );
  const studentNameAuthority = resolvePostgresTextAuthority(
    row.student_name,
    "submission student name"
  );
  const reviewerNameAuthority = resolvePostgresConditionalTextAuthority(
    { reviewedByName: row.reviewed_by_name },
    "reviewedByName",
    "submission reviewer name",
    Boolean(reviewerAuthority)
  );
  const responseTextAuthority = resolvePostgresConditionalTextAuthority(
    response,
    "responseText",
    "submission response text",
    responseRequired
  ) ?? "";
  const submittedAtAuthority = resolvePostgresConditionalTimestampAuthority(
    row.submitted_at,
    "submission submitted-at",
    responseRequired
  ) ?? isoFrom(row.created_at);
  const reviewedAtAuthority = resolvePostgresConditionalTimestampAuthority(
    row.reviewed_at,
    "submission reviewed-at",
    reviewRequired
  );
  const scoreAuthority = resolvePostgresConditionalNumberAuthority(
    feedback,
    "score",
    "submission score",
    reviewRequired
  );
  const maxScoreAuthority = resolvePostgresConditionalNumberAuthority(
    feedback,
    "maxScore",
    "submission max score",
    reviewRequired,
    { positive: true }
  ) ?? 0;

  if (reviewRequired && scoreAuthority !== undefined && scoreAuthority > maxScoreAuthority) {
    throw new Error(
      "PostgreSQL enterprise submission score authority cannot exceed max score for snapshot hydration."
    );
  }

  const feedbackAuthority = resolvePostgresConditionalTextAuthority(
    feedback,
    "feedback",
    "submission feedback text",
    status === "returned"
  );
  const rubricScores = typedArrayFrom<NonNullable<StudentSubmission["rubricScores"]>[number]>(
    feedback.rubricScores
  );

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    assignmentId: assignmentAuthority,
    studentId: studentAuthority,
    studentName: studentNameAuthority,
    classroomId: classroomAuthority,
    status,
    responseText: responseTextAuthority,
    submittedAt: submittedAtAuthority,
    reviewedAt: reviewedAtAuthority,
    reviewedById: reviewerAuthority,
    reviewedByName: reviewerNameAuthority,
    score: scoreAuthority,
    maxScore: maxScoreAuthority,
    masteryBand: optionalString(feedback.masteryBand) as MasteryBand,
    rubricScores: rubricScores.length ? rubricScores : undefined,
    feedback: feedbackAuthority,
    returnedAt: status === "returned" ? reviewedAtAuthority : undefined
  };
}

export function mapIntegration(row: IntegrationRow): LmsIntegration {
  const config = asRecord(row.config) as Partial<LmsIntegration>;
  const status = resolvePostgresIntegrationStatusAuthority(row.status);
  const configStatus = optionalString(config.status);

  if (configStatus && configStatus !== status) {
    throw new Error(
      "PostgreSQL enterprise integration status authority conflicts with config for snapshot hydration."
    );
  }

  return {
    id: resolvePostgresReferenceAuthority(
      row.external_key ?? config.id ?? row.provider_key,
      "integration"
    ),
    name: resolvePostgresLmsIntegrationNameAuthority(config.name),
    status,
    description: resolvePostgresTextAuthority(
      config.description,
      "integration description"
    )
  };
}

export function mapAiSafetyEvaluation(
  row: AiSafetyEvaluationRow,
  tenantExternalKey: string
): AiSafetyEvaluation {
  const output = asRecord(row.output) as Partial<AiSafetyEvaluation>;
  const input = asRecord(row.input);
  const requesterAuthority = resolvePostgresAiSafetyRequesterAuthority(row);
  const evaluationId = resolvePostgresReferenceAuthority(
    row.external_key ?? row.id,
    "AI safety evaluation"
  );

  return {
    id: evaluationId,
    tenantId: tenantExternalKey,
    resourceId: resolvePostgresReferenceAuthority(
      output.resourceId,
      "AI safety resource"
    ),
    resourceTitle: resolvePostgresTextAuthority(
      output.resourceTitle,
      "AI safety resource title"
    ),
    resourceType: resolvePostgresTextAuthority(output.resourceType, "AI safety resource type"),
    subject: resolvePostgresTextAuthority(output.subject, "AI safety subject"),
    gradeLevel: resolvePostgresTextAuthority(output.gradeLevel, "AI safety grade level"),
    status: resolvePostgresAiSafetyStatusAuthority(output.status),
    riskLevel: resolvePostgresAiSafetyRiskLevelAuthority(output.riskLevel),
    flags: resolvePostgresAiSafetyFlagsAuthority(output.flags),
    teacherReviewRequired: resolvePostgresBooleanAuthority(
      output.teacherReviewRequired,
      "AI safety teacher-review requirement"
    ),
    checkedAt: resolvePostgresTimestampAuthority(
      row.completed_at ?? row.created_at,
      "AI safety checked-at"
    ),
    generatedById: requesterAuthority.id,
    generatedByName: requesterAuthority.name,
    modelProvider: resolvePostgresAiModelProviderAuthority(row.provider_key),
    promptPolicyVersion: resolvePostgresTextAuthority(
      output.promptPolicyVersion,
      "AI safety prompt-policy version"
    ),
    inputFingerprint: resolvePostgresTextAuthority(
      output.inputFingerprint ?? row.prompt_hash,
      "AI safety input fingerprint"
    ),
    sourceTopic: resolvePostgresTextAuthority(
      output.sourceTopic ?? input.sourceTopic,
      "AI safety source topic"
    )
  };
}

export function mapPolicyDecision(
  row: PolicyDecisionRow,
  tenantExternalKey: string
): PolicyDecision {
  const context = asRecord(row.context);
  const effect = resolvePostgresPolicyEffectAuthority(row.effect);
  const allowed = resolvePostgresBooleanAuthority(
    context.allowed,
    "policy decision allowed"
  );
  const policyDecisionActorAuthority = resolvePostgresPolicyDecisionActorAuthority(row);
  const requiresApproval = resolvePostgresBooleanAuthority(
    context.requiresApproval,
    "policy decision approval requirement"
  );

  if (allowed !== (effect === "allow")) {
    throw new Error(
      "PostgreSQL enterprise policy decision allowed authority conflicts with effect for snapshot hydration."
    );
  }

  if (requiresApproval !== (effect === "require_approval")) {
    throw new Error(
      "PostgreSQL enterprise policy decision approval authority conflicts with effect for snapshot hydration."
    );
  }

  return {
    id: resolvePostgresReferenceAuthority(
      row.external_key ?? row.id,
      "policy decision"
    ),
    tenantId: tenantExternalKey,
    requestId: optionalString(context.requestId),
    action: resolvePostgresPolicyActionAuthority(row.action),
    effect,
    allowed,
    requiresApproval,
    actorId: policyDecisionActorAuthority.id,
    actorName: policyDecisionActorAuthority.name,
    entityType: resolvePostgresPolicyEntityTypeAuthority(context.entityType),
    entityId: optionalString(context.entityId),
    ruleIds: resolvePostgresStringArrayAuthority(
      context.ruleIds,
      "policy decision rule ids"
    ),
    reasons: resolvePostgresStringArrayAuthority(
      row.reasons,
      "policy decision reasons",
      { minItems: 1 }
    ),
    createdAt: resolvePostgresTimestampAuthority(row.created_at, "policy decision created-at")
  };
}

export function mapAuditEntry(row: AuditRow, tenantExternalKey: string): AuditLogEntry {
  const metadata = asRecord(row.metadata);
  const auditActorAuthority = resolvePostgresAuditActorAuthority(row);

  return {
    id: row.external_key ?? row.id,
    tenantId: row.tenant_external_key ?? tenantExternalKey,
    requestId: row.request_id ?? undefined,
    actorId: auditActorAuthority.id,
    actorName: auditActorAuthority.name,
    actorRoles: rolesFrom(row.actor_roles),
    action: row.action as AuditAction,
    entityType: row.entity_type as AuditLogEntry["entityType"],
    entityId: row.entity_id ?? undefined,
    createdAt: isoFrom(row.created_at),
    ipAddress: row.ip_address ?? undefined,
    userAgent: row.user_agent ?? undefined,
    metadata: auditMetadataFrom(metadata),
    previousHash: row.previous_hash ?? undefined,
    hash: row.hash
  };
}

async function readTenant(client: PoolClient, tenantExternalKey: string): Promise<TenantRow> {
  const expectedTenantId = legacyIdToUuid("enterprise_tenant", tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<TenantRow>(
    `
      SELECT id, external_key, name, status, plan, billing_status, region, settings,
        created_at, updated_at
      FROM enterprise_tenants
      WHERE id = $1
        AND external_key = $2
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenant = result.rows[0];

  if (!tenant) {
    throw new Error(`PostgreSQL enterprise tenant ${tenantExternalKey} was not found.`);
  }

  return tenant;
}

export async function readOrganizationUnits(
  client: PoolClient,
  tenantId: string
): Promise<OrganizationUnitRow[]> {
  const result = await client.query<OrganizationUnitRow>(
    `
      SELECT unit.id, unit.external_key, parent.external_key AS parent_external_key,
        unit.name, unit.type, unit.status, unit.domain::text AS domain,
        unit.grade_bands, unit.settings, unit.created_at, unit.updated_at
      FROM enterprise_organization_units unit
      LEFT JOIN enterprise_organization_units parent
        ON parent.id = unit.parent_id
        AND parent.tenant_id = unit.tenant_id
        AND parent.deleted_at IS NULL
      WHERE unit.tenant_id = $1 AND unit.deleted_at IS NULL
      ORDER BY unit.type, unit.name
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readUsers(client: PoolClient, tenantId: string): Promise<UserRow[]> {
  const result = await client.query<UserRow>(
    `
      SELECT users.id, users.external_key,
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
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = users.tenant_id
      WHERE users.tenant_id = $1 AND users.deleted_at IS NULL
      GROUP BY users.id, org.external_key, duplicate_email_owner.email
      ORDER BY users.created_at, users.name
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readSessions(client: PoolClient, tenantId: string): Promise<SessionRow[]> {
  const result = await client.query<SessionRow>(
    `
      SELECT sessions.id, sessions.external_key, users.id::text AS user_id,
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
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = sessions.tenant_id
      WHERE sessions.tenant_id = $1
      GROUP BY sessions.id, sessions.external_key, users.id, users.external_key, users.email, users.name
      ORDER BY sessions.last_seen_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readClassrooms(client: PoolClient, tenantId: string): Promise<ClassroomRow[]> {
  const result = await client.query<ClassroomRow>(
    `
      SELECT classrooms.id, classrooms.external_key,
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
      WHERE classrooms.tenant_id = $1 AND classrooms.deleted_at IS NULL
      ORDER BY classrooms.name
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readInvitations(client: PoolClient, tenantId: string): Promise<InvitationRow[]> {
  const result = await client.query<InvitationRow>(
    `
      SELECT invitations.id, invitations.external_key,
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
      WHERE invitations.tenant_id = $1 AND invitations.deleted_at IS NULL
      ORDER BY invitations.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readAccessReviews(
  client: PoolClient,
  tenantId: string
): Promise<AccessReviewRow[]> {
  const result = await client.query<AccessReviewRow>(
    `
      SELECT reviews.id, reviews.external_key,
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
      WHERE reviews.tenant_id = $1 AND reviews.deleted_at IS NULL
      ORDER BY reviews.period_end DESC, reviews.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

function boundedResourceLimit(limit: number | undefined): number | undefined {
  if (!Number.isFinite(limit)) {
    return undefined;
  }

  return Math.min(Math.max(Math.trunc(limit as number), 1), 100);
}

async function readResources(
  client: PoolClient,
  tenantId: string,
  options: PostgresGeneratedResourceHistoryOptions = {}
): Promise<ResourceRow[]> {
  const values: unknown[] = [tenantId];
  const filters = ["tenant_id = $1", "deleted_at IS NULL"];
  const source = options.source?.trim();
  const limit = boundedResourceLimit(options.limit);

  if (source) {
    values.push(source);
    filters.push(`content->>'source' = $${values.length}`);
  }

  let limitClause = "";

  if (limit) {
    values.push(limit);
    limitClause = `LIMIT $${values.length}`;
  }

  const result = await client.query<ResourceRow>(
    `
      SELECT id, external_key, title, resource_type, subject, grade_level,
        input, content, governance, created_at, updated_at
      FROM enterprise_resources
      WHERE ${filters.join(" AND ")}
      ORDER BY created_at DESC, title
      ${limitClause}
    `,
    values
  );

  return result.rows;
}

export async function readTemplates(client: PoolClient, tenantId: string): Promise<TemplateRow[]> {
  const result = await client.query<TemplateRow>(
    `
      SELECT templates.id, templates.external_key,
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
      WHERE templates.tenant_id = $1 AND templates.deleted_at IS NULL
      ORDER BY templates.updated_at DESC, templates.name
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readAssignments(client: PoolClient, tenantId: string): Promise<AssignmentRow[]> {
  const result = await client.query<AssignmentRow>(
    `
      SELECT assignments.id, assignments.external_key, assignments.resource_id,
        resources.external_key AS resource_external_key,
        creators.external_key AS created_by_external_key,
        creators.name AS created_by_name,
        org.external_key AS organization_unit_external_key,
        (assignments.organization_unit_id IS NOT NULL) AS has_organization_unit_reference,
        assignments.title, assignments.status, assignments.delivery_status,
        assignments.due_at, assignments.settings,
        assignments.created_at, assignments.updated_at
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
      WHERE assignments.tenant_id = $1 AND assignments.deleted_at IS NULL
      ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readStudentSubmissions(
  client: PoolClient,
  tenantId: string
): Promise<StudentSubmissionRow[]> {
  const result = await client.query<StudentSubmissionRow>(
    `
      SELECT submissions.id, submissions.external_key,
        assignments.external_key AS assignment_external_key,
        assignments.settings AS assignment_settings,
        students.external_key AS student_external_key,
        students.name AS student_name,
        reviewers.external_key AS reviewed_by_external_key,
        reviewers.name AS reviewed_by_name,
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
      WHERE submissions.tenant_id = $1 AND submissions.deleted_at IS NULL
      ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readIntegrations(client: PoolClient, tenantId: string): Promise<IntegrationRow[]> {
  const result = await client.query<IntegrationRow>(
    `
      SELECT id, external_key, provider_key, status, config, created_at, updated_at
      FROM enterprise_integrations
      WHERE tenant_id = $1 AND integration_type = 'lms' AND deleted_at IS NULL
      ORDER BY provider_key
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readAiSafetyEvaluations(
  client: PoolClient,
  tenantId: string
): Promise<AiSafetyEvaluationRow[]> {
  const result = await client.query<AiSafetyEvaluationRow>(
    `
      SELECT jobs.id, jobs.external_key,
        jobs.requested_by_user_id::text AS requested_by_user_id,
        requesters.external_key AS requested_by_external_key,
        requesters.name AS requested_by_name,
        jobs.provider_key, jobs.model_id, jobs.external_request_id,
        jobs.prompt_hash, jobs.input, jobs.output, jobs.metadata,
        jobs.created_at, jobs.completed_at
      FROM enterprise_ai_generation_jobs jobs
      LEFT JOIN enterprise_users requesters
        ON requesters.id = jobs.requested_by_user_id
        AND requesters.tenant_id = jobs.tenant_id
        AND requesters.deleted_at IS NULL
      WHERE jobs.tenant_id = $1
        AND jobs.metadata ? 'aiSafetyEvaluationId'
      ORDER BY jobs.completed_at DESC NULLS LAST, jobs.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readPolicyDecisions(
  client: PoolClient,
  tenantId: string
): Promise<PolicyDecisionRow[]> {
  const result = await client.query<PolicyDecisionRow>(
    `
      SELECT decisions.id, decisions.external_key,
        decisions.actor_user_id::text AS actor_user_id,
        actors.external_key AS actor_external_key,
        actors.name AS actor_name,
        decisions.action, decisions.effect, decisions.reasons,
        decisions.context, decisions.created_at
      FROM enterprise_policy_decisions decisions
      LEFT JOIN enterprise_users actors
        ON actors.id = decisions.actor_user_id
        AND actors.tenant_id = decisions.tenant_id
      WHERE decisions.tenant_id = $1
      ORDER BY decisions.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function readAuditLog(client: PoolClient, tenantId: string): Promise<AuditRow[]> {
  const result = await client.query<AuditRow>(
    `
      SELECT audit.id, audit.external_key, tenants.external_key AS tenant_external_key,
        audit.actor_user_id::text AS actor_user_id,
        users.external_key AS actor_external_key, users.name AS actor_name,
        COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS actor_roles,
        audit.request_id, audit.action, audit.entity_type, audit.entity_id,
        audit.ip_address::text AS ip_address, audit.user_agent, audit.metadata,
        audit.previous_hash, audit.hash, audit.created_at
      FROM enterprise_audit_log audit
      LEFT JOIN enterprise_tenants tenants
        ON tenants.id = audit.tenant_id
        AND tenants.deleted_at IS NULL
      LEFT JOIN enterprise_users users
        ON users.id = audit.actor_user_id
        AND users.tenant_id = audit.tenant_id
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = audit.tenant_id
      WHERE audit.tenant_id = $1
      GROUP BY audit.id, audit.external_key, tenants.external_key, audit.actor_user_id, users.external_key, users.name
      ORDER BY (audit.metadata->>'legacyOrder')::integer ASC NULLS LAST,
        audit.created_at DESC,
        audit.id DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function getPostgresEnterpriseSnapshot(
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const tenantExternalKey = resolvePostgresReadTenantExternalKey(baseSnapshot);

  return withPostgresReadTransaction(async (client) => {
    const tenantRow = await readTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantRow.id]);

    const organizationUnitRows = await readOrganizationUnits(client, tenantRow.id);
    const userRows = await readUsers(client, tenantRow.id);
    const sessionRows = await readSessions(client, tenantRow.id);
    const classroomRows = await readClassrooms(client, tenantRow.id);
    const invitationRows = await readInvitations(client, tenantRow.id);
    const accessReviewRows = await readAccessReviews(client, tenantRow.id);
    const resourceRows = await readResources(client, tenantRow.id);
    const templateRows = await readTemplates(client, tenantRow.id);
    const assignmentRows = await readAssignments(client, tenantRow.id);
    const studentSubmissionRows = await readStudentSubmissions(client, tenantRow.id);
    const integrationRows = await readIntegrations(client, tenantRow.id);
    const aiSafetyEvaluationRows = await readAiSafetyEvaluations(client, tenantRow.id);
    const policyDecisionRows = await readPolicyDecisions(client, tenantRow.id);
    const operationalRecordRows = await readEnterpriseOperationalRecordRows(client, tenantRow.id);
    const operationalSnapshotPatch = buildEnterpriseOperationalSnapshotPatch(
      operationalRecordRows
    );
    const operationalCollections = resolvePostgresOperationalCollectionAuthorities(
      operationalSnapshotPatch
    );
    const tenantSettings = asRecord(tenantRow.settings);
    const operationalCompliancePolicies = resolvePostgresCompliancePoliciesAuthority(
      operationalSnapshotPatch.compliancePolicies
    );
    const resourcesByDatabaseId = new Map(
      resourceRows.map((row) => [row.id, mapResource(row)])
    );
    const rootUserRow = resolvePostgresRootUserAuthorityRow(baseSnapshot, userRows);
    const rootUser = mapEnterpriseUser(rootUserRow, tenantRow.external_key);

    const snapshot: EnterpriseSnapshot = {
      ...operationalCollections,
      tenant: mapTenant(tenantRow),
      branding: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot["branding"]>(
        tenantSettings,
        "branding",
        "tenant branding"
      ),
      exportPolicy: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot["exportPolicy"]>(
        tenantSettings,
        "exportPolicy",
        "tenant export policy"
      ),
      launchOperationsPolicy:
        resolvePostgresObjectSettingAuthority<EnterpriseSnapshot["launchOperationsPolicy"]>(
          tenantSettings,
          "launchOperationsPolicy",
          "tenant launch operations policy"
        ),
      securityPolicy: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot["securityPolicy"]>(
        tenantSettings,
        "securityPolicy",
        "tenant security policy"
      ),
      compliancePolicies: normalizeCompliancePolicies({
        fallbackPolicies: [],
        policies: operationalCompliancePolicies,
        tenantId: tenantRow.external_key
      }),
      analytics: resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["analytics"]>(
        operationalSnapshotPatch,
        "analytics",
        "analytics"
      ),
      customerSuccessPlan:
        resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["customerSuccessPlan"]>(
          operationalSnapshotPatch,
          "customerSuccessPlan",
          "customer success plan"
        ),
      implementationSummary:
        resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["implementationSummary"]>(
          operationalSnapshotPatch,
          "implementationSummary",
          "implementation summary"
        ),
      launchReadiness:
        resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["launchReadiness"]>(
          operationalSnapshotPatch,
          "launchReadiness",
          "launch readiness"
        ),
      planUsage: resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["planUsage"]>(
        operationalSnapshotPatch,
        "planUsage",
        "plan usage"
      ),
      tenantHealth:
        resolvePostgresOperationalSingletonAuthority<EnterpriseSnapshot["tenantHealth"]>(
          operationalSnapshotPatch,
          "tenantHealth",
          "tenant health"
        ),
      sso: resolvePostgresObjectSettingAuthority<EnterpriseSnapshot["sso"]>(
        tenantSettings,
        "sso",
        "tenant sso configuration"
      ),
      user: rootUser,
      organizationUnits: organizationUnitRows.map((row) =>
        mapOrganizationUnit(row, tenantRow.external_key)
      ),
      teachers: userRows
        .filter((row) => row.user_type === "staff" && row.external_key !== rootUser.id)
        .map((row) => mapTeacherSeat(row, tenantRow.external_key)),
      students: userRows
        .filter((row) => row.user_type === "student")
        .map((row) => mapStudentAccount(row, tenantRow.external_key)),
      classrooms: classroomRows.map((row) => mapClassroom(row, tenantRow.external_key)),
      sessions: sessionRows.map((row) => mapSession(row, tenantRow.external_key)),
      invitations: invitationRows.map((row) => mapInvitation(row, tenantRow.external_key)),
      accessReviews: accessReviewRows.map((row) => mapAccessReview(row, tenantRow.external_key)),
      templates: templateRows.map((row) =>
        mapTemplate(row, tenantRow.external_key)
      ),
      assignments: assignmentRows.map((row) =>
        mapAssignment(
          row,
          resourcesByDatabaseId.get(row.resource_id),
          tenantRow.external_key
        )
      ),
      studentSubmissions: studentSubmissionRows.map((row) =>
        mapStudentSubmission(row, tenantRow.external_key)
      ),
      integrations: integrationRows.map(mapIntegration),
      aiSafetyEvaluations: aiSafetyEvaluationRows.map((row) =>
        mapAiSafetyEvaluation(row, tenantRow.external_key)
      ),
      policyDecisions: policyDecisionRows.map((row) =>
        mapPolicyDecision(row, tenantRow.external_key)
      ),
      rolePermissions: resolvePostgresRolePermissionsAuthority(
        operationalCollections.rolePermissions
      )
    };

    return attachEnterpriseSessionAuthority(
      snapshot,
      sessionRows.map((row) => {
        const sessionExternalKeyAuthority = resolvePostgresTextAuthority(
          row.external_key,
          "session external key"
        );
        const sessionUserIdAuthority = resolvePostgresSessionUserIdAuthority(row);

        return {
          databaseSessionId: row.id,
          expiresAt: isoFrom(row.expires_at),
          revokedAt: row.revoked_at ? isoFrom(row.revoked_at) : undefined,
          sessionId: sessionExternalKeyAuthority,
          status: row.status,
          tenantId: tenantRow.external_key,
          tokenHash: row.token_hash,
          userId: sessionUserIdAuthority
        };
      })
    );
  }, getPostgresPool());
}

export async function getPostgresEnterpriseAuditLog(
  baseSnapshot?: EnterpriseSnapshot
): Promise<AuditLogEntry[]> {
  const tenantExternalKey = resolvePostgresReadTenantExternalKey(baseSnapshot);

  return withPostgresReadTransaction(async (client) => {
    const tenantRow = await readTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantRow.id]);
    const rows = await readAuditLog(client, tenantRow.id);

    return rows.map((row) => mapAuditEntry(row, tenantRow.external_key));
  }, getPostgresPool());
}

export async function getPostgresGeneratedResourceHistory(
  baseSnapshot?: EnterpriseSnapshot,
  options: PostgresGeneratedResourceHistoryOptions = {}
): Promise<GeneratedResource[]> {
  const tenantExternalKey = resolvePostgresReadTenantExternalKey(baseSnapshot);

  return withPostgresReadTransaction(async (client) => {
    const tenantRow = await readTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantRow.id]);
    const rows = await readResources(client, tenantRow.id, {
      limit: options.limit,
      source: options.source ?? "runtime:generation"
    });

    return rows.map(mapResource);
  }, getPostgresPool());
}
