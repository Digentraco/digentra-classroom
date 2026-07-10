import { describe, expect, it } from "vitest";
import {
  optionalTemplateAssignmentBoolean,
  optionalTemplateAssignmentIdentifier,
  optionalTemplateAssignmentText,
  requiredTemplateAssignmentBoolean,
  requiredTemplateAssignmentText,
  templateAssignmentDueAt,
  templateAssignmentIdentifier,
  templateAssignmentInputFromRequest,
  templateAssignmentPayloadError
} from "./templateAssignmentPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/templates/template_001/assignments",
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

  throw new Error("expected invalid template assignment body rejection");
}

describe("Worker template assignment primitives", () => {
  it("preserves the shared template assignment error identity", () => {
    expect(templateAssignmentPayloadError(409, "template_assignment_blocked")).toMatchObject({
      code: "template_assignment_blocked",
      status: 409
    });
  });

  it("normalizes required and optional text with exact safe-text limits", () => {
    expect(requiredTemplateAssignmentText("  Assignment title  ", 40)).toBe(
      "Assignment title"
    );
    expect(requiredTemplateAssignmentText("x".repeat(40), 40)).toBe("x".repeat(40));
    expect(optionalTemplateAssignmentText(undefined, 40)).toBeUndefined();
    expect(optionalTemplateAssignmentText(null, 40)).toBeUndefined();
    expect(optionalTemplateAssignmentText("", 40)).toBeUndefined();
    expect(optionalTemplateAssignmentText("  Optional title  ", 40)).toBe("Optional title");

    expect(() => requiredTemplateAssignmentText(" ", 40)).toThrow(WorkerAuthorizationError);
    expect(() => requiredTemplateAssignmentText("unsafe\u0000text", 40)).toThrow(
      WorkerAuthorizationError
    );
    expect(() => requiredTemplateAssignmentText("x".repeat(41), 40)).toThrow(
      WorkerAuthorizationError
    );
  });

  it("preserves required and optional boolean values without coercion", () => {
    expect(requiredTemplateAssignmentBoolean(true)).toBe(true);
    expect(requiredTemplateAssignmentBoolean(false)).toBe(false);
    expect(optionalTemplateAssignmentBoolean(true)).toBe(true);
    expect(optionalTemplateAssignmentBoolean(false)).toBe(false);
    expect(optionalTemplateAssignmentBoolean(undefined)).toBeUndefined();
    expect(optionalTemplateAssignmentBoolean(null)).toBeUndefined();

    expect(() => requiredTemplateAssignmentBoolean("true")).toThrow(WorkerAuthorizationError);
    expect(() => optionalTemplateAssignmentBoolean(1)).toThrow(WorkerAuthorizationError);
  });

  it("normalizes identifiers and due timestamps at their exact boundaries", () => {
    expect(templateAssignmentIdentifier("  classroom_001  ")).toBe("classroom_001");
    expect(templateAssignmentIdentifier("x".repeat(160))).toBe("x".repeat(160));
    expect(optionalTemplateAssignmentIdentifier(undefined)).toBeUndefined();
    expect(optionalTemplateAssignmentIdentifier(null)).toBeUndefined();
    expect(optionalTemplateAssignmentIdentifier("")).toBeUndefined();
    expect(templateAssignmentDueAt(" 2026-07-10T13:30:00+03:00 ")).toBe(
      "2026-07-10T10:30:00.000Z"
    );

    expect(() => templateAssignmentIdentifier("invalid id")).toThrow(WorkerAuthorizationError);
    expect(() => templateAssignmentIdentifier("x".repeat(161))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => templateAssignmentDueAt("not-a-date")).toThrow(WorkerAuthorizationError);
    expect(() => templateAssignmentDueAt(123)).toThrow(WorkerAuthorizationError);
  });

  it("parses the complete assignment payload and preserves explicit false values", async () => {
    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            attachRubric: false,
            classroomId: "  classroom_001  ",
            dueAt: "2026-07-10T13:30:00+03:00",
            lmsIntegrationId: "  lms_001  ",
            publishImmediately: false,
            syncToLms: true,
            title: "  Algebra assignment  "
          })
        )
      )
    ).resolves.toEqual({
      attachRubric: false,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z",
      lmsIntegrationId: "lms_001",
      publishImmediately: false,
      syncToLms: true,
      title: "Algebra assignment"
    });
  });

  it("parses the minimal required payload without inventing optional fields", async () => {
    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            attachRubric: true,
            classroomId: "classroom_001",
            dueAt: "2026-07-10T10:30:00.000Z"
          })
        )
      )
    ).resolves.toEqual({
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    });
  });

  it("enforces LMS integration and sync coupling", async () => {
    const requiredPayload = {
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    };

    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(JSON.stringify({ ...requiredPayload, syncToLms: true }))
      )
    ).resolves.toEqual({ ...requiredPayload, syncToLms: true });
    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(JSON.stringify({ ...requiredPayload, syncToLms: false }))
      )
    ).resolves.toEqual({ ...requiredPayload, syncToLms: false });

    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            ...requiredPayload,
            lmsIntegrationId: "lms_001"
          })
        )
      )
    );
    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            ...requiredPayload,
            lmsIntegrationId: "lms_001",
            syncToLms: false
          })
        )
      )
    );
  });

  it("accepts every exact parser field maximum", async () => {
    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            attachRubric: true,
            classroomId: "c".repeat(160),
            dueAt: "2026-07-10T10:30:00.000Z",
            lmsIntegrationId: "l".repeat(160),
            syncToLms: true,
            title: "t".repeat(120)
          })
        )
      )
    ).resolves.toEqual({
      attachRubric: true,
      classroomId: "c".repeat(160),
      dueAt: "2026-07-10T10:30:00.000Z",
      lmsIntegrationId: "l".repeat(160),
      syncToLms: true,
      title: "t".repeat(120)
    });
  });

  it("rejects malformed, non-object, non-JSON, unknown, and missing fields", async () => {
    await expectInvalidBody(templateAssignmentInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(templateAssignmentInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(templateAssignmentInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        jsonRequest(
          JSON.stringify({
            attachRubric: true,
            classroomId: "classroom_001",
            dueAt: "2026-07-10T10:30:00.000Z",
            tenantId: "spoofed"
          })
        )
      )
    );
    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/assignments",
          {
            body: JSON.stringify({
              attachRubric: true,
              classroomId: "classroom_001",
              dueAt: "2026-07-10T10:30:00.000Z"
            }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 4096 and rejects larger declarations", async () => {
    const payload = JSON.stringify({
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    });

    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    });
    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/templates/template_001/assignments",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    });

    await expect(
      templateAssignmentInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({
      attachRubric: true,
      classroomId: "classroom_001",
      dueAt: "2026-07-10T10:30:00.000Z"
    });
    await expectInvalidBody(
      templateAssignmentInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
      )
    );
  });
});
