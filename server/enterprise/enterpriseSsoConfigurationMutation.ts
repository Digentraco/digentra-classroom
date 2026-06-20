import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  SsoConfiguration,
  UpdateSsoInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateUpdateSsoInput } from "./enterpriseSsoValidation";

export interface SsoConfigurationMutationActor {
  id: string;
  tenantId: string;
}

export interface SsoConfigurationUpdateWorkflowDependencies<
  Actor extends SsoConfigurationMutationActor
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
  persistSsoConfigurationUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function buildSsoConfiguration(input: UpdateSsoInput): SsoConfiguration {
  return {
    provider: input.provider,
    status: input.status,
    enforcedForStaff: input.enforcedForStaff,
    enforcedForStudents: input.enforcedForStudents
  };
}

export function ssoConfigurationUpdatedAuditMetadata(
  configuration: SsoConfiguration
): AuditLogEntry["metadata"] {
  return {
    provider: configuration.provider,
    status: configuration.status,
    enforcedForStaff: configuration.enforcedForStaff,
    enforcedForStudents: configuration.enforcedForStudents
  };
}

function shouldUsePostgresAuthoritativeSsoConfigurationPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertSsoConfigurationPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistSsoConfigurationUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeSsoConfigurationPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistSsoConfigurationUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative SSO configuration persistence requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runSsoConfigurationUpdateWorkflow<
  Actor extends SsoConfigurationMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: SsoConfigurationUpdateWorkflowDependencies<Actor>;
  request: UpdateSsoInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateSsoInput(input.request);
  const usePostgresAuthoritativePersistence = assertSsoConfigurationPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistSsoConfigurationUpdateToPostgres:
      input.dependencies.persistSsoConfigurationUpdateToPostgres
  });
  const baselineSnapshot = input.baseSnapshot ??
    (await input.dependencies.loadState()).snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const configuration = buildSsoConfiguration(request);

  if (usePostgresAuthoritativePersistence) {
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "sso.updated",
        "enterprise",
        "sso",
        ssoConfigurationUpdatedAuditMetadata(configuration)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistSsoConfigurationUpdateToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          sso: configuration
        }
      });

    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          sso: input.baseSnapshot.sso,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        sso: configuration
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "sso.updated",
          "enterprise",
          "sso",
          ssoConfigurationUpdatedAuditMetadata(configuration)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
