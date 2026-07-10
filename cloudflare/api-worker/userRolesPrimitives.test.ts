import { describe, expect, it } from "vitest";

import { userRolesInputFromRequest } from "./userRolesPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/access-control/users/user_001/roles",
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

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
    return;
  }

  throw new Error("expected user roles body rejection");
}

describe("Worker user roles primitives", () => {
  it("accepts the exact six-role boundary in request order", async () => {
    const roles = [
      "owner",
      "school_admin",
      "curriculum_lead",
      "teacher",
      "student",
      "reviewer"
    ];

    await expect(
      userRolesInputFromRequest(jsonRequest(JSON.stringify({ roles })))
    ).resolves.toEqual({ roles });
  });

  it("trims role values while preserving duplicate entries for write-model normalization", async () => {
    await expect(
      userRolesInputFromRequest(
        jsonRequest(JSON.stringify({ roles: [" teacher ", "teacher", " reviewer "] }))
      )
    ).resolves.toEqual({ roles: ["teacher", "teacher", "reviewer"] });
  });

  it("rejects missing, non-array, empty, and oversized role collections", async () => {
    for (const roles of [
      undefined,
      null,
      "teacher",
      {},
      [],
      ["teacher", "teacher", "teacher", "teacher", "teacher", "teacher", "teacher"]
    ]) {
      await expectInvalidBody(
        userRolesInputFromRequest(jsonRequest(JSON.stringify({ roles })))
      );
    }
  });

  it("rejects blank, unknown, and non-string role values", async () => {
    for (const role of ["", "  ", "super_admin", 0, true, null, {}, []]) {
      await expectInvalidBody(
        userRolesInputFromRequest(jsonRequest(JSON.stringify({ roles: [role] })))
      );
    }
  });

  it("rejects unknown keys, identity injection, array roots, and malformed JSON", async () => {
    for (const body of [
      { roles: ["teacher"], tenantId: "tenant_spoofed" },
      { roles: ["teacher"], userId: "user_spoofed" },
      { roles: ["teacher"], sessionToken: "raw-secret" }
    ]) {
      await expectInvalidBody(userRolesInputFromRequest(jsonRequest(JSON.stringify(body))));
    }
    await expectInvalidBody(userRolesInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(userRolesInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      userRolesInputFromRequest(
        new Request("https://api.digentra.example/user-roles", {
          body: JSON.stringify({ roles: ["teacher"] }),
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        })
      )
    );
    await expectInvalidBody(
      userRolesInputFromRequest(
        new Request("https://api.digentra.example/user-roles", {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        })
      )
    );
    const payload = JSON.stringify({ roles: ["teacher"] });
    await expectInvalidBody(userRolesInputFromRequest(jsonRequest(payload.padEnd(4097, " "))));
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ roles: ["teacher"] });

    await expect(
      userRolesInputFromRequest(
        new Request("https://api.digentra.example/user-roles", {
          body: new TextEncoder().encode(payload),
          method: "PATCH"
        })
      )
    ).resolves.toEqual({ roles: ["teacher"] });
    await expect(
      userRolesInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ roles: ["teacher"] });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      userRolesInputFromRequest(
        jsonRequest(JSON.stringify({ roles: ["teacher"] }), { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ roles: ["teacher"] });
  });
});
