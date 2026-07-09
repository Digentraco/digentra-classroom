import { describe, expect, it } from "vitest";
import {
  dataRetentionModes,
  dataRetentionRunInputFromRequest
} from "./dataRetentionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await dataRetentionRunInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid data retention run body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/data-governance/retention-runs",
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

describe("Worker data retention primitives", () => {
  it("owns the complete data retention mode vocabulary", () => {
    expect([...dataRetentionModes]).toEqual(["dry_run", "apply"]);
  });

  it("accepts dry-run and apply modes", async () => {
    await expect(
      dataRetentionRunInputFromRequest(
        jsonRequest(JSON.stringify({ mode: "dry_run" }))
      )
    ).resolves.toEqual({ mode: "dry_run" });
    await expect(
      dataRetentionRunInputFromRequest(
        jsonRequest(JSON.stringify({ mode: "apply" }))
      )
    ).resolves.toEqual({ mode: "apply" });
  });

  it("rejects missing, null, and unsupported modes", async () => {
    await expectInvalidBody(jsonRequest(""));
    await expectInvalidBody(jsonRequest(JSON.stringify({ mode: null })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ mode: "preview" })));
  });

  it("rejects malformed structures, unknown keys, and secret-bearing payloads", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ mode: "dry_run", tenantId: "spoofed" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ mode: "dry_run", webhookSecret: "raw-secret" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/data-governance/retention-runs",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/data-governance/retention-runs",
        {
          headers: { "Content-Length": "2049" },
          method: "POST"
        }
      )
    );
  });

  it("accepts exactly 2048 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ mode: "dry_run" });

    await expect(
      dataRetentionRunInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(2048 - payload.length)}`)
      )
    ).resolves.toEqual({ mode: "dry_run" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(2049 - payload.length)}`)
    );
  });
});
