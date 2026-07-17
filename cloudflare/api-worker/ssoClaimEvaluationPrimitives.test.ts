import { describe, expect, it } from "vitest";
import { WorkerAuthorizationError } from "./workerErrors";
import {
  buildWorkerSsoClaimsEvaluation,
  ssoClaimsEvaluatedAuditMetadata,
  workerSsoAssignedRoles,
  workerSsoClaimValueMatches,
  workerSsoDomain,
  workerSsoMappingMatches,
  type WorkerSsoClaimMappingLike
} from "./ssoClaimEvaluationPrimitives";

function claimMapping(
  overrides: Partial<WorkerSsoClaimMappingLike> = {}
): WorkerSsoClaimMappingLike {
  return {
    assignedRoles: ["teacher"],
    id: "sso_map_teachers",
    matchType: "group",
    matchValue: "Teachers",
    status: "enabled",
    ...overrides
  };
}

describe("Worker SSO claim evaluation primitives", () => {
  it("normalizes bounded identity domains without retaining presentation syntax", () => {
    expect(workerSsoDomain(" @Example.EDU ")).toBe("example.edu");
    expect(workerSsoDomain("   ")).toBeUndefined();
    expect(workerSsoDomain(undefined)).toBeUndefined();
  });

  it("matches scalar and array claims case-insensitively without coercing absence", () => {
    expect(workerSsoClaimValueMatches(["Students", "Teachers"], " teachers ")).toBe(true);
    expect(workerSsoClaimValueMatches(true, "TRUE")).toBe(true);
    expect(workerSsoClaimValueMatches(7, "7")).toBe(true);
    expect(workerSsoClaimValueMatches(undefined, "undefined")).toBe(false);
  });

  it("deduplicates allowed roles and fails closed on owner or unauthorized student roles", () => {
    expect(workerSsoAssignedRoles(["teacher", "teacher", "reviewer"])).toEqual([
      "teacher",
      "reviewer"
    ]);

    for (const [roles, allowStudentAccess, code] of [
      [[], false, "sso_claim_mapping_roles_invalid"],
      [["owner"], false, "sso_claim_mapping_owner_role_invalid"],
      [["student"], false, "sso_claim_mapping_student_role_invalid"]
    ] as const) {
      expect(() => workerSsoAssignedRoles([...roles], allowStudentAccess)).toThrow(
        expect.objectContaining<Partial<WorkerAuthorizationError>>({ code, status: 409 })
      );
    }

    expect(workerSsoAssignedRoles(["student"], true)).toEqual(["student"]);
  });

  it("matches only enabled email-domain, group, and explicit claim mappings", () => {
    const identity = {
      claims: { department: "Science", groups: ["Teachers", "STEM"] },
      email: "Teacher@Example.EDU"
    };

    expect(
      workerSsoMappingMatches({
        ...identity,
        mapping: claimMapping({ matchType: "email_domain", matchValue: "@example.edu" })
      })
    ).toBe(true);
    expect(workerSsoMappingMatches({ ...identity, mapping: claimMapping() })).toBe(true);
    expect(
      workerSsoMappingMatches({
        ...identity,
        mapping: claimMapping({ claimKey: "department", matchType: "claim", matchValue: "science" })
      })
    ).toBe(true);
    expect(
      workerSsoMappingMatches({
        ...identity,
        mapping: claimMapping({ status: "disabled" })
      })
    ).toBe(false);
    expect(
      workerSsoMappingMatches({
        ...identity,
        mapping: claimMapping({ claimKey: undefined, matchType: "claim" })
      })
    ).toBe(false);
  });

  it("builds one tenant-scoped evaluation from allowed mappings and organization ownership", () => {
    const evaluation = buildWorkerSsoClaimsEvaluation({
      mappings: [
        claimMapping({ assignedRoles: ["teacher"], organizationUnitId: "ou_science", organizationUnitName: "Science" }),
        claimMapping({ assignedRoles: ["reviewer"], id: "sso_map_reviewers" })
      ],
      policy: { allowedEmailDomains: ["example.edu"] },
      requestBody: {
        claims: { groups: ["teachers"] },
        email: "Teacher@Example.EDU"
      },
      tenantExternalKey: "tenant_enterprise"
    });

    expect(evaluation).toEqual({
      allowed: true,
      assignedRoles: ["teacher", "reviewer"],
      email: "Teacher@Example.EDU",
      matchedMappingIds: ["sso_map_teachers", "sso_map_reviewers"],
      normalizedClaims: {},
      organizationUnitId: "ou_science",
      organizationUnitName: "Science",
      tenantId: "tenant_enterprise"
    });
  });

  it("fails closed for malformed email domains and denies disallowed or unmatched identities", () => {
    expect(() =>
      buildWorkerSsoClaimsEvaluation({
        mappings: [],
        policy: { allowedEmailDomains: [] },
        requestBody: { claims: {}, email: "malformed" },
        tenantExternalKey: "tenant_enterprise"
      })
    ).toThrow(
      expect.objectContaining<Partial<WorkerAuthorizationError>>({
        code: "invalid_request_body",
        status: 400
      })
    );

    expect(
      buildWorkerSsoClaimsEvaluation({
        mappings: [claimMapping()],
        policy: { allowedEmailDomains: ["allowed.edu"] },
        requestBody: { claims: { groups: ["teachers"] }, email: "teacher@blocked.edu" },
        tenantExternalKey: "tenant_enterprise"
      })
    ).toMatchObject({
      allowed: false,
      assignedRoles: [],
      blockReason: "Email domain is not allowed for this tenant.",
      matchedMappingIds: []
    });

    expect(
      buildWorkerSsoClaimsEvaluation({
        mappings: [claimMapping()],
        policy: { allowedEmailDomains: [] },
        requestBody: { claims: { groups: ["students"] }, email: "student@example.edu" },
        tenantExternalKey: "tenant_enterprise"
      })
    ).toMatchObject({
      allowed: false,
      blockReason: "No enabled SSO claim mapping matched this identity."
    });
  });

  it("projects privacy-safe audit metadata without retaining the subject email or claims", () => {
    const metadata = ssoClaimsEvaluatedAuditMetadata({
      allowed: false,
      assignedRoles: ["teacher"],
      blockReason: "No enabled SSO claim mapping matched this identity.",
      email: "teacher@example.edu",
      matchedMappingIds: ["sso_map_teachers"],
      normalizedClaims: {},
      tenantId: "tenant_enterprise"
    });

    expect(metadata).toEqual({
      allowed: false,
      assignedRoles: "teacher",
      blockReason: "No enabled SSO claim mapping matched this identity.",
      emailDomain: "example.edu",
      matchedMappingCount: 1
    });
    expect(JSON.stringify(metadata)).not.toContain("teacher@example.edu");
    expect(JSON.stringify(metadata)).not.toContain("sso_map_teachers");
  });
});
