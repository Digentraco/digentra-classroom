import { describe, expect, it } from "vitest";
import { createDemoSessionInputFromRequest } from "./demoSessionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await createDemoSessionInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid demo-session body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/auth/demo-session", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker demo-session primitives", () => {
  it("normalizes a valid user and managed device name", async () => {
    expect(
      await createDemoSessionInputFromRequest(
        jsonRequest(JSON.stringify({
          deviceName: "  Managed MacBook  ",
          userId: "  user_teacher  "
        }))
      )
    ).toEqual({
      deviceName: "Managed MacBook",
      userId: "user_teacher"
    });
  });

  it("rejects missing fields, unknown keys, and non-object bodies", async () => {
    await expectInvalidBody(jsonRequest(""));
    await expectInvalidBody(jsonRequest(JSON.stringify({ deviceName: "Managed MacBook" })));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "Managed MacBook", role: "owner", userId: "user_teacher" }))
    );
    await expectInvalidBody(jsonRequest("[]"));
  });

  it("enforces the user identifier format and length", async () => {
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "Managed MacBook", userId: "user/teacher" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "Managed MacBook", userId: "u".repeat(161) }))
    );
  });

  it("enforces bounded control-character-free device names", async () => {
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "Managed\u0000MacBook", userId: "user_teacher" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "d".repeat(121), userId: "user_teacher" }))
    );
  });

  it("rejects malformed, oversized, or non-JSON request envelopes", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/auth/demo-session", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/auth/demo-session", {
        headers: { "Content-Length": "2049" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ deviceName: "d".repeat(2010), userId: "user_teacher" }))
    );
  });
});
