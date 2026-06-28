import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  hydrateEnterpriseSsoHardeningMutationResult,
  hydrateEnterpriseSsoClaimMappingMutationResult,
  hydrateEnterpriseSsoMutationResult
} from "./enterpriseSsoMutationResult";
import type { EnterpriseSnapshot, SsoClaimMapping } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise SSO mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "Microsoft Entra ID" as const,
      status: "connected" as const,
      enforcedForStaff: true,
      enforcedForStudents: false
    };
    const snapshot = {
      ...cloneSnapshot(),
      sso
    };

    expect(
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso,
        snapshot
      })
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker SSO mutation results from the previous snapshot", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "SAML" as const,
      status: "needs_attention" as const,
      enforcedForStaff: true,
      enforcedForStudents: true
    };

    const hydrated = hydrateEnterpriseSsoMutationResult(previousSnapshot, { sso });

    expect(hydrated.sso).toEqual(sso);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("rejects malformed Worker SSO payloads before mutating local state", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso: {
          provider: "SAML",
          status: "connected",
          enforcedForStaff: true,
          enforcedForStudents: false,
          clientSecret: "should-not-exist"
        } as never
      })
    ).toThrow("Invalid enterprise SSO mutation result.");

    expect(() =>
      hydrateEnterpriseSsoMutationResult(previousSnapshot, {
        sso: {
          provider: "SAML",
          status: "configured",
          enforcedForStaff: true,
          enforcedForStudents: false
        } as never
      })
    ).toThrow("Invalid enterprise SSO mutation result.");
  });
});

describe("hydrate enterprise SSO claim mapping mutation result", () => {
  it("hydrates snapshot-less Worker mapping results into the previous snapshot", () => {
    const previousSnapshot = cloneSnapshot();
    const mapping = {
      allowStudentAccess: false,
      assignedRoles: ["teacher", "school_admin"],
      claimKey: "groups",
      createdAt: "2026-06-25T12:15:00.000Z",
      id: "sso_map_teacher_group",
      matchType: "group" as const,
      matchValue: "Teachers",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      status: "enabled" as const,
      tenantId: previousSnapshot.tenant.id,
      updatedAt: "2026-06-25T12:15:00.000Z",
      updatedByName: "Northview Admin"
    } satisfies SsoClaimMapping;

    const hydrated = hydrateEnterpriseSsoClaimMappingMutationResult(previousSnapshot, {
      mapping
    });

    expect(hydrated.ssoClaimMappings[0]).toEqual(mapping);
    expect(hydrated.ssoClaimMappings.filter((item) => item.id === mapping.id)).toHaveLength(1);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("keeps full mapping snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const snapshot = {
      ...cloneSnapshot(),
      ssoClaimMappings: []
    };
    const mapping = previousSnapshot.ssoClaimMappings[0];

    expect(
      hydrateEnterpriseSsoClaimMappingMutationResult(previousSnapshot, {
        mapping,
        snapshot
      })
    ).toBe(snapshot);
  });

  it("rejects malformed Worker mapping payloads before mutating local state", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseSsoClaimMappingMutationResult(previousSnapshot, {
        mapping: {
          assignedRoles: ["teacher"],
          id: "sso_map_bad",
          matchType: "group",
          matchValue: "Teachers",
          status: "configured",
          tenantId: previousSnapshot.tenant.id
        } as never
      })
    ).toThrow("Invalid enterprise SSO claim mapping mutation result.");
  });
});

describe("hydrate enterprise SSO hardening mutation result", () => {
  it("hydrates snapshot-less Worker hardening results into SSO and changed mappings", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "Microsoft Entra ID" as const,
      status: "connected" as const,
      enforcedForStaff: true,
      enforcedForStudents: false
    };
    const mappings = [
      {
        allowStudentAccess: false,
        assignedRoles: ["teacher"],
        createdAt: "2026-06-25T12:15:00.000Z",
        id: "sso_map_staff_domain_staff_northview_edu",
        matchType: "email_domain" as const,
        matchValue: "staff.northview.edu",
        organizationUnitId: "org_district_northview",
        organizationUnitName: "Northview District",
        status: "enabled" as const,
        tenantId: previousSnapshot.tenant.id,
        updatedAt: "2026-06-25T12:15:00.000Z",
        updatedByName: "Northview Admin"
      },
      {
        allowStudentAccess: false,
        assignedRoles: ["school_admin", "teacher"],
        claimKey: "groups",
        createdAt: "2026-06-25T12:15:00.000Z",
        id: "sso_map_admin_group_District_Admins",
        matchType: "group" as const,
        matchValue: "District Admins",
        organizationUnitId: "org_district_northview",
        organizationUnitName: "Northview District",
        status: "enabled" as const,
        tenantId: previousSnapshot.tenant.id,
        updatedAt: "2026-06-25T12:15:00.000Z",
        updatedByName: "Northview Admin"
      }
    ] satisfies SsoClaimMapping[];

    const hydrated = hydrateEnterpriseSsoHardeningMutationResult(previousSnapshot, {
      mappings,
      sso
    });

    expect(hydrated.sso).toEqual(sso);
    expect(hydrated.ssoClaimMappings.slice(0, 2)).toEqual(mappings);
    expect(hydrated.ssoClaimMappings.filter((mapping) => mapping.id === mappings[0].id)).toHaveLength(1);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("keeps full hardening snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const sso = {
      provider: "SAML" as const,
      status: "connected" as const,
      enforcedForStaff: true,
      enforcedForStudents: false
    };
    const snapshot = {
      ...cloneSnapshot(),
      sso,
      ssoClaimMappings: []
    };

    expect(
      hydrateEnterpriseSsoHardeningMutationResult(previousSnapshot, {
        mappings: [],
        snapshot,
        sso
      })
    ).toBe(snapshot);
  });

  it("rejects malformed Worker hardening payloads before mutating local state", () => {
    const previousSnapshot = cloneSnapshot();

    expect(() =>
      hydrateEnterpriseSsoHardeningMutationResult(previousSnapshot, {
        mappings: [],
        sso: {
          provider: "SAML",
          status: "configured",
          enforcedForStaff: true,
          enforcedForStudents: false
        } as never
      })
    ).toThrow("Invalid enterprise SSO hardening mutation result.");

    expect(() =>
      hydrateEnterpriseSsoHardeningMutationResult(previousSnapshot, {
        mappings: [
          {
            assignedRoles: ["teacher"],
            id: "sso_map_bad",
            matchType: "email_domain",
            matchValue: "northview.edu",
            status: "enabled",
            tenantId: previousSnapshot.tenant.id
          } as never
        ],
        sso: previousSnapshot.sso
      })
    ).toThrow("Invalid enterprise SSO hardening mutation result.");
  });
});
