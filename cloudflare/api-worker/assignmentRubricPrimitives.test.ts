import { describe, expect, it } from "vitest";
import {
  assignmentRubricCriterionInput,
  assignmentRubricInputFromRequest,
  assignmentRubricPayloadError,
  assignmentRubricStandardIds,
  optionalAssignmentRubricIdentifier,
  requiredAssignmentRubricText
} from "./assignmentRubricPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/assignments/assignment_001/rubric",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "PUT"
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

  throw new Error("expected invalid assignment rubric body rejection");
}

function criterion(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    description: "Explains the solution",
    label: "Reasoning",
    maxScore: 4,
    ...overrides
  };
}

describe("Worker assignment rubric primitives", () => {
  it("preserves the assignment rubric error identity", () => {
    expect(assignmentRubricPayloadError(409, "assignment_rubric_blocked")).toMatchObject({
      code: "assignment_rubric_blocked",
      status: 409
    });
  });

  it("normalizes safe text and optional identifiers at exact boundaries", () => {
    expect(requiredAssignmentRubricText("  Rubric title  ", 40)).toBe("Rubric title");
    expect(requiredAssignmentRubricText("x".repeat(40), 40)).toBe("x".repeat(40));
    expect(optionalAssignmentRubricIdentifier(undefined)).toBeUndefined();
    expect(optionalAssignmentRubricIdentifier(null)).toBeUndefined();
    expect(optionalAssignmentRubricIdentifier("")).toBeUndefined();
    expect(optionalAssignmentRubricIdentifier("  criterion_001  ")).toBe("criterion_001");
    expect(optionalAssignmentRubricIdentifier("i".repeat(80))).toBe("i".repeat(80));

    expect(() => requiredAssignmentRubricText(" ", 40)).toThrow(WorkerAuthorizationError);
    expect(() => requiredAssignmentRubricText("unsafe\u0000text", 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => requiredAssignmentRubricText("x".repeat(41), 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentRubricIdentifier("invalid id")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentRubricIdentifier("i".repeat(81))).toThrow(
      WorkerAuthorizationError
    );
  });

  it("normalizes, deduplicates, and bounds standard identifiers", () => {
    expect(assignmentRubricStandardIds(undefined, 2)).toEqual([]);
    expect(assignmentRubricStandardIds(["math.2", "math.1", "math.2"], 3)).toEqual([
      "math.2",
      "math.1"
    ]);
    expect(assignmentRubricStandardIds(["s".repeat(160)], 1)).toEqual([
      "s".repeat(160)
    ]);

    expect(() => assignmentRubricStandardIds("math.1", 2)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricStandardIds(["a", "b", "c"], 2)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricStandardIds(["invalid id"], 1)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricStandardIds(["s".repeat(161)], 1)).toThrow(
      WorkerAuthorizationError
    );
  });

  it("parses and sorts a complete criterion", () => {
    expect(
      assignmentRubricCriterionInput(
        criterion({
          description: "  Uses evidence  ",
          id: "  criterion_001  ",
          label: "  Evidence  ",
          maxScore: 20,
          standardIds: ["math.2", "math.1", "math.2"]
        })
      )
    ).toEqual({
      description: "Uses evidence",
      id: "criterion_001",
      label: "Evidence",
      maxScore: 20,
      standardIds: ["math.1", "math.2"]
    });
  });

  it("rejects structurally invalid criteria and score violations", () => {
    expect(() => assignmentRubricCriterionInput([])).toThrow(WorkerAuthorizationError);
    expect(() => assignmentRubricCriterionInput(criterion({ tenantId: "spoofed" }))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricCriterionInput(criterion({ maxScore: 0 }))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricCriterionInput(criterion({ maxScore: 21 }))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricCriterionInput(criterion({ maxScore: 1.5 }))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentRubricCriterionInput(criterion({ maxScore: "4" }))).toThrow(
      WorkerAuthorizationError
    );
  });

  it("parses a rubric and merges criterion and top-level standards", async () => {
    await expect(
      assignmentRubricInputFromRequest(
        jsonRequest(
          JSON.stringify({
            criteria: [
              criterion({ id: "criterion_002", standardIds: ["math.2", "math.1"] }),
              criterion({ label: "Accuracy", standardIds: ["math.3", "math.2"] })
            ],
            standardIds: ["math.4", "math.1"],
            title: "  Algebra rubric  "
          })
        )
      )
    ).resolves.toEqual({
      criteria: [
        {
          description: "Explains the solution",
          id: "criterion_002",
          label: "Reasoning",
          maxScore: 4,
          standardIds: ["math.1", "math.2"]
        },
        {
          description: "Explains the solution",
          label: "Accuracy",
          maxScore: 4,
          standardIds: ["math.2", "math.3"]
        }
      ],
      standardIds: ["math.1", "math.2", "math.3", "math.4"],
      title: "Algebra rubric"
    });
  });

  it("accepts exact criterion, collection, and field maxima", async () => {
    const criteria = Array.from({ length: 8 }, (_, index) =>
      criterion(
        index === 0
          ? {
              description: "d".repeat(300),
              id: "i".repeat(80),
              label: "l".repeat(80),
              maxScore: 20,
              standardIds: Array.from({ length: 8 }, (__, standardIndex) =>
                `criterion-${standardIndex}`
              )
            }
          : { label: `Criterion ${index}` }
      )
    );
    const standardIds = Array.from({ length: 12 }, (_, index) => `top-${index}`);

    const result = await assignmentRubricInputFromRequest(
      jsonRequest(
        JSON.stringify({
          criteria,
          standardIds,
          title: "t".repeat(120)
        })
      )
    );

    expect(result.criteria).toHaveLength(8);
    expect(result.criteria[0]).toMatchObject({
      description: "d".repeat(300),
      id: "i".repeat(80),
      label: "l".repeat(80),
      maxScore: 20,
      standardIds: Array.from({ length: 8 }, (_, index) => `criterion-${index}`)
    });
    expect(result.standardIds).toHaveLength(20);
    expect(result.title).toBe("t".repeat(120));
  });

  it("rejects invalid rubric structure and collection limits", async () => {
    await expectInvalidBody(assignmentRubricInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(JSON.stringify({ criteria: [], title: "Rubric" }))
      )
    );
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(
          JSON.stringify({
            criteria: Array.from({ length: 9 }, () => criterion()),
            title: "Rubric"
          })
        )
      )
    );
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(
          JSON.stringify({
            criteria: [criterion({ standardIds: Array.from({ length: 9 }, () => "math") })],
            title: "Rubric"
          })
        )
      )
    );
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(
          JSON.stringify({
            criteria: [criterion()],
            standardIds: Array.from({ length: 13 }, () => "math"),
            title: "Rubric"
          })
        )
      )
    );
  });

  it("rejects malformed, non-object, non-JSON, and unknown fields", async () => {
    await expectInvalidBody(assignmentRubricInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(assignmentRubricInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(
          JSON.stringify({ criteria: [criterion()], tenantId: "spoofed", title: "Rubric" })
        )
      )
    );
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/rubric",
          {
            body: JSON.stringify({ criteria: [criterion()], title: "Rubric" }),
            headers: { "Content-Type": "text/plain" },
            method: "PUT"
          }
        )
      )
    );
  });

  it("accepts Content-Length 8192 and rejects larger declarations", async () => {
    const payload = JSON.stringify({ criteria: [criterion()], title: "Rubric" });

    await expect(
      assignmentRubricInputFromRequest(
        jsonRequest(payload, { "Content-Length": "8192" })
      )
    ).resolves.toMatchObject({ title: "Rubric" });
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/rubric",
          { headers: { "Content-Length": "8193" }, method: "PUT" }
        )
      )
    );
  });

  it("accepts exactly 8192 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ criteria: [criterion()], title: "Rubric" });

    await expect(
      assignmentRubricInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(8192 - payload.length)}`)
      )
    ).resolves.toMatchObject({ title: "Rubric" });
    await expectInvalidBody(
      assignmentRubricInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(8193 - payload.length)}`)
      )
    );
  });
});
