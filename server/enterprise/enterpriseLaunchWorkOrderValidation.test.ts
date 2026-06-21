import { describe, expect, it } from "vitest";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpdateLaunchWorkOrderInput } from "./enterpriseLaunchWorkOrderValidation";

describe("enterprise launch work-order validation", () => {
  it("normalizes actionable launch work-order updates", () => {
    expect(
      validateUpdateLaunchWorkOrderInput({
        dueAt: " 2026-07-01T00:00:00.000Z ",
        id: " launch_work_order_001 ",
        note: " Evidence attached. ",
        priority: "urgent"
      })
    ).toEqual({
      dueAt: "2026-07-01T00:00:00.000Z",
      id: "launch_work_order_001",
      note: "Evidence attached.",
      priority: "urgent"
    });
  });

  it("rejects no-op launch work-order updates before state access", () => {
    for (const input of [
      { id: "launch_work_order_001" },
      { id: "launch_work_order_001", note: "Reviewed without a state change." },
      { id: "launch_work_order_001", ownerName: "Named but no user id" }
    ]) {
      expect(() => validateUpdateLaunchWorkOrderInput(input)).toThrow(
        EnterpriseRepositoryError
      );
      expect(() => validateUpdateLaunchWorkOrderInput(input)).toThrow(
        "Launch work-order updates require status, priority, owner, or due date change."
      );
    }
  });
});
