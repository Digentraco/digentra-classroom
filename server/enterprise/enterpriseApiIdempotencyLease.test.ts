import { afterEach, describe, expect, it, vi } from "vitest";

type QueryCall = { text: string; values?: readonly unknown[] };

async function loadHarness(input: { lockIsValid: boolean; restartRows?: Record<string, unknown>[] }) {
  const calls: QueryCall[] = [];
  const client = {
    async query(text: string, values?: readonly unknown[]) {
      calls.push({ text, values });
      if (text.includes("FROM enterprise_tenants")) {
        return { rows: [{ id: "11111111-1111-1111-1111-111111111111" }] };
      }
      if (text.includes("INSERT INTO enterprise_api_idempotency_keys")) {
        return { rows: [] };
      }
      if (text.includes("FROM enterprise_api_idempotency_keys") && text.includes("FOR UPDATE")) {
        return {
          rows: [{
            actor_user_id: null,
            id: "idem_record_001",
            lease_generation: "1",
            lock_is_valid: input.lockIsValid,
            locked_until: input.lockIsValid
              ? "2001-01-01T00:00:00.000Z"
              : "2099-01-01T00:00:00.000Z",
            request_hash: "a".repeat(64),
            request_method: "POST",
            request_path: "/api/enterprise/auth/accept-invitation",
            response_body: null,
            response_status: null,
            status: "processing"
          }]
        };
      }
      if (text.includes("UPDATE enterprise_api_idempotency_keys")) {
        return { rows: input.restartRows ?? [] };
      }
      return { rows: [] };
    }
  };
  vi.doMock("../db/pool", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../db/pool")>()),
    getPostgresPool: vi.fn(),
    withPostgresTransaction: vi.fn(async (callback) => callback(client))
  }));
  const module = await import("./enterpriseApiIdempotency");
  return { calls, module };
}

const claim = {
  idempotencyKey: "invitation-accept:lease:001",
  operationKey: "enterprise.invitations.accept",
  requestHash: "a".repeat(64),
  requestMethod: "POST",
  requestPath: "/api/enterprise/auth/accept-invitation",
  tenantExternalKey: "tenant_northview"
};

describe("enterprise API idempotency database lease authority", () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("trusts PostgreSQL lock validity even when the serialized timestamp contradicts app time", async () => {
    const harness = await loadHarness({ lockIsValid: true });

    await expect(harness.module.claimEnterpriseIdempotencyKey(claim)).rejects.toMatchObject({
      status: 423
    });
    expect(harness.calls.some(({ text }) =>
      text.includes("UPDATE enterprise_api_idempotency_keys")
    )).toBe(false);
  });

  it("reclaims only through a DB-clock conditional generation increment", async () => {
    const harness = await loadHarness({
      lockIsValid: false,
      restartRows: [{ id: "idem_record_001", lease_generation: "2" }]
    });

    await expect(harness.module.claimEnterpriseIdempotencyKey(claim)).resolves.toEqual({
      leaseGeneration: "2",
      recordId: "idem_record_001",
      status: "started"
    });
    const restart = harness.calls.find(({ text }) =>
      text.includes("UPDATE enterprise_api_idempotency_keys")
    );
    expect(restart?.text).toContain("locked_until <= statement_timestamp()");
    expect(restart?.text).toContain("lease_generation = lease_generation + 1");
  });
});
