import { describe, expect, it, vi } from "vitest";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import {
  apiIdempotencyCompleteSql,
  apiIdempotencyInsertSql,
  apiIdempotencyRestartSql,
  apiIdempotencySelectForUpdateSql,
  createIdempotency
} from "./idempotency";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type QueryRows = Partial<Record<"complete" | "insert" | "restart" | "select", Record<string, unknown>[]>>;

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
    nowMs: () => Date.parse("2026-07-09T21:00:00.000Z"),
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
    const { client, idempotency } = createHarness({ insert: [{ id: "idem_record_001" }] });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({ recordId: "idem_record_001", status: "started" });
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

  it("uses the AI job operation and route defaults when the consumer omits them", async () => {
    const { operationKey: _operationKey, requestPath: _requestPath, ...claimWithoutDefaults } =
      baseClaim;
    const { client, idempotency } = createHarness({ insert: [{ id: "idem_record_001" }] });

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
    ).resolves.toEqual({ responseBody, responseStatus: 202, status: "replayed" });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual(["insert", "select"]);
  });

  it("rejects a reused key when the canonical request hash differs", async () => {
    const { client, idempotency } = createHarness({
      insert: [],
      select: [
        {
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
          id: "idem_record_001",
          locked_until: "2026-07-09T21:01:00.000Z",
          request_hash: baseClaim.requestHash,
          status: "processing"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).rejects.toMatchObject({ code: "idempotency_key_processing", status: 409 });
    expect(client.calls.map((call) => queryKind(call.text))).toEqual(["insert", "select"]);
  });

  it("restarts an expired matching claim for the same tenant and actor", async () => {
    const { client, idempotency } = createHarness({
      insert: [],
      restart: [{ id: "idem_record_001" }],
      select: [
        {
          id: "idem_record_001",
          locked_until: "2026-07-09T20:59:00.000Z",
          request_hash: baseClaim.requestHash,
          status: "processing"
        }
      ]
    });

    await expect(
      idempotency.claimWorkerIdempotencyKey({ ...baseClaim, client })
    ).resolves.toEqual({ recordId: "idem_record_001", status: "started" });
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
          id: "idem_record_001",
          locked_until: "2026-07-09T20:59:00.000Z",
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
        recordId: "idem_record_001",
        responseBody,
        responseStatus: 202,
        tenantUuid: baseClaim.tenantUuid
      })
    ).resolves.toBeUndefined();
    expect(client.calls[0]).toEqual({
      text: apiIdempotencyCompleteSql,
      values: ["idem_record_001", responseBody, 202, baseClaim.tenantUuid]
    });

    await expect(
      idempotency.completeWorkerIdempotencyKey({
        client,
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
        recordId: "idem_record_missing",
        responseBody,
        responseStatus: 202,
        tenantUuid: baseClaim.tenantUuid
      })
    ).rejects.toMatchObject({ code: "idempotency_key_unavailable", status: 409 });
  });
});
