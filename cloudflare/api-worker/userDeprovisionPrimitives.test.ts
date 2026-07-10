import { describe, expect, it } from "vitest";

import { userDeprovisionInputFromRequest } from "./userDeprovisionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/users/user_001/deprovision", {
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected user deprovision body rejection");
}

describe("Worker user deprovision primitives", () => {
  it("normalizes teacher and student deprovision commands", async () => {
    await expect(
      userDeprovisionInputFromRequest(
        jsonRequest(JSON.stringify({ reason: "  Teacher left the district.  ", userType: "teacher" }))
      )
    ).resolves.toEqual({
      reason: "Teacher left the district.",
      userType: "teacher"
    });
    await expect(
      userDeprovisionInputFromRequest(
        jsonRequest(JSON.stringify({ reason: "Student transferred.", userType: "student" }))
      )
    ).resolves.toEqual({
      reason: "Student transferred.",
      userType: "student"
    });
  });

  it("accepts reasons at the exact 3 and 500 character boundaries", async () => {
    for (const reason of ["abc", "r".repeat(500)]) {
      await expect(
        userDeprovisionInputFromRequest(
          jsonRequest(JSON.stringify({ reason, userType: "teacher" }))
        )
      ).resolves.toEqual({ reason, userType: "teacher" });
    }
  });

  it("rejects missing, non-string, blank, short, and oversized reasons", async () => {
    for (const reason of [undefined, null, 123, "   ", "ab", "r".repeat(501)]) {
      await expectInvalidBody(
        userDeprovisionInputFromRequest(
          jsonRequest(JSON.stringify({ reason, userType: "teacher" }))
        )
      );
    }
  });

  it("rejects missing or unsupported user types", async () => {
    for (const userType of [undefined, null, "staff", "Teacher", 123]) {
      await expectInvalidBody(
        userDeprovisionInputFromRequest(
          jsonRequest(JSON.stringify({ reason: "Valid reason", userType }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, arrays, and malformed JSON", async () => {
    for (const body of [
      { reason: "Valid reason", tenantId: "tenant_spoofed", userType: "teacher" },
      { reason: "Valid reason", userId: "user_spoofed", userType: "teacher" },
      { reason: "Valid reason", unexpected: true, userType: "teacher" }
    ]) {
      await expectInvalidBody(
        userDeprovisionInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(userDeprovisionInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(userDeprovisionInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      userDeprovisionInputFromRequest(
        new Request("https://api.digentra.example/deprovision", {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      userDeprovisionInputFromRequest(
        new Request("https://api.digentra.example/deprovision", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ reason: "Valid reason", userType: "teacher" });
    await expectInvalidBody(
      userDeprovisionInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ reason: "Valid reason", userType: "teacher" });
    await expect(
      userDeprovisionInputFromRequest(
        new Request("https://api.digentra.example/deprovision", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ reason: "Valid reason", userType: "teacher" });
    await expect(
      userDeprovisionInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ reason: "Valid reason", userType: "teacher" });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      userDeprovisionInputFromRequest(
        jsonRequest(
          JSON.stringify({ reason: "Valid reason", userType: "student" }),
          { "Content-Length": "4096" }
        )
      )
    ).resolves.toEqual({ reason: "Valid reason", userType: "student" });
  });
});
