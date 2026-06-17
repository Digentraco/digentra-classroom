import { describe, expect, it } from "vitest";
import {
  buildUpdateRolePermissionsRequestBody,
  buildUpdateUserRolesRequestBody
} from "./enterpriseRbacRequest";

describe("enterprise RBAC request", () => {
  it("builds role permission body without duplicating role route key", () => {
    const body = buildUpdateRolePermissionsRequestBody({
      role: "school_admin",
      permissions: ["roster.manage", "audit.read"]
    });

    expect(body).toEqual({
      permissions: ["roster.manage", "audit.read"]
    });
    expect("role" in body).toBe(false);
  });

  it("builds user roles body without duplicating user id", () => {
    const body = buildUpdateUserRolesRequestBody({
      userId: "user_001",
      roles: ["teacher", "curriculum_lead"]
    });

    expect(body).toEqual({
      roles: ["teacher", "curriculum_lead"]
    });
    expect("userId" in body).toBe(false);
  });
});
