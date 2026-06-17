import { normalizePolicyOrganizationUnitIds } from "./enterpriseLocalCompliancePolicyRuleUpdate";
import type { UpdateCompliancePolicyRuleInput } from "./types";

export type UpdateCompliancePolicyRuleRequestBody = Omit<
  UpdateCompliancePolicyRuleInput,
  "id"
>;

export function buildUpdateCompliancePolicyRuleRequestBody(
  input: UpdateCompliancePolicyRuleInput
): UpdateCompliancePolicyRuleRequestBody {
  const body: UpdateCompliancePolicyRuleRequestBody = {
    status: input.status,
    effect: input.effect,
    severity: input.severity,
    organizationUnitIds: normalizePolicyOrganizationUnitIds(input.organizationUnitIds)
  };

  if (input.approvalStatus) {
    body.approvalStatus = input.approvalStatus;
  }

  const effectiveAt = input.effectiveAt?.trim();
  if (effectiveAt) {
    body.effectiveAt = effectiveAt;
  }

  const changeSummary = input.changeSummary?.trim();
  if (changeSummary) {
    body.changeSummary = changeSummary;
  }

  if (input.rollbackVersion) {
    body.rollbackVersion = input.rollbackVersion;
  }

  return body;
}
