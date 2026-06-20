import { describe, expect, it } from "vitest";
import { defaultResourceInput } from "./options";
import { ResourceInput } from "./types";
import { validateResourceInput } from "./validateResourceInput";

describe("validateResourceInput", () => {
  it("accepts the first demo worksheet input", () => {
    expect(validateResourceInput(defaultResourceInput)).toEqual([]);
  });

  it("requires a topic and grade level", () => {
    const errors = validateResourceInput({
      ...defaultResourceInput,
      gradeLevel: "",
      topic: " "
    });

    expect(errors).toContain("Choose a grade level.");
    expect(errors).toContain("Add a topic or instruction.");
  });

  it("rejects unsupported enum values and out-of-range question counts", () => {
    const invalidInput = {
      ...defaultResourceInput,
      resourceType: "chatbot",
      subject: "math",
      questionCount: 50
    } as unknown as ResourceInput;

    const errors = validateResourceInput(invalidInput);

    expect(errors.length).toBeGreaterThanOrEqual(3);
  });

  it("rejects unsafe text and unknown resource input properties", () => {
    const invalidInput = {
      ...defaultResourceInput,
      gradeLevel: "Grade\u00004",
      tenantId: "tenant_escape",
      topic: "Water cycle"
    } as unknown as ResourceInput;

    const errors = validateResourceInput(invalidInput);

    expect(errors).toEqual(
      expect.arrayContaining([
        "Resource input text cannot contain unsafe control characters."
      ])
    );
    expect(errors.some((error) => error.includes("Unrecognized key"))).toBe(true);
  });
});
