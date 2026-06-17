import { describe, expect, it } from "vitest";
import {
  buildUpdateTemplateGovernanceRequestBody,
  buildUseTemplateRequestBody
} from "./enterpriseTemplateGovernanceRequest";

describe("enterprise template governance request", () => {
  it("builds template use body without duplicating template id", () => {
    const body = buildUseTemplateRequestBody({
      id: "template_001",
      useContext: "assignment"
    });

    expect(body).toEqual({
      useContext: "assignment"
    });
    expect("id" in body).toBe(false);
  });

  it("builds template governance body without duplicating template id", () => {
    const body = buildUpdateTemplateGovernanceRequestBody({
      id: "template_001",
      visibility: "district",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      organizationUnitId: "district_001",
      governanceNote: "Approved for district science rollout.",
      tags: ["science", "grade-4"],
      reviewDueAt: "2026-07-01T00:00:00.000Z"
    });

    expect(body).toEqual({
      visibility: "district",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      organizationUnitId: "district_001",
      governanceNote: "Approved for district science rollout.",
      tags: ["science", "grade-4"],
      reviewDueAt: "2026-07-01T00:00:00.000Z"
    });
    expect("id" in body).toBe(false);
  });
});
