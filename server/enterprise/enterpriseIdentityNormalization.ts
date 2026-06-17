import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseRole,
  EnterpriseSnapshot,
  OrganizationUnit,
  SsoClaimMapping,
  SsoClaimsEvaluation,
  SsoClaimValue
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

export function normalizeDomain(domain?: string): string | undefined {
  const normalizedDomain = domain?.trim().toLowerCase().replace(/^@/, "");
  return normalizedDomain || undefined;
}

export function uniqueRoles(roles: EnterpriseRole[]): EnterpriseRole[] {
  return Array.from(new Set(roles));
}

export function normalizeSsoAssignedRoles(
  roles: EnterpriseRole[],
  allowStudentAccess?: boolean
): EnterpriseRole[] {
  const normalizedRoles = uniqueRoles(roles);

  if (!normalizedRoles.length) {
    throw new EnterpriseRepositoryError(400, "At least one SSO role is required.");
  }

  if (normalizedRoles.includes("owner")) {
    throw new EnterpriseRepositoryError(409, "Owner role cannot be assigned by SSO claim mapping.");
  }

  if (normalizedRoles.includes("student") && !allowStudentAccess) {
    throw new EnterpriseRepositoryError(
      409,
      "Student role requires allowStudentAccess on the SSO claim mapping."
    );
  }

  return normalizedRoles;
}

export function normalizeClaimKey(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

export function normalizeClaimComparable(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeSsoClaimValue(value: SsoClaimValue): SsoClaimValue {
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value.trim();
  }

  return value;
}

export function ssoClaimValueMatches(value: SsoClaimValue | undefined, matchValue: string): boolean {
  if (value === undefined) {
    return false;
  }

  const expected = normalizeClaimComparable(matchValue);

  if (Array.isArray(value)) {
    return value.some((item) => normalizeClaimComparable(item) === expected);
  }

  return normalizeClaimComparable(String(value)) === expected;
}

export function normalizeSsoClaimMappings(
  mappings: SsoClaimMapping[] | undefined,
  tenantId: string,
  organizationUnits: OrganizationUnit[]
): SsoClaimMapping[] {
  const source = mappings?.length ? mappings : enterpriseSnapshot.ssoClaimMappings;

  return source.map((mapping) => {
    const organizationUnit = mapping.organizationUnitId
      ? organizationUnits.find((unit) => unit.id === mapping.organizationUnitId)
      : undefined;
    const matchType = mapping.matchType ?? "claim";
    const claimKey =
      matchType === "email_domain"
        ? undefined
        : normalizeClaimKey(mapping.claimKey) ?? (matchType === "group" ? "groups" : undefined);
    const matchValue =
      matchType === "email_domain"
        ? normalizeDomain(mapping.matchValue) ?? mapping.matchValue.trim().toLowerCase()
        : mapping.matchValue.trim();

    return {
      ...mapping,
      tenantId: mapping.tenantId ?? tenantId,
      status: mapping.status ?? "enabled",
      matchType,
      claimKey,
      matchValue,
      assignedRoles: normalizeSsoAssignedRoles(mapping.assignedRoles ?? ["teacher"], mapping.allowStudentAccess),
      organizationUnitId: organizationUnit?.id ?? mapping.organizationUnitId,
      organizationUnitName: organizationUnit?.name ?? mapping.organizationUnitName,
      allowStudentAccess: Boolean(mapping.allowStudentAccess),
      createdAt: mapping.createdAt || new Date().toISOString(),
      updatedAt: mapping.updatedAt || mapping.createdAt || new Date().toISOString(),
      updatedByName: mapping.updatedByName || "System"
    };
  });
}

export function mappingMatchesSsoClaims(
  mapping: SsoClaimMapping,
  email: string,
  claims: Record<string, SsoClaimValue>
): boolean {
  if (mapping.status !== "enabled") {
    return false;
  }

  if (mapping.matchType === "email_domain") {
    const emailDomain = normalizeDomain(email.split("@")[1]);
    return Boolean(emailDomain && emailDomain === normalizeDomain(mapping.matchValue));
  }

  const claimKey = mapping.claimKey ?? (mapping.matchType === "group" ? "groups" : undefined);

  if (!claimKey) {
    return false;
  }

  return ssoClaimValueMatches(claims[claimKey], mapping.matchValue);
}

export function normalizeSsoEvaluationClaims(
  claims: Record<string, SsoClaimValue>
): Record<string, SsoClaimValue> {
  return Object.fromEntries(
    Object.entries(claims).map(([key, value]) => [key.trim(), normalizeSsoClaimValue(value)])
  );
}

export function buildSsoClaimsEvaluation(
  snapshot: EnterpriseSnapshot,
  email: string,
  claims: Record<string, SsoClaimValue>
): SsoClaimsEvaluation {
  const normalizedEmail = email.trim().toLowerCase();
  const emailDomain = normalizeDomain(normalizedEmail.split("@")[1]);

  if (!emailDomain) {
    throw new EnterpriseRepositoryError(400, "A valid email address is required for SSO evaluation.");
  }

  const normalizedClaims = normalizeSsoEvaluationClaims(claims);
  const domainAllowed =
    !snapshot.securityPolicy.allowedEmailDomains.length ||
    snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain);
  const enabledMappings = normalizeSsoClaimMappings(
    snapshot.ssoClaimMappings,
    snapshot.tenant.id,
    snapshot.organizationUnits
  ).filter((mapping) => mapping.status === "enabled");
  const matchedMappings = domainAllowed
    ? enabledMappings.filter((mapping) =>
        mappingMatchesSsoClaims(mapping, normalizedEmail, normalizedClaims)
      )
    : [];
  const assignedRoles = uniqueRoles(matchedMappings.flatMap((mapping) => mapping.assignedRoles));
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
