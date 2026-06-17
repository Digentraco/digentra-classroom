import type {
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput
} from "./types";

export type SyncAssignmentToLmsRequestBody = Pick<
  SyncAssignmentToLmsInput,
  "integrationId"
>;
export type RetryLmsSyncRunRequestBody = Pick<RetryLmsSyncRunInput, "integrationId">;

export function buildSyncAssignmentToLmsRequestBody(
  input: SyncAssignmentToLmsInput
): SyncAssignmentToLmsRequestBody {
  return {
    integrationId: input.integrationId
  };
}

export function buildRetryLmsSyncRunRequestBody(
  input: RetryLmsSyncRunInput
): RetryLmsSyncRunRequestBody {
  return {
    integrationId: input.integrationId
  };
}
