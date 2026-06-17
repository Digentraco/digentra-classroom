import { describe, expect, it } from "vitest";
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
    expect(parsed.governance?.modelProvider).toBe("openai");
    expect(parsed.governance?.teacherReviewRequired).toBe(true);
    expect(parsed.governance?.status).toBe("cleared");
    expect(parsed.governance?.provenance.source).toBe("structured_prompt");
  });

  it("rejects malformed resources instead of allowing chatbot-style output through", () => {
    expect(() =>
      parseGeneratedResource("This is not JSON.", defaultResourceInput)
    ).toThrow();
  });
});
