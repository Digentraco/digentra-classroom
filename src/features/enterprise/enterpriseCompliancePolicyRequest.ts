import { normalizePolicyOrganizationUnitIds } from "./enterpriseLocalCompliancePolicyRuleUpdate";
import type { UpdateCompliancePolicyRuleInput } from "./types";

export type UpdateCompliancePolicyRuleRequestBody = Omit<
  UpdateCompliancePolicyRuleInput,
  "id"
>;

export function buildUpdateCompliancePolicyRuleRequestBody(
  input: UpdateCompliancePolicyRuleInput
): UpdateCompliancePolicyRuleRequestBody {
  return {
    status: input.status,
    effect: input.effect,
    severity: input.severity,
    organizationUnitIds: normalizePolicyOrganizationUnitIds(input.organizationUnitIds)
  };
}
