import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { enqueueEnterpriseAiOutboxEvent } from "./aiJobRepository";

interface CapturedQuery {
  text: string;
  values: unknown[];
}

function asJson(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    return JSON.parse(value) as Record<string, unknown>;
  }

  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

describe("AI outbox event repository persistence", () => {
  it("redacts secret-bearing outbox payload JSON at the repository boundary", async () => {
    const queries: CapturedQuery[] = [];
    const client = {
      async query(queryText: unknown, values: unknown[] = []) {
        const text = typeof queryText === "string" ? queryText : JSON.stringify(queryText);
        queries.push({ text, values });

        return {
          rows: [
            {
              aggregate_id: values[2],
              aggregate_type: values[1],
              attempts: 0,
              available_at: "2026-06-22T00:00:00.000Z",
              created_at: "2026-06-22T00:00:00.000Z",
              event_type: values[3],
              id: "outbox_secret_boundary",
              last_attempted_at: null,
              last_error: null,
              payload: asJson(values[4]),
              processed_at: null,
              status: "pending",
              tenant_external_key: values[5]
            }
          ]
        };
      }
    } as unknown as PoolClient;

    await enqueueEnterpriseAiOutboxEvent({
      aggregateId: "job_outbox_secret_boundary",
      aggregateType: "ai_generation_job",
      client,
      eventType: "ai.generation.updated",
      payload: {
        apiKey: "sk-outbox-payload-secret",
        externalRequestId: "fal_req_outbox_secret_boundary",
        nested: {
          clientSecret: "raw-outbox-client-secret",
          sessionToken: "raw-outbox-session-token"
        },
        rawClaims: {
          id_token: "raw-outbox-id-token"
        },
        status: "running"
      },
      tenantExternalKey: "tenant_northview",
      tenantId: "tenant_uuid"
    });

    const insert = queries.find((query) => query.text.includes("INSERT INTO enterprise_outbox_events"));
    const persisted = JSON.stringify(insert?.values ?? []);

    expect(insert).toBeDefined();
    expect(typeof insert?.values[4]).toBe("string");
    expect(persisted).toContain("fal_req_outbox_secret_boundary");
    for (const unsafe of [
      "sk-outbox-payload-secret",
      "raw-outbox-client-secret",
      "raw-outbox-session-token",
      "raw-outbox-id-token",
      "apiKey",
      "clientSecret",
      "sessionToken",
      "id_token"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });
});
