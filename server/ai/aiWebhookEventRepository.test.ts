import { afterEach, describe, expect, it, vi } from "vitest";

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

function aiJobRow() {
  return {
    completed_at: null,
    cost_cents: null,
    created_at: "2026-06-22T00:00:00.000Z",
    error_message: null,
    external_gateway_request_id: null,
    external_request_id: "fal_req_webhook_secret_boundary",
    id: "job_webhook_secret_boundary",
    input: { prompt: "safe prompt" },
    latency_ms: null,
    metadata: { modality: "video" },
    model_id: "fal-ai/seedance-1-0-pro",
    output: null,
    prompt_hash: "prompt_hash",
    provider_key: "fal",
    requested_by_external_key: null,
    status: "running",
    tenant_external_key: "tenant_northview",
    updated_at: "2026-06-22T00:00:00.000Z"
  };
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
              external_key: "tenant_northview",
              id: "tenant_uuid"
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_webhook_events")) {
        return {
          rows: [
            {
              error_message: null,
              event_type: values[2],
              external_event_id: values[3],
              headers: asJson(values[4]),
              id: "webhook_secret_boundary",
              payload: asJson(values[5]),
              processed_at: null,
              provider_key: values[1],
              received_at: "2026-06-22T00:00:00.000Z",
              status: "received",
              tenant_external_key: values[6]
            }
          ]
        };
      }

      if (text.includes("FROM enterprise_ai_generation_jobs")) {
        return { rows: [aiJobRow()] };
      }

      if (text.includes("INSERT INTO enterprise_outbox_events")) {
        return {
          rows: [
            {
              aggregate_id: values[2],
              aggregate_type: values[1],
              attempts: 0,
              available_at: "2026-06-22T00:00:00.000Z",
              created_at: "2026-06-22T00:00:00.000Z",
              event_type: values[3],
              id: "outbox_webhook_secret_boundary",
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

      if (text.includes("UPDATE enterprise_webhook_events")) {
        return {
          rows: [
            {
              error_message: values[2],
              event_type: "queue.updated",
              external_event_id: "evt_webhook_secret_boundary",
              headers: {},
              id: values[0],
              payload: {},
              processed_at: "2026-06-22T00:00:01.000Z",
              provider_key: "fal",
              received_at: "2026-06-22T00:00:00.000Z",
              status: values[1],
              tenant_external_key: "tenant_northview"
            }
          ]
        };
      }

      return { rows: [] };
    }
  };

  return { client, queries };
}

describe("AI webhook event repository persistence", () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("redacts secret-bearing webhook ledger JSON at the repository boundary", async () => {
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
    vi.doMock("./providers/falResultSanitizer", async (importOriginal) => {
      const original = await importOriginal<typeof import("./providers/falResultSanitizer")>();

      return {
        ...original,
        sanitizeFalWebhookHeadersForPersistence: (headers: Record<string, unknown>) => headers,
        sanitizeFalWebhookPayloadForPersistence: (payload: Record<string, unknown>) => payload
      };
    });

    const { processFalAiWebhook } = await import("./aiJobRepository");

    await processFalAiWebhook({
      headers: {
        authorization: "Bearer raw-webhook-authorization",
        clientSecret: "raw-webhook-client-secret",
        "x-fal-request-id": "fal_req_webhook_secret_boundary"
      },
      payload: {
        apiKey: "sk-webhook-ledger-secret",
        eventId: "evt_webhook_secret_boundary",
        eventType: "queue.updated",
        rawClaims: {
          id_token: "raw-webhook-id-token"
        },
        requestId: "fal_req_webhook_secret_boundary",
        sessionToken: "raw-webhook-session-token",
        status: "running"
      },
      tenantExternalKey: "tenant_northview"
    });

    const persisted = JSON.stringify(queries);

    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(persisted).toContain("fal_req_webhook_secret_boundary");
    for (const unsafe of [
      "raw-webhook-authorization",
      "raw-webhook-client-secret",
      "sk-webhook-ledger-secret",
      "raw-webhook-id-token",
      "raw-webhook-session-token",
      "authorization",
      "clientSecret",
      "apiKey",
      "id_token",
      "sessionToken"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });
});
