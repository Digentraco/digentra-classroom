import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerSsoEnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type WorkerSsoClaimValue = string | string[] | boolean | number;

export type WorkerSsoClaimMappingLike = {
  assignedRoles: WorkerSsoEnterpriseRole[];
  claimKey?: string;
  id: string;
  matchType: "email_domain" | "group" | "claim";
  matchValue: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  status: "enabled" | "disabled";
};

export type WorkerEvaluateSsoClaimsInput = {
  claims: Record<string, WorkerSsoClaimValue>;
  email: string;
};

export type WorkerSsoClaimsEvaluation = {
  allowed: boolean;
  assignedRoles: WorkerSsoEnterpriseRole[];
  blockReason?: string;
  email: string;
  matchedMappingIds: string[];
  normalizedClaims: Record<string, never>;
  organizationUnitId?: string;
  organizationUnitName?: string;
  tenantId: string;
};

export function workerSsoDomain(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase().replace(/^@/, "");

  return normalized || undefined;
}

function workerSsoClaimComparable(value: string): string {
  return value.trim().toLowerCase();
}

export function workerSsoClaimValueMatches(
  value: WorkerSsoClaimValue | undefined,
  matchValue: string
): boolean {
  if (value === undefined) {
    return false;
  }

  const expected = workerSsoClaimComparable(matchValue);

  if (Array.isArray(value)) {
    return value.some((item) => workerSsoClaimComparable(item) === expected);
  }

  return workerSsoClaimComparable(String(value)) === expected;
}

export function workerSsoAssignedRoles(
  roles: WorkerSsoEnterpriseRole[],
  allowStudentAccess?: boolean
): WorkerSsoEnterpriseRole[] {
  const normalizedRoles = Array.from(new Set(roles));

  if (normalizedRoles.length === 0) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_roles_invalid");
  }

  if (normalizedRoles.includes("owner")) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_owner_role_invalid");
  }

  if (normalizedRoles.includes("student") && !allowStudentAccess) {
    throw new WorkerAuthorizationError(409, "sso_claim_mapping_student_role_invalid");
  }

  return normalizedRoles;
}

export function workerSsoMappingMatches(input: {
  claims: Record<string, WorkerSsoClaimValue>;
  email: string;
  mapping: WorkerSsoClaimMappingLike;
}): boolean {
  if (input.mapping.status !== "enabled") {
    return false;
  }

  if (input.mapping.matchType === "email_domain") {
    const emailDomain = workerSsoDomain(input.email.split("@")[1]);

    return Boolean(emailDomain && emailDomain === workerSsoDomain(input.mapping.matchValue));
  }

  const claimKey = input.mapping.claimKey ??
    (input.mapping.matchType === "group" ? "groups" : undefined);

  if (!claimKey) {
    return false;
  }

  return workerSsoClaimValueMatches(input.claims[claimKey], input.mapping.matchValue);
}

export function buildWorkerSsoClaimsEvaluation(input: {
  mappings: WorkerSsoClaimMappingLike[];
  policy: { allowedEmailDomains: string[] };
  requestBody: WorkerEvaluateSsoClaimsInput;
  tenantExternalKey: string;
}): WorkerSsoClaimsEvaluation {
  const emailDomain = workerSsoDomain(input.requestBody.email.split("@")[1]);

  if (!emailDomain) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedDomains = input.policy.allowedEmailDomains.map((domain) =>
    domain.trim().toLowerCase()
  );
  const domainAllowed = allowedDomains.length === 0 || allowedDomains.includes(emailDomain);
  const matchedMappings = domainAllowed
    ? input.mappings.filter((mapping) =>
        workerSsoMappingMatches({
          claims: input.requestBody.claims,
          email: input.requestBody.email,
          mapping
        })
      )
    : [];
  const assignedRoles = Array.from(
    new Set(matchedMappings.flatMap((mapping) => mapping.assignedRoles))
  );
  const organizationMapping = matchedMappings.find((mapping) => mapping.organizationUnitId);
  const blockReason = !domainAllowed
    ? "Email domain is not allowed for this tenant."
    : !matchedMappings.length
      ? "No enabled SSO claim mapping matched this identity."
      : !assignedRoles.length
        ? "Matched SSO claim mappings did not assign any roles."
        : undefined;

  return {
    allowed: !blockReason,
    assignedRoles,
    ...(blockReason ? { blockReason } : {}),
    email: input.requestBody.email,
    matchedMappingIds: matchedMappings.map((mapping) => mapping.id),
    normalizedClaims: {},
    ...(organizationMapping?.organizationUnitId
      ? { organizationUnitId: organizationMapping.organizationUnitId }
      : {}),
    ...(organizationMapping?.organizationUnitName
      ? { organizationUnitName: organizationMapping.organizationUnitName }
      : {}),
    tenantId: input.tenantExternalKey
  };
}

export function ssoClaimsEvaluatedAuditMetadata(
  evaluation: WorkerSsoClaimsEvaluation
): Record<string, string | number | boolean | null> {
  return {
    allowed: evaluation.allowed,
    assignedRoles: evaluation.assignedRoles.join(","),
    blockReason: evaluation.blockReason ?? null,
    emailDomain: workerSsoDomain(evaluation.email.split("@")[1]) ?? "unknown",
    matchedMappingCount: evaluation.matchedMappingIds.length
  };
}
