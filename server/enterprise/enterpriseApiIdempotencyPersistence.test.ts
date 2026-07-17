import { afterEach, describe, expect, it, vi } from "vitest";

interface CapturedQuery {
  text: string;
  values: unknown[];
}

function createCapturingClient() {
  const queries: CapturedQuery[] = [];
  const client = {
    async query(queryText: unknown, values: unknown[] = []) {
      const text = typeof queryText === "string" ? queryText : JSON.stringify(queryText);
      queries.push({ text, values });

      if (text.includes("FROM enterprise_tenants")) {
        return {
          rows: [
            {
              id: "tenant_uuid"
            }
          ]
        };
      }

      if (text.includes("UPDATE enterprise_api_idempotency_keys")) {
        return { rows: [{ id: "idempotency_secret_boundary" }] };
      }

      return { rows: [] };
    }
  };

  return { client, queries };
}

describe("enterprise API idempotency persistence", () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("redacts secret-bearing replay response bodies at the repository boundary", async () => {
    const { client, queries } = createCapturingClient();
    const withPostgresTransaction = vi.fn(async (callback) => callback(client));

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        getPostgresPool: vi.fn(),
        withPostgresTransaction
      };
    });

    const { completeEnterpriseIdempotencyKey } = await import("./enterpriseApiIdempotency");

    await completeEnterpriseIdempotencyKey({
      leaseGeneration: "1",
      recordId: "idempotency_secret_boundary",
      responseBody: {
        apiKey: "sk-idempotency-response-secret",
        jobId: "job_idempotency_secret_boundary",
        nested: {
          authorization: "Bearer raw-idempotency-authorization",
          sessionToken: "raw-idempotency-session-token"
        },
        rawClaims: {
          id_token: "raw-idempotency-id-token"
        },
        status: "queued"
      },
      responseStatus: 202,
      tenantExternalKey: "tenant_northview"
    });

    const persisted = JSON.stringify(queries);

    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(persisted).toContain("job_idempotency_secret_boundary");
    const completion = queries.find(({ text }) =>
      text.includes("UPDATE enterprise_api_idempotency_keys")
    );
    expect(completion?.text).toContain("AND tenant_id = $7");
    expect(completion?.values).toEqual([
      "idempotency_secret_boundary",
      202,
      expect.any(String),
      null,
      null,
      null,
      "tenant_uuid",
      "1"
    ]);
    for (const unsafe of [
      "sk-idempotency-response-secret",
      "raw-idempotency-authorization",
      "raw-idempotency-session-token",
      "raw-idempotency-id-token",
      "apiKey",
      "authorization",
      "sessionToken",
      "id_token"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });

  it("never overwrites an atomically completed record when late failure handling runs", async () => {
    const { client, queries } = createCapturingClient();
    const withPostgresTransaction = vi.fn(async (callback) => callback(client));

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        getPostgresPool: vi.fn(),
        withPostgresTransaction
      };
    });

    const { failEnterpriseIdempotencyKey } = await import("./enterpriseApiIdempotency");

    await failEnterpriseIdempotencyKey({
      error: new Error("response delivery failed after commit"),
      leaseGeneration: "1",
      recordId: "idempotency_secret_boundary",
      tenantExternalKey: "tenant_northview"
    });

    const failure = queries.find(({ text }) =>
      text.includes("SET status = 'failed'")
    );
    expect(failure?.text).toContain("AND status = 'processing'");
    expect(failure?.text).toContain("AND lease_generation = $4::bigint");
  });
});
