import { describe, expect, it } from "vitest";
import {
  aiGenerationJobsLimitFromRequest,
  aiMediaAssetAccessExpiresFromRequest,
  aiMediaAssetsLimitFromRequest,
  aiOperationsEvidenceFiltersFromRequest,
  boundedIntegerQueryParam,
  boundedTextQueryParam
} from "./queryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function expectInvalidQuery(run: () => unknown): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_query_parameter",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid query rejection");
}

describe("Worker query primitives", () => {
  it("normalizes bounded text and integer query parameters", () => {
    expect(
      boundedTextQueryParam(new URLSearchParams(), "releaseGate", 160)
    ).toBeUndefined();
    expect(
      boundedTextQueryParam(
        new URLSearchParams("releaseGate=%20gate-production%20"),
        "releaseGate",
        160
      )
    ).toBe("gate-production");
    expect(boundedIntegerQueryParam(new URLSearchParams("limit=25"), "limit", 1, 100))
      .toBe(25);
  });

  it("rejects duplicate, blank, malformed, unsafe, and out-of-range parameters", () => {
    expectInvalidQuery(() =>
      boundedTextQueryParam(
        new URLSearchParams("releaseGate=a&releaseGate=b"),
        "releaseGate",
        160
      )
    );
    expectInvalidQuery(() =>
      boundedTextQueryParam(new URLSearchParams("releaseGate=%20%20"), "releaseGate", 160)
    );
    expectInvalidQuery(() =>
      boundedIntegerQueryParam(new URLSearchParams("limit=1&limit=2"), "limit", 1, 100)
    );

    for (const limit of ["-1", "1.5", "1e2", "9007199254740993", "0", "101"]) {
      expectInvalidQuery(() =>
        boundedIntegerQueryParam(new URLSearchParams({ limit }), "limit", 1, 100)
      );
    }
  });

  it("builds bounded AI operations evidence filters", () => {
    expect(
      aiOperationsEvidenceFiltersFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/ai/operations-evidence" +
            "?category=ai_provider_failover&exportProfile=incident_review" +
            "&limit=100&releaseGate=%20gate-ai%20&status=passed"
        )
      )
    ).toEqual({
      category: "ai_provider_failover",
      exportProfile: "incident_review",
      limit: 100,
      releaseGate: "gate-ai",
      status: "passed"
    });
  });

  it("rejects unsupported AI operations evidence enum filters", () => {
    for (const query of [
      "category=unknown",
      "exportProfile=internal",
      "status=pending"
    ]) {
      expectInvalidQuery(() =>
        aiOperationsEvidenceFiltersFromRequest(
          new Request(`https://api.digentra.example/evidence?${query}`)
        )
      );
    }
  });

  it("applies job/media defaults and bounds signed-access expiry", () => {
    const baseRequest = new Request("https://api.digentra.example/resources");

    expect(aiGenerationJobsLimitFromRequest(baseRequest)).toBe(25);
    expect(aiMediaAssetsLimitFromRequest(baseRequest)).toBe(25);
    expect(aiMediaAssetAccessExpiresFromRequest(baseRequest)).toBeUndefined();
    expect(
      aiGenerationJobsLimitFromRequest(
        new Request("https://api.digentra.example/jobs?limit=100")
      )
    ).toBe(100);
    expect(
      aiMediaAssetsLimitFromRequest(
        new Request("https://api.digentra.example/media?limit=1")
      )
    ).toBe(1);
    expect(
      aiMediaAssetAccessExpiresFromRequest(
        new Request("https://api.digentra.example/media/asset?expiresInSeconds=3600")
      )
    ).toBe(3600);
    expectInvalidQuery(() =>
      aiMediaAssetAccessExpiresFromRequest(
        new Request("https://api.digentra.example/media/asset?expiresInSeconds=59")
      )
    );
  });
});
