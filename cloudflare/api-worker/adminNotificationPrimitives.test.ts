import { describe, expect, it } from "vitest";
import {
  adminNotificationStatuses,
  adminNotificationStatusInputFromRequest,
  adminNotificationWritableStatuses
} from "./adminNotificationPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

async function expectInvalidBody(request: Request): Promise<void> {
  try {
    await adminNotificationStatusInputFromRequest(request);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_request_body",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid admin notification body rejection");
}

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/admin/notifications/notification_001",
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

describe("Worker admin notification primitives", () => {
  it("owns the complete and writable notification status vocabularies", () => {
    expect([...adminNotificationStatuses]).toEqual(["unread", "read", "resolved"]);
    expect([...adminNotificationWritableStatuses]).toEqual(["read", "resolved"]);
  });

  it.each(["read", "resolved"] as const)("accepts the writable %s status", async (status) => {
    await expect(
      adminNotificationStatusInputFromRequest(jsonRequest(JSON.stringify({ status })))
    ).resolves.toEqual({ status });
  });

  it("rejects unread, missing, unsupported, and null statuses", async () => {
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "unread" })));
    await expectInvalidBody(jsonRequest("{}"));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: "archived" })));
    await expectInvalidBody(jsonRequest(JSON.stringify({ status: null })));
  });

  it("rejects malformed structures and unknown keys", async () => {
    await expectInvalidBody(jsonRequest("{"));
    await expectInvalidBody(jsonRequest("[]"));
    await expectInvalidBody(
      jsonRequest(JSON.stringify({ status: "read", tenantId: "tenant_other" }))
    );
  });

  it("enforces JSON content type and declared request bounds", async () => {
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/admin/notifications/notification_001",
        {
          body: "{}",
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        }
      )
    );
    await expectInvalidBody(
      new Request(
        "https://api.digentra.example/api/enterprise/admin/notifications/notification_001",
        {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        }
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ status: "resolved" });

    await expect(
      adminNotificationStatusInputFromRequest(
        jsonRequest(`${payload}${" ".repeat(4096 - payload.length)}`)
      )
    ).resolves.toEqual({ status: "resolved" });
    await expectInvalidBody(
      jsonRequest(`${payload}${" ".repeat(4097 - payload.length)}`)
    );
  });
});
