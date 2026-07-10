import { describe, expect, it } from "vitest";
import {
  assignmentDeliveryInputFromRequest,
  assignmentDeliveryPayloadError,
  assignmentLmsSyncPayloadError,
  optionalAssignmentDeliveryNote
} from "./assignmentDeliveryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/assignments/assignment_001/delivery",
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

  throw new Error("expected invalid assignment delivery body rejection");
}

describe("Worker assignment delivery primitives", () => {
  it("preserves both delivery and LMS error identities", () => {
    expect(assignmentDeliveryPayloadError(409, "assignment_delivery_blocked")).toMatchObject({
      code: "assignment_delivery_blocked",
      status: 409
    });
    expect(assignmentLmsSyncPayloadError(503, "assignment_lms_unavailable")).toMatchObject({
      code: "assignment_lms_unavailable",
      status: 503
    });
  });

  it("normalizes optional delivery notes at exact safe-text boundaries", () => {
    expect(optionalAssignmentDeliveryNote(undefined)).toBeUndefined();
    expect(optionalAssignmentDeliveryNote(null)).toBeUndefined();
    expect(optionalAssignmentDeliveryNote("")).toBeUndefined();
    expect(optionalAssignmentDeliveryNote("   ")).toBeUndefined();
    expect(optionalAssignmentDeliveryNote("  Publish now  ")).toBe("Publish now");
    expect(optionalAssignmentDeliveryNote("n".repeat(500))).toBe("n".repeat(500));

    expect(() => optionalAssignmentDeliveryNote("n".repeat(501))).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentDeliveryNote("unsafe\u0000note")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentDeliveryNote("unsafe\u0001note")).toThrow(
      WorkerAuthorizationError
    );
    expect(() => optionalAssignmentDeliveryNote(123)).toThrow(WorkerAuthorizationError);
  });

  it("accepts every supported delivery action and normalizes notes", async () => {
    for (const action of ["publish", "close", "remind"] as const) {
      await expect(
        assignmentDeliveryInputFromRequest(
          jsonRequest(JSON.stringify({ action, note: "  Teacher note  " }))
        )
      ).resolves.toEqual({ action, note: "Teacher note" });
    }
  });

  it("omits absent and blank optional notes", async () => {
    await expect(
      assignmentDeliveryInputFromRequest(jsonRequest(JSON.stringify({ action: "publish" })))
    ).resolves.toEqual({ action: "publish" });
    await expect(
      assignmentDeliveryInputFromRequest(
        jsonRequest(JSON.stringify({ action: "remind", note: " " }))
      )
    ).resolves.toEqual({ action: "remind" });
  });

  it("rejects unsupported actions, unknown keys, and missing fields", async () => {
    await expectInvalidBody(
      assignmentDeliveryInputFromRequest(
        jsonRequest(JSON.stringify({ action: "archive" }))
      )
    );
    await expectInvalidBody(
      assignmentDeliveryInputFromRequest(
        jsonRequest(JSON.stringify({ action: "publish", tenantId: "spoofed" }))
      )
    );
    await expectInvalidBody(assignmentDeliveryInputFromRequest(jsonRequest("{}")));
  });

  it("rejects malformed, non-object, and non-JSON bodies", async () => {
    await expectInvalidBody(assignmentDeliveryInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(assignmentDeliveryInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(
      assignmentDeliveryInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/delivery",
          {
            body: JSON.stringify({ action: "publish" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 4096 and rejects larger declarations", async () => {
    const payload = JSON.stringify({ action: "publish" });

    await expect(
      assignmentDeliveryInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ action: "publish" });
    await expectInvalidBody(
      assignmentDeliveryInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/delivery",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ action: "publish" });

    await expect(
      assignmentDeliveryInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ action: "publish" });
    await expectInvalidBody(
      assignmentDeliveryInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });
});
