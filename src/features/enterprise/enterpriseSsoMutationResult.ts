import type { EnterpriseSnapshot, SsoClaimMapping, SsoConfiguration } from "./types";

export type EnterpriseSsoMutationWireResult = {
  sso: SsoConfiguration;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseSsoClaimMappingMutationWireResult = {
  mapping: SsoClaimMapping;
  snapshot?: EnterpriseSnapshot;
};

export type EnterpriseSsoHardeningMutationWireResult = {
  mappings: SsoClaimMapping[];
  snapshot?: EnterpriseSnapshot;
  sso: SsoConfiguration;
};

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as EnterpriseSnapshot).tenant === "object" &&
    (value as EnterpriseSnapshot).tenant !== null &&
    typeof (value as EnterpriseSnapshot).user === "object" &&
    (value as EnterpriseSnapshot).user !== null &&
    typeof (value as EnterpriseSnapshot).sso === "object" &&
    (value as EnterpriseSnapshot).sso !== null
  );
}

function isSsoConfiguration(value: unknown): value is SsoConfiguration {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as SsoConfiguration;
  const keys = Object.keys(value);

  return (
    keys.length === 4 &&
    keys.every((key) =>
      [
        "provider",
        "status",
        "enforcedForStaff",
        "enforcedForStudents"
      ].includes(key)
    ) &&
    (candidate.provider === "Google Workspace" ||
      candidate.provider === "Microsoft Entra ID" ||
      candidate.provider === "SAML") &&
    (candidate.status === "not_connected" ||
      candidate.status === "connected" ||
      candidate.status === "needs_attention") &&
    typeof candidate.enforcedForStaff === "boolean" &&
    typeof candidate.enforcedForStudents === "boolean"
  );
}

function isSsoClaimMapping(value: unknown): value is SsoClaimMapping {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as SsoClaimMapping;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.tenantId === "string" &&
    (candidate.status === "enabled" || candidate.status === "disabled") &&
    (
      candidate.matchType === "email_domain" ||
      candidate.matchType === "group" ||
      candidate.matchType === "claim"
    ) &&
    typeof candidate.matchValue === "string" &&
    Array.isArray(candidate.assignedRoles) &&
    candidate.assignedRoles.every((role) => typeof role === "string") &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string" &&
    typeof candidate.updatedByName === "string"
  );
}

export function hydrateEnterpriseSsoMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseSsoMutationWireResult
): EnterpriseSnapshot {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return result.snapshot;
  }

  if (!isSsoConfiguration(result.sso)) {
    throw new Error("Invalid enterprise SSO mutation result.");
  }

  return {
    ...previousSnapshot,
    sso: result.sso
  };
}

export function hydrateEnterpriseSsoClaimMappingMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseSsoClaimMappingMutationWireResult
): EnterpriseSnapshot {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return result.snapshot;
  }

  if (!isSsoClaimMapping(result.mapping)) {
    throw new Error("Invalid enterprise SSO claim mapping mutation result.");
  }

  return {
    ...previousSnapshot,
    ssoClaimMappings: [
      result.mapping,
      ...previousSnapshot.ssoClaimMappings.filter((mapping) => mapping.id !== result.mapping.id)
    ]
  };
}

export function hydrateEnterpriseSsoHardeningMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseSsoHardeningMutationWireResult
): EnterpriseSnapshot {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return result.snapshot;
  }

  if (
    !isSsoConfiguration(result.sso) ||
    !Array.isArray(result.mappings) ||
    !result.mappings.every(isSsoClaimMapping)
  ) {
    throw new Error("Invalid enterprise SSO hardening mutation result.");
  }

  const changedMappingIds = new Set(result.mappings.map((mapping) => mapping.id));

  return {
    ...previousSnapshot,
    sso: result.sso,
    ssoClaimMappings: [
      ...result.mappings,
      ...previousSnapshot.ssoClaimMappings.filter((mapping) => !changedMappingIds.has(mapping.id))
    ]
  };
}
