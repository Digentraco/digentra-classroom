import { describe, expect, it } from "vitest";
import {
  buildUpdateAdminNotificationRequestBody,
  buildUpdateApprovalStatusRequestBody,
  buildUpdateCustomerSuccessMilestoneRequestBody,
  buildUpdateDataSubjectRequestBody,
  buildUpdateRosterImportIssueRequestBody
} from "./enterpriseOperationalStatusRequest";

describe("enterprise operational status request", () => {
  it("builds data subject request body without duplicating request id", () => {
    const body = buildUpdateDataSubjectRequestBody({
      id: "dsr_001",
      status: "fulfilled"
    });

    expect(body).toEqual({
      status: "fulfilled"
    });
    expect("id" in body).toBe(false);
  });

  it("builds roster import issue body without duplicating issue id", () => {
    const body = buildUpdateRosterImportIssueRequestBody({
      id: "roster_issue_001",
      status: "resolved",
      resolutionNote: "Corrected duplicate SIS row."
    });

    expect(body).toEqual({
      status: "resolved",
      resolutionNote: "Corrected duplicate SIS row."
    });
    expect("id" in body).toBe(false);
  });

  it("builds admin notification body without duplicating notification id", () => {
    const body = buildUpdateAdminNotificationRequestBody({
      id: "notification_001",
      status: "resolved"
    });

    expect(body).toEqual({
      status: "resolved"
    });
    expect("id" in body).toBe(false);
  });

  it("builds customer success milestone body without duplicating milestone id", () => {
    const body = buildUpdateCustomerSuccessMilestoneRequestBody({
      id: "milestone_001",
      status: "completed",
      note: "Executive sponsor approved rollout."
    });

    expect(body).toEqual({
      status: "completed",
      note: "Executive sponsor approved rollout."
    });
    expect("id" in body).toBe(false);
  });

  it("builds approval status body from route id scoped input", () => {
    expect(buildUpdateApprovalStatusRequestBody("approved")).toEqual({
      status: "approved"
    });
  });
});
