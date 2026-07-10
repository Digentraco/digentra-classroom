import { describe, expect, it } from "vitest";
import {
  policyViolationStatusInputFromRequest
} from "./policyViolationStatusPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/compliance/violations/violation_001/status",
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

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid policy violation status body rejection");
}

describe("Worker policy violation status primitives", () => {
  it("normalizes acknowledged and resolved status bodies", async () => {
    await expect(
      policyViolationStatusInputFromRequest(
        jsonRequest(JSON.stringify({ status: "acknowledged" }))
      )
    ).resolves.toEqual({ status: "acknowledged" });

    await expect(
      policyViolationStatusInputFromRequest(
        jsonRequest(
          JSON.stringify({
            resolutionNote: "  Remediated and verified.  ",
            status: "resolved"
          })
        )
      )
    ).resolves.toEqual({
      resolutionNote: "Remediated and verified.",
      status: "resolved"
    });
  });

  it("rejects resolved status without a non-empty resolution note", async () => {
    for (const resolutionNote of [undefined, "", "   ", null, 123]) {
      await expectInvalidBody(
        policyViolationStatusInputFromRequest(
          jsonRequest(JSON.stringify({ resolutionNote, status: "resolved" }))
        )
      );
    }
  });

  it("allows an omitted note for acknowledged status", async () => {
    await expect(
      policyViolationStatusInputFromRequest(
        jsonRequest(JSON.stringify({ resolutionNote: "", status: "acknowledged" }))
      )
    ).resolves.toEqual({ status: "acknowledged" });
  });

  it("trims notes and enforces the exact 500-character boundary", async () => {
    const note = "n".repeat(500);

    await expect(
      policyViolationStatusInputFromRequest(
        jsonRequest(JSON.stringify({ resolutionNote: note, status: "acknowledged" }))
      )
    ).resolves.toEqual({ resolutionNote: note, status: "acknowledged" });

    await expectInvalidBody(
      policyViolationStatusInputFromRequest(
        jsonRequest(JSON.stringify({ resolutionNote: "n".repeat(501), status: "acknowledged" }))
      )
    );
  });

  it("rejects unknown keys, tenant identity injection, and unsupported statuses", async () => {
    for (const body of [
      { status: "acknowledged", tenantId: "tenant_spoofed" },
      { status: "acknowledged", userId: "user_spoofed" },
      { status: "pending" },
      { status: null },
      { status: 123 }
    ]) {
      await expectInvalidBody(
        policyViolationStatusInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects non-string notes and malformed JSON structures", async () => {
    for (const body of [
      { resolutionNote: {}, status: "acknowledged" },
      { resolutionNote: [], status: "acknowledged" },
      { resolutionNote: "ok", status: "acknowledged", unexpected: true }
    ]) {
      await expectInvalidBody(
        policyViolationStatusInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }

    await expectInvalidBody(policyViolationStatusInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(policyViolationStatusInputFromRequest(jsonRequest("[]")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      policyViolationStatusInputFromRequest(
        new Request("https://api.digentra.example/status", {
          body: JSON.stringify({ status: "acknowledged" }),
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        })
      )
    );
    await expectInvalidBody(
      policyViolationStatusInputFromRequest(
        new Request("https://api.digentra.example/status", {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        })
      )
    );

    const payload = JSON.stringify({ status: "acknowledged" });
    await expectInvalidBody(
      policyViolationStatusInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ status: "acknowledged" });

    await expect(
      policyViolationStatusInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ status: "acknowledged" });
  });
});
