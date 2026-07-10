import { describe, expect, it } from "vitest";
import {
  assignmentSubmissionReviewInputFromRequest,
  assignmentSubmissionReviewRubricScoreInput,
  assignmentSubmissionReviewScore,
  optionalAssignmentSubmissionReviewBoolean
} from "./assignmentSubmissionReviewPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions/submission_001/review",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "POST"
    }
  );
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid assignment submission review body rejection");
}

function rubricScore(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    criterionId: "criterion_001",
    feedback: "Clear reasoning",
    score: 4,
    ...overrides
  };
}

describe("Worker assignment submission review primitives", () => {
  it("accepts finite scores at exact inclusive bounds without coercion", () => {
    expect(assignmentSubmissionReviewScore(0, 0, 100)).toBe(0);
    expect(assignmentSubmissionReviewScore(100, 0, 100)).toBe(100);
    expect(assignmentSubmissionReviewScore(4.5, 0, 100)).toBe(4.5);

    expect(() => assignmentSubmissionReviewScore(-1, 0, 100)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionReviewScore(101, 0, 100)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionReviewScore("4", 0, 100)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionReviewScore(Number.NaN, 0, 100)).toThrow(
      WorkerAuthorizationError
    );
  });

  it("preserves optional review booleans without coercion", () => {
    expect(optionalAssignmentSubmissionReviewBoolean(undefined)).toBeUndefined();
    expect(optionalAssignmentSubmissionReviewBoolean(null)).toBeUndefined();
    expect(optionalAssignmentSubmissionReviewBoolean(true)).toBe(true);
    expect(optionalAssignmentSubmissionReviewBoolean(false)).toBe(false);

    expect(() => optionalAssignmentSubmissionReviewBoolean("true")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentSubmissionReviewBoolean(1)).toThrow(
      WorkerAuthorizationError
    );
  });

  it("normalizes rubric score input and omits blank optional feedback", () => {
    expect(
      assignmentSubmissionReviewRubricScoreInput(
        rubricScore({ criterionId: "  criterion_001  ", feedback: "  Clear reasoning  " })
      )
    ).toEqual({
      criterionId: "criterion_001",
      feedback: "Clear reasoning",
      score: 4
    });
    expect(assignmentSubmissionReviewRubricScoreInput(rubricScore({ feedback: " " }))).toEqual({
      criterionId: "criterion_001",
      score: 4
    });
    expect(assignmentSubmissionReviewRubricScoreInput(rubricScore({ feedback: null }))).toEqual({
      criterionId: "criterion_001",
      score: 4
    });
  });

  it("rejects invalid rubric score structure and field values", () => {
    expect(() => assignmentSubmissionReviewRubricScoreInput([])).toThrow(
      WorkerAuthorizationError
    );
    expect(() =>
      assignmentSubmissionReviewRubricScoreInput(rubricScore({ tenantId: "spoofed" }))
    ).toThrow(WorkerAuthorizationError);
    expect(() =>
      assignmentSubmissionReviewRubricScoreInput(rubricScore({ criterionId: "invalid id" }))
    ).toThrow(WorkerAuthorizationError);
    expect(() =>
      assignmentSubmissionReviewRubricScoreInput(rubricScore({ feedback: "f".repeat(301) }))
    ).toThrow(WorkerAuthorizationError);
    expect(() =>
      assignmentSubmissionReviewRubricScoreInput(rubricScore({ score: 101 }))
    ).toThrow(WorkerAuthorizationError);
  });

  it("parses and normalizes a complete review payload", async () => {
    await expect(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(
          JSON.stringify({
            feedback: "  Strong work  ",
            maxScore: 20,
            returnToStudent: false,
            rubricScores: [
              rubricScore({ criterionId: " criterion_001 ", feedback: " Evidence " })
            ],
            score: 18
          })
        )
      )
    ).resolves.toEqual({
      feedback: "Strong work",
      maxScore: 20,
      returnToStudent: false,
      rubricScores: [{ criterionId: "criterion_001", feedback: "Evidence", score: 4 }],
      score: 18
    });
  });

  it("parses the required review fields without inventing optionals", async () => {
    await expect(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(JSON.stringify({ feedback: "Reviewed", maxScore: 10, score: 8 }))
      )
    ).resolves.toEqual({ feedback: "Reviewed", maxScore: 10, score: 8 });
  });

  it("accepts exact field and rubric collection maxima", async () => {
    const rubricScores = Array.from({ length: 8 }, (_, index) =>
      rubricScore({
        criterionId: index === 0 ? "c".repeat(160) : `criterion_${index}`,
        feedback: "f".repeat(300),
        score: 100
      })
    );

    const result = await assignmentSubmissionReviewInputFromRequest(
      jsonRequest(
        JSON.stringify({
          feedback: "r".repeat(1200),
          maxScore: 100,
          returnToStudent: true,
          rubricScores,
          score: 100
        })
      )
    );

    expect(result.feedback).toBe("r".repeat(1200));
    expect(result.rubricScores).toHaveLength(8);
    expect(result.rubricScores?.[0]).toEqual({
      criterionId: "c".repeat(160),
      feedback: "f".repeat(300),
      score: 100
    });
    expect(result).toMatchObject({ maxScore: 100, returnToStudent: true, score: 100 });
  });

  it("rejects invalid score relationships and rubric collections", async () => {
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(JSON.stringify({ feedback: "Reviewed", maxScore: 10, score: 11 }))
      )
    );
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(JSON.stringify({ feedback: "Reviewed", maxScore: 0, score: 0 }))
      )
    );
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(
          JSON.stringify({ feedback: "Reviewed", maxScore: 10, rubricScores: {}, score: 8 })
        )
      )
    );
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(
          JSON.stringify({
            feedback: "Reviewed",
            maxScore: 10,
            rubricScores: Array.from({ length: 9 }, () => rubricScore()),
            score: 8
          })
        )
      )
    );
  });

  it("rejects malformed, non-object, non-JSON, unknown, and missing fields", async () => {
    await expectInvalidBody(assignmentSubmissionReviewInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(assignmentSubmissionReviewInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(assignmentSubmissionReviewInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(
          JSON.stringify({
            feedback: "Reviewed",
            maxScore: 10,
            score: 8,
            tenantId: "spoofed"
          })
        )
      )
    );
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions/submission_001/review",
          {
            body: JSON.stringify({ feedback: "Reviewed", maxScore: 10, score: 8 }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("enforces exact declared and actual 8192-character body limits", async () => {
    const payload = JSON.stringify({ feedback: "Reviewed", maxScore: 10, score: 8 });

    await expect(
      assignmentSubmissionReviewInputFromRequest(
        jsonRequest(payload, { "Content-Length": "8192" })
      )
    ).resolves.toEqual({ feedback: "Reviewed", maxScore: 10, score: 8 });
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions/submission_001/review",
          { headers: { "Content-Length": "8193" }, method: "POST" }
        )
      )
    );
    await expect(
      assignmentSubmissionReviewInputFromRequest(jsonRequest(payload.padEnd(8192, " ")))
    ).resolves.toEqual({ feedback: "Reviewed", maxScore: 10, score: 8 });
    await expectInvalidBody(
      assignmentSubmissionReviewInputFromRequest(jsonRequest(payload.padEnd(8193, " ")))
    );
  });
});
