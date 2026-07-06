import { describe, expect, it, vi } from "vitest";
import {
  createSessionPolicyExceptionWriteModel,
  type EnterpriseSession,
  type SessionPolicyExceptionWriteModelDependencies
} from "./sessionPolicyExceptionWriteModel";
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
const userUuid = "22222222-2222-2222-2222-222222222222";
const userExternalKey = "user_001";

function activeSession(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now.toISOString(),
    deviceName: "Chrome on macOS",
    deviceTrustLevel: "untrusted",
    expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    id: "session_001",
    ipAddress: "203.0.113.10",
    lastSeenAt: now.toISOString(),
    roles: ["teacher"],
    status: "active",
    tenantId: tenantExternalKey,
    userId: "teacher_001",
    userName: "Ada Lovelace",
    ...overrides
  };
}

function approvalPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    createdAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
    deviceName: "Chrome on macOS",
    exceptionTtlHours: 8,
    id: "approval_001",
    ipAddress: "203.0.113.10",
    mobileRecoveryRequired: true,
    privilegedSession: true,
    reasonCodes: ["untrusted_device"],
    recommendedAction: "Require device trust attestation.",
    requestedById: "teacher_001",
    requestedByName: "Ada Lovelace",
    reviewDueAt: new Date(now.getTime() + 11 * 60 * 60 * 1000).toISOString(),
    riskLevel: "high",
    riskScore: 72,
    sessionId: "session_001",
    status: "pending",
    tenantId: tenantExternalKey,
    userId: "teacher_001",
    userName: "Ada Lovelace",
    ...overrides
  };
}

type FakeClientOptions = {
  approvalForStatusRow?: Record<string, unknown> | null;
  duplicateApprovalRows?: Record<string, unknown>[];
  existingSessionRow?: Record<string, unknown> | null;
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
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

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("FOR UPDATE OF sessions")) {
        return {
          rows:
            options.existingSessionRow === undefined
              ? [
                  {
                    device_name: "Chrome on macOS",
                    device_trust_level: "untrusted",
                    external_key: "session_001",
                    roles: ["teacher"],
                    status: "active",
                    user_email: "ada@northview.edu",
                    user_external_key: "teacher_001",
                    user_name: "Ada Lovelace"
                  }
                ]
              : options.existingSessionRow
                ? [options.existingSessionRow]
                : []
        };
      }

      if (text.includes("records.payload->>'sessionId' = $2")) {
        return { rows: options.duplicateApprovalRows ?? [] };
      }

      if (text.includes("records.external_key = $2") && text.includes("session_policy_exception_approval")) {
        return {
          rows:
            options.approvalForStatusRow === undefined
              ? [
                  {
                    external_key: "approval_001",
                    payload: approvalPayload(),
                    payload_integrity_version: null,
                    payload_sha256: null,
                    record_type: "session_policy_exception_approval",
                    status: "pending",
                    title: "approval_001"
                  }
                ]
              : options.approvalForStatusRow
                ? [options.approvalForStatusRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(
  overrides: Partial<SessionPolicyExceptionWriteModelDependencies<TestConfig>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    roles: ["security.manage"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid
  }));
  const assertOperationalRecordPayloadDigest = vi.fn(async () => undefined);
  const enterpriseSessionFromRow = vi.fn((row: unknown) => {
    const r = row as Record<string, unknown>;

    return activeSession({
      deviceName: (r.device_name as string) ?? "Chrome on macOS",
      deviceTrustLevel: (r.device_trust_level as EnterpriseSession["deviceTrustLevel"]) ?? "untrusted",
      id: (r.external_key as string) ?? "session_001",
      roles: (r.roles as EnterpriseSession["roles"]) ?? ["teacher"],
      status: (r.status as EnterpriseSession["status"]) ?? "active",
      userId: (r.user_external_key as string) ?? "teacher_001",
      userName: (r.user_name as string) ?? "Ada Lovelace"
    });
  });
  const timestampMs = vi.fn((value: unknown) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
  });
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const dependencies: SessionPolicyExceptionWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertOperationalRecordPayloadDigest,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enterpriseSessionForRevokeSql: "SELECT * FROM enterprise_sessions FOR UPDATE OF sessions",
    enterpriseSessionFromRow,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    timestampMs,
    upsertOperationalRecord,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    upsertOperationalRecord,
    ...createSessionPolicyExceptionWriteModel(dependencies)
  };
}

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/session-policy-exceptions", { method: "POST" }),
    requestId: "req_001",
    sessionId: "session_001",
    tenantExternalKey,
    ...overrides
  };
}

function statusInput(overrides: Record<string, unknown> = {}) {
  return {
    approvalId: "approval_001",
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/session-policy-exceptions/approval_001", {
      method: "PATCH"
    }),
    requestId: "req_001",
    status: "approved" as const,
    tenantExternalKey,
    ...overrides
  };
}

describe("createSessionPolicyExceptionApprovalInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    await createSessionPolicyExceptionApprovalInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before reading the session", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    await createSessionPolicyExceptionApprovalInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("rejects with 404 when the session does not exist", async () => {
    const client = createFakeClient({ existingSessionRow: null });
    const { createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_not_found", status: 404 });
  });

  it("rejects with 409 when the session is not active", async () => {
    const client = createFakeClient({
      existingSessionRow: {
        device_name: "Chrome",
        external_key: "session_001",
        roles: ["teacher"],
        status: "revoked",
        user_email: "ada@northview.edu",
        user_external_key: "teacher_001",
        user_name: "Ada Lovelace"
      }
    });
    const { createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_policy_exception_session_not_active", status: 409 });
  });

  it("rejects with 409 when an active or pending approval already exists for the session", async () => {
    const client = createFakeClient({
      duplicateApprovalRows: [{ external_key: "approval_existing", payload: {}, status: "pending" }]
    });
    const { createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_policy_exception_approval_exists", status: 409 });
  });

  it("rejects with 409 when the session has no IP address recorded", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.enterpriseSessionFromRow as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      activeSession({ ipAddress: "" })
    );

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_policy_exception_session_ip_required", status: 409 });
  });

  it("records review.task.created and session.policy_exception.requested audit entries on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    const result = await createSessionPolicyExceptionApprovalInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("pending");
    expect(result.sessionId).toBe("session_001");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "review.task.created" })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.policy_exception.requested" })
    );
  });

  it("marks a privileged session with a critical device-trust reason as an urgent, owner-assigned task", async () => {
    const client = createFakeClient({
      existingSessionRow: {
        device_name: "Unknown device",
        device_trust_level: "untrusted",
        external_key: "session_001",
        roles: ["owner"],
        status: "active",
        user_email: "owner@northview.edu",
        user_external_key: "owner_001",
        user_name: "Grace Hopper"
      }
    });
    const { upsertOperationalRecord, createSessionPolicyExceptionApprovalInPostgres } = createHarness();

    const result = await createSessionPolicyExceptionApprovalInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(result.privilegedSession).toBe(true);
    expect(result.mobileRecoveryRequired).toBe(true);
    const taskCall = (upsertOperationalRecord as ReturnType<typeof vi.fn>).mock.calls.find(
      ([callInput]) => callInput.record.recordType === "review_task"
    );
    expect(taskCall?.[0].record.payload.assignedRole).toBe("owner");
  });

  it("rolls back the transaction when the approval record upsert (1st of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("approval_upsert_failed")
    );

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("approval_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the task record upsert (2nd of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("task_upsert_failed"));

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("task_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the notification record upsert (3rd of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("notification_upsert_failed"));

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("notification_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the review.task.created audit entry (1st of 2) throws", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("task_audit_append_failed")
    );

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("task_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the session.policy_exception.requested audit entry (2nd of 2) throws", async () => {
    const client = createFakeClient();
    const { dependencies, createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("requested_audit_append_failed"));

    await expect(
      createSessionPolicyExceptionApprovalInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("requested_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ existingSessionRow: null });
    const { createSessionPolicyExceptionApprovalInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createSessionPolicyExceptionApprovalInPostgres({
        ...createInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createSessionPolicyExceptionApprovalInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("updateSessionPolicyExceptionStatusInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    await updateSessionPolicyExceptionStatusInPostgres({
      ...statusInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the approval does not exist", async () => {
    const client = createFakeClient({ approvalForStatusRow: null });
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_policy_exception_approval_not_found", status: 404 });
  });

  it("rejects with 409 when the approval was already reviewed", async () => {
    const client = createFakeClient({
      approvalForStatusRow: {
        external_key: "approval_001",
        payload: approvalPayload({
          exceptionExpiresAt: new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString(),
          reviewedAt: new Date(now.getTime() - 5 * 60 * 1000).toISOString(),
          status: "approved"
        }),
        payload_integrity_version: null,
        payload_sha256: null,
        record_type: "session_policy_exception_approval",
        status: "approved",
        title: "approval_001"
      }
    });
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "session_policy_exception_approval_already_reviewed", status: 409 });
  });

  it("computes exceptionExpiresAt from exceptionTtlHours when approving", async () => {
    const client = createFakeClient();
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    const result = await updateSessionPolicyExceptionStatusInPostgres({
      ...statusInput({ status: "approved" }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("approved");
    expect(result.exceptionExpiresAt).toBe(new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString());
  });

  it("leaves exceptionExpiresAt untouched when rejecting", async () => {
    const client = createFakeClient();
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    const result = await updateSessionPolicyExceptionStatusInPostgres({
      ...statusInput({ status: "rejected" }),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("rejected");
    expect(result.exceptionExpiresAt).toBeUndefined();
  });

  it("records review.task.completed and session.policy_exception.reviewed audit entries on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, updateSessionPolicyExceptionStatusInPostgres } = createHarness();

    await updateSessionPolicyExceptionStatusInPostgres({
      ...statusInput(),
      createPostgresClient: () => client
    });

    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "review.task.completed" })
    );
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "session.policy_exception.reviewed" })
    );
  });

  it("rolls back the transaction when the approval record upsert (1st of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("approval_upsert_failed")
    );

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("approval_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the task record upsert (2nd of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("task_upsert_failed"));

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("task_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the notification record upsert (3rd of 3) throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    (dependencies.upsertOperationalRecord as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("notification_upsert_failed"));

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("notification_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the review.task.completed audit entry (1st of 2) throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("task_audit_append_failed")
    );

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("task_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the session.policy_exception.reviewed audit entry (2nd of 2) throws", async () => {
    const client = createFakeClient();
    const { dependencies, updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("reviewed_audit_append_failed"));

    await expect(
      updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("reviewed_audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ approvalForStatusRow: null });
    const { updateSessionPolicyExceptionStatusInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await updateSessionPolicyExceptionStatusInPostgres({
        ...statusInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected updateSessionPolicyExceptionStatusInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("createSessionPolicyExceptionWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: SessionPolicyExceptionWriteModelDependencies<TestConfig> = {
      appendAuditLogEntry: vi.fn(),
      assertOperationalRecordPayloadDigest: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      enterpriseSessionForRevokeSql: "SELECT 1",
      enterpriseSessionFromRow: vi.fn(),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn(),
      timestampMs: vi.fn(),
      upsertOperationalRecord: vi.fn()
    };

    expect(() => createSessionPolicyExceptionWriteModel(dependencies)).not.toThrow();
  });
});
