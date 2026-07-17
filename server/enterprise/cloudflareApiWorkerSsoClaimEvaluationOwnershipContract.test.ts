import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeSsoClaimEvaluationOwnershipSources,
  analyzeSsoClaimEvaluationTypeOwnership,
  readSsoClaimEvaluationOwnershipSources,
  ssoClaimEvaluationOwnershipFiles
} from "../../scripts/verify/cloudflare-api-worker/checks/sso-claim-evaluation-ownership.mjs";

const rootDir = process.cwd();
const sources = readSsoClaimEvaluationOwnershipSources(rootDir);
const typeCheckerOwnershipTimeoutMs = 15_000;

function mutate(file: string, before: string, after: string) {
  const normalizedFile = path.normalize(file).replaceAll("\\", "/");
  const source = sources[normalizedFile];

  if (!source?.includes(before)) {
    throw new Error(`SSO claim evaluation fixture anchor is missing in ${file}: ${before}`);
  }

  return {
    ...sources,
    [normalizedFile]: source.replace(before, after)
  };
}

describe("Cloudflare API Worker SSO claim evaluation ownership contract", () => {
  it("keeps the real AST and TypeChecker ownership graph closed", () => {
    expect(analyzeSsoClaimEvaluationOwnershipSources(sources)).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });

    const ownership = analyzeSsoClaimEvaluationTypeOwnership(rootDir);

    expect(ownership.diagnostics).toEqual([]);
    expect(ownership.valid).toBe(true);
    expect(ownership.checks).toHaveLength(6);
    expect(ownership.checks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.checks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual([
        ssoClaimEvaluationOwnershipFiles.module,
        ssoClaimEvaluationOwnershipFiles.module,
        ssoClaimEvaluationOwnershipFiles.module,
        ssoClaimEvaluationOwnershipFiles.module,
        ssoClaimEvaluationOwnershipFiles.module,
        ssoClaimEvaluationOwnershipFiles.module
      ]);
  }, typeCheckerOwnershipTimeoutMs);

  it("rejects every deliberately invalid AST ownership fixture", () => {
    const fixtures = [
      [
        "disabled_mapping_fail_closed_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        'if (input.mapping.status !== "enabled") {',
        "if (false) {"
      ],
      [
        "owner_role_denial_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        'if (normalizedRoles.includes("owner")) {',
        "if (false) {"
      ],
      [
        "student_role_consent_denial_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        'if (normalizedRoles.includes("student") && !allowStudentAccess) {',
        "if (false) {"
      ],
      [
        "evaluation_denial_authority_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        "allowed: !blockReason,",
        "allowed: true,"
      ],
      [
        "normalized_claims_redaction_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        "normalizedClaims: {},",
        "normalizedClaims: { ...input.requestBody.claims },"
      ],
      [
        "audit_subject_email_redaction_missing",
        ssoClaimEvaluationOwnershipFiles.module,
        'emailDomain: workerSsoDomain(evaluation.email.split("@")[1]) ?? "unknown",',
        "email: evaluation.email,"
      ],
      [
        "worker_inline_owner_reintroduced",
        ssoClaimEvaluationOwnershipFiles.worker,
        "function tenantSecurityPolicyUpdatedAuditMetadata(",
        "function workerSsoDomain(value: string | undefined): string | undefined {\n  return value;\n}\n\nfunction tenantSecurityPolicyUpdatedAuditMetadata("
      ]
    ] as const;

    for (const [code, file, before, after] of fixtures) {
      const result = analyzeSsoClaimEvaluationOwnershipSources(mutate(file, before, after));

      expect(result.valid).toBe(false);
      expect(result.violations).toContain(code);
    }
  });

  it("rejects a TypeChecker owner redirect even when the imported names stay unchanged", () => {
    const redirectedSources = mutate(
      ssoClaimEvaluationOwnershipFiles.worker,
      'from "./api-worker/ssoClaimEvaluationPrimitives";',
      'from "./api-worker/ssoJwtPrimitives";'
    );
    const ownership = analyzeSsoClaimEvaluationTypeOwnership(rootDir, redirectedSources);

    expect(ownership.valid).toBe(false);
    expect(ownership.checks.some((check: { valid: boolean }) => !check.valid)).toBe(true);
  }, typeCheckerOwnershipTimeoutMs);
});
