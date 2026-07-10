import { describe, expect, it } from "vitest";

import { launchReadinessHardeningInputFromRequest } from "./launchReadinessHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/implementation/launch-readiness-hardening",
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

  throw new Error("expected launch readiness hardening body rejection");
}

describe("Worker launch readiness hardening primitives", () => {
  it("accepts empty, billing activation, and billing preservation commands", async () => {
    await expect(
      launchReadinessHardeningInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      launchReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ activateBilling: true, note: "  Launch approved.  " }))
      )
    ).resolves.toEqual({ activateBilling: true, note: "Launch approved." });
    await expect(
      launchReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ activateBilling: false }))
      )
    ).resolves.toEqual({ activateBilling: false });
  });

  it("accepts absent, null, blank, and exact 800-character notes", async () => {
    for (const note of [undefined, null, "   "]) {
      await expect(
        launchReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ note }))
        )
      ).resolves.toEqual({});
    }
    const note = "n".repeat(800);
    await expect(
      launchReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
    ).resolves.toEqual({ note });
  });

  it("rejects non-boolean billing activation values", async () => {
    for (const activateBilling of [null, 0, 1, "true", {}, []]) {
      await expectInvalidBody(
        launchReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ activateBilling }))
        )
      );
    }
  });

  it("rejects invalid and secret-bearing notes", async () => {
    for (const note of [1, true, {}, "n".repeat(801), "unsafe\nnote", { apiKey: "secret" }]) {
      await expectInvalidBody(
        launchReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
      );
    }
  });

  it("rejects unknown keys, identity injection, arrays, and malformed JSON", async () => {
    for (const body of [
      { activateBilling: true, tenantId: "tenant_spoofed" },
      { activateBilling: true, userId: "user_spoofed" },
      { activateBilling: true, unexpected: true }
    ]) {
      await expectInvalidBody(
        launchReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(launchReadinessHardeningInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(launchReadinessHardeningInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      launchReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-readiness-hardening", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      launchReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-readiness-hardening", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ activateBilling: true });
    await expectInvalidBody(
      launchReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ activateBilling: true, note: "Approved" });
    await expect(
      launchReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/launch-readiness-hardening", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ activateBilling: true, note: "Approved" });
    await expect(
      launchReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ activateBilling: true, note: "Approved" });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      launchReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ activateBilling: false }), {
          "Content-Length": "4096"
        })
      )
    ).resolves.toEqual({ activateBilling: false });
  });
});
