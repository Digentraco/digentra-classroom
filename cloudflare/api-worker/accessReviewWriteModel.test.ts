import { describe, expect, it, vi } from "vitest";
import {
  createAccessReviewWriteModel,
  type AccessReviewWriteModelDependencies,
  type EnterpriseRole,
  type EnterpriseSession
} from "./accessReviewWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type EvidencePackets = {
  procurementReadiness: unknown;
  trustEvidence: unknown;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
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
    deviceTrustLevel: "trusted",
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

type FakeClientOptions = {
  candidateReviewRow?: Record<string, unknown> | null;
  completeUpdateRow?: Record<string, unknown> | null;
  countsRow?: Record<string, unknown> | null;
  existingReviewRow?: Record<string, unknown> | null;
  expiredInvitationRows?: Record<string, unknown>[];
  insertRow?: Record<string, unknown> | null;
  rolePermissionRows?: Record<string, unknown>[];
  sessionRows?: Record<string, unknown>[];
  userRows?: Record<string, unknown>[];
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];
  // Tracks the "currently persisted" review row across queries so that a
  // harden flow's internal create-then-complete sequence can read back the
  // review it just inserted, the same way a real transaction would.
  let storedReview: Record<string, unknown> | undefined =
    options.candidateReviewRow ?? options.existingReviewRow ?? undefined;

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

      // Must be checked before the shared "records.payload->'permissions'"
      // marker below, since the counts query's CTE also contains that
      // fragment.
      if (text.includes("WITH privileged_roles AS (")) {
        return {
          rows:
            options.countsRow === undefined
              ? [
                  {
                    active_sessions: 1,
                    deprovisioned_accounts: 0,
                    privileged_accounts: 1,
                    total_staff_accounts: 5,
                    total_student_accounts: 40
                  }
                ]
              : options.countsRow
                ? [options.countsRow]
                : []
        };
      }

      if (text.includes("sessions.device_name")) {
        return { rows: options.sessionRows ?? [] };
      }

      if (text.includes("users.user_type,")) {
        return { rows: options.userRows ?? [] };
      }

      if (text.includes("invitations.expires_at <= $2::timestamptz")) {
        return { rows: options.expiredInvitationRows ?? [] };
      }

      if (text.includes("records.payload->'permissions' ?| $2::text[]")) {
        return { rows: options.rolePermissionRows ?? [] };
      }

      if (text.includes("INSERT INTO enterprise_access_reviews")) {
        const row =
          options.insertRow === undefined
            ? {
                active_sessions: values?.[10],
                created_at: values?.[14],
                deprovisioned_accounts: values?.[12],
                external_key: values?.[3],
                findings: values?.[13],
                period_end: values?.[5],
                period_start: values?.[4],
                privileged_accounts: values?.[11],
                reviewer_external_key: userExternalKey,
                reviewer_name: values?.[6],
                reviewer_roles: values?.[7],
                status: "open",
                total_staff_accounts: values?.[8],
                total_student_accounts: values?.[9]
              }
            : options.insertRow;

        if (row) {
          storedReview = row;
        }

        return { rows: row ? [row] : [] };
      }

      if (text.includes("SET status = 'completed'")) {
        const row =
          options.completeUpdateRow === undefined
            ? storedReview
              ? {
                  ...storedReview,
                  completed_at: values?.[5],
                  completion_note: values?.[4],
                  findings: values?.[2],
                  resolved_finding_count: values?.[3],
                  status: "completed"
                }
              : undefined
            : options.completeUpdateRow;

        if (row) {
          storedReview = row;
        }

        return { rows: row ? [row] : [] };
      }

      if (text.includes("FROM enterprise_access_reviews reviews") && text.includes("reviews.external_key = $2")) {
        const row = options.existingReviewRow === undefined ? storedReview : options.existingReviewRow;

        return { rows: row ? [row] : [] };
      }

      if (text.includes("reviews.status IN ('completed', 'open')")) {
        return {
          rows:
            options.candidateReviewRow === undefined
              ? []
              : options.candidateReviewRow
                ? [options.candidateReviewRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(
  overrides: Partial<AccessReviewWriteModelDependencies<TestConfig, EvidencePackets>> = {}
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
  const enterpriseSessionFromRow = vi.fn((row: unknown) => {
    const r = row as Record<string, unknown>;

    return activeSession({
      deviceName: (r.device_name as string) ?? "Chrome on macOS",
      deviceTrustLevel:
        (r.device_trust_level as EnterpriseSession["deviceTrustLevel"]) ?? "trusted",
      id: (r.external_key as string) ?? "session_001",
      roles: (r.roles as EnterpriseRole[]) ?? ["teacher"],
      userId: (r.user_external_key as string) ?? "teacher_001",
      userName: (r.user_name as string) ?? "Ada Lovelace"
    });
  });
  const enterpriseSessionRolesFromValue = vi.fn(
    (value: unknown): EnterpriseRole[] =>
      Array.isArray(value) && value.length ? (value as EnterpriseRole[]) : ["teacher"]
  );
  const isEnterprisePermission = vi.fn(
    (value: string) =>
      [
        "security.manage",
        "data.manage",
        "billing.manage",
        "implementation.manage",
        "reports.export",
        "roster.manage"
      ].includes(value)
  );
  const isEnterpriseRole = (value: string): value is EnterpriseRole =>
    ["owner", "school_admin", "curriculum_lead", "teacher", "student", "reviewer"].includes(value);
  const readPolicyReadinessEvidencePackets = vi.fn(async () => ({
    procurementReadiness: { ok: true },
    trustEvidence: { ok: true }
  }));
  const timestampMs = vi.fn((value: unknown) => {
    if (typeof value === "string") {
      const parsed = Date.parse(value);

      return Number.isFinite(parsed) ? parsed : undefined;
    }

    return undefined;
  });
  const workerAuditActorRoles = vi.fn((roles: string[]) =>
    roles.filter((role) => isEnterpriseRole(role)).sort((left, right) => left.localeCompare(right))
  );
  const dependencies: AccessReviewWriteModelDependencies<TestConfig, EvidencePackets> = {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    enterpriseSessionFromRow,
    enterpriseSessionRolesFromValue,
    isEnterprisePermission,
    isEnterpriseRole,
    readPolicyReadinessEvidencePackets,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    timestampMs,
    workerAuditActorRoles,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    enterpriseSessionFromRow,
    readPolicyReadinessEvidencePackets,
    timestampMs,
    ...createAccessReviewWriteModel(dependencies)
  };
}

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/access-reviews", { method: "POST" }),
    requestBody: {},
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function completeInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/access-reviews/complete", { method: "POST" }),
    requestBody: { completionNote: "Reviewed all findings." },
    requestId: "req_001",
    reviewId: "access_review_001",
    tenantExternalKey,
    ...overrides
  };
}

function hardenInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/access-reviews/harden", { method: "POST" }),
    requestBody: {},
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("createAccessReviewInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createAccessReviewInPostgres } = createHarness();

    await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before running any review query", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, createAccessReviewInPostgres } = createHarness();

    await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("rejects with 400 when the requested period is invalid", async () => {
    const client = createFakeClient();
    const { createAccessReviewInPostgres } = createHarness();

    await expect(
      createAccessReviewInPostgres({
        ...createInput({
          requestBody: {
            periodEnd: "2023-01-01T00:00:00.000Z",
            periodStart: "2023-06-01T00:00:00.000Z"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
  });

  it("raises a critical finding for an active session on an untrusted device", async () => {
    const client = createFakeClient({
      sessionRows: [
        {
          device_name: "Unknown device",
          device_trust_level: "untrusted",
          external_key: "session_001",
          roles: ["teacher"],
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ]
    });
    const { createAccessReviewInPostgres } = createHarness();

    const result = await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(
      result.findings.some(
        (finding) => finding.userType === "session" && finding.severity === "critical"
      )
    ).toBe(true);
  });

  it("raises a critical finding for an inactive staff account with active sessions", async () => {
    const client = createFakeClient({
      sessionRows: [
        {
          device_name: "Chrome",
          external_key: "session_001",
          roles: ["teacher"],
          user_external_key: "teacher_001",
          user_name: "Ada Lovelace"
        }
      ],
      userRows: [
        {
          external_key: "teacher_001",
          name: "Ada Lovelace",
          roles: ["teacher"],
          status: "deprovisioned",
          user_type: "staff"
        }
      ]
    });
    const { createAccessReviewInPostgres } = createHarness();

    const result = await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(
      result.findings.some(
        (finding) =>
          finding.userType === "teacher" &&
          finding.severity === "critical" &&
          finding.issue.includes("Inactive staff account")
      )
    ).toBe(true);
  });

  it("raises a finding for a privileged role assigned to a broad permission set", async () => {
    const client = createFakeClient({
      rolePermissionRows: [{ permissions: ["security.manage"], role: "teacher" }]
    });
    const { createAccessReviewInPostgres } = createHarness();

    const result = await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(
      result.findings.some(
        (finding) => finding.userType === "role" && finding.severity === "critical"
      )
    ).toBe(true);
  });

  it("raises a warning finding for an expired pending invitation", async () => {
    const client = createFakeClient({
      expiredInvitationRows: [{ email: "old@northview.edu", external_key: "invite_001", name: "Old Invite" }]
    });
    const { createAccessReviewInPostgres } = createHarness();

    const result = await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(
      result.findings.some(
        (finding) => finding.userType === "teacher" && finding.issue.includes("expired")
      )
    ).toBe(true);
  });

  it("rejects with 409 when the insert does not return a matching persisted row", async () => {
    const client = createFakeClient({ insertRow: { external_key: "wrong_id", status: "open" } });
    const { createAccessReviewInPostgres } = createHarness();

    await expect(
      createAccessReviewInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "access_review_not_persisted", status: 409 });
  });

  it("records an access.review.created audit entry and returns the persisted review on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createAccessReviewInPostgres } = createHarness();

    const result = await createAccessReviewInPostgres({
      ...createInput(),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("open");
    expect(result.id).toMatch(/^access_review_/);
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "access.review.created", entityType: "enterprise" })
    );
  });

  it("rolls back the transaction when the review insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("INSERT INTO enterprise_access_reviews")) {
        client.queries.push({ text, values });
        throw new Error("review_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createAccessReviewInPostgres } = createHarness();

    await expect(
      createAccessReviewInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("review_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the access.review.created audit entry throws", async () => {
    const client = createFakeClient();
    const { createAccessReviewInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createAccessReviewInPostgres({
        ...createInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ insertRow: null });
    const { createAccessReviewInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createAccessReviewInPostgres({
        ...createInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createAccessReviewInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("completeAccessReviewInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: now.toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { completeAccessReviewInPostgres } = createHarness();

    await completeAccessReviewInPostgres({
      ...completeInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the review is not found", async () => {
    const client = createFakeClient({ existingReviewRow: null });
    const { completeAccessReviewInPostgres } = createHarness();

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "access_review_not_found", status: 404 });
  });

  it("rejects with 409 when the review is already completed", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        completed_at: now.toISOString(),
        completion_note: "Already done.",
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "completed",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { completeAccessReviewInPostgres } = createHarness();

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "access_review_already_completed", status: 409 });
  });

  it("rejects with 400 when the completion note is missing", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { completeAccessReviewInPostgres } = createHarness();

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput({ requestBody: { completionNote: "" } }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "invalid_request_body", status: 400 });
  });

  it("rejects with 409 when critical findings remain open", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [
          {
            id: "access_finding_1",
            issue: "Critical issue",
            recommendedAction: "Fix it",
            severity: "critical",
            status: "open",
            userType: "role"
          }
        ],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { completeAccessReviewInPostgres } = createHarness();

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput({ requestBody: { completionNote: "Ready.", resolvedFindingIds: [] } }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "access_review_critical_findings_open", status: 409 });
  });

  it("records an access.review.completed audit entry and returns the persisted review on success", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { appendAuditLogEntry, completeAccessReviewInPostgres } = createHarness();

    const result = await completeAccessReviewInPostgres({
      ...completeInput(),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("completed");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "access.review.completed", entityType: "enterprise" })
    );
  });

  it("rolls back the transaction when the completion update throws", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text.includes("SET status = 'completed'")) {
        client.queries.push({ text, values });
        throw new Error("completion_update_failed");
      }

      return innerQuery(text, values);
    };
    const { completeAccessReviewInPostgres } = createHarness();

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("completion_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the access.review.completed audit entry throws", async () => {
    const client = createFakeClient({
      existingReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { completeAccessReviewInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      completeAccessReviewInPostgres({
        ...completeInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ existingReviewRow: null });
    const { completeAccessReviewInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await completeAccessReviewInPostgres({
        ...completeInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected completeAccessReviewInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("hardenAccessReviewReadinessInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { hardenAccessReviewReadinessInPostgres } = createHarness();

    await hardenAccessReviewReadinessInPostgres({
      ...hardenInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("creates a new review when no candidate review exists", async () => {
    const client = createFakeClient();
    const { hardenAccessReviewReadinessInPostgres } = createHarness();

    const result = await hardenAccessReviewReadinessInPostgres({
      ...hardenInput(),
      createPostgresClient: () => client
    });

    expect(result.createdReview).toBe(true);
  });

  it("completes the review when a candidate open review already exists", async () => {
    const client = createFakeClient({
      candidateReviewRow: {
        active_sessions: 1,
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "open",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { hardenAccessReviewReadinessInPostgres } = createHarness();

    const result = await hardenAccessReviewReadinessInPostgres({
      ...hardenInput(),
      createPostgresClient: () => client
    });

    expect(result.createdReview).toBe(false);
    expect(result.completedReview).toBe(true);
    expect(result.review.status).toBe("completed");
  });

  it("does not complete an already-completed candidate review", async () => {
    const client = createFakeClient({
      candidateReviewRow: {
        active_sessions: 1,
        completed_at: now.toISOString(),
        completion_note: "Already reviewed.",
        created_at: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        deprovisioned_accounts: 0,
        external_key: "access_review_001",
        findings: [],
        period_end: now.toISOString(),
        period_start: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString(),
        privileged_accounts: 1,
        reviewer_external_key: "user_001",
        reviewer_name: "Ada Lovelace",
        reviewer_roles: ["teacher"],
        status: "completed",
        total_staff_accounts: 5,
        total_student_accounts: 40
      }
    });
    const { hardenAccessReviewReadinessInPostgres } = createHarness();

    const result = await hardenAccessReviewReadinessInPostgres({
      ...hardenInput(),
      createPostgresClient: () => client
    });

    expect(result.createdReview).toBe(false);
    expect(result.completedReview).toBe(false);
    expect(result.review.status).toBe("completed");
  });

  it("spreads the evidence packets into the result", async () => {
    const client = createFakeClient();
    const { hardenAccessReviewReadinessInPostgres, readPolicyReadinessEvidencePackets } = createHarness();

    const result = await hardenAccessReviewReadinessInPostgres({
      ...hardenInput(),
      createPostgresClient: () => client
    });

    expect(readPolicyReadinessEvidencePackets).toHaveBeenCalled();
    expect(result.procurementReadiness).toEqual({ ok: true });
    expect(result.trustEvidence).toEqual({ ok: true });
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient();
    const { hardenAccessReviewReadinessInPostgres, dependencies } = createHarness();
    (dependencies.authorizeWorkerSessionForRoute as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("auth_failed")
    );
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await hardenAccessReviewReadinessInPostgres({
        ...hardenInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected hardenAccessReviewReadinessInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("createAccessReviewWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: AccessReviewWriteModelDependencies<TestConfig, EvidencePackets> = {
      appendAuditLogEntry: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      enterpriseSessionFromRow: vi.fn(),
      enterpriseSessionRolesFromValue: vi.fn(),
      isEnterprisePermission: vi.fn(),
      isEnterpriseRole: (value: string): value is EnterpriseRole => value === "teacher",
      readPolicyReadinessEvidencePackets: vi.fn(),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn(),
      timestampMs: vi.fn(),
      workerAuditActorRoles: vi.fn()
    };

    expect(() => createAccessReviewWriteModel(dependencies)).not.toThrow();
  });
});
