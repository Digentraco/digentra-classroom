import { describe, expect, it } from "vitest";
import {
  buildCreateStudentSubmissionRequestBody,
  buildReviewStudentSubmissionRequestBody,
  buildUpdateAssignmentDeliveryRequestBody,
  buildUpdateCurriculumStandardRequestBody,
  buildUpsertAssignmentRubricRequestBody
} from "./enterpriseLearningRequest";

describe("enterprise learning request", () => {
  it("builds assignment delivery body without duplicating assignment id", () => {
    const body = buildUpdateAssignmentDeliveryRequestBody({
      assignmentId: "assignment_001",
      action: "publish",
      note: "Ready for students."
    });

    expect(body).toEqual({
      action: "publish",
      note: "Ready for students."
    });
    expect("assignmentId" in body).toBe(false);
  });

  it("builds assignment rubric body without duplicating assignment id", () => {
    const body = buildUpsertAssignmentRubricRequestBody({
      assignmentId: "assignment_001",
      title: "Water Cycle Rubric",
      standardIds: ["science_4_earth"],
      criteria: [
        {
          label: "Vocabulary",
          description: "Uses key water cycle terms correctly.",
          maxScore: 4,
          standardIds: ["science_4_earth"]
        }
      ]
    });

    expect(body).toEqual({
      title: "Water Cycle Rubric",
      standardIds: ["science_4_earth"],
      criteria: [
        {
          label: "Vocabulary",
          description: "Uses key water cycle terms correctly.",
          maxScore: 4,
          standardIds: ["science_4_earth"]
        }
      ]
    });
    expect("assignmentId" in body).toBe(false);
  });

  it("builds curriculum standard body without duplicating standard id", () => {
    const body = buildUpdateCurriculumStandardRequestBody({
      id: "standard_001",
      code: "SCI.4.ESS2",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Earth Systems",
      description: "Explain water movement through Earth's systems."
    });

    expect(body).toEqual({
      code: "SCI.4.ESS2",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Earth Systems",
      description: "Explain water movement through Earth's systems."
    });
    expect("id" in body).toBe(false);
  });

  it("builds student submission body without duplicating assignment id", () => {
    const body = buildCreateStudentSubmissionRequestBody({
      assignmentId: "assignment_001",
      studentId: "student_001",
      responseText: "Evaporation happens when water turns into vapor."
    });

    expect(body).toEqual({
      studentId: "student_001",
      responseText: "Evaporation happens when water turns into vapor."
    });
    expect("assignmentId" in body).toBe(false);
  });

  it("builds submission review body without duplicating submission id", () => {
    const body = buildReviewStudentSubmissionRequestBody({
      submissionId: "submission_001",
      score: 8,
      maxScore: 10,
      feedback: "Good use of vocabulary.",
      rubricScores: [
        {
          criterionId: "criterion_vocab",
          score: 4,
          feedback: "Clear vocabulary use."
        }
      ],
      returnToStudent: true
    });

    expect(body).toEqual({
      score: 8,
      maxScore: 10,
      feedback: "Good use of vocabulary.",
      rubricScores: [
        {
          criterionId: "criterion_vocab",
          score: 4,
          feedback: "Clear vocabulary use."
        }
      ],
      returnToStudent: true
    });
    expect("submissionId" in body).toBe(false);
  });
});
