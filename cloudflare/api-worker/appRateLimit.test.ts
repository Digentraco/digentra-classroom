import { describe, expect, it, vi } from "vitest";
import {
  enforceWorkerAppRateLimit,
  workerAppRateLimitCounterSql
} from "./appRateLimit";
import { sha256Hex } from "./cryptoPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const now = new Date("2026-07-09T20:15:42.000Z");
const config = {
  workerAppRateLimitMax: 2,
  workerAppRateLimitStore: "postgres" as const,
  workerAppRateLimitWindowMs: 60_000
};

function request(requestId = "api_request-01"): Request {
  return new Request("https://api.digentra.example/api/enterprise/snapshot", {
    headers: {
      "X-Digentra-Request-Id": requestId
    }
  });
}

describe("Worker app rate limit", () => {
  it("does not touch PostgreSQL when the configured store is disabled", async () => {
    const query = vi.fn();

    await enforceWorkerAppRateLimit({
      authority: { userExternalKey: "user_001" },
      client: { query },
      config: {
        ...config,
        workerAppRateLimitStore: "disabled"
      },
      now,
      request: request(),
      tenantExternalKey: "tenant_northview"
    });

    expect(query).not.toHaveBeenCalled();
  });

  it("increments a deterministic tenant/actor/window scope", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ requestCount: 1 }]
    });
    const scopeKeyPreview =
      "tenant:tenant_northview:actor:user_001:route:enterprise-api";
    const windowStart = new Date("2026-07-09T20:15:00.000Z");

    await enforceWorkerAppRateLimit({
      authority: { userExternalKey: "user_001" },
      client: { query },
      config,
      now,
      request: request(),
      tenantExternalKey: "tenant_northview"
    });

    expect(query).toHaveBeenCalledWith(workerAppRateLimitCounterSql, [
      `sha256:${await sha256Hex(scopeKeyPreview)}`,
      scopeKeyPreview,
      "tenant_northview",
      "user_001",
      windowStart,
      new Date("2026-07-09T20:16:00.000Z"),
      2,
      60_000,
      "api_request-01",
      now.getTime()
    ]);
  });

  it("redacts malformed identity references and request ids before persistence", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ requestCount: 1 }] });

    await enforceWorkerAppRateLimit({
      authority: { userExternalKey: "user with spaces" },
      client: { query },
      config,
      now,
      request: request("request with spaces"),
      tenantExternalKey: "tenant/with/slashes"
    });

    const values = query.mock.calls[0]?.[1];
    expect(values?.[1]).toBe("tenant:unscoped:actor:unscoped:route:enterprise-api");
    expect(values?.[2]).toBe("unscoped");
    expect(values?.[3]).toBe("unscoped");
    expect(values?.[8]).toBeNull();
  });

  it("returns the bounded 429 response error after the limit is exceeded", async () => {
    const client = {
      query: vi.fn().mockResolvedValue({ rows: [{ requestCount: 3 }] })
    };

    await expect(
      enforceWorkerAppRateLimit({
        authority: { userExternalKey: "user_001" },
        client,
        config,
        now,
        request: request(),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_exceeded",
      status: 429
    } satisfies Partial<WorkerAuthorizationError>);
  });

  it("fails closed when PostgreSQL does not return a finite request count", async () => {
    const client = {
      query: vi.fn().mockResolvedValue({ rows: [{ requestCount: "not-a-number" }] })
    };

    await expect(
      enforceWorkerAppRateLimit({
        authority: { userExternalKey: "user_001" },
        client,
        config,
        now,
        request: request(),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    } satisfies Partial<WorkerAuthorizationError>);
  });
});
