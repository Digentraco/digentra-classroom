import { describe, expect, it } from "vitest";
import {
  validateEvaluateSsoClaimsInput,
  validateHardenEnterpriseSsoInput,
  validateUpdateSsoInput,
  validateUpsertSsoClaimMappingInput
} from "./enterpriseSsoValidation";

describe("enterprise SSO validation", () => {
  it("accepts canonical SSO configuration, claim mapping, evaluation, and readiness inputs", () => {
    expect(
      validateUpdateSsoInput({
        enforcedForStaff: true,
        enforcedForStudents: false,
        provider: "SAML",
        status: "connected"
      })
    ).toEqual({
      enforcedForStaff: true,
      enforcedForStudents: false,
      provider: "SAML",
      status: "connected"
    });

    expect(
      validateUpsertSsoClaimMappingInput({
        allowStudentAccess: false,
        assignedRoles: ["school_admin", "teacher"],
        claimKey: " groups ",
        matchType: "group",
        matchValue: " District Admins ",
        organizationUnitId: " school_unit ",
        status: "enabled"
      })
    ).toEqual({
      allowStudentAccess: false,
      assignedRoles: ["school_admin", "teacher"],
      claimKey: "groups",
      matchType: "group",
      matchValue: "District Admins",
      organizationUnitId: "school_unit",
      status: "enabled"
    });

    expect(
      validateEvaluateSsoClaimsInput({
        claims: {
          groups: [" District Admins ", " Curriculum "],
          school_admin: true,
          riskScore: 1
        },
        email: " ADMIN@SCHOOL.EXAMPLE "
      })
    ).toEqual({
      claims: {
        groups: ["District Admins", "Curriculum"],
        school_admin: true,
        riskScore: 1
      },
      email: "admin@school.example"
    });

    expect(
      validateHardenEnterpriseSsoInput({
        adminGroup: " District Admins ",
        organizationUnitId: " school_unit ",
        provider: "Microsoft Entra ID",
        staffEmailDomain: " @SCHOOL.EXAMPLE "
      })
    ).toEqual({
      adminGroup: "District Admins",
      organizationUnitId: "school_unit",
      provider: "Microsoft Entra ID",
      staffEmailDomain: "school.example"
    });
  });

  it("rejects malformed SSO configuration and claim mapping inputs before workflow work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateUpdateSsoInput({
            enforcedForStaff: true,
            enforcedForStudents: false,
            provider: "Okta",
            status: "connected"
          }),
        "Enterprise SSO configuration input is invalid"
      ],
      [
        () =>
          validateUpdateSsoInput({
            enforcedForStaff: true,
            enforcedForStudents: false,
            provider: "SAML",
            status: "connected",
            tenantId: "tenant_spoof"
          }),
        "Enterprise SSO configuration input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["teacher"],
            matchType: "email_domain",
            matchValue: "school.example",
            status: "enabled",
            tenantId: "tenant_spoof"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["teacher"],
            id: "sso/map",
            matchType: "email_domain",
            matchValue: "school.example",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["teacher"],
            matchType: "email_domain",
            matchValue: "localhost",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["teacher"],
            matchType: "claim",
            matchValue: "science",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["owner"],
            matchType: "group",
            matchValue: "District Admins",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["teacher", "teacher"],
            matchType: "group",
            matchValue: "District Admins",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            assignedRoles: ["student"],
            matchType: "group",
            matchValue: "Students",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ],
      [
        () =>
          validateUpsertSsoClaimMappingInput({
            allowStudentAccess: true,
            assignedRoles: ["student"],
            matchType: "group",
            matchValue: "Bad\u0000Students",
            status: "enabled"
          }),
        "Enterprise SSO claim mapping input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed SSO claims evaluation and readiness hardening inputs", () => {
    const tooManyClaims = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`claim_${index}`, "value"])
    );
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateEvaluateSsoClaimsInput({
            claims: { groups: ["District Admins"] },
            email: "not-an-email"
          }),
        "Enterprise SSO claims evaluation input is invalid"
      ],
      [
        () =>
          validateEvaluateSsoClaimsInput({
            claims: tooManyClaims,
            email: "admin@school.example"
          }),
        "Enterprise SSO claims evaluation input is invalid"
      ],
      [
        () =>
          validateEvaluateSsoClaimsInput({
            claims: { groups: ["District Admins"] },
            email: "admin@school.example",
            rawClaims: { token: "unsafe" }
          }),
        "Enterprise SSO claims evaluation input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseSsoInput({
            staffEmailDomain: "localhost"
          }),
        "Enterprise SSO readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseSsoInput({
            adminGroup: "Bad\u0007Group"
          }),
        "Enterprise SSO readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseSsoInput({
            organizationUnitId: "school/unit"
          }),
        "Enterprise SSO readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseSsoInput({
            provider: "SAML",
            tenantId: "tenant_spoof"
          }),
        "Enterprise SSO readiness hardening input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
