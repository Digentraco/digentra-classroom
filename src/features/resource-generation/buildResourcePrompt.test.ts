import { describe, expect, it } from "vitest";
import { buildResourcePrompt } from "./buildResourcePrompt";
import { defaultResourceInput } from "./options";

describe("buildResourcePrompt", () => {
  it("builds a structured classroom resource prompt with strict JSON requirements", () => {
    const prompt = buildResourcePrompt(defaultResourceInput);

    expect(prompt).toContain("You are an expert educational content designer.");
    expect(prompt).toContain("Subject: Science");
    expect(prompt).toContain("Grade Level: Grade 4");
    expect(prompt).toContain("Output Type: Worksheet");
    expect(prompt).toContain("Topic: The water cycle");
    expect(prompt).toContain("Number of Questions: 10");
    expect(prompt).toContain("Include Answer Key: Yes");
    expect(prompt).toContain("Return only valid JSON matching the requested schema.");
    expect(prompt).toContain("\"answerKey\"");
    expect(prompt).toContain("Do not reproduce copyrighted source text.");
    expect(prompt).not.toContain("```");
  });

  it("reflects teacher controls without passing raw topic alone", () => {
    const prompt = buildResourcePrompt({
      ...defaultResourceInput,
      resourceType: "quiz",
      subject: "history",
      gradeLevel: "Grade 5",
      questionCount: 5,
      includeAnswerKey: false,
      topic: "Ancient Egypt and the Nile River"
    });

    expect(prompt).toContain("Subject: History");
    expect(prompt).toContain("Grade Level: Grade 5");
    expect(prompt).toContain("Output Type: Quiz");
    expect(prompt).toContain("Number of Questions: 5");
    expect(prompt).toContain("Include Answer Key: No");
    expect(prompt).toContain("Include an answer key only if requested.");
    expect(prompt).toContain("Make the output suitable for PDF printing on US Letter and A4.");
  });
});
