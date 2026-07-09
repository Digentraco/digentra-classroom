import { describe, expect, it, vi } from "vitest";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import { issueWorkerDatabaseSessionProof } from "./sessionPrimitives";
import {
  createSessionAuthority,
  workerRoleAnyPermissionSql,
  workerRolePermissionSql,
  workerSessionAuthoritySql
} from "./sessionAuthority";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  workerAppRateLimitStore: "postgres";
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const userUuid = "22222222-2222-2222-2222-222222222222";
const audience = "digentra-classroom-api";
const sessionId = "session_001";
const userId = "user_admin";
const expiresAt = "2099-07-09T20:00:00.000Z";
const now = new Date("2026-07-09T20:00:00.000Z");

type FakeClientOptions = {
  permissionAllowed?: boolean;
  sessionRow?: Record<string, unknown>;
};

function queryKind(text: string): string {
  if (text === workerSessionAuthoritySql) {
    return "session-authority";
  }

  if (text === workerRolePermissionSql) {
    return "role-permission";
  }

  if (text === workerRoleAnyPermissionSql) {
    return "role-any-permission";
  }

  return "unknown";
}

function createFakeClient(events: string[], options: FakeClientOptions) {
  const queries: QueryCall[] = [];
  const client: PostgresClientLike & { queries: QueryCall[] } = {
    queries,
    async connect() {},
    async end() {},
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const kind = queryKind(text);
      events.push(`query:${kind}`);
      queries.push({ text, values });

      if (kind === "session-authority") {
        return { rows: options.sessionRow ? [options.sessionRow] : [] };
      }

      if (kind === "role-permission" || kind === "role-any-permission") {
        return { rows: [{ allowed: options.permissionAllowed ?? true }] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };

  return client;
}

function authorizationError(status: number, code: string) {
  return Object.assign(new Error(code), { code, status });
}

async function createHarness(options: FakeClientOptions = {}) {
  const issued = await issueWorkerDatabaseSessionProof({
    audience,
    createdAt: now.toISOString(),
    expiresAt,
    sessionId,
    tenantId: tenantExternalKey,
    userId
  });
  const events: string[] = [];
  const sessionRow =
    options.sessionRow === undefined
      ? {
          expires_at: expiresAt,
          external_key: sessionId,
          revoked_at: null,
          roles: ["district_admin"],
          status: "active",
          token_hash: issued.sessionTokenHash,
          user_external_key: userId,
          user_id: userUuid,
          user_name: "Admin User",
          user_organization_unit_external_key: "org_district",
          user_organization_unit_name: "District Office",
          user_status: "active"
        }
      : options.sessionRow;
  const client = createFakeClient(events, {
    ...options,
    sessionRow
  });
  const dependencies = {
    createAuthorizationError: vi.fn(authorizationError),
    enforceAppRateLimit: vi.fn(async () => {
      events.push("rate-limit");
    }),
    timestampMs: vi.fn((value: unknown) => {
      const parsed = Date.parse(String(value));

      return Number.isFinite(parsed) ? parsed : undefined;
    })
  };
  const authority = createSessionAuthority<TestConfig>(dependencies);
  const request = new Request("https://api.digentra.example/api/enterprise/analytics", {
    headers: {
      "X-Digentra-Session-Token": issued.sessionToken
    }
  });
  const baseInput = {
    audience,
    client,
    config: { workerAppRateLimitStore: "postgres" } satisfies TestConfig,
    now,
    request,
    sessionProof: issued.sessionToken,
    tenantExternalKey,
    tenantUuid
  };

  return { authority, baseInput, client, dependencies, events, issued, request };
}

describe("sessionAuthority", () => {
  it("requires a valid session proof from supported request custody", async () => {
    const { authority, issued, request } = await createHarness();

    expect(authority.requiredWorkerSessionProof(request)).toBe(issued.sessionToken);
    expect(() =>
      authority.requiredWorkerSessionProof(
        new Request("https://api.digentra.example/api/enterprise/analytics")
      )
    ).toThrow("enterprise_session_required");
    expect(() =>
      authority.requiredWorkerSessionProof(
        new Request("https://api.digentra.example/api/enterprise/analytics", {
          headers: { "X-Digentra-Session-Token": "malformed" }
        })
      )
    ).toThrow("enterprise_session_invalid");
  });

  it("authorizes one permission before applying the shared app rate limit", async () => {
    const { authority, baseInput, client, dependencies, events, issued } = await createHarness();

    await expect(
      authority.authorizeWorkerSessionForRoute({
        ...baseInput,
        permission: "analytics.read"
      })
    ).resolves.toMatchObject({
      externalKey: sessionId,
      roles: ["district_admin"],
      userExternalKey: userId,
      userUuid
    });

    expect(events).toEqual([
      "query:session-authority",
      "query:role-permission",
      "rate-limit"
    ]);
    expect(client.queries[0]?.values).toEqual([tenantUuid, issued.sessionTokenHash]);
    expect(client.queries[1]?.values).toEqual([
      tenantUuid,
      ["district_admin"],
      "analytics.read"
    ]);
    expect(dependencies.enforceAppRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        client,
        config: baseInput.config,
        now,
        request: baseInput.request,
        tenantExternalKey
      })
    );
  });

  it("authorizes any requested permission with the bounded permission array", async () => {
    const { authority, baseInput, client, events } = await createHarness();

    await authority.authorizeWorkerSessionForAnyRoute({
      ...baseInput,
      permissions: ["student.access", "assignment.review"]
    });

    expect(events).toEqual([
      "query:session-authority",
      "query:role-any-permission",
      "rate-limit"
    ]);
    expect(client.queries[1]?.values).toEqual([
      tenantUuid,
      ["district_admin"],
      ["student.access", "assignment.review"]
    ]);
  });

  it("fails closed when PostgreSQL session authority is missing or malformed", async () => {
    const { authority, baseInput, dependencies, events } = await createHarness({
      sessionRow: {}
    });

    await expect(
      authority.authorizeWorkerSessionForRoute({
        ...baseInput,
        permission: "analytics.read"
      })
    ).rejects.toMatchObject({ code: "enterprise_session_invalid", status: 401 });

    expect(events).toEqual(["query:session-authority"]);
    expect(dependencies.enforceAppRateLimit).not.toHaveBeenCalled();
  });

  it("fails closed when the token payload does not match PostgreSQL authority", async () => {
    const { authority, baseInput, dependencies, events } = await createHarness({
      sessionRow: {
        expires_at: expiresAt,
        external_key: sessionId,
        revoked_at: null,
        roles: ["district_admin"],
        status: "active",
        token_hash: "sha256:mismatch-row",
        user_external_key: "user_other",
        user_id: userUuid,
        user_name: "Other User",
        user_status: "active"
      }
    });

    await expect(
      authority.authorizeWorkerSessionForRoute({
        ...baseInput,
        permission: "analytics.read"
      })
    ).rejects.toMatchObject({ code: "enterprise_session_invalid", status: 401 });

    expect(events).toEqual(["query:session-authority"]);
    expect(dependencies.enforceAppRateLimit).not.toHaveBeenCalled();
  });

  it("denies missing RBAC permission before applying the rate limit", async () => {
    const { authority, baseInput, dependencies, events } = await createHarness({
      permissionAllowed: false
    });

    await expect(
      authority.authorizeWorkerSessionForRoute({
        ...baseInput,
        permission: "security.manage"
      })
    ).rejects.toMatchObject({ code: "enterprise_permission_denied", status: 403 });

    expect(events).toEqual(["query:session-authority", "query:role-permission"]);
    expect(dependencies.enforceAppRateLimit).not.toHaveBeenCalled();
  });
});
