import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import { createHash } from "crypto";
import apiWorker, { createApiWorkerApp, type ApiWorkerBindings, type PostgresClientLike } from "./api-worker";
import { legacyIdToUuid } from "../server/db/legacyIds";

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_WORKER_ALLOWED_HOSTS: "api.digentra.example",
  API_WORKER_DEPLOYMENT_ID: "api-worker-preview-sha",
  API_WORKER_FRAME_ANCESTORS: "'none'",
  API_WORKER_HSTS_MAX_AGE: "63072000",
  API_WORKER_RELEASE_CHANNEL: "production",
  API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  APP_ENV: "production",
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
  ENABLE_WORKER_CONTINUITY_READ_MODEL: "false",
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "false",
  ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true"
} satisfies ApiWorkerBindings;

type RecordedQuery = {
  text: string;
  values?: readonly unknown[];
};

type WorkerSessionProofFixture = {
  expiresAt: string;
  hash: string;
  payload: {
    audience: string;
    createdAt: string;
    expiresAt: string;
    sessionId: string;
    tenantId: string;
    userId: string;
    version: 1;
  };
  token: string;
};

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function createWorkerSessionProof(
  overrides: Partial<WorkerSessionProofFixture["payload"]> = {}
): WorkerSessionProofFixture {
  const payload = {
    audience: "digentra-classroom-api",
    createdAt: "2026-06-25T09:00:00.000Z",
    expiresAt: "2036-06-25T09:00:00.000Z",
    sessionId: "session_worker_valid",
    tenantId: "tenant_northview",
    userId: "user_admin",
    version: 1 as const,
    ...overrides
  };
  const token = `dst1.${base64UrlJson(payload)}.${"a".repeat(43)}`;

  return {
    expiresAt: payload.expiresAt,
    hash: `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`,
    payload,
    token
  };
}

function sessionAuthorityRow(input: {
  proof: WorkerSessionProofFixture;
  roles?: string[];
  status?: string;
  userStatus?: string;
}): QueryResultRow {
  return {
    expires_at: new Date(input.proof.expiresAt),
    external_key: input.proof.payload.sessionId,
    revoked_at: null,
    roles: input.roles ?? ["school_admin"],
    status: input.status ?? "active",
    token_hash: input.proof.hash,
    user_external_key: input.proof.payload.userId,
    user_status: input.userStatus ?? "active"
  };
}

function serviceHealthPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true",
    ...overrides
  };
}

function continuityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_CONTINUITY_READ_MODEL: "true",
    ...overrides
  };
}

function fakePostgresClient(input: {
  continuityRows?: QueryResultRow[];
  failContinuitySelect?: boolean;
  failServiceHealthSelect?: boolean;
  permissionAllowed?: boolean;
  rows?: QueryResultRow[];
  sessionRows?: QueryResultRow[];
} = {}) {
  const calls: RecordedQuery[] = [];
  const connect = vi.fn(async () => {});
  const end = vi.fn(async () => {});
  const query = vi.fn(
    async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });

      if (
        input.failServiceHealthSelect &&
        text.includes("record_type = 'service_health_check'")
      ) {
        throw new Error("simulated service-health read-model failure");
      }

      if (
        input.failContinuitySelect &&
        text.includes("record_type = ANY($2::text[])")
      ) {
        throw new Error("simulated continuity read-model failure");
      }

      if (text.includes("FROM enterprise_sessions")) {
        return {
          rows: input.sessionRows ?? []
        };
      }

      if (text.includes("record_type = 'role_permission'")) {
        return {
          rows: [
            {
              allowed: input.permissionAllowed ?? true
            }
          ]
        };
      }

      if (text.includes("record_type = ANY($2::text[])")) {
        return {
          rows: input.continuityRows ?? []
        };
      }

      return {
        rows: text.includes("record_type = 'service_health_check'")
          ? input.rows ?? []
          : []
      };
    }
  );
  const client: PostgresClientLike = {
    connect,
    end,
    query
  };

  return {
    calls,
    client,
    connect,
    end,
    query
  };
}

function context() {
  return {
    passThroughOnException: vi.fn(),
    props: {},
    waitUntil: vi.fn()
  };
}

describe("Cloudflare API Worker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {
    const executionContext = context();
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health", {
        headers: {
          Origin: "https://app.digentra.example"
        }
      }),
      env,
      executionContext
    );

    await expect(response.json()).resolves.toEqual({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      runtime: "cloudflare-workers",
      service: "digentra-classroom-api",
      tenantDataQueryCache: "disabled"
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare-workers");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("api-worker-preview-sha");
    expect(response.headers.get("X-Digentra-Request-Id")).toBeTruthy();
    expect(executionContext.waitUntil).toHaveBeenCalledOnce();
  });

  it("rejects hosts outside the API Worker allowlist", async () => {
    const response = await apiWorker.fetch(
      new Request("https://evil.digentra.example/api/enterprise/health"),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
    expect(response.status).toBe(421);
  });

  it("fails closed when a raw database URL is accidentally bound to the Worker", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health"),
      {
        ...env,
        DATABASE_URL: "postgres://must-not-be-in-worker-env"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "forbidden_worker_secret_binding",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires Hyperdrive for production readiness without exposing the connection string", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        HYPERDRIVE: undefined
      },
      context()
    );
    const body = await response.json();

    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(response.status).toBe(503);
  });

  it("keeps tenant-scoped Hyperdrive query caching fail-closed", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(response.status).toBe(503);
  });

  it("keeps the service-health read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the continuity read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_continuity_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires a session proof before production service-health reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      {
        ...env,
        ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before continuity reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires an explicit tenant header before issuing service-health SQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health"),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads service-health through Hyperdrive with tenant RLS context and no tenant cache headers", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      rows: [
        {
          external_key: "svc_resources",
          payload: {
            category: "learning",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["Resource read model is within latency budget."],
            id: "svc_resources",
            latencyMs: 40,
            name: "Resource Read Model",
            ownerRole: "platform_ops",
            status: "operational",
            uptimePercent: 100
          },
          status: "operational",
          title: "Resource Read Model",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "svc_ai_gateway",
          payload: {
            action: "Review provider failover queue before promotion.",
            category: "ai",
            checkedAt: "2026-06-25T09:05:00.000Z",
            evidence: ["Gemini latency is elevated in the last probe."],
            id: "svc_ai_gateway",
            latencyMs: 220,
            name: "AI Provider Gateway",
            ownerRole: "ai_ops",
            status: "degraded",
            uptimePercent: 98
          },
          status: "operational",
          title: "AI Provider Gateway",
          updated_at: new Date("2026-06-25T09:05:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        averageUptimePercent: number;
        checks: { id: string; status: string; tenantId: string }[];
        degraded: number;
        operational: number;
        p95LatencyMs: number;
        recommendedActions: string[];
        servicesTotal: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      averageUptimePercent: 99,
      degraded: 1,
      operational: 1,
      p95LatencyMs: 220,
      servicesTotal: 2,
      status: "degraded",
      tenantId: "tenant_northview"
    });
    expect(body.summary.checks.map((check) => check.id)).toEqual([
      "svc_ai_gateway",
      "svc_resources"
    ]);
    expect(body.summary.checks.every((check) => check.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Review provider failover queue before promotion."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'service_health_check'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads continuity through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      continuityRows: [
        {
          external_key: "backup_daily",
          payload: {
            completedAt: "2026-06-25T08:20:00.000Z",
            encrypted: true,
            evidence: ["Encrypted backup manifest verified."],
            id: "backup_daily",
            recordCount: 1200,
            retentionUntil: "2026-09-25T08:20:00.000Z",
            rpoMinutes: 30,
            scope: "tenant_state",
            startedAt: "2026-06-25T08:00:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          record_type: "continuity_backup",
          status: "completed",
          title: "Daily Backup",
          updated_at: new Date("2026-06-25T08:20:00.000Z")
        },
        {
          external_key: "restore_daily",
          payload: {
            backupRunId: "backup_daily",
            evidence: ["Restore drill evidence archived."],
            id: "restore_daily",
            recoveredRecords: 1200,
            rtoMinutes: 25,
            status: "passed",
            testedAt: "2026-06-25T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          record_type: "restore_drill",
          status: "passed",
          title: "Daily Restore Drill",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        backupRuns: number;
        completedBackups: number;
        encryptedBackups: number;
        failedBackups: number;
        latestBackupAt?: string;
        latestRestoreDrillAt?: string;
        latestRestoreDrillStatus?: string;
        recommendedActions: string[];
        retainedBackups: number;
        rpoMinutes?: number;
        rtoMinutes?: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      backupRuns: 1,
      completedBackups: 1,
      encryptedBackups: 1,
      failedBackups: 0,
      latestBackupAt: "2026-06-25T08:20:00.000Z",
      latestRestoreDrillAt: "2026-06-25T09:00:00.000Z",
      latestRestoreDrillStatus: "passed",
      retainedBackups: 1,
      rpoMinutes: 30,
      rtoMinutes: 25,
      status: "ready",
      tenantId: "tenant_northview"
    });
    expect(body.summary.recommendedActions).toEqual([]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["continuity_backup", "restore_drill"]
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the session lacks enterprise.read permission", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      permissionAllowed: false,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["student"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          Authorization: `Bearer ${sessionProof.token}`,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(response.status).toBe(403);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the token hash is not authoritative in PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient();
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_invalid",
      success: false
    });
    expect(response.status).toBe(401);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back service-health transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failServiceHealthSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "service_health_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });
});
