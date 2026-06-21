import { describe, expect, it } from "vitest";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  validateAiSafetyEvaluationResourceInput,
  validateHardenEnterpriseAiSafetyInput
} from "./enterpriseAiSafetyValidation";

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    answerKey: [
      {
        answer: "Water evaporates, condenses, and precipitates.",
        explanation: "The answer follows the sequence described in the lesson.",
        number: 1
      }
    ],
    createdAt: "2026-06-21T00:00:00.000Z",
    gradeLevel: "6",
    governance: {
      checkedAt: "2026-06-21T00:01:00.000Z",
      copyrightNotice: "Use only permitted classroom materials.",
      evaluationId: "ai_eval_unit",
      flags: [
        {
          code: "teacher_review",
          message: "Teacher review recommended before district launch.",
          severity: "warning"
        }
      ],
      modelProvider: "openai",
      provenance: {
        inputFingerprint: "fingerprint_unit",
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "medium",
      safetyNotice: "Review generated content before classroom use.",
      status: "needs_review",
      teacherReviewRequired: true
    },
    id: "resource_unit",
    input: {
      colorMode: "color",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "6",
      includeAnswerKey: true,
      questionCount: 5,
      resourceType: "worksheet",
      subject: "science",
      topic: "water cycle",
      visualStyle: "clean"
    },
    questions: [
      {
        answer: "Evaporation",
        number: 1,
        options: ["Evaporation", "Erosion", "Magnetism"],
        question: "Which process turns liquid water into vapor?",
        type: "multiple_choice"
      }
    ],
    resourceType: "worksheet",
    sections: [
      {
        body: "Trace water through evaporation, condensation, and precipitation.",
        heading: "Investigation",
        items: ["Observe", "Explain"]
      }
    ],
    studentInstructions: "Complete each question using evidence.",
    subject: "science",
    subtitle: "Earth systems",
    teacherNote: "Use with the district science scope.",
    title: "Water Cycle Evidence",
    vocabulary: [
      {
        definition: "Water changing from liquid to vapor.",
        term: "Evaporation"
      }
    ],
    ...overrides
  };
}

describe("enterprise AI safety validation", () => {
  it("accepts canonical hardening and generated-resource evaluation inputs", () => {
    expect(
      validateHardenEnterpriseAiSafetyInput({
        reviewNote: " Reviewed by district AI safety owner. "
      })
    ).toEqual({
      reviewNote: "Reviewed by district AI safety owner."
    });

    expect(validateHardenEnterpriseAiSafetyInput({})).toEqual({});

    expect(
      validateAiSafetyEvaluationResourceInput(
        generatedResource({
          title: " Water Cycle Evidence "
        })
      )
    ).toEqual(
      expect.objectContaining({
        governance: expect.objectContaining({
          evaluationId: "ai_eval_unit",
          status: "needs_review"
        }),
        title: "Water Cycle Evidence"
      })
    );
  });

  it("rejects malformed AI safety hardening payloads before AI safety work", () => {
    for (const attempt of [
      () =>
        validateHardenEnterpriseAiSafetyInput({
          reviewNote: "Reviewed.",
          tenantId: "tenant_spoof"
        }),
      () =>
        validateHardenEnterpriseAiSafetyInput({
          reviewNote: "Bad\u0000review"
        }),
      () =>
        validateHardenEnterpriseAiSafetyInput({
          reviewNote: "   "
        }),
      () =>
        validateHardenEnterpriseAiSafetyInput({
          reviewNote: "A".repeat(801)
        })
    ]) {
      expect(attempt).toThrow("Enterprise AI safety hardening input is invalid");
    }
  });

  it("rejects malformed generated-resource evaluation payloads before AI safety work", () => {
    for (const attempt of [
      () =>
        validateAiSafetyEvaluationResourceInput(
          generatedResource({
            id: "resource/unit"
          })
        ),
      () =>
        validateAiSafetyEvaluationResourceInput(
          generatedResource({
            title: "Unsafe\u0000Resource"
          })
        ),
      () =>
        validateAiSafetyEvaluationResourceInput(
          generatedResource({
            governance: {
              ...generatedResource().governance!,
              status: "approved"
            } as unknown as GeneratedResource["governance"]
          })
        ),
      () =>
        validateAiSafetyEvaluationResourceInput({
          ...generatedResource(),
          tenantId: "tenant_spoof"
        })
    ]) {
      expect(attempt).toThrow("Enterprise AI safety evaluation resource input is invalid");
    }
  });
});
