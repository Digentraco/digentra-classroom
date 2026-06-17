import type { PoolClient } from "pg";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type {
  AccessReview,
  AccessReviewStatus,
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
  OrganizationUnit,
  OrganizationUnitStatus,
  OrganizationUnitType,
  SeatStatus,
  StudentAccount,
  StudentAccountStatus,
  TeacherSeat,
  TenantAccount,
  TenantPlan,
  TenantStatus,
  UserSessionStatus,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import type { Subject } from "../../src/features/resource-generation/types";

type JsonMap = Record<string, unknown>;
type AuditMetadata = AuditLogEntry["metadata"];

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
    ipAddress: row.ip_address ?? "",
    status: row.status as UserSessionStatus,
    createdAt: isoFrom(row.created_at),
    lastSeenAt: isoFrom(row.last_seen_at),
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
  const result = await client.query<TenantRow>(
    `
      SELECT id, external_key, name, status, plan, billing_status, region, settings,
        created_at, updated_at
      FROM enterprise_tenants
      WHERE external_key = $1 AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantExternalKey]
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
  const tenantExternalKey =
    process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID?.trim() || baseSnapshot.tenant.id;

  return withPostgresTransaction(async (client) => {
    const tenantRow = await readTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantRow.id]);

    const organizationUnitRows = await readOrganizationUnits(client, tenantRow.id);
    const userRows = await readUsers(client, tenantRow.id);
    const sessionRows = await readSessions(client, tenantRow.id);
    const classroomRows = await readClassrooms(client, tenantRow.id);
    const invitationRows = await readInvitations(client, tenantRow.id);
    const accessReviewRows = await readAccessReviews(client, tenantRow.id);
    const tenantSettings = asRecord(tenantRow.settings);
    const baseTeachers = new Map(baseSnapshot.teachers.map((teacher) => [teacher.id, teacher]));
    const baseStudents = new Map(baseSnapshot.students.map((student) => [student.id, student]));
    const rootUserRow =
      userRows.find((row) => row.external_key === baseSnapshot.user.id) ??
      userRows.find((row) => rolesFrom(row.roles).includes("owner"));
    const rootUser = rootUserRow
      ? mapEnterpriseUser(rootUserRow, baseSnapshot.user, tenantRow.external_key)
      : baseSnapshot.user;

    return {
      ...baseSnapshot,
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
      accessReviews: accessReviewRows.map((row) => mapAccessReview(row, tenantRow.external_key))
    };
  }, getPostgresPool());
}

export async function getPostgresEnterpriseAuditLog(
  baseSnapshot: EnterpriseSnapshot
): Promise<AuditLogEntry[]> {
  const tenantExternalKey =
    process.env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID?.trim() || baseSnapshot.tenant.id;

  return withPostgresTransaction(async (client) => {
    const tenantRow = await readTenant(client, tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantRow.id]);
    const rows = await readAuditLog(client, tenantRow.id);

    return rows.map((row) => mapAuditEntry(row, tenantRow.external_key));
  }, getPostgresPool());
}
