import { API_BASE_URL } from "@/config/appConfig";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey
} from "./enterpriseApiRuntime";
import {
  parseEnterpriseJsonPayload,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { buildRunIdentityProviderDirectorySyncJobRequestBody } from "./enterpriseIdpDirectoryRequest";
import {
  normalizeIdentityProviderDirectoryEventRetryPayload,
  normalizeIdentityProviderDirectorySyncJobRunPayload,
  normalizeIdentityProviderDirectorySyncPayload
} from "./enterpriseIdpDirectoryResponses";
import { runLocalIdentityProviderDirectorySync } from "./enterpriseLocalIdpDirectorySync";
import { runLocalIdentityProviderDirectoryEventRetry } from "./enterpriseLocalIdpDirectoryEventRetry";
import { runLocalIdentityProviderDirectorySyncJobUpsert } from "./enterpriseLocalIdpDirectorySyncJobUpsert";
import { runLocalIdentityProviderDirectorySyncJob } from "./enterpriseLocalIdpDirectorySyncJobs";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalRosterImport } from "./enterpriseLocalRosterImport";
import { runLocalRosterImportIssueUpdate } from "./enterpriseLocalRosterImportIssueUpdate";
import { runLocalRosterSyncJob } from "./enterpriseLocalRosterSyncJob";
import { runLocalRosterSyncJobUpsert } from "./enterpriseLocalRosterSyncJobUpsert";
import { buildUpdateRosterImportIssueRequestBody } from "./enterpriseOperationalStatusRequest";
import {
  normalizeRosterImportPayload,
  normalizeRosterSyncJobRunPayload
} from "./enterpriseRosterResponses";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventRetryResult,
  IdentityProviderDirectorySyncJobRunResult,
  IdentityProviderDirectorySyncResult,
  RosterImportResult,
  RosterSyncJobRunResult,
  RunIdentityProviderDirectorySyncInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunRosterImportInput,
  RunRosterSyncJobInput,
  RetryIdentityProviderDirectoryEventInput,
  UpdateRosterImportIssueInput,
  UpsertIdentityProviderDirectorySyncJobInput,
  UpsertRosterSyncJobInput
} from "./types";

export async function runEnterpriseIdentityProviderDirectorySync(
  input: RunIdentityProviderDirectorySyncInput
): Promise<IdentityProviderDirectorySyncResult> {
  if (!API_BASE_URL) {
    const result = runLocalIdentityProviderDirectorySync({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return { snapshot: result.snapshot, syncRun: result.syncRun };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/idp-directory-sync`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("idp-directory-sync")
    },
    body: JSON.stringify(input)
  });
  const payload = await parseEnterpriseJsonPayload(response);

  return normalizeIdentityProviderDirectorySyncPayload({
    payload,
    responseOk: response.ok,
    responseStatus: response.status
  });
}

export async function upsertEnterpriseIdentityProviderDirectorySyncJob(
  input: UpsertIdentityProviderDirectorySyncJobInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalIdentityProviderDirectorySyncJobUpsert({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/idp-directory-sync/jobs`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("idp-directory-sync-job")
    },
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function runEnterpriseIdentityProviderDirectorySyncJob(
  input: RunIdentityProviderDirectorySyncJobInput
): Promise<IdentityProviderDirectorySyncJobRunResult> {
  if (!API_BASE_URL) {
    const result = runLocalIdentityProviderDirectorySyncJob({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      syncRun: result.syncRun,
      job: result.job,
      event: result.event
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/security/idp-directory-sync/jobs/${encodeURIComponent(input.jobId)}/run`,
    {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("idp-directory-sync-job-run")
      },
      body: JSON.stringify(buildRunIdentityProviderDirectorySyncJobRequestBody(input))
    }
  );
  const payload = await parseEnterpriseJsonPayload(response);

  return normalizeIdentityProviderDirectorySyncJobRunPayload({
    payload,
    responseOk: response.ok,
    responseStatus: response.status
  });
}

export async function retryEnterpriseIdentityProviderDirectoryEvent(
  input: RetryIdentityProviderDirectoryEventInput
): Promise<IdentityProviderDirectoryEventRetryResult> {
  if (!API_BASE_URL) {
    const result = runLocalIdentityProviderDirectoryEventRetry({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      event: result.event,
      syncRun: result.syncRun,
      job: result.job
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/security/idp-directory-sync/events/${encodeURIComponent(input.eventId)}/retry`,
    {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("idp-directory-event-retry")
      }
    }
  );
  const payload = await parseEnterpriseJsonPayload(response);

  return normalizeIdentityProviderDirectoryEventRetryPayload({
    payload,
    responseOk: response.ok,
    responseStatus: response.status
  });
}

export async function runEnterpriseRosterImport(
  input: RunRosterImportInput
): Promise<RosterImportResult> {
  if (!API_BASE_URL) {
    const result = runLocalRosterImport({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      importRun: result.importRun
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/roster/imports`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });
  const payload = await parseEnterpriseJsonPayload(response);

  return normalizeRosterImportPayload({
    payload,
    responseOk: response.ok,
    responseStatus: response.status
  });
}

export async function upsertEnterpriseRosterSyncJob(
  input: UpsertRosterSyncJobInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalRosterSyncJobUpsert({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/roster/sync-jobs`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("roster-sync-job")
    },
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function runEnterpriseRosterSyncJob(
  input: RunRosterSyncJobInput
): Promise<RosterSyncJobRunResult> {
  if (!API_BASE_URL) {
    const result = runLocalRosterSyncJob({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      syncRun: result.syncRun,
      importRun: result.importRun
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/roster/sync-jobs/${input.jobId}/run`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("roster-sync-job-run")
    }
  });
  const payload = await parseEnterpriseJsonPayload(response);

  return normalizeRosterSyncJobRunPayload({
    payload,
    responseOk: response.ok,
    responseStatus: response.status
  });
}

export async function updateEnterpriseRosterImportIssue(
  input: UpdateRosterImportIssueInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalRosterImportIssueUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/roster/import-issues/${input.id}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateRosterImportIssueRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}
