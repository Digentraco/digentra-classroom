import { EnterpriseApiError } from "./enterpriseApiErrors";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import type {
  EnterpriseSnapshot,
  RosterImportResult,
  RosterSyncJobRunResult
} from "./types";

interface NormalizeRosterPayloadInput {
  payload: unknown;
  responseOk: boolean;
  responseStatus: number;
}

type RosterPayload = {
  success?: unknown;
  snapshot?: unknown;
  importRun?: unknown;
  syncRun?: unknown;
  error?: unknown;
};

function isRosterPayload(payload: unknown): payload is RosterPayload {
  return typeof payload === "object" && payload !== null;
}

function rosterPayloadErrorMessage(payload: unknown, fallback: string): string {
  return isRosterPayload(payload) && typeof payload.error === "string"
    ? payload.error
    : fallback;
}

function assertRosterPayload(
  input: NormalizeRosterPayloadInput,
  requiredKeys: (keyof RosterPayload)[],
  fallback: string
): RosterPayload {
  const { payload, responseOk } = input;
  const hasRequiredKeys =
    isRosterPayload(payload) &&
    payload.success === true &&
    requiredKeys.every((key) => Boolean(payload[key]));

  if (!responseOk || !hasRequiredKeys) {
    throw new EnterpriseApiError(rosterPayloadErrorMessage(payload, fallback));
  }

  return payload;
}

export function normalizeRosterImportPayload(
  input: NormalizeRosterPayloadInput
): RosterImportResult {
  const payload = assertRosterPayload(
    input,
    ["snapshot", "importRun"],
    `Roster import failed with status ${input.responseStatus}.`
  );

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    importRun: payload.importRun as RosterImportResult["importRun"]
  };
}

export function normalizeRosterSyncJobRunPayload(
  input: NormalizeRosterPayloadInput
): RosterSyncJobRunResult {
  const payload = assertRosterPayload(
    input,
    ["snapshot", "syncRun", "importRun"],
    `Roster sync failed with status ${input.responseStatus}.`
  );

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    syncRun: payload.syncRun as RosterSyncJobRunResult["syncRun"],
    importRun: payload.importRun as RosterSyncJobRunResult["importRun"]
  };
}
