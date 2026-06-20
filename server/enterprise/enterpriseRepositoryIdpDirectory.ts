import type { EnterpriseActor } from "./enterpriseActor";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventRetryResult,
  IdentityProviderDirectorySyncJobRunResult,
  IdentityProviderDirectorySyncResult,
  RetryIdentityProviderDirectoryEventInput,
  RunIdentityProviderDirectorySyncInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunIdentityProviderDirectoryWebhookInput,
  UpsertIdentityProviderDirectorySyncJobInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  normalizeIdentityProviderDirectoryUsers,
  runIdentityProviderDirectorySyncJobUpsertWorkflow
} from "./enterpriseIdpDirectoryEvents";
import {
  runIdentityProviderDirectoryEventRetryWorkflow,
  runIdentityProviderDirectorySyncJobWorkflow,
  runIdentityProviderDirectoryWebhookWorkflow
} from "./enterpriseIdpDirectoryEventProcessing";
import {
  runIdentityProviderDirectorySyncWorkflow
} from "./enterpriseIdpDirectorySyncPreparation";
import {
  hashWebhookSecret,
  identityProviderDirectoryAdapterFromName,
  webhookSecretPreview
} from "./enterpriseIdpDirectoryAdapter";
import { nextRosterSyncRunAt } from "./enterpriseRosterImport";
import {
  assertStaffSeatCapacity,
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import {
  resolveOrganizationUnitId,
  sanitizeIdentityProviderDirectorySyncJob
} from "./enterpriseSnapshotScope";
import {
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function shouldUsePostgresAuthoritativeIdpDirectorySyncWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function requirePostgresAuthoritativeBaseSnapshot(
  baseSnapshot: EnterpriseSnapshot | undefined,
  operation: string
): EnterpriseSnapshot {
  if (!shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    throw new EnterpriseRepositoryError(
      500,
      "PostgreSQL-authoritative IdP directory state adapter cannot run outside production/Postgres mode."
    );
  }

  if (!baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${operation} requires a PostgreSQL-backed base snapshot.`
    );
  }

  return baseSnapshot;
}

function createPostgresAuthoritativeOperationalStateAdapter(
  baseSnapshot: EnterpriseSnapshot
): {
  getSnapshot: () => EnterpriseSnapshot;
  loadState: () => Promise<EnterpriseStateFile>;
  replaceSnapshot: (snapshot: EnterpriseSnapshot) => void;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
} {
  let state: EnterpriseStateFile = {
    auditLog: [],
    schemaVersion: 1,
    snapshot: baseSnapshot,
    updatedAt: new Date().toISOString()
  };

  return {
    getSnapshot: () => state.snapshot,
    loadState: async () => state,
    replaceSnapshot: (snapshot) => {
      state = {
        ...state,
        snapshot
      };
    },
    updateState: async (mutator) => {
      const previousAuditIds = new Set(state.auditLog.map((entry) => entry.id));
      const nextState = mutator(state);
      const newAuditLog = nextState.auditLog.filter(
        (entry) => !previousAuditIds.has(entry.id)
      );
      state = nextState;
      await mirrorEnterpriseOperationalStateToPostgres(
        state.snapshot,
        newAuditLog
      );

      return state;
    }
  };
}

async function persistIdpDirectoryOperationalMutationToPostgres(input: {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}): Promise<EnterpriseSnapshot> {
  await mirrorEnterpriseOperationalStateToPostgres(input.snapshot, input.auditLog);
  return input.snapshot;
}

export async function runIdentityProviderDirectorySync(
  input: RunIdentityProviderDirectorySyncInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<IdentityProviderDirectorySyncResult> {
  const result = await runIdentityProviderDirectorySyncWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertStaffSeatCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      identityProviderDirectoryAdapterFromName,
      loadState,
      normalizeIdentityProviderDirectoryUsers,
      persistIdentityProviderDirectorySyncToPostgres:
        persistIdpDirectoryOperationalMutationToPostgres,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function upsertIdentityProviderDirectorySyncJob(
  input: UpsertIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const postgresState = shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()
    ? createPostgresAuthoritativeOperationalStateAdapter(
        requirePostgresAuthoritativeBaseSnapshot(
          baseSnapshot,
          "IdP directory sync job upsert"
        )
      )
    : undefined;
  const snapshot = await runIdentityProviderDirectorySyncJobUpsertWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      hashWebhookSecret,
      identityProviderDirectoryAdapterFromName,
      loadState: postgresState?.loadState ?? loadState,
      nextRosterSyncRunAt,
      updateState: postgresState?.updateState ?? updateState,
      webhookSecretPreview
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function runIdentityProviderDirectorySyncJob(
  input: RunIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const postgresState = shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()
    ? createPostgresAuthoritativeOperationalStateAdapter(
        requirePostgresAuthoritativeBaseSnapshot(
          baseSnapshot,
          "IdP directory sync job run"
        )
      )
    : undefined;
  const result = await runIdentityProviderDirectorySyncJobWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState: postgresState?.loadState ?? loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync: async (request, syncActor) => {
        const syncResult = await runIdentityProviderDirectorySync(
          request,
          syncActor,
          postgresState?.getSnapshot()
        );
        postgresState?.replaceSnapshot(syncResult.snapshot);

        return syncResult;
      },
      sanitizeIdentityProviderDirectorySyncJob,
      updateState: postgresState?.updateState ?? updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function runIdentityProviderDirectoryWebhook(
  input: RunIdentityProviderDirectoryWebhookInput,
  baseSnapshot?: EnterpriseSnapshot
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const postgresState = shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()
    ? createPostgresAuthoritativeOperationalStateAdapter(
        requirePostgresAuthoritativeBaseSnapshot(
          baseSnapshot,
          "IdP directory webhook processing"
        )
      )
    : undefined;
  const result = await runIdentityProviderDirectoryWebhookWorkflow({
    dependencies: {
      createAuditLogEntry,
      loadState: postgresState?.loadState ?? loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync: async (request, syncActor) => {
        const syncResult = await runIdentityProviderDirectorySync(
          request,
          syncActor,
          postgresState?.getSnapshot()
        );
        postgresState?.replaceSnapshot(syncResult.snapshot);

        return syncResult;
      },
      sanitizeIdentityProviderDirectorySyncJob,
      updateState: postgresState?.updateState ?? updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function retryIdentityProviderDirectoryEvent(
  input: RetryIdentityProviderDirectoryEventInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<IdentityProviderDirectoryEventRetryResult> {
  const postgresState = shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()
    ? createPostgresAuthoritativeOperationalStateAdapter(
        requirePostgresAuthoritativeBaseSnapshot(
          baseSnapshot,
          "IdP directory event retry"
        )
      )
    : undefined;
  const result = await runIdentityProviderDirectoryEventRetryWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState: postgresState?.loadState ?? loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync: async (request, syncActor) => {
        const syncResult = await runIdentityProviderDirectorySync(
          request,
          syncActor,
          postgresState?.getSnapshot()
        );
        postgresState?.replaceSnapshot(syncResult.snapshot);

        return syncResult;
      },
      sanitizeIdentityProviderDirectorySyncJob,
      updateState: postgresState?.updateState ?? updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeIdpDirectorySyncWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}
