import { describe, expect, it, vi } from "vitest";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import { createOutboxEnqueue, outboxEventInsertSql } from "./outboxEnqueue";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

function outboxRow(overrides: Record<string, unknown> = {}) {
  return {
    aggregate_id: "job_001",
    aggregate_type: "ai_generation_job",
    attempts: 0,
    available_at: "2024-01-01T00:00:00.000Z",
    created_at: "2024-01-01T00:00:00.000Z",
    event_type: "ai.generation.succeeded",
    id: "outbox_001",
    last_attempted_at: null,
    last_error: null,
    payload: { jobId: "job_001" },
    processed_at: null,
    status: "pending",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

function createFakeClient(rows: Record<string, unknown>[] = [outboxRow()]) {
  const calls: QueryCall[] = [];
  const client: PostgresClientLike & { calls: QueryCall[] } = {
    calls,
    async connect() {},
    async end() {},
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      calls.push({ text, values });

      if (text !== outboxEventInsertSql) {
        throw new Error(`unexpected query: ${text}`);
      }

      return { rows };
    }
  };

  return client;
}

function authorizationError(status: number, code: string) {
  return Object.assign(new Error(code), { code, status });
}

function createHarness() {
  const createAuthorizationError = vi.fn(authorizationError);

  return {
    createAuthorizationError,
    ...createOutboxEnqueue({ createAuthorizationError })
  };
}

const baseInput = {
  aggregateId: "job_001",
  aggregateType: "ai_generation_job",
  eventType: "ai.generation.succeeded",
  payload: { jobId: "job_001" },
  tenantExternalKey: "tenant_northview",
  tenantUuid: "11111111-1111-1111-1111-111111111111"
};

describe("outboxEnqueue", () => {
  it("inserts and projects a tenant-scoped pending outbox event", async () => {
    const client = createFakeClient();
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({ ...baseInput, client })
    ).resolves.toMatchObject({
      aggregateId: "job_001",
      aggregateType: "ai_generation_job",
      eventType: "ai.generation.succeeded",
      id: "outbox_001",
      payload: { jobId: "job_001" },
      status: "pending",
      tenantId: "tenant_northview"
    });
    expect(client.calls).toEqual([
      {
        text: outboxEventInsertSql,
        values: [
          baseInput.tenantUuid,
          baseInput.aggregateType,
          baseInput.aggregateId,
          baseInput.eventType,
          baseInput.payload,
          baseInput.tenantExternalKey
        ]
      }
    ]);
  });

  it("stores a null aggregate id for tenant-level outbox events", async () => {
    const client = createFakeClient([outboxRow({ aggregate_id: null })]);
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({
        ...baseInput,
        aggregateId: undefined,
        client
      })
    ).resolves.not.toHaveProperty("aggregateId");
    expect(client.calls[0]?.values?.[2]).toBeNull();
  });

  it("rejects secret-shaped payloads before any outbox SQL", async () => {
    const client = createFakeClient();
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({
        ...baseInput,
        client,
        payload: { apiKey: "super-secret-key" }
      })
    ).rejects.toThrow();
    expect(client.calls).toEqual([]);
  });

  it("fails closed when the tenant-scoped insert returns no row", async () => {
    const client = createFakeClient([]);
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({ ...baseInput, client })
    ).rejects.toMatchObject({ code: "fal_webhook_outbox_insert_failed", status: 409 });
  });

  it("fails closed when the inserted row cannot be projected safely", async () => {
    const client = createFakeClient([
      outboxRow({
        payload: { webhookSecret: "raw-secret" }
      })
    ]);
    const { enqueueFalAiOutboxEvent } = createHarness();

    await expect(
      enqueueFalAiOutboxEvent({ ...baseInput, client })
    ).rejects.toThrow();
  });
});
