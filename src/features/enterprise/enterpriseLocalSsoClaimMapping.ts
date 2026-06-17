import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  normalizeLocalDomain,
  normalizeLocalSsoAssignedRoles
} from "./enterpriseLocalSsoClaims";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  SsoClaimMapping,
  UpsertSsoClaimMappingInput
} from "./types";

export interface RunLocalSsoClaimMappingUpsertInput {
  input: UpsertSsoClaimMappingInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  mappingId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSsoClaimMappingUpsertResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  mapping: SsoClaimMapping;
}

export function runLocalSsoClaimMappingUpsert({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  mappingId = `local_sso_map_${Date.now()}`,
  createAuditLogEntry
}: RunLocalSsoClaimMappingUpsertInput): RunLocalSsoClaimMappingUpsertResult {
  const existing = input.id
    ? snapshot.ssoClaimMappings.find((mapping) => mapping.id === input.id)
    : undefined;
  const organizationUnit = input.organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === input.organizationUnitId)
    : undefined;

  if (input.organizationUnitId && !organizationUnit) {
    throw new EnterpriseApiError("SSO mapping organization unit was not found.");
  }

  const matchValue =
    input.matchType === "email_domain"
      ? normalizeLocalDomain(input.matchValue)
      : input.matchValue.trim();

  if (!matchValue) {
    throw new EnterpriseApiError("SSO claim mapping match value is required.");
  }

  if (input.matchType === "claim" && !input.claimKey?.trim()) {
    throw new EnterpriseApiError("A claim key is required for claim SSO mappings.");
  }

  const mapping: SsoClaimMapping = {
    id: existing?.id ?? mappingId,
    tenantId: snapshot.tenant.id,
    status: input.status,
    matchType: input.matchType,
    claimKey:
      input.matchType === "email_domain"
        ? undefined
        : input.claimKey?.trim() || (input.matchType === "group" ? "groups" : undefined),
    matchValue,
    assignedRoles: normalizeLocalSsoAssignedRoles(input.assignedRoles, input.allowStudentAccess),
    organizationUnitId: organizationUnit?.id,
    organizationUnitName: organizationUnit?.name,
    allowStudentAccess: Boolean(input.allowStudentAccess),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    updatedByName: snapshot.user.name
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    ssoClaimMappings: [
      mapping,
      ...snapshot.ssoClaimMappings.filter((item) => item.id !== mapping.id)
    ]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("sso.claim_mapping.upserted", "sso_claim_mapping", mapping.id, {
        status: mapping.status,
        matchType: mapping.matchType,
        matchValue: mapping.matchValue,
        claimKey: mapping.claimKey ?? null,
        roleCount: mapping.assignedRoles.length,
        assignedRoles: mapping.assignedRoles.join(","),
        organizationUnitId: mapping.organizationUnitId ?? null
      }),
      ...auditLog
    ],
    mapping
  };
}
