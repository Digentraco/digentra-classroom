import { describe, expect, it } from "vitest";
import {
  EnterpriseTemporalValidationError,
  normalizeEnterpriseCreatedAt,
  normalizeEnterpriseTimestamp
} from "./enterpriseTemporalValidation";

describe("enterprise temporal validation", () => {
  it("normalizes parseable ISO timestamps", () => {
    expect(
      normalizeEnterpriseTimestamp("2026-06-18T10:00:00+03:00", {
        fieldName: "session.createdAt"
      })
    ).toBe("2026-06-18T07:00:00.000Z");
  });

  it("rejects non-ISO timestamp garbage", () => {
    expect(() =>
      normalizeEnterpriseTimestamp("next friday", {
        fieldName: "resource.createdAt"
      })
    ).toThrow(EnterpriseTemporalValidationError);
  });

  it("rejects created_at timestamps outside the allowed future skew", () => {
    expect(() =>
      normalizeEnterpriseCreatedAt("2026-06-19T10:10:01.000Z", {
        fieldName: "resource.createdAt",
        now: new Date("2026-06-19T10:00:00.000Z")
      })
    ).toThrow("resource.createdAt cannot be more than 300000ms in the future.");
  });

  it("allows small clock skew for created_at", () => {
    expect(
      normalizeEnterpriseCreatedAt("2026-06-19T10:04:59.000Z", {
        fieldName: "resource.createdAt",
        now: new Date("2026-06-19T10:00:00.000Z")
      })
    ).toBe("2026-06-19T10:04:59.000Z");
  });
});
