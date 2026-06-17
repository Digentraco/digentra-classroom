import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  defaultIdpDirectoryHardeningUsers,
  normalizeIdpDirectoryHardeningDomain
} from "./enterpriseIdpDirectoryHardening";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

describe("enterprise IdP directory hardening", () => {
  it("normalizes staff domains for deterministic directory admin users", () => {
    const users = defaultIdpDirectoryHardeningUsers(snapshotFixture(), {
      adminGroup: "district-admins",
      staffEmailDomain: " @Example.EDU "
    });

    expect(normalizeIdpDirectoryHardeningDomain(" @Example.EDU ")).toBe("example.edu");
    expect(users[0]).toMatchObject({
      email: "directory.admin@example.edu",
      groups: ["district-admins"],
      name: "Directory Admin",
      status: "active"
    });
  });

  it("falls back to tenant allowed domains and district organization unit", () => {
    const defaultUnit =
      enterpriseSnapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active") ??
      enterpriseSnapshot.organizationUnits.find((unit) => unit.status === "active") ??
      enterpriseSnapshot.organizationUnits[0];
    const users = defaultIdpDirectoryHardeningUsers(snapshotFixture(), {});

    expect(users[0].email).toBe(
      `directory.admin@${enterpriseSnapshot.securityPolicy.allowedEmailDomains[0]}`
    );
    expect(users[0].organizationUnitId).toBe(defaultUnit?.id);
  });

  it("prefers existing active staff in the selected domain and preserves their organization unit", () => {
    const activeTeacher = enterpriseSnapshot.teachers.find((teacher) => teacher.status === "active");
    const staffDomain = activeTeacher?.email.split("@")[1] ?? "northview.edu";
    const users = defaultIdpDirectoryHardeningUsers(snapshotFixture(), {
      staffEmailDomain: staffDomain
    });

    expect(users[1]).toMatchObject({
      email: activeTeacher?.email,
      groups: ["northview-staff"],
      name: activeTeacher?.name,
      organizationUnitId: activeTeacher?.organizationUnitId
    });
  });

  it("uses a safe default domain when tenant policy does not provide one", () => {
    const users = defaultIdpDirectoryHardeningUsers(
      snapshotFixture({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          allowedEmailDomains: []
        },
        teachers: []
      }),
      {}
    );

    expect(users).toEqual([
      expect.objectContaining({
        email: "directory.admin@northview.edu",
        groups: ["northview-admins"]
      })
    ]);
  });
});
