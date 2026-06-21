import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  sanitizeIdentityProviderDirectorySyncJobForClientState,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectoryEventRetryResult,
  IdentityProviderDirectorySyncJobRunResult,
  IdentityProviderDirectorySyncResult,
  IdentityProviderDirectorySyncRun
} from "./types";

interface NormalizeIdentityProviderDirectoryPayloadInput {
  payload: unknown;
  responseOk: boolean;
  responseStatus: number;
}

type IdpDirectoryPayload = {
  success?: unknown;
  snapshot?: unknown;
  syncRun?: unknown;
  job?: unknown;
  event?: unknown;
  error?: unknown;
};

function isIdpDirectoryPayload(payload: unknown): payload is IdpDirectoryPayload {
  return typeof payload === "object" && payload !== null;
}

function payloadErrorMessage(payload: unknown, fallback: string): string {
  return isIdpDirectoryPayload(payload) && typeof payload.error === "string"
    ? payload.error
    : fallback;
}

function assertIdpDirectoryPayload(
  input: NormalizeIdentityProviderDirectoryPayloadInput,
  requiredKeys: (keyof IdpDirectoryPayload)[],
  fallback: string
): IdpDirectoryPayload {
  const { payload, responseOk } = input;
  const hasRequiredKeys =
    isIdpDirectoryPayload(payload) &&
    payload.success === true &&
    requiredKeys.every((key) => Boolean(payload[key]));

  if (!responseOk || !hasRequiredKeys) {
    throw new EnterpriseApiError(payloadErrorMessage(payload, fallback));
  }

  return payload;
}

function safeDirectorySyncJob(value: unknown): IdentityProviderDirectorySyncJob | undefined {
  return value
    ? sanitizeIdentityProviderDirectorySyncJobForClientState(value as IdentityProviderDirectorySyncJob)
    : undefined;
}

export function normalizeIdentityProviderDirectorySyncPayload(
  input: NormalizeIdentityProviderDirectoryPayloadInput
): IdentityProviderDirectorySyncResult {
  const payload = assertIdpDirectoryPayload(
    input,
    ["snapshot", "syncRun"],
    `IdP directory sync failed with status ${input.responseStatus}.`
  );

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    syncRun: payload.syncRun as IdentityProviderDirectorySyncRun
  };
}

export function normalizeIdentityProviderDirectorySyncJobRunPayload(
  input: NormalizeIdentityProviderDirectoryPayloadInput
): IdentityProviderDirectorySyncJobRunResult {
  const payload = assertIdpDirectoryPayload(
    input,
    ["snapshot", "syncRun", "job"],
    `IdP directory sync job failed with status ${input.responseStatus}.`
  );

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    syncRun: payload.syncRun as IdentityProviderDirectorySyncRun,
    job: safeDirectorySyncJob(payload.job) as IdentityProviderDirectorySyncJobRunResult["job"],
    event: payload.event as IdentityProviderDirectorySyncJobRunResult["event"]
  };
}

export function normalizeIdentityProviderDirectoryEventRetryPayload(
  input: NormalizeIdentityProviderDirectoryPayloadInput
): IdentityProviderDirectoryEventRetryResult {
  const payload = assertIdpDirectoryPayload(
    input,
    ["snapshot", "event"],
    `IdP directory event retry failed with status ${input.responseStatus}.`
  );

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    event: payload.event as IdentityProviderDirectoryEventRetryResult["event"],
    syncRun: payload.syncRun as IdentityProviderDirectoryEventRetryResult["syncRun"],
    job: safeDirectorySyncJob(payload.job) as IdentityProviderDirectoryEventRetryResult["job"]
  };
}
