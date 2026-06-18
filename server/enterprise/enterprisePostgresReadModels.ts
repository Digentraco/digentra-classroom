import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresReadTransaction } from "../db/pool";
import {
  buildEnterpriseOperationalSnapshotPatch,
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
  EnterpriseInvitation,
  EnterpriseInvitationStatus,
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
  Subject
} from "../../src/features/resource-generation/types";

type JsonMap = Record<string, unknown>;
type AuditMetadata = AuditLogEntry["metadata"];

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
  snapshotCoverage("rolePermissions", "application_policy", []),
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

const workspaceModes: WorkspaceMode[] = ["teacher", "student", "school", "creator"];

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
  created_at: Date | string;
  updated_at: Date | string;
}

interface SessionRow {
  id: string;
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
  metadata: unknown;
}

interface ClassroomRow {
  id: string;
  external_key: string | null;
  organization_unit_external_key: string | null;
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
  invited_by_external_key: string | null;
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

export interface PostgresReadModelEnvironment {
  ENTERPRISE_RUNTIME_TENANT_ID?: string;
  [key: string]: string | undefined;
}

const TENANT_EXTERNAL_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,127}$/;

export function resolvePostgresReadTenantExternalKey(
  baseSnapshot: EnterpriseSnapshot,
  env: PostgresReadModelEnvironment = process.env
): string {
  const tenantExternalKey = env.ENTERPRISE_RUNTIME_TENANT_ID?.trim() || baseSnapshot.tenant.id;

  if (!TENANT_EXTERNAL_KEY_PATTERN.test(tenantExternalKey)) {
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
  tenant_external_key: string | null;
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

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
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

function objectSetting<T>(settings: JsonMap, key: string, fallback: T): T {
  const value = settings[key];
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as T
    : fallback;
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

function mapTenant(row: TenantRow, base: EnterpriseSnapshot): TenantAccount {
  const settings = asRecord(row.settings);

  return {
    ...base.tenant,
    id: row.external_key,
    name: row.name,
    legalName: optionalString(settings.legalName) ?? base.tenant.legalName,
    plan: row.plan as TenantPlan,
    status: row.status as TenantStatus,
    billingStatus: row.billing_status as BillingStatus,
    billingEmail: optionalString(settings.billingEmail) ?? base.tenant.billingEmail,
    externalCustomerId: optionalString(settings.externalCustomerId) ?? base.tenant.externalCustomerId,
    primaryDomain: stringFrom(settings.primaryDomain, base.tenant.primaryDomain),
    dataRegion: row.region || base.tenant.dataRegion,
    seatLimit: numberFrom(settings.seatLimit, base.tenant.seatLimit),
    studentLimit: numberFrom(settings.studentLimit, base.tenant.studentLimit),
    contractStartAt: stringFrom(settings.contractStartAt, isoFrom(row.created_at)),
    renewalAt: stringFrom(settings.renewalAt, base.tenant.renewalAt)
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

function mapEnterpriseUser(
  row: UserRow,
  base: EnterpriseUser,
  tenantExternalKey: string
): EnterpriseUser {
  const metadata = asRecord(row.metadata);
  const mode = workspaceModes.includes(metadata.mode as WorkspaceMode)
    ? metadata.mode as WorkspaceMode
    : base.mode;

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    email: row.email ?? base.email,
    roles: rolesFrom(row.roles, base.roles),
    mode
  };
}

function mapTeacherSeat(
  row: UserRow,
  baseTeacher: TeacherSeat | undefined,
  tenantExternalKey: string
): TeacherSeat {
  const metadata = asRecord(row.metadata);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    email: row.email ?? optionalString(metadata.originalEmail) ?? baseTeacher?.email ?? "",
    organizationUnitId: row.organization_unit_external_key ?? baseTeacher?.organizationUnitId,
    roles: rolesFrom(row.roles, baseTeacher?.roles ?? ["teacher"]),
    status: row.status as SeatStatus,
    resourcesCreated: numberFrom(metadata.resourcesCreated, baseTeacher?.resourcesCreated ?? 0),
    lastActiveAt: stringFrom(metadata.lastActiveAt, baseTeacher?.lastActiveAt ?? isoFrom(row.updated_at)),
    deprovisionedAt: baseTeacher?.deprovisionedAt,
    deprovisionedByName: baseTeacher?.deprovisionedByName,
    deprovisionReason: baseTeacher?.deprovisionReason
  };
}

function mapStudentAccount(
  row: UserRow,
  baseStudent: StudentAccount | undefined,
  tenantExternalKey: string
): StudentAccount {
  const metadata = asRecord(row.metadata);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    gradeLevel: stringFrom(metadata.gradeLevel, baseStudent?.gradeLevel ?? ""),
    classroomId: stringFrom(metadata.classroomId, baseStudent?.classroomId ?? ""),
    organizationUnitId: row.organization_unit_external_key ?? baseStudent?.organizationUnitId,
    status: row.status as StudentAccountStatus,
    activeAssignments: numberFrom(metadata.activeAssignments, baseStudent?.activeAssignments ?? 0),
    deprovisionedAt: baseStudent?.deprovisionedAt,
    deprovisionedByName: baseStudent?.deprovisionedByName,
    deprovisionReason: baseStudent?.deprovisionReason
  };
}

function mapSession(row: SessionRow, tenantExternalKey: string): EnterpriseSession {
  const metadata = asRecord(row.metadata);
  const legacyId = optionalString(metadata.legacyId) ?? row.id;

  return {
    id: legacyId,
    tenantId: tenantExternalKey,
    userId: row.user_external_key ?? "",
    userName: row.user_name ?? stringFrom(metadata.userName, "Unknown user"),
    userEmail: row.user_email ?? optionalString(metadata.userEmail),
    roles: rolesFrom(row.roles, rolesFrom(metadata.roles)),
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

function mapClassroom(row: ClassroomRow, tenantExternalKey: string): ClassroomGroup {
  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    name: row.name,
    gradeLevel: row.grade_level,
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    teacherId: row.teacher_external_key ?? "",
    studentCount: row.student_count,
    subjectFocus: subjectArrayFrom(row.subject_focus)
  };
}

function mapInvitation(row: InvitationRow, tenantExternalKey: string): EnterpriseInvitation {
  const metadata = asRecord(row.metadata);

  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    email: row.email,
    name: row.name ?? undefined,
    roles: rolesFrom(row.roles),
    organizationUnitId: row.organization_unit_external_key ?? undefined,
    status: row.status as EnterpriseInvitationStatus,
    tokenPreview: row.token_preview,
    invitedById: row.invited_by_external_key ?? "",
    invitedByName: stringFrom(metadata.invitedByName, "Unknown user"),
    createdAt: isoFrom(row.created_at),
    expiresAt: isoFrom(row.expires_at),
    acceptedAt: row.accepted_at ? isoFrom(row.accepted_at) : undefined,
    acceptedByUserId: row.accepted_by_external_key ?? undefined,
    revokedAt: row.revoked_at ? isoFrom(row.revoked_at) : undefined,
    revokedByName: optionalString(metadata.revokedByName)
  };
}

function mapAccessReview(row: AccessReviewRow, tenantExternalKey: string): AccessReview {
  return {
    id: row.external_key ?? row.id,
    tenantId: tenantExternalKey,
    status: row.status as AccessReviewStatus,
    periodStart: isoFrom(row.period_start),
    periodEnd: isoFrom(row.period_end),
    reviewerId: row.reviewer_external_key ?? "",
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
  row: Pick<ResourceRow, "grade_level" | "resource_type" | "subject" | "title">,
  input: JsonMap
): ResourceInput {
  return {
    colorMode: stringFrom(input.colorMode, "black_white") as ResourceInput["colorMode"],
    detailLevel: stringFrom(input.detailLevel, "standard") as ResourceInput["detailLevel"],
    difficulty: stringFrom(input.difficulty, "medium") as ResourceInput["difficulty"],
    gradeLevel: stringFrom(input.gradeLevel, row.grade_level),
    includeAnswerKey: booleanFrom(input.includeAnswerKey, true),
    questionCount: numberFrom(input.questionCount, 10),
    resourceType: stringFrom(input.resourceType, row.resource_type) as ResourceInput["resourceType"],
    subject: stringFrom(input.subject, row.subject) as ResourceInput["subject"],
    topic: stringFrom(input.topic, row.title),
    visualStyle: stringFrom(input.visualStyle, "clean") as ResourceInput["visualStyle"]
  };
}

function mapResource(row: ResourceRow): GeneratedResource {
  const content = asRecord(row.content) as Partial<GeneratedResource>;
  const input = {
    ...asRecord(row.input),
    ...asRecord(content.input)
  };
  const governance = (
    compactObject(asRecord(row.governance)) ??
    content.governance
  ) as GeneratedResource["governance"] | undefined;

  return {
    ...content,
    id: row.external_key ?? stringFrom(content.id, row.id),
    title: row.title || stringFrom(content.title, "Untitled resource"),
    subtitle: optionalString(content.subtitle),
    gradeLevel: row.grade_level || stringFrom(content.gradeLevel, "Unassigned"),
    subject: stringFrom(content.subject, row.subject),
    resourceType: stringFrom(content.resourceType, row.resource_type),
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
    createdAt: stringFrom(content.createdAt, isoFrom(row.created_at)),
    input: fallbackResourceInput(row, input)
  };
}

function mapTemplate(
  row: TemplateRow,
  baseTemplate: TemplateLibraryItem | undefined,
  tenantExternalKey: string
): TemplateLibraryItem {
  const storedTemplate = asRecord(row.template) as Partial<TemplateLibraryItem>;
  const governance = asRecord(row.governance);
  const resource = (storedTemplate.resource as GeneratedResource | undefined) ??
    baseTemplate?.resource;

  return {
    ...baseTemplate,
    ...storedTemplate,
    id: row.external_key ?? stringFrom(storedTemplate.id, baseTemplate?.id ?? row.id),
    tenantId: tenantExternalKey,
    title: row.name,
    version: row.current_version || numberFrom(storedTemplate.version, baseTemplate?.version ?? 1),
    resourceType: stringFrom(
      storedTemplate.resourceType,
      resource?.input?.resourceType ?? baseTemplate?.resourceType ?? "worksheet"
    ) as TemplateLibraryItem["resourceType"],
    subject: stringFrom(
      storedTemplate.subject,
      resource?.input?.subject ?? baseTemplate?.subject ?? "general"
    ) as TemplateLibraryItem["subject"],
    gradeBand: stringFrom(
      storedTemplate.gradeBand,
      resource?.gradeLevel ?? baseTemplate?.gradeBand ?? "General"
    ),
    visibility: row.visibility as TemplateVisibility,
    lifecycleStatus: row.lifecycle_status as TemplateLifecycleStatus,
    governanceStatus: stringFrom(
      governance.governanceStatus,
      storedTemplate.governanceStatus ?? baseTemplate?.governanceStatus ?? "needs_review"
    ) as TemplateGovernanceStatus,
    approved: row.lifecycle_status === "published" || Boolean(storedTemplate.approved),
    sourceApprovalId: optionalString(governance.sourceApprovalId) ??
      storedTemplate.sourceApprovalId ??
      baseTemplate?.sourceApprovalId,
    usageCount: numberFrom(storedTemplate.usageCount, baseTemplate?.usageCount ?? 0),
    tags: stringArrayFrom(governance.tags).length
      ? stringArrayFrom(governance.tags)
      : storedTemplate.tags ?? baseTemplate?.tags ?? [],
    resource,
    createdAt: stringFrom(storedTemplate.createdAt, isoFrom(row.created_at)),
    createdById: row.owner_external_key ?? storedTemplate.createdById ?? baseTemplate?.createdById,
    createdByName: row.owner_name ?? storedTemplate.createdByName ?? baseTemplate?.createdByName
  };
}

function mapAssignment(
  row: AssignmentRow,
  baseAssignment: Assignment | undefined,
  resource: GeneratedResource | undefined,
  tenantExternalKey: string
): Assignment {
  const settings = asRecord(row.settings);
  const legacyAssignment = asRecord(settings.legacyAssignment) as Partial<Assignment>;
  const lms = asRecord(settings.lms);

  return {
    ...baseAssignment,
    ...legacyAssignment,
    id: row.external_key ?? stringFrom(legacyAssignment.id, baseAssignment?.id ?? row.id),
    tenantId: tenantExternalKey,
    title: row.title,
    classroomId: stringFrom(
      legacyAssignment.classroomId,
      stringFrom(settings.classroomId, baseAssignment?.classroomId ?? "")
    ),
    resourceType: stringFrom(
      legacyAssignment.resourceType,
      resource?.input?.resourceType ?? baseAssignment?.resourceType ?? "worksheet"
    ) as Assignment["resourceType"],
    dueAt: isoFrom(row.due_at, legacyAssignment.dueAt ?? baseAssignment?.dueAt),
    status: row.status as AssignmentStatus,
    deliveryStatus: row.delivery_status as AssignmentDeliveryStatus,
    studentVisible: booleanFrom(
      settings.studentVisible,
      legacyAssignment.studentVisible ?? baseAssignment?.studentVisible ?? false
    ),
    deliveryReadiness: objectSetting(
      settings,
      "deliveryReadiness",
      legacyAssignment.deliveryReadiness ?? baseAssignment?.deliveryReadiness ?? {
        approvalReady: false,
        blockers: ["Assignment delivery readiness has not been calculated."],
        dueDateReady: Boolean(row.due_at),
        lmsReady: false,
        recommendedActions: ["Recalculate assignment delivery readiness."],
        resourceReady: Boolean(resource),
        status: row.delivery_status as AssignmentDeliveryStatus,
        studentVisible: false,
        warnings: []
      }
    ),
    studentCompletionRate: numberFrom(
      settings.studentCompletionRate,
      legacyAssignment.studentCompletionRate ?? baseAssignment?.studentCompletionRate ?? 0
    ),
    resource: resource ?? legacyAssignment.resource ?? baseAssignment?.resource,
    organizationUnitId: row.organization_unit_external_key ??
      legacyAssignment.organizationUnitId ??
      baseAssignment?.organizationUnitId,
    approvalId: optionalString(settings.approvalId) ??
      legacyAssignment.approvalId ??
      baseAssignment?.approvalId,
    approvalStatus: (
      optionalString(settings.approvalStatus) ??
      legacyAssignment.approvalStatus ??
      baseAssignment?.approvalStatus
    ) as Assignment["approvalStatus"],
    policyDecisionId: optionalString(settings.policyDecisionId) ??
      legacyAssignment.policyDecisionId ??
      baseAssignment?.policyDecisionId,
    standardIds: stringArrayFrom(settings.standardIds).length
      ? stringArrayFrom(settings.standardIds)
      : legacyAssignment.standardIds ?? baseAssignment?.standardIds,
    rubric: objectSetting(settings, "rubric", legacyAssignment.rubric ?? baseAssignment?.rubric),
    lmsSyncStatus: (
      optionalString(lms.status) ??
      legacyAssignment.lmsSyncStatus ??
      baseAssignment?.lmsSyncStatus
    ) as Assignment["lmsSyncStatus"],
    lmsIntegrationId: optionalString(lms.integrationId) ??
      legacyAssignment.lmsIntegrationId ??
      baseAssignment?.lmsIntegrationId,
    lmsName: (
      optionalString(lms.name) ??
      legacyAssignment.lmsName ??
      baseAssignment?.lmsName
    ) as Assignment["lmsName"],
    lmsSyncedAt: optionalString(lms.syncedAt) ??
      legacyAssignment.lmsSyncedAt ??
      baseAssignment?.lmsSyncedAt,
    lmsExternalUrl: optionalString(lms.externalUrl) ??
      legacyAssignment.lmsExternalUrl ??
      baseAssignment?.lmsExternalUrl
  };
}

function mapStudentSubmission(
  row: StudentSubmissionRow,
  baseSubmission: StudentSubmission | undefined,
  tenantExternalKey: string
): StudentSubmission {
  const response = asRecord(row.response);
  const feedback = asRecord(row.feedback);
  const assignmentSettings = asRecord(row.assignment_settings);
  const legacySubmission = asRecord(feedback.legacySubmission) as Partial<StudentSubmission>;

  return {
    ...baseSubmission,
    ...legacySubmission,
    id: row.external_key ?? stringFrom(legacySubmission.id, baseSubmission?.id ?? row.id),
    tenantId: tenantExternalKey,
    assignmentId: row.assignment_external_key ??
      legacySubmission.assignmentId ??
      baseSubmission?.assignmentId ??
      "",
    studentId: row.student_external_key ??
      legacySubmission.studentId ??
      baseSubmission?.studentId ??
      "",
    studentName: row.student_name ??
      legacySubmission.studentName ??
      baseSubmission?.studentName ??
      "Unknown student",
    classroomId: stringFrom(
      legacySubmission.classroomId,
      stringFrom(assignmentSettings.classroomId, baseSubmission?.classroomId ?? "")
    ),
    status: row.status as StudentSubmissionStatus,
    responseText: stringFrom(
      response.responseText,
      legacySubmission.responseText ?? baseSubmission?.responseText ?? ""
    ),
    submittedAt: row.submitted_at
      ? isoFrom(row.submitted_at)
      : legacySubmission.submittedAt ?? baseSubmission?.submittedAt ?? isoFrom(row.created_at),
    reviewedAt: row.reviewed_at
      ? isoFrom(row.reviewed_at)
      : legacySubmission.reviewedAt ?? baseSubmission?.reviewedAt,
    reviewedById: row.reviewed_by_external_key ??
      legacySubmission.reviewedById ??
      baseSubmission?.reviewedById,
    reviewedByName: row.reviewed_by_name ??
      optionalString(feedback.reviewedByName) ??
      legacySubmission.reviewedByName ??
      baseSubmission?.reviewedByName,
    score: optionalNumber(feedback.score) ??
      legacySubmission.score ??
      baseSubmission?.score,
    maxScore: numberFrom(feedback.maxScore, legacySubmission.maxScore ?? baseSubmission?.maxScore ?? 0),
    masteryBand: (
      optionalString(feedback.masteryBand) ??
      legacySubmission.masteryBand ??
      baseSubmission?.masteryBand
    ) as MasteryBand,
    rubricScores: typedArrayFrom<NonNullable<StudentSubmission["rubricScores"]>[number]>(
      feedback.rubricScores
    ).length
      ? typedArrayFrom<NonNullable<StudentSubmission["rubricScores"]>[number]>(
          feedback.rubricScores
        )
      : legacySubmission.rubricScores ?? baseSubmission?.rubricScores,
    feedback: optionalString(feedback.feedback) ??
      legacySubmission.feedback ??
      baseSubmission?.feedback,
    returnedAt: legacySubmission.returnedAt ?? baseSubmission?.returnedAt
  };
}

function mapIntegration(
  row: IntegrationRow,
  baseIntegration: LmsIntegration | undefined
): LmsIntegration {
  const config = asRecord(row.config) as Partial<LmsIntegration>;

  return {
    ...baseIntegration,
    ...config,
    id: row.external_key ?? stringFrom(config.id, baseIntegration?.id ?? row.provider_key),
    name: stringFrom(
      config.name,
      baseIntegration?.name ?? "Google Classroom"
    ) as LmsIntegration["name"],
    status: row.status as IntegrationStatus,
    description: stringFrom(
      config.description,
      baseIntegration?.description ?? `${row.provider_key} integration`
    )
  };
}

function mapAiSafetyEvaluation(
  row: AiSafetyEvaluationRow,
  baseEvaluation: AiSafetyEvaluation | undefined,
  tenantExternalKey: string
): AiSafetyEvaluation {
  const output = asRecord(row.output) as Partial<AiSafetyEvaluation>;
  const input = asRecord(row.input);
  const metadata = asRecord(row.metadata);

  return {
    ...baseEvaluation,
    ...output,
    id: row.external_key ??
      stringFrom(output.id, stringFrom(metadata.aiSafetyEvaluationId, row.external_request_id ?? row.id)),
    tenantId: tenantExternalKey,
    resourceId: stringFrom(
      output.resourceId,
      stringFrom(metadata.resourceId, baseEvaluation?.resourceId ?? "")
    ),
    resourceTitle: stringFrom(
      output.resourceTitle,
      stringFrom(metadata.resourceTitle, baseEvaluation?.resourceTitle ?? "Untitled resource")
    ),
    resourceType: stringFrom(output.resourceType, baseEvaluation?.resourceType ?? "Resource"),
    subject: stringFrom(output.subject, baseEvaluation?.subject ?? "General"),
    gradeLevel: stringFrom(output.gradeLevel, baseEvaluation?.gradeLevel ?? "General"),
    status: stringFrom(
      output.status,
      baseEvaluation?.status ?? "needs_review"
    ) as AiSafetyEvaluation["status"],
    riskLevel: stringFrom(
      output.riskLevel,
      baseEvaluation?.riskLevel ?? "medium"
    ) as AiSafetyEvaluation["riskLevel"],
    flags: typedArrayFrom<AiSafetyEvaluation["flags"][number]>(
      output.flags ?? baseEvaluation?.flags
    ),
    teacherReviewRequired: booleanFrom(
      output.teacherReviewRequired,
      baseEvaluation?.teacherReviewRequired ?? true
    ),
    checkedAt: stringFrom(output.checkedAt, isoFrom(row.completed_at ?? row.created_at)),
    generatedById: row.requested_by_external_key ??
      output.generatedById ??
      baseEvaluation?.generatedById,
    generatedByName: row.requested_by_name ??
      output.generatedByName ??
      baseEvaluation?.generatedByName,
    modelProvider: stringFrom(
      output.modelProvider,
      row.provider_key
    ) as AiSafetyEvaluation["modelProvider"],
    promptPolicyVersion: stringFrom(
      output.promptPolicyVersion,
      baseEvaluation?.promptPolicyVersion ?? "digentra-resource-policy"
    ),
    inputFingerprint: stringFrom(
      output.inputFingerprint,
      stringFrom(row.prompt_hash, baseEvaluation?.inputFingerprint ?? row.id)
    ),
    sourceTopic: stringFrom(
      output.sourceTopic,
      stringFrom(input.sourceTopic, baseEvaluation?.sourceTopic ?? "")
    )
  };
}

function mapPolicyDecision(
  row: PolicyDecisionRow,
  baseDecision: PolicyDecision | undefined,
  tenantExternalKey: string
): PolicyDecision {
  const context = asRecord(row.context);
  const legacyDecision = asRecord(context.legacyDecision) as Partial<PolicyDecision>;

  return {
    ...baseDecision,
    ...legacyDecision,
    id: row.external_key ??
      stringFrom(legacyDecision.id, stringFrom(context.legacyId, baseDecision?.id ?? row.id)),
    tenantId: tenantExternalKey,
    requestId: optionalString(context.requestId) ??
      legacyDecision.requestId ??
      baseDecision?.requestId,
    action: row.action as PolicyDecision["action"],
    effect: row.effect as PolicyDecision["effect"],
    allowed: booleanFrom(context.allowed, legacyDecision.allowed ?? baseDecision?.allowed ?? false),
    requiresApproval: booleanFrom(
      context.requiresApproval,
      legacyDecision.requiresApproval ?? baseDecision?.requiresApproval ?? false
    ),
    actorId: row.actor_external_key ??
      legacyDecision.actorId ??
      baseDecision?.actorId ??
      "system",
    actorName: row.actor_name ??
      stringFrom(context.actorName, legacyDecision.actorName ?? baseDecision?.actorName ?? "System"),
    entityType: stringFrom(
      context.entityType,
      legacyDecision.entityType ?? baseDecision?.entityType ?? "resource"
    ) as PolicyDecision["entityType"],
    entityId: optionalString(context.entityId) ??
      legacyDecision.entityId ??
      baseDecision?.entityId,
    ruleIds: stringArrayFrom(context.ruleIds).length
      ? stringArrayFrom(context.ruleIds)
      : legacyDecision.ruleIds ?? baseDecision?.ruleIds ?? [],
    reasons: stringArrayFrom(row.reasons).length
      ? stringArrayFrom(row.reasons)
      : legacyDecision.reasons ?? baseDecision?.reasons ?? [],
    createdAt: isoFrom(row.created_at, legacyDecision.createdAt ?? baseDecision?.createdAt)
  };
}

function maybeLegacyAuditEntry(row: AuditRow): AuditLogEntry | undefined {
  const metadata = asRecord(row.metadata);
  const legacyAuditEntry = asRecord(metadata.legacyAuditEntry);

  if (
    typeof legacyAuditEntry.id !== "string" ||
    typeof legacyAuditEntry.actorId !== "string" ||
    typeof legacyAuditEntry.actorName !== "string" ||
    typeof legacyAuditEntry.action !== "string" ||
    typeof legacyAuditEntry.entityType !== "string" ||
    typeof legacyAuditEntry.createdAt !== "string"
  ) {
    return undefined;
  }

  return {
    ...(legacyAuditEntry as unknown as AuditLogEntry),
    previousHash: row.previous_hash ?? undefined,
    hash: row.hash
  };
}

function mapAuditEntry(row: AuditRow, tenantExternalKey: string): AuditLogEntry {
  const legacyAuditEntry = maybeLegacyAuditEntry(row);

  if (legacyAuditEntry) {
    return legacyAuditEntry;
  }

  const metadata = asRecord(row.metadata);

  return {
    id: optionalString(metadata.legacyId) ?? row.id,
    tenantId: row.tenant_external_key ?? tenantExternalKey,
    requestId: row.request_id ?? undefined,
    actorId: row.actor_external_key ?? optionalString(metadata.legacyActorId) ?? "system",
    actorName: row.actor_name ?? "System",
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

async function readOrganizationUnits(
  client: PoolClient,
  tenantId: string
): Promise<OrganizationUnitRow[]> {
  const result = await client.query<OrganizationUnitRow>(
    `
      SELECT unit.id, unit.external_key, parent.external_key AS parent_external_key,
        unit.name, unit.type, unit.status, unit.domain::text AS domain,
        unit.grade_bands, unit.settings, unit.created_at, unit.updated_at
      FROM enterprise_organization_units unit
      LEFT JOIN enterprise_organization_units parent ON parent.id = unit.parent_id
      WHERE unit.tenant_id = $1 AND unit.deleted_at IS NULL
      ORDER BY unit.type, unit.name
    `,
    [tenantId]
  );

  return result.rows;
}

async function readUsers(client: PoolClient, tenantId: string): Promise<UserRow[]> {
  const result = await client.query<UserRow>(
    `
      SELECT users.id, users.external_key, users.email::text AS email, users.name,
        users.user_type, users.status, org.external_key AS organization_unit_external_key,
        users.metadata, users.created_at, users.updated_at,
        COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
      FROM enterprise_users users
      LEFT JOIN enterprise_organization_units org ON org.id = users.organization_unit_id
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = users.tenant_id
      WHERE users.tenant_id = $1 AND users.deleted_at IS NULL
      GROUP BY users.id, org.external_key
      ORDER BY users.created_at, users.name
    `,
    [tenantId]
  );

  return result.rows;
}

async function readSessions(client: PoolClient, tenantId: string): Promise<SessionRow[]> {
  const result = await client.query<SessionRow>(
    `
      SELECT sessions.id, users.external_key AS user_external_key,
        users.email::text AS user_email, users.name AS user_name,
        COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles,
        sessions.status, sessions.device_name, sessions.ip_address::text AS ip_address,
        sessions.created_at, sessions.last_seen_at, sessions.expires_at,
        sessions.revoked_at, sessions.metadata
      FROM enterprise_sessions sessions
      LEFT JOIN enterprise_users users ON users.id = sessions.user_id
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = sessions.tenant_id
      WHERE sessions.tenant_id = $1
      GROUP BY sessions.id, users.external_key, users.email, users.name
      ORDER BY sessions.last_seen_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readClassrooms(client: PoolClient, tenantId: string): Promise<ClassroomRow[]> {
  const result = await client.query<ClassroomRow>(
    `
      SELECT classrooms.id, classrooms.external_key,
        org.external_key AS organization_unit_external_key,
        teachers.external_key AS teacher_external_key,
        classrooms.name, classrooms.grade_level, classrooms.student_count,
        classrooms.subject_focus
      FROM enterprise_classrooms classrooms
      LEFT JOIN enterprise_organization_units org ON org.id = classrooms.organization_unit_id
      LEFT JOIN enterprise_users teachers ON teachers.id = classrooms.teacher_user_id
      WHERE classrooms.tenant_id = $1 AND classrooms.deleted_at IS NULL
      ORDER BY classrooms.name
    `,
    [tenantId]
  );

  return result.rows;
}

async function readInvitations(client: PoolClient, tenantId: string): Promise<InvitationRow[]> {
  const result = await client.query<InvitationRow>(
    `
      SELECT invitations.id, invitations.external_key,
        org.external_key AS organization_unit_external_key,
        invited_by.external_key AS invited_by_external_key,
        accepted_by.external_key AS accepted_by_external_key,
        invitations.email::text AS email, invitations.name, invitations.roles,
        invitations.status, invitations.token_preview, invitations.expires_at,
        invitations.accepted_at, invitations.revoked_at, invitations.metadata,
        invitations.created_at
      FROM enterprise_invitations invitations
      LEFT JOIN enterprise_organization_units org ON org.id = invitations.organization_unit_id
      LEFT JOIN enterprise_users invited_by ON invited_by.id = invitations.invited_by_user_id
      LEFT JOIN enterprise_users accepted_by ON accepted_by.id = invitations.accepted_by_user_id
      WHERE invitations.tenant_id = $1 AND invitations.deleted_at IS NULL
      ORDER BY invitations.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readAccessReviews(
  client: PoolClient,
  tenantId: string
): Promise<AccessReviewRow[]> {
  const result = await client.query<AccessReviewRow>(
    `
      SELECT reviews.id, reviews.external_key,
        reviewers.external_key AS reviewer_external_key,
        reviews.status, reviews.period_start, reviews.period_end,
        reviews.reviewer_name, reviews.reviewer_roles,
        reviews.total_staff_accounts, reviews.total_student_accounts,
        reviews.active_sessions, reviews.privileged_accounts,
        reviews.deprovisioned_accounts, reviews.findings,
        reviews.resolved_finding_count, reviews.completion_note,
        reviews.completed_at, reviews.created_at
      FROM enterprise_access_reviews reviews
      LEFT JOIN enterprise_users reviewers ON reviewers.id = reviews.reviewer_user_id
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

async function readTemplates(client: PoolClient, tenantId: string): Promise<TemplateRow[]> {
  const result = await client.query<TemplateRow>(
    `
      SELECT templates.id, templates.external_key,
        owners.external_key AS owner_external_key,
        owners.name AS owner_name,
        templates.name, templates.visibility, templates.lifecycle_status,
        templates.current_version, templates.template, templates.governance,
        templates.created_at, templates.updated_at
      FROM enterprise_resource_templates templates
      LEFT JOIN enterprise_users owners ON owners.id = templates.owner_user_id
      WHERE templates.tenant_id = $1 AND templates.deleted_at IS NULL
      ORDER BY templates.updated_at DESC, templates.name
    `,
    [tenantId]
  );

  return result.rows;
}

async function readAssignments(client: PoolClient, tenantId: string): Promise<AssignmentRow[]> {
  const result = await client.query<AssignmentRow>(
    `
      SELECT assignments.id, assignments.external_key, assignments.resource_id,
        resources.external_key AS resource_external_key,
        creators.external_key AS created_by_external_key,
        creators.name AS created_by_name,
        org.external_key AS organization_unit_external_key,
        assignments.title, assignments.status, assignments.delivery_status,
        assignments.due_at, assignments.settings,
        assignments.created_at, assignments.updated_at
      FROM enterprise_assignments assignments
      LEFT JOIN enterprise_resources resources ON resources.id = assignments.resource_id
      LEFT JOIN enterprise_users creators ON creators.id = assignments.created_by_user_id
      LEFT JOIN enterprise_organization_units org ON org.id = assignments.organization_unit_id
      WHERE assignments.tenant_id = $1 AND assignments.deleted_at IS NULL
      ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readStudentSubmissions(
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
      LEFT JOIN enterprise_assignments assignments ON assignments.id = submissions.assignment_id
      LEFT JOIN enterprise_users students ON students.id = submissions.student_user_id
      LEFT JOIN enterprise_users reviewers ON reviewers.id = submissions.reviewed_by_user_id
      WHERE submissions.tenant_id = $1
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
      WHERE tenant_id = $1 AND integration_type = 'lms'
      ORDER BY provider_key
    `,
    [tenantId]
  );

  return result.rows;
}

async function readAiSafetyEvaluations(
  client: PoolClient,
  tenantId: string
): Promise<AiSafetyEvaluationRow[]> {
  const result = await client.query<AiSafetyEvaluationRow>(
    `
      SELECT jobs.id, jobs.external_key,
        requesters.external_key AS requested_by_external_key,
        requesters.name AS requested_by_name,
        jobs.provider_key, jobs.model_id, jobs.external_request_id,
        jobs.prompt_hash, jobs.input, jobs.output, jobs.metadata,
        jobs.created_at, jobs.completed_at
      FROM enterprise_ai_generation_jobs jobs
      LEFT JOIN enterprise_users requesters ON requesters.id = jobs.requested_by_user_id
      WHERE jobs.tenant_id = $1
        AND jobs.metadata ? 'aiSafetyEvaluationId'
      ORDER BY jobs.completed_at DESC NULLS LAST, jobs.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readPolicyDecisions(
  client: PoolClient,
  tenantId: string
): Promise<PolicyDecisionRow[]> {
  const result = await client.query<PolicyDecisionRow>(
    `
      SELECT decisions.id, decisions.external_key,
        actors.external_key AS actor_external_key,
        actors.name AS actor_name,
        decisions.action, decisions.effect, decisions.reasons,
        decisions.context, decisions.created_at
      FROM enterprise_policy_decisions decisions
      LEFT JOIN enterprise_users actors ON actors.id = decisions.actor_user_id
      WHERE decisions.tenant_id = $1
      ORDER BY decisions.created_at DESC
    `,
    [tenantId]
  );

  return result.rows;
}

async function readAuditLog(client: PoolClient, tenantId: string): Promise<AuditRow[]> {
  const result = await client.query<AuditRow>(
    `
      SELECT audit.id, tenants.external_key AS tenant_external_key,
        users.external_key AS actor_external_key, users.name AS actor_name,
        COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS actor_roles,
        audit.request_id, audit.action, audit.entity_type, audit.entity_id,
        audit.ip_address::text AS ip_address, audit.user_agent, audit.metadata,
        audit.previous_hash, audit.hash, audit.created_at
      FROM enterprise_audit_log audit
      LEFT JOIN enterprise_tenants tenants ON tenants.id = audit.tenant_id
      LEFT JOIN enterprise_users users ON users.id = audit.actor_user_id
      LEFT JOIN enterprise_user_roles roles ON roles.user_id = users.id AND roles.tenant_id = audit.tenant_id
      WHERE audit.tenant_id = $1 OR audit.tenant_id IS NULL
      GROUP BY audit.id, tenants.external_key, users.external_key, users.name
      ORDER BY (audit.metadata->>'legacyOrder')::integer ASC NULLS LAST,
        audit.created_at DESC,
        audit.id DESC
    `,
    [tenantId]
  );

  return result.rows;
}

export async function getPostgresEnterpriseSnapshot(
  baseSnapshot: EnterpriseSnapshot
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
    const tenantSettings = asRecord(tenantRow.settings);
    const baseTeachers = new Map(baseSnapshot.teachers.map((teacher) => [teacher.id, teacher]));
    const baseStudents = new Map(baseSnapshot.students.map((student) => [student.id, student]));
    const baseTemplates = new Map(baseSnapshot.templates.map((template) => [template.id, template]));
    const baseAssignments = new Map(
      baseSnapshot.assignments.map((assignment) => [assignment.id, assignment])
    );
    const baseSubmissions = new Map(
      baseSnapshot.studentSubmissions.map((submission) => [submission.id, submission])
    );
    const baseIntegrations = new Map(
      baseSnapshot.integrations.map((integration) => [integration.id, integration])
    );
    const baseAiSafetyEvaluations = new Map(
      baseSnapshot.aiSafetyEvaluations.map((evaluation) => [evaluation.id, evaluation])
    );
    const basePolicyDecisions = new Map(
      baseSnapshot.policyDecisions.map((decision) => [decision.id, decision])
    );
    const operationalCompliancePolicies = Array.isArray(operationalSnapshotPatch.compliancePolicies)
      ? operationalSnapshotPatch.compliancePolicies as EnterpriseSnapshot["compliancePolicies"]
      : baseSnapshot.compliancePolicies;
    const resourcesByDatabaseId = new Map(
      resourceRows.map((row) => [row.id, mapResource(row)])
    );
    const rootUserRow =
      userRows.find((row) => row.external_key === baseSnapshot.user.id) ??
      userRows.find((row) => rolesFrom(row.roles).includes("owner"));
    const rootUser = rootUserRow
      ? mapEnterpriseUser(rootUserRow, baseSnapshot.user, tenantRow.external_key)
      : baseSnapshot.user;

    return {
      ...baseSnapshot,
      ...operationalSnapshotPatch,
      tenant: mapTenant(tenantRow, baseSnapshot),
      branding: objectSetting(tenantSettings, "branding", baseSnapshot.branding),
      exportPolicy: objectSetting(tenantSettings, "exportPolicy", baseSnapshot.exportPolicy),
      launchOperationsPolicy: objectSetting(
        tenantSettings,
        "launchOperationsPolicy",
        baseSnapshot.launchOperationsPolicy
      ),
      securityPolicy: objectSetting(
        tenantSettings,
        "securityPolicy",
        baseSnapshot.securityPolicy
      ),
      compliancePolicies: normalizeCompliancePolicies({
        fallbackPolicies: baseSnapshot.compliancePolicies,
        policies: operationalCompliancePolicies,
        tenantId: tenantRow.external_key
      }),
      sso: objectSetting(tenantSettings, "sso", baseSnapshot.sso),
      user: rootUser,
      organizationUnits: organizationUnitRows.map((row) =>
        mapOrganizationUnit(row, tenantRow.external_key)
      ),
      teachers: userRows
        .filter((row) => row.user_type === "staff" && row.external_key !== rootUser.id)
        .map((row) =>
          mapTeacherSeat(
            row,
            row.external_key ? baseTeachers.get(row.external_key) : undefined,
            tenantRow.external_key
          )
        ),
      students: userRows
        .filter((row) => row.user_type === "student")
        .map((row) =>
          mapStudentAccount(
            row,
            row.external_key ? baseStudents.get(row.external_key) : undefined,
            tenantRow.external_key
          )
        ),
      classrooms: classroomRows.map((row) => mapClassroom(row, tenantRow.external_key)),
      sessions: sessionRows.map((row) => mapSession(row, tenantRow.external_key)),
      invitations: invitationRows.map((row) => mapInvitation(row, tenantRow.external_key)),
      accessReviews: accessReviewRows.map((row) => mapAccessReview(row, tenantRow.external_key)),
      templates: templateRows.map((row) =>
        mapTemplate(
          row,
          row.external_key ? baseTemplates.get(row.external_key) : undefined,
          tenantRow.external_key
        )
      ),
      assignments: assignmentRows.map((row) =>
        mapAssignment(
          row,
          row.external_key ? baseAssignments.get(row.external_key) : undefined,
          resourcesByDatabaseId.get(row.resource_id),
          tenantRow.external_key
        )
      ),
      studentSubmissions: studentSubmissionRows.map((row) =>
        mapStudentSubmission(
          row,
          row.external_key ? baseSubmissions.get(row.external_key) : undefined,
          tenantRow.external_key
        )
      ),
      integrations: integrationRows.map((row) =>
        mapIntegration(
          row,
          row.external_key ? baseIntegrations.get(row.external_key) : undefined
        )
      ),
      aiSafetyEvaluations: aiSafetyEvaluationRows.map((row) =>
        mapAiSafetyEvaluation(
          row,
          row.external_key ? baseAiSafetyEvaluations.get(row.external_key) : undefined,
          tenantRow.external_key
        )
      ),
      policyDecisions: policyDecisionRows.map((row) =>
        mapPolicyDecision(
          row,
          row.external_key ? basePolicyDecisions.get(row.external_key) : undefined,
          tenantRow.external_key
        )
      )
    };
  }, getPostgresPool());
}

export async function getPostgresEnterpriseAuditLog(
  baseSnapshot: EnterpriseSnapshot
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
  baseSnapshot: EnterpriseSnapshot,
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
