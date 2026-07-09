import { describe, expect, it } from "vitest";
import {
  implementationChecklistStatusInputFromRequest,
  implementationStepStatuses
} from "./implementationChecklistPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await implementationChecklistStatusInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid implementation checklist body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/implementation-checklist/checklist_001",
    {
      body,
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      method: "PATCH"
    }
  );
}

describe("Worker implementation checklist primitives", () => {
  it("owns the complete implementation step status vocabulary", () => {
    expect([...implementationStepStatuses]).toEqual([
      "not_started",
      "in_progress",
      "blocked",
      "completed"
    ]);
  });

  it.each(["not_started", "in_progress", "blocked", "completed"] as const)(
    "accepts the %s status",
    async (status) => {
      await expect(
        implementationChecklistStatusInputFromRequest(
          jsonRequest(JSON.stringify({ status }))
        )
      ).resolves.toEqual({ status });
    }
  );

  it("normalizes blocker notes and omits blank notes", async () => {
    await expect(
      implementationChecklistStatusInputFromRequest(
        jsonRequest(JSON.stringify({ blockerNote: "  awaiting IdP metadata  ", status: "blocked" }))
      )
    ).resolves.toEqual({ blockerNote: "awaiting IdP metadata", status: "blocked" });
    await expect(
      implementationChecklistStatusInputFromRequest(
        jsonRequest(JSON.stringify({ blockerNote: "   ", status: "in_progress" }))
      )
    ).resolves.toEqual({ status: "in_progress" });
  });

  it("accepts blocker notes at the 500-character boundary", async () => {
    const blockerNote = "x".repeat(500);

    await expect(
      implementationChecklistStatusInputFromRequest(
        jsonRequest(JSON.stringify({ blockerNote, status: "blocked" }))
      )
    ).resolves.toEqual({ blockerNote, status: "blocked" });
  });

  it("rejects missing and unsupported statuses", async () => {
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "ready" })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: null })));
  });

  it("rejects invalid blocker notes", async () => {
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ blockerNote: null, status: "blocked" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ blockerNote: 1, status: "blocked" }))
    );
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ blockerNote: "x".repeat(501), status: "blocked" }))
    );
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ secret: "no", status: "completed" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation-checklist/checklist_001",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/implementation-checklist/checklist_001",
        {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        }
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ status: "completed" });

    await expect(
      implementationChecklistStatusInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ status: "completed" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
