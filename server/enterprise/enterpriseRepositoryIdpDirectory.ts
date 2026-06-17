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

export async function runIdentityProviderDirectorySync(
  input: RunIdentityProviderDirectorySyncInput,
  actor: EnterpriseActor
): Promise<IdentityProviderDirectorySyncResult> {
  return runIdentityProviderDirectorySyncWorkflow({
    actor,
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
}

export async function upsertIdentityProviderDirectorySyncJob(
  input: UpsertIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runIdentityProviderDirectorySyncJobUpsertWorkflow({
    actor,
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
}

export async function runIdentityProviderDirectorySyncJob(
  input: RunIdentityProviderDirectorySyncJobInput,
  actor: EnterpriseActor
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  return runIdentityProviderDirectorySyncJobWorkflow({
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
}

export async function runIdentityProviderDirectoryWebhook(
  input: RunIdentityProviderDirectoryWebhookInput
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  return runIdentityProviderDirectoryWebhookWorkflow({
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
}

export async function retryIdentityProviderDirectoryEvent(
  input: RetryIdentityProviderDirectoryEventInput,
  actor: EnterpriseActor
): Promise<IdentityProviderDirectoryEventRetryResult> {
  return runIdentityProviderDirectoryEventRetryWorkflow({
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
}
