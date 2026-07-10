import { describe, expect, it } from "vitest";
import {
  approvalStatuses,
  approvalStatusInputFromRequest
} from "./approvalStatusPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/approvals/approval_001/status",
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

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await approvalStatusInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid approval status body rejection");
}

describe("Worker approval status primitives", () => {
  it("owns the complete read-only approval status vocabulary", () => {
    expect([...approvalStatuses]).toEqual([
      "pending",
      "approved",
      "changes_requested",
      "rejected"
    ]);
  });

  it("accepts every supported approval status", async () => {
    for (const status of approvalStatuses) {
      await expect(
        approvalStatusInputFromRequest(jsonRequest(JSON.stringify({ status })))
      ).resolves.toEqual({ status });
    }
  });

  it("rejects missing, null, non-string, unsupported, and unknown fields", async () => {
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: null })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: 1 })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "closed" })));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ status: "approved", tenantId: "spoofed" }))
    );
  });

  it("rejects malformed and non-object JSON bodies", async () => {
    await expectInvalidBody(jsonRequest(""));
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(jsonRequest("null"));
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/approvals/approval_001/status",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/approvals/approval_001/status",
        {
          headers: { "Content-Length": "4097" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ status: "approved" });

    await expect(
      approvalStatusInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ status: "approved" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
