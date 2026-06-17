import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  OrganizationUnit,
  SsoClaimMapping
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildSsoClaimsEvaluation,
  mappingMatchesSsoClaims,
  normalizeDomain,
  normalizeSsoEvaluationClaims,
  normalizeSsoAssignedRoles,
  normalizeSsoClaimMappings,
  normalizeSsoClaimValue,
  uniqueRoles
} from "./enterpriseIdentityNormalization";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function organizationUnit(overrides: Partial<OrganizationUnit> = {}): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeBands: ["Grade 4"],
    id: "school_1",
    name: "Northview Elementary",
    status: "active",
    studentLimit: 300,
    teacherSeatLimit: 20,
    tenantId: "tenant_unit",
    type: "school",
    ...overrides
  };
}

function mapping(overrides: Partial<SsoClaimMapping> = {}): SsoClaimMapping {
  return {
    assignedRoles: ["teacher"],
    createdAt: "2026-06-14T00:00:00.000Z",
    id: "mapping_unit",
    matchType: "email_domain",
    matchValue: "northview.example",
    status: "enabled",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-14T00:00:00.000Z",
    updatedByName: "System",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    organizationUnits: [organizationUnit()],
    securityPolicy: {
      ...enterpriseSnapshot.securityPolicy,
      allowedEmailDomains: ["northview.example"]
    },
    ssoClaimMappings: [
      mapping({
        assignedRoles: ["teacher", "curriculum_lead"],
        claimKey: undefined,
        id: "mapping_group",
        matchType: "group",
        matchValue: "Teachers",
        organizationUnitId: "school_1"
      })
    ],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

describe("enterprise identity normalization", () => {
  it("normalizes domains, unique roles, and claim values", () => {
    expect(normalizeDomain(" @Northview.EXAMPLE ")).toBe("northview.example");
    expect(normalizeDomain("   ")).toBeUndefined();
    expect(uniqueRoles(["teacher", "teacher", "curriculum_lead"])).toEqual([
      "teacher",
      "curriculum_lead"
    ]);
    expect(normalizeSsoClaimValue([" teachers ", "", " Admins "])).toEqual(["teachers", "Admins"]);
    expect(normalizeSsoClaimValue("  staff  ")).toBe("staff");
    expect(normalizeSsoClaimValue(true)).toBe(true);
  });

  it("enforces SSO-assigned role guardrails", () => {
    expect(normalizeSsoAssignedRoles(["teacher", "teacher"])).toEqual(["teacher"]);
    expect(normalizeSsoAssignedRoles(["student"], true)).toEqual(["student"]);
    expect(() => normalizeSsoAssignedRoles([])).toThrow(EnterpriseRepositoryError);
    expect(() => normalizeSsoAssignedRoles(["owner"])).toThrow(
      "Owner role cannot be assigned by SSO claim mapping."
    );
    expect(() => normalizeSsoAssignedRoles(["student"])).toThrow(
      "Student role requires allowStudentAccess on the SSO claim mapping."
    );
  });

  it("normalizes SSO claim mappings with defaults and organization labels", () => {
    const [domainMapping, groupMapping, claimMapping] = normalizeSsoClaimMappings(
      [
        mapping({
          allowStudentAccess: undefined,
          assignedRoles: undefined as unknown as SsoClaimMapping["assignedRoles"],
          createdAt: "",
          matchType: "email_domain",
          matchValue: " @Northview.EXAMPLE ",
          organizationUnitId: "school_1",
          status: undefined as unknown as SsoClaimMapping["status"],
          tenantId: undefined as unknown as string,
          updatedAt: "",
          updatedByName: ""
        }),
        mapping({
          assignedRoles: ["student"],
          allowStudentAccess: true,
          claimKey: undefined,
          id: "mapping_group",
          matchType: "group",
          matchValue: " Grade 4 "
        }),
        mapping({
          claimKey: " department ",
          id: "mapping_claim",
          matchType: "claim",
          matchValue: " Science "
        })
      ],
      "tenant_normalized",
      [organizationUnit()]
    );

    expect(domainMapping).toMatchObject({
      allowStudentAccess: false,
      assignedRoles: ["teacher"],
      claimKey: undefined,
      matchValue: "northview.example",
      organizationUnitName: "Northview Elementary",
      status: "enabled",
      tenantId: "tenant_normalized",
      updatedByName: "System"
    });
    expect(domainMapping.createdAt).toBeTruthy();
    expect(domainMapping.updatedAt).toBeTruthy();
    expect(groupMapping).toMatchObject({
      allowStudentAccess: true,
      assignedRoles: ["student"],
      claimKey: "groups",
      matchValue: "Grade 4"
    });
    expect(claimMapping).toMatchObject({
      claimKey: "department",
      matchValue: "Science"
    });
  });

  it("matches enabled claim mappings against email domains and normalized claims", () => {
    expect(
      mappingMatchesSsoClaims(
        mapping({ matchType: "email_domain", matchValue: "@northview.example" }),
        "teacher@northview.example",
        {}
      )
    ).toBe(true);
    expect(
      mappingMatchesSsoClaims(
        mapping({ claimKey: undefined, matchType: "group", matchValue: "Grade 4" }),
        "teacher@northview.example",
        { groups: [" grade 3 ", " GRADE 4 "] }
      )
    ).toBe(true);
    expect(
      mappingMatchesSsoClaims(
        mapping({ claimKey: "department", matchType: "claim", matchValue: "Science" }),
        "teacher@northview.example",
        { department: " science " }
      )
    ).toBe(true);
    expect(
      mappingMatchesSsoClaims(
        mapping({ matchType: "email_domain", matchValue: "other.example", status: "disabled" }),
        "teacher@other.example",
        {}
      )
    ).toBe(false);
  });

  it("normalizes and evaluates SSO claims against enabled mappings", () => {
    expect(
      normalizeSsoEvaluationClaims({
        " department ": " Science ",
        groups: [" Teachers ", ""]
      })
    ).toEqual({
      department: "Science",
      groups: ["Teachers"]
    });

    const evaluation = buildSsoClaimsEvaluation(
      snapshot(),
      " Teacher@Northview.EXAMPLE ",
      {
        groups: [" teachers "],
        department: " science "
      }
    );

    expect(evaluation).toMatchObject({
      allowed: true,
      assignedRoles: ["teacher", "curriculum_lead"],
      email: "teacher@northview.example",
      matchedMappingIds: ["mapping_group"],
      organizationUnitId: "school_1",
      organizationUnitName: "Northview Elementary",
      tenantId: "tenant_unit"
    });
    expect(evaluation.normalizedClaims).toMatchObject({
      department: "science",
      groups: ["teachers"]
    });
  });

  it("blocks SSO evaluation when domain or mappings do not allow the identity", () => {
    expect(() => buildSsoClaimsEvaluation(snapshot(), "not-an-email", {})).toThrow(
      "A valid email address is required for SSO evaluation."
    );

    expect(
      buildSsoClaimsEvaluation(snapshot(), "teacher@blocked.example", {
        groups: ["Teachers"]
      })
    ).toMatchObject({
      allowed: false,
      blockReason: "Email domain is not allowed for this tenant."
    });
    expect(
      buildSsoClaimsEvaluation(snapshot(), "teacher@northview.example", {
        groups: ["Students"]
      })
    ).toMatchObject({
      allowed: false,
      blockReason: "No enabled SSO claim mapping matched this identity."
    });
  });
});
