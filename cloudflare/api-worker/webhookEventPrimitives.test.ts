import { describe, expect, it } from "vitest";
import {
  webhookEventFromRow,
  webhookEventStatus,
  webhookJsonObject,
  type WorkerWebhookEventRow
} from "./webhookEventPrimitives";

function webhookEventRow(overrides: Partial<WorkerWebhookEventRow> = {}): WorkerWebhookEventRow {
  return {
    error_message: null,
    event_type: "fal.queue.result",
    external_event_id: "evt_fal_webhook_001",
    headers: {
      redacted: true,
      "x-digentra-ai-timestamp": "2026-06-25T10:00:00.000Z",
      "x-fal-event-id": "evt_fal_webhook_001"
    },
    id: "webhook_event_fal_001",
    payload: {
      redacted: true,
      requestId: "fal_req_worker_001",
      status: "completed"
    },
    processed_at: null,
    provider_key: "fal",
    received_at: "2026-06-25T10:00:00.000Z",
    status: "received",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

describe("Worker webhook event primitives", () => {
  it("projects tenant-scoped FAL webhook event rows without leaking secrets", () => {
    const event = webhookEventFromRow(
      webhookEventRow({
        error_message: "provider_timeout",
        processed_at: "2026-06-25T10:01:00.000Z",
        status: "failed"
      }),
      "tenant_northview",
      new Date("2026-06-25T12:00:00.000Z")
    );

    expect(event).toEqual({
      errorMessage: "provider_timeout",
      eventType: "fal.queue.result",
      externalEventId: "evt_fal_webhook_001",
      headers: {
        redacted: true,
        "x-digentra-ai-timestamp": "2026-06-25T10:00:00.000Z",
        "x-fal-event-id": "evt_fal_webhook_001"
      },
      id: "webhook_event_fal_001",
      payload: {
        redacted: true,
        requestId: "fal_req_worker_001",
        status: "completed"
      },
      processedAt: "2026-06-25T10:01:00.000Z",
      providerKey: "fal",
      receivedAt: "2026-06-25T10:00:00.000Z",
      status: "failed",
      tenantId: "tenant_northview"
    });
  });

  it("projects tenant-scoped Clerk webhook event rows only when explicitly allowed", () => {
    const now = new Date("2026-06-25T12:00:00.000Z");
    const row = webhookEventRow({
      event_type: "organizationMembership.created",
      external_event_id: "svix_clerk_webhook_001",
      headers: {
        redacted: true,
        "svix-id": "svix_clerk_webhook_001"
      },
      id: "webhook_event_clerk_001",
      payload: {
        dataId: "orgmem_clerk_001",
        redacted: true
      },
      provider_key: "clerk"
    });

    expect(() => webhookEventFromRow(row, "tenant_northview", now)).toThrow(
      "invalid_ai_webhook_event_payload"
    );

    expect(webhookEventFromRow(row, "tenant_northview", now, "clerk")).toMatchObject({
      eventType: "organizationMembership.created",
      externalEventId: "svix_clerk_webhook_001",
      providerKey: "clerk",
      status: "received",
      tenantId: "tenant_northview"
    });
  });

  it("fails closed for tenant, provider, temporal, status, and secret corruption", () => {
    const now = new Date("2026-06-25T12:00:00.000Z");

    expect(() =>
      webhookEventFromRow(
        webhookEventRow({ tenant_external_key: "tenant_other" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({ provider_key: "openai" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({ provider_key: "not-a-provider" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({ received_at: "2026-06-25T12:06:00.000Z" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          processed_at: "2026-06-25T09:59:00.000Z",
          status: "processed"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          processed_at: "2026-06-25T10:01:00.000Z",
          status: "received"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          processed_at: null,
          status: "processed"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          error_message: null,
          processed_at: "2026-06-25T10:01:00.000Z",
          status: "failed"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          headers: {
            authorization: "Bearer should-not-persist"
          }
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
    expect(() =>
      webhookEventFromRow(
        webhookEventRow({
          payload: {
            webhookSecret: "should-not-persist"
          }
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_webhook_event_payload");
  });

  it("validates webhook object payloads and statuses directly", () => {
    expect(webhookJsonObject({ redacted: true })).toEqual({ redacted: true });
    expect(webhookEventStatus("ignored")).toBe("ignored");

    expect(() => webhookJsonObject(["not", "an", "object"])).toThrow(
      "invalid_ai_webhook_event_payload"
    );
    expect(() => webhookJsonObject({ nested: { apiKey: "sk-nope" } })).toThrow(
      "invalid_ai_webhook_event_payload"
    );
    expect(() => webhookEventStatus("queued")).toThrow("invalid_ai_webhook_event_payload");
  });
});
