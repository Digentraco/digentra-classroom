import { describe, expect, it } from "vitest";
import {
  validateUpdateRolePermissionsInput,
  validateUpdateUserRolesInput
} from "./enterpriseRbacValidation";

const allEnterprisePermissions = [
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
];

describe("enterprise RBAC validation", () => {
  it("accepts bounded user-role updates and trims stable user identifiers", () => {
    expect(
      validateUpdateUserRolesInput({
        roles: ["school_admin", "teacher"],
        userId: " teacher_unit "
      })
    ).toEqual({
      roles: ["school_admin", "teacher"],
      userId: "teacher_unit"
    });
  });

  it("rejects spoofed, unsafe, and privilege-inventing user-role inputs before mutation work", () => {
    for (const input of [
      {
        roles: ["school_admin"],
        tenantId: "tenant_spoof",
        userId: "teacher_unit"
      },
      {
        roles: ["school_admin"],
        userId: "teacher/unit"
      },
      {
        roles: ["super_admin"],
        userId: "teacher_unit"
      },
      {
        roles: [],
        userId: "teacher_unit"
      },
      {
        roles: ["owner", "school_admin", "curriculum_lead", "teacher", "student", "reviewer", "owner"],
        userId: "teacher_unit"
      }
    ]) {
      expect(() => validateUpdateUserRolesInput(input)).toThrow(
        "Enterprise user roles update input is invalid"
      );
    }
  });

  it("accepts bounded role-permission updates for known enterprise permissions", () => {
    expect(
      validateUpdateRolePermissionsInput({
        permissions: ["enterprise.read", "security.manage", "audit.read"],
        role: "school_admin"
      })
    ).toEqual({
      permissions: ["enterprise.read", "security.manage", "audit.read"],
      role: "school_admin"
    });
  });

  it("rejects spoofed, unknown, empty, and oversized role-permission inputs before state access", () => {
    for (const input of [
      {
        permissions: ["enterprise.read"],
        role: "school_admin",
        tenantId: "tenant_spoof"
      },
      {
        permissions: ["root.shell"],
        role: "school_admin"
      },
      {
        permissions: ["enterprise.read"],
        role: "super_admin"
      },
      {
        permissions: [],
        role: "school_admin"
      },
      {
        permissions: allEnterprisePermissions,
        role: "school_admin"
      }
    ]) {
      expect(() => validateUpdateRolePermissionsInput(input)).toThrow(
        "Enterprise role permissions update input is invalid"
      );
    }
  });
});
