import { describe, expect, it } from "vitest";

import {
  aiOutboxClaimInputFromRequest,
  boundedIntegerBodyField
} from "./aiOutboxClaimPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected AI outbox claim body rejection");
}

describe("Worker AI outbox claim primitives", () => {
  it("returns defaults when the request has no body", async () => {
    await expect(
      aiOutboxClaimInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
          method: "POST"
        })
      )
    ).resolves.toEqual({ limit: 25, staleProcessingSeconds: 300 });
  });

  it("returns defaults for a blank JSON body and null fields", async () => {
    await expect(aiOutboxClaimInputFromRequest(jsonRequest("   "))).resolves.toEqual({
      limit: 25,
      staleProcessingSeconds: 300
    });
    await expect(
      aiOutboxClaimInputFromRequest(
        jsonRequest(JSON.stringify({ limit: null, staleProcessingSeconds: null }))
      )
    ).resolves.toEqual({ limit: 25, staleProcessingSeconds: 300 });
  });

  it("normalizes numeric strings and numeric values", async () => {
    await expect(
      aiOutboxClaimInputFromRequest(
        jsonRequest(JSON.stringify({ limit: " 40 ", staleProcessingSeconds: 900 }))
      )
    ).resolves.toEqual({ limit: 40, staleProcessingSeconds: 900 });
  });

  it("accepts exact integer boundaries through the parser and shared helper", async () => {
    expect(boundedIntegerBodyField({ value: "1" }, "value", 25, 1, 100)).toBe(1);
    expect(boundedIntegerBodyField({ value: 100 }, "value", 25, 1, 100)).toBe(100);
    await expect(
      aiOutboxClaimInputFromRequest(
        jsonRequest(JSON.stringify({ limit: 1, staleProcessingSeconds: 30 }))
      )
    ).resolves.toEqual({ limit: 1, staleProcessingSeconds: 30 });
    await expect(
      aiOutboxClaimInputFromRequest(
        jsonRequest(JSON.stringify({ limit: 100, staleProcessingSeconds: 86_400 }))
      )
    ).resolves.toEqual({ limit: 100, staleProcessingSeconds: 86_400 });
  });

  it("rejects invalid claim limits", async () => {
    for (const limit of [true, false, "", " ", "value", 0, 101, 1.5]) {
      expect(() => boundedIntegerBodyField({ limit }, "limit", 25, 1, 100)).toThrow(
        WorkerAuthorizationError
      );
      await expectInvalidBody(
        aiOutboxClaimInputFromRequest(
          jsonRequest(JSON.stringify({ limit }))
        )
      );
    }
    expect(() => boundedIntegerBodyField({ limit: Number.POSITIVE_INFINITY }, "limit", 25, 1, 100))
      .toThrow(WorkerAuthorizationError);
  });

  it("rejects invalid stale processing windows", async () => {
    for (const staleProcessingSeconds of [true, "", " ", "value", 29, 86_401, 30.5]) {
      await expectInvalidBody(
        aiOutboxClaimInputFromRequest(
          jsonRequest(JSON.stringify({ staleProcessingSeconds }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, secret fields, and invalid roots", async () => {
    for (const body of [
      { unexpected: true },
      { tenantId: "spoofed" },
      { userId: "spoofed" },
      { apiKey: "fixture-value" }
    ]) {
      await expectInvalidBody(
        aiOutboxClaimInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(aiOutboxClaimInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        aiOutboxClaimInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    const payload = JSON.stringify({ limit: 25 });
    await expectInvalidBody(
      aiOutboxClaimInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
          body: payload,
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      aiOutboxClaimInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
          headers: { "Content-Length": "2049" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      aiOutboxClaimInputFromRequest(jsonRequest(payload.padEnd(2049, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ limit: 25, staleProcessingSeconds: 300 });
    const expected = { limit: 25, staleProcessingSeconds: 300 };

    await expect(
      aiOutboxClaimInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual(expected);
    await expect(
      aiOutboxClaimInputFromRequest(jsonRequest(payload.padEnd(2048, " ")))
    ).resolves.toEqual(expected);
    await expect(
      aiOutboxClaimInputFromRequest(jsonRequest(payload, { "Content-Length": "2048" }))
    ).resolves.toEqual(expected);
  });
});
