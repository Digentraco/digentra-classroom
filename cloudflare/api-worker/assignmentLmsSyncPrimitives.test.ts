import { describe, expect, it } from "vitest";
import { assignmentLmsSyncInputFromRequest } from "./assignmentLmsSyncPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/assignments/assignment_001/lms-sync",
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

  throw new Error("expected invalid assignment LMS sync body rejection");
}

describe("Worker assignment LMS sync primitives", () => {
  it("normalizes a valid integration identifier", async () => {
    await expect(
      assignmentLmsSyncInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId: "  lms.canvas:school-001  " }))
      )
    ).resolves.toEqual({ integrationId: "lms.canvas:school-001" });
  });

  it("accepts the exact 160-character identifier boundary", async () => {
    const integrationId = "i".repeat(160);

    await expect(
      assignmentLmsSyncInputFromRequest(jsonRequest(JSON.stringify({ integrationId })))
    ).resolves.toEqual({ integrationId });
  });

  it("rejects missing, blank, and non-string identifiers", async () => {
    await expectInvalidBody(assignmentLmsSyncInputFromRequest(jsonRequest("{}")));
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(jsonRequest(JSON.stringify({ integrationId: " " })))
    );
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(jsonRequest(JSON.stringify({ integrationId: 123 })))
    );
  });

  it("rejects malformed and oversized identifiers", async () => {
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId: "lms integration" }))
      )
    );
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId: "i".repeat(161) }))
      )
    );
  });

  it("rejects unknown keys, malformed JSON, non-object bodies, and non-JSON content", async () => {
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId: "lms_001", tenantId: "spoofed" }))
      )
    );
    await expectInvalidBody(assignmentLmsSyncInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(assignmentLmsSyncInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/lms-sync",
          {
            body: JSON.stringify({ integrationId: "lms_001" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 4096 and rejects larger declarations", async () => {
    const payload = JSON.stringify({ integrationId: "lms_001" });

    await expect(
      assignmentLmsSyncInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ integrationId: "lms_001" });
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/assignments/assignment_001/lms-sync",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ integrationId: "lms_001" });

    await expect(
      assignmentLmsSyncInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ integrationId: "lms_001" });
    await expectInvalidBody(
      assignmentLmsSyncInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });
});
