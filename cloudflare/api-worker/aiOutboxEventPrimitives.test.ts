import { describe, expect, it } from "vitest";
import {
  aiOutboxEventFromRow,
  assertNoOutboxSecretFields,
  type WorkerAiOutboxEventRow
} from "./aiOutboxEventPrimitives";

function outboxRow(overrides: Partial<WorkerAiOutboxEventRow> = {}): WorkerAiOutboxEventRow {
  return {
    aggregate_id: "job_001",
    aggregate_type: "ai_generation_job",
    attempts: "2.4",
    available_at: "2026-06-25T09:10:00.000Z",
    created_at: "2026-06-25T09:00:00.000Z",
    event_type: "ai.job.dispatch",
    id: "outbox_001",
    last_attempted_at: "2026-06-25T09:05:00.000Z",
    last_error: "provider retry scheduled",
    payload: {
      jobId: "job_001",
      providerKey: "fal",
      nested: {
        safe: true
      }
    },
    processed_at: null,
    status: "processing",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

describe("Worker AI outbox event primitives", () => {
  it("allows bounded payloads without secret-shaped fields", () => {
    expect(() =>
      assertNoOutboxSecretFields({
        provider: "fal",
        metadata: [
          {
            requestId: "req_001",
            safeNestedValue: true
          }
        ]
      })
    ).not.toThrow();
  });

  it("rejects secret-shaped fields across casing, depth, breadth, and cycles", () => {
    expect(() => assertNoOutboxSecretFields({ webhookSecret: "raw-secret" })).toThrow(
      "invalid_ai_outbox_event_payload"
    );
    expect(() => assertNoOutboxSecretFields({ nested: { api_key: "raw-secret" } })).toThrow(
      "invalid_ai_outbox_event_payload"
    );
    expect(() =>
      assertNoOutboxSecretFields({
        a: {
          b: {
            c: {
              d: {
                e: {
                  f: {
                    g: {
                      h: {
                        i: "too-deep"
                      }
                    }
                  }
                }
              }
            }
          }
        }
      })
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      assertNoOutboxSecretFields(Object.fromEntries(
        Array.from({ length: 501 }, (_, index) => [`field_${index}`, index])
      ))
    ).toThrow("invalid_ai_outbox_event_payload");

    const circular: Record<string, unknown> = {};

    circular.self = circular;
    expect(() => assertNoOutboxSecretFields(circular)).toThrow(
      "invalid_ai_outbox_event_payload"
    );
  });

  it("maps valid PostgreSQL outbox rows without exposing secrets", () => {
    expect(
      aiOutboxEventFromRow(
        outboxRow(),
        "tenant_northview",
        new Date("2026-06-25T09:10:00.000Z")
      )
    ).toEqual({
      aggregateId: "job_001",
      aggregateType: "ai_generation_job",
      attempts: 2,
      availableAt: "2026-06-25T09:10:00.000Z",
      createdAt: "2026-06-25T09:00:00.000Z",
      eventType: "ai.job.dispatch",
      id: "outbox_001",
      lastAttemptedAt: "2026-06-25T09:05:00.000Z",
      lastError: "provider retry scheduled",
      payload: {
        jobId: "job_001",
        nested: {
          safe: true
        },
        providerKey: "fal"
      },
      status: "processing",
      tenantId: "tenant_northview"
    });
  });

  it("fails closed for cross-tenant, temporal, sent, and malformed rows", () => {
    const now = new Date("2026-06-25T09:10:00.000Z");

    expect(() => aiOutboxEventFromRow(outboxRow(), "tenant_other", now)).toThrow(
      "invalid_ai_outbox_event_payload"
    );
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          created_at: "2026-06-25T09:20:01.000Z"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          last_attempted_at: "2026-06-25T08:59:59.000Z"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          processed_at: "2026-06-25T08:59:59.000Z",
          status: "sent"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          processed_at: null,
          status: "sent"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          payload: {
            accessToken: "raw-token"
          }
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
    expect(() =>
      aiOutboxEventFromRow(
        outboxRow({
          attempts: -1
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_outbox_event_payload");
  });
});
