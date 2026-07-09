import { describe, expect, it } from "vitest";
import { aiMediaAssetLifecycleInputFromRequest } from "./aiMediaLifecyclePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await aiMediaAssetLifecycleInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid media lifecycle body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/media/asset/quarantine", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker AI media lifecycle primitives", () => {
  it("accepts absent or blank bodies as an empty lifecycle input", async () => {
    expect(
      await aiMediaAssetLifecycleInputFromRequest(
        new Request("https://api.digentra.example/media/asset/delete", {
          method: "DELETE"
        })
      )
    ).toEqual({});
    expect(
      await aiMediaAssetLifecycleInputFromRequest(jsonRequest("   "))
    ).toEqual({});
  });

  it("normalizes a bounded lifecycle reason", async () => {
    expect(
      await aiMediaAssetLifecycleInputFromRequest(
        jsonRequest(JSON.stringify({ reason: "  policy violation  " }))
      )
    ).toEqual({ reason: "policy violation" });
    expect(
      await aiMediaAssetLifecycleInputFromRequest(
        jsonRequest(JSON.stringify({ reason: null }))
      )
    ).toEqual({});
  });

  it("rejects oversized or non-JSON request envelopes", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/media/asset/delete", {
        headers: { "Content-Length": "4097" },
        method: "DELETE"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/media/asset/delete", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "DELETE"
      })
    );
    await expectInvalidBody(jsonRequest(`{"reason":"${"x".repeat(4090)}"}`));
  });

  it("rejects malformed JSON, non-object payloads, and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ reason: "ok", secret: "no" }))
    );
  });

  it("rejects non-string, blank, and oversized reasons", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ reason: 1 })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ reason: "   " })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ reason: "x".repeat(501) })));
  });
});
