import type { DeprovisionEnterpriseUserInput } from "./types";

export type DeprovisionEnterpriseUserRequestBody = Omit<
  DeprovisionEnterpriseUserInput,
  "userId"
>;

export function buildDeprovisionEnterpriseUserRequestBody(
  input: DeprovisionEnterpriseUserInput
): DeprovisionEnterpriseUserRequestBody {
  return {
    userType: input.userType,
    reason: input.reason
  };
}
