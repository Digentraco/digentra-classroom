import {
  EnterpriseRole,
  EnterpriseSnapshot,
  EvaluateSsoClaimsInput,
  SsoClaimMapping,
  SsoClaimValue,
  SsoClaimsEvaluation
} from "./types";
import { EnterpriseApiError } from "./enterpriseApiErrors";

export function normalizeLocalDomain(domain?: string): string | undefined {
  const normalizedDomain = domain?.trim().toLowerCase().replace(/^@/, "");
  return normalizedDomain || undefined;
}

function normalizeLocalClaimComparable(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeLocalSsoClaimValue(value: SsoClaimValue): SsoClaimValue {
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value.trim();
  }

  return value;
}

function localSsoClaimValueMatches(value: SsoClaimValue | undefined, matchValue: string): boolean {
  if (value === undefined) {
    return false;
  }

  const expected = normalizeLocalClaimComparable(matchValue);

  if (Array.isArray(value)) {
    return value.some((item) => normalizeLocalClaimComparable(item) === expected);
  }

  return normalizeLocalClaimComparable(String(value)) === expected;
}

export function normalizeLocalSsoAssignedRoles(
  roles: EnterpriseRole[],
  allowStudentAccess?: boolean
): EnterpriseRole[] {
  const normalizedRoles = Array.from(new Set(roles));

  if (!normalizedRoles.length) {
    throw new EnterpriseApiError("At least one SSO role is required.");
  }

  if (normalizedRoles.includes("owner")) {
    throw new EnterpriseApiError("Owner role cannot be assigned by SSO claim mapping.");
  }

  if (normalizedRoles.includes("student") && !allowStudentAccess) {
    throw new EnterpriseApiError("Student role requires allowStudentAccess on the SSO claim mapping.");
  }

  return normalizedRoles;
}

function localMappingMatchesSsoClaims(
  mapping: SsoClaimMapping,
  email: string,
  claims: Record<string, SsoClaimValue>
): boolean {
  if (mapping.status !== "enabled") {
    return false;
  }

  if (mapping.matchType === "email_domain") {
    const emailDomain = normalizeLocalDomain(email.split("@")[1]);
    return Boolean(emailDomain && emailDomain === normalizeLocalDomain(mapping.matchValue));
  }

  const claimKey = mapping.claimKey ?? (mapping.matchType === "group" ? "groups" : undefined);

  if (!claimKey) {
    return false;
  }

  return localSsoClaimValueMatches(claims[claimKey], mapping.matchValue);
}

export function evaluateLocalSsoClaims(
  snapshot: EnterpriseSnapshot,
  input: EvaluateSsoClaimsInput
): SsoClaimsEvaluation {
  const normalizedEmail = input.email.trim().toLowerCase();
  const emailDomain = normalizeLocalDomain(normalizedEmail.split("@")[1]);

  if (!emailDomain) {
    throw new EnterpriseApiError("A valid email address is required for SSO evaluation.");
  }

  const normalizedClaims = Object.fromEntries(
    Object.entries(input.claims).map(([key, value]) => [
      key.trim(),
      normalizeLocalSsoClaimValue(value)
    ])
  );
  const domainAllowed =
    !snapshot.securityPolicy.allowedEmailDomains.length ||
    snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain);
  const matchedMappings = domainAllowed
    ? snapshot.ssoClaimMappings.filter((mapping) =>
        localMappingMatchesSsoClaims(mapping, normalizedEmail, normalizedClaims)
      )
    : [];
  const assignedRoles = Array.from(
    new Set(matchedMappings.flatMap((mapping) => mapping.assignedRoles))
  );
  const organizationUnit = matchedMappings
    .map((mapping) =>
      mapping.organizationUnitId
        ? snapshot.organizationUnits.find((unit) => unit.id === mapping.organizationUnitId)
        : undefined
    )
    .find(Boolean);
  const blockReason = !domainAllowed
    ? "Email domain is not allowed for this tenant."
    : !matchedMappings.length
      ? "No enabled SSO claim mapping matched this identity."
      : !assignedRoles.length
        ? "Matched SSO claim mappings did not assign any roles."
        : undefined;

  return {
    tenantId: snapshot.tenant.id,
    email: normalizedEmail,
    matchedMappingIds: matchedMappings.map((mapping) => mapping.id),
    assignedRoles,
    organizationUnitId: organizationUnit?.id,
    organizationUnitName: organizationUnit?.name,
    allowed: !blockReason,
    blockReason,
    normalizedClaims
  };
}
