import type { QueryResultRow } from "pg";
import { snapshotSsoClaimMappingsFromRows } from "./snapshotReadModel";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * `EnterpriseRole`, `WorkerSessionAuthority`, `WorkerOperationalRecordWrite`,
 * `WorkerSsoProvider`, `WorkerSsoConfiguration`, `WorkerSsoClaimValue`,
 * `WorkerSsoClaimMappingOrganizationUnit`, `WorkerSsoClaimsEvaluation`, and
 * `WorkerSsoClaimMappingInput` are shared with dozens of other still-inline
 * monolith read routes and flows (the SSO/IdP-directory claim evaluation
 * pipeline, the request-body parsers, and several unrelated read models all
 * reuse the same shapes), so this module defines its own
 * structurally-compatible local copies instead of importing the monolith's,
 * per the "shared types stay, new module gets a compatible local copy" rule
 * (established in Slice S2).
 *
 * `WorkerSsoClaimMapping` is the one exception: it is derived the same way
 * the monolith derives it, from the already-extracted
 * `snapshotSsoClaimMappingsFromRows` read-model primitive, so this module
 * imports that primitive directly rather than duplicating its large parsed
 * shape.
 *
 * The claim-matching pipeline itself (`buildSsoClaimsEvaluation`,
 * `claimsEvaluatedAuditMetadata`, `readSsoClaimMappingsForEvaluation`,
 * `resolveSsoClaimMappingOrganizationUnit`, `assignedRoles`) is shared with
 * the already-extracted `ssoSessionWriteModel.ts` (Slice S9) and with the
 * still-inline IdP directory sync flow, so it stays in the monolith and is
 * injected here rather than moved — moving it would have broken S9's
 * `createEnterpriseSsoSessionInPostgres`, which depends on the exact same
 * monolith functions by reference. `resolveSsoReadinessOrganizationUnit` and
 * `ssoConfigurationOrDefault` are likewise shared with the still-inline
 * `hardenIdpDirectoryReadinessInPostgres`, and `buildSsoReadinessSummary`
 * (and its two SQL statements) is shared with the still-inline
 * `readSsoReadinessFromPostgres` read model, so all three also stay and are
 * injected. `ssoReadiness`'s concrete shape
 * (`EnterpriseSsoReadinessSummary`) is opaque to this module (only ever
 * passed through into the result), so it is typed as `unknown` here.
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export type WorkerSsoProvider = "Google Workspace" | "Microsoft Entra ID" | "SAML";
export type EnterpriseTenantSsoStatus = "not_connected" | "connected" | "needs_attention";

export type WorkerSsoConfiguration = {
  provider: WorkerSsoProvider;
  status: EnterpriseTenantSsoStatus;
  enforcedForStaff: boolean;
  enforcedForStudents: boolean;
};

export type WorkerSsoClaimValue = string | string[] | boolean | number;

export type WorkerSsoClaimMapping = ReturnType<typeof snapshotSsoClaimMappingsFromRows>[number];

export type WorkerSsoClaimMappingInput = {
  allowStudentAccess: boolean;
  assignedRoles: EnterpriseRole[];
  claimKey?: string;
  id?: string;
  matchType: WorkerSsoClaimMapping["matchType"];
  matchValue: string;
  organizationUnitId?: string;
  status: WorkerSsoClaimMapping["status"];
};

export type WorkerSsoClaimMappingOrganizationUnit = {
  id: string;
  name: string;
  status: string;
  uuid: string;
};

export type WorkerHardenSsoReadinessInput = {
  adminGroup?: string;
  organizationUnitId?: string;
  provider?: WorkerSsoProvider;
  staffEmailDomain?: string;
};

export type WorkerHardenSsoReadinessResult = {
  mappings: WorkerSsoClaimMapping[];
  sso: WorkerSsoConfiguration;
  ssoReadiness: unknown;
};

export type WorkerEvaluateSsoClaimsInput = {
  claims: Record<string, WorkerSsoClaimValue>;
  email: string;
};

export type WorkerSsoClaimsEvaluation = {
  allowed: boolean;
  assignedRoles: EnterpriseRole[];
  blockReason?: string;
  email: string;
  matchedMappingIds: string[];
  normalizedClaims: Record<string, never>;
  organizationUnitId?: string;
  organizationUnitName?: string;
  tenantId: string;
};

/**
 * Only `allowedEmailDomains` is read by this module's own logic; the rest of
 * `TenantSecurityPolicy` is opaque and stays behind the injected
 * `securityPolicyFromRow`.
 */
export type SsoGovernanceSecurityPolicy = {
  allowedEmailDomains: string[];
};

const ssoConfigurationUpdateSql = `
UPDATE enterprise_tenants
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'sso',
    $2::jsonb
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $3
  AND deleted_at IS NULL
RETURNING settings
`;
const ssoClaimsTenantSettingsForUpdateSql = `
SELECT settings
FROM enterprise_tenants
WHERE id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;

function ssoConfigurationUpdatedAuditMetadata(
  configuration: WorkerSsoConfiguration
): Record<string, string | boolean> {
  return {
    provider: configuration.provider,
    status: configuration.status,
    enforcedForStaff: configuration.enforcedForStaff,
    enforcedForStudents: configuration.enforcedForStudents
  };
}

function workerSsoClaimMappingExternalKey(input: WorkerSsoClaimMappingInput): string {
  return input.id ?? `sso_map_${crypto.randomUUID()}`;
}

function workerSsoClaimMappingRecordWrite(input: {
  mapping: WorkerSsoClaimMapping;
  occurredAt: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.mapping.id,
    occurredAt: input.occurredAt,
    orderIndex: 0,
    payload: {
      allowStudentAccess: input.mapping.allowStudentAccess ?? false,
      assignedRoles: input.mapping.assignedRoles,
      ...(input.mapping.claimKey ? { claimKey: input.mapping.claimKey } : {}),
      createdAt: input.mapping.createdAt,
      id: input.mapping.id,
      matchType: input.mapping.matchType,
      matchValue: input.mapping.matchValue,
      ...(input.mapping.organizationUnitId
        ? { organizationUnitId: input.mapping.organizationUnitId }
        : {}),
      ...(input.mapping.organizationUnitName
        ? { organizationUnitName: input.mapping.organizationUnitName }
        : {}),
      status: input.mapping.status,
      tenantId: input.mapping.tenantId,
      updatedAt: input.mapping.updatedAt,
      updatedByName: input.mapping.updatedByName
    },
    recordType: "sso_claim_mapping",
    relatedEntityId: input.mapping.organizationUnitId ?? null,
    relatedEntityType: input.mapping.organizationUnitId ? "organization_unit" : null,
    status: input.mapping.status,
    title: `SSO claim mapping ${input.mapping.matchType}:${input.mapping.matchValue}`
  };
}

function ssoClaimMappingUpsertedAuditMetadata(
  mapping: WorkerSsoClaimMapping
): Record<string, string | number | boolean | null> {
  return {
    assignedRoles: mapping.assignedRoles.join(","),
    claimKey: mapping.claimKey ?? null,
    matchType: mapping.matchType,
    matchValue: mapping.matchValue,
    organizationUnitId: mapping.organizationUnitId ?? null,
    roleCount: mapping.assignedRoles.length,
    status: mapping.status
  };
}

function ssoClaimMappingHardeningAuditMetadata(
  mapping: WorkerSsoClaimMapping
): Record<string, string | number | boolean | null> {
  return {
    ...ssoClaimMappingUpsertedAuditMetadata(mapping),
    hardening: true
  };
}

function workerSsoHardeningMappingId(prefix: string, value: string): string {
  const normalized = value.replace(/[^a-z0-9]/gi, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");

  return `${prefix}_${(normalized || "default").slice(0, 80)}`;
}

function workerSsoReadinessMappingNeedsUpdate(input: {
  assignedRoles: EnterpriseRole[];
  existing?: WorkerSsoClaimMapping;
  organizationUnit?: WorkerSsoClaimMappingOrganizationUnit;
}): boolean {
  if (!input.existing || input.existing.status !== "enabled") {
    return true;
  }

  return (
    input.assignedRoles.some((role) => !input.existing?.assignedRoles.includes(role)) ||
    (input.organizationUnit
      ? input.existing.organizationUnitId !== input.organizationUnit.id
      : false)
  );
}

function findWorkerSsoReadinessMapping(input: {
  claimKey?: string;
  mappings: WorkerSsoClaimMapping[];
  matchType: WorkerSsoClaimMapping["matchType"];
  matchValue: string;
}): WorkerSsoClaimMapping | undefined {
  return input.mappings.find(
    (mapping) =>
      mapping.matchType === input.matchType &&
      mapping.matchValue === input.matchValue &&
      (mapping.claimKey ?? "") === (input.claimKey ?? "")
  );
}

function workerSsoReadinessRowsFromMappings(
  mappings: WorkerSsoClaimMapping[]
): QueryResultRow[] {
  return mappings.map((mapping) => ({
    external_key: mapping.id,
    payload: {
      allowStudentAccess: mapping.allowStudentAccess ?? false,
      assignedRoles: mapping.assignedRoles,
      ...(mapping.claimKey ? { claimKey: mapping.claimKey } : {}),
      id: mapping.id,
      matchType: mapping.matchType,
      matchValue: mapping.matchValue,
      ...(mapping.organizationUnitId ? { organizationUnitId: mapping.organizationUnitId } : {}),
      ...(mapping.organizationUnitName ? { organizationUnitName: mapping.organizationUnitName } : {}),
      status: mapping.status,
      tenantId: mapping.tenantId,
      updatedAt: mapping.updatedAt,
      updatedByName: mapping.updatedByName
    },
    status: mapping.status,
    updated_at: mapping.updatedAt
  }));
}

function ssoHardeningUpdatedAuditMetadata(input: {
  previousSso: WorkerSsoConfiguration;
  sso: WorkerSsoConfiguration;
}): Record<string, string | boolean> {
  return {
    provider: input.sso.provider,
    status: input.sso.status,
    enforcedForStaff: input.sso.enforcedForStaff,
    enforcedForStudents: input.sso.enforcedForStudents,
    previousStatus: input.previousSso.status,
    hardening: true
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows, so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `TenantProfile` connects `procurementTenantProfileFromRow`'s
 * return type to `buildSsoReadinessSummary`'s `tenantProfile` parameter
 * (this module never reads either shape itself, only forwards one into the
 * other), the same generic-passthrough pattern used for `EvidencePackets`
 * in `accessReviewWriteModel.ts` (Slice S12).
 */
export type SsoGovernanceWriteModelDependencies<Config, TenantProfile> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  assignedRoles(roles: EnterpriseRole[], allowStudentAccess?: boolean): EnterpriseRole[];
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "security.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildSsoClaimsEvaluation(input: {
    mappings: WorkerSsoClaimMapping[];
    policy: SsoGovernanceSecurityPolicy;
    requestBody: WorkerEvaluateSsoClaimsInput;
    tenantExternalKey: string;
  }): WorkerSsoClaimsEvaluation;
  buildSsoReadinessSummary(input: {
    activeStaffSessions: number;
    auditSignalsRow: QueryResultRow | undefined;
    mappingRows: QueryResultRow[];
    tenantExternalKey: string;
    tenantProfile: TenantProfile;
  }): unknown;
  claimsEvaluatedAuditMetadata(
    evaluation: WorkerSsoClaimsEvaluation
  ): Record<string, string | number | boolean | null>;
  createAuthorizationError(status: 400 | 404 | 503, code: string): Error;
  nonNegativeInteger(value: unknown, fallback: number): number;
  procurementTenantProfileFromRow(row: QueryResultRow | undefined, tenantExternalKey: string): TenantProfile;
  procurementTenantProfileSql: string;
  readSsoClaimMappingsForEvaluation(input: {
    client: PostgresClientLike;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSsoClaimMapping[]>;
  requiredSessionProof(request: Request): string;
  resolveSsoClaimMappingOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<WorkerSsoClaimMappingOrganizationUnit | undefined>;
  resolveSsoReadinessOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<WorkerSsoClaimMappingOrganizationUnit | undefined>;
  securityPolicyFromRow(row: QueryResultRow | undefined): SsoGovernanceSecurityPolicy;
  serviceName: string;
  ssoConfigurationForUpdateSql: string;
  ssoConfigurationFromRow(row: QueryResultRow | undefined): WorkerSsoConfiguration;
  ssoConfigurationOrDefault(row: QueryResultRow | undefined): WorkerSsoConfiguration;
  ssoReadinessActiveStaffSessionsSql: string;
  ssoReadinessAuditSignalsSql: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string | null;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
};

export function createSsoGovernanceWriteModel<Config, TenantProfile>(
  dependencies: SsoGovernanceWriteModelDependencies<Config, TenantProfile>
): {
  evaluateSsoClaimsInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerEvaluateSsoClaimsInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoClaimsEvaluation>;
  hardenSsoReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerHardenSsoReadinessInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerHardenSsoReadinessResult>;
  updateSsoConfigurationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSsoConfiguration;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoConfiguration>;
  upsertSsoClaimMappingInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSsoClaimMappingInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoClaimMapping>;
} {
  function buildWorkerSsoClaimMapping(input: {
    authority: WorkerSessionAuthority;
    existing?: WorkerSsoClaimMapping;
    now: string;
    organizationUnit?: WorkerSsoClaimMappingOrganizationUnit;
    requestBody: WorkerSsoClaimMappingInput;
    tenantExternalKey: string;
  }): WorkerSsoClaimMapping {
    const id = input.existing?.id ?? workerSsoClaimMappingExternalKey(input.requestBody);
    const claimKey = input.requestBody.matchType === "email_domain"
      ? undefined
      : input.requestBody.claimKey ?? (input.requestBody.matchType === "group" ? "groups" : undefined);

    if (input.requestBody.matchType === "claim" && !claimKey) {
      throw dependencies.createAuthorizationError(400, "invalid_request_body");
    }

    return {
      allowStudentAccess: input.requestBody.allowStudentAccess,
      assignedRoles: dependencies.assignedRoles(
        input.requestBody.assignedRoles,
        input.requestBody.allowStudentAccess
      ),
      ...(claimKey ? { claimKey } : {}),
      createdAt: input.existing?.createdAt ?? input.now,
      id,
      matchType: input.requestBody.matchType,
      matchValue: input.requestBody.matchValue,
      ...(input.organizationUnit
        ? {
            organizationUnitId: input.organizationUnit.id,
            organizationUnitName: input.organizationUnit.name
          }
        : {}),
      status: input.requestBody.status,
      tenantId: input.tenantExternalKey,
      updatedAt: input.now,
      updatedByName: input.authority.userName
    };
  }

  function workerSsoReadinessMappingFromSeed(input: {
    assignedRoles: EnterpriseRole[];
    claimKey?: string;
    existing?: WorkerSsoClaimMapping;
    id: string;
    matchType: WorkerSsoClaimMapping["matchType"];
    matchValue: string;
    now: string;
    organizationUnit?: WorkerSsoClaimMappingOrganizationUnit;
    tenantExternalKey: string;
    updatedByName: string;
  }): WorkerSsoClaimMapping {
    return {
      ...(input.existing ?? {
        createdAt: input.now,
        id: input.id,
        tenantId: input.tenantExternalKey
      }),
      allowStudentAccess: false,
      assignedRoles: dependencies.assignedRoles(input.assignedRoles, false),
      ...(input.claimKey ? { claimKey: input.claimKey } : {}),
      matchType: input.matchType,
      matchValue: input.matchValue,
      ...(input.organizationUnit
        ? {
            organizationUnitId: input.organizationUnit.id,
            organizationUnitName: input.organizationUnit.name
          }
        : {}),
      status: "enabled",
      updatedAt: input.now,
      updatedByName: input.updatedByName
    };
  }

  async function upsertSsoClaimMappingInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSsoClaimMappingInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoClaimMapping> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_claim_mapping_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_claim_mapping_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const existingMappings = await dependencies.readSsoClaimMappingsForEvaluation({
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const organizationUnit = await dependencies.resolveSsoClaimMappingOrganizationUnit({
          client,
          organizationUnitId: input.requestBody.organizationUnitId,
          tenantUuid
        });
        const nowIso = input.now.toISOString();
        const mapping = buildWorkerSsoClaimMapping({
          authority,
          existing: input.requestBody.id
            ? existingMappings.find((candidate) => candidate.id === input.requestBody.id)
            : undefined,
          now: nowIso,
          organizationUnit,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          organizationUnitUuid: organizationUnit?.uuid ?? null,
          record: workerSsoClaimMappingRecordWrite({
            mapping,
            occurredAt: nowIso
          }),
          tenantUuid
        });

        await dependencies.appendAuditLogEntry({
          action: "sso.claim_mapping.upserted",
          authority,
          client,
          createdAt: input.now,
          entityId: mapping.id,
          entityType: "sso_claim_mapping",
          metadata: ssoClaimMappingUpsertedAuditMetadata(mapping),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return mapping;
      }
    });
  }

  async function hardenSsoReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerHardenSsoReadinessInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerHardenSsoReadinessResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_hardening_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const currentResult = await client.query(dependencies.ssoConfigurationForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (currentResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "sso_configuration_not_found");
        }

        const currentRow = currentResult.rows[0];
        const previousSso = dependencies.ssoConfigurationOrDefault(currentRow);
        const securityPolicy = dependencies.securityPolicyFromRow(currentRow);
        const organizationUnit = await dependencies.resolveSsoReadinessOrganizationUnit({
          client,
          organizationUnitId: input.requestBody.organizationUnitId,
          tenantUuid
        });
        const existingMappings = await dependencies.readSsoClaimMappingsForEvaluation({
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const nowIso = input.now.toISOString();
        const staffEmailDomain =
          input.requestBody.staffEmailDomain ??
          securityPolicy.allowedEmailDomains[0] ??
          "northview.edu";
        const adminGroup = input.requestBody.adminGroup ?? "northview-admins";
        const sso: WorkerSsoConfiguration = {
          provider: input.requestBody.provider ?? previousSso.provider,
          status: "connected",
          enforcedForStaff: true,
          enforcedForStudents: previousSso.enforcedForStudents
        };
        const updateResult = await client.query(ssoConfigurationUpdateSql, [
          tenantUuid,
          sso,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "sso_configuration_not_found");
        }

        const persistedSso = dependencies.ssoConfigurationFromRow(updateResult.rows[0]);
        const seeds = [
          {
            assignedRoles: ["teacher"] as EnterpriseRole[],
            id: workerSsoHardeningMappingId("sso_map_staff_domain", staffEmailDomain),
            matchType: "email_domain" as const,
            matchValue: staffEmailDomain
          },
          {
            assignedRoles: ["school_admin", "teacher"] as EnterpriseRole[],
            claimKey: "groups",
            id: workerSsoHardeningMappingId("sso_map_admin_group", adminGroup),
            matchType: "group" as const,
            matchValue: adminGroup
          }
        ];
        const nextMappings = [...existingMappings];
        const changedMappings: WorkerSsoClaimMapping[] = [];

        for (const seed of seeds) {
          const existing = findWorkerSsoReadinessMapping({
            claimKey: seed.claimKey,
            mappings: nextMappings,
            matchType: seed.matchType,
            matchValue: seed.matchValue
          });
          const assignedRoles = dependencies.assignedRoles(seed.assignedRoles, false);

          if (
            !workerSsoReadinessMappingNeedsUpdate({
              assignedRoles,
              existing,
              organizationUnit
            })
          ) {
            continue;
          }

          const mapping = workerSsoReadinessMappingFromSeed({
            assignedRoles,
            claimKey: seed.claimKey,
            existing,
            id: seed.id,
            matchType: seed.matchType,
            matchValue: seed.matchValue,
            now: nowIso,
            organizationUnit,
            tenantExternalKey: input.tenantExternalKey,
            updatedByName: authority.userName
          });
          const existingIndex = nextMappings.findIndex((candidate) => candidate.id === mapping.id);

          if (existingIndex >= 0) {
            nextMappings[existingIndex] = mapping;
          } else {
            nextMappings.unshift(mapping);
          }

          await dependencies.upsertOperationalRecord({
            client,
            organizationUnitUuid: organizationUnit?.uuid ?? null,
            record: workerSsoClaimMappingRecordWrite({
              mapping,
              occurredAt: nowIso
            }),
            tenantUuid
          });
          changedMappings.push(mapping);
        }

        await dependencies.appendAuditLogEntry({
          action: "sso.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "sso",
          entityType: "enterprise",
          metadata: ssoHardeningUpdatedAuditMetadata({
            previousSso,
            sso: persistedSso
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        for (const mapping of changedMappings) {
          await dependencies.appendAuditLogEntry({
            action: "sso.claim_mapping.upserted",
            authority,
            client,
            createdAt: input.now,
            entityId: mapping.id,
            entityType: "sso_claim_mapping",
            metadata: ssoClaimMappingHardeningAuditMetadata(mapping),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        const tenantResult = await client.query(dependencies.procurementTenantProfileSql, [tenantUuid]);
        const activeStaffSessionsResult = await client.query(
          dependencies.ssoReadinessActiveStaffSessionsSql,
          [tenantUuid]
        );
        const auditSignalsResult = await client.query(dependencies.ssoReadinessAuditSignalsSql, [
          tenantUuid
        ]);
        const ssoReadiness = dependencies.buildSsoReadinessSummary({
          activeStaffSessions: dependencies.nonNegativeInteger(
            activeStaffSessionsResult.rows[0]?.active_staff_sessions,
            0
          ),
          auditSignalsRow: auditSignalsResult.rows[0],
          mappingRows: workerSsoReadinessRowsFromMappings(nextMappings),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.procurementTenantProfileFromRow(
            tenantResult.rows[0],
            input.tenantExternalKey
          )
        });

        return {
          mappings: changedMappings,
          sso: persistedSso,
          ssoReadiness
        };
      }
    });
  }

  async function evaluateSsoClaimsInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerEvaluateSsoClaimsInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoClaimsEvaluation> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_claims_evaluation_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_claims_evaluation_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantSettingsResult = await client.query(ssoClaimsTenantSettingsForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (tenantSettingsResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_not_found");
        }

        const mappings = await dependencies.readSsoClaimMappingsForEvaluation({
          client,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        const evaluation = dependencies.buildSsoClaimsEvaluation({
          mappings,
          policy: dependencies.securityPolicyFromRow(tenantSettingsResult.rows[0]),
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "sso.claims.evaluated",
          authority,
          client,
          createdAt: input.now,
          entityId: evaluation.matchedMappingIds[0] ?? "unmatched",
          entityType: "sso_claim_mapping",
          metadata: dependencies.claimsEvaluatedAuditMetadata(evaluation),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return evaluation;
      }
    });
  }

  async function updateSsoConfigurationInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSsoConfiguration;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerSsoConfiguration> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "sso_configuration_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "sso_configuration_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const currentResult = await client.query(dependencies.ssoConfigurationForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (currentResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "sso_configuration_not_found");
        }

        const updateResult = await client.query(ssoConfigurationUpdateSql, [
          tenantUuid,
          input.requestBody,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "sso_configuration_not_found");
        }

        const persistedSso = dependencies.ssoConfigurationFromRow(updateResult.rows[0]);

        await dependencies.appendAuditLogEntry({
          action: "sso.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "sso",
          entityType: "enterprise",
          metadata: ssoConfigurationUpdatedAuditMetadata(persistedSso),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedSso;
      }
    });
  }

  return {
    evaluateSsoClaimsInPostgres,
    hardenSsoReadinessInPostgres,
    updateSsoConfigurationInPostgres,
    upsertSsoClaimMappingInPostgres
  };
}
