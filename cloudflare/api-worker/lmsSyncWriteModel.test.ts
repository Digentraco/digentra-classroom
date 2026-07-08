import { describe, expect, it, vi } from "vitest";
import {
  createLmsSyncWriteModel,
  type LmsSyncRun,
  type LmsSyncRunRow,
  type LmsSyncWriteModelDependencies,
  type OperationalRecordDigestRow,
  type WorkerAssignmentLmsSyncInput,
  type WorkerLmsReadinessHardeningInput,
  type WorkerLmsSyncRetryInput,
  type WorkerStudentAssignment,
  type WorkerTemplateAssignmentClassroom
} from "./lmsSyncWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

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

const assignmentDeliveryAssignmentForUpdateSql = "ASSIGNMENT_DELIVERY_ASSIGNMENT_FOR_UPDATE_SQL";
const assignmentDeliveryUpdateSql = "ASSIGNMENT_DELIVERY_UPDATE_SQL";
const templateAssignmentClassroomForUpdateSql = "TEMPLATE_ASSIGNMENT_CLASSROOM_FOR_UPDATE_SQL";
const templateAssignmentRequestedLmsIntegrationSql = "TEMPLATE_ASSIGNMENT_REQUESTED_LMS_SQL";
const approvalSubmissionTenantPolicySql = "APPROVAL_SUBMISSION_TENANT_POLICY_SQL";

function readiness(overrides: Record<string, unknown> = {}) {
  return {
    approvalReady: true,
    blockers: [] as string[],
    dueDateReady: true,
    lmsReady: true,
    recommendedActions: [] as string[],
    resourceReady: true,
    status: "delivered" as const,
    studentVisible: true,
    warnings: [] as string[],
    ...overrides
  };
}

function assignment(overrides: Partial<WorkerStudentAssignment> = {}): WorkerStudentAssignment {
  return {
    classroomId: "classroom_001",
    deliveryReadiness: readiness(),
    deliveryStatus: "delivered",
    dueAt: "2024-02-01T00:00:00.000Z",
    id: "assign_001",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: true,
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  } as WorkerStudentAssignment;
}

function classroom(overrides: Partial<WorkerTemplateAssignmentClassroom> = {}): WorkerTemplateAssignmentClassroom {
  return {
    gradeLevel: "5",
    id: "classroom_001",
    name: "Ms. Ada's Class",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    organizationUnitStatus: "active",
    organizationUnitUuid: "44444444-4444-4444-4444-444444444444",
    status: "active",
    teacherExternalKey: userExternalKey,
    ...overrides
  };
}

function lmsSyncRun(overrides: Partial<LmsSyncRun> = {}): LmsSyncRun {
  return {
    assignmentId: "assign_001",
    assignmentTitle: "Fractions Worksheet",
    attempt: 1,
    id: "lms_run_001",
    integrationId: "lms_001",
    integrationName: "Google Classroom",
    maxAttempts: 3,
    queuedAt: "2024-01-01T00:00:00.000Z",
    status: "synced",
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function assignmentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    assignment_uuid: "66666666-6666-6666-6666-666666666666",
    external_key: "assign_001",
    ...overrides
  };
}

function classroomRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "classroom_001",
    organization_unit_status: "active",
    teacher_external_key: userExternalKey,
    ...overrides
  };
}

function integrationRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "lms_001",
    provider_key: "google_classroom",
    status: "connected",
    ...overrides
  };
}

function runOperationalRow(
  overrides: Record<string, unknown> = {}
): LmsSyncRunRow & OperationalRecordDigestRow {
  return {
    external_key: "lms_run_001",
    payload: { assignmentId: "assign_001", integrationId: "lms_001" },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "lms_sync_run",
    status: "failed",
    title: "Fractions Worksheet LMS sync",
    updated_at: "2024-01-01T00:00:00.000Z",
    ...overrides
  } as LmsSyncRunRow & OperationalRecordDigestRow;
}

type FakeClientOptions = {
  assignmentDeliveryUpdateRow?: Record<string, unknown> | null;
  assignmentDeliveryUpdateThrows?: boolean;
  assignmentRow?: Record<string, unknown> | null;
  classroomRow?: Record<string, unknown> | null;
  requestedLmsRow?: Record<string, unknown> | null;
  runRow?: Record<string, unknown> | null;
  throwOn?: {
    assignmentQuery?: boolean;
    classroomQuery?: boolean;
    requestedLmsQuery?: boolean;
    runQuery?: boolean;
    tenantPolicyQuery?: boolean;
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

      if (text.includes("record_type = 'lms_sync_run'")) {
        if (options.throwOn?.runQuery) {
          throw new Error("run_query_failed");
        }

        return {
          rows: options.runRow === undefined ? [runOperationalRow()] : options.runRow ? [options.runRow] : []
        };
      }

      if (text === assignmentDeliveryAssignmentForUpdateSql) {
        if (options.throwOn?.assignmentQuery) {
          throw new Error("assignment_query_failed");
        }

        return {
          rows: options.assignmentRow === undefined ? [assignmentRow()] : options.assignmentRow ? [options.assignmentRow] : []
        };
      }

      if (text === templateAssignmentClassroomForUpdateSql) {
        if (options.throwOn?.classroomQuery) {
          throw new Error("classroom_query_failed");
        }

        return {
          rows: options.classroomRow === undefined ? [classroomRow()] : options.classroomRow ? [options.classroomRow] : []
        };
      }

      if (text === templateAssignmentRequestedLmsIntegrationSql) {
        if (options.throwOn?.requestedLmsQuery) {
          throw new Error("requested_lms_query_failed");
        }

        return {
          rows: options.requestedLmsRow === undefined ? [integrationRow()] : options.requestedLmsRow ? [options.requestedLmsRow] : []
        };
      }

      if (text === approvalSubmissionTenantPolicySql) {
        if (options.throwOn?.tenantPolicyQuery) {
          throw new Error("tenant_policy_query_failed");
        }

        return { rows: [{ settings: {} }] };
      }

      if (text === assignmentDeliveryUpdateSql) {
        if (options.assignmentDeliveryUpdateThrows) {
          throw new Error("assignment_delivery_update_failed");
        }

        return {
          rows: options.assignmentDeliveryUpdateRow === undefined
            ? [{ external_key: (values?.[1] as string) ?? "assign_001" }]
            : options.assignmentDeliveryUpdateRow
              ? [options.assignmentDeliveryUpdateRow]
              : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<LmsSyncWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["teacher"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222"
  }));
  const assignmentDeliveryAssignmentFromRow = vi.fn(
    (input: { row: Record<string, unknown>; tenantExternalKey: string }) =>
      assignment({ tenantId: input.tenantExternalKey })
  );
  const assertAssignmentLmsSyncActorScope = vi.fn(() => undefined);
  const applyAssignmentLmsSync = vi.fn(
    (input: {
      assignment: WorkerStudentAssignment;
      externalUrl: string;
      integration: { id: string; name: string };
      now: string;
    }) =>
      assignment({
        ...input.assignment,
        deliveryReadiness: readiness(),
        deliveryStatus: "delivered",
        lmsExternalUrl: input.externalUrl,
        lmsIntegrationId: input.integration.id,
        lmsSyncStatus: "synced",
        lmsSyncedAt: input.now
      } as unknown as Partial<WorkerStudentAssignment>)
  );
  const createWorkerAssignmentLmsSyncRun = vi.fn(() => lmsSyncRun());
  const applyWorkerRetriedLmsSyncRun = vi.fn((input: { run: LmsSyncRun }) =>
    lmsSyncRun({ ...input.run, attempt: input.run.attempt + 1 })
  );
  const lmsSyncRunOperationalRowFromQueryRow = vi.fn(
    (row: Record<string, unknown>) => row as LmsSyncRunRow & OperationalRecordDigestRow
  );
  const retryableWorkerLmsSyncRunFromOperationalRow = vi.fn(async () => lmsSyncRun({ status: "failed" }));
  const hardenLmsReadinessInTransaction = vi.fn(async () => ({
    completedChecklistItemIds: [],
    integrationId: "lms_001",
    lmsSyncQueue: {},
    procurementReadiness: {},
    retriedRunIds: [],
    syncedAssignmentIds: [],
    trustEvidence: {}
  }));

  const dependencies: LmsSyncWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    applyAssignmentLmsSync,
    applyWorkerRetriedLmsSyncRun,
    approvalSubmissionTenantPolicySql,
    assertAssignmentLmsSyncActorScope,
    assignmentDeliveryAssignmentForUpdateSql,
    assignmentDeliveryAssignmentFromRow,
    assignmentDeliveryUpdateSql,
    assignmentLmsSyncedAuditMetadata: () => ({}),
    assignmentLmsSyncRetryAuditMetadata: () => ({}),
    assignmentLmsSyncSettings: () => ({}),
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    createWorkerAssignmentLmsSyncRun,
    hardenLmsReadinessInTransaction,
    lmsSyncRunOperationalRowFromQueryRow,
    requiredSessionProof: () => "session_proof_001",
    retryableWorkerLmsSyncRunFromOperationalRow,
    serviceName: "lms-sync-write-model-test",
    templateAssignmentClassroomForUpdateSql,
    templateAssignmentClassroomFromRow: () => classroom(),
    templateAssignmentLmsExternalUrl: (assignmentId, lmsIntegration) =>
      lmsIntegration ? `https://classroom.example.digentra.local/assignments/${assignmentId}` : undefined,
    templateAssignmentLmsIntegrationFromRow: (row) => {
      const rawRow = row as Record<string, unknown>;

      return {
        id: rawRow.external_key as string,
        name: (rawRow.provider_key as string) ?? "Learning management system",
        providerKey: rawRow.provider_key as string,
        status: rawRow.status as string
      };
    },
    templateAssignmentRequestedLmsIntegrationSql,
    templateAssignmentSecurityPolicy: () => ({
      allowStudentSelfAccess: true,
      requireApprovalBeforeSharing: false
    }),
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return dependencies as LmsSyncWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    applyAssignmentLmsSync: typeof applyAssignmentLmsSync;
    assertAssignmentLmsSyncActorScope: typeof assertAssignmentLmsSyncActorScope;
    assignmentDeliveryAssignmentFromRow: typeof assignmentDeliveryAssignmentFromRow;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    hardenLmsReadinessInTransaction: typeof hardenLmsReadinessInTransaction;
    lmsSyncRunOperationalRowFromQueryRow: typeof lmsSyncRunOperationalRowFromQueryRow;
    retryableWorkerLmsSyncRunFromOperationalRow: typeof retryableWorkerLmsSyncRunFromOperationalRow;
    upsertOperationalRecord: typeof upsertOperationalRecord;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/assignments", { method: "POST" }),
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

describe("syncAssignmentToLmsInPostgres", () => {
  function syncInput(overrides: Partial<WorkerAssignmentLmsSyncInput> = {}): WorkerAssignmentLmsSyncInput {
    return {
      integrationId: "lms_001",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.syncAssignmentToLmsInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.lms_sync before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.syncAssignmentToLmsInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.lms_sync" })
    );
  });

  it("syncs an assignment to the requested LMS integration", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    const result = await model.syncAssignmentToLmsInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
    );

    expect(result.lmsSyncRun.status).toBe("synced");
    expect(result.assignment.id).toBe("assign_001");
    expect(harness.assertAssignmentLmsSyncActorScope).toHaveBeenCalledTimes(1);
  });

  it("rejects when the assignment is not found", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "missing", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_not_found", status: 404 });
  });

  it("rejects when the classroom is not found", async () => {
    const client = createFakeClient({ classroomRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects when the actor is outside the classroom's scope, rolling back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assertAssignmentLmsSyncActorScope: vi.fn(() => {
        throw new TestAuthorizationError(403, "teacher_assignment_scope_denied");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "teacher_assignment_scope_denied", status: 403 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects when the requested LMS integration is not found", async () => {
    const client = createFakeClient({ requestedLmsRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_found", status: 404 });
  });

  it("rejects when the requested LMS integration is not connected", async () => {
    const client = createFakeClient({ requestedLmsRow: integrationRow({ status: "disconnected" }) });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_connected", status: 409 });
  });

  it("rolls back when the assignment-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { assignmentQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("assignment_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { classroomQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("classroom_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the requested LMS integration query throws", async () => {
    const client = createFakeClient({ throwOn: { requestedLmsQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("requested_lms_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant security policy query throws", async () => {
    const client = createFakeClient({ throwOn: { tenantPolicyQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("tenant_policy_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment update throws", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateThrows: true });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("assignment_delivery_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment update returns no row", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("assignment_lms_sync_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("operational_record_upsert_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("operational_record_upsert_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(403, "session_invalid");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toMatchObject({ code: "session_invalid", status: 403 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() => {
        throw new Error("assignment_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("assignment_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentClassroomFromRow: vi.fn(() => {
        throw new Error("classroom_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("classroom_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the LMS integration row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentLmsIntegrationFromRow: vi.fn(() => {
        throw new Error("integration_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("integration_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant security policy mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentSecurityPolicy: vi.fn(() => {
        throw new Error("security_policy_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("security_policy_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when computing the LMS external URL throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentLmsExternalUrl: vi.fn(() => {
        throw new Error("external_url_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("external_url_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when applying the LMS sync throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      applyAssignmentLmsSync: vi.fn(() => {
        throw new Error("apply_lms_sync_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("apply_lms_sync_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the updated assignment settings throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentLmsSyncSettings: vi.fn(() => {
        throw new Error("lms_sync_settings_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("lms_sync_settings_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the LMS sync run throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      createWorkerAssignmentLmsSyncRun: vi.fn(() => {
        throw new Error("create_lms_sync_run_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("create_lms_sync_run_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the synced audit metadata throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentLmsSyncedAuditMetadata: vi.fn(() => {
        throw new Error("synced_audit_metadata_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.syncAssignmentToLmsInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: syncInput() })
      )
    ).rejects.toThrow("synced_audit_metadata_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    try {
      await model.syncAssignmentToLmsInPostgres(
        baseInput({
          assignmentId: "assign_001",
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: syncInput()
        })
      );
      expect.unreachable("expected syncAssignmentToLmsInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");

        return undefined;
      }),
      applyAssignmentLmsSync: vi.fn((input: { assignment: WorkerStudentAssignment }) => {
        tracker.mark("applyAssignmentLmsSync");

        return assignment(input.assignment);
      }),
      assertAssignmentLmsSyncActorScope: vi.fn(() => {
        tracker.mark("assertAssignmentLmsSyncActorScope");
      }),
      assignmentDeliveryAssignmentFromRow: vi.fn((input: { row: Record<string, unknown>; tenantExternalKey: string }) => {
        tracker.mark("assignmentDeliveryAssignmentFromRow");

        return assignment({ tenantId: input.tenantExternalKey });
      }),
      assignmentLmsSyncSettings: vi.fn(() => {
        tracker.mark("assignmentLmsSyncSettings");

        return {};
      }),
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

        return {
          expiresAt: now.toISOString(),
          externalKey: "session_proof_001",
          roles: ["teacher"],
          userExternalKey,
          userName: "Ada Lovelace",
          userUuid: "22222222-2222-2222-2222-222222222222"
        };
      }),
      createWorkerAssignmentLmsSyncRun: vi.fn(() => {
        tracker.mark("createWorkerAssignmentLmsSyncRun");

        return lmsSyncRun();
      }),
      templateAssignmentClassroomFromRow: vi.fn(() => {
        tracker.mark("templateAssignmentClassroomFromRow");

        return classroom();
      }),
      templateAssignmentLmsIntegrationFromRow: vi.fn((row) => {
        tracker.mark("templateAssignmentLmsIntegrationFromRow");

        const rawRow = row as Record<string, unknown>;

        return {
          id: rawRow.external_key as string,
          name: (rawRow.provider_key as string) ?? "Learning management system",
          providerKey: rawRow.provider_key as string,
          status: rawRow.status as string
        };
      }),
      templateAssignmentSecurityPolicy: vi.fn(() => {
        tracker.mark("templateAssignmentSecurityPolicy");

        return {
          allowStudentSelfAccess: true,
          requireApprovalBeforeSharing: false
        };
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");

        return undefined;
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await model.syncAssignmentToLmsInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => trackedClient, requestBody: syncInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:ASSIGNMENT_DELIVERY_ASSI",
      "assignmentDeliveryAssignmentFromRow",
      "query:TEMPLATE_ASSIGNMENT_CLAS",
      "templateAssignmentClassroomFromRow",
      "assertAssignmentLmsSyncActorScope",
      "query:TEMPLATE_ASSIGNMENT_REQU",
      "templateAssignmentLmsIntegrationFromRow",
      "query:APPROVAL_SUBMISSION_TENA",
      "templateAssignmentSecurityPolicy",
      "applyAssignmentLmsSync",
      "assignmentLmsSyncSettings",
      "query:ASSIGNMENT_DELIVERY_UPDA",
      "createWorkerAssignmentLmsSyncRun",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("retryLmsSyncRunInPostgres", () => {
  function retryInput(overrides: Partial<WorkerLmsSyncRetryInput> = {}): WorkerLmsSyncRetryInput {
    return {
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.retryLmsSyncRunInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.lms_sync before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.retryLmsSyncRunInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.lms_sync" })
    );
  });

  it("retries a failed sync run", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    const result = await model.retryLmsSyncRunInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
    );

    expect(result.lmsSyncRun.attempt).toBe(2);
    expect(harness.retryableWorkerLmsSyncRunFromOperationalRow).toHaveBeenCalledTimes(1);
  });

  it("uses the requestBody integrationId to override the run's original integration when provided", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.retryLmsSyncRunInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: retryInput({ integrationId: "lms_002" }),
        runId: "lms_run_001"
      })
    );

    expect(client.queries.find((query) => query.text === templateAssignmentRequestedLmsIntegrationSql)?.values).toEqual([
      tenantUuid,
      "lms_002"
    ]);
  });

  it("rejects when the sync run is not found", async () => {
    const client = createFakeClient({ runRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "missing" })
      )
    ).rejects.toMatchObject({ code: "lms_sync_run_not_found", status: 404 });
  });

  it("rejects when the run is already synced, rolling back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      retryableWorkerLmsSyncRunFromOperationalRow: vi.fn(async () => {
        throw new TestAuthorizationError(409, "lms_sync_run_already_synced");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "lms_sync_run_already_synced", status: 409 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects when the retry limit has been reached, rolling back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      retryableWorkerLmsSyncRunFromOperationalRow: vi.fn(async () => {
        throw new TestAuthorizationError(409, "lms_sync_run_retry_limit_reached");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "lms_sync_run_retry_limit_reached", status: 409 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the run payload fails cross-tenant/shape validation", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      retryableWorkerLmsSyncRunFromOperationalRow: vi.fn(async () => {
        throw new Error("invalid_lms_sync_run_payload");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("invalid_lms_sync_run_payload");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries).not.toContainEqual(expect.objectContaining({ text: assignmentDeliveryAssignmentForUpdateSql }));
  });

  it("rejects when the assignment is not found", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "assignment_not_found", status: 404 });
  });

  it("rejects when the classroom is not found", async () => {
    const client = createFakeClient({ classroomRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects when the actor is outside the classroom's scope, rolling back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assertAssignmentLmsSyncActorScope: vi.fn(() => {
        throw new TestAuthorizationError(403, "teacher_assignment_scope_denied");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "teacher_assignment_scope_denied", status: 403 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects when the requested LMS integration is not found", async () => {
    const client = createFakeClient({ requestedLmsRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_found", status: 404 });
  });

  it("rejects when the requested LMS integration is not connected", async () => {
    const client = createFakeClient({ requestedLmsRow: integrationRow({ status: "disconnected" }) });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_connected", status: 409 });
  });

  it("rolls back when the run-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { runQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("run_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { assignmentQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("assignment_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { classroomQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("classroom_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the requested LMS integration query throws", async () => {
    const client = createFakeClient({ throwOn: { requestedLmsQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("requested_lms_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant security policy query throws", async () => {
    const client = createFakeClient({ throwOn: { tenantPolicyQuery: true } });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("tenant_policy_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment update throws", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateThrows: true });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("assignment_delivery_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment update returns no row", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("lms_sync_retry_assignment_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("operational_record_upsert_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("operational_record_upsert_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the retry audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async (input: { action: string }) => {
        if (input.action === "assignment.lms_sync.retry") {
          throw new Error("retry_audit_append_failed");
        }

        return undefined;
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("retry_audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the synced audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async (input: { action: string }) => {
        if (input.action === "assignment.lms_synced") {
          throw new Error("synced_audit_append_failed");
        }

        return undefined;
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("synced_audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
  });

  it("rolls back when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(403, "session_invalid");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toMatchObject({ code: "session_invalid", status: 403 });

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the run row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      lmsSyncRunOperationalRowFromQueryRow: vi.fn(() => {
        throw new Error("run_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("run_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() => {
        throw new Error("assignment_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("assignment_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentClassroomFromRow: vi.fn(() => {
        throw new Error("classroom_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("classroom_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the LMS integration row mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentLmsIntegrationFromRow: vi.fn(() => {
        throw new Error("integration_from_row_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("integration_from_row_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant security policy mapper throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentSecurityPolicy: vi.fn(() => {
        throw new Error("security_policy_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("security_policy_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when computing the LMS external URL throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentLmsExternalUrl: vi.fn(() => {
        throw new Error("external_url_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("external_url_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when applying the LMS sync throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      applyAssignmentLmsSync: vi.fn(() => {
        throw new Error("apply_lms_sync_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("apply_lms_sync_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the updated assignment settings throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentLmsSyncSettings: vi.fn(() => {
        throw new Error("lms_sync_settings_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("lms_sync_settings_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when applying the retried run throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      applyWorkerRetriedLmsSyncRun: vi.fn(() => {
        throw new Error("apply_retried_run_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("apply_retried_run_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the retry audit metadata throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentLmsSyncRetryAuditMetadata: vi.fn(() => {
        throw new Error("retry_audit_metadata_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("retry_audit_metadata_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when building the synced audit metadata throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentLmsSyncedAuditMetadata: vi.fn(() => {
        throw new Error("synced_audit_metadata_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.retryLmsSyncRunInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: retryInput(), runId: "lms_run_001" })
      )
    ).rejects.toThrow("synced_audit_metadata_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient({ runRow: null });
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    try {
      await model.retryLmsSyncRunInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: retryInput(),
          runId: "lms_run_001"
        })
      );
      expect.unreachable("expected retryLmsSyncRunInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async (input: { action: string }) => {
        tracker.mark(`appendAuditLogEntry:${input.action}`);

        return undefined;
      }),
      applyAssignmentLmsSync: vi.fn((input: { assignment: WorkerStudentAssignment }) => {
        tracker.mark("applyAssignmentLmsSync");

        return assignment(input.assignment);
      }),
      applyWorkerRetriedLmsSyncRun: vi.fn((input: { run: LmsSyncRun }) => {
        tracker.mark("applyWorkerRetriedLmsSyncRun");

        return lmsSyncRun({ ...input.run, attempt: input.run.attempt + 1 });
      }),
      assertAssignmentLmsSyncActorScope: vi.fn(() => {
        tracker.mark("assertAssignmentLmsSyncActorScope");
      }),
      assignmentDeliveryAssignmentFromRow: vi.fn((input: { row: Record<string, unknown>; tenantExternalKey: string }) => {
        tracker.mark("assignmentDeliveryAssignmentFromRow");

        return assignment({ tenantId: input.tenantExternalKey });
      }),
      assignmentLmsSyncSettings: vi.fn(() => {
        tracker.mark("assignmentLmsSyncSettings");

        return {};
      }),
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

        return {
          expiresAt: now.toISOString(),
          externalKey: "session_proof_001",
          roles: ["teacher"],
          userExternalKey,
          userName: "Ada Lovelace",
          userUuid: "22222222-2222-2222-2222-222222222222"
        };
      }),
      lmsSyncRunOperationalRowFromQueryRow: vi.fn((row: Record<string, unknown>) => {
        tracker.mark("lmsSyncRunOperationalRowFromQueryRow");

        return row as LmsSyncRunRow & OperationalRecordDigestRow;
      }),
      retryableWorkerLmsSyncRunFromOperationalRow: vi.fn(async () => {
        tracker.mark("retryableWorkerLmsSyncRunFromOperationalRow");

        return lmsSyncRun({ status: "failed" });
      }),
      templateAssignmentClassroomFromRow: vi.fn(() => {
        tracker.mark("templateAssignmentClassroomFromRow");

        return classroom();
      }),
      templateAssignmentLmsIntegrationFromRow: vi.fn((row) => {
        tracker.mark("templateAssignmentLmsIntegrationFromRow");

        const rawRow = row as Record<string, unknown>;

        return {
          id: rawRow.external_key as string,
          name: (rawRow.provider_key as string) ?? "Learning management system",
          providerKey: rawRow.provider_key as string,
          status: rawRow.status as string
        };
      }),
      templateAssignmentSecurityPolicy: vi.fn(() => {
        tracker.mark("templateAssignmentSecurityPolicy");

        return {
          allowStudentSelfAccess: true,
          requireApprovalBeforeSharing: false
        };
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");

        return undefined;
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await model.retryLmsSyncRunInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: retryInput(), runId: "lms_run_001" })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:SELECT records.external",
      "lmsSyncRunOperationalRowFromQueryRow",
      "retryableWorkerLmsSyncRunFromOperationalRow",
      "query:ASSIGNMENT_DELIVERY_ASSI",
      "assignmentDeliveryAssignmentFromRow",
      "query:TEMPLATE_ASSIGNMENT_CLAS",
      "templateAssignmentClassroomFromRow",
      "assertAssignmentLmsSyncActorScope",
      "query:TEMPLATE_ASSIGNMENT_REQU",
      "templateAssignmentLmsIntegrationFromRow",
      "query:APPROVAL_SUBMISSION_TENA",
      "templateAssignmentSecurityPolicy",
      "applyAssignmentLmsSync",
      "assignmentLmsSyncSettings",
      "query:ASSIGNMENT_DELIVERY_UPDA",
      "applyWorkerRetriedLmsSyncRun",
      "upsertOperationalRecord",
      "appendAuditLogEntry:assignment.lms_sync.retry",
      "appendAuditLogEntry:assignment.lms_synced",
      "query:COMMIT"
    ]);
  });
});

describe("hardenLmsReadinessInPostgres", () => {
  function hardeningInput(overrides: Partial<WorkerLmsReadinessHardeningInput> = {}): WorkerLmsReadinessHardeningInput {
    return {
      ...overrides
    };
  }

  it("runs RLS set_config as the first query, using a serializable transaction", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.hardenLmsReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(client.queries[0]?.text).toBe("BEGIN ISOLATION LEVEL SERIALIZABLE");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with implementation.manage before delegating to the transaction helper", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);

    await model.hardenLmsReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(harness.hardenLmsReadinessInTransaction).toHaveBeenCalledTimes(1);
  });

  it("delegates to hardenLmsReadinessInTransaction and returns its result", async () => {
    const client = createFakeClient();
    const cannedResult = {
      completedChecklistItemIds: ["item_1"],
      integrationId: "lms_001",
      lmsSyncQueue: { queued: 0 },
      procurementReadiness: { ready: true },
      retriedRunIds: ["lms_run_001"],
      syncedAssignmentIds: ["assign_002"],
      trustEvidence: { verified: true }
    };
    const harness = createHarness({
      hardenLmsReadinessInTransaction: vi.fn(async () => cannedResult)
    });
    const model = createLmsSyncWriteModel(harness);

    const result = await model.hardenLmsReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
    );

    expect(result).toEqual(cannedResult);
  });

  it("passes the authenticated authority and request context through to the transaction helper", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createLmsSyncWriteModel(harness);
    const requestBody = hardeningInput({ note: "Quarterly hardening pass", retryFailedRuns: true });

    await model.hardenLmsReadinessInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody })
    );

    expect(harness.hardenLmsReadinessInTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody,
        tenantExternalKey,
        tenantUuid
      })
    );
  });

  it("rejects when authorization fails, rolling back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(403, "implementation_manage_scope_denied");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.hardenLmsReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toMatchObject({ code: "implementation_manage_scope_denied", status: 403 });

    expect(harness.hardenLmsReadinessInTransaction).not.toHaveBeenCalled();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when hardenLmsReadinessInTransaction throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      hardenLmsReadinessInTransaction: vi.fn(async () => {
        throw new Error("harden_lms_readiness_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await expect(
      model.hardenLmsReadinessInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: hardeningInput() })
      )
    ).rejects.toThrow("harden_lms_readiness_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      hardenLmsReadinessInTransaction: vi.fn(async () => {
        throw new Error("harden_lms_readiness_failed");
      })
    });
    const model = createLmsSyncWriteModel(harness);

    try {
      await model.hardenLmsReadinessInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: hardeningInput()
        })
      );
      expect.unreachable("expected hardenLmsReadinessInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

        return {
          expiresAt: now.toISOString(),
          externalKey: "session_proof_001",
          roles: ["owner"],
          userExternalKey,
          userName: "Ada Lovelace",
          userUuid: "22222222-2222-2222-2222-222222222222"
        };
      }),
      hardenLmsReadinessInTransaction: vi.fn(async () => {
        tracker.mark("hardenLmsReadinessInTransaction");

        return {
          completedChecklistItemIds: [],
          integrationId: "lms_001",
          lmsSyncQueue: {},
          procurementReadiness: {},
          retriedRunIds: [],
          syncedAssignmentIds: [],
          trustEvidence: {}
        };
      })
    });
    const model = createLmsSyncWriteModel(harness);

    await model.hardenLmsReadinessInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: hardeningInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN ISOLATION LEVEL SE",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "hardenLmsReadinessInTransaction",
      "query:COMMIT"
    ]);
  });
});
