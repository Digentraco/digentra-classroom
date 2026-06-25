import { describe, expect, it } from "vitest";
import {
  AiOutboxDispatchQueueValidationError,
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
});
