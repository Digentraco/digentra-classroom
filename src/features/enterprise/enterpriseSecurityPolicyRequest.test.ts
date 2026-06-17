import { describe, expect, it } from "vitest";
import { buildUpdateTenantSecurityPolicyRequestBody } from "./enterpriseSecurityPolicyRequest";

describe("enterprise security policy request", () => {
  it("normalizes allowed email domains before sending policy updates", () => {
    const body = buildUpdateTenantSecurityPolicyRequestBody({
      allowedEmailDomains: [" @School.edu ", "school.edu", "DISTRICT.org"],
      requireApprovalBeforeSharing: true,
      allowStudentSelfAccess: false,
      defaultTemplateVisibility: "school",
      dataRetentionDays: 365,
      legalHoldEnabled: true,
      legalHoldReason: "Contract review"
    });

    expect(body).toEqual({
      allowedEmailDomains: ["school.edu", "district.org"],
      requireApprovalBeforeSharing: true,
      allowStudentSelfAccess: false,
      defaultTemplateVisibility: "school",
      dataRetentionDays: 365,
      legalHoldEnabled: true,
      legalHoldReason: "Contract review"
    });
  });
});
