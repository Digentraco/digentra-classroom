import { describe, expect, it } from "vitest";

import { accessReviewHardeningInputFromRequest } from "./accessReviewHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/access-review-hardening",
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

  throw new Error("expected access review hardening body rejection");
}

describe("Worker access review hardening primitives", () => {
  it("accepts empty and complete hardening commands with canonical timestamps", async () => {
    await expect(accessReviewHardeningInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      accessReviewHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          completionNote: "  Review completed.  ",
          periodEnd: "2026-07-10T15:30:00+03:00",
          periodStart: "2026-07-01T00:00:00.000Z"
        }))
      )
    ).resolves.toEqual({
      completionNote: "Review completed.",
      periodEnd: "2026-07-10T12:30:00.000Z",
      periodStart: "2026-07-01T00:00:00.000Z"
    });
  });

  it("accepts omitted, blank, and exact completion-note boundaries", async () => {
    for (const completionNote of [undefined, "", "   "]) {
      await expect(
        accessReviewHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ completionNote }))
        )
      ).resolves.toEqual({});
    }
    for (const completionNote of ["abc", "n".repeat(800)]) {
      await expect(
        accessReviewHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ completionNote }))
        )
      ).resolves.toEqual({ completionNote });
    }
  });

  it("rejects non-string, short, and oversized completion notes", async () => {
    for (const completionNote of [null, 0, true, {}, [], "a", "ab", "n".repeat(801)]) {
      await expectInvalidBody(
        accessReviewHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ completionNote }))
        )
      );
    }
  });

  it("accepts equal or independently omitted period boundaries and rejects invalid periods", async () => {
    const boundary = "2026-07-10T12:30:00.000Z";

    await expect(
      accessReviewHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ periodEnd: boundary, periodStart: boundary }))
      )
    ).resolves.toEqual({ periodEnd: boundary, periodStart: boundary });
    await expect(
      accessReviewHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ periodStart: boundary }))
      )
    ).resolves.toEqual({ periodStart: boundary });
    for (const periodStart of [null, "", "not-a-date", 0, true, {}, []]) {
      await expectInvalidBody(
        accessReviewHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ periodStart }))
        )
      );
    }
    await expectInvalidBody(
      accessReviewHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          periodEnd: "2026-07-01T00:00:00.000Z",
          periodStart: boundary
        }))
      )
    );
  });

  it("rejects unknown keys, identity injection, arrays, and malformed JSON", async () => {
    for (const body of [
      { completionNote: "Complete", tenantId: "tenant_spoofed" },
      { completionNote: "Complete", userId: "user_spoofed" },
      { completionNote: "Complete", webhookSecret: "raw-secret" }
    ]) {
      await expectInvalidBody(
        accessReviewHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(accessReviewHardeningInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(accessReviewHardeningInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      accessReviewHardeningInputFromRequest(
        new Request("https://api.digentra.example/access-review-hardening", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      accessReviewHardeningInputFromRequest(
        new Request("https://api.digentra.example/access-review-hardening", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ completionNote: "Review complete." });
    await expectInvalidBody(
      accessReviewHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ completionNote: "Review complete." });

    await expect(
      accessReviewHardeningInputFromRequest(
        new Request("https://api.digentra.example/access-review-hardening", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ completionNote: "Review complete." });
    await expect(
      accessReviewHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ completionNote: "Review complete." });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      accessReviewHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ completionNote: "Review complete." }), {
          "Content-Length": "4096"
        })
      )
    ).resolves.toEqual({ completionNote: "Review complete." });
  });
});
