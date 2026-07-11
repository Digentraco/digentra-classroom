import { describe, expect, it } from "vitest";

import { generatedResourceHistoryLimitFromRequest } from "./generatedResourceHistoryQueryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const routeUrl = "https://api.digentra.example/api/enterprise/resources/generated";

function requestWithQuery(query = ""): Request {
  return new Request(`${routeUrl}${query ? `?${query}` : ""}`);
}

function expectInvalidQuery(request: Request): void {
  try {
    generatedResourceHistoryLimitFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_query_parameter", status: 400 });
    return;
  }

  throw new Error("expected generated resource history query rejection");
}

describe("Worker generated resource history query primitives", () => {
  it("defaults generated resource history limits to 50", () => {
    expect(generatedResourceHistoryLimitFromRequest(requestWithQuery())).toBe(50);
  });

  it("accepts normalized limits and exact boundaries", () => {
    for (const [query, expected] of [
      ["limit=1", 1],
      ["limit=100", 100],
      ["limit=12", 12],
      ["limit=%20001%20", 1]
    ] as const) {
      expect(generatedResourceHistoryLimitFromRequest(requestWithQuery(query))).toBe(
        expected
      );
    }
  });

  it("rejects duplicate limit parameters", () => {
    const request = requestWithQuery("limit=1&limit=2");

    expect(() => generatedResourceHistoryLimitFromRequest(request)).toThrow(
      WorkerAuthorizationError
    );
    expectInvalidQuery(request);
  });

  it("rejects blank, signed, decimal, exponent, and non-numeric limits", () => {
    for (const value of ["", " ", "+1", "-1", "1.5", "1e2", "value", "NaN"]) {
      const request = requestWithQuery(`limit=${encodeURIComponent(value)}`);

      expect(() => generatedResourceHistoryLimitFromRequest(request)).toThrow(
        WorkerAuthorizationError
      );
      expectInvalidQuery(request);
    }
  });

  it("rejects out-of-range and unsafe limits", () => {
    for (const value of ["0", "101", "9007199254740993"]) {
      const request = requestWithQuery(`limit=${value}`);

      expect(() => generatedResourceHistoryLimitFromRequest(request)).toThrow(
        WorkerAuthorizationError
      );
      expectInvalidQuery(request);
    }
  });

  it("ignores unrelated and identity-shaped query parameters", () => {
    expect(
      generatedResourceHistoryLimitFromRequest(
        requestWithQuery("tenantId=spoofed&userId=spoofed&limit=25&status=deleted")
      )
    ).toBe(25);
    expect(
      generatedResourceHistoryLimitFromRequest(
        requestWithQuery("tenantId=spoofed&userId=spoofed")
      )
    ).toBe(50);
  });
});
