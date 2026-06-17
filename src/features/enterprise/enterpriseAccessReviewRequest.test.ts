import { describe, expect, it } from "vitest";
import { buildCompleteAccessReviewRequestBody } from "./enterpriseAccessReviewRequest";

describe("enterprise access review request", () => {
  it("builds completion body without duplicating review id", () => {
    const body = buildCompleteAccessReviewRequestBody({
      id: "access_review_001",
      completionNote: "All privileged access findings are resolved.",
      resolvedFindingIds: ["finding_001", "finding_002"]
    });

    expect(body).toEqual({
      completionNote: "All privileged access findings are resolved.",
      resolvedFindingIds: ["finding_001", "finding_002"]
    });
    expect("id" in body).toBe(false);
  });
});
