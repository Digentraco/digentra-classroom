import { describe, expect, it } from "vitest";

import { launchApprovalHardeningInputFromRequest } from "./launchApprovalHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/launch-approval/hardening",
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

  throw new Error("expected launch approval hardening body rejection");
}

describe("Worker launch approval hardening primitives", () => {
  it("accepts an empty command and preserves independent boolean switches", async () => {
    await expect(
      launchApprovalHardeningInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      launchApprovalHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          acknowledgeCriticalRisks: false,
          acknowledgeWarnings: true,
          activateBilling: false
        }))
      )
    ).resolves.toEqual({
      acknowledgeCriticalRisks: false,
      acknowledgeWarnings: true,
      activateBilling: false
    });
  });

  it("normalizes notes and accepts the exact 800-character boundary", async () => {
    await expect(
      launchApprovalHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  approval reviewed  " }))
      )
    ).resolves.toEqual({ note: "approval reviewed" });

    const note = "n".repeat(800);
    await expect(
      launchApprovalHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
    ).resolves.toEqual({ note });
  });

  it("accepts absent, null, and blank notes without materializing them", async () => {
    for (const body of [{}, { note: null }, { note: "   " }]) {
      await expect(
        launchApprovalHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      ).resolves.toEqual({});
    }
  });

  it("rejects invalid launch approval switch values", async () => {
    for (const key of [
      "activateBilling",
      "acknowledgeWarnings",
      "acknowledgeCriticalRisks"
    ] as const) {
      for (const value of [null, 0, 1, "true", {}, []]) {
        await expectInvalidBody(
          launchApprovalHardeningInputFromRequest(
            jsonRequest(JSON.stringify({ [key]: value }))
          )
        );
      }
    }
  });

  it("rejects invalid and secret-bearing notes", async () => {
    for (const note of [0, true, {}, [], "unsafe\nvalue", "n".repeat(801)]) {
      await expectInvalidBody(
        launchApprovalHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
      );
    }
    await expectInvalidBody(
      launchApprovalHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ note: "reviewed", apiKey: "fixture-value" }))
      )
    );
  });

  it("rejects unknown keys and identity injection", async () => {
    for (const body of [
      { unexpected: true },
      { tenantId: "tenant_spoofed" },
      { userId: "user_spoofed" },
      { organizationId: "org_spoofed" }
    ]) {
      await expectInvalidBody(
        launchApprovalHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects malformed and non-object JSON roots", async () => {
    await expectInvalidBody(
      launchApprovalHardeningInputFromRequest(jsonRequest("{"))
    );
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        launchApprovalHardeningInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      launchApprovalHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-approval/hardening", {
          body: JSON.stringify({ activateBilling: true }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      launchApprovalHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-approval/hardening", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ activateBilling: true });
    await expectInvalidBody(
      launchApprovalHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ activateBilling: true });

    await expect(
      launchApprovalHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-approval/hardening", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ activateBilling: true });
    await expect(
      launchApprovalHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ activateBilling: true });
    await expect(
      launchApprovalHardeningInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ activateBilling: true });
  });
});
