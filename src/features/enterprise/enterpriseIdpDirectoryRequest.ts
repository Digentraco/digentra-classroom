import type { RunIdentityProviderDirectorySyncJobInput } from "./types";

export type RunIdentityProviderDirectorySyncJobRequestBody = Omit<
  RunIdentityProviderDirectorySyncJobInput,
  "jobId"
>;

export function buildRunIdentityProviderDirectorySyncJobRequestBody(
  input: RunIdentityProviderDirectorySyncJobInput
): RunIdentityProviderDirectorySyncJobRequestBody {
  return {
    trigger: input.trigger
  };
}
