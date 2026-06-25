import { describe, expect, it } from "vitest";
import {
  AiOutboxDispatchQueueValidationError,
  enqueueAiOutboxDispatchQueueMessages,
  aiOutboxDispatchQueueMessageFromEvent,
  aiOutboxDispatchQueueMessageFromBody,
  aiOutboxDispatchQueueName
} from "./aiOutboxQueue";

describe("AI outbox dispatch Queue contract", () => {
  it("accepts only the Cloudflare Queue message fields needed by the consumer", () => {
    const claimedAt = new Date(Date.now() - 1_000).toISOString();

    expect(
      aiOutboxDispatchQueueMessageFromBody({
        attempt: 2,
        claimedAt,
        eventId: "outbox_ai_generation_queued_001",
        eventType: "ai.generation.queued",
        tenantId: "tenant_northview"
      })
    ).toEqual({
      attempt: 2,
      claimedAt,
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });
    expect(aiOutboxDispatchQueueName).toBe("digentra-classroom-ai-outbox-dispatch");
  });

  it("rejects unknown fields before the Worker can open PostgreSQL", () => {
    expect(() =>
      aiOutboxDispatchQueueMessageFromBody({
        eventId: "outbox_ai_generation_queued_001",
        eventType: "ai.generation.queued",
        providerKey: "fal",
        tenantId: "tenant_northview"
      })
    ).toThrow(AiOutboxDispatchQueueValidationError);
  });

  it("rejects secret-shaped fields anywhere in the Queue payload", () => {
    expect(() =>
      aiOutboxDispatchQueueMessageFromBody({
        eventId: "outbox_ai_generation_queued_001",
        eventType: "ai.generation.queued",
        tenantId: "tenant_northview",
        token: {
          apiKey: "sk-this-must-never-be-queued"
        }
      })
    ).toThrow(AiOutboxDispatchQueueValidationError);
  });

  it("rejects future claim timestamps and invalid attempts", () => {
    expect(() =>
      aiOutboxDispatchQueueMessageFromBody({
        attempt: 101,
        eventId: "outbox_ai_generation_queued_001",
        eventType: "ai.generation.queued",
        tenantId: "tenant_northview"
      })
    ).toThrow(AiOutboxDispatchQueueValidationError);

    expect(() =>
      aiOutboxDispatchQueueMessageFromBody({
        claimedAt: new Date(Date.now() + 600_000).toISOString(),
        eventId: "outbox_ai_generation_queued_001",
        eventType: "ai.generation.queued",
        tenantId: "tenant_northview"
      })
    ).toThrow(AiOutboxDispatchQueueValidationError);
  });

  it("converts claimed outbox events into minimal Queue messages", () => {
    expect(
      aiOutboxDispatchQueueMessageFromEvent({
        attempts: 3,
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        lastAttemptedAt: "2026-06-25T09:15:00.000Z",
        tenantId: "tenant_northview"
      })
    ).toEqual({
      attempt: 3,
      claimedAt: "2026-06-25T09:15:00.000Z",
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });
  });

  it("sends claimed outbox events through Cloudflare Queue sendBatch", async () => {
    const sendBatchCalls: unknown[][] = [];
    const queue = {
      send: async () => undefined,
      sendBatch: async (messages: Iterable<{ body: unknown }>) => {
        sendBatchCalls.push([...messages]);
      }
    };

    await expect(
      enqueueAiOutboxDispatchQueueMessages({
        outboxEvents: [
          {
            attempts: 1,
            eventType: "ai.generation.queued",
            id: "outbox_ai_generation_queued_001",
            lastAttemptedAt: "2026-06-25T09:15:00.000Z",
            tenantId: "tenant_northview"
          }
        ],
        queue
      })
    ).resolves.toBe(1);
    expect(sendBatchCalls).toEqual([
      [
        {
          body: {
            attempt: 1,
            claimedAt: "2026-06-25T09:15:00.000Z",
            eventId: "outbox_ai_generation_queued_001",
            eventType: "ai.generation.queued",
            tenantId: "tenant_northview"
          }
        }
      ]
    ]);
  });
});
