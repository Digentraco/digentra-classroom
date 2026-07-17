import { describe, expect, it, vi } from "vitest";
import {
  enforceWorkerAppRateLimit,
  enforceWorkerEnterpriseNetworkRateLimit,
  enforceWorkerInvitationFailureRateLimit,
  workerAppRateLimitCounterSql,
  workerEnterpriseNetworkRateLimitCounterSql,
  workerTrustedNetworkPeer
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

function networkRequest(input: {
  path: string;
  requestId?: string;
  trustedPeer?: string;
  xForwardedFor?: string;
  xRealIp?: string;
}): Request {
  const headers = new Headers({
    "X-Digentra-Request-Id": input.requestId ?? "api_request-01"
  });

  if (input.trustedPeer !== undefined) {
    headers.set("CF-Connecting-IP", input.trustedPeer);
  }
  if (input.xForwardedFor !== undefined) {
    headers.set("X-Forwarded-For", input.xForwardedFor);
  }
  if (input.xRealIp !== undefined) {
    headers.set("X-Real-IP", input.xRealIp);
  }

  return new Request(`https://api.digentra.example${input.path}`, {
    headers,
    method: "POST"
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

  it("accepts only Cloudflare's bounded connecting peer and ignores spoofable forwarding headers", () => {
    expect(
      workerTrustedNetworkPeer(
        networkRequest({
          path: "/api/enterprise/auth/sso-session",
          xForwardedFor: "198.51.100.20, 198.51.100.21",
          xRealIp: "198.51.100.22"
        })
      )
    ).toBeNull();

    expect(
      workerTrustedNetworkPeer(
        networkRequest({
          path: "/api/enterprise/auth/sso-session",
          trustedPeer: " 203.0.113.10 ",
          xForwardedFor: "198.51.100.20",
          xRealIp: "198.51.100.22"
        })
      )
    ).toBe("203.0.113.10");

    expect(
      workerTrustedNetworkPeer(
        networkRequest({
          path: "/api/enterprise/auth/sso-session",
          trustedPeer: "not-an-ip"
        })
      )
    ).toBeNull();
  });

  it("rate-limits SSO bootstrap by hashed peer, tenant, and operation without persisting raw identifiers", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ requestCount: 1 }] });
    const networkPeer = "203.0.113.10";
    const hashedPeer = await sha256Hex(networkPeer);
    const tenantExternalKey = "tenant_northview";
    const hashedTenant = await sha256Hex(tenantExternalKey);
    const scopeKeyPreview =
      `network:sha256:${hashedPeer}:route:enterprise-api:operation:sso-bootstrap:tenant:sha256:${hashedTenant}`;

    await enforceWorkerEnterpriseNetworkRateLimit({
      client: { query },
      config,
      now,
      operation: "sso-bootstrap",
      request: networkRequest({
        path: "/api/enterprise/auth/sso-session",
        trustedPeer: networkPeer
      }),
      tenantExternalKey
    });

    expect(query).toHaveBeenCalledWith(workerEnterpriseNetworkRateLimitCounterSql, [
      `sha256:${await sha256Hex(scopeKeyPreview)}`,
      scopeKeyPreview,
      new Date("2026-07-09T20:15:00.000Z"),
      new Date("2026-07-09T20:16:00.000Z"),
      2,
      60_000,
      "api_request-01",
      now.getTime()
    ]);
    expect(JSON.stringify(query.mock.calls)).not.toContain(networkPeer);
    expect(JSON.stringify(query.mock.calls)).not.toContain(tenantExternalKey);
  });

  it("isolates network counters across tenants and protected operations", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ requestCount: 1 }] });
    const sharedPeer = "203.0.113.10";

    await enforceWorkerEnterpriseNetworkRateLimit({
      client: { query },
      config,
      now,
      operation: "sso-bootstrap",
      request: networkRequest({
        path: "/api/enterprise/auth/sso-session",
        trustedPeer: sharedPeer
      }),
      tenantExternalKey: "tenant_northview"
    });
    await enforceWorkerEnterpriseNetworkRateLimit({
      client: { query },
      config,
      now,
      operation: "sso-bootstrap",
      request: networkRequest({
        path: "/api/enterprise/auth/sso-session",
        trustedPeer: sharedPeer
      }),
      tenantExternalKey: "tenant_southview"
    });
    await enforceWorkerEnterpriseNetworkRateLimit({
      client: { query },
      config,
      now,
      operation: "clerk-webhook",
      request: networkRequest({
        path: "/api/enterprise/clerk/webhook",
        trustedPeer: sharedPeer
      }),
      tenantExternalKey: "tenant_northview"
    });

    const scopePreviews = query.mock.calls.map((call) => call[1]?.[1]);
    expect(new Set(scopePreviews).size).toBe(3);
    expect(JSON.stringify(scopePreviews)).not.toContain(sharedPeer);
    expect(JSON.stringify(scopePreviews)).not.toContain("tenant_northview");
    expect(JSON.stringify(scopePreviews)).not.toContain("tenant_southview");
  });

  it("fails closed before PostgreSQL when no trusted Cloudflare peer is available", async () => {
    const query = vi.fn();

    await expect(
      enforceWorkerEnterpriseNetworkRateLimit({
        client: { query },
        config,
        now,
        operation: "sso-bootstrap",
        request: networkRequest({
          path: "/api/enterprise/auth/sso-session",
          xForwardedFor: "203.0.113.10",
          xRealIp: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    } satisfies Partial<WorkerAuthorizationError>);
    expect(query).not.toHaveBeenCalled();
  });

  it("fails closed when the declared operation does not match the request route", async () => {
    const query = vi.fn();

    await expect(
      enforceWorkerEnterpriseNetworkRateLimit({
        client: { query },
        config,
        now,
        operation: "clerk-webhook",
        request: networkRequest({
          path: "/api/enterprise/auth/sso-session",
          trustedPeer: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    } satisfies Partial<WorkerAuthorizationError>);
    expect(query).not.toHaveBeenCalled();
  });

  it("fails SSO bootstrap closed when its PostgreSQL network counter exceeds the limit", async () => {
    const client = {
      query: vi.fn().mockResolvedValue({ rows: [{ requestCount: 3 }] })
    };

    await expect(
      enforceWorkerEnterpriseNetworkRateLimit({
        client,
        config,
        now,
        operation: "sso-bootstrap",
        request: networkRequest({
          path: "/api/enterprise/auth/sso-session",
          trustedPeer: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_exceeded",
      status: 429
    } satisfies Partial<WorkerAuthorizationError>);
  });

  it("counts invitation-code failures by hashed peer, tenant, and invitation with a five-attempt cap", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ requestCount: 1 }] });
    const networkPeer = "203.0.113.10";
    const tenantExternalKey = "tenant_northview";
    const invitationId = "invite_001";
    const scopeKeyPreview =
      `network:sha256:${await sha256Hex(networkPeer)}:route:enterprise-api:` +
      `operation:invitation-accept-failure:tenant:sha256:${await sha256Hex(tenantExternalKey)}:` +
      `invitation:sha256:${await sha256Hex(invitationId)}`;

    await enforceWorkerInvitationFailureRateLimit({
      client: { query },
      config: {
        ...config,
        workerAppRateLimitMax: 120
      },
      invitationId,
      now,
      request: networkRequest({
        path: "/api/enterprise/auth/accept-invitation",
        trustedPeer: networkPeer
      }),
      tenantExternalKey
    });

    expect(query).toHaveBeenCalledWith(workerEnterpriseNetworkRateLimitCounterSql, [
      `sha256:${await sha256Hex(scopeKeyPreview)}`,
      scopeKeyPreview,
      new Date("2026-07-09T20:15:00.000Z"),
      new Date("2026-07-09T20:16:00.000Z"),
      5,
      60_000,
      "api_request-01",
      now.getTime()
    ]);
    expect(JSON.stringify(query.mock.calls)).not.toContain(networkPeer);
    expect(JSON.stringify(query.mock.calls)).not.toContain(tenantExternalKey);
    expect(JSON.stringify(query.mock.calls)).not.toContain(invitationId);
  });

  it("fails invitation-code budgeting closed without a trusted peer and at the sixth failure", async () => {
    const missingPeerQuery = vi.fn();

    await expect(
      enforceWorkerInvitationFailureRateLimit({
        client: { query: missingPeerQuery },
        config: { ...config, workerAppRateLimitMax: 120 },
        invitationId: "invite_001",
        now,
        request: networkRequest({
          path: "/api/enterprise/auth/accept-invitation",
          xForwardedFor: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    } satisfies Partial<WorkerAuthorizationError>);
    expect(missingPeerQuery).not.toHaveBeenCalled();

    await expect(
      enforceWorkerInvitationFailureRateLimit({
        client: {
          query: vi.fn().mockResolvedValue({ rows: [{ requestCount: 6 }] })
        },
        config: { ...config, workerAppRateLimitMax: 120 },
        invitationId: "invite_001",
        now,
        request: networkRequest({
          path: "/api/enterprise/auth/accept-invitation",
          trustedPeer: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_exceeded",
      status: 429
    } satisfies Partial<WorkerAuthorizationError>);
  });

  it.each([
    { label: "no RETURNING row", rows: [] },
    { label: "missing count", rows: [{}] },
    { label: "null count", rows: [{ requestCount: null }] },
    { label: "empty count", rows: [{ requestCount: "" }] },
    { label: "zero count", rows: [{ requestCount: 0 }] }
  ])("fails the network limiter closed for $label", async ({ rows }) => {
    const client = {
      query: vi.fn().mockResolvedValue({ rows })
    };

    await expect(
      enforceWorkerEnterpriseNetworkRateLimit({
        client,
        config,
        now,
        operation: "sso-bootstrap",
        request: networkRequest({
          path: "/api/enterprise/auth/sso-session",
          trustedPeer: "203.0.113.10"
        }),
        tenantExternalKey: "tenant_northview"
      })
    ).rejects.toMatchObject({
      code: "worker_rate_limit_unavailable",
      status: 503
    } satisfies Partial<WorkerAuthorizationError>);
  });
});
