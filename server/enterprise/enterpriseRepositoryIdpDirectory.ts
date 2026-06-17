import type { EnterpriseActor } from "./enterpriseActor";
import type {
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
  resolveOrganizationUnitId,
  sanitizeIdentityProviderDirectorySyncJob
} from "./enterpriseSnapshotScope";
import {
  maybeMirrorEnterpriseOperationalResultToPostgres,
  maybeMirrorEnterpriseOperationalSnapshotToPostgres
} from "./enterprisePostgresOperationalRecords";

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
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function upsertIdentityProviderDirectorySyncJob(
  input: UpsertIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runIdentityProviderDirectorySyncJobUpsertWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      hashWebhookSecret,
      identityProviderDirectoryAdapterFromName,
      loadState,
      nextRosterSyncRunAt,
      updateState,
      webhookSecretPreview
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function runIdentityProviderDirectorySyncJob(
  input: RunIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const result = await runIdentityProviderDirectorySyncJobWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync,
      sanitizeIdentityProviderDirectorySyncJob,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function runIdentityProviderDirectoryWebhook(
  input: RunIdentityProviderDirectoryWebhookInput
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  const result = await runIdentityProviderDirectoryWebhookWorkflow({
    dependencies: {
      createAuditLogEntry,
      loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync,
      sanitizeIdentityProviderDirectorySyncJob,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function retryIdentityProviderDirectoryEvent(
  input: RetryIdentityProviderDirectoryEventInput,
  actor: EnterpriseActor
): Promise<IdentityProviderDirectoryEventRetryResult> {
  const result = await runIdentityProviderDirectoryEventRetryWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      nextRosterSyncRunAt,
      runIdentityProviderDirectorySync,
      sanitizeIdentityProviderDirectorySyncJob,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}
