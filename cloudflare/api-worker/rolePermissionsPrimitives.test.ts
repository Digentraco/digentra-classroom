import { describe, expect, it } from "vitest";

import {
  normalizeWorkerRolePermissions,
  rolePermissionsInputFromRequest,
  type EnterprisePermission
} from "./rolePermissionsPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const enterprisePermissions: EnterprisePermission[] = [
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
];

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/access-control/roles/teacher",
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

  throw new Error("expected role permissions body rejection");
}

describe("Worker role permissions primitives", () => {
  it("deduplicates permissions in first-seen order", async () => {
    expect(
      normalizeWorkerRolePermissions([
        "enterprise.read",
        "assignment.create",
        "enterprise.read",
        "security.manage"
      ])
    ).toEqual(["enterprise.read", "assignment.create", "security.manage"]);
    await expect(
      rolePermissionsInputFromRequest(
        jsonRequest(JSON.stringify({
          permissions: [
            "enterprise.read",
            "assignment.create",
            "enterprise.read",
            "security.manage"
          ]
        }))
      )
    ).resolves.toEqual({
      permissions: ["enterprise.read", "assignment.create", "security.manage"]
    });
  });

  it("accepts every permission and the exact 20-item request boundary", async () => {
    for (const permission of enterprisePermissions) {
      await expect(
        rolePermissionsInputFromRequest(
          jsonRequest(JSON.stringify({ permissions: [permission] }))
        )
      ).resolves.toEqual({ permissions: [permission] });
    }

    const permissions = Array.from(
      { length: 20 },
      (_, index) => enterprisePermissions[index % 4] as EnterprisePermission
    );
    await expect(
      rolePermissionsInputFromRequest(jsonRequest(JSON.stringify({ permissions })))
    ).resolves.toEqual({ permissions: enterprisePermissions.slice(0, 4) });
  });

  it("rejects missing, non-array, empty, and oversized permission collections", async () => {
    for (const permissions of [
      undefined,
      null,
      "enterprise.read",
      {},
      [],
      Array.from({ length: 21 }, () => "enterprise.read")
    ]) {
      await expectInvalidBody(
        rolePermissionsInputFromRequest(jsonRequest(JSON.stringify({ permissions })))
      );
    }
  });

  it("rejects blank, unknown, and non-string permission values", async () => {
    for (const permission of ["", "  ", "admin.all", 0, true, null, {}, []]) {
      await expectInvalidBody(
        rolePermissionsInputFromRequest(
          jsonRequest(JSON.stringify({ permissions: [permission] }))
        )
      );
    }
  });

  it("rejects unknown keys, identity injection, array roots, and malformed JSON", async () => {
    for (const body of [
      { permissions: ["enterprise.read"], tenantId: "tenant_spoofed" },
      { permissions: ["enterprise.read"], userId: "user_spoofed" },
      { permissions: ["enterprise.read"], apiKey: "raw-secret" }
    ]) {
      await expectInvalidBody(
        rolePermissionsInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
    await expectInvalidBody(rolePermissionsInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(rolePermissionsInputFromRequest(jsonRequest("{")));
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      rolePermissionsInputFromRequest(
        new Request("https://api.digentra.example/role-permissions", {
          body: JSON.stringify({ permissions: ["enterprise.read"] }),
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        })
      )
    );
    await expectInvalidBody(
      rolePermissionsInputFromRequest(
        new Request("https://api.digentra.example/role-permissions", {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        })
      )
    );
    const payload = JSON.stringify({ permissions: ["enterprise.read"] });
    await expectInvalidBody(
      rolePermissionsInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exactly 4096 body characters", async () => {
    const payload = JSON.stringify({ permissions: ["enterprise.read"] });

    await expect(
      rolePermissionsInputFromRequest(
        new Request("https://api.digentra.example/role-permissions", {
          body: new TextEncoder().encode(payload),
          method: "PATCH"
        })
      )
    ).resolves.toEqual({ permissions: ["enterprise.read"] });
    await expect(
      rolePermissionsInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ permissions: ["enterprise.read"] });
  });

  it("accepts the exact declared content length boundary", async () => {
    await expect(
      rolePermissionsInputFromRequest(
        jsonRequest(JSON.stringify({ permissions: ["enterprise.read"] }), {
          "Content-Length": "4096"
        })
      )
    ).resolves.toEqual({ permissions: ["enterprise.read"] });
  });
});
