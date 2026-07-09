import { describe, expect, it } from "vitest";
import { emptyJsonObjectInputFromRequest } from "./emptyJsonObjectPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await emptyJsonObjectInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid empty-object body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/commands/empty", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker empty JSON object primitives", () => {
  it("accepts absent and blank command bodies", async () => {
    await expect(
      emptyJsonObjectInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/commands/empty", {
          method: "POST"
        })
      )
    ).resolves.toBeUndefined();
    await expect(emptyJsonObjectInputFromRequest(jsonRequest("   "))).resolves.toBeUndefined();
  });

  it("accepts an empty JSON object", async () => {
    await expect(emptyJsonObjectInputFromRequest(jsonRequest("{}"))).resolves.toBeUndefined();
  });

  it("rejects non-empty objects and non-object payloads", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ action: "unexpected" })));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(jsonRequest("null"));
  });

  it("rejects malformed JSON and non-JSON content", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/commands/empty", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
  });

  it("rejects declared and actual bodies over 1,024 characters", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/commands/empty", {
        headers: { "Content-Length": "1025" },
        method: "POST"
      })
    );
    await expectInvalidBody(jsonRequest(JSON.stringify({}).padEnd(1025, " ")));
  });
});
