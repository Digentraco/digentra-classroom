import { describe, expect, it } from "vitest";

import { accessReviewCreationInputFromRequest } from "./accessReviewCreationPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/access-reviews",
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

  throw new Error("expected access review creation body rejection");
}

describe("Worker access review creation primitives", () => {
  it("accepts empty and bounded period commands with canonical timestamps", async () => {
    await expect(accessReviewCreationInputFromRequest(jsonRequest(""))).resolves.toEqual({});
    await expect(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({
          periodEnd: "2026-07-10T15:30:00+03:00",
          periodStart: "2026-07-01T00:00:00.000Z"
        }))
      )
    ).resolves.toEqual({
      periodEnd: "2026-07-10T12:30:00.000Z",
      periodStart: "2026-07-01T00:00:00.000Z"
    });
  });

  it("accepts equal period boundaries and independently omitted boundaries", async () => {
    const boundary = "2026-07-10T12:30:00.000Z";

    await expect(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({ periodEnd: boundary, periodStart: boundary }))
      )
    ).resolves.toEqual({ periodEnd: boundary, periodStart: boundary });
    await expect(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({ periodStart: boundary }))
      )
    ).resolves.toEqual({ periodStart: boundary });
    await expect(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({ periodEnd: boundary }))
      )
    ).resolves.toEqual({ periodEnd: boundary });
  });

  it("rejects reversed periods", async () => {
    await expectInvalidBody(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({
          periodEnd: "2026-07-01T00:00:00.000Z",
          periodStart: "2026-07-10T00:00:00.000Z"
        }))
      )
    );
  });

  it("rejects null, blank, invalid, and non-string period values", async () => {
    for (const value of [null, "", "   ", "not-a-date", 0, true, {}, []]) {
      await expectInvalidBody(
        accessReviewCreationInputFromRequest(
          jsonRequest(JSON.stringify({ periodStart: value }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, arrays, and malformed JSON", async () => {
    for (const body of [
      { periodStart: "2026-07-01T00:00:00.000Z", tenantId: "tenant_spoofed" },
      { periodStart: "2026-07-01T00:00:00.000Z", userId: "user_spoofed" },
      { unexpected: true }
    ]) {
      await expectInvalidBody(
        accessReviewCreationInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(accessReviewCreationInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(accessReviewCreationInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      accessReviewCreationInputFromRequest(
        new Request("https://api.digentra.example/access-reviews", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      accessReviewCreationInputFromRequest(
        new Request("https://api.digentra.example/access-reviews", {
          headers: { "Content-Length": "2049" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ periodStart: "2026-07-01T00:00:00.000Z" });
    await expectInvalidBody(
      accessReviewCreationInputFromRequest(jsonRequest(payload.padEnd(2049, " ")))
    );
  });

  it("accepts missing content type and exactly 2048 body characters", async () => {
    const payload = JSON.stringify({ periodStart: "2026-07-01T00:00:00.000Z" });

    await expect(
      accessReviewCreationInputFromRequest(
        new Request("https://api.digentra.example/access-reviews", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ periodStart: "2026-07-01T00:00:00.000Z" });
    await expect(
      accessReviewCreationInputFromRequest(jsonRequest(payload.padEnd(2048, " ")))
    ).resolves.toEqual({ periodStart: "2026-07-01T00:00:00.000Z" });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      accessReviewCreationInputFromRequest(
        jsonRequest(JSON.stringify({ periodEnd: "2026-07-10T12:30:00.000Z" }), {
          "Content-Length": "2048"
        })
      )
    ).resolves.toEqual({ periodEnd: "2026-07-10T12:30:00.000Z" });
  });
});
