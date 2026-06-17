import { describe, expect, it } from "vitest";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";

describe("enterprise staff role normalization", () => {
  it("deduplicates staff roles and removes student access from staff seats", () => {
    expect(
      normalizeStaffRoles(["teacher", "student", "teacher", "school_admin"], false)
    ).toEqual(["teacher", "school_admin"]);
  });

  it("rejects empty staff roles after normalization", () => {
    expect(() => normalizeStaffRoles(["student"], false)).toThrow(
      new EnterpriseRepositoryError(400, "At least one staff role is required.")
    );
  });

  it("keeps owner role tenant-owner scoped", () => {
    expect(() => normalizeStaffRoles(["owner", "teacher"], false)).toThrow(
      new EnterpriseRepositoryError(409, "Owner role can only belong to the tenant owner.")
    );
    expect(normalizeStaffRoles(["owner", "teacher"], true)).toEqual(["owner", "teacher"]);
  });
});
