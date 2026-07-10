import { describe, expect, it } from "vitest";

import { launchSlaMonitorInputFromRequest } from "./launchSlaMonitorPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/launch-work-orders/sla-monitor",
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

  throw new Error("expected launch SLA monitor body rejection");
}

describe("Worker launch SLA monitor primitives", () => {
  it("accepts empty, manual, and scheduled monitor commands", async () => {
    await expect(launchSlaMonitorInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      launchSlaMonitorInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  Monitor reviewed.  ", trigger: "manual" }))
      )
    ).resolves.toEqual({ note: "Monitor reviewed.", trigger: "manual" });
    await expect(
      launchSlaMonitorInputFromRequest(
        jsonRequest(JSON.stringify({ trigger: "scheduled" }))
      )
    ).resolves.toEqual({ trigger: "scheduled" });
  });

  it("accepts blank and exact 500-character notes", async () => {
    await expect(
      launchSlaMonitorInputFromRequest(jsonRequest(JSON.stringify({ note: "   " })))
    ).resolves.toEqual({});
    const note = "n".repeat(500);
    await expect(
      launchSlaMonitorInputFromRequest(jsonRequest(JSON.stringify({ note })))
    ).resolves.toEqual({ note });
  });

  it("rejects unsupported trigger values", async () => {
    for (const trigger of [null, "", "MANUAL", "automatic", 1, true]) {
      await expectInvalidBody(
        launchSlaMonitorInputFromRequest(jsonRequest(JSON.stringify({ trigger })))
      );
    }
  });

  it("rejects non-string, oversized, and control-character notes", async () => {
    for (const note of [null, 1, true, "n".repeat(501), "unsafe\nnote"]) {
      await expectInvalidBody(
        launchSlaMonitorInputFromRequest(jsonRequest(JSON.stringify({ note })))
      );
    }
  });

  it("rejects unknown keys, identity injection, arrays, and malformed JSON", async () => {
    for (const body of [
      { tenantId: "tenant_spoofed", trigger: "manual" },
      { trigger: "manual", userId: "user_spoofed" },
      { dryRun: true, trigger: "manual" }
    ]) {
      await expectInvalidBody(
        launchSlaMonitorInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(launchSlaMonitorInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(launchSlaMonitorInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      launchSlaMonitorInputFromRequest(
        new Request("https://api.digentra.example/sla-monitor", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      launchSlaMonitorInputFromRequest(
        new Request("https://api.digentra.example/sla-monitor", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ trigger: "manual" });
    await expectInvalidBody(
      launchSlaMonitorInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ note: "Reviewed", trigger: "scheduled" });
    await expect(
      launchSlaMonitorInputFromRequest(
        new Request("https://api.digentra.example/sla-monitor", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ note: "Reviewed", trigger: "scheduled" });
    await expect(
      launchSlaMonitorInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ note: "Reviewed", trigger: "scheduled" });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      launchSlaMonitorInputFromRequest(
        jsonRequest(JSON.stringify({ trigger: "manual" }), {
          "Content-Length": "4096"
        })
      )
    ).resolves.toEqual({ trigger: "manual" });
  });
});
