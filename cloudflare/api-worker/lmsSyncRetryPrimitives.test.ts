import { describe, expect, it } from "vitest";
import { lmsSyncRetryInputFromRequest } from "./lmsSyncRetryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await lmsSyncRetryInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid LMS sync retry body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/lms/sync-runs/run_001/retry", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker LMS sync retry primitives", () => {
  it("accepts omitted integration selection", async () => {
    expect(await lmsSyncRetryInputFromRequest(jsonRequest(""))).toEqual({});
    expect(await lmsSyncRetryInputFromRequest(jsonRequest("{}"))).toEqual({});
  });

  it("normalizes a path-safe integration identifier", async () => {
    expect(
      await lmsSyncRetryInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId: "  lms_google-classroom  " }))
      )
    ).toEqual({ integrationId: "lms_google-classroom" });
  });

  it("rejects explicitly blank, null, or path-unsafe integration identifiers", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ integrationId: "   " })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ integrationId: null })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ integrationId: "lms/provider" })));
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ integrationId: "lms_google", tenantId: "tenant_other" }))
    );
  });

  it("enforces JSON content type and request body bounds", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/lms/sync-runs/run_001/retry", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/lms/sync-runs/run_001/retry", {
        headers: { "Content-Length": "4097" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ integrationId: "i".repeat(4090) }))
    );
  });
});
