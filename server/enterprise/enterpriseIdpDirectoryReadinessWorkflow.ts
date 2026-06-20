import type {
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseIdpDirectoryResult,
  IdentityProviderDirectoryAdapter,
  IdentityProviderDirectorySyncResult,
  IdpDirectoryUserRow,
  RunIdentityProviderDirectorySyncInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateHardenEnterpriseIdpDirectoryInput } from "./enterpriseIdentityAccessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface IdpDirectoryReadinessActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface IdpDirectoryReadinessDependencies<
  Actor extends IdpDirectoryReadinessActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseIdpDirectoryReadinessSummary: (
    snapshot: EnterpriseSnapshot
  ) => EnterpriseIdpDirectoryReadinessSummary;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: EnterpriseStateFile["auditLog"]
  ) => EnterpriseProcurementReadinessPacket;
  defaultIdpDirectoryHardeningUsers: (
    snapshot: EnterpriseSnapshot,
    request: HardenEnterpriseIdpDirectoryInput
  ) => IdpDirectoryUserRow[];
  identityProviderDirectoryAdapterFromName: (
    providerName: string
  ) => IdentityProviderDirectoryAdapter;
  loadState: () => Promise<EnterpriseStateFile>;
  runIdentityProviderDirectorySync: (
    request: RunIdentityProviderDirectorySyncInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<IdentityProviderDirectorySyncResult>;
}

function shouldUsePostgresAuthoritativeIdpDirectoryReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertIdpDirectoryReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
}): boolean {
  if (!shouldUsePostgresAuthoritativeIdpDirectoryReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative IdP directory readiness hardening requires a PostgreSQL-backed base snapshot."
    );
  }

  return true;
}

export async function runIdpDirectoryReadinessHardeningWorkflow<
  Actor extends IdpDirectoryReadinessActor
>(input: {
  actor: Actor;
  baseAuditLog?: EnterpriseStateFile["auditLog"];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: IdpDirectoryReadinessDependencies<Actor>;
  request: HardenEnterpriseIdpDirectoryInput;
}): Promise<HardenEnterpriseIdpDirectoryResult> {
  const request = validateHardenEnterpriseIdpDirectoryInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertIdpDirectoryReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot =
    input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  const providerName =
    request.providerName?.trim() || `${baselineSnapshot.sso.provider} SCIM`;
  const adapter =
    request.adapter ??
    input.dependencies.identityProviderDirectoryAdapterFromName(providerName);
  const users = input.dependencies.defaultIdpDirectoryHardeningUsers(
    baselineSnapshot,
    request
  );
  const dryRun = await input.dependencies.runIdentityProviderDirectorySync(
    {
      providerName,
      adapter,
      mode: "dry_run",
      users,
      deprovisionMissingUsers: false,
      trigger: "manual"
    },
    input.actor,
    baselineSnapshot
  );
  input.dependencies.assertTenantScoped(input.actor, dryRun.snapshot.tenant.id);
  const apply =
    dryRun.syncRun.status === "completed"
      ? await input.dependencies.runIdentityProviderDirectorySync(
          {
            providerName,
            adapter,
            mode: "apply",
            users,
            deprovisionMissingUsers: false,
            trigger: "manual"
          },
          input.actor,
          dryRun.snapshot
        )
      : undefined;
  const snapshot = apply?.snapshot ?? dryRun.snapshot;
  input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);
  const evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];

  if (!usePostgresAuthoritativePersistence) {
    const latestState = await input.dependencies.loadState();
    input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);
    evidenceAuditLog.splice(0, evidenceAuditLog.length, ...latestState.auditLog);
  }

  return {
    snapshot,
    idpDirectoryReadiness: input.dependencies.buildEnterpriseIdpDirectoryReadinessSummary(
      snapshot
    ),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      snapshot,
      evidenceAuditLog
    ),
    dryRun: dryRun.syncRun,
    applyRun: apply?.syncRun
  };
}
