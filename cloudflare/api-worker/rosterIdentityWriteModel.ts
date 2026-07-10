import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString, stringArray } from "./requestPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerCreateStudentInput } from "./studentIdentityPrimitives";

export type { WorkerCreateStudentInput } from "./studentIdentityPrimitives";

/**
 * The remaining local types are shared with dozens of still-inline monolith flows
 * (the request-body parsers for these three routes, the S10 invitation
 * write model, and the still-inline roster-sync/IdP-directory-import
 * flows all reuse the same input/authority/organization-unit shapes), so
 * this module defines its own structurally-compatible local copies
 * instead of importing the monolith's, per the "shared types stay, new
 * module gets a compatible local copy" rule (established in Slice S2).
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type WorkerCreateTeacherSeatInput = {
  email: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
};

export type WorkerCreateClassroomInput = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
};

export type WorkerTeacherSeat = {
  email: string;
  id: string;
  lastActiveAt: string;
  name: string;
  organizationUnitId?: string;
  resourcesCreated: number;
  roles: EnterpriseRole[];
  status: "invited";
  tenantId: string;
};

export type WorkerClassroomGroup = {
  gradeLevel: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
  tenantId: string;
};

export type WorkerStudentAccount = {
  activeAssignments: number;
  classroomId: string;
  gradeLevel: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  status: "active";
  tenantId: string;
};

export type WorkerInvitationOrganizationUnit = {
  externalKey: string;
  name: string;
  status: string;
  type: string;
  uuid: string;
};

export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerAuditAuthority = {
  expiresAt?: string;
  externalKey?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid?: string;
};

export type WorkerClassroomTeacher = {
  externalKey: string;
  name: string;
  organizationUnitExternalKey?: string;
  organizationUnitUuid?: string;
  roles: EnterpriseRole[];
  status: string;
  userType: string;
  uuid: string;
};

export type WorkerStudentClassroom = {
  externalKey: string;
  organizationUnitExternalKey?: string;
  organizationUnitUuid?: string;
  status: string;
  studentCount: number;
  uuid: string;
};

/**
 * `RosterOrganizationPlanUsage`/`RosterPlanUsageSnapshot` only carry the
 * fields this module's own capacity checks read directly; the rest of the
 * procurement plan-usage snapshot shape is opaque and stays behind the
 * injected `planUsageFromRow`.
 */
export type RosterOrganizationPlanUsage = {
  organizationUnitId: string;
  studentLimit: number;
  studentsUsed: number;
  teacherSeatLimit: number;
  teacherSeatsUsed: number;
};

export type RosterPlanUsageSnapshot = {
  organizationUsage: RosterOrganizationPlanUsage[];
  studentLimit: number;
  studentsUsed: number;
  teacherSeatLimit: number;
  teacherSeatsUsed: number;
};

function requiredNonNegativeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function requiredNonNegativeIntegerMetric(value: unknown): number | undefined {
  const numberValue = requiredNonNegativeNumber(value);

  return numberValue === undefined ? undefined : Math.round(numberValue);
}

function generatedWorkerClassroomExternalKey(now: Date): string {
  return `class_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function generatedWorkerStudentExternalKey(now: Date): string {
  return `student_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

function teacherInvitedAuditMetadata(
  teacher: WorkerTeacherSeat
): Record<string, string | number | boolean | null> {
  return {
    email: teacher.email,
    organizationUnitId: teacher.organizationUnitId ?? null,
    roles: teacher.roles.join(",")
  };
}

function classroomCreatedAuditMetadata(
  classroom: WorkerClassroomGroup
): Record<string, string | number | boolean | null> {
  return {
    gradeLevel: classroom.gradeLevel,
    organizationUnitId: classroom.organizationUnitId ?? null,
    teacherId: classroom.teacherId
  };
}

function studentCreatedAuditMetadata(
  student: WorkerStudentAccount
): Record<string, string | number | boolean | null> {
  return {
    classroomId: student.classroomId,
    gradeLevel: student.gradeLevel,
    organizationUnitId: student.organizationUnitId ?? null
  };
}

const teacherSeatExistingUserForUpdateSql = `
/* teacher_seat_existing_user */
SELECT users.id::text AS user_uuid,
  users.external_key,
  users.email::text AS email,
  users.name,
  users.status,
  users.metadata,
  users.created_at,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND lower(users.email::text) = $2
  AND users.deleted_at IS NULL
GROUP BY users.id, organization_units.id
ORDER BY users.created_at DESC, users.external_key ASC
LIMIT 1
FOR UPDATE OF users
`;
const classroomCreateTeacherForUpdateSql = `
/* classroom_create_teacher_for_update */
SELECT users.id::text AS teacher_user_uuid,
  users.external_key AS teacher_external_key,
  users.name AS teacher_name,
  users.status AS teacher_status,
  users.user_type,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = users.tenant_id
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
GROUP BY users.id, organization_units.id
LIMIT 1
FOR UPDATE OF users
`;
const studentCreateClassroomForUpdateSql = `
/* student_create_classroom_for_update */
SELECT classrooms.id::text AS classroom_uuid,
  classrooms.external_key AS classroom_external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.status,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = classrooms.organization_unit_id
  AND organization_units.tenant_id = classrooms.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.external_key = $2
  AND classrooms.deleted_at IS NULL
LIMIT 1
FOR UPDATE OF classrooms
`;
const studentCreateActiveAssignmentsSql = `
/* student_create_active_assignments */
SELECT COUNT(*)::int AS active_assignments
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
  AND assignments.settings->>'classroomId' = $2
`;

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith flows (the S10 invitation write model, the request-body
 * parsers for these three routes, and the still-inline roster-sync /
 * IdP-directory-import flows all reuse the same row parsers, SQL, and
 * session/audit primitives), so it follows the same shared-dependency-
 * injection pattern used by every prior write-model slice.
 * `teacherSeatUserInsertSql`, `classroomCreateInsertSql`,
 * `studentUserInsertSql`, and `studentClassroomCountUpdateSql` in
 * particular are injected (not moved) because the still-inline
 * roster-sync-job and IdP-directory-import flows reuse the exact same
 * four statements.
 */
export type RosterIdentityWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerAuditAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  assertOrganizationUnitAllowed(input: {
    organizationUnit: WorkerInvitationOrganizationUnit | undefined;
    requestedOrganizationUnitId?: string;
  }): WorkerInvitationOrganizationUnit | undefined;
  assertTeacherSeatCapacity(input: {
    additionalSeats: number;
    organizationUnitId?: string;
    planUsage: unknown;
  }): void;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "roster.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  classroomCreateInsertSql: string;
  createAuthorizationError(status: 404 | 409 | 503, code: string): Error;
  emailLockSql: string;
  generatedInvitedTeacherExternalKey(now: Date): string;
  isEnterpriseRole(value: string): value is EnterpriseRole;
  operationalRecordRowFromQueryRow(row: QueryResultRow, fallbackRecordType: string): unknown;
  organizationUnitForUpdateSql: string;
  organizationUnitFromRow(row: QueryResultRow | undefined): WorkerInvitationOrganizationUnit | undefined;
  planUsageFromRow(row: unknown, tenantExternalKey: string): Promise<RosterPlanUsageSnapshot>;
  planUsageSql: string;
  requiredNonNegativeInteger(value: unknown, context: string): number;
  requiredSessionProof(request: Request): string;
  rowOptionalText(value: unknown, authorityName: string, maxLength?: number): string | undefined;
  rowText(value: unknown, authorityName: string, maxLength?: number): string;
  serviceName: string;
  studentClassroomCountUpdateSql: string;
  studentUserInsertSql: string;
  teacherSeatUserInsertSql: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  userRoleFromRow(row: QueryResultRow): EnterpriseRole;
  userRolesInsertSql: string;
};

export function createRosterIdentityWriteModel<Config>(
  dependencies: RosterIdentityWriteModelDependencies<Config>
): {
  createClassroomInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateClassroomInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerClassroomGroup>;
  createStudentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateStudentInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerStudentAccount>;
  createTeacherSeatInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateTeacherSeatInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTeacherSeat>;
} {
  function teacherSeatMetadata(value: unknown): Record<string, unknown> {
    if (!isRecord(value)) {
      throw dependencies.createAuthorizationError(409, "teacher_seat_metadata_invalid");
    }

    assertNoOutboxSecretFields(
      value,
      () => dependencies.createAuthorizationError(409, "teacher_seat_metadata_invalid")
    );

    return value;
  }

  function classroomMetadata(value: unknown): Record<string, unknown> {
    if (!isRecord(value)) {
      throw dependencies.createAuthorizationError(409, "classroom_metadata_invalid");
    }

    assertNoOutboxSecretFields(
      value,
      () => dependencies.createAuthorizationError(409, "classroom_metadata_invalid")
    );

    return value;
  }

  function studentMetadata(value: unknown): Record<string, unknown> {
    if (!isRecord(value)) {
      throw dependencies.createAuthorizationError(409, "student_metadata_invalid");
    }

    assertNoOutboxSecretFields(
      value,
      () => dependencies.createAuthorizationError(409, "student_metadata_invalid")
    );

    return value;
  }

  function workerTeacherSeatFromPersistedRow(input: {
    email: string;
    organizationUnitId?: string;
    roles: EnterpriseRole[];
    row: QueryResultRow | undefined;
    tenantExternalKey: string;
    teacherExternalKey: string;
  }): WorkerTeacherSeat {
    if (
      !input.row ||
      input.row.external_key !== input.teacherExternalKey ||
      String(input.row.email).toLowerCase() !== input.email ||
      input.row.status !== "invited"
    ) {
      throw dependencies.createAuthorizationError(409, "teacher_seat_not_persisted");
    }

    const metadata = teacherSeatMetadata(input.row.metadata);
    const lastActiveAt = isoTimestamp(metadata.lastActiveAt);
    const resourcesCreated = requiredNonNegativeIntegerMetric(metadata.resourcesCreated);

    if (metadata.source !== "worker.teacher_seat" || !lastActiveAt || resourcesCreated === undefined) {
      throw dependencies.createAuthorizationError(409, "teacher_seat_not_persisted");
    }

    return {
      email: dependencies.rowText(input.row.email, "teacher_seat_email", 254).toLowerCase(),
      id: dependencies.rowText(input.row.external_key, "teacher_seat_external_key", 160),
      lastActiveAt,
      name: dependencies.rowText(input.row.name, "teacher_seat_name", 120),
      ...(input.organizationUnitId ? { organizationUnitId: input.organizationUnitId } : {}),
      resourcesCreated,
      roles: input.roles,
      status: "invited",
      tenantId: input.tenantExternalKey
    };
  }

  function workerClassroomTeacherFromRow(row: QueryResultRow | undefined): WorkerClassroomTeacher | undefined {
    if (!row) {
      return undefined;
    }

    const organizationUnitExternalKey = dependencies.rowOptionalText(
      row.organization_unit_external_key,
      "classroom_teacher_organization_unit_external_key",
      160
    );
    const organizationUnitUuid = dependencies.rowOptionalText(
      row.organization_unit_uuid,
      "classroom_teacher_organization_unit_uuid",
      80
    );
    const roles = Array.isArray(row.roles)
      ? row.roles.map((role) => {
          const normalized = nonEmptyString(role);

          if (!normalized || !dependencies.isEnterpriseRole(normalized)) {
            throw dependencies.createAuthorizationError(409, "classroom_teacher_invalid");
          }

          return normalized;
        })
      : [];

    return {
      externalKey: dependencies.rowText(row.teacher_external_key, "classroom_teacher_external_key", 160),
      name: dependencies.rowText(row.teacher_name, "classroom_teacher_name", 120),
      ...(organizationUnitExternalKey ? { organizationUnitExternalKey } : {}),
      ...(organizationUnitUuid ? { organizationUnitUuid } : {}),
      roles,
      status: dependencies.rowText(row.teacher_status, "classroom_teacher_status", 80),
      userType: dependencies.rowText(row.user_type, "classroom_teacher_user_type", 40),
      uuid: dependencies.rowText(row.teacher_user_uuid, "classroom_teacher_uuid", 80)
    };
  }

  function assertWorkerClassroomTeacherAllowed(
    teacher: WorkerClassroomTeacher | undefined
  ): WorkerClassroomTeacher {
    if (!teacher) {
      throw dependencies.createAuthorizationError(404, "teacher_seat_not_found");
    }

    if (teacher.userType !== "staff" || !teacher.roles.includes("teacher")) {
      throw dependencies.createAuthorizationError(409, "classroom_teacher_not_assignable");
    }

    if (teacher.status !== "active" && teacher.status !== "invited") {
      throw dependencies.createAuthorizationError(409, "classroom_teacher_not_assignable");
    }

    return teacher;
  }

  function workerClassroomFromPersistedRow(input: {
    classroomExternalKey: string;
    organizationUnitId?: string;
    requestBody: WorkerCreateClassroomInput;
    row: QueryResultRow | undefined;
    teacherId: string;
    tenantExternalKey: string;
  }): WorkerClassroomGroup {
    if (
      !input.row ||
      input.row.external_key !== input.classroomExternalKey ||
      input.row.status !== "active"
    ) {
      throw dependencies.createAuthorizationError(409, "classroom_not_persisted");
    }

    const metadata = classroomMetadata(input.row.metadata);
    const subjectFocus = stringArray(input.row.subject_focus);

    if (
      metadata.source !== "worker.classroom" ||
      metadata.teacherId !== input.teacherId ||
      (input.organizationUnitId && metadata.organizationUnitId !== input.organizationUnitId) ||
      subjectFocus.length !== input.requestBody.subjectFocus.length ||
      subjectFocus.some((subject, index) => subject !== input.requestBody.subjectFocus[index])
    ) {
      throw dependencies.createAuthorizationError(409, "classroom_not_persisted");
    }

    const studentCount = dependencies.requiredNonNegativeInteger(
      input.row.student_count,
      "classroom_student_count"
    );

    if (studentCount !== input.requestBody.studentCount) {
      throw dependencies.createAuthorizationError(409, "classroom_not_persisted");
    }

    return {
      gradeLevel: dependencies.rowText(input.row.grade_level, "classroom_grade_level", 40),
      id: dependencies.rowText(input.row.external_key, "classroom_external_key", 160),
      name: dependencies.rowText(input.row.name, "classroom_name", 120),
      ...(input.organizationUnitId ? { organizationUnitId: input.organizationUnitId } : {}),
      studentCount,
      subjectFocus,
      teacherId: input.teacherId,
      tenantId: input.tenantExternalKey
    };
  }

  function workerStudentClassroomFromRow(row: QueryResultRow | undefined): WorkerStudentClassroom | undefined {
    if (!row) {
      return undefined;
    }

    const organizationUnitExternalKey = dependencies.rowOptionalText(
      row.organization_unit_external_key,
      "student_classroom_organization_unit_external_key",
      160
    );
    const organizationUnitUuid = dependencies.rowOptionalText(
      row.organization_unit_uuid,
      "student_classroom_organization_unit_uuid",
      80
    );

    return {
      externalKey: dependencies.rowText(row.classroom_external_key, "student_classroom_external_key", 160),
      ...(organizationUnitExternalKey ? { organizationUnitExternalKey } : {}),
      ...(organizationUnitUuid ? { organizationUnitUuid } : {}),
      status: dependencies.rowText(row.status, "student_classroom_status", 80),
      studentCount: dependencies.requiredNonNegativeInteger(row.student_count, "student_classroom_count"),
      uuid: dependencies.rowText(row.classroom_uuid, "student_classroom_uuid", 80)
    };
  }

  function assertWorkerStudentClassroomAllowed(
    classroom: WorkerStudentClassroom | undefined
  ): WorkerStudentClassroom {
    if (!classroom) {
      throw dependencies.createAuthorizationError(404, "classroom_not_found");
    }

    if (classroom.status === "archived") {
      throw dependencies.createAuthorizationError(409, "classroom_archived");
    }

    return classroom;
  }

  function assertWorkerStudentCapacity(input: {
    additionalStudents: number;
    organizationUnitId?: string;
    planUsage: RosterPlanUsageSnapshot;
  }): void {
    if (input.additionalStudents <= 0) {
      return;
    }

    const projectedTenantStudents = input.planUsage.studentsUsed + input.additionalStudents;

    if (projectedTenantStudents > input.planUsage.studentLimit) {
      throw dependencies.createAuthorizationError(409, "student_limit_reached");
    }

    const organizationUsage = input.organizationUnitId
      ? input.planUsage.organizationUsage.find(
          (usage) => usage.organizationUnitId === input.organizationUnitId
        )
      : undefined;

    if (!organizationUsage) {
      return;
    }

    const projectedOrganizationStudents = organizationUsage.studentsUsed + input.additionalStudents;

    if (projectedOrganizationStudents > organizationUsage.studentLimit) {
      throw dependencies.createAuthorizationError(409, "organization_student_limit_reached");
    }
  }

  function resolvedWorkerStudentOrganizationUnitId(input: {
    classroom: WorkerStudentClassroom;
    requestedOrganizationUnitId?: string;
  }): string | undefined {
    const classroomOrganizationUnitId = input.classroom.organizationUnitExternalKey;

    if (
      input.requestedOrganizationUnitId &&
      input.requestedOrganizationUnitId !== classroomOrganizationUnitId
    ) {
      throw dependencies.createAuthorizationError(409, "student_classroom_organization_mismatch");
    }

    return classroomOrganizationUnitId;
  }

  function workerStudentFromPersistedRow(input: {
    activeAssignments: number;
    classroomId: string;
    gradeLevel: string;
    organizationUnitId?: string;
    row: QueryResultRow | undefined;
    studentExternalKey: string;
    tenantExternalKey: string;
  }): WorkerStudentAccount {
    if (
      !input.row ||
      input.row.external_key !== input.studentExternalKey ||
      input.row.status !== "active"
    ) {
      throw dependencies.createAuthorizationError(409, "student_account_not_persisted");
    }

    const metadata = studentMetadata(input.row.metadata);

    if (
      metadata.source !== "worker.student_account" ||
      metadata.classroomId !== input.classroomId ||
      metadata.gradeLevel !== input.gradeLevel ||
      metadata.activeAssignments !== input.activeAssignments
    ) {
      throw dependencies.createAuthorizationError(409, "student_account_not_persisted");
    }

    return {
      activeAssignments: input.activeAssignments,
      classroomId: input.classroomId,
      gradeLevel: input.gradeLevel,
      id: dependencies.rowText(input.row.external_key, "student_external_key", 160),
      name: dependencies.rowText(input.row.name, "student_name", 120),
      ...(input.organizationUnitId ? { organizationUnitId: input.organizationUnitId } : {}),
      status: "active",
      tenantId: input.tenantExternalKey
    };
  }

  async function createTeacherSeatInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateTeacherSeatInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTeacherSeat> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "teacher_seat_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "teacher_seat_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        await client.query(dependencies.emailLockSql, [
          input.tenantExternalKey,
          input.requestBody.email
        ]);

        const requestedOrganizationUnitId =
          input.requestBody.organizationUnitId ?? authority.organizationUnitId;
        const organizationUnitResult = await client.query(dependencies.organizationUnitForUpdateSql, [
          tenantUuid,
          requestedOrganizationUnitId ?? null
        ]);
        const organizationUnit = dependencies.assertOrganizationUnitAllowed({
          organizationUnit: dependencies.organizationUnitFromRow(organizationUnitResult.rows[0]),
          requestedOrganizationUnitId
        });
        const existingUserResult = await client.query(teacherSeatExistingUserForUpdateSql, [
          tenantUuid,
          input.requestBody.email
        ]);

        if (existingUserResult.rows[0]) {
          throw dependencies.createAuthorizationError(409, "teacher_seat_email_exists");
        }

        const planUsageResult = await client.query(dependencies.planUsageSql, [tenantUuid]);

        if (!planUsageResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
        }

        const planUsage = await dependencies.planUsageFromRow(
          dependencies.operationalRecordRowFromQueryRow(planUsageResult.rows[0], "plan_usage_snapshot"),
          input.tenantExternalKey
        );

        dependencies.assertTeacherSeatCapacity({
          additionalSeats: 1,
          organizationUnitId: organizationUnit?.externalKey,
          planUsage
        });

        const nowIso = input.now.toISOString();
        const teacherExternalKey = dependencies.generatedInvitedTeacherExternalKey(input.now);
        const teacherUserUuid = await dependencies.tenantExternalKeyToUuid(
          "enterprise_user",
          teacherExternalKey
        );
        const teacherMetadata = {
          lastActiveAt: nowIso,
          resourcesCreated: 0,
          source: "worker.teacher_seat"
        };

        assertNoOutboxSecretFields(
          teacherMetadata,
          () => dependencies.createAuthorizationError(409, "teacher_seat_metadata_invalid")
        );

        const teacherResult = await client.query(dependencies.teacherSeatUserInsertSql, [
          teacherUserUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          teacherExternalKey,
          input.requestBody.email,
          input.requestBody.name,
          teacherMetadata,
          nowIso
        ]);
        const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          teacherUserUuid,
          authority.userUuid === teacherUserUuid ? null : authority.userUuid,
          nowIso,
          input.requestBody.roles
        ]);
        const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

        if (
          persistedRoles.length !== input.requestBody.roles.length ||
          persistedRoles.some((role, index) => role !== input.requestBody.roles[index])
        ) {
          throw dependencies.createAuthorizationError(409, "teacher_seat_roles_not_persisted");
        }

        const teacher = workerTeacherSeatFromPersistedRow({
          email: input.requestBody.email,
          organizationUnitId: organizationUnit?.externalKey,
          roles: persistedRoles,
          row: teacherResult.rows[0],
          teacherExternalKey,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "teacher.invited",
          authority,
          client,
          createdAt: input.now,
          entityId: teacher.id,
          entityType: "teacher",
          metadata: teacherInvitedAuditMetadata(teacher),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return teacher;
      }
    });
  }

  async function createClassroomInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateClassroomInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerClassroomGroup> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "classroom_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "classroom_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const teacherResult = await client.query(classroomCreateTeacherForUpdateSql, [
          tenantUuid,
          input.requestBody.teacherId
        ]);
        const teacher = assertWorkerClassroomTeacherAllowed(
          workerClassroomTeacherFromRow(teacherResult.rows[0])
        );
        const requestedOrganizationUnitId =
          input.requestBody.organizationUnitId ?? teacher.organizationUnitExternalKey;
        const organizationUnitResult = await client.query(dependencies.organizationUnitForUpdateSql, [
          tenantUuid,
          requestedOrganizationUnitId ?? null
        ]);
        const organizationUnit = dependencies.assertOrganizationUnitAllowed({
          organizationUnit: dependencies.organizationUnitFromRow(organizationUnitResult.rows[0]),
          requestedOrganizationUnitId
        });
        const nowIso = input.now.toISOString();
        const classroomExternalKey = generatedWorkerClassroomExternalKey(input.now);
        const classroomUuid = await dependencies.tenantExternalKeyToUuid(
          "enterprise_classroom",
          classroomExternalKey
        );
        const classroomMetadataValue = {
          legacyId: classroomExternalKey,
          ...(organizationUnit?.externalKey ? { organizationUnitId: organizationUnit.externalKey } : {}),
          source: "worker.classroom",
          teacherId: input.requestBody.teacherId,
          teacherName: teacher.name
        };

        assertNoOutboxSecretFields(
          classroomMetadataValue,
          () => dependencies.createAuthorizationError(409, "classroom_metadata_invalid")
        );

        const classroomResult = await client.query(dependencies.classroomCreateInsertSql, [
          classroomUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          teacher.uuid,
          classroomExternalKey,
          input.requestBody.name,
          input.requestBody.gradeLevel,
          input.requestBody.studentCount,
          input.requestBody.subjectFocus,
          classroomMetadataValue,
          nowIso
        ]);
        const classroom = workerClassroomFromPersistedRow({
          classroomExternalKey,
          organizationUnitId: organizationUnit?.externalKey,
          requestBody: input.requestBody,
          row: classroomResult.rows[0],
          teacherId: input.requestBody.teacherId,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "classroom.created",
          authority,
          client,
          createdAt: input.now,
          entityId: classroom.id,
          entityType: "classroom",
          metadata: classroomCreatedAuditMetadata(classroom),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return classroom;
      }
    });
  }

  async function createStudentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCreateStudentInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerStudentAccount> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "student_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "student_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "roster.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const classroomResult = await client.query(studentCreateClassroomForUpdateSql, [
          tenantUuid,
          input.requestBody.classroomId
        ]);
        const classroom = assertWorkerStudentClassroomAllowed(
          workerStudentClassroomFromRow(classroomResult.rows[0])
        );
        const organizationUnitId = resolvedWorkerStudentOrganizationUnitId({
          classroom,
          requestedOrganizationUnitId: input.requestBody.organizationUnitId
        });
        const organizationUnitResult = organizationUnitId
          ? await client.query(dependencies.organizationUnitForUpdateSql, [tenantUuid, organizationUnitId])
          : { rows: [] };
        const organizationUnit = dependencies.assertOrganizationUnitAllowed({
          organizationUnit: dependencies.organizationUnitFromRow(organizationUnitResult.rows[0]),
          requestedOrganizationUnitId: organizationUnitId
        });
        const planUsageResult = await client.query(dependencies.planUsageSql, [tenantUuid]);

        if (!planUsageResult.rows[0]) {
          throw dependencies.createAuthorizationError(503, "plan_usage_authority_missing");
        }

        const planUsage = await dependencies.planUsageFromRow(
          dependencies.operationalRecordRowFromQueryRow(planUsageResult.rows[0], "plan_usage_snapshot"),
          input.tenantExternalKey
        );

        assertWorkerStudentCapacity({
          additionalStudents: 1,
          organizationUnitId: organizationUnit?.externalKey,
          planUsage
        });

        const activeAssignmentsResult = await client.query(studentCreateActiveAssignmentsSql, [
          tenantUuid,
          input.requestBody.classroomId
        ]);
        const activeAssignments = dependencies.requiredNonNegativeInteger(
          activeAssignmentsResult.rows[0]?.active_assignments,
          "student_active_assignments"
        );
        const nowIso = input.now.toISOString();
        const studentExternalKey = generatedWorkerStudentExternalKey(input.now);
        const studentUserUuid = await dependencies.tenantExternalKeyToUuid(
          "enterprise_user",
          studentExternalKey
        );
        const studentMetadataValue = {
          activeAssignments,
          classroomId: input.requestBody.classroomId,
          gradeLevel: input.requestBody.gradeLevel,
          source: "worker.student_account"
        };

        assertNoOutboxSecretFields(
          studentMetadataValue,
          () => dependencies.createAuthorizationError(409, "student_metadata_invalid")
        );

        const studentResult = await client.query(dependencies.studentUserInsertSql, [
          studentUserUuid,
          tenantUuid,
          organizationUnit?.uuid ?? null,
          studentExternalKey,
          input.requestBody.name,
          studentMetadataValue,
          nowIso
        ]);
        const insertRolesResult = await client.query(dependencies.userRolesInsertSql, [
          tenantUuid,
          studentUserUuid,
          authority.userUuid === studentUserUuid ? null : authority.userUuid,
          nowIso,
          ["student"]
        ]);
        const persistedRoles = insertRolesResult.rows.map(dependencies.userRoleFromRow);

        if (persistedRoles.length !== 1 || persistedRoles[0] !== "student") {
          throw dependencies.createAuthorizationError(409, "student_role_not_persisted");
        }

        const classroomUpdateResult = await client.query(dependencies.studentClassroomCountUpdateSql, [
          tenantUuid,
          classroom.uuid,
          nowIso
        ]);
        const updatedClassroomRow = classroomUpdateResult.rows[0];

        if (!updatedClassroomRow || updatedClassroomRow.external_key !== classroom.externalKey) {
          throw dependencies.createAuthorizationError(409, "student_classroom_count_not_persisted");
        }

        const updatedStudentCount = dependencies.requiredNonNegativeInteger(
          updatedClassroomRow.student_count,
          "student_classroom_updated_count"
        );

        if (updatedStudentCount !== classroom.studentCount + 1) {
          throw dependencies.createAuthorizationError(409, "student_classroom_count_not_persisted");
        }

        const student = workerStudentFromPersistedRow({
          activeAssignments,
          classroomId: input.requestBody.classroomId,
          gradeLevel: input.requestBody.gradeLevel,
          organizationUnitId: organizationUnit?.externalKey,
          row: studentResult.rows[0],
          studentExternalKey,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "student.created",
          authority,
          client,
          createdAt: input.now,
          entityId: student.id,
          entityType: "student",
          metadata: studentCreatedAuditMetadata(student),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return student;
      }
    });
  }

  return {
    createClassroomInPostgres,
    createStudentInPostgres,
    createTeacherSeatInPostgres
  };
}
