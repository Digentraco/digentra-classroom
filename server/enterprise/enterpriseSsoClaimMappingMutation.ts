import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  EvaluateSsoClaimsInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  SsoClaimMapping,
  SsoClaimsEvaluation,
  UpsertSsoClaimMappingInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildSsoClaimsEvaluation,
  normalizeClaimKey,
  normalizeDomain,
  normalizeSsoAssignedRoles
} from "./enterpriseIdentityNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface SsoClaimMappingActor {
  id?: string;
  name: string;
  tenantId?: string;
}

export interface SsoClaimMappingWorkflowActor extends SsoClaimMappingActor {
  id: string;
  tenantId: string;
}

export interface SsoClaimMappingWorkflowDependencies<
  Actor extends SsoClaimMappingWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  mappingIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface SsoClaimsEvaluationWorkflowDependencies<
  Actor extends SsoClaimMappingWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface BuildSsoClaimMappingInput {
  actor: SsoClaimMappingActor;
  input: UpsertSsoClaimMappingInput;
  mappingIdFactory: () => string;
  now: string;
  organizationUnit?: OrganizationUnit;
  snapshot: EnterpriseSnapshot;
}

export function resolveSsoClaimMappingOrganizationUnit(
  snapshot: EnterpriseSnapshot,
  input: UpsertSsoClaimMappingInput
): OrganizationUnit | undefined {
  if (!input.organizationUnitId) {
    return undefined;
  }

  const organizationUnit = snapshot.organizationUnits.find(
    (unit) => unit.id === input.organizationUnitId
  );

  if (!organizationUnit) {
    throw new EnterpriseRepositoryError(404, "SSO mapping organization unit was not found.");
  }

  return organizationUnit;
}

export function buildSsoClaimMapping(input: BuildSsoClaimMappingInput): SsoClaimMapping {
  const existing = input.input.id
    ? input.snapshot.ssoClaimMappings.find((mapping) => mapping.id === input.input.id)
    : undefined;
  const claimKey =
    input.input.matchType === "email_domain"
      ? undefined
      : normalizeClaimKey(input.input.claimKey) ??
        (input.input.matchType === "group" ? "groups" : undefined);
  const matchValue =
    input.input.matchType === "email_domain"
      ? normalizeDomain(input.input.matchValue)
      : input.input.matchValue.trim();

  if (!matchValue) {
    throw new EnterpriseRepositoryError(400, "SSO claim mapping match value is required.");
  }

  if (input.input.matchType === "claim" && !claimKey) {
    throw new EnterpriseRepositoryError(400, "A claim key is required for claim SSO mappings.");
  }

  return {
    id: existing?.id ?? input.mappingIdFactory(),
    tenantId: input.snapshot.tenant.id,
    status: input.input.status,
    matchType: input.input.matchType,
    claimKey,
    matchValue,
    assignedRoles: normalizeSsoAssignedRoles(
      input.input.assignedRoles,
      input.input.allowStudentAccess
    ),
    organizationUnitId: input.organizationUnit?.id,
    organizationUnitName: input.organizationUnit?.name,
    allowStudentAccess: Boolean(input.input.allowStudentAccess),
    createdAt: existing?.createdAt ?? input.now,
    updatedAt: input.now,
    updatedByName: input.actor.name
  };
}

export function applySsoClaimMappingStatePatch(
  state: EnterpriseStateFile,
  mapping: SsoClaimMapping
): EnterpriseStateFile {
  return {
    ...state,
    snapshot: {
      ...state.snapshot,
      ssoClaimMappings: [
        mapping,
        ...state.snapshot.ssoClaimMappings.filter((item) => item.id !== mapping.id)
      ]
    }
  };
}

export function ssoClaimMappingUpsertedAuditMetadata(
  mapping: SsoClaimMapping
): Record<string, null | number | string> {
  return {
    status: mapping.status,
    matchType: mapping.matchType,
    matchValue: mapping.matchValue,
    claimKey: mapping.claimKey ?? null,
    roleCount: mapping.assignedRoles.length,
    assignedRoles: mapping.assignedRoles.join(","),
    organizationUnitId: mapping.organizationUnitId ?? null
  };
}

export function ssoClaimsEvaluatedAuditMetadata(
  evaluation: SsoClaimsEvaluation
): AuditLogEntry["metadata"] {
  const emailDomain = normalizeDomain(evaluation.email.split("@")[1]) ?? "unknown";

  return {
    emailDomain,
    allowed: evaluation.allowed,
    matchedMappingCount: evaluation.matchedMappingIds.length,
    assignedRoles: evaluation.assignedRoles.join(","),
    blockReason: evaluation.blockReason ?? null
  };
}

function defaultSsoClaimMappingId(): string {
  return `sso_map_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

export async function runSsoClaimMappingUpsertWorkflow<
  Actor extends SsoClaimMappingWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: SsoClaimMappingWorkflowDependencies<Actor>;
  request: UpsertSsoClaimMappingInput;
}): Promise<EnterpriseSnapshot> {
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const snapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          organizationUnits: input.baseSnapshot.organizationUnits,
          ssoClaimMappings: input.baseSnapshot.ssoClaimMappings,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    const now = new Date().toISOString();
    const organizationUnit = resolveSsoClaimMappingOrganizationUnit(
      snapshot,
      input.request
    );

    if (organizationUnit) {
      input.dependencies.assertTenantScoped(input.actor, organizationUnit.tenantId);
    }

    const mapping = buildSsoClaimMapping({
      actor: input.actor,
      input: input.request,
      mappingIdFactory:
        input.dependencies.mappingIdFactory ?? defaultSsoClaimMappingId,
      now,
      organizationUnit,
      snapshot
    });
    const stateWithMapping = applySsoClaimMappingStatePatch(
      {
        ...stateToUpdate,
        snapshot
      },
      mapping
    );

    return {
      ...stateWithMapping,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "sso.claim_mapping.upserted",
          "sso_claim_mapping",
          mapping.id,
          ssoClaimMappingUpsertedAuditMetadata(mapping)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runSsoClaimsEvaluationWorkflow<
  Actor extends SsoClaimMappingWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: SsoClaimsEvaluationWorkflowDependencies<Actor>;
  request: EvaluateSsoClaimsInput;
}): Promise<SsoClaimsEvaluation> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  let evaluation: SsoClaimsEvaluation | undefined;
  await input.dependencies.updateState((stateToUpdate) => {
    const snapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          organizationUnits: input.baseSnapshot.organizationUnits,
          securityPolicy: input.baseSnapshot.securityPolicy,
          ssoClaimMappings: input.baseSnapshot.ssoClaimMappings,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);
    const liveEvaluation = buildSsoClaimsEvaluation(
      snapshot,
      input.request.email,
      input.request.claims
    );
    evaluation = liveEvaluation;

    return {
      ...stateToUpdate,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "sso.claims.evaluated",
          "sso_claim_mapping",
          liveEvaluation.matchedMappingIds[0] ?? "unmatched",
          ssoClaimsEvaluatedAuditMetadata(liveEvaluation)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!evaluation) {
    throw new EnterpriseRepositoryError(400, "SSO claims could not be evaluated.");
  }

  return evaluation;
}
