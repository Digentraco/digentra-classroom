import { describe, expect, it } from "vitest";
import { policyViolationWorkOrdersInputFromRequest } from "./policyViolationWorkOrderPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/compliance/violations/work-orders",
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

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected policy violation work-order body rejection");
}

describe("Worker policy violation work-order primitives", () => {
  it("accepts an empty command and normalizes a note-only command", async () => {
    await expect(
      policyViolationWorkOrdersInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  Review affected resources.  " }))
      )
    ).resolves.toEqual({ note: "Review affected resources." });
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: null }))
      )
    ).resolves.toEqual({});
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: "   " }))
      )
    ).resolves.toEqual({});
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        new Request("https://api.digentra.example/work-orders", {
          body: new TextEncoder().encode(
            JSON.stringify({ note: "  No content type.  " })
          ),
          method: "POST"
        })
      )
    ).resolves.toEqual({ note: "No content type." });
  });

  it("trims, deduplicates, and preserves the input order of violation ids", async () => {
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(
          JSON.stringify({
            violationIds: [" violation_002 ", "violation_001", "violation_002"]
          })
        )
      )
    ).resolves.toEqual({
      violationIds: ["violation_002", "violation_001"]
    });
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ violationIds: [] }))
      )
    ).resolves.toEqual({});
  });

  it("accepts exactly 100 path-safe violation ids and rejects more", async () => {
    const violationIds = Array.from({ length: 100 }, (_, index) => `violation_${index}`);

    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ violationIds }))
      )
    ).resolves.toEqual({ violationIds });
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ violationIds: [...violationIds, "violation_100"] }))
      )
    );
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(
          JSON.stringify({ violationIds: Array.from({ length: 101 }, () => "duplicate") })
        )
      )
    );
  });

  it("rejects malformed or unsafe violation id arrays", async () => {
    for (const violationIds of [
      "violation_001",
      [""],
      ["unsafe id"],
      ["violation_001", 123],
      ["violation_001", null]
    ]) {
      await expectInvalidBody(
        policyViolationWorkOrdersInputFromRequest(
          jsonRequest(JSON.stringify({ violationIds }))
        )
      );
    }
  });

  it("enforces safe note normalization and the exact 500-character boundary", async () => {
    const note = "n".repeat(500);

    await expect(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note }))
      )
    ).resolves.toEqual({ note });
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: "n".repeat(501) }))
      )
    );
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: "unsafe\u0000note" }))
      )
    );
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        jsonRequest(JSON.stringify({ note: 123 }))
      )
    );
  });

  it("rejects unknown keys, identity injection, and malformed JSON", async () => {
    for (const body of [
      { note: "reviewed", tenantId: "tenant_spoofed" },
      { note: "reviewed", userId: "user_spoofed" },
      { note: "reviewed", unexpected: true }
    ]) {
      await expectInvalidBody(
        policyViolationWorkOrdersInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(policyViolationWorkOrdersInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(policyViolationWorkOrdersInputFromRequest(jsonRequest("[]")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        new Request("https://api.digentra.example/work-orders", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(
        new Request("https://api.digentra.example/work-orders", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    await expect(
      policyViolationWorkOrdersInputFromRequest(
        new Request("https://api.digentra.example/work-orders", {
          body: JSON.stringify({ note: "declared-boundary" }),
          headers: {
            "Content-Length": "4096",
            "Content-Type": "application/json"
          },
          method: "POST"
        })
      )
    ).resolves.toEqual({ note: "declared-boundary" });
    const payload = JSON.stringify({ note: "reviewed" });
    await expectInvalidBody(
      policyViolationWorkOrdersInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ note: "reviewed" });

    await expect(
      policyViolationWorkOrdersInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ note: "reviewed" });
  });
});
