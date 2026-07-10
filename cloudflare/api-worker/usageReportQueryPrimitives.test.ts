import { afterEach, describe, expect, it, vi } from "vitest";
import { usageReportPeriodFromRequest } from "./usageReportQueryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function requestWithQuery(query = ""): Request {
  return new Request(`https://api.digentra.example/api/enterprise/reports/usage${query}`);
}

function expectInvalidPeriod(query: string): void {
  try {
    usageReportPeriodFromRequest(requestWithQuery(query));
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_query_parameter", status: 400 });
    return;
  }

  throw new Error("expected invalid usage report period rejection");
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Worker usage report query primitives", () => {
  it("normalizes explicit report period timestamps", () => {
    expect(
      usageReportPeriodFromRequest(
        requestWithQuery(
          "?periodStart=2026-06-01T00%3A00%3A00Z&periodEnd=2026-07-01T00%3A00%3A00Z"
        )
      )
    ).toEqual({
      periodEnd: "2026-07-01T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z"
    });
  });

  it("derives a 30-day start when only periodEnd is supplied", () => {
    expect(
      usageReportPeriodFromRequest(
        requestWithQuery("?periodEnd=2026-07-01T00%3A00%3A00Z")
      )
    ).toEqual({
      periodEnd: "2026-07-01T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z"
    });
  });

  it("uses current time as periodEnd when only periodStart is supplied", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T09:30:00.000Z"));

    expect(
      usageReportPeriodFromRequest(
        requestWithQuery("?periodStart=2026-07-01T00%3A00%3A00Z")
      )
    ).toEqual({
      periodEnd: "2026-07-10T09:30:00.000Z",
      periodStart: "2026-07-01T00:00:00.000Z"
    });
  });

  it("rejects a future periodStart when periodEnd defaults to current time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T09:30:00.000Z"));

    expectInvalidPeriod("?periodStart=2026-07-11T00%3A00%3A00Z");
  });

  it("defaults to a 30-day window ending at the current time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T09:30:00.000Z"));

    expect(usageReportPeriodFromRequest(requestWithQuery())).toEqual({
      periodEnd: "2026-07-10T09:30:00.000Z",
      periodStart: "2026-06-10T09:30:00.000Z"
    });
  });

  it("rejects duplicate period parameters", () => {
    expectInvalidPeriod(
      "?periodStart=2026-06-01&periodStart=2026-06-02&periodEnd=2026-07-01"
    );
    expectInvalidPeriod(
      "?periodStart=2026-06-01&periodEnd=2026-07-01&periodEnd=2026-07-02"
    );
  });

  it("rejects blank and invalid timestamps", () => {
    expectInvalidPeriod("?periodStart=&periodEnd=2026-07-01");
    expectInvalidPeriod("?periodStart=not-a-date&periodEnd=2026-07-01");
    expectInvalidPeriod("?periodStart=2026-06-01&periodEnd=not-a-date");
  });

  it("rejects periods whose start is after their end", () => {
    expectInvalidPeriod("?periodStart=2026-07-02&periodEnd=2026-07-01");
  });
});
