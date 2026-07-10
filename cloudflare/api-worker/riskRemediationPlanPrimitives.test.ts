import { describe, expect, it } from "vitest";

import { riskRemediationPlanInputFromRequest } from "./riskRemediationPlanPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/risk-register/remediation-plan", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected risk remediation plan body rejection");
}

describe("Worker risk remediation plan primitives", () => {
  it("accepts an empty command body", async () => {
    await expect(
      riskRemediationPlanInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
  });

  it("normalizes all fields while preserving risk id order and duplicates", async () => {
    await expect(
      riskRemediationPlanInputFromRequest(
        jsonRequest(JSON.stringify({
          includeWatchItems: true,
          note: "  Prioritize launch blockers  ",
          notifyOwners: false,
          riskIds: ["  risk.high:01  ", "risk.watch", "risk.high:01"]
        }))
      )
    ).resolves.toEqual({
      includeWatchItems: true,
      note: "Prioritize launch blockers",
      notifyOwners: false,
      riskIds: ["risk.high:01", "risk.watch", "risk.high:01"]
    });
  });

  it("accepts exact risk id, collection, and note boundaries", async () => {
    const riskIds = Array.from({ length: 12 }, (_, index) =>
      index === 0 ? "r".repeat(200) : `risk_${index}`
    );
    const note = "n".repeat(500);

    await expect(
      riskRemediationPlanInputFromRequest(
        jsonRequest(JSON.stringify({
          includeWatchItems: false,
          note,
          notifyOwners: true,
          riskIds
        }))
      )
    ).resolves.toEqual({
      includeWatchItems: false,
      note,
      notifyOwners: true,
      riskIds
    });
  });

  it("omits a blank note and preserves an explicitly empty risk list", async () => {
    await expect(
      riskRemediationPlanInputFromRequest(
        jsonRequest(JSON.stringify({ note: "   ", riskIds: [] }))
      )
    ).resolves.toEqual({ riskIds: [] });
  });

  it("rejects invalid risk id collections and entries", async () => {
    for (const riskIds of [
      null,
      true,
      {},
      "risk_1",
      Array.from({ length: 13 }, (_, index) => `risk_${index}`),
      [1],
      [""],
      ["   "],
      ["r".repeat(201)]
    ]) {
      await expectInvalidBody(
        riskRemediationPlanInputFromRequest(
          jsonRequest(JSON.stringify({ riskIds }))
        )
      );
    }
  });

  it("rejects invalid switches and notes", async () => {
    for (const body of [
      { includeWatchItems: null },
      { includeWatchItems: 1 },
      { includeWatchItems: "true" },
      { notifyOwners: null },
      { notifyOwners: 0 },
      { notifyOwners: "false" },
      { note: null },
      { note: true },
      { note: {} },
      { note: "n".repeat(501) }
    ]) {
      await expectInvalidBody(
        riskRemediationPlanInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects unknown keys, identity injection, secret fields, and invalid roots", async () => {
    for (const body of [
      { unexpected: true },
      { tenantId: "spoofed" },
      { userId: "spoofed" },
      { apiKey: "fixture-value" }
    ]) {
      await expectInvalidBody(
        riskRemediationPlanInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(riskRemediationPlanInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        riskRemediationPlanInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    const payload = JSON.stringify({ riskIds: ["risk_1"] });
    await expectInvalidBody(
      riskRemediationPlanInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/risk-register/remediation-plan", {
          body: payload,
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      riskRemediationPlanInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/risk-register/remediation-plan", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      riskRemediationPlanInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ riskIds: ["risk_1"] });
    const expected = { riskIds: ["risk_1"] };

    await expect(
      riskRemediationPlanInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/risk-register/remediation-plan", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual(expected);
    await expect(
      riskRemediationPlanInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual(expected);
    await expect(
      riskRemediationPlanInputFromRequest(jsonRequest(payload, { "Content-Length": "4096" }))
    ).resolves.toEqual(expected);
  });
});
