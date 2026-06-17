import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  evaluateLocalSsoClaims,
  normalizeLocalDomain,
  normalizeLocalSsoAssignedRoles
} from "./enterpriseLocalSsoClaims";

describe("enterprise local SSO claims", () => {
  it("matches allowed tenant domains and enabled group claim mappings", () => {
    const teacher = evaluateLocalSsoClaims(enterpriseSnapshot, {
      email: "Teacher@Northview.edu",
      claims: {}
    });
    const admin = evaluateLocalSsoClaims(enterpriseSnapshot, {
      email: "admin@northview.edu",
      claims: {
        groups: ["northview-admins"]
      }
    });

    expect(teacher).toMatchObject({
      allowed: true,
      assignedRoles: expect.arrayContaining(["teacher"]),
      email: "teacher@northview.edu",
      organizationUnitName: "Northview Elementary"
    });
    expect(admin).toMatchObject({
      allowed: true,
      assignedRoles: expect.arrayContaining(["school_admin", "teacher"]),
      organizationUnitName: "Northview Elementary"
    });
    expect(admin.matchedMappingIds).toEqual(
      expect.arrayContaining(["sso_map_domain_northview_staff", "sso_map_group_northview_admins"])
    );
  });

  it("returns a blocked evaluation for disallowed tenant domains", () => {
    const evaluation = evaluateLocalSsoClaims(enterpriseSnapshot, {
      email: "outside@example.com",
      claims: {}
    });

    expect(evaluation).toMatchObject({
      allowed: false,
      blockReason: "Email domain is not allowed for this tenant.",
      matchedMappingIds: []
    });
  });

  it("normalizes domains and rejects unsafe role mappings", () => {
    expect(normalizeLocalDomain("@Northview.EDU")).toBe("northview.edu");
    expect(() => normalizeLocalSsoAssignedRoles(["owner"])).toThrow(EnterpriseApiError);
    expect(() => normalizeLocalSsoAssignedRoles(["student"])).toThrow(EnterpriseApiError);
    expect(normalizeLocalSsoAssignedRoles(["student"], true)).toEqual(["student"]);
  });
});
