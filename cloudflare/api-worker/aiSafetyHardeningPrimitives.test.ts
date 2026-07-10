import { describe, expect, it, vi } from "vitest";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import {
  aiSafetyHardeningInputFromRequest,
  aiSafetyHardeningReviewNote
} from "./aiSafetyHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

vi.mock("./aiOutboxEventPrimitives", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./aiOutboxEventPrimitives")>();

  return {
    ...actual,
    assertNoOutboxSecretFields: vi.fn(actual.assertNoOutboxSecretFields)
  };
});

function expectInvalidNote(value: unknown): void {
  try {
    aiSafetyHardeningReviewNote(value);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid AI safety review note rejection");
}

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await aiSafetyHardeningInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid AI safety hardening body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/ai-safety-hardening",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "POST"
    }
  );
}

describe("Worker AI safety hardening primitives", () => {
  it("normalizes optional review notes", () => {
    expect(aiSafetyHardeningReviewNote(undefined)).toBeUndefined();
    expect(aiSafetyHardeningReviewNote(null)).toBeUndefined();
    expect(aiSafetyHardeningReviewNote("")).toBeUndefined();
    expect(aiSafetyHardeningReviewNote("  curriculum review complete  ")).toBe(
      "curriculum review complete"
    );
  });

  it("enforces review-note type, length, and control-character safety", () => {
    const note = "x".repeat(800);

    expect(aiSafetyHardeningReviewNote(note)).toBe(note);
    expectInvalidNote(1);
    expectInvalidNote("   ");
    expectInvalidNote("x".repeat(801));
    expectInvalidNote("unsafe\ntext");
  });

  it("accepts absent, blank, and normalized request notes", async () => {
    await expect(aiSafetyHardeningInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      aiSafetyHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ reviewNote: "" }))
      )
    ).resolves.toEqual({});
    await expect(
      aiSafetyHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ reviewNote: "  reviewed flagged outputs  " }))
      )
    ).resolves.toEqual({ reviewNote: "reviewed flagged outputs" });
  });

  it("delegates parsed payloads to the shared secret-field guard", async () => {
    const guard = vi.mocked(assertNoOutboxSecretFields);

    guard.mockClear();

    await expect(
      aiSafetyHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ reviewNote: "reviewed" }))
      )
    ).resolves.toEqual({ reviewNote: "reviewed" });
    expect(guard).toHaveBeenCalledOnce();
    expect(guard).toHaveBeenCalledWith(
      { reviewNote: "reviewed" },
      expect.any(Function)
    );
  });

  it("rejects malformed structures, unknown keys, and secret-bearing payloads", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ reviewNote: "reviewed", tenantId: "spoofed" }))
    );
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({ reviewNote: { webhookSecret: "raw-secret" } })
      )
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/security/ai-safety-hardening",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/security/ai-safety-hardening",
        {
          headers: { "Content-Length": "2049" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 2048 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ reviewNote: "reviewed" });

    await expect(
      aiSafetyHardeningInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(2048 - payload.length)}`)
      )
    ).resolves.toEqual({ reviewNote: "reviewed" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(2049 - payload.length)}`)
    );
  });
});
