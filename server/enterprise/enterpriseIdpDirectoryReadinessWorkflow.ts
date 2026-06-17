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

export interface IdpDirectoryReadinessActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface IdpDirectoryReadinessDependencies<
  Actor extends IdpDirectoryReadinessActor
> {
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

export async function runIdpDirectoryReadinessHardeningWorkflow<
  Actor extends IdpDirectoryReadinessActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: IdpDirectoryReadinessDependencies<Actor>;
  request: HardenEnterpriseIdpDirectoryInput;
}): Promise<HardenEnterpriseIdpDirectoryResult> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const providerName =
    input.request.providerName?.trim() || `${baselineSnapshot.sso.provider} SCIM`;
  const adapter =
    input.request.adapter ??
    input.dependencies.identityProviderDirectoryAdapterFromName(providerName);
  const users = input.dependencies.defaultIdpDirectoryHardeningUsers(
    baselineSnapshot,
    input.request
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
  const latestState = await input.dependencies.loadState();

  return {
    snapshot,
    idpDirectoryReadiness: input.dependencies.buildEnterpriseIdpDirectoryReadinessSummary(
      snapshot
    ),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      snapshot,
      latestState.auditLog
    ),
    dryRun: dryRun.syncRun,
    applyRun: apply?.syncRun
  };
}
