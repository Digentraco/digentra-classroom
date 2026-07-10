import { describe, expect, it } from "vitest";
import {
  assignmentSubmissionIdentifier,
  assignmentSubmissionInputFromRequest,
  assignmentSubmissionPayloadError,
  assignmentSubmissionText
} from "./assignmentSubmissionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions",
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

  throw new Error("expected invalid assignment submission body rejection");
}

describe("Worker assignment submission primitives", () => {
  it("preserves the assignment submission error identity", () => {
    expect(assignmentSubmissionPayloadError(409, "assignment_submission_blocked")).toMatchObject({
      code: "assignment_submission_blocked",
      status: 409
    });
  });

  it("normalizes safe response text and identifiers at exact boundaries", () => {
    expect(assignmentSubmissionText("  Student response  ", 40)).toBe("Student response");
    expect(assignmentSubmissionText("x".repeat(40), 40)).toBe("x".repeat(40));
    expect(assignmentSubmissionIdentifier("  student_001  ")).toBe("student_001");
    expect(assignmentSubmissionIdentifier("s".repeat(160))).toBe("s".repeat(160));

    expect(() => assignmentSubmissionText(" ", 40)).toThrow(WorkerAuthorizationError);
    expect(() => assignmentSubmissionText("unsafe\u0000text", 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionText("x".repeat(41), 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionIdentifier("invalid id")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => assignmentSubmissionIdentifier("s".repeat(161))).toThrow(
      WorkerAuthorizationError
    );
  });

  it("parses and normalizes the complete submission payload", async () => {
    await expect(
      assignmentSubmissionInputFromRequest(
        jsonRequest(
          JSON.stringify({
            responseText: "  The answer is 42.  ",
            studentId: "  student_001  "
          })
        )
      )
    ).resolves.toEqual({
      responseText: "The answer is 42.",
      studentId: "student_001"
    });
  });

  it("accepts every exact parser field maximum", async () => {
    await expect(
      assignmentSubmissionInputFromRequest(
        jsonRequest(
          JSON.stringify({
            responseText: "r".repeat(4000),
            studentId: "s".repeat(160)
          })
        )
      )
    ).resolves.toEqual({
      responseText: "r".repeat(4000),
      studentId: "s".repeat(160)
    });
  });

  it("rejects malformed, non-object, unknown, missing, and invalid fields", async () => {
    await expectInvalidBody(assignmentSubmissionInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(assignmentSubmissionInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(assignmentSubmissionInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(
        jsonRequest(
          JSON.stringify({
            responseText: "Answer",
            studentId: "student_001",
            tenantId: "spoofed"
          })
        )
      )
    );
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(
        jsonRequest(JSON.stringify({ responseText: " ", studentId: "student_001" }))
      )
    );
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(
        jsonRequest(JSON.stringify({ responseText: "Answer", studentId: "invalid id" }))
      )
    );
  });

  it("rejects non-JSON content types", async () => {
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions",
          {
            body: JSON.stringify({ responseText: "Answer", studentId: "student_001" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 8192 and rejects larger declarations", async () => {
    const payload = JSON.stringify({ responseText: "Answer", studentId: "student_001" });

    await expect(
      assignmentSubmissionInputFromRequest(
        jsonRequest(payload, { "Content-Length": "8192" })
      )
    ).resolves.toEqual({ responseText: "Answer", studentId: "student_001" });
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/submissions",
          { headers: { "Content-Length": "8193" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 8192 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ responseText: "Answer", studentId: "student_001" });

    await expect(
      assignmentSubmissionInputFromRequest(jsonRequest(payload.padEnd(8192, " ")))
    ).resolves.toEqual({ responseText: "Answer", studentId: "student_001" });
    await expectInvalidBody(
      assignmentSubmissionInputFromRequest(jsonRequest(payload.padEnd(8193, " ")))
    );
  });
});
