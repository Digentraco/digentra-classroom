import { describe, expect, it } from "vitest";
import {
  boundedNumber,
  hyperdriveConfigured,
  isRecord,
  isoTimestamp,
  nonEmptyString,
  nonNegativeInteger,
  requestIdFor,
  stringArray,
  timestampMs,
  validatedTenantExternalKey,
  workerLegacyIdToUuid,
  workerPathParamPattern
} from "./requestPrimitives";

describe("Worker request primitives", () => {
  it("validates tenant headers without accepting invalid tenant keys", () => {
    expect(
      validatedTenantExternalKey(
        new Request("https://api.classroom.digentra.co", {
          headers: {
            "X-Digentra-Tenant-Id": " tenant_northview "
          }
        })
      )
    ).toBe("tenant_northview");

    expect(
      validatedTenantExternalKey(
        new Request("https://api.classroom.digentra.co", {
          headers: {
            "X-Digentra-Tenant-Id": "../tenant"
          }
        })
      )
    ).toBeUndefined();
  });

  it("keeps request-id and Hyperdrive binding checks deterministic", () => {
    expect(
      requestIdFor(
        new Request("https://api.classroom.digentra.co", {
          headers: {
            "X-Digentra-Request-Id": "req_worker_boundary_001"
          }
        })
      )
    ).toBe("req_worker_boundary_001");

    expect(hyperdriveConfigured({ HYPERDRIVE: { connectionString: "postgres://fixture" } })).toBe(
      true
    );
    expect(hyperdriveConfigured({ HYPERDRIVE: { connectionString: "  " } })).toBe(false);
    expect(hyperdriveConfigured({})).toBe(false);
  });

  it("normalizes request IDs and rejects blank, oversized, malformed, and secret-shaped values", () => {
    expect(
      requestIdFor(
        new Request("https://api.classroom.digentra.co", {
          headers: { "X-Digentra-Request-Id": "  req_worker_boundary_002  " }
        })
      )
    ).toBe("req_worker_boundary_002");

    for (const requestId of [
      "",
      "r".repeat(121),
      "request/id",
      `sk-proj-${"a".repeat(32)}`,
      `dst1.${"a".repeat(32)}.${"b".repeat(43)}`,
      `trace:sk-proj-${"a".repeat(32)}`,
      `req:dst1.${"a".repeat(32)}.${"b".repeat(43)}`,
      `request.eyJ${"a".repeat(16)}.${"b".repeat(16)}.${"c".repeat(32)}`,
      `req:AIza${"a".repeat(24)}`,
      `trace:ghp_${"a".repeat(36)}`,
      `req:github_pat_${"a".repeat(16)}_${"b".repeat(20)}`,
      `trace:AKIA${"A".repeat(16)}`,
      `trace:ASIA${"A".repeat(16)}`,
      `traceAIza${"a".repeat(24)}`,
      `traceghp_${"a".repeat(36)}`,
      `tracegithub_pat_${"a".repeat(16)}_${"b".repeat(20)}`,
      `traceAKIA${"A".repeat(16)}`,
      `traceASIA${"A".repeat(16)}`
    ]) {
      expect(
        requestIdFor(
          new Request("https://api.classroom.digentra.co", {
            headers: { "X-Digentra-Request-Id": requestId }
          })
        )
      ).toMatch(/^api_[0-9a-f-]{36}$/);
    }

    expect(requestIdFor(new Request("https://api.classroom.digentra.co"))).toMatch(
      /^api_[0-9a-f-]{36}$/
    );
  });

  it("derives deterministic UUIDs from legacy identifiers", async () => {
    await expect(workerLegacyIdToUuid("enterprise_tenant", "tenant_northview")).resolves.toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    await expect(workerLegacyIdToUuid("enterprise_tenant", "tenant_northview")).resolves.toBe(
      await workerLegacyIdToUuid("enterprise_tenant", "tenant_northview")
    );
  });

  it("normalizes common request primitive values", () => {
    expect(isRecord({ ok: true })).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(nonEmptyString("  value  ")).toBe("value");
    expect(nonEmptyString("   ")).toBeUndefined();
    expect(boundedNumber(500, 10, 0, 100)).toBe(100);
    expect(boundedNumber("500", 10, 0, 100)).toBe(10);
    expect(nonNegativeInteger(12.4, 0)).toBe(12);
    expect(nonNegativeInteger(-2, 7)).toBe(0);
    expect(isoTimestamp("2026-07-02T09:00:00.000Z")).toBe("2026-07-02T09:00:00.000Z");
    expect(isoTimestamp("not-a-date")).toBeUndefined();
    expect(stringArray(["a", "", "b", 3])).toEqual(["a", "b"]);
    expect(workerPathParamPattern.test("assignment_001")).toBe(true);
    expect(workerPathParamPattern.test("../assignment")).toBe(false);
  });

  it("parses finite string and Date timestamps without accepting other values", () => {
    const timestamp = Date.parse("2026-07-10T12:30:00.000Z");

    expect(timestampMs("2026-07-10T12:30:00.000Z")).toBe(timestamp);
    expect(timestampMs(new Date(timestamp))).toBe(timestamp);
    expect(timestampMs("1969-12-31T23:59:59.999Z")).toBe(-1);
    expect(timestampMs("not-a-date")).toBeUndefined();
    expect(timestampMs(new Date(Number.NaN))).toBeUndefined();
    expect(timestampMs(0)).toBeUndefined();
    expect(timestampMs(null)).toBeUndefined();
  });
});
