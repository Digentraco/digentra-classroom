import { describe, expect, it } from "vitest";
import { dataGovernanceHardeningInputFromRequest } from "./dataGovernanceHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await dataGovernanceHardeningInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid data governance hardening body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/data-governance-hardening",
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

describe("Worker data governance hardening primitives", () => {
  it("accepts fulfilled and rejected subject request statuses", async () => {
    await expect(
      dataGovernanceHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ subjectRequestStatus: "fulfilled" }))
      )
    ).resolves.toEqual({ subjectRequestStatus: "fulfilled" });
    await expect(
      dataGovernanceHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ subjectRequestStatus: "rejected" }))
      )
    ).resolves.toEqual({ subjectRequestStatus: "rejected" });
  });

  it("rejects missing, null, and unsupported statuses", async () => {
    await expectInvalidBody(jsonRequest(""));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ subjectRequestStatus: null }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ subjectRequestStatus: "in_review" }))
    );
  });

  it("rejects malformed structures, unknown keys, and secret-bearing payloads", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ subjectRequestStatus: "fulfilled", tenantId: "spoofed" }))
    );
    await expectInvalidBody(
      jsonRequest(
        JSON.stringify({ subjectRequestStatus: "fulfilled", webhookSecret: "raw-secret" })
      )
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/security/data-governance-hardening",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/security/data-governance-hardening",
        {
          headers: { "Content-Length": "2049" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 2048 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ subjectRequestStatus: "fulfilled" });

    await expect(
      dataGovernanceHardeningInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(2048 - payload.length)}`)
      )
    ).resolves.toEqual({ subjectRequestStatus: "fulfilled" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(2049 - payload.length)}`)
    );
  });
});
