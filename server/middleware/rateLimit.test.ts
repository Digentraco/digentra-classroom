import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RuntimeConfig } from "../config/runtimeConfig";
import { signEnterpriseSessionToken } from "../enterprise/enterpriseSessionTokens";
import {
  createMemoryRateLimitStore,
  createPostgresRateLimitStore,
  createRateLimitMiddleware,
  resetRateLimitBucketsForTests,
  type RateLimitStore
} from "./rateLimit";

const originalSessionSecret = process.env.ENTERPRISE_SESSION_TOKEN_SECRET;
const originalSessionAudience = process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE;

const baseConfig: RuntimeConfig = {
  allowRoleOverride: false,
  allowedCorsOrigins: [],
  isProduction: true,
  model: "gpt-5.4",
  port: 8787,
  productionSignals: ["NODE_ENV=production"],
  rateLimitMax: 2,
  rateLimitStore: "memory",
  rateLimitWindowMs: 60_000,
  useDemoGeneration: false
};

function restoreEnvValue(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

function createMockRequest(input: {
  headers?: Record<string, string>;
  method?: string;
  path?: string;
  remoteAddress?: string;
} = {}): Request {
  const headers = Object.fromEntries(
    Object.entries(input.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return headers[name.toLowerCase()];
    },
    headers,
    ip: "198.51.100.20",
    method: input.method ?? "POST",
    path: input.path ?? "/api/enterprise/snapshot",
    socket: {
      remoteAddress: input.remoteAddress ?? "203.0.113.10"
    }
  } as unknown as Request;
}

function createMockResponse(): Response & {
  body?: unknown;
  headers: Map<string, string>;
  statusCodeValue?: number;
} {
  const headers = new Map<string, string>();
  const response = {
    headers,
    locals: {},
    setHeader: vi.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
      return response;
    }),
    status: vi.fn((statusCode: number) => {
      response.statusCodeValue = statusCode;
      return response;
    }),
    json: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    })
  } as unknown as Response & {
    body?: unknown;
    headers: Map<string, string>;
    statusCodeValue?: number;
  };

  return response;
}

async function runMiddleware(request: Request, store?: RateLimitStore) {
  const middleware = createRateLimitMiddleware(baseConfig, {
    store: store ?? createMemoryRateLimitStore()
  });
  const response = createMockResponse();
  const next: NextFunction = vi.fn();

  await middleware(request, response, next);

  return { next, response };
}

function signedSessionToken(input: {
  sessionId?: string;
  tenantId?: string;
  userId?: string;
} = {}): string {
  process.env.ENTERPRISE_SESSION_TOKEN_SECRET = "unit-session-secret-12345678901234567890";
  process.env.ENTERPRISE_SESSION_TOKEN_AUDIENCE = "digentra-classroom-api";

  return signEnterpriseSessionToken({
    createdAt: "2026-06-23T00:00:00.000Z",
    deviceName: "Unit test",
    expiresAt: "2099-01-01T00:00:00.000Z",
    id: input.sessionId ?? "session_rate_limit",
    ipAddress: "203.0.113.10",
    lastSeenAt: "2026-06-23T00:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: input.tenantId ?? "tenant_northview",
    userEmail: "teacher@example.edu",
    userId: input.userId ?? "user_teacher",
    userName: "Teacher One"
  });
}

describe("rate limit middleware", () => {
  afterEach(() => {
    resetRateLimitBucketsForTests();
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_SECRET", originalSessionSecret);
    restoreEnvValue("ENTERPRISE_SESSION_TOKEN_AUDIENCE", originalSessionAudience);
    vi.restoreAllMocks();
  });

  it("does not let spoofed enterprise identity headers create fresh buckets", async () => {
    const store = createMemoryRateLimitStore();
    const first = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-tenant-id": "tenant_a",
          "x-digentra-user-id": "user_001",
          "x-forwarded-for": "192.0.2.10"
        }
      }),
      store
    );
    const second = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-id": "session_changed",
          "x-digentra-tenant-id": "tenant_b",
          "x-digentra-user-id": "user_999",
          "x-forwarded-for": "192.0.2.11"
        }
      }),
      store
    );
    const third = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-id": "session_changed_again",
          "x-digentra-tenant-id": "tenant_c",
          "x-digentra-user-id": "user_888",
          "x-forwarded-for": "192.0.2.12",
          "x-digentra-request-id": "req_rate_limit_spoof"
        }
      }),
      store
    );

    expect(first.next).toHaveBeenCalledOnce();
    expect(second.next).toHaveBeenCalledOnce();
    expect(third.next).not.toHaveBeenCalled();
    expect(third.response.status).toHaveBeenCalledWith(429);
    expect(third.response.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(third.response.headers.get("x-ratelimit-store")).toBe("memory");
    expect(third.response.headers.get("x-digentra-request-id")).toBe("req_rate_limit_spoof");
  });

  it("uses signed enterprise session proofs for tenant actor route quotas", async () => {
    const store = createMemoryRateLimitStore();
    const token = signedSessionToken();
    const first = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-token": token,
          "x-digentra-tenant-id": "spoofed_tenant",
          "x-digentra-user-id": "spoofed_user"
        },
        remoteAddress: "203.0.113.10"
      }),
      store
    );
    const second = await runMiddleware(
      createMockRequest({
        headers: {
          authorization: `Bearer ${token}`,
          "x-digentra-tenant-id": "tenant_changed",
          "x-digentra-user-id": "user_changed"
        },
        remoteAddress: "198.51.100.44"
      }),
      store
    );
    const third = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-token": token
        },
        remoteAddress: "198.51.100.45"
      }),
      store
    );

    expect(first.next).toHaveBeenCalledOnce();
    expect(second.next).toHaveBeenCalledOnce();
    expect(third.next).not.toHaveBeenCalled();
    expect(third.response.status).toHaveBeenCalledWith(429);
  });

  it("does not echo unsafe client request ids in rate-limit responses", async () => {
    const store = createMemoryRateLimitStore();
    await runMiddleware(createMockRequest(), store);
    await runMiddleware(createMockRequest(), store);

    const result = await runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-request-id": "req_bad raw-request-id-secret"
        }
      }),
      store
    );
    const payload = result.response.body as {
      errorInfo: { requestId: string };
      requestId: string;
    };
    const serializedPayload = JSON.stringify(payload);

    expect(result.next).not.toHaveBeenCalled();
    expect(result.response.status).toHaveBeenCalledWith(429);
    expect(payload.requestId).toMatch(/^api_/);
    expect(payload.errorInfo.requestId).toBe(payload.requestId);
    expect(result.response.headers.get("x-digentra-request-id")).toBe(payload.requestId);
    expect(serializedPayload).not.toContain("raw-request-id-secret");
    expect(result.response.headers.get("x-digentra-request-id")).not.toContain(
      "raw-request-id-secret"
    );
  });

  it("normalizes IPv4-mapped peer addresses into the same bucket", async () => {
    const store = createMemoryRateLimitStore();
    const first = await runMiddleware(
      createMockRequest({
        remoteAddress: "::ffff:203.0.113.44"
      }),
      store
    );
    const second = await runMiddleware(
      createMockRequest({
        remoteAddress: "203.0.113.44"
      }),
      store
    );
    const third = await runMiddleware(
      createMockRequest({
        remoteAddress: "203.0.113.44"
      }),
      store
    );

    expect(first.next).toHaveBeenCalledOnce();
    expect(second.next).toHaveBeenCalledOnce();
    expect(third.next).not.toHaveBeenCalled();
    expect(third.response.statusCodeValue).toBe(429);
  });

  it("fails closed when the configured shared rate-limit store is unavailable", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const unavailableStore: RateLimitStore = {
      increment: vi.fn().mockRejectedValue(new Error("database unavailable"))
    };
    const result = await runMiddleware(createMockRequest(), unavailableStore);
    const payload = result.response.body as {
      errorInfo: { code: string; status: number };
    };

    expect(result.next).not.toHaveBeenCalled();
    expect(result.response.status).toHaveBeenCalledWith(503);
    expect(payload.errorInfo).toMatchObject({
      code: "rate_limit_unavailable",
      status: 503
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("\"code\":\"rate_limit_store_error\"")
    );
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("database unavailable"));
  });

  it("writes distributed counters with atomic PostgreSQL upsert semantics", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          requestCount: 3,
          resetAt: new Date("2026-06-23T00:01:00.000Z")
        }
      ]
    });
    const store = createPostgresRateLimitStore({ query } as unknown as Pool);
    const decision = await store.increment({
      actorRef: "user_teacher",
      keyHash: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      kind: "signed-session",
      limit: 2,
      networkPeer: "203.0.113.10",
      nowMs: Date.parse("2026-06-23T00:00:10.000Z"),
      requestId: "req_pg_rate_limit",
      routeClass: "enterprise-api",
      scopeKey: "tenant:tenant_northview:actor:user_teacher:route:enterprise-api",
      scopeKeyPreview: "tenant:tenant_northview:actor:user_teacher:route:enterprise-api",
      tenantRef: "tenant_northview",
      windowMs: 60_000
    });

    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0]?.[0])).toContain("ON CONFLICT (scope_key_hash, window_start_at)");
    expect(String(query.mock.calls[0]?.[0])).toContain("blocked_count");
    expect(String(query.mock.calls[0]?.[0])).toContain("first_seen_at");
    expect(query.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining([
        "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "tenant:tenant_northview:actor:user_teacher:route:enterprise-api",
        "enterprise-api",
        "signed-session",
        "tenant_northview",
        "user_teacher",
        2,
        60_000,
        "req_pg_rate_limit"
      ])
    );
    expect(query.mock.calls[0]?.[1]).toHaveLength(12);
    expect(query.mock.calls[0]?.[1]?.[11]).toBe(Date.parse("2026-06-23T00:00:10.000Z"));
    expect(decision.allowed).toBe(false);
    expect(decision.backend).toBe("postgres");
    expect(decision.remaining).toBe(0);
  });

  it("does not rate-limit CORS preflight requests", async () => {
    const result = await runMiddleware(
      createMockRequest({
        method: "OPTIONS"
      })
    );

    expect(result.next).toHaveBeenCalledOnce();
    expect(result.response.status).not.toHaveBeenCalled();
  });
});
