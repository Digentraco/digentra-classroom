import { describe, expect, it, vi } from "vitest";
import {
  createApprovalsWriteModel,
  type ApprovalsWriteModelDependencies,
  type ApprovalStatus,
  type OperationalRecordDigestRow,
  type ReviewTask,
  type WorkerApprovalRequest,
  type WorkerApprovalSubmissionInput
} from "./approvalsWriteModel";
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

const approvalSubmissionTenantPolicySql = "APPROVAL_SUBMISSION_TENANT_POLICY_SQL";
const approvalRequestForStatusForUpdateSql = "APPROVAL_REQUEST_FOR_STATUS_FOR_UPDATE_SQL";
const reviewTasksForUpdateSqlText = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'review_task'
  AND records.payload->>'approvalId' = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

function authority(overrides: Record<string, unknown> = {}) {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["teacher"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222",
    ...overrides
  };
}

function approvalSubmissionInput(overrides: Partial<WorkerApprovalSubmissionInput> = {}): WorkerApprovalSubmissionInput {
  return {
    requestType: "resource",
    resource: { id: "resource_001", governance: {} },
    resourceType: "worksheet",
    riskFlags: [],
    subject: "Mathematics",
    title: "Fractions Worksheet",
    ...overrides
  } as unknown as WorkerApprovalSubmissionInput;
}

function approvalRequest(overrides: Partial<WorkerApprovalRequest> = {}): WorkerApprovalRequest {
  return {
    id: "approval_001",
    requestType: "resource",
    requesterName: "Ada Lovelace",
    resource: { id: "resource_001" },
    resourceType: "worksheet",
    riskFlags: [],
    status: "pending",
    subject: "Mathematics",
    submittedAt: "2024-01-01T00:00:00.000Z",
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  };
}

function reviewTask(overrides: Partial<ReviewTask> = {}): ReviewTask {
  return {
    approvalId: "approval_001",
    approvalRequestType: "resource",
    assignedRole: "curriculum_lead",
    createdAt: "2024-01-01T00:00:00.000Z",
    dueAt: "2024-01-03T00:00:00.000Z",
    id: "task_review_approval_001",
    priority: "normal",
    slaHours: 48,
    status: "open",
    taskType: "resource_approval",
    tenantId: tenantExternalKey,
    title: "Review Fractions Worksheet",
    ...overrides
  };
}

function approvalOperationalRow(overrides: Record<string, unknown> = {}): OperationalRecordDigestRow {
  return {
    external_key: "approval_001",
    payload: { id: "approval_001" },
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "approval_request",
    ...overrides
  } as OperationalRecordDigestRow;
}

type FakeClientOptions = {
  approvalRow?: Record<string, unknown> | null;
  reviewTaskRows?: Record<string, unknown>[];
  throwOn?: {
    approvalQuery?: boolean;
    reviewTaskQuery?: boolean;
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

      if (text === approvalSubmissionTenantPolicySql) {
        if (options.throwOn?.tenantPolicyQuery) {
          throw new Error("tenant_policy_query_failed");
        }

        return { rows: [{ settings: {} }] };
      }

      if (text === approvalRequestForStatusForUpdateSql) {
        if (options.throwOn?.approvalQuery) {
          throw new Error("approval_query_failed");
        }

        return {
          rows: options.approvalRow === undefined
            ? [approvalOperationalRow()]
            : options.approvalRow
              ? [options.approvalRow]
              : []
        };
      }

      if (text === reviewTasksForUpdateSqlText) {
        if (options.throwOn?.reviewTaskQuery) {
          throw new Error("review_task_query_failed");
        }

        return { rows: options.reviewTaskRows ?? [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<ApprovalsWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(
    async (_input: Parameters<ApprovalsWriteModelDependencies<TestConfig>["upsertOperationalRecord"]>[0]) => undefined
  );
  const insertPolicyDecision = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const approvalRequestFromOperationalRow = vi.fn(async () => approvalRequest());
  const approvalResourceGovernanceStatus = vi.fn((_approval: WorkerApprovalRequest) => undefined as string | undefined);
  const reviewTaskFromOperationalRecordRow = vi.fn(async () => reviewTask());
  const buildWorkerApprovalStatusArtifacts = vi.fn(
    (input: { approval: WorkerApprovalRequest; reviewTasks: ReviewTask[]; status: ApprovalStatus }) => ({
      approval: { ...input.approval, status: input.status },
      notifications: [] as { externalKey: string; orderIndex: number; payload: Record<string, unknown>; recordType: string }[],
      tasks: [] as { externalKey: string; orderIndex: number; payload: Record<string, unknown>; recordType: string }[]
    })
  );
  const syncWorkerTemplateApprovalStatus = vi.fn(async () => undefined);
  const approvalStatusAuditMetadata = vi.fn(() => ({}));
  const approvalSubmissionReviewTaskSlaHours = vi.fn(() => 48);
  const approvalSubmissionReviewTaskPriority = vi.fn(() => "normal" as const);
  const approvalSubmissionReviewNotificationSeverity = vi.fn(() => "info" as const);

  const dependencies: ApprovalsWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    approvalRequestForStatusForUpdateSql,
    approvalRequestFromOperationalRow,
    approvalResourceGovernanceStatus,
    approvalSubmissionReviewNotificationSeverity,
    approvalSubmissionReviewTaskPriority,
    approvalSubmissionReviewTaskSlaHours,
    approvalSubmissionTenantPolicySql,
    approvalStatusAuditMetadata,
    authorizeWorkerSessionForRoute,
    buildWorkerApprovalStatusArtifacts: buildWorkerApprovalStatusArtifacts as ApprovalsWriteModelDependencies<TestConfig>["buildWorkerApprovalStatusArtifacts"],
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    insertPolicyDecision,
    requiredSessionProof: () => "session_proof_001",
    reviewTaskFromOperationalRecordRow,
    serviceName: "approvals-write-model-test",
    syncWorkerTemplateApprovalStatus,
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return dependencies as ApprovalsWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    approvalRequestFromOperationalRow: typeof approvalRequestFromOperationalRow;
    approvalResourceGovernanceStatus: typeof approvalResourceGovernanceStatus;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    buildWorkerApprovalStatusArtifacts: typeof buildWorkerApprovalStatusArtifacts;
    insertPolicyDecision: typeof insertPolicyDecision;
    reviewTaskFromOperationalRecordRow: typeof reviewTaskFromOperationalRecordRow;
    syncWorkerTemplateApprovalStatus: typeof syncWorkerTemplateApprovalStatus;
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
    request: new Request("https://worker.test/api/enterprise/approvals", { method: "POST" }),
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

describe("createApprovalSubmissionInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with approval.submit before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "approval.submit" })
    );
  });

  it("creates a pending approval, review task, notification, policy decision, and three audit entries", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    const result = await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
    );

    expect(result.status).toBe("pending");
    expect(result.subject).toBe("Mathematics");
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(3);
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ action: "policy.decision.recorded" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ action: "review.task.created" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ action: "approval.submitted" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("uses the tenant policy to decide whether the policy decision requires approval", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
    );

    expect(harness.insertPolicyDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: expect.objectContaining({ effect: "require_approval", requiresApproval: true })
      })
    );
  });

  it("allows immediately when tenant policy does not require approval before sharing", async () => {
    const client = createFakeClient();
    const permissiveClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
        if (text === approvalSubmissionTenantPolicySql) {
          client.queries.push({ text, values });

          return { rows: [{ settings: { securityPolicy: { requireApprovalBeforeSharing: false } } }] };
        }

        return client.query(text, values);
      }
    };
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => permissiveClient, requestBody: approvalSubmissionInput() })
    );

    expect(harness.insertPolicyDecision).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: expect.objectContaining({ effect: "allow", requiresApproval: false, allowed: true })
      })
    );
  });

  it("sets a 24 hour SLA and urgent priority for template_version requests", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalSubmissionReviewTaskSlaHours: vi.fn(() => 24),
      approvalSubmissionReviewTaskPriority: vi.fn(() => "urgent" as const)
    });
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: approvalSubmissionInput({
          requestType: "template_version",
          templateId: "template_001",
          templateTitle: "Fractions Unit",
          templateVersion: 3,
          templateVersionId: "template_version_001"
        } as Partial<WorkerApprovalSubmissionInput>)
      })
    );

    expect(harness.approvalSubmissionReviewTaskSlaHours).toHaveBeenCalledWith(
      expect.objectContaining({ requestType: "template_version" })
    );
    const taskRecord = harness.upsertOperationalRecord.mock.calls[1]?.[0] as unknown as {
      record: { payload: Record<string, unknown> };
    };
    expect(taskRecord.record.payload.taskType).toBe("template_version_approval");
    expect(taskRecord.record.payload.escalationNote).toEqual(expect.any(String));
  });

  it("folds AI safety governance flags from the resource into risk flags", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: approvalSubmissionInput({
          resource: {
            id: "resource_001",
            governance: { status: "blocked", riskLevel: "high", flags: [{ message: "Contains unverified claims" }] }
          }
        } as unknown as Partial<WorkerApprovalSubmissionInput>)
      })
    );

    const approvalRecord = harness.upsertOperationalRecord.mock.calls[0]?.[0] as unknown as {
      record: { payload: Record<string, unknown> };
    };
    const riskFlags = approvalRecord.record.payload.riskFlags as string[];
    expect(riskFlags).toEqual(
      expect.arrayContaining([
        "Contains unverified claims",
        "AI safety evaluation blocked this resource.",
        "AI safety evaluation marked this resource high risk."
      ])
    );
  });

  it("enforces organization unit scope for non-privileged requesters", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => authority({ roles: ["teacher"], organizationUnitId: "ou_001" }))
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: approvalSubmissionInput({ organizationUnitId: "ou_002" } as Partial<WorkerApprovalSubmissionInput>)
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "approval_submission_scope_denied" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("allows privileged roles to submit for a different organization unit", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () =>
        authority({ roles: ["school_admin"], organizationUnitId: "ou_001" })
      )
    });
    const model = createApprovalsWriteModel(harness);

    const result = await model.createApprovalSubmissionInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: approvalSubmissionInput({ organizationUnitId: "ou_002" } as Partial<WorkerApprovalSubmissionInput>)
      })
    );

    expect(result.organizationUnitId).toBe("ou_002");
  });

  it("stamps submittedAt from the injected now, not wall-clock time", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);
    const fixedNow = new Date("2030-06-15T12:00:00.000Z");

    const result = await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, now: fixedNow, requestBody: approvalSubmissionInput() })
    );

    expect(result.submittedAt).toBe(fixedNow.toISOString());
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: approvalSubmissionInput()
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
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant policy query fails", async () => {
    const client = createFakeClient({ throwOn: { tenantPolicyQuery: true } });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("tenant_policy_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when insertPolicyDecision throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("insert_policy_decision_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("insert_policy_decision_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the approval operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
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
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalSubmissionReviewTaskSlaHours throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalSubmissionReviewTaskSlaHours: vi.fn(() => {
        throw new Error("sla_hours_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("sla_hours_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalSubmissionReviewTaskPriority throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalSubmissionReviewTaskPriority: vi.fn(() => {
        throw new Error("review_task_priority_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("review_task_priority_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalSubmissionReviewNotificationSeverity throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalSubmissionReviewNotificationSeverity: vi.fn(() => {
        throw new Error("review_notification_severity_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("review_notification_severity_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review task operational record upsert (2nd call) throws", async () => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);
    upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("task_record_upsert_failed");
      });
    const harness = createHarness({ upsertOperationalRecord });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("task_record_upsert_failed");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(2);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the notification operational record upsert (3rd call) throws", async () => {
    const client = createFakeClient();
    const upsertOperationalRecord = vi.fn(async () => undefined);
    upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("notification_record_upsert_failed");
      });
    const harness = createHarness({ upsertOperationalRecord });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("notification_record_upsert_failed");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review.task.created audit entry (2nd appendAuditLogEntry call) throws", async () => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => undefined);
    appendAuditLogEntry
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("review_task_created_audit_failed");
      });
    const harness = createHarness({ appendAuditLogEntry });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("review_task_created_audit_failed");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the approval.submitted audit entry (3rd appendAuditLogEntry call) throws", async () => {
    const client = createFakeClient();
    const appendAuditLogEntry = vi.fn(async () => undefined);
    appendAuditLogEntry
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("approval_submitted_audit_failed");
      });
    const harness = createHarness({ appendAuditLogEntry });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
      )
    ).rejects.toThrow("approval_submitted_audit_failed");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(3);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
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
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.createApprovalSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: approvalSubmissionInput() })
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
        tracker.mark(`query:${text.slice(0, 24)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      insertPolicyDecision: vi.fn(async () => {
        tracker.mark("insertPolicyDecision");
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await model.createApprovalSubmissionInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: approvalSubmissionInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:APPROVAL_SUBMISSION_TENA",
      "insertPolicyDecision",
      "upsertOperationalRecord",
      "upsertOperationalRecord",
      "upsertOperationalRecord",
      "appendAuditLogEntry",
      "appendAuditLogEntry",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("updateApprovalStatusInPostgres", () => {
  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with approval.review before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "approval.review" })
    );
  });

  it("approves a pending approval, completes tasks, syncs template, and appends audit entries", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const harness = createHarness({
      buildWorkerApprovalStatusArtifacts: vi.fn(
        (input: { approval: WorkerApprovalRequest; status: ApprovalStatus }) => ({
          approval: { ...input.approval, status: input.status },
          notifications: [{ externalKey: "notification_001", orderIndex: 2, payload: {}, recordType: "admin_notification" }],
          tasks: [{ externalKey: "task_review_approval_001", orderIndex: 1, payload: {}, recordType: "review_task" }]
        })
      )
    });
    const model = createApprovalsWriteModel(harness);

    const result = await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
    );

    expect(result.status).toBe("approved");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.syncWorkerTemplateApprovalStatus).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ action: "review.task.completed" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ action: "approval.status.updated" })
    );
    expect(client.queries.map((query) => query.text)).toContain("COMMIT");
  });

  it("skips the review task query when moving to pending", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "pending" as ApprovalStatus })
    );

    expect(client.queries.map((query) => query.text)).not.toContain(reviewTasksForUpdateSqlText);
    expect(harness.reviewTaskFromOperationalRecordRow).not.toHaveBeenCalled();
  });

  it("queries review tasks when moving away from pending", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "rejected" as ApprovalStatus })
    );

    expect(client.queries.map((query) => query.text)).toContain(reviewTasksForUpdateSqlText);
    expect(harness.reviewTaskFromOperationalRecordRow).toHaveBeenCalledTimes(1);
  });

  it("rejects with approval_not_found when no row is returned, and rolls back", async () => {
    const client = createFakeClient({ approvalRow: null });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_missing", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toMatchObject({ status: 404, code: "approval_not_found" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rejects with approval_resource_governance_blocked when approving a governance-blocked resource, and rolls back", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalResourceGovernanceStatus: vi.fn(() => "blocked")
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toMatchObject({ status: 409, code: "approval_resource_governance_blocked" });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("does not reject a governance-blocked resource when the requested status is not approved", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalResourceGovernanceStatus: vi.fn(() => "blocked")
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "rejected" as ApprovalStatus })
      )
    ).resolves.toBeDefined();
  });

  it("cross-tenant approval ids resolve to approval_not_found because the SQL is tenant-scoped", async () => {
    const client = createFakeClient({ approvalRow: null });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({
          approvalId: "approval_from_other_tenant",
          createPostgresClient: () => client,
          status: "approved" as ApprovalStatus,
          tenantExternalKey: "tenant_other"
        })
      )
    ).rejects.toMatchObject({ status: 404, code: "approval_not_found" });
    expect(client.queries[2]?.values).toEqual([tenantUuid, "approval_from_other_tenant"]);
  });

  it("never leaks the connection string when authorization fails", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        throw new TestAuthorizationError(401, "session_invalid");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({
          approvalId: "approval_001",
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          status: "approved" as ApprovalStatus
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
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow();
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the approval query fails", async () => {
    const client = createFakeClient({ throwOn: { approvalQuery: true } });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("approval_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalRequestFromOperationalRow throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () => {
        throw new Error("approval_mapping_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("approval_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review task query fails", async () => {
    const client = createFakeClient({ throwOn: { reviewTaskQuery: true } });
    const harness = createHarness();
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "rejected" as ApprovalStatus })
      )
    ).rejects.toThrow("review_task_query_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when reviewTaskFromOperationalRecordRow throws", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const harness = createHarness({
      reviewTaskFromOperationalRecordRow: vi.fn(async () => {
        throw new Error("review_task_mapping_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "rejected" as ApprovalStatus })
      )
    ).rejects.toThrow("review_task_mapping_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when buildWorkerApprovalStatusArtifacts throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      buildWorkerApprovalStatusArtifacts: vi.fn(() => {
        throw new Error("artifacts_build_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("artifacts_build_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the approval operational record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("upsert_operational_record_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("upsert_operational_record_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the task-loop operational record upsert (2nd call) throws", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const upsertOperationalRecord = vi.fn(async () => undefined);
    upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("task_loop_upsert_failed");
      });
    const harness = createHarness({
      buildWorkerApprovalStatusArtifacts: vi.fn(
        (input: { approval: WorkerApprovalRequest; status: ApprovalStatus }) => ({
          approval: { ...input.approval, status: input.status },
          notifications: [{ externalKey: "notification_001", orderIndex: 2, payload: {}, recordType: "admin_notification" }],
          tasks: [{ externalKey: "task_review_approval_001", orderIndex: 1, payload: {}, recordType: "review_task" }]
        })
      ),
      upsertOperationalRecord
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("task_loop_upsert_failed");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(2);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the notification-loop operational record upsert (3rd call) throws", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const upsertOperationalRecord = vi.fn(async () => undefined);
    upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("notification_loop_upsert_failed");
      });
    const harness = createHarness({
      buildWorkerApprovalStatusArtifacts: vi.fn(
        (input: { approval: WorkerApprovalRequest; status: ApprovalStatus }) => ({
          approval: { ...input.approval, status: input.status },
          notifications: [{ externalKey: "notification_001", orderIndex: 2, payload: {}, recordType: "admin_notification" }],
          tasks: [{ externalKey: "task_review_approval_001", orderIndex: 1, payload: {}, recordType: "review_task" }]
        })
      ),
      upsertOperationalRecord
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("notification_loop_upsert_failed");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review.task.completed audit entry throws", async () => {
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const appendAuditLogEntry = vi.fn(async () => {
      throw new Error("review_task_completed_audit_failed");
    });
    const harness = createHarness({
      appendAuditLogEntry,
      buildWorkerApprovalStatusArtifacts: vi.fn(
        (input: { approval: WorkerApprovalRequest; status: ApprovalStatus }) => ({
          approval: { ...input.approval, status: input.status },
          notifications: [],
          tasks: [{ externalKey: "task_review_approval_001", orderIndex: 1, payload: {}, recordType: "review_task" }]
        })
      )
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("review_task_completed_audit_failed");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "review.task.completed" })
    );
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when syncWorkerTemplateApprovalStatus throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      syncWorkerTemplateApprovalStatus: vi.fn(async () => {
        throw new Error("template_sync_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("template_sync_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalStatusAuditMetadata throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalStatusAuditMetadata: vi.fn(() => {
        throw new Error("audit_metadata_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("audit_metadata_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when appendAuditLogEntry throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("append_audit_log_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("append_audit_log_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when approvalResourceGovernanceStatus throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      approvalResourceGovernanceStatus: vi.fn(() => {
        throw new Error("governance_status_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toThrow("governance_status_failed");
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when tenantExternalKeyToUuid throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      tenantExternalKeyToUuid: vi.fn(async () => {
        throw new Error("tenant_lookup_failed");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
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
    const model = createApprovalsWriteModel(harness);

    await expect(
      model.updateApprovalStatusInPostgres(
        baseInput({ approvalId: "approval_001", createPostgresClient: () => client, status: "approved" as ApprovalStatus })
      )
    ).rejects.toMatchObject({ status: 401, code: "session_proof_missing" });
    expect(client.queries).toHaveLength(0);
  });

  it("runs the full sequence of queries and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient({ reviewTaskRows: [{ external_key: "task_review_approval_001" }] });
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24)}`);
        return client.query(text, values);
      }
    };
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");
        return authority();
      }),
      approvalRequestFromOperationalRow: vi.fn(async () => {
        tracker.mark("approvalRequestFromOperationalRow");
        return approvalRequest();
      }),
      approvalResourceGovernanceStatus: vi.fn(() => {
        tracker.mark("approvalResourceGovernanceStatus");
        return undefined;
      }),
      reviewTaskFromOperationalRecordRow: vi.fn(async () => {
        tracker.mark("reviewTaskFromOperationalRecordRow");
        return reviewTask();
      }),
      buildWorkerApprovalStatusArtifacts: vi.fn((input: { approval: WorkerApprovalRequest; status: ApprovalStatus }) => {
        tracker.mark("buildWorkerApprovalStatusArtifacts");
        return {
          approval: { ...input.approval, status: input.status },
          notifications: [],
          tasks: [{ externalKey: "task_review_approval_001", orderIndex: 1, payload: {}, recordType: "review_task" }]
        };
      }),
      upsertOperationalRecord: vi.fn(async () => {
        tracker.mark("upsertOperationalRecord");
      }),
      syncWorkerTemplateApprovalStatus: vi.fn(async () => {
        tracker.mark("syncWorkerTemplateApprovalStatus");
      }),
      approvalStatusAuditMetadata: vi.fn(() => {
        tracker.mark("approvalStatusAuditMetadata");
        return {};
      }),
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");
      })
    });
    const model = createApprovalsWriteModel(harness);

    await model.updateApprovalStatusInPostgres(
      baseInput({ approvalId: "approval_001", createPostgresClient: () => trackedClient, status: "approved" as ApprovalStatus })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:APPROVAL_REQUEST_FOR_STA",
      "approvalRequestFromOperationalRow",
      "approvalResourceGovernanceStatus",
      "query:\nSELECT records.external",
      "reviewTaskFromOperationalRecordRow",
      "buildWorkerApprovalStatusArtifacts",
      "upsertOperationalRecord",
      "upsertOperationalRecord",
      "syncWorkerTemplateApprovalStatus",
      "appendAuditLogEntry",
      "approvalStatusAuditMetadata",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});
