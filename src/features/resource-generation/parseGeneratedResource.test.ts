import { describe, expect, it } from "vitest";
import { generatedResourceSchema } from "./generatedResourceSchema";
import { defaultResourceInput } from "./options";
import { parseGeneratedResource } from "./parseGeneratedResource";

describe("parseGeneratedResource", () => {
  it("parses fenced model JSON and attaches governance metadata", () => {
    const raw = `\`\`\`json
{
  "title": "The Water Cycle",
  "subtitle": "Grade 4 Science Worksheet",
  "gradeLevel": "Grade 4",
  "subject": "Science",
  "resourceType": "Worksheet",
  "teacherNote": "Please review before classroom use.",
  "studentInstructions": "Read the passage and answer the questions.",
  "sections": [
    {
      "heading": "Reading",
      "body": "Water moves through evaporation, condensation, precipitation, and collection."
    }
  ],
  "questions": [
    {
      "number": 1,
      "type": "short_answer",
      "question": "What is evaporation?",
      "answer": "Water changing from liquid to gas."
    }
  ],
  "vocabulary": [
    {
      "term": "evaporation",
      "definition": "The process where liquid water changes into water vapor."
    }
  ],
  "answerKey": [
    {
      "number": 1,
      "answer": "Water changing from liquid to gas.",
      "explanation": "Heat from the sun causes evaporation."
    }
  ]
}
\`\`\``;

    const parsed = parseGeneratedResource(raw, defaultResourceInput);

    expect(parsed.id).toMatch(/^res_/);
    expect(parsed.createdAt).toContain("T");
    expect(parsed.title).toBe("The Water Cycle");
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.vocabulary?.[0]?.term).toBe("evaporation");
    expect(parsed.governance?.modelProvider).toBe("google");
    expect(parsed.governance?.teacherReviewRequired).toBe(true);
    expect(parsed.governance?.status).toBe("cleared");
    expect(parsed.governance?.provenance.source).toBe("structured_prompt");
  });

  it("rejects malformed resources instead of allowing chatbot-style output through", () => {
    expect(() =>
      parseGeneratedResource("This is not JSON.", defaultResourceInput)
    ).toThrow();
  });

  it("keeps trusted request input when model output tries to override it", () => {
    const parsed = parseGeneratedResource(
      {
        title: "Spoofed Input Resource",
        createdAt: "2099-01-01T00:00:00.000Z",
        gradeLevel: "Grade 4",
        id: "resource_model_controlled",
        subject: "Science",
        resourceType: "Worksheet",
        governance: {
          evaluationId: "model_controlled_evaluation",
          status: "cleared",
          riskLevel: "low",
          checkedAt: "2099-01-01T00:00:00.000Z",
          modelProvider: "fallback",
          teacherReviewRequired: false,
          flags: [],
          provenance: {
            promptPolicyVersion: "model-controlled",
            source: "structured_prompt",
            inputFingerprint: "model-controlled"
          },
          safetyNotice: "model-controlled",
          copyrightNotice: "model-controlled"
        },
        sections: [],
        input: {
          apiKey: "sk-model-input-secret",
          tenantId: "tenant_evil",
          topic: "Raw provider override"
        }
      },
      defaultResourceInput
    );

    expect(parsed.input).toEqual(defaultResourceInput);
    expect(parsed.id).not.toBe("resource_model_controlled");
    expect(parsed.createdAt).not.toBe("2099-01-01T00:00:00.000Z");
    expect(parsed.governance?.evaluationId).not.toBe("model_controlled_evaluation");
    expect(parsed.governance?.checkedAt).not.toBe("2099-01-01T00:00:00.000Z");
    expect(JSON.stringify(parsed)).not.toContain("sk-model-input-secret");
    expect(JSON.stringify(parsed)).not.toContain("tenant_evil");
  });

  it("rejects generated resources with malformed or secret-bearing input metadata", () => {
    const result = generatedResourceSchema.safeParse({
      id: "resource_malformed_input",
      title: "Malformed Input Resource",
      gradeLevel: "Grade 4",
      subject: "Science",
      resourceType: "Worksheet",
      sections: [],
      createdAt: "2026-06-22T08:00:00.000Z",
      input: {
        ...defaultResourceInput,
        apiKey: "sk-resource-input-secret"
      }
    });

    expect(result.success).toBe(false);
  });
});
