import { describe, expect, it } from "vitest";

import { aiOutboxDispatchResultInputFromRequest } from "./aiOutboxDispatchResultPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const routeUrl =
  "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/dispatch-result";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(routeUrl, {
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

  throw new Error("expected AI outbox dispatch-result body rejection");
}

describe("Worker AI outbox dispatch-result primitives", () => {
  it("parses a sent outcome with the canonical retry default", async () => {
    await expect(
      aiOutboxDispatchResultInputFromRequest(
        jsonRequest(JSON.stringify({ outcome: "sent" }))
      )
    ).resolves.toEqual({ outcome: "sent", retryAfterSeconds: 60 });
  });

  it("parses retrying and failed outcomes with trimmed errors and retry defaults", async () => {
    await expect(
      aiOutboxDispatchResultInputFromRequest(
        jsonRequest(JSON.stringify({ errorMessage: "  provider timeout  ", outcome: "retrying" }))
      )
    ).resolves.toEqual({
      errorMessage: "provider timeout",
      outcome: "retrying",
      retryAfterSeconds: 60
    });
    await expect(
      aiOutboxDispatchResultInputFromRequest(
        jsonRequest(
          JSON.stringify({
            errorMessage: "provider rejected request",
            outcome: "failed",
            retryAfterSeconds: null
          })
        )
      )
    ).resolves.toEqual({
      errorMessage: "provider rejected request",
      outcome: "failed",
      retryAfterSeconds: 60
    });
  });

  it("accepts exact error-message and retry-window boundaries", async () => {
    for (const [errorMessage, retryAfterSeconds] of [
      ["e", 30],
      ["e".repeat(2_000), 86_400]
    ] as const) {
      await expect(
        aiOutboxDispatchResultInputFromRequest(
          jsonRequest(
            JSON.stringify({ errorMessage, outcome: "retrying", retryAfterSeconds })
          )
        )
      ).resolves.toEqual({ errorMessage, outcome: "retrying", retryAfterSeconds });
    }
  });

  it("rejects missing, malformed, and unknown outcomes", async () => {
    for (const outcome of [undefined, null, "", " ", "delivered", 1, true]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(
          jsonRequest(JSON.stringify({ outcome }))
        )
      );
    }
  });

  it("rejects error and retry fields for sent outcomes", async () => {
    for (const body of [
      { errorMessage: "unexpected", outcome: "sent" },
      { errorMessage: null, outcome: "sent" },
      { outcome: "sent", retryAfterSeconds: 60 },
      { outcome: "sent", retryAfterSeconds: null }
    ]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects invalid and secret-bearing dispatch errors", async () => {
    for (const errorMessage of [
      undefined,
      null,
      "",
      " ",
      1,
      "e".repeat(2_001),
      "postgres://user:password@database.internal/classroom", // fixture: secret-pattern rejection
      "Authorization: Bearer fixture-token-value",
      "api_key=fixture-value",
      "client_secret=fixture-value",
      "password=fixture-value",
      "sk-abcdefghijklmnopqrstuvwxyz", // fixture: secret-pattern rejection
      "AIzaabcdefghijklmnopqrstuvwxyz123456"
    ]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(
          jsonRequest(JSON.stringify({ errorMessage, outcome: "failed" }))
        )
      );
    }
  });

  it("rejects invalid retry windows", async () => {
    for (const retryAfterSeconds of [true, false, "", " ", "value", 29, 86_401, 30.5]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(
          jsonRequest(
            JSON.stringify({
              errorMessage: "provider timeout",
              outcome: "retrying",
              retryAfterSeconds
            })
          )
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, malformed JSON, and invalid roots", async () => {
    for (const body of [
      { outcome: "sent", unexpected: true },
      { outcome: "sent", tenantId: "spoofed" },
      { outcome: "sent", userId: "spoofed" },
      { outcome: "sent", apiKey: "fixture-value" }
    ]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(aiOutboxDispatchResultInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        aiOutboxDispatchResultInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("enforces JSON content and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ outcome: "sent" });
    await expectInvalidBody(
      aiOutboxDispatchResultInputFromRequest(new Request(routeUrl, { method: "POST" }))
    );
    await expectInvalidBody(
      aiOutboxDispatchResultInputFromRequest(
        new Request(routeUrl, { body: payload, method: "POST" })
      )
    );
    await expectInvalidBody(aiOutboxDispatchResultInputFromRequest(jsonRequest("   ")));
    await expectInvalidBody(
      aiOutboxDispatchResultInputFromRequest(
        new Request(routeUrl, {
          headers: { "Content-Length": "4097", "Content-Type": "application/json" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      aiOutboxDispatchResultInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
    await expect(
      aiOutboxDispatchResultInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ outcome: "sent", retryAfterSeconds: 60 });
    await expect(
      aiOutboxDispatchResultInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ outcome: "sent", retryAfterSeconds: 60 });
  });
});
