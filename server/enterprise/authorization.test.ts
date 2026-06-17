import type { Request } from "express";
import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  AuthorizationError,
  getEnterpriseActorWithAnyPermission
} from "./authorization";

function createRequest(headers: Record<string, string> = {}) {
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return normalizedHeaders[name.toLowerCase()];
    },
    ip: "127.0.0.1"
  } as unknown as Request;
}

function createSnapshot(): EnterpriseSnapshot {
  return {
    rolePermissions: [
      {
        role: "teacher",
        label: "Teacher",
        description: "Teacher permissions",
        permissions: ["enterprise.read", "assignment.review"]
      },
      {
        role: "student",
        label: "Student",
        description: "Student permissions",
        permissions: ["student.access"]
      }
    ],
    securityPolicy: {
      allowedEmailDomains: ["school.example"],
      allowStudentSelfAccess: true
    },
    sessions: [],
    sso: {
      enforcedForStaff: false,
      enforcedForStudents: false,
      status: "not_connected"
    },
    students: [
      {
        id: "student_unit",
        name: "Student Unit",
        roles: ["student"],
        status: "active",
        tenantId: "tenant_unit"
      }
    ],
    teachers: [
      {
        email: "teacher@school.example",
        id: "teacher_unit",
        name: "Teacher Unit",
        roles: ["teacher"],
        status: "active",
        tenantId: "tenant_unit"
      }
    ],
    tenant: {
      id: "tenant_unit",
      status: "active"
    },
    user: {
      email: "owner@school.example",
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["teacher"],
      tenantId: "tenant_unit"
    }
  } as unknown as EnterpriseSnapshot;
}

describe("enterprise authorization", () => {
  it("allows a route when any configured permission matches the actor role matrix", () => {
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      createRequest({
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "teacher_unit"
      }),
      ["student.access", "assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "teacher_unit",
      roles: ["teacher"],
      tenantId: "tenant_unit"
    });
  });

  it("keeps student access scoped to student-facing permissions", () => {
    const actor = getEnterpriseActorWithAnyPermission(
      createSnapshot(),
      createRequest({
        "x-digentra-tenant-id": "tenant_unit",
        "x-digentra-user-id": "student_unit"
      }),
      ["student.access", "assignment.review"]
    );

    expect(actor).toMatchObject({
      id: "student_unit",
      roles: ["student"],
      tenantId: "tenant_unit"
    });
  });

  it("rejects actors who have none of the route permissions", () => {
    expect(() =>
      getEnterpriseActorWithAnyPermission(
        createSnapshot(),
        createRequest({
          "x-digentra-tenant-id": "tenant_unit",
          "x-digentra-user-id": "student_unit"
        }),
        ["assignment.review"]
      )
    ).toThrow(AuthorizationError);
  });
});
