import { describe, expect, it } from "vitest";
import { defaultResourceInput } from "./options";
import { evaluateGeneratedResourceGovernance } from "./resourceGovernance";

describe("evaluateGeneratedResourceGovernance", () => {
  it("clears normal classroom resources while preserving teacher review", () => {
    const governance = evaluateGeneratedResourceGovernance(defaultResourceInput, {
      checkedAt: "2026-06-14T00:00:00.000Z",
      evaluationId: "eval_test"
    });

    expect(governance.status).toBe("cleared");
    expect(governance.riskLevel).toBe("low");
    expect(governance.teacherReviewRequired).toBe(true);
    expect(governance.provenance.promptPolicyVersion).toBe(
      "digentra-resource-policy-2026-06"
    );
  });

  it("flags permission-sensitive source material requests", () => {
    const governance = evaluateGeneratedResourceGovernance({
      ...defaultResourceInput,
      topic: "Create questions from this textbook excerpt"
    });

    expect(governance.status).toBe("needs_review");
    expect(governance.riskLevel).toBe("medium");
    expect(governance.flags.map((flag) => flag.code)).toContain(
      "copyright.permission_review"
    );
  });

  it("blocks professional advice requests for school safety review", () => {
    const governance = evaluateGeneratedResourceGovernance({
      ...defaultResourceInput,
      topic: "Create medical advice dosage quiz for students"
    });

    expect(governance.status).toBe("blocked");
    expect(governance.riskLevel).toBe("high");
    expect(governance.flags.map((flag) => flag.code)).toContain(
      "professional_advice_scope"
    );
  });

  it("uses stable input fingerprints for equivalent topic casing and spacing", () => {
    const first = evaluateGeneratedResourceGovernance({
      ...defaultResourceInput,
      topic: " The Water Cycle "
    });
    const second = evaluateGeneratedResourceGovernance({
      ...defaultResourceInput,
      topic: "the water cycle"
    });

    expect(first.provenance.inputFingerprint).toBe(
      second.provenance.inputFingerprint
    );
  });
});
