import { describe, expect, it } from "vitest";
import { buildDeprovisionEnterpriseUserRequestBody } from "./enterpriseUserDeprovisioningRequest";

describe("enterprise user deprovisioning request", () => {
  it("builds the route-scoped deprovision body without duplicating user id", () => {
    const body = buildDeprovisionEnterpriseUserRequestBody({
      userId: "teacher_001",
      userType: "teacher",
      reason: "School transfer"
    });

    expect(body).toEqual({
      userType: "teacher",
      reason: "School transfer"
    });
    expect("userId" in body).toBe(false);
  });
});
