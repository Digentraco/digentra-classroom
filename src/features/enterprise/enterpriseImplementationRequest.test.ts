import { describe, expect, it } from "vitest";
import {
  buildActivateTenantLaunchRequestBody,
  buildUpdateImplementationChecklistItemRequestBody,
  buildUpdateLaunchWorkOrderRequestBody
} from "./enterpriseImplementationRequest";

describe("enterprise implementation request", () => {
  it("coerces launch activation acknowledgement to a boolean", () => {
    expect(buildActivateTenantLaunchRequestBody()).toEqual({
      acknowledgeWarnings: false
    });
    expect(
      buildActivateTenantLaunchRequestBody({
        acknowledgeWarnings: true
      })
    ).toEqual({
      acknowledgeWarnings: true
    });
  });

  it("builds checklist item body without duplicating checklist id", () => {
    const body = buildUpdateImplementationChecklistItemRequestBody({
      id: "launch_checklist_billing",
      status: "blocked",
      blockerNote: "Waiting on procurement approval."
    });

    expect(body).toEqual({
      status: "blocked",
      blockerNote: "Waiting on procurement approval."
    });
    expect("id" in body).toBe(false);
  });

  it("builds launch work order body without duplicating work order id", () => {
    const body = buildUpdateLaunchWorkOrderRequestBody({
      id: "launch_work_order_001",
      status: "in_progress",
      priority: "urgent",
      ownerUserId: "user_ops",
      ownerName: "Ops Lead",
      dueAt: "2026-07-01T00:00:00.000Z",
      note: "Escalated for launch readiness."
    });

    expect(body).toEqual({
      status: "in_progress",
      priority: "urgent",
      ownerUserId: "user_ops",
      ownerName: "Ops Lead",
      dueAt: "2026-07-01T00:00:00.000Z",
      note: "Escalated for launch readiness."
    });
    expect("id" in body).toBe(false);
  });
});
