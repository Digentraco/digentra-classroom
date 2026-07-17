import { describe, expect, it } from "vitest";
import {
  booleanValue,
  enterpriseInvitationAcceptanceCodeRegex,
  enterpriseInvitationRoleValues
} from "./index";

describe("shared Worker contracts port", () => {
  it("publishes the fail-closed boolean helper and canonical invitation contracts", () => {
    expect(booleanValue("true", false)).toBe(false);
    expect(booleanValue(false, true)).toBe(false);
    expect(enterpriseInvitationAcceptanceCodeRegex.test("A".repeat(32))).toBe(true);
    expect(enterpriseInvitationAcceptanceCodeRegex.test("a".repeat(32))).toBe(false);
    expect(enterpriseInvitationRoleValues).toEqual([
      "school_admin",
      "curriculum_lead",
      "teacher",
      "reviewer"
    ]);
  });
});
