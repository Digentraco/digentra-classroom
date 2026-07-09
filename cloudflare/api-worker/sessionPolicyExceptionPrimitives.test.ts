import { describe, expect, it } from "vitest";
import {
  sessionPolicyExceptionApprovalInputFromRequest,
  sessionPolicyExceptionStatusInputFromRequest
} from "./sessionPolicyExceptionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(operation: () => Promise<unknown>): Promise<void> {
  try {
    await operation();
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid session policy exception body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/session-policy-exceptions", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker session policy exception primitives", () => {
  it("accepts absent or blank approval bodies and normalizes reviewer notes", async () => {
    expect(
      await sessionPolicyExceptionApprovalInputFromRequest(
        new Request("https://api.digentra.example/session-policy-exceptions", {
          method: "POST"
        })
      )
    ).toEqual({});
    expect(
      await sessionPolicyExceptionApprovalInputFromRequest(jsonRequest("   "))
    ).toEqual({});
    expect(
      await sessionPolicyExceptionApprovalInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: "  monitored recovery  " }))
      )
    ).toEqual({ reviewerNote: "monitored recovery" });
    expect(
      await sessionPolicyExceptionApprovalInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: null }))
      )
    ).toEqual({});
  });

  it("rejects invalid approval fields and reviewer notes", async () => {
    await expectInvalidBody(() =>
      sessionPolicyExceptionApprovalInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: "ok", status: "approved" }))
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionApprovalInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: 1 }))
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionApprovalInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: "x".repeat(501) }))
      )
    );
  });

  it("requires an approved or rejected status and normalizes its reviewer note", async () => {
    expect(
      await sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(JSON.stringify({ status: "approved" }))
      )
    ).toEqual({ status: "approved" });
    expect(
      await sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: "  denied  ", status: "rejected" }))
      )
    ).toEqual({ reviewerNote: "denied", status: "rejected" });
    expect(
      await sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(JSON.stringify({ reviewerNote: null, status: "rejected" }))
      )
    ).toEqual({ status: "rejected" });
  });

  it("rejects missing, pending, or structurally invalid status input", async () => {
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(jsonRequest(""))
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(JSON.stringify({ status: "pending" }))
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(JSON.stringify({ extra: true, status: "approved" }))
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(jsonRequest("[]"))
    );
  });

  it("enforces the shared request envelope and JSON parsing limits", async () => {
    await expectInvalidBody(() =>
      sessionPolicyExceptionApprovalInputFromRequest(
        new Request("https://api.digentra.example/session-policy-exceptions", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionApprovalInputFromRequest(
        new Request("https://api.digentra.example/session-policy-exceptions", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(jsonRequest("{"))
    );
    await expectInvalidBody(() =>
      sessionPolicyExceptionStatusInputFromRequest(
        jsonRequest(`{"status":"approved","reviewerNote":"${"x".repeat(4050)}"}`)
      )
    );
  });
});
