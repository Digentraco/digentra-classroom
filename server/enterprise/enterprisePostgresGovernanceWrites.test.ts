import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { buildGovernanceMirrorSummary } from "./enterprisePostgresGovernanceWrites";

describe("buildGovernanceMirrorSummary", () => {
  it("summarizes governance and operations records mirrored to PostgreSQL", () => {
    const snapshot = {
      aiSafetyEvaluations: [{ id: "eval_001" }, { id: "eval_002" }],
      integrations: [{ id: "lms_google" }],
      policyDecisions: [
        { id: "policy_decision_001" },
        { id: "policy_decision_002" },
        { id: "policy_decision_003" }
      ]
    } as unknown as EnterpriseSnapshot;

    expect(buildGovernanceMirrorSummary(snapshot)).toEqual({
      aiSafetyEvaluations: 2,
      integrations: 1,
      policyDecisions: 3
    });
  });
});
