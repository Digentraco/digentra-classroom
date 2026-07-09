import { describe, expect, it } from "vitest";
import {
  optionalWorkerWorkspaceModeFromValue,
  workerWorkspaceModeFromValue,
  workerWorkspaceModes,
  workspaceModeInputFromRequest
} from "./workspaceModePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function expectInvalidValue(value: unknown): void {
  try {
    workerWorkspaceModeFromValue(value);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid workspace mode rejection");
}

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await workspaceModeInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected invalid workspace mode body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/workspace-mode", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker workspace mode primitives", () => {
  it("owns the complete workspace mode vocabulary", () => {
    expect([...workerWorkspaceModes]).toEqual(["teacher", "student", "school", "creator"]);
  });

  it.each(["teacher", "student", "school", "creator"] as const)(
    "normalizes the %s workspace mode",
    (mode) => {
      expect(workerWorkspaceModeFromValue(`  ${mode}  `)).toBe(mode);
    }
  );

  it("rejects non-string, blank, and unsupported workspace modes", () => {
    expectInvalidValue(null);
    expectInvalidValue(1);
    expectInvalidValue("   ");
    expectInvalidValue("admin");
  });

  it("preserves optional nullish mode semantics", () => {
    expect(optionalWorkerWorkspaceModeFromValue(undefined)).toBeUndefined();
    expect(optionalWorkerWorkspaceModeFromValue(null)).toBeUndefined();
    expect(optionalWorkerWorkspaceModeFromValue(" school ")).toBe("school");
    expect(() => optionalWorkerWorkspaceModeFromValue("admin")).toThrow(
      WorkerAuthorizationError
    );
  });

  it("parses and normalizes a workspace mode body", async () => {
    await expect(
      workspaceModeInputFromRequest(jsonRequest(JSON.stringify({ mode: " creator " })))
    ).resolves.toEqual({ mode: "creator" });
  });

  it("rejects malformed structures and non-exact keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ mode: "teacher", tenantId: "tenant_other" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/workspace-mode", {
        body: "{}",
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    );
    await expectInvalidBody(
      new Request("https://api.digentra.example/api/enterprise/workspace-mode", {
        headers: { "Content-Length": "1025" },
        method: "POST"
      })
    );
  });

  it("accepts exactly 1024 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ mode: "teacher" });

    await expect(
      workspaceModeInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(1024 - payload.length)}`)
      )
    ).resolves.toEqual({ mode: "teacher" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(1025 - payload.length)}`)
    );
  });
});
