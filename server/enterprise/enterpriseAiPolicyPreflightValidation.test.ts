import { describe, expect, it } from "vitest";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateAiGenerationPolicyPreflightResourceInput } from "./enterpriseAiPolicyPreflightValidation";

function validResourceInput(overrides: Record<string, unknown> = {}) {
  return {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "medium",
    gradeLevel: " 6 ",
    includeAnswerKey: true,
    questionCount: 8,
    resourceType: "worksheet",
    subject: "science",
    topic: " Ecosystem energy transfer ",
    visualStyle: "clean",
    ...overrides
  };
}

describe("enterprise AI policy preflight validation", () => {
  it("normalizes canonical resource generation inputs before policy evaluation", () => {
    expect(
      validateAiGenerationPolicyPreflightResourceInput(validResourceInput())
    ).toEqual({
      colorMode: "color",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "6",
      includeAnswerKey: true,
      questionCount: 8,
      resourceType: "worksheet",
      subject: "science",
      topic: "Ecosystem energy transfer",
      visualStyle: "clean"
    });
  });

  it("rejects malformed resource generation inputs before policy work", () => {
    for (const input of [
      validResourceInput({ tenantId: "tenant_spoof" }),
      validResourceInput({ topic: "Unsafe\u0000topic" }),
      validResourceInput({ questionCount: 0 }),
      validResourceInput({ resourceType: "exam" }),
      validResourceInput({ gradeLevel: "" })
    ]) {
      expect(() => validateAiGenerationPolicyPreflightResourceInput(input)).toThrow(
        EnterpriseRepositoryError
      );
      expect(() => validateAiGenerationPolicyPreflightResourceInput(input)).toThrow(
        "Enterprise AI generation policy preflight input is invalid"
      );
    }
  });
});
