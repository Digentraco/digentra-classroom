import { describe, expect, it, vi } from "vitest";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import {
  apiIdempotencyCompleteSql,
  apiIdempotencyFailSql,
  apiIdempotencyInsertSql,
  apiIdempotencyRestartSql,
  apiIdempotencySelectForUpdateSql,
  createIdempotency
} from "./idempotency";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type QueryRows = Partial<Record<"complete" | "fail" | "insert" | "restart" | "select", Record<string, unknown>[]>>;

function queryKind(text: string): keyof QueryRows | "unknown" {
  if (text === apiIdempotencyInsertSql) {
    return "insert";
  }

  if (text === apiIdempotencySelectForUpdateSql) {
    return "select";
  }

  if (text === apiIdempotencyRestartSql) {
    return "restart";
  }

  if (text === apiIdempotencyCompleteSql) {
    return "complete";
  }

  if (text === apiIdempotencyFailSql) {
    return "fail";
  }

  return "unknown";
}

function createFakeClient(rows: QueryRows = {}) {
  const calls: QueryCall[] = [];
  const client: PostgresClientLike & { calls: QueryCall[] } = {
    calls,
    async connect() {},
    async end() {},
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const kind = queryKind(text);
      calls.push({ text, values });

      if (kind === "unknown") {
        throw new Error(`unexpected query: ${text}`);
      }

      return { rows: rows[kind] ?? [] };
    }
  };

  return client;
}

function authorizationError(status: number, code: string) {
  return Object.assign(new Error(code), { code, status });
}

function createHarness(rows: QueryRows = {}) {
  const createAuthorizationError = vi.fn(authorizationError);
  const idempotency = createIdempotency({
    createAuthorizationError,
    timestampMs(value: unknown) {
      const parsed = Date.parse(String(value));

      return Number.isFinite(parsed) ? parsed : undefined;
    }
  });

  return {
    client: createFakeClient(rows),
    createAuthorizationError,
    idempotency
  };
}

const baseClaim = {
  actorUserUuid: "22222222-2222-2222-2222-222222222222",
  idempotencyKey: "idem_ai_job_001",
  operationKey: "enterprise.ai.jobs.submit",
  requestHash: "a".repeat(64),
  requestPath: "/api/enterprise/ai/jobs",
  tenantUuid: "11111111-1111-1111-1111-111111111111"
};

const persistedClaimAuthority = {
  actor_user_id: baseClaim.actorUserUuid,
  request_method: "POST",
  request_path: baseClaim.requestPath
};

describe("idempotency", () => {
  it("requires a bounded Idempotency-Key header", () => {
    const { idempotency } = createHarness();

    expect(
      idempotency.workerIdempotencyKeyFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
          headers: { "Idempotency-Key": "  idem_ai_job_001  " }
        })
      )
    ).toBe("idem_ai_job_001");
    expect(() =>
      idempotency.workerIdempotencyKeyFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs")
      )
    ).toThrow("idempotency_key_required");
    expect(() =>
      idempotency.workerIdempotencyKeyFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
          headers: { "Idempotency-Key": "short" }
        })
      )
    ).toThrow("invalid_idempotency_key");
    expect(() =>
      idempotency.workerIdempotencyKeyFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
          headers: { "Idempotency-Key": "invalid key with spaces" }
        })
      )
    ).toThrow("invalid_idempotency_key");
    expect(() =>
      idempotency.workerIdempotencyKeyFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
          headers: { "Idempotency-Key": "a".repeat(161) }
        })
      )
    ).toThrow("invalid_idempotency_key");
  });

  it("binds the canonical request hash to body, operation, method, and path", async () => {
    const { idempotency } = createHarness();
    const first = await idempotency.workerEnterpriseRequestHash({
      body: { nested: { a: 1, b: 2 }, topic: "Fractions" },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "post",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const reordered = await idempotency.workerEnterpriseRequestHash({
      body: { topic: "Fractions", nested: { b: 2, a: 1 } },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const differentPath = await idempotency.workerEnterpriseRequestHash({
      body: { nested: { a: 1, b: 2 }, topic: "Fractions" },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/generate-resource"
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(reordered).toBe(first);
    expect(differentPath).not.toBe(first);
  });

  it("starts a new tenant-scoped claim with the bounded processing lease", async () => {
    const { client, idempotency } = createHarness({
      insert: [{ id: "idem_record_001", lease_generation: "1" }]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({
      leaseGeneration: "1",
      recordId: "idem_record_001",
      status: "started"
    });
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]).toEqual({
      text: apiIdempotencyInsertSql,
      values: [
        baseClaim.tenantUuid,
        baseClaim.actorUserUuid,
        baseClaim.operationKey,
        baseClaim.idempotencyKey,
        baseClaim.requestHash,
        baseClaim.requestPath,
        900
      ]
    });
  });

  it("starts unauthenticated invitation acceptance claims without inventing an actor", async () => {
    const { client, idempotency } = createHarness({
      insert: [{ id: "idem_accept_001", lease_generation: "1" }]
    });

    await expect(idempotency.claimWorkerIdempotencyKey({
      ...baseClaim,
      actorUserUuid: undefined,
      client,
      operationKey: "enterprise.invitations.accept",
      requestPath: "/api/enterprise/auth/accept-invitation"
    })).resolves.toEqual({
      leaseGeneration: "1",
      recordId: "idem_accept_001",
      status: "started"
    });
    expect(client.calls[0]?.values?.[1]).toBeNull();
  });

  it("uses the AI job operation and route defaults when the consumer omits them", async () => {
    const { operationKey: _operationKey, requestPath: _requestPath, ...claimWithoutDefaults } =
      baseClaim;
    const { client, idempotency } = createHarness({
      insert: [{ id: "idem_record_001", lease_generation: "1" }]
    });

    await idempotency.claimWorkerIdempotencyKey({ ...claimWithoutDefaults, client });

    expect(client.calls[0]?.values?.slice(2, 6)).toEqual([
      "enterprise.ai.jobs.submit",
      baseClaim.idempotencyKey,
      baseClaim.requestHash,
      "/api/enterprise/ai/jobs"
    ]);
  });

  it("replays a completed matching claim without restarting it", async () => {
    const responseBody = { result: { jobId: "job_001" }, success: true };
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          actor_user_id: baseClaim.actorUserUuid,
          id: "idem_record_001",
          request_method: "POST",
          request_path: baseClaim.requestPath,
          request_hash: baseClaim.requestHash,
          response_body: responseBody,
          response_status: 202,
          status: "completed"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({
      recordId: "idem_record_001",
      responseBody,
      responseStatus: 202,
      status: "replayed"
    });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual(["insert", "select"]);
  });

  it.each([
    ["actor", { actor_user_id: "33333333-3333-3333-3333-333333333333" }],
    ["method", { request_method: "PUT" }],
    ["path", { request_path: "/api/enterprise/other" }]
  ])("rejects a matching request hash when the persisted %s authority differs", async (_label, override) => {
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          actor_user_id: baseClaim.actorUserUuid,
          id: "idem_record_001",
          request_hash: baseClaim.requestHash,
          request_method: "POST",
          request_path: baseClaim.requestPath,
          response_body: { success: true },
          response_status: 201,
          status: "completed",
          ...override
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_key_conflict", status: 409 });
  });

  it("returns only a complete, unexpired invitation credential recovery envelope", async () => {
    const responseBody = {
      result: { invitation: { id: "invitation_001" } },
      success: true
    };
    const recovery = {
      ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      expiresAt: "2026-07-09T21:05:00.000Z",
      purpose: "invitation_acceptance_code"
    };
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          actor_user_id: baseClaim.actorUserUuid,
          id: "idem_record_001",
          recovery_ciphertext: recovery.ciphertext,
          recovery_expires_at: recovery.expiresAt,
          recovery_is_valid: true,
          recovery_purpose: recovery.purpose,
          request_hash: baseClaim.requestHash,
          request_method: "POST",
          request_path: baseClaim.requestPath,
          response_body: responseBody,
          response_status: 201,
          status: "completed"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({
      recordId: "idem_record_001",
      recovery,
      responseBody,
      responseStatus: 201,
      status: "replayed"
    });
  });

  it("returns a DB-clock-valid invitation session credential recovery envelope", async () => {
    const responseBody = {
      result: { invitationId: "invitation_001", sessionId: "session_001" },
      success: true
    };
    const recovery = {
      ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      expiresAt: "2026-07-09T21:05:00.000Z",
      purpose: "invitation_session_token" as const
    };
    const claim = {
      ...baseClaim,
      actorUserUuid: undefined,
      operationKey: "enterprise.invitations.accept",
      requestPath: "/api/enterprise/auth/accept-invitation"
    };
    const { client, idempotency } = createHarness({
      insert: [],
      select: [{
        actor_user_id: null,
        id: "idem_accept_001",
        recovery_ciphertext: recovery.ciphertext,
        recovery_expires_at: recovery.expiresAt,
        recovery_is_valid: true,
        recovery_purpose: recovery.purpose,
        request_hash: claim.requestHash,
        request_method: "POST",
        request_path: claim.requestPath,
        response_body: responseBody,
        response_status: 200,
        status: "completed"
      }]
    });

    await expect(idempotency.claimWorkerIdempotencyKey({ ...claim, client })).resolves.toEqual({
      recordId: "idem_accept_001",
      recovery,
      responseBody,
      responseStatus: 200,
      status: "replayed"
    });
  });

  it.each([
    [
      "partial",
      { recovery_ciphertext: "v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }
    ],
    [
      "wrong purpose",
      {
        recovery_ciphertext: "v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        recovery_expires_at: "2026-07-09T21:05:00.000Z",
        recovery_purpose: "other"
      }
    ],
    [
      "expired on the PostgreSQL clock",
      {
        recovery_ciphertext: "v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        recovery_expires_at: "2099-07-09T20:59:59.000Z",
        recovery_is_valid: false,
        recovery_purpose: "invitation_acceptance_code"
      }
    ]
  ])("fails closed for a %s invitation credential recovery envelope", async (_label, recoveryFields) => {
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          actor_user_id: baseClaim.actorUserUuid,
          id: "idem_record_001",
          request_hash: baseClaim.requestHash,
          request_method: "POST",
          request_path: baseClaim.requestPath,
          response_body: { result: { invitation: { id: "invitation_001" } }, success: true },
          response_status: 201,
          status: "completed",
          ...recoveryFields
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_recovery_invalid", status: 409 });
  });

  it("rejects a reused key when the canonical request hash differs", async () => {
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          ...persistedClaimAuthority,
          id: "idem_record_001",
          request_hash: "b".repeat(64),
          status: "completed"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_key_conflict", status: 409 });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual(["insert", "select"]);
  });

  it("rejects an in-flight claim before its processing lease expires", async () => {
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          ...persistedClaimAuthority,
          id: "idem_record_001",
          lock_is_valid: true,
          locked_until: "2001-01-01T00:00:00.000Z",
          request_hash: baseClaim.requestHash,
          status: "processing"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_key_processing", status: 423 });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual(["insert", "select"]);
  });

  it("restarts an expired matching claim for the same tenant and actor", async () => {
    const { client, idempotency } = createHarness({
      insert: [],
      restart: [{ id: "idem_record_001", lease_generation: "2" }],
      select: [
        {
          ...persistedClaimAuthority,
          id: "idem_record_001",
          lease_generation: "1",
          lock_is_valid: false,
          locked_until: "2099-01-01T00:00:00.000Z",
          request_hash: baseClaim.requestHash,
          status: "processing"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({
      leaseGeneration: "2",
      recordId: "idem_record_001",
      status: "started"
    });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual([
      "insert",
      "select",
      "restart"
    ]);
    expect(client.calls[2]?.values).toEqual([
      "idem_record_001",
      baseClaim.actorUserUuid,
      baseClaim.requestHash,
      baseClaim.requestPath,
      900,
      baseClaim.tenantUuid
    ]);
    expect(apiIdempotencyRestartSql).toContain(
      "locked_until <= statement_timestamp()"
    );
    expect(apiIdempotencyRestartSql).toContain(
      "lease_generation = lease_generation + 1"
    );
  });

  it("fails closed when an existing claim disappears or cannot be restarted", async () => {
    const missing = createHarness({ insert: [], select: [] });

    await expect(
      missing.idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client: missing.client })
    ).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
    expect(missing.client.calls.map((call) => queryKind(call.text))).toEqual([
      "insert",
      "select"
    ]);

    const restartMissing = createHarness({
      insert: [],
      restart: [],
      select: [
        {
          ...persistedClaimAuthority,
          id: "idem_record_001",
          lease_generation: "1",
          lock_is_valid: false,
          locked_until: "2099-01-01T00:00:00.000Z",
          request_hash: baseClaim.requestHash,
          status: "processing"
        }
      ]
    });

    await expect(
      restartMissing.idempotency.claimWorkerIdempotencyKey({
        ...baseClaim,
        client: restartMissing.client
      })
    ).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
    expect(restartMissing.client.calls.map((call) => queryKind(call.text))).toEqual([
      "insert",
      "select",
      "restart"
    ]);
  });

  it("fails closed for malformed replay bodies and statuses", async () => {
    const invalidBodies = [null, { apiKey: "secret" }];

    for (const responseBody of invalidBodies) {
      const { client, idempotency } = createHarness({
        insert: [],
        select: [
          {
            ...persistedClaimAuthority,
            id: "idem_record_001",
            request_hash: baseClaim.requestHash,
            response_body: responseBody,
            response_status: 202,
            status: "completed"
          }
        ]
      });

      await expect(
        idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
      ).rejects.toMatchObject({ code: "idempotency_replay_invalid", status: 409 });
    }

    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
          ...persistedClaimAuthority,
          id: "idem_record_001",
          request_hash: baseClaim.requestHash,
          response_body: { success: true },
          response_status: 199,
          status: "completed"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_replay_invalid", status: 409 });
  });

  it("completes only secret-free responses and requires a tenant-scoped update", async () => {
    const { client, idempotency } = createHarness({ complete: [{ id: "idem_record_001" }] });
    const responseBody = { result: { jobId: "job_001" }, success: true };

    await expect(
      idempotency.completeWorkerIdempotencyKey({
        client,
        leaseGeneration: "1",
        recordId: "idem_record_001",
        responseBody,
        responseStatus: 202,
        tenantUuid: baseClaim.tenantUuid
      })
    ).resolves.toBeUndefined();
    expect(client.calls[0]).toEqual({
      text: apiIdempotencyCompleteSql,
      values: [
        "idem_record_001",
        responseBody,
        202,
        null,
        null,
        null,
        baseClaim.tenantUuid,
        "1"
      ]
    });

    await expect(
      idempotency.completeWorkerIdempotencyKey({
        client,
        leaseGeneration: "1",
        recordId: "idem_record_002",
        responseBody: { apiKey: "secret" },
        responseStatus: 202,
        tenantUuid: baseClaim.tenantUuid
      })
    ).rejects.toMatchObject({ code: "idempotency_response_invalid", status: 409 });
    expect(client.calls).toHaveLength(1);

    const missing = createHarness({ complete: [] });
    await expect(
      missing.idempotency.completeWorkerIdempotencyKey({
        client: missing.client,
        leaseGeneration: "1",
        recordId: "idem_record_missing",
        responseBody,
        responseStatus: 202,
        tenantUuid: baseClaim.tenantUuid
      })
    ).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
  });

  it("stores invitation recovery only in the dedicated encrypted columns", async () => {
    const { client, idempotency } = createHarness({ complete: [{ id: "idem_record_001" }] });
    const responseBody = {
      result: { invitation: { id: "invitation_001" } },
      success: true
    };
    const recovery = {
      ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      expiresInSeconds: 300 as const,
      purpose: "invitation_acceptance_code" as const
    };

    await idempotency.completeWorkerIdempotencyKey({
      client,
      leaseGeneration: "1",
      recordId: "idem_record_001",
      recovery,
      responseBody,
      responseStatus: 201,
      tenantUuid: baseClaim.tenantUuid
    });

    expect(JSON.stringify(responseBody)).not.toContain("acceptanceCode");
    expect(client.calls[0]?.values).toEqual([
      "idem_record_001",
      responseBody,
      201,
      recovery.ciphertext,
      recovery.purpose,
      recovery.expiresInSeconds,
      baseClaim.tenantUuid,
      "1"
    ]);
    expect(client.calls[0]?.text).toContain(
      "recovery_expires_at = statement_timestamp() + make_interval(secs => $6::int)"
    );
    expect(client.calls[0]?.text).toContain("completed_at = statement_timestamp()");
    expect(client.calls[0]?.text).not.toContain("recovery_expires_at = $6::timestamptz");
  });

  it("uses PostgreSQL lease authority and fences stale completion and failure owners", async () => {
    expect(apiIdempotencySelectForUpdateSql).toContain(
      "locked_until > statement_timestamp() AS lock_is_valid"
    );
    expect(apiIdempotencyCompleteSql).toContain("lease_generation = $8::bigint");
    expect(apiIdempotencyCompleteSql).toContain("locked_until > statement_timestamp()");
    expect(apiIdempotencyFailSql).toContain("lease_generation = $4::bigint");

    const stale = createHarness({ complete: [], fail: [] });
    await expect(stale.idempotency.completeWorkerIdempotencyKey({
      client: stale.client,
      leaseGeneration: "1",
      recordId: "idem_record_001",
      responseBody: { success: true },
      responseStatus: 200,
      tenantUuid: baseClaim.tenantUuid
    })).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
    await expect(stale.idempotency.failWorkerIdempotencyKey({
      client: stale.client,
      error: new Error("late owner"),
      leaseGeneration: "1",
      recordId: "idem_record_001",
      tenantUuid: baseClaim.tenantUuid
    })).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
  });
});
