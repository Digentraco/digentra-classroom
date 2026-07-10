import { describe, expect, it } from "vitest";

import { launchWorkOrderSlaReviewInputFromRequest } from "./launchWorkOrderSlaReviewPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/launch-work-orders/sla-review",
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

  throw new Error("expected launch work-order SLA review body rejection");
}

describe("Worker launch work-order SLA review primitives", () => {
  it("accepts an empty command and normalizes bounded values", async () => {
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(
        jsonRequest(JSON.stringify({
          dueSoonHours: 24,
          escalateOverdueHours: 48,
          note: "  Review district launch SLAs  "
        }))
      )
    ).resolves.toEqual({
      dueSoonHours: 24,
      escalateOverdueHours: 48,
      note: "Review district launch SLAs"
    });
  });

  it("accepts exact numeric and note boundaries", async () => {
    const note = "n".repeat(500);

    await expect(
      launchWorkOrderSlaReviewInputFromRequest(
        jsonRequest(JSON.stringify({
          dueSoonHours: 1,
          escalateOverdueHours: 1,
          note
        }))
      )
    ).resolves.toEqual({ dueSoonHours: 1, escalateOverdueHours: 1, note });
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(
        jsonRequest(JSON.stringify({ dueSoonHours: 168, escalateOverdueHours: 720 }))
      )
    ).resolves.toEqual({ dueSoonHours: 168, escalateOverdueHours: 720 });
  });

  it("rejects invalid due-soon hour values", async () => {
    for (const dueSoonHours of [null, "24", 0, 169, 1.5, true, {}, []]) {
      await expectInvalidBody(
        launchWorkOrderSlaReviewInputFromRequest(
          jsonRequest(JSON.stringify({ dueSoonHours }))
        )
      );
    }
  });

  it("rejects invalid escalation hour values", async () => {
    for (const escalateOverdueHours of [null, "48", 0, 721, 1.5, false, {}, []]) {
      await expectInvalidBody(
        launchWorkOrderSlaReviewInputFromRequest(
          jsonRequest(JSON.stringify({ escalateOverdueHours }))
        )
      );
    }
  });

  it("rejects invalid notes and accepts absent or blank notes", async () => {
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(jsonRequest(JSON.stringify({ note: "   " })))
    ).resolves.toEqual({});

    for (const note of [null, 0, true, {}, [], "unsafe\nvalue", "n".repeat(501)]) {
      await expectInvalidBody(
        launchWorkOrderSlaReviewInputFromRequest(jsonRequest(JSON.stringify({ note })))
      );
    }
  });

  it("rejects unknown keys, identity injection, non-object roots, and malformed JSON", async () => {
    for (const body of [
      { dueSoonHours: 24, tenantId: "tenant_spoofed" },
      { dueSoonHours: 24, userId: "user_spoofed" },
      { dueSoonHours: 24, apiKey: "raw-secret" }
    ]) {
      await expectInvalidBody(
        launchWorkOrderSlaReviewInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        launchWorkOrderSlaReviewInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
    await expectInvalidBody(
      launchWorkOrderSlaReviewInputFromRequest(jsonRequest("{"))
    );
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      launchWorkOrderSlaReviewInputFromRequest(
        new Request("https://api.digentra.example/launch-work-orders/sla-review", {
          body: JSON.stringify({ dueSoonHours: 24 }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      launchWorkOrderSlaReviewInputFromRequest(
        new Request("https://api.digentra.example/launch-work-orders/sla-review", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ dueSoonHours: 24 });
    await expectInvalidBody(
      launchWorkOrderSlaReviewInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ dueSoonHours: 24 });

    await expect(
      launchWorkOrderSlaReviewInputFromRequest(
        new Request("https://api.digentra.example/launch-work-orders/sla-review", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ dueSoonHours: 24 });
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ dueSoonHours: 24 });
    await expect(
      launchWorkOrderSlaReviewInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ dueSoonHours: 24 });
  });
});
