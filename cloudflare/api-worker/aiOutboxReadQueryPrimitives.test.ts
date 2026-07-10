import { describe, expect, it } from "vitest";

import { aiOutboxEventsFiltersFromRequest } from "./aiOutboxReadQueryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const routeUrl = "https://api.digentra.example/api/enterprise/ai/outbox-events";

function requestWithQuery(query = ""): Request {
  return new Request(`${routeUrl}${query ? `?${query}` : ""}`);
}

function expectInvalidQuery(request: Request): void {
  try {
    aiOutboxEventsFiltersFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_query_parameter", status: 400 });
    return;
  }

  throw new Error("expected AI outbox query rejection");
}

describe("Worker AI outbox read query primitives", () => {
  it("returns an explicit empty filter for a request without query parameters", () => {
    expect(aiOutboxEventsFiltersFromRequest(requestWithQuery())).toEqual({
      limit: undefined,
      status: undefined
    });
  });

  it("accepts every canonical outbox status", () => {
    for (const status of ["pending", "processing", "sent", "failed"] as const) {
      expect(aiOutboxEventsFiltersFromRequest(requestWithQuery(`status=${status}`))).toEqual({
        limit: undefined,
        status
      });
    }
  });

  it("trims status values and parses integer limits", () => {
    expect(
      aiOutboxEventsFiltersFromRequest(requestWithQuery("status=%20processing%20&limit=25"))
    ).toEqual({ limit: 25, status: "processing" });
  });

  it("accepts exact limit boundaries", () => {
    expect(aiOutboxEventsFiltersFromRequest(requestWithQuery("limit=1"))).toEqual({
      limit: 1,
      status: undefined
    });
    expect(aiOutboxEventsFiltersFromRequest(requestWithQuery("limit=100"))).toEqual({
      limit: 100,
      status: undefined
    });
  });

  it("treats absent and blank status values as unspecified", () => {
    for (const query of ["status=", "status=%20%20%20"] as const) {
      expect(aiOutboxEventsFiltersFromRequest(requestWithQuery(query))).toEqual({
        limit: undefined,
        status: undefined
      });
    }
  });

  it("rejects duplicate status and limit parameters", () => {
    for (const request of [
      requestWithQuery("status=pending&status=failed"),
      requestWithQuery("limit=1&limit=2")
    ]) {
      expect(() => aiOutboxEventsFiltersFromRequest(request)).toThrow(
        WorkerAuthorizationError
      );
      expectInvalidQuery(request);
    }
  });

  it("rejects unknown and case-mismatched statuses", () => {
    for (const status of ["queued", "Pending", "SENT", "1"] as const) {
      const request = requestWithQuery(`status=${status}`);
      expect(() => aiOutboxEventsFiltersFromRequest(request)).toThrow(
        WorkerAuthorizationError
      );
      expectInvalidQuery(request);
    }
  });

  it("rejects malformed and out-of-range limits", () => {
    for (const limit of ["", " ", "value", "0", "101", "1.5", "Infinity"] as const) {
      const request = requestWithQuery(`limit=${encodeURIComponent(limit)}`);
      expect(() => aiOutboxEventsFiltersFromRequest(request)).toThrow(
        WorkerAuthorizationError
      );
      expectInvalidQuery(request);
    }
  });

  it("ignores unrelated and identity-shaped query parameters", () => {
    expect(
      aiOutboxEventsFiltersFromRequest(
        requestWithQuery("status=sent&tenantId=spoofed&userId=spoofed&provider=fal")
      )
    ).toEqual({ limit: undefined, status: "sent" });
  });
});
