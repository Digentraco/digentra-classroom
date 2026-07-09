import { describe, expect, it } from "vitest";
import {
  launchInputSafeText,
  policyReadinessHardeningInputFromRequest
} from "./launchInputPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function expectInvalidValue(value: unknown, maxLength = 500): void {
  try {
    launchInputSafeText(value, maxLength);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid launch text rejection");
}

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await policyReadinessHardeningInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid policy readiness body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/policy-readiness/harden", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker launch input primitives", () => {
  it("normalizes optional launch text", () => {
    expect(launchInputSafeText(undefined, 500)).toBeUndefined();
    expect(launchInputSafeText(null, 500)).toBeUndefined();
    expect(launchInputSafeText("   ", 500)).toBeUndefined();
    expect(launchInputSafeText("  readiness reviewed  ", 500)).toBe(
      "readiness reviewed"
    );
  });

  it("rejects non-string, oversized, and control-character text", () => {
    expectInvalidValue(1);
    expectInvalidValue("x".repeat(501));
    expectInvalidValue("unsafe\ntext");
  });

  it("accepts text at the configured maximum", () => {
    const note = "x".repeat(500);

    expect(launchInputSafeText(note, 500)).toBe(note);
  });

  it("accepts absent, blank, and normalized policy notes", async () => {
    await expect(policyReadinessHardeningInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      policyReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ note: "   " }))
      )
    ).resolves.toEqual({});
    await expect(
      policyReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  reviewed  " }))
      )
    ).resolves.toEqual({ note: "reviewed" });
  });

  it("rejects malformed structures, unknown keys, and invalid notes", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ note: 1 })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ note: "ok", tenantId: "spoofed" })));
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/policy-readiness/harden", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/policy-readiness/harden", {
        headers: { "Content-Length": "4097" },
        method: "POST"
      })
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ note: "reviewed" });

    await expect(
      policyReadinessHardeningInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ note: "reviewed" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
