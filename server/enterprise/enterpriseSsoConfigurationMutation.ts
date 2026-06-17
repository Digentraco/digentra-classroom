import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  SsoConfiguration,
  UpdateSsoInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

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

export async function runSsoConfigurationUpdateWorkflow<
  Actor extends SsoConfigurationMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: SsoConfigurationUpdateWorkflowDependencies<Actor>;
  request: UpdateSsoInput;
}): Promise<EnterpriseSnapshot> {
  const configuration = buildSsoConfiguration(input.request);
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
