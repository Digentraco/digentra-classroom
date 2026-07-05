import { createHash } from "crypto";
import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type {
  AccessReview,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseInvitation,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot,
  OrganizationUnit,
  StudentAccount,
  TeacherSeat
} from "../../src/features/enterprise/types";
import { loadState } from "./enterpriseRepositoryKernel";
import { withEnterprisePostgresMirrorDivergenceGuard } from "./enterprisePostgresMirrorDivergence";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

type JsonMap = Record<string, unknown>;

export interface EnterpriseIdentityPostgresMirrorOptions {
  sessionTokenHashes?: ReadonlyMap<string, string> | Record<string, string | undefined>;
}

export interface IdentityUserMirrorRow {
  email?: string;
  externalKey: string;
  metadata: JsonMap;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  status: "active" | "invited" | "suspended" | "deprovisioned";
  userType: "staff" | "student" | "service";
}

function json(value: unknown): string {
  return JSON.stringify(value ?? {});
}

function timestamp(value: unknown, fallback = new Date().toISOString()): string {
  return typeof value === "string" && value ? value : fallback;
}

export function resolveInvitationTokenPreview(invitation: Pick<EnterpriseInvitation, "id" | "tokenPreview">): string {
  const tokenPreview = typeof invitation.tokenPreview === "string"
    ? invitation.tokenPreview.trim()
    : "";

  return tokenPreview || `legacy:${invitation.id}`;
}

function invitationTokenPreviewSource(invitation: Pick<EnterpriseInvitation, "id" | "tokenPreview">): "snapshot" | "legacy_id_fallback" {
  return resolveInvitationTokenPreview(invitation) === invitation.tokenPreview?.trim()
    ? "snapshot"
    : "legacy_id_fallback";
}

function tenantUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_tenant", legacyId);
}

function orgUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_organization_unit", legacyId);
}

function userUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_user", legacyId);
}

function classroomUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_classroom", legacyId);
}

function invitationUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_invitation", legacyId);
}

function accessReviewUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_access_review", legacyId);
}

function sessionUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_session", legacyId);
}

function auditUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_audit_log", legacyId);
}

function sessionTokenHashOverride(
  sessionId: string,
  options?: EnterpriseIdentityPostgresMirrorOptions
): string | null {
  const tokenHashes = options?.sessionTokenHashes;
  const tokenHash = typeof (tokenHashes as { get?: unknown } | undefined)?.get === "function"
    ? (tokenHashes as ReadonlyMap<string, string>).get(sessionId)
    : (tokenHashes as Record<string, string | undefined> | undefined)?.[sessionId];

  return typeof tokenHash === "string" && /^sha256:[a-f0-9]{64}$/u.test(tokenHash)
    ? tokenHash
    : null;
}

function hashAuditEntry(entry: AuditLogEntry): string {
  return (
    entry.hash ||
    createHash("sha256")
      .update(
        JSON.stringify({
          action: entry.action,
          actorId: entry.actorId,
          createdAt: entry.createdAt,
          entityId: entry.entityId,
          entityType: entry.entityType,
          metadata: entry.metadata,
          previousHash: entry.previousHash,
          requestId: entry.requestId
        })
      )
      .digest("hex")
  );
}

function claimEmail(
  claimedEmails: Map<string, string>,
  email: string | undefined,
  userId: string
): string | undefined {
  if (!email) {
    return undefined;
  }

  const normalized = email.toLowerCase();
  const ownerId = claimedEmails.get(normalized);

  if (ownerId && ownerId !== userId) {
    return ownerId;
  }

  claimedEmails.set(normalized, userId);
  return undefined;
}

function rootUserMirrorRow(snapshot: EnterpriseSnapshot): IdentityUserMirrorRow {
  return {
    email: snapshot.user.email,
    externalKey: snapshot.user.id,
    metadata: {
      mode: snapshot.user.mode,
      source: "snapshot.user"
    },
    name: snapshot.user.name,
    roles: snapshot.user.roles,
    status: "active",
    userType: "staff"
  };
}

function teacherMirrorRow(
  teacher: TeacherSeat,
  duplicateEmailOwnerId: string | undefined
): IdentityUserMirrorRow {
  return {
    email: duplicateEmailOwnerId ? undefined : teacher.email,
    externalKey: teacher.id,
    metadata: {
      duplicateEmailOwnerId,
      lastActiveAt: teacher.lastActiveAt,
      originalEmail: duplicateEmailOwnerId ? teacher.email : undefined,
      resourcesCreated: teacher.resourcesCreated,
      source: "snapshot.teachers"
    },
    name: teacher.name,
    organizationUnitId: teacher.organizationUnitId,
    roles: teacher.roles,
    status: teacher.status,
    userType: "staff"
  };
}

function studentMirrorRow(student: StudentAccount): IdentityUserMirrorRow {
  return {
    externalKey: student.id,
    metadata: {
      activeAssignments: student.activeAssignments,
      classroomId: student.classroomId,
      gradeLevel: student.gradeLevel,
      source: "snapshot.students"
    },
    name: student.name,
    organizationUnitId: student.organizationUnitId,
    roles: ["student"],
    status: student.status,
    userType: "student"
  };
}

export function buildIdentityUserMirrorRows(
  snapshot: EnterpriseSnapshot
): IdentityUserMirrorRow[] {
  const claimedEmails = new Map<string, string>();
  const rows = [rootUserMirrorRow(snapshot)];

  claimEmail(claimedEmails, snapshot.user.email, snapshot.user.id);

  for (const teacher of snapshot.teachers) {
    rows.push(teacherMirrorRow(
      teacher,
      claimEmail(claimedEmails, teacher.email, teacher.id)
    ));
  }

  for (const student of snapshot.students) {
    rows.push(studentMirrorRow(student));
  }

  return rows;
}

async function resolveTenantId(
  client: PoolClient,
  tenantExternalKey: string
): Promise<string> {
  const expectedTenantId = tenantUuid(tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<{ id: string }>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenantId = result.rows[0]?.id;

  if (!tenantId) {
    throw new Error(`PostgreSQL tenant ${tenantExternalKey} was not found.`);
  }

  return tenantId;
}

async function syncOrganizationUnits(
  client: PoolClient,
  tenantId: string,
  units: OrganizationUnit[]
): Promise<void> {
  const unitIds = new Set(units.map((unit) => unit.id));
  const databaseIds = units.map((unit) => orgUuid(unit.id));

  for (const unit of units) {
    await client.query(
      `
        INSERT INTO enterprise_organization_units (
          id, tenant_id, parent_id, external_key, name, type, status, domain,
          grade_bands, settings, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          name = EXCLUDED.name,
          type = EXCLUDED.type,
          status = EXCLUDED.status,
          domain = EXCLUDED.domain,
          grade_bands = EXCLUDED.grade_bands,
          settings = EXCLUDED.settings,
          updated_at = EXCLUDED.updated_at,
          deleted_at = NULL
      `,
      [
        orgUuid(unit.id),
        tenantId,
        unit.id,
        unit.name,
        unit.type,
        unit.status,
        unit.domain ?? null,
        json(unit.gradeBands ?? []),
        json({
          adminUserIds: unit.adminUserIds,
          studentLimit: unit.studentLimit,
          teacherSeatLimit: unit.teacherSeatLimit
        }),
        timestamp(unit.createdAt),
        timestamp(unit.updatedAt, unit.createdAt)
      ]
    );
  }

  for (const unit of units) {
    if (!unit.parentId || !unitIds.has(unit.parentId)) {
      continue;
    }

    await client.query(
      `
        UPDATE enterprise_organization_units
        SET parent_id = $3, updated_at = now()
        WHERE id = $1 AND tenant_id = $2
      `,
      [orgUuid(unit.id), tenantId, orgUuid(unit.parentId)]
    );
  }

  await client.query(
    databaseIds.length > 0
      ? `
          UPDATE enterprise_organization_units
          SET deleted_at = now()
          WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
        `
      : `
          UPDATE enterprise_organization_units
          SET deleted_at = now()
          WHERE tenant_id = $1
        `,
    databaseIds.length > 0 ? [tenantId, databaseIds] : [tenantId]
  );
}

async function syncUsersAndRoles(
  client: PoolClient,
  tenantId: string,
  snapshot: EnterpriseSnapshot
): Promise<void> {
  const users = buildIdentityUserMirrorRows(snapshot);
  const userIds = users.map((user) => userUuid(user.externalKey));

  await softDeleteUsersOutsideCurrentMirror(client, tenantId, userIds);
  await upsertIdentityUserRows(client, tenantId, users);
  await softDeleteUsersOutsideCurrentMirror(client, tenantId, userIds);
}

async function upsertIdentityUserRows(
  client: PoolClient,
  tenantId: string,
  users: IdentityUserMirrorRow[]
): Promise<void> {
  if (!users.length) {
    return;
  }

  const userValues: unknown[] = [];
  const userPlaceholders = users.map((user) => {
    const offset = userValues.length;

    userValues.push(
      userUuid(user.externalKey),
      tenantId,
      user.organizationUnitId ? orgUuid(user.organizationUnitId) : null,
      user.externalKey,
      user.email ?? null,
      user.name,
      user.userType,
      user.status,
      json(user.metadata)
    );

    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, now(), now(), NULL)`;
  });

  await client.query(
    `
      INSERT INTO enterprise_users (
        id, tenant_id, organization_unit_id, external_key, email, name,
        user_type, status, metadata, created_at, updated_at, deleted_at
      )
      VALUES ${userPlaceholders.join(",\n")}
      ON CONFLICT (id) DO UPDATE SET
        organization_unit_id = EXCLUDED.organization_unit_id,
        external_key = EXCLUDED.external_key,
        email = EXCLUDED.email,
        name = EXCLUDED.name,
        user_type = EXCLUDED.user_type,
        status = EXCLUDED.status,
        metadata = EXCLUDED.metadata,
        updated_at = now(),
        deleted_at = NULL
    `,
    userValues
  );

  const userIds = users.map((user) => userUuid(user.externalKey));

  await client.query(
    `
      DELETE FROM enterprise_user_roles
      WHERE tenant_id = $1 AND user_id = ANY($2::uuid[])
    `,
    [tenantId, userIds]
  );

  const roleRows = users.flatMap((user) =>
    user.roles.map((role) => ({
      role,
      userId: userUuid(user.externalKey)
    }))
  );

  if (!roleRows.length) {
    return;
  }

  const roleValues: unknown[] = [];
  const rolePlaceholders = roleRows.map((row) => {
    const offset = roleValues.length;

    roleValues.push(tenantId, row.userId, row.role);

    return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
  });

  await client.query(
    `
      INSERT INTO enterprise_user_roles (tenant_id, user_id, role)
      VALUES ${rolePlaceholders.join(",\n")}
      ON CONFLICT (tenant_id, user_id, role) DO NOTHING
    `,
    roleValues
  );
}

async function softDeleteUsersOutsideCurrentMirror(
  client: PoolClient,
  tenantId: string,
  userIds: string[]
): Promise<void> {
  await client.query(
    userIds.length > 0
      ? `
          UPDATE enterprise_users
          SET deleted_at = now()
          WHERE tenant_id = $1
            AND user_type IN ('staff', 'student')
            AND deleted_at IS NULL
            AND NOT (id = ANY($2::uuid[]))
        `
      : `
          UPDATE enterprise_users
          SET deleted_at = now()
          WHERE tenant_id = $1
            AND user_type IN ('staff', 'student')
            AND deleted_at IS NULL
        `,
    userIds.length > 0 ? [tenantId, userIds] : [tenantId]
  );
}

async function syncClassrooms(
  client: PoolClient,
  tenantId: string,
  classrooms: ClassroomGroup[]
): Promise<void> {
  const classroomIds = classrooms.map((classroom) => classroomUuid(classroom.id));

  await upsertClassroomRows(client, tenantId, classrooms);

  await client.query(
    classroomIds.length > 0
      ? `
          UPDATE enterprise_classrooms
          SET deleted_at = now()
          WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
        `
      : `
          UPDATE enterprise_classrooms
          SET deleted_at = now()
          WHERE tenant_id = $1
        `,
    classroomIds.length > 0 ? [tenantId, classroomIds] : [tenantId]
  );
}

async function upsertClassroomRows(
  client: PoolClient,
  tenantId: string,
  classrooms: ClassroomGroup[]
): Promise<void> {
  for (const classroom of classrooms) {
    await client.query(
      `
        INSERT INTO enterprise_classrooms (
          id, tenant_id, organization_unit_id, teacher_user_id, external_key,
          name, grade_level, student_count, subject_focus, status, metadata,
          created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active', $10, now(), now(), NULL)
        ON CONFLICT (id) DO UPDATE SET
          organization_unit_id = EXCLUDED.organization_unit_id,
          teacher_user_id = EXCLUDED.teacher_user_id,
          external_key = EXCLUDED.external_key,
          name = EXCLUDED.name,
          grade_level = EXCLUDED.grade_level,
          student_count = EXCLUDED.student_count,
          subject_focus = EXCLUDED.subject_focus,
          status = EXCLUDED.status,
          metadata = EXCLUDED.metadata,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        classroomUuid(classroom.id),
        tenantId,
        classroom.organizationUnitId ? orgUuid(classroom.organizationUnitId) : null,
        classroom.teacherId ? userUuid(classroom.teacherId) : null,
        classroom.id,
        classroom.name,
        classroom.gradeLevel,
        classroom.studentCount,
        json(classroom.subjectFocus),
        json({
          legacyId: classroom.id
        })
      ]
    );
  }
}

function entitySnapshotFingerprint(value: unknown): string {
  return JSON.stringify(value ?? null);
}

function changedEntitiesById<T extends { id: string }>(
  previousEntities: T[],
  nextEntities: T[]
): T[] {
  const previousFingerprints = new Map(
    previousEntities.map((entity) => [entity.id, entitySnapshotFingerprint(entity)])
  );

  return nextEntities.filter(
    (entity) => previousFingerprints.get(entity.id) !== entitySnapshotFingerprint(entity)
  );
}

export async function persistEnterpriseRosterIdentityDeltaToPostgres(input: {
  client?: PoolClient;
  previousSnapshot: EnterpriseSnapshot;
  snapshot: EnterpriseSnapshot;
}): Promise<void> {
  const changedTeachers = changedEntitiesById(
    input.previousSnapshot.teachers,
    input.snapshot.teachers
  );
  const changedStudents = changedEntitiesById(
    input.previousSnapshot.students,
    input.snapshot.students
  );
  const changedClassrooms = changedEntitiesById(
    input.previousSnapshot.classrooms,
    input.snapshot.classrooms
  );
  const changedUserExternalKeys = new Set([
    ...changedTeachers.map((teacher) => teacher.id),
    ...changedStudents.map((student) => student.id)
  ]);

  if (changedUserExternalKeys.size === 0 && changedClassrooms.length === 0) {
    return;
  }

  const persist = async (client: PoolClient) => {
    const tenantId = await resolveTenantId(client, input.snapshot.tenant.id);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

    const changedUsers = buildIdentityUserMirrorRows(input.snapshot).filter((user) =>
      changedUserExternalKeys.has(user.externalKey)
    );

    await upsertIdentityUserRows(client, tenantId, changedUsers);
    await upsertClassroomRows(client, tenantId, changedClassrooms);
  };

  if (input.client) {
    await persist(input.client);
    return;
  }

  await withPostgresTransaction(persist, getPostgresPool());
}

async function syncSessions(
  client: PoolClient,
  tenantId: string,
  sessions: EnterpriseSession[],
  options?: EnterpriseIdentityPostgresMirrorOptions
): Promise<void> {
  const sessionIds = sessions.map((session) => sessionUuid(session.id));

  for (const session of sessions) {
    const issuedTokenHash = sessionTokenHashOverride(session.id, options);

    await client.query(
      `
        INSERT INTO enterprise_sessions (
          id, tenant_id, user_id, external_key, status, device_name, ip_address, user_agent,
          created_at, last_seen_at, expires_at, revoked_at, token_hash, metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::inet, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (id) DO UPDATE SET
          user_id = EXCLUDED.user_id,
          external_key = EXCLUDED.external_key,
          status = EXCLUDED.status,
          device_name = EXCLUDED.device_name,
          ip_address = EXCLUDED.ip_address,
          user_agent = EXCLUDED.user_agent,
          last_seen_at = EXCLUDED.last_seen_at,
          expires_at = EXCLUDED.expires_at,
          revoked_at = EXCLUDED.revoked_at,
          token_hash = COALESCE(EXCLUDED.token_hash, enterprise_sessions.token_hash),
          metadata = EXCLUDED.metadata
      `,
      [
        sessionUuid(session.id),
        tenantId,
        userUuid(session.userId),
        session.id,
        session.status,
        session.deviceName,
        session.ipAddress || null,
        null,
        timestamp(session.createdAt),
        timestamp(session.lastSeenAt, session.createdAt),
        timestamp(session.expiresAt),
        session.revokedAt ?? null,
        issuedTokenHash,
        json({
          deviceTrustAttestedAt: session.deviceTrustAttestedAt,
          deviceTrustLevel: session.deviceTrustLevel,
          legacyId: session.id,
          reauthRequiredAt: session.reauthRequiredAt,
          roles: session.roles,
          sessionTokenHashSource: issuedTokenHash ? "issued_session_token" : "preserved_or_unavailable",
          userEmail: session.userEmail,
          userName: session.userName
        })
      ]
    );
  }

  await client.query(
    sessionIds.length > 0
      ? `
          DELETE FROM enterprise_sessions
          WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
        `
      : `
          DELETE FROM enterprise_sessions
          WHERE tenant_id = $1
        `,
    sessionIds.length > 0 ? [tenantId, sessionIds] : [tenantId]
  );
}

async function syncInvitations(
  client: PoolClient,
  tenantId: string,
  invitations: EnterpriseInvitation[]
): Promise<void> {
  const invitationIds = invitations.map((invitation) => invitationUuid(invitation.id));

  for (const invitation of invitations) {
    await client.query(
      `
        INSERT INTO enterprise_invitations (
          id, tenant_id, organization_unit_id, invited_by_user_id,
          accepted_by_user_id, external_key, email, name, roles, status,
          token_preview, expires_at, accepted_at, revoked_at, metadata,
          created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now(), NULL)
        ON CONFLICT (id) DO UPDATE SET
          organization_unit_id = EXCLUDED.organization_unit_id,
          invited_by_user_id = EXCLUDED.invited_by_user_id,
          accepted_by_user_id = EXCLUDED.accepted_by_user_id,
          external_key = EXCLUDED.external_key,
          email = EXCLUDED.email,
          name = EXCLUDED.name,
          roles = EXCLUDED.roles,
          status = EXCLUDED.status,
          token_preview = EXCLUDED.token_preview,
          expires_at = EXCLUDED.expires_at,
          accepted_at = EXCLUDED.accepted_at,
          revoked_at = EXCLUDED.revoked_at,
          metadata = EXCLUDED.metadata,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        invitationUuid(invitation.id),
        tenantId,
        invitation.organizationUnitId ? orgUuid(invitation.organizationUnitId) : null,
        userUuid(invitation.invitedById),
        invitation.acceptedByUserId ? userUuid(invitation.acceptedByUserId) : null,
        invitation.id,
        invitation.email,
        invitation.name ?? null,
        json(invitation.roles),
        invitation.status,
        resolveInvitationTokenPreview(invitation),
        timestamp(invitation.expiresAt),
        invitation.acceptedAt ?? null,
        invitation.revokedAt ?? null,
        json({
          invitedByName: invitation.invitedByName,
          legacyId: invitation.id,
          tokenPreviewSource: invitationTokenPreviewSource(invitation),
          revokedByName: invitation.revokedByName
        }),
        timestamp(invitation.createdAt)
      ]
    );
  }

  await client.query(
    invitationIds.length > 0
      ? `
          UPDATE enterprise_invitations
          SET deleted_at = now()
          WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
        `
      : `
          UPDATE enterprise_invitations
          SET deleted_at = now()
          WHERE tenant_id = $1
        `,
    invitationIds.length > 0 ? [tenantId, invitationIds] : [tenantId]
  );
}

async function syncAccessReviews(
  client: PoolClient,
  tenantId: string,
  reviews: AccessReview[]
): Promise<void> {
  const reviewIds = reviews.map((review) => accessReviewUuid(review.id));

  for (const review of reviews) {
    await client.query(
      `
        INSERT INTO enterprise_access_reviews (
          id, tenant_id, reviewer_user_id, external_key, status,
          period_start, period_end, reviewer_name, reviewer_roles,
          total_staff_accounts, total_student_accounts, active_sessions,
          privileged_accounts, deprovisioned_accounts, findings,
          resolved_finding_count, completion_note, completed_at,
          created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, now(), NULL)
        ON CONFLICT (id) DO UPDATE SET
          reviewer_user_id = EXCLUDED.reviewer_user_id,
          external_key = EXCLUDED.external_key,
          status = EXCLUDED.status,
          period_start = EXCLUDED.period_start,
          period_end = EXCLUDED.period_end,
          reviewer_name = EXCLUDED.reviewer_name,
          reviewer_roles = EXCLUDED.reviewer_roles,
          total_staff_accounts = EXCLUDED.total_staff_accounts,
          total_student_accounts = EXCLUDED.total_student_accounts,
          active_sessions = EXCLUDED.active_sessions,
          privileged_accounts = EXCLUDED.privileged_accounts,
          deprovisioned_accounts = EXCLUDED.deprovisioned_accounts,
          findings = EXCLUDED.findings,
          resolved_finding_count = EXCLUDED.resolved_finding_count,
          completion_note = EXCLUDED.completion_note,
          completed_at = EXCLUDED.completed_at,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        accessReviewUuid(review.id),
        tenantId,
        userUuid(review.reviewerId),
        review.id,
        review.status,
        timestamp(review.periodStart),
        timestamp(review.periodEnd),
        review.reviewerName,
        json(review.reviewerRoles),
        review.totalStaffAccounts,
        review.totalStudentAccounts,
        review.activeSessions,
        review.privilegedAccounts,
        review.deprovisionedAccounts,
        json(review.findings),
        review.resolvedFindingCount ?? null,
        review.completionNote ?? null,
        review.completedAt ?? null,
        timestamp(review.createdAt)
      ]
    );
  }

  await client.query(
    reviewIds.length > 0
      ? `
          UPDATE enterprise_access_reviews
          SET deleted_at = now()
          WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
        `
      : `
          UPDATE enterprise_access_reviews
          SET deleted_at = now()
          WHERE tenant_id = $1
        `,
    reviewIds.length > 0 ? [tenantId, reviewIds] : [tenantId]
  );
}

export async function syncAuditLog(
  client: PoolClient,
  tenantId: string,
  auditLog: AuditLogEntry[]
): Promise<void> {
  for (const [legacyOrder, entry] of auditLog.entries()) {
    await client.query(
      `
        INSERT INTO enterprise_audit_log (
          id, tenant_id, external_key, actor_user_id, request_id, action, entity_type, entity_id,
          ip_address, user_agent, metadata, previous_hash, hash, created_at
        )
        VALUES (
          $1,
          $2,
          $3,
          (SELECT id FROM enterprise_users WHERE tenant_id = $2 AND external_key = $4 AND deleted_at IS NULL LIMIT 1),
          $5, $6, $7, $8, $9::inet, $10, $11, $12, $13, $14
        )
        ON CONFLICT (id) DO NOTHING
      `,
      [
        auditUuid(entry.id),
        tenantId,
        entry.id,
        entry.actorId,
        entry.requestId ?? null,
        entry.action,
        entry.entityType,
        entry.entityId ?? null,
        entry.ipAddress || null,
        entry.userAgent ?? null,
        json({
          legacyActorId: entry.actorId,
          legacyAuditEntry: entry,
          legacyId: entry.id,
          legacyOrder,
          legacyTenantId: entry.tenantId
        }),
        entry.previousHash ?? null,
        hashAuditEntry(entry),
        timestamp(entry.createdAt)
      ]
    );
  }
}

async function mirrorEnterpriseIdentityStateToPostgresWithClient(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  options?: EnterpriseIdentityPostgresMirrorOptions
): Promise<void> {
  const tenantId = await resolveTenantId(client, snapshot.tenant.id);
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

  await syncOrganizationUnits(client, tenantId, snapshot.organizationUnits);
  await syncUsersAndRoles(client, tenantId, snapshot);
  await syncClassrooms(client, tenantId, snapshot.classrooms);
  await syncSessions(client, tenantId, snapshot.sessions, options);
  await syncInvitations(client, tenantId, snapshot.invitations);
  await syncAccessReviews(client, tenantId, snapshot.accessReviews);
  await syncAuditLog(client, tenantId, auditLog);
}

export async function mirrorEnterpriseIdentityStateToPostgres(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  client?: PoolClient,
  options?: EnterpriseIdentityPostgresMirrorOptions
): Promise<void> {
  if (client) {
    await mirrorEnterpriseIdentityStateToPostgresWithClient(client, snapshot, auditLog, options);
    return;
  }

  await withPostgresTransaction(async (transactionClient) => {
    await mirrorEnterpriseIdentityStateToPostgresWithClient(
      transactionClient,
      snapshot,
      auditLog,
      options
    );
  }, getPostgresPool());
}

export async function maybeMirrorEnterpriseIdentitySnapshotToPostgres(
  snapshot: EnterpriseSnapshot,
  options?: EnterpriseIdentityPostgresMirrorOptions
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  return withEnterprisePostgresMirrorDivergenceGuard({
    scope: "identity",
    snapshot,
    operation: async () => {
      const state = await loadState({ bypassCache: true });
      await mirrorEnterpriseIdentityStateToPostgres(snapshot, state.auditLog, undefined, options);
      return snapshot;
    }
  });
}

export async function maybeMirrorEnterpriseIdentityResultToPostgres<
  Result extends { snapshot: EnterpriseSnapshot }
>(result: Result, options?: EnterpriseIdentityPostgresMirrorOptions): Promise<Result> {
  await maybeMirrorEnterpriseIdentitySnapshotToPostgres(result.snapshot, options);
  return result;
}
