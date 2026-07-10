import { describe, expect, it } from "vitest";

import { accessReviewCompletionInputFromRequest } from "./accessReviewCompletionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/access-control/reviews/access_review_q2/complete",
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

  throw new Error("expected access review completion body rejection");
}

describe("Worker access review completion primitives", () => {
  it("accepts and trims a completion note while omitting unresolved finding ids", async () => {
    await expect(
      accessReviewCompletionInputFromRequest(
        jsonRequest(JSON.stringify({ completionNote: "  Quarterly review complete.  " }))
      )
    ).resolves.toEqual({ completionNote: "Quarterly review complete." });
  });

  it("accepts exact note and finding-id boundaries with stable deduplication", async () => {
    const exactIdentifier = `finding_${"a".repeat(132)}`;

    await expect(
      accessReviewCompletionInputFromRequest(
        jsonRequest(JSON.stringify({
          completionNote: "abc",
          resolvedFindingIds: [" finding_first ", exactIdentifier, "finding_first"]
        }))
      )
    ).resolves.toEqual({
      completionNote: "abc",
      resolvedFindingIds: ["finding_first", exactIdentifier]
    });
    await expect(
      accessReviewCompletionInputFromRequest(
        jsonRequest(JSON.stringify({ completionNote: "n".repeat(800) }))
      )
    ).resolves.toEqual({ completionNote: "n".repeat(800) });
  });

  it("rejects missing, blank, non-string, short, and oversized completion notes", async () => {
    for (const completionNote of [undefined, null, "", "  ", 0, true, {}, [], "a", "ab", "n".repeat(801)]) {
      await expectInvalidBody(
        accessReviewCompletionInputFromRequest(
          jsonRequest(JSON.stringify({ completionNote }))
        )
      );
    }
  });

  it("accepts empty and exact 200-item finding lists", async () => {
    await expect(
      accessReviewCompletionInputFromRequest(
        jsonRequest(JSON.stringify({ completionNote: "Review complete.", resolvedFindingIds: [] }))
      )
    ).resolves.toEqual({ completionNote: "Review complete.", resolvedFindingIds: [] });

    const resolvedFindingIds = Array.from({ length: 200 }, (_, index) => `finding_${index}`);
    await expect(
      accessReviewCompletionInputFromRequest(
        jsonRequest(JSON.stringify({ completionNote: "Review complete.", resolvedFindingIds }))
      )
    ).resolves.toEqual({ completionNote: "Review complete.", resolvedFindingIds });
  });

  it("rejects invalid finding collections and identifiers", async () => {
    const invalidCollections: unknown[] = [
      null,
      "finding_one",
      {},
      Array.from({ length: 201 }, (_, index) => `finding_${index}`),
      [""],
      ["finding with spaces"],
      [`finding_${"a".repeat(133)}`],
      [0],
      [true],
      [{}],
      [[]]
    ];

    for (const resolvedFindingIds of invalidCollections) {
      await expectInvalidBody(
        accessReviewCompletionInputFromRequest(
          jsonRequest(JSON.stringify({ completionNote: "Review complete.", resolvedFindingIds }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, array roots, and malformed JSON", async () => {
    for (const body of [
      { completionNote: "Review complete.", tenantId: "tenant_spoofed" },
      { completionNote: "Review complete.", userId: "user_spoofed" },
      { completionNote: "Review complete.", webhookSecret: "raw-secret" }
    ]) {
      await expectInvalidBody(
        accessReviewCompletionInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(accessReviewCompletionInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(accessReviewCompletionInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      accessReviewCompletionInputFromRequest(
        new Request("https://api.digentra.example/access-review-completion", {
          body: JSON.stringify({ completionNote: "Review complete." }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      accessReviewCompletionInputFromRequest(
        new Request("https://api.digentra.example/access-review-completion", {
          headers: { "Content-Length": "65537" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ completionNote: "Review complete." });
    await expectInvalidBody(
      accessReviewCompletionInputFromRequest(jsonRequest(payload.padEnd(65_537, " ")))
    );
  });

  it("accepts missing content type and exact declared or actual body limits", async () => {
    const payload = JSON.stringify({ completionNote: "Review complete." });

    await expect(
      accessReviewCompletionInputFromRequest(
        new Request("https://api.digentra.example/access-review-completion", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ completionNote: "Review complete." });
    await expect(
      accessReviewCompletionInputFromRequest(jsonRequest(payload.padEnd(65_536, " ")))
    ).resolves.toEqual({ completionNote: "Review complete." });
    await expect(
      accessReviewCompletionInputFromRequest(jsonRequest(payload, { "Content-Length": "65536" }))
    ).resolves.toEqual({ completionNote: "Review complete." });
  });
});
