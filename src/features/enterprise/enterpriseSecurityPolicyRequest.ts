import { normalizeAllowedEmailDomains } from "./enterpriseLocalTenantSecurityPolicyUpdate";
import type { UpdateTenantSecurityInput } from "./types";

export type UpdateTenantSecurityPolicyRequestBody = UpdateTenantSecurityInput;

export function buildUpdateTenantSecurityPolicyRequestBody(
  input: UpdateTenantSecurityInput
): UpdateTenantSecurityPolicyRequestBody {
  return {
    ...input,
    allowedEmailDomains: normalizeAllowedEmailDomains(input.allowedEmailDomains)
  };
}
