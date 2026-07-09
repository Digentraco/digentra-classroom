import { describe, expect, it } from "vitest";
import {
  dataSubjectRequestStatuses,
  dataSubjectRequestStatusInputFromRequest
} from "./dataSubjectRequestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await dataSubjectRequestStatusInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid data subject request body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_001",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "PATCH"
    }
  );
}

describe("Worker data subject request primitives", () => {
  it("owns the complete data subject request status vocabulary", () => {
    expect([...dataSubjectRequestStatuses]).toEqual([
      "open",
      "in_review",
      "fulfilled",
      "rejected"
    ]);
  });

  it.each(["open", "in_review", "fulfilled", "rejected"] as const)(
    "accepts the %s status",
    async (status) => {
      await expect(
        dataSubjectRequestStatusInputFromRequest(jsonRequest(JSON.stringify({ status })))
      ).resolves.toEqual({ status });
    }
  );

  it("rejects missing, unsupported, and null statuses", async () => {
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "closed" })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: null })));
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ requesterName: "spoofed", status: "fulfilled" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_001",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_001",
        {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        }
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ status: "fulfilled" });

    await expect(
      dataSubjectRequestStatusInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ status: "fulfilled" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
