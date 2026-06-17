import { describe, expect, it, vi } from "vitest";
import {
  canonicalJson,
  signAiWebhookPayload,
  verifyAiWebhookSignature
} from "./aiWebhookSecurity";

describe("AI webhook security", () => {
  it("signs canonical JSON payloads independent of key order", () => {
    const timestamp = "2026-06-17T12:00:00.000Z";
    const left = signAiWebhookPayload({
      payload: { b: 2, a: { d: 4, c: 3 } },
      secret: "secret",
      timestamp
    });
    const right = signAiWebhookPayload({
      payload: { a: { c: 3, d: 4 }, b: 2 },
      secret: "secret",
      timestamp
    });

    expect(canonicalJson({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
    expect(left).toBe(right);
  });

  it("verifies signed provider webhooks and rejects tampering", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T12:00:00.000Z"));

    try {
      const timestamp = "2026-06-17T12:00:00.000Z";
      const payload = { requestId: "req_1", status: "completed" };
      const signature = signAiWebhookPayload({
        payload,
        secret: "secret",
        timestamp
      });

      expect(() =>
        verifyAiWebhookSignature({
          payload,
          secret: "secret",
          signature,
          timestamp
        })
      ).not.toThrow();
      expect(() =>
        verifyAiWebhookSignature({
          payload: { ...payload, status: "failed" },
          secret: "secret",
          signature,
          timestamp
        })
      ).toThrow("AI provider webhook signature is invalid.");
      expect(() =>
        verifyAiWebhookSignature({
          payload,
          secret: "secret",
          signature,
          timestamp: "2026-06-17T11:00:00.000Z"
        })
      ).toThrow("AI provider webhook timestamp is outside the replay window.");
    } finally {
      vi.useRealTimers();
    }
  });
});
