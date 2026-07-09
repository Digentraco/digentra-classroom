import { describe, expect, it } from "vitest";
import { launchApprovalWorkOrdersInputFromRequest } from "./launchApprovalWorkOrdersPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await launchApprovalWorkOrdersInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid launch approval work-order body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/launch-approval/work-orders",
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

describe("Worker launch approval work-order primitives", () => {
  it("accepts absent, null, blank, and normalized notes", async () => {
    await expect(launchApprovalWorkOrdersInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      launchApprovalWorkOrdersInputFromRequest(jsonRequest(JSON.stringify({ note: null })))
    ).resolves.toEqual({});
    await expect(
      launchApprovalWorkOrdersInputFromRequest(jsonRequest(JSON.stringify({ note: "   " })))
    ).resolves.toEqual({});
    await expect(
      launchApprovalWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  create remediation work orders  " }))
      )
    ).resolves.toEqual({ note: "create remediation work orders" });
  });

  it("accepts a note at the 500-character boundary", async () => {
    const note = "x".repeat(500);

    await expect(
      launchApprovalWorkOrdersInputFromRequest(jsonRequest(JSON.stringify({ note })))
    ).resolves.toEqual({ note });
  });

  it("rejects non-string, oversized, and control-character notes", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ note: 1 })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ note: "x".repeat(501) })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ note: "unsafe\ntext" })));
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ note: "reviewed", tenantId: "spoofed" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/launch-approval/work-orders",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/launch-approval/work-orders",
        {
          headers: { "Content-Length": "4097" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ note: "reviewed" });

    await expect(
      launchApprovalWorkOrdersInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ note: "reviewed" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
