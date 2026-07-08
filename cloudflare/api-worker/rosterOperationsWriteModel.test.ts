import { describe, expect, it, vi } from "vitest";
import {
  createRosterOperationsWriteModel,
  type AdminNotificationOperationalRow,
  type ImplementationChecklistOperationalRow,
  type RosterOperationsWriteModelDependencies,
  type UsageOperationalRecordRow,
  type WorkerAdminNotification,
  type WorkerImplementationChecklistItem,
  type WorkerImplementationChecklistStatusInput,
  type EnterpriseRole,
  type WorkerOrganizationPlanUsage,
  type WorkerPlanUsageSnapshot,
  type WorkerRosterImportInput,
  type WorkerRosterImportIssueStatusInput,
  type WorkerRosterSyncJob,
  type WorkerRosterSyncJobInput
} from "./rosterOperationsWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import type { QueryResultRow } from "pg";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "teacher_001";

const rosterImportIssueForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_import_issue'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const rosterImportRunForIdempotencyForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_import_run'
  AND records.payload->>'idempotencyKey' = $2
  AND records.deleted_at IS NULL
ORDER BY records.occurred_at DESC NULLS LAST, records.updated_at DESC, records.external_key DESC
LIMIT 1
FOR UPDATE OF records
`;
const rosterSyncJobForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'roster_sync_job'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const rosterSyncJobRunOrganizationUnitsSql = `
/* roster_sync_job_run_organization_units */
SELECT units.id::text AS organization_unit_uuid,
  units.external_key AS organization_unit_external_key,
  units.name,
  units.status,
  units.type
FROM enterprise_organization_units units
WHERE units.tenant_id = $1
  AND units.deleted_at IS NULL
ORDER BY
  CASE WHEN units.type = 'school' THEN 0 ELSE 1 END,
  units.name ASC,
  units.external_key ASC
FOR UPDATE
`;
const rosterSyncJobRunStaffSql = `
/* roster_sync_job_run_staff */
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.email::text AS email,
  users.name,
  users.status,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  COALESCE((
    SELECT array_agg(roles.role ORDER BY roles.role)
    FROM enterprise_user_roles roles
    WHERE roles.user_id = users.id
      AND roles.tenant_id = users.tenant_id
  ), '{}') AS roles
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'staff'
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const rosterSyncJobRunClassroomsSql = `
/* roster_sync_job_run_classrooms */
SELECT classrooms.id::text AS classroom_uuid,
  classrooms.external_key AS classroom_external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.subject_focus,
  classrooms.status,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key,
  teachers.id::text AS teacher_user_uuid,
  teachers.external_key AS teacher_external_key
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = classrooms.organization_unit_id
  AND organization_units.tenant_id = classrooms.tenant_id
  AND organization_units.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
FOR UPDATE OF classrooms
`;
const rosterSyncJobRunStudentsSql = `
/* roster_sync_job_run_students */
SELECT users.id::text AS user_uuid,
  users.external_key AS user_external_key,
  users.name,
  users.status,
  users.metadata,
  organization_units.id::text AS organization_unit_uuid,
  organization_units.external_key AS organization_unit_external_key
FROM enterprise_users users
LEFT JOIN enterprise_organization_units organization_units
  ON organization_units.id = users.organization_unit_id
  AND organization_units.tenant_id = users.tenant_id
  AND organization_units.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const rosterSyncJobRunActiveAssignmentsSql = `
/* roster_sync_job_run_active_assignments */
SELECT assignments.settings->>'classroomId' AS classroom_external_key,
  COUNT(*)::int AS active_assignments
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.status <> 'closed'
  AND assignments.settings->>'classroomId' IS NOT NULL
GROUP BY assignments.settings->>'classroomId'
`;
const adminNotificationForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'admin_notification'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const implementationChecklistItemForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version, records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'implementation_checklist_item'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const usageReportPlanUsageSql = "USAGE_REPORT_PLAN_USAGE_SQL";
const teacherSeatUserInsertSql = "TEACHER_SEAT_USER_INSERT_SQL";
const userRolesInsertSql = "USER_ROLES_INSERT_SQL";
const classroomCreateInsertSql = "CLASSROOM_CREATE_INSERT_SQL";
const studentUserInsertSql = "STUDENT_USER_INSERT_SQL";
const studentClassroomCountUpdateSql = "STUDENT_CLASSROOM_COUNT_UPDATE_SQL";

function authority(overrides: Record<string, unknown> = {}) {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["school_admin"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function emptyRosterInput(overrides: Partial<WorkerRosterSyncJobInput["samplePayload"]> = {}) {
  return {
    classrooms: [],
    students: [],
    teachers: [],
    ...overrides
  };
}

function syncJob(overrides: Partial<WorkerRosterSyncJob> = {}): WorkerRosterSyncJob {
  return {
    enabled: true,
    frequency: "manual",
    id: "sync_job_001",
    mode: "apply",
    providerName: "SIS roster import",
    samplePayload: emptyRosterInput(),
    source: "sis",
    status: "scheduled",
    tenantId: tenantExternalKey,
    updatedAt: now.toISOString(),
    ...overrides
  };
}

function syncJobRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "sync_job_001",
    payload: {
      enabled: true,
      frequency: "manual",
      id: "sync_job_001",
      mode: "apply",
      providerName: "SIS roster import",
      samplePayload: emptyRosterInput(),
      source: "sis",
      tenantId: tenantExternalKey,
      updatedAt: now.toISOString()
    },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "roster_sync_job",
    status: "scheduled",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function issueRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "issue_001",
    payload: {
      createdAt: now.toISOString(),
      id: "issue_001",
      importRunId: "import_run_001",
      issue: {
        level: "error",
        message: "Duplicate teacher email in import.",
        rowIndex: 0,
        rowType: "teacher"
      },
      status: "open",
      tenantId: tenantExternalKey
    },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "roster_import_issue",
    status: "open",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function planUsageRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "plan_usage_snapshot",
    payload: {},
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "plan_usage_snapshot",
    severity: null,
    status: null,
    title: null,
    updated_at: now.toISOString(),
    ...overrides
  };
}

function planUsageSnapshot(overrides: Partial<WorkerPlanUsageSnapshot> = {}): WorkerPlanUsageSnapshot {
  return {
    organizationUsage: [] as WorkerOrganizationPlanUsage[],
    studentLimit: 500,
    studentsUsed: 0,
    teacherSeatLimit: 50,
    teacherSeatsUsed: 0,
    ...overrides
  };
}

function notification(overrides: Partial<WorkerAdminNotification> = {}): WorkerAdminNotification {
  return {
    category: "roster_sync",
    createdAt: now.toISOString(),
    id: "notification_001",
    message: "1 warning(s) were found in SIS roster apply.",
    severity: "warning",
    status: "unread",
    tenantId: tenantExternalKey,
    title: "Roster import needs review",
    ...overrides
  };
}

function notificationRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "notification_001",
    payload: { ...notification() },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "admin_notification",
    status: "unread",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function checklistItem(overrides: Partial<WorkerImplementationChecklistItem> = {}): WorkerImplementationChecklistItem {
  return {
    category: "roster",
    description: "Import your first roster from your SIS.",
    id: "checklist_001",
    ownerRole: "school_admin",
    required: true,
    status: "not_started",
    tenantId: tenantExternalKey,
    title: "Import roster",
    ...overrides
  };
}

function checklistRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "checklist_001",
    payload: { ...checklistItem() },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "implementation_checklist_item",
    status: "not_started",
    updated_at: now.toISOString(),
    ...overrides
  };
}

function organizationUnitRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Northview High",
    organization_unit_external_key: "ou_001",
    organization_unit_uuid: "44444444-4444-4444-4444-444444444444",
    status: "active",
    type: "school",
    ...overrides
  };
}

type FakeClientOptions = {
  checklistRow?: Record<string, unknown> | null;
  issueRow?: Record<string, unknown> | null;
  notificationRow?: Record<string, unknown> | null;
  organizationUnitRows?: Record<string, unknown>[];
  planUsageRow?: Record<string, unknown> | null;
  replayRunRow?: Record<string, unknown> | null;
  syncJobRow?: Record<string, unknown> | null;
  throwOn?: {
    activeAssignmentQuery?: boolean;
    classroomQuery?: boolean;
    organizationUnitQuery?: boolean;
    planUsageQuery?: boolean;
    staffQuery?: boolean;
    studentQuery?: boolean;
    syncJobQuery?: boolean;
  };
};

function createFakeClient(options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      queries.push({ text, values });

      if (text === "BEGIN" || text === "BEGIN ISOLATION LEVEL SERIALIZABLE" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === rosterImportIssueForStatusForUpdateSql) {
        return { rows: options.issueRow === undefined ? [issueRow()] : options.issueRow ? [options.issueRow] : [] };
      }

      if (text === rosterSyncJobForUpdateSql) {
        if (options.throwOn?.syncJobQuery) {
          throw new Error("sync_job_query_failed");
        }

        return { rows: options.syncJobRow === undefined ? [syncJobRow()] : options.syncJobRow ? [options.syncJobRow] : [] };
      }

      if (text === rosterImportRunForIdempotencyForUpdateSql) {
        return { rows: options.replayRunRow ? [options.replayRunRow] : [] };
      }

      if (text === rosterSyncJobRunOrganizationUnitsSql) {
        if (options.throwOn?.organizationUnitQuery) {
          throw new Error("organization_unit_query_failed");
        }

        return { rows: options.organizationUnitRows ?? [organizationUnitRow()] };
      }

      if (text === rosterSyncJobRunStaffSql) {
        if (options.throwOn?.staffQuery) {
          throw new Error("staff_query_failed");
        }

        return { rows: [] };
      }

      if (text === rosterSyncJobRunClassroomsSql) {
        if (options.throwOn?.classroomQuery) {
          throw new Error("classroom_query_failed");
        }

        return { rows: [] };
      }

      if (text === rosterSyncJobRunStudentsSql) {
        if (options.throwOn?.studentQuery) {
          throw new Error("student_query_failed");
        }

        return { rows: [] };
      }

      if (text === rosterSyncJobRunActiveAssignmentsSql) {
        if (options.throwOn?.activeAssignmentQuery) {
          throw new Error("active_assignment_query_failed");
        }

        return { rows: [] };
      }

      if (text === usageReportPlanUsageSql) {
        if (options.throwOn?.planUsageQuery) {
          throw new Error("plan_usage_query_failed");
        }

        return { rows: options.planUsageRow === undefined ? [planUsageRow()] : options.planUsageRow ? [options.planUsageRow] : [] };
      }

      if (text === adminNotificationForStatusForUpdateSql) {
        return { rows: options.notificationRow === undefined ? [notificationRow()] : options.notificationRow ? [options.notificationRow] : [] };
      }

      if (text === implementationChecklistItemForStatusForUpdateSql) {
        return { rows: options.checklistRow === undefined ? [checklistRow()] : options.checklistRow ? [options.checklistRow] : [] };
      }

      if (text === teacherSeatUserInsertSql) {
        return { rows: [{ external_key: values?.[3] }] };
      }

      if (text === classroomCreateInsertSql) {
        return { rows: [{ external_key: values?.[4], student_count: values?.[7] ?? 0 }] };
      }

      if (text === studentUserInsertSql) {
        return { rows: [{ external_key: values?.[3] }] };
      }

      if (text === userRolesInsertSql) {
        const roles = (values?.[4] as string[] | undefined) ?? [];
        return { rows: roles.map((role) => ({ role })) };
      }

      if (text === studentClassroomCountUpdateSql) {
        return { rows: [{ external_key: values?.[1] }] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<RosterOperationsWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const adminNotificationFromOperationalRow = vi.fn(
    async (input: { row: AdminNotificationOperationalRow; tenantExternalKey: string }) =>
      notification({ id: (input.row.external_key as string) ?? "notification_001" })
  );
  const applyWorkerImplementationChecklistStatusUpdate = vi.fn(
    (input: { item: WorkerImplementationChecklistItem; now: string; request: WorkerImplementationChecklistStatusInput }) => ({
      ...input.item,
      status: input.request.status,
      updatedAt: input.now
    })
  );
  const implementationChecklistItemFromOperationalRow = vi.fn(
    async (input: { row: ImplementationChecklistOperationalRow; tenantExternalKey: string }) =>
      checklistItem({ id: (input.row.external_key as string) ?? "checklist_001" })
  );
  const implementationChecklistAuditMetadata = vi.fn(() => ({}));
  const workerAdminNotificationRecordWrite = vi.fn((input: { notification: WorkerAdminNotification; occurredAt: string }) => ({
    externalKey: input.notification.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: { ...input.notification },
    recordType: "admin_notification"
  }));
  const workerImplementationChecklistRecordWrite = vi.fn(
    (input: { item: WorkerImplementationChecklistItem; occurredAt: string }) => ({
      externalKey: input.item.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: { ...input.item },
      recordType: "implementation_checklist_item"
    })
  );
  const userRoleFromRow = vi.fn((row: QueryResultRow) => ((row.role as string) ?? "teacher") as EnterpriseRole);
  const requiredNonNegativeInteger = vi.fn((value: unknown) => Number(value) || 0);
  const planUsageFromRow = vi.fn(async () => planUsageSnapshot());
  const usageOperationalRecordRowFromQueryRow = vi.fn(
    (row: Record<string, unknown>) => row as unknown as UsageOperationalRecordRow
  );
  const nextWorkerRosterSyncRunAt = vi.fn(() => "2024-01-02T00:00:00.000Z");
  const assertOperationalRecordPayloadDigest = vi.fn(async () => undefined);
  const canonicalWorkerJson = vi.fn((value: unknown) => JSON.stringify(value));
  const rosterSyncPayload = vi.fn((value: unknown) => (value ?? emptyRosterInput()) as WorkerRosterSyncJobInput["samplePayload"]);
  const assertRosterSyncPayloadAllowed = vi.fn(() => undefined);

  const dependencies: RosterOperationsWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertOperationalRecordPayloadDigest,
    assertRosterSyncPayloadAllowed,
    authorizeWorkerSessionForRoute,
    adminNotificationFromOperationalRow,
    applyWorkerImplementationChecklistStatusUpdate,
    canonicalWorkerJson,
    classroomCreateInsertSql,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    implementationChecklistAuditMetadata,
    implementationChecklistItemFromOperationalRow,
    nextWorkerRosterSyncRunAt,
    planUsageFromRow,
    requiredNonNegativeInteger,
    requiredSessionProof: () => "session_proof_001",
    rosterSyncPayload,
    serviceName: "roster-operations-write-model-test",
    studentClassroomCountUpdateSql,
    studentUserInsertSql,
    teacherSeatUserInsertSql,
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    usageOperationalRecordRowFromQueryRow,
    usageReportPlanUsageSql,
    userRoleFromRow,
    userRolesInsertSql,
    workerAdminNotificationRecordWrite,
    workerImplementationChecklistRecordWrite,
    ...overrides
  };

  return dependencies as RosterOperationsWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    adminNotificationFromOperationalRow: typeof adminNotificationFromOperationalRow;
    applyWorkerImplementationChecklistStatusUpdate: typeof applyWorkerImplementationChecklistStatusUpdate;
    implementationChecklistItemFromOperationalRow: typeof implementationChecklistItemFromOperationalRow;
    planUsageFromRow: typeof planUsageFromRow;
    upsertOperationalRecord: typeof upsertOperationalRecord;
    workerAdminNotificationRecordWrite: typeof workerAdminNotificationRecordWrite;
    workerImplementationChecklistRecordWrite: typeof workerImplementationChecklistRecordWrite;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/roster", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function createSequenceTracker() {
  const sequence: string[] = [];

  return {
    sequence,
    mark(label: string) {
      sequence.push(label);
    }
  };
}

function failOnNthMatchingQuery(
  client: PostgresClientLike & { queries: QueryCall[] },
  matchText: string,
  occurrence: number,
  error: Error
): PostgresClientLike & { queries: QueryCall[] } {
  let seen = 0;

  return {
    ...client,
    async query(text: string, values?: readonly unknown[]) {
      if (text === matchText) {
        seen += 1;

        if (seen === occurrence) {
          client.queries.push({ text, values });
          throw error;
        }
      }

      return client.query(text, values);
    }
  };
}

function fullRosterPayload() {
  return {
    classrooms: [
      { gradeLevel: "5", name: "Ms. Ada Class", studentCount: 0, subjectFocus: [], teacherEmail: "ada@northview.edu" }
    ],
    students: [{ classroomName: "Ms. Ada Class", gradeLevel: "5", name: "Sam Student" }],
    teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }]
  };
}

function fixedUuidHarnessOverrides() {
  return {
    tenantExternalKeyToUuid: vi.fn(async (scope: string, externalKey?: string) =>
      scope === "enterprise_tenant" ? tenantUuid : externalKey ?? tenantUuid
    )
  };
}

describe("updateRosterImportIssueStatusInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateRosterImportIssueStatusInPostgres(
      baseInput({
        createPostgresClient: () => client,
        issueId: "issue_001",
        requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
      })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateRosterImportIssueStatusInPostgres(
      baseInput({
        createPostgresClient: () => client,
        issueId: "issue_001",
        requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
      })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage" })
    );
  });

  it("resolves the issue, upserts the record, and appends one audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.updateRosterImportIssueStatusInPostgres(
      baseInput({
        createPostgresClient: () => client,
        issueId: "issue_001",
        requestBody: { resolutionNote: "Fixed the CSV.", status: "resolved" } as WorkerRosterImportIssueStatusInput
      })
    );

    expect(result.status).toBe("resolved");
    expect(result.resolutionNote).toBe("Fixed the CSV.");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "roster.import_issue.updated" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with roster_import_issue_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ issueRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_missing",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "roster_import_issue_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant issue ids resolve to roster_import_issue_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ issueRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_from_other_tenant",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput,
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "roster_import_issue_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "issue_from_other_tenant"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateRosterImportIssueStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          issueId: "issue_001",
          requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
        })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 40)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.updateRosterImportIssueStatusInPostgres(
      baseInput({
        createPostgresClient: () => trackedClient,
        issueId: "issue_001",
        requestBody: { status: "resolved" } as WorkerRosterImportIssueStatusInput
      })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, t",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.re",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("updateAdminNotificationStatusInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateAdminNotificationStatusInPostgres(
      baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateAdminNotificationStatusInPostgres(
      baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage" })
    );
  });

  it("updates the notification status, upserts the record, and appends one audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.updateAdminNotificationStatusInPostgres(
      baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "resolved" })
    );

    expect(harness.adminNotificationFromOperationalRow).toHaveBeenCalledTimes(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.workerAdminNotificationRecordWrite).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin.notification.updated" })
    );
    expect(result.status).toBe("resolved");
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with admin_notification_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ notificationRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_missing", status: "read" })
      )
    ).rejects.toMatchObject({ status: 404, code: "admin_notification_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant notification ids resolve to admin_notification_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ notificationRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({
          createPostgresClient: () => client,
          notificationId: "notification_from_other_tenant",
          status: "read",
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "admin_notification_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "notification_from_other_tenant"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          notificationId: "notification_001",
          status: "read"
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when adminNotificationFromOperationalRow throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      adminNotificationFromOperationalRow: vi.fn(async () => {
        throw new Error("notification_mapping_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toThrow("notification_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateAdminNotificationStatusInPostgres(
        baseInput({ createPostgresClient: () => client, notificationId: "notification_001", status: "read" })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 40)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      adminNotificationFromOperationalRow: vi.fn(async () => {
        tracker.mark("adminNotificationFromOperationalRow");
        return notification();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      workerAdminNotificationRecordWrite: vi.fn((input: { notification: WorkerAdminNotification; occurredAt: string }) => {
        tracker.mark("workerAdminNotificationRecordWrite");
        return {
          externalKey: input.notification.id,
          occurredAt: input.occurredAt,
          orderIndex: 0,
          payload: {},
          recordType: "admin_notification"
        };
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.updateAdminNotificationStatusInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, notificationId: "notification_001", status: "read" })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, t",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.re",
      "adminNotificationFromOperationalRow",
      "workerAdminNotificationRecordWrite",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("updateImplementationChecklistItemInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateImplementationChecklistItemInPostgres(
      baseInput({
        createPostgresClient: () => client,
        itemId: "checklist_001",
        requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
      })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with implementation.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.updateImplementationChecklistItemInPostgres(
      baseInput({
        createPostgresClient: () => client,
        itemId: "checklist_001",
        requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
      })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
  });

  it("updates the checklist item, upserts the record, and appends one audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.updateImplementationChecklistItemInPostgres(
      baseInput({
        createPostgresClient: () => client,
        itemId: "checklist_001",
        requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
      })
    );

    expect(harness.implementationChecklistItemFromOperationalRow).toHaveBeenCalledTimes(1);
    expect(harness.applyWorkerImplementationChecklistStatusUpdate).toHaveBeenCalledTimes(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.workerImplementationChecklistRecordWrite).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "implementation.step.updated" })
    );
    expect(result.status).toBe("completed");
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with implementation_checklist_item_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ checklistRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_missing",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "implementation_checklist_item_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant item ids resolve to implementation_checklist_item_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ checklistRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_from_other_tenant",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput,
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "implementation_checklist_item_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "checklist_from_other_tenant"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when implementationChecklistItemFromOperationalRow throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      implementationChecklistItemFromOperationalRow: vi.fn(async () => {
        throw new Error("checklist_mapping_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("checklist_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when applyWorkerImplementationChecklistStatusUpdate throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      applyWorkerImplementationChecklistStatusUpdate: vi.fn(() => {
        throw new Error("checklist_apply_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("checklist_apply_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when implementationChecklistAuditMetadata throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      implementationChecklistAuditMetadata: vi.fn(() => {
        throw new Error("checklist_audit_metadata_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("checklist_audit_metadata_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.updateImplementationChecklistItemInPostgres(
        baseInput({
          createPostgresClient: () => client,
          itemId: "checklist_001",
          requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
        })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 40)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      implementationChecklistItemFromOperationalRow: vi.fn(async () => {
        tracker.mark("implementationChecklistItemFromOperationalRow");
        return checklistItem();
      }),
      applyWorkerImplementationChecklistStatusUpdate: vi.fn((input: { item: WorkerImplementationChecklistItem; now: string; request: WorkerImplementationChecklistStatusInput }) => {
        tracker.mark("applyWorkerImplementationChecklistStatusUpdate");
        return { ...input.item, status: input.request.status };
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      workerImplementationChecklistRecordWrite: vi.fn((input: { item: WorkerImplementationChecklistItem; occurredAt: string }) => {
        tracker.mark("workerImplementationChecklistRecordWrite");
        return {
          externalKey: input.item.id,
          occurredAt: input.occurredAt,
          orderIndex: 0,
          payload: {},
          recordType: "implementation_checklist_item"
        };
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      }),
      implementationChecklistAuditMetadata: vi.fn(() => {
        tracker.mark("implementationChecklistAuditMetadata");
        return {};
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.updateImplementationChecklistItemInPostgres(
      baseInput({
        createPostgresClient: () => trackedClient,
        itemId: "checklist_001",
        requestBody: { status: "completed" } as WorkerImplementationChecklistStatusInput
      })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, t",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.re",
      "implementationChecklistItemFromOperationalRow",
      "applyWorkerImplementationChecklistStatusUpdate",
      "workerImplementationChecklistRecordWrite",
      "upsertOperationalRecord",
      "implementationChecklistAuditMetadata",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("upsertRosterSyncJobInPostgres", () => {
  function syncJobInput(overrides: Partial<WorkerRosterSyncJobInput> = {}): WorkerRosterSyncJobInput {
    return {
      enabled: true,
      frequency: "manual",
      mode: "apply",
      providerName: "SIS roster import",
      samplePayload: emptyRosterInput(),
      source: "sis",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.upsertRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.upsertRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage" })
    );
  });

  it("creates a new job (no id) without querying for an existing job", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.upsertRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
    );

    expect(result.status).toBe("scheduled");
    expect(result.id).toMatch(/^sync_sis_[0-9a-f]{32}$/);
    expect(client.queries.map((query) => query.text)).not.toContain(rosterSyncJobForUpdateSql);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "roster.sync.scheduled" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("updates an existing job when an id is provided and found", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.upsertRosterSyncJobInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: syncJobInput({ id: "sync_job_001", providerName: "Updated provider" })
      })
    );

    expect(result.id).toBe("sync_job_001");
    expect(result.providerName).toBe("Updated provider");
    expect(client.queries.map((query) => query.text)).toContain(rosterSyncJobForUpdateSql);
  });

  it("rejects with roster_sync_job_not_found when an id is provided but no row exists, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: syncJobInput({ id: "sync_job_missing" })
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "roster_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: syncJobInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the sync-job lookup query fails", async () => {
    const client = createFakeClient({ throwOn: { syncJobQuery: true } });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput({ id: "sync_job_001" }) })
      )
    ).rejects.toThrow("sync_job_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.upsertRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: syncJobInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order (update path)", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 40)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.upsertRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: syncJobInput({ id: "sync_job_001" }) })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.tenant_id', $1, t",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.re",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("runRosterSyncJobInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage" })
    );
  });

  it("runs a sync job with an empty sample payload (nothing to create) and returns validated status for dry_run mode", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: {
          enabled: true,
          frequency: "manual",
          id: "sync_job_001",
          mode: "dry_run",
          providerName: "SIS roster import",
          samplePayload: emptyRosterInput(),
          source: "sis",
          tenantId: tenantExternalKey,
          updatedAt: now.toISOString()
        }
      })
    });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
    );

    expect(result.importRun.status).toBe("validated");
    expect(result.importRun.summary.teachersToCreate).toBe(0);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ action: "roster.import.validated" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ action: "roster.sync.run" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("creates a teacher, classroom, and student when the sample payload has apply-mode rows", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: {
          enabled: true,
          frequency: "manual",
          id: "sync_job_001",
          mode: "apply",
          providerName: "SIS roster import",
          samplePayload: {
            classrooms: [
              { gradeLevel: "5", name: "Ms. Ada Class", studentCount: 0, subjectFocus: [], teacherEmail: "ada@northview.edu" }
            ],
            students: [
              { classroomName: "Ms. Ada Class", gradeLevel: "5", name: "Sam Student" }
            ],
            teachers: [
              { email: "ada@northview.edu", name: "Ada Lovelace" }
            ]
          },
          source: "sis",
          tenantId: tenantExternalKey,
          updatedAt: now.toISOString()
        }
      })
    });
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async (scope: string, externalKey?: string) =>
        scope === "enterprise_tenant" ? tenantUuid : externalKey ?? tenantUuid
      )
    });
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
    );

    expect(result.importRun.status).toBe("applied");
    expect(result.importRun.summary.teachersToCreate).toBe(1);
    expect(result.importRun.summary.classroomsToCreate).toBe(1);
    expect(result.importRun.summary.studentsToCreate).toBe(1);
    expect(client.queries.map((query) => query.text)).toContain(teacherSeatUserInsertSql);
    expect(client.queries.map((query) => query.text)).toContain(classroomCreateInsertSql);
    expect(client.queries.map((query) => query.text)).toContain(studentUserInsertSql);
    expect(client.queries.map((query) => query.text).filter((text) => text === userRolesInsertSql)).toHaveLength(2);
  });

  it("rejects with roster_sync_job_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_missing" })
      )
    ).rejects.toMatchObject({ status: 404, code: "roster_sync_job_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with roster_sync_job_paused when the job is disabled, and rolls back", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({ payload: { ...syncJob(), enabled: false } })
    });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toMatchObject({ status: 409, code: "roster_sync_job_paused" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with plan_usage_authority_missing when no plan usage row is returned, and rolls back", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toMatchObject({ status: 503, code: "plan_usage_authority_missing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant job ids resolve to roster_sync_job_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ syncJobRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({
          createPostgresClient: () => client,
          jobId: "sync_job_from_other_tenant",
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "roster_sync_job_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "sync_job_from_other_tenant"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          jobId: "sync_job_001"
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    ["organization unit", "organizationUnitQuery"],
    ["staff", "staffQuery"],
    ["classroom", "classroomQuery"],
    ["student", "studentQuery"],
    ["active assignment", "activeAssignmentQuery"],
    ["plan usage", "planUsageQuery"]
  ] as const)("rolls back when the %s query fails", async (_label, throwOnKey) => {
    const client = createFakeClient({ throwOn: { [throwOnKey]: true } });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow(`${throwOnKey.replace("Query", "")}_query_failed`.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase());
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when planUsageFromRow throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      planUsageFromRow: vi.fn(async () => {
        throw new Error("plan_usage_mapping_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("plan_usage_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when a teacher insert throws", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: {
          ...syncJob(),
          samplePayload: {
            classrooms: [],
            students: [],
            teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }]
          }
        }
      })
    });
    const harness = createHarness({
      requiredNonNegativeInteger: vi.fn((value: unknown) => Number(value) || 0)
    });
    const brokenClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        if (text === teacherSeatUserInsertSql) {
          client.queries.push({ text, values });
          throw new Error("teacher_insert_failed");
        }

        return client.query(text, values);
      }
    };
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("teacher_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    [1, "import run write"],
    [2, "sync run write"],
    [3, "job write"]
  ] as const)("rolls back when the call #%i operational record upsert (%s) throws", async (callNumber, _label) => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      upsertOperationalRecord.mockImplementationOnce(async () => undefined);
    }
    upsertOperationalRecord.mockImplementationOnce(async () => {
      throw new Error(`upsert_operational_record_call_${callNumber}_failed`);
    });

    const harness = createHarness({ upsertOperationalRecord });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow(`upsert_operational_record_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(callNumber);
  });

  it.each([
    [1, "roster.import.* audit"],
    [2, "roster.sync.run audit"]
  ] as const)("rolls back when the call #%i appendAuditLogEntry (%s) throws", async (callNumber, _label) => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      appendAuditLogEntry.mockImplementationOnce(async () => undefined);
    }
    appendAuditLogEntry.mockImplementationOnce(async () => {
      throw new Error(`append_audit_log_call_${callNumber}_failed`);
    });

    const harness = createHarness({ appendAuditLogEntry });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow(`append_audit_log_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(appendAuditLogEntry).toHaveBeenCalledTimes(callNumber);
  });

  it("rolls back when the teacher-roles insert throws (bulk creation loop)", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: {
          ...syncJob(),
          samplePayload: { classrooms: [], students: [], teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }] }
        }
      })
    });
    const brokenClient = failOnNthMatchingQuery(client, userRolesInsertSql, 1, new Error("teacher_roles_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("teacher_roles_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom insert throws (bulk creation loop)", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: { ...syncJob(), samplePayload: fullRosterPayload() }
      })
    });
    const brokenClient = failOnNthMatchingQuery(client, classroomCreateInsertSql, 1, new Error("classroom_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("classroom_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the student insert throws (bulk creation loop)", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: { ...syncJob(), samplePayload: fullRosterPayload() }
      })
    });
    const brokenClient = failOnNthMatchingQuery(client, studentUserInsertSql, 1, new Error("student_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("student_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the student-roles insert throws (bulk creation loop, second userRolesInsertSql call site)", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: { ...syncJob(), samplePayload: fullRosterPayload() }
      })
    });
    const brokenClient = failOnNthMatchingQuery(client, userRolesInsertSql, 2, new Error("student_roles_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("student_roles_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries.filter((query) => query.text === userRolesInsertSql)).toHaveLength(2);
  });

  it("rolls back when the student classroom-count update throws (bulk creation loop)", async () => {
    const client = createFakeClient({
      syncJobRow: syncJobRow({
        payload: { ...syncJob(), samplePayload: fullRosterPayload() }
      })
    });
    const brokenClient = failOnNthMatchingQuery(
      client,
      studentClassroomCountUpdateSql,
      1,
      new Error("student_classroom_count_update_failed")
    );
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("student_classroom_count_update_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterSyncJobInPostgres(
        baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => client, jobId: "sync_job_001" })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order (empty payload)", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 45)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      planUsageFromRow: vi.fn(async () => {
        tracker.mark("planUsageFromRow");
        return planUsageSnapshot();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterSyncJobInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, jobId: "sync_job_001" })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN ISOLATION LEVEL SERIALIZABLE",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "authorizeWorkerSessionForRoute",
      "query:\nSELECT records.external_key, records.record_",
      "query:\n/* roster_sync_job_run_organization_units */",
      "query:\n/* roster_sync_job_run_staff */\nSELECT users",
      "query:\n/* roster_sync_job_run_classrooms */\nSELECT ",
      "query:\n/* roster_sync_job_run_students */\nSELECT us",
      "query:\n/* roster_sync_job_run_active_assignments */",
      "query:USAGE_REPORT_PLAN_USAGE_SQL",
      "planUsageFromRow",
      "upsertOperationalRecord",
      "upsertOperationalRecord",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("runRosterImportInPostgres", () => {
  function importInput(overrides: Partial<WorkerRosterImportInput> = {}): WorkerRosterImportInput {
    return {
      classrooms: [],
      mode: "apply",
      source: "sis",
      students: [],
      teachers: [],
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterImportInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: importInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterImportInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: importInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage" })
    );
  });

  it("uses BEGIN ISOLATION LEVEL SERIALIZABLE for the transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterImportInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: importInput() })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
  });

  it("imports an empty payload and appends one roster.import audit entry", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterImportInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: importInput({ mode: "dry_run" }) })
    );

    expect(result.status).toBe("validated");
    expect(result.summary.teachersToCreate).toBe(0);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "roster.import.validated" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("creates a teacher, classroom, and student when the payload has apply-mode rows", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async (scope: string, externalKey?: string) =>
        scope === "enterprise_tenant" ? tenantUuid : externalKey ?? tenantUuid
      )
    });
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterImportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: importInput({
          classrooms: [
            { gradeLevel: "5", name: "Ms. Ada Class", studentCount: 0, subjectFocus: [], teacherEmail: "ada@northview.edu" }
          ],
          students: [{ classroomName: "Ms. Ada Class", gradeLevel: "5", name: "Sam Student" }],
          teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }]
        })
      })
    );

    expect(result.status).toBe("applied");
    expect(client.queries.map((query) => query.text)).toContain(teacherSeatUserInsertSql);
    expect(client.queries.map((query) => query.text)).toContain(classroomCreateInsertSql);
    expect(client.queries.map((query) => query.text)).toContain(studentUserInsertSql);
  });

  it("rejects with plan_usage_authority_missing when no plan usage row is returned, and rolls back", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toMatchObject({ status: 503, code: "plan_usage_authority_missing" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("short-circuits on idempotent replay when the payload hash matches, without querying roster/plan-usage state", async () => {
    const existingRun = {
      appliedAt: now.toISOString(),
      createdAt: now.toISOString(),
      id: "import_run_existing",
      issues: [],
      mode: "apply" as const,
      payloadHash: "sha256:0deeb8fa1dbbee4c0dbe7f5e3c9183940139f26d22797ee8ab07c00557a4c2ff",
      requestedById: userExternalKey,
      requestedByName: "Ada Lovelace",
      source: "sis" as const,
      status: "applied" as const,
      summary: {
        classroomsSkipped: 0,
        classroomsToCreate: 0,
        conflicts: 0,
        errors: 0,
        studentsSkipped: 0,
        studentsToCreate: 0,
        teachersSkipped: 0,
        teachersToCreate: 0,
        warnings: 0
      },
      tenantId: tenantExternalKey
    };
    const client = createFakeClient({
      replayRunRow: {
        external_key: "import_run_existing",
        payload: existingRun,
        payload_integrity_version: "v1",
        payload_sha256: "digest",
        record_type: "roster_import_run",
        status: "applied",
        updated_at: now.toISOString()
      }
    });
    const harness = createHarness({
      canonicalWorkerJson: vi.fn(() => "canonical"),
      workerAdminNotificationRecordWrite: vi.fn(() => {
        throw new Error("should not build a notification on idempotent replay");
      })
    });
    // sha256Hex is a real import; make the hash line up with the existing run's payloadHash.
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterImportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: importInput({ idempotencyKey: "idem-key-00000001" })
      })
    );

    expect(result.idempotentReplayOf).toBe("import_run_existing");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "roster.import.idempotent_replay" })
    );
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(client.queries.map((query) => query.text)).not.toContain(rosterSyncJobRunOrganizationUnitsSql);
    expect(client.queries.map((query) => query.text)).not.toContain(usageReportPlanUsageSql);
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("short-circuits on idempotent replay and preserves a non-empty issues/summary payload verbatim", async () => {
    const existingRun = {
      appliedAt: undefined,
      createdAt: now.toISOString(),
      id: "import_run_existing_blocked",
      issues: [
        { field: "email", level: "error" as const, message: "Duplicate teacher email in import.", rowIndex: 1, rowType: "teacher" as const },
        { level: "warning" as const, message: "Classroom already exists and will be skipped.", rowIndex: 0, rowType: "classroom" as const }
      ],
      mode: "apply" as const,
      payloadHash: "sha256:0deeb8fa1dbbee4c0dbe7f5e3c9183940139f26d22797ee8ab07c00557a4c2ff",
      requestedById: userExternalKey,
      requestedByName: "Ada Lovelace",
      source: "sis" as const,
      status: "blocked" as const,
      summary: {
        classroomsSkipped: 1,
        classroomsToCreate: 0,
        conflicts: 2,
        errors: 1,
        studentsSkipped: 0,
        studentsToCreate: 0,
        teachersSkipped: 1,
        teachersToCreate: 0,
        warnings: 1
      },
      tenantId: tenantExternalKey
    };
    const client = createFakeClient({
      replayRunRow: {
        external_key: "import_run_existing_blocked",
        payload: existingRun,
        payload_integrity_version: "v1",
        payload_sha256: "digest",
        record_type: "roster_import_run",
        status: "blocked",
        updated_at: now.toISOString()
      }
    });
    const harness = createHarness({ canonicalWorkerJson: vi.fn(() => "canonical") });
    const model = createRosterOperationsWriteModel(harness);

    const result = await model.runRosterImportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: importInput({ idempotencyKey: "idem-key-00000005" })
      })
    );

    expect(result.idempotentReplayOf).toBe("import_run_existing_blocked");
    expect(result.status).toBe("blocked");
    expect(result.issues).toEqual(existingRun.issues);
    expect(result.summary).toEqual(existingRun.summary);
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("rejects with roster_import_idempotency_key_conflict when the existing run's payload hash differs", async () => {
    const existingRun = {
      appliedAt: now.toISOString(),
      createdAt: now.toISOString(),
      id: "import_run_existing",
      issues: [],
      mode: "apply" as const,
      payloadHash: "sha256:a-completely-different-hash",
      requestedById: userExternalKey,
      requestedByName: "Ada Lovelace",
      source: "sis" as const,
      status: "applied" as const,
      summary: {
        classroomsSkipped: 0,
        classroomsToCreate: 0,
        conflicts: 0,
        errors: 0,
        studentsSkipped: 0,
        studentsToCreate: 0,
        teachersSkipped: 0,
        teachersToCreate: 0,
        warnings: 0
      },
      tenantId: tenantExternalKey
    };
    const client = createFakeClient({
      replayRunRow: {
        external_key: "import_run_existing",
        payload: existingRun,
        payload_integrity_version: "v1",
        payload_sha256: "digest",
        record_type: "roster_import_run",
        status: "applied",
        updated_at: now.toISOString()
      }
    });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: importInput({ idempotencyKey: "idem-key-00000002" })
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "roster_import_idempotency_key_conflict" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("cross-tenant idempotency keys never see another tenant's replay run because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ replayRunRow: null });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterImportInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: importInput({ idempotencyKey: "idem-key-00000003" }),
        tenantExternalKey: "tenant_other"
      })
    );

    expect(client.queries[2]?.values).toEqual([tenantUuid, "idem-key-00000003"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: importInput()
        })
      )
    ).rejects.toSatisfy((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return !message.includes("super-secret-password");
    });
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    ["organization unit", "organizationUnitQuery"],
    ["staff", "staffQuery"],
    ["classroom", "classroomQuery"],
    ["student", "studentQuery"],
    ["active assignment", "activeAssignmentQuery"],
    ["plan usage", "planUsageQuery"]
  ] as const)("rolls back when the %s query fails", async (_label, throwOnKey) => {
    const client = createFakeClient({ throwOn: { [throwOnKey]: true } });
    const harness = createHarness();
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when planUsageFromRow throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      planUsageFromRow: vi.fn(async () => {
        throw new Error("plan_usage_mapping_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow("plan_usage_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when canonicalWorkerJson throws while hashing the payload", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      canonicalWorkerJson: vi.fn(() => {
        throw new Error("canonical_json_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow("canonical_json_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the sole operational record upsert throws (empty payload, single call site)", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it.each([
    [1, "import run write"],
    [2, "issue write"],
    [3, "notification write"]
  ] as const)("rolls back when the call #%i operational record upsert (%s) throws (blocked import with an issue)", async (callNumber, _label) => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);

    for (let call = 1; call < callNumber; call += 1) {
      upsertOperationalRecord.mockImplementationOnce(async () => undefined);
    }
    upsertOperationalRecord.mockImplementationOnce(async () => {
      throw new Error(`upsert_operational_record_call_${callNumber}_failed`);
    });

    const harness = createHarness({ upsertOperationalRecord });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: importInput({
            teachers: [
              { email: "ada@northview.edu", name: "Ada Lovelace" },
              { email: "ada@northview.edu", name: "Ada Duplicate" }
            ]
          })
        })
      )
    ).rejects.toThrow(`upsert_operational_record_call_${callNumber}_failed`);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(upsertOperationalRecord).toHaveBeenCalledTimes(callNumber);
  });

  it("rolls back when appendAuditLogEntry throws (normal import audit path)", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws (idempotent replay audit path)", async () => {
    const existingRun = {
      appliedAt: now.toISOString(),
      createdAt: now.toISOString(),
      id: "import_run_existing",
      issues: [],
      mode: "apply" as const,
      payloadHash: "sha256:0deeb8fa1dbbee4c0dbe7f5e3c9183940139f26d22797ee8ab07c00557a4c2ff",
      requestedById: userExternalKey,
      requestedByName: "Ada Lovelace",
      source: "sis" as const,
      status: "applied" as const,
      summary: {
        classroomsSkipped: 0,
        classroomsToCreate: 0,
        conflicts: 0,
        errors: 0,
        studentsSkipped: 0,
        studentsToCreate: 0,
        teachersSkipped: 0,
        teachersToCreate: 0,
        warnings: 0
      },
      tenantId: tenantExternalKey
    };
    const client = createFakeClient({
      replayRunRow: {
        external_key: "import_run_existing",
        payload: existingRun,
        payload_integrity_version: "v1",
        payload_sha256: "digest",
        record_type: "roster_import_run",
        status: "applied",
        updated_at: now.toISOString()
      }
    });
    const harness = createHarness({
      canonicalWorkerJson: vi.fn(() => "canonical"),
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_replay_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: importInput({ idempotencyKey: "idem-key-00000004" })
        })
      )
    ).rejects.toThrow("append_audit_log_replay_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the teacher insert throws (bulk creation loop, shared writeWorkerRosterImportedEntities)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(client, teacherSeatUserInsertSql, 1, new Error("import_teacher_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          createPostgresClient: () => brokenClient,
          requestBody: importInput({ teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }] })
        })
      )
    ).rejects.toThrow("import_teacher_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the teacher-roles insert throws (bulk creation loop, shared writeWorkerRosterImportedEntities)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(client, userRolesInsertSql, 1, new Error("import_teacher_roles_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({
          createPostgresClient: () => brokenClient,
          requestBody: importInput({ teachers: [{ email: "ada@northview.edu", name: "Ada Lovelace" }] })
        })
      )
    ).rejects.toThrow("import_teacher_roles_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom insert throws (bulk creation loop, shared writeWorkerRosterImportedEntities)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(client, classroomCreateInsertSql, 1, new Error("import_classroom_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: importInput(fullRosterPayload()) })
      )
    ).rejects.toThrow("import_classroom_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the student insert throws (bulk creation loop, shared writeWorkerRosterImportedEntities)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(client, studentUserInsertSql, 1, new Error("import_student_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: importInput(fullRosterPayload()) })
      )
    ).rejects.toThrow("import_student_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the student-roles insert throws (bulk creation loop, second userRolesInsertSql call site)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(client, userRolesInsertSql, 2, new Error("import_student_roles_insert_failed"));
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: importInput(fullRosterPayload()) })
      )
    ).rejects.toThrow("import_student_roles_insert_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries.filter((query) => query.text === userRolesInsertSql)).toHaveLength(2);
  });

  it("rolls back when the student classroom-count update throws (bulk creation loop, shared writeWorkerRosterImportedEntities)", async () => {
    const client = createFakeClient();
    const brokenClient = failOnNthMatchingQuery(
      client,
      studentClassroomCountUpdateSql,
      1,
      new Error("import_student_classroom_count_update_failed")
    );
    const harness = createHarness(fixedUuidHarnessOverrides());
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => brokenClient, requestBody: importInput(fullRosterPayload()) })
      )
    ).rejects.toThrow("import_student_classroom_count_update_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toThrow("tenant_lookup_failed");
    expect(client.queries).toHaveLength(0);
  });

  it("propagates requiredSessionProof failures before opening a transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      requiredSessionProof: vi.fn(() => {
        throw new TestAuthorizationError(401, "session_proof_missing");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await expect(
      model.runRosterImportInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: importInput() })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order (empty payload)", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 45)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      planUsageFromRow: vi.fn(async () => {
        tracker.mark("planUsageFromRow");
        return planUsageSnapshot();
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createRosterOperationsWriteModel(harness);

    await model.runRosterImportInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: importInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN ISOLATION LEVEL SERIALIZABLE",
      "query:SELECT set_config('app.tenant_id', $1, true)",
      "authorizeWorkerSessionForRoute",
      "query:\n/* roster_sync_job_run_organization_units */",
      "query:\n/* roster_sync_job_run_staff */\nSELECT users",
      "query:\n/* roster_sync_job_run_classrooms */\nSELECT ",
      "query:\n/* roster_sync_job_run_students */\nSELECT us",
      "query:\n/* roster_sync_job_run_active_assignments */",
      "query:USAGE_REPORT_PLAN_USAGE_SQL",
      "planUsageFromRow",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});
