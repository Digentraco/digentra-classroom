import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clerkWebhookDataId,
  clerkWebhookEventFromRawBody,
  clerkWebhookOutboxPayload,
  clerkWebhookPayloadFromRequest,
  clerkWebhookRawBodyFromRequest,
  clerkWebhookTenantExternalKey,
  sanitizeClerkWebhookHeadersForPersistence,
  sanitizeClerkWebhookPayloadForPersistence,
  verifyWorkerClerkWebhookSignature,
  workerClerkWebhookMaxDepth,
  workerClerkWebhookMaxEntries,
  workerClerkWebhookPayloadMaxBytes,
  type WorkerClerkWebhookEvent
} from "./clerkWebhookPrimitives";

class ClerkWebhookTestError extends Error {
  constructor(
    readonly status: 400 | 401 | 409,
    readonly code: string
  ) {
    super(code);
  }
}

const createError = (status: 400 | 401 | 409, code: string) =>
  new ClerkWebhookTestError(status, code);

const secretBytes = Buffer.from("unit-clerk-webhook-secret-2026", "utf8");
const webhookSecret = `whsec_${secretBytes.toString("base64")}`;
const nowMs = 1_800_000_000_000;
const currentTimestamp = String(Math.floor(nowMs / 1000));

function signedWebhookInput(
  rawBody: string,
  input: {
    secret?: string;
    svixId?: string;
    svixTimestamp?: string;
  } = {}
) {
  const svixId = input.svixId ?? "msg_clerk_primitives_001";
  const svixTimestamp = input.svixTimestamp ?? currentTimestamp;
  const signature = createHmac("sha256", secretBytes)
    .update(`${svixId}.${svixTimestamp}.${rawBody}`, "utf8")
    .digest("base64");

  return {
    createError,
    rawBody,
    secret: input.secret ?? webhookSecret,
    svixId,
    svixSignature: `v1,${signature}`,
    svixTimestamp
  };
}

function validEvent(
  overrides: Partial<WorkerClerkWebhookEvent> = {}
): WorkerClerkWebhookEvent {
  return {
    data: {
      id: "user_clerk_001",
      private_metadata: {
        digentraTenantId: "tenant_northview"
      }
    },
    object: "event",
    type: "user.updated",
    ...overrides
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Worker Clerk webhook primitives", () => {
  it("accepts a bounded JSON body and preserves its exact signed bytes", async () => {
    const rawBody = JSON.stringify(validEvent());
    const request = new Request("https://api.example.test/clerk", {
      body: rawBody,
      headers: {
        "Content-Length": String(rawBody.length),
        "Content-Type": "application/json; charset=utf-8"
      },
      method: "POST"
    });

    await expect(clerkWebhookRawBodyFromRequest(request)).resolves.toBe(rawBody);
  });

  it("rejects missing JSON content type, empty bodies, and declared oversized bodies", async () => {
    await expect(
      clerkWebhookRawBodyFromRequest(
        new Request("https://api.example.test/clerk", {
          body: "{}",
          method: "POST"
        })
      )
    ).rejects.toThrow("invalid_clerk_webhook_payload");

    await expect(
      clerkWebhookRawBodyFromRequest(
        new Request("https://api.example.test/clerk", {
          body: " ",
          headers: { "Content-Type": "application/json" },
          method: "POST"
        })
      )
    ).rejects.toThrow("invalid_clerk_webhook_payload");

    await expect(
      clerkWebhookRawBodyFromRequest(
        new Request("https://api.example.test/clerk", {
          body: "{}",
          headers: {
            "Content-Length": String(workerClerkWebhookPayloadMaxBytes + 1),
            "Content-Type": "application/json"
          },
          method: "POST"
        })
      )
    ).rejects.toThrow("invalid_clerk_webhook_payload");
  });

  it("parses only bounded Clerk event objects with a record data payload", () => {
    expect(clerkWebhookEventFromRawBody(JSON.stringify(validEvent()))).toEqual(
      validEvent()
    );

    for (const invalidPayload of [
      "not-json",
      JSON.stringify([]),
      JSON.stringify({ data: null, type: "user.updated" }),
      JSON.stringify({ data: {}, type: "" }),
      JSON.stringify({ data: {}, type: "invalid event type" }),
      '{"data":{"value":1e999},"type":"user.updated"}'
    ]) {
      expect(() => clerkWebhookEventFromRawBody(invalidPayload)).toThrow(
        "invalid_clerk_webhook_payload"
      );
    }
  });

  it("fails closed when webhook structure exceeds depth, entry, or string limits", () => {
    let nested: Record<string, unknown> = {};

    for (let depth = 0; depth <= workerClerkWebhookMaxDepth; depth += 1) {
      nested = { nested };
    }

    expect(() =>
      clerkWebhookEventFromRawBody(
        JSON.stringify({ data: nested, type: "user.updated" })
      )
    ).toThrow("invalid_clerk_webhook_payload");

    expect(() =>
      clerkWebhookEventFromRawBody(
        JSON.stringify({
          data: { values: Array.from({ length: workerClerkWebhookMaxEntries + 1 }, () => 1) },
          type: "user.updated"
        })
      )
    ).toThrow("invalid_clerk_webhook_payload");

    expect(() =>
      clerkWebhookEventFromRawBody(
        JSON.stringify({
          data: { value: "x".repeat(64_001) },
          type: "user.updated"
        })
      )
    ).toThrow("invalid_clerk_webhook_payload");
  });

  it("returns the parsed event together with the unchanged signature body", async () => {
    const rawBody = JSON.stringify(validEvent());
    const request = new Request("https://api.example.test/clerk", {
      body: rawBody,
      headers: { "Content-Type": "application/json" },
      method: "POST"
    });

    await expect(clerkWebhookPayloadFromRequest(request)).resolves.toEqual({
      event: validEvent(),
      rawBody
    });
  });

  it("accepts a current Svix HMAC including a valid signature among rotations", async () => {
    vi.spyOn(Date, "now").mockReturnValue(nowMs);
    const rawBody = JSON.stringify(validEvent());
    const input = signedWebhookInput(rawBody);

    await expect(verifyWorkerClerkWebhookSignature(input)).resolves.toBeUndefined();
    await expect(
      verifyWorkerClerkWebhookSignature({
        ...input,
        svixSignature: `v1,${"A".repeat(44)} ${input.svixSignature}`
      })
    ).resolves.toBeUndefined();
  });

  it("rejects absent or malformed signing secrets before accepting a signature", async () => {
    vi.spyOn(Date, "now").mockReturnValue(nowMs);
    const rawBody = JSON.stringify(validEvent());

    await expect(
      verifyWorkerClerkWebhookSignature({
        ...signedWebhookInput(rawBody),
        secret: ""
      })
    ).rejects.toMatchObject({
      code: "clerk_webhook_secret_not_configured",
      status: 409
    });

    await expect(
      verifyWorkerClerkWebhookSignature({
        ...signedWebhookInput(rawBody),
        secret: "whsec_%%%"
      })
    ).rejects.toMatchObject({
      code: "clerk_webhook_secret_invalid",
      status: 409
    });
  });

  it("rejects unsafe, stale, empty, and incorrect Svix signatures", async () => {
    vi.spyOn(Date, "now").mockReturnValue(nowMs);
    const rawBody = JSON.stringify(validEvent());
    const input = signedWebhookInput(rawBody);

    await expect(
      verifyWorkerClerkWebhookSignature({
        ...input,
        svixTimestamp: "9007199254740992"
      })
    ).rejects.toMatchObject({
      code: "clerk_webhook_timestamp_invalid",
      status: 400
    });

    await expect(
      verifyWorkerClerkWebhookSignature({
        ...input,
        svixTimestamp: String(Number(currentTimestamp) - 301)
      })
    ).rejects.toMatchObject({
      code: "clerk_webhook_timestamp_outside_replay_window",
      status: 401
    });

    await expect(
      verifyWorkerClerkWebhookSignature({ ...input, svixSignature: "" })
    ).rejects.toMatchObject({
      code: "clerk_webhook_signature_invalid",
      status: 400
    });

    await expect(
      verifyWorkerClerkWebhookSignature({
        ...input,
        svixSignature: `v1,${"A".repeat(44)}`
      })
    ).rejects.toMatchObject({
      code: "clerk_webhook_signature_invalid",
      status: 401
    });
  });

  it("derives tenant authority only from recognized private metadata", () => {
    expect(clerkWebhookTenantExternalKey(validEvent())).toBe("tenant_northview");
    expect(
      clerkWebhookTenantExternalKey(
        validEvent({
          data: {
            organization: {
              private_metadata: { tenant_id: "tenant_district" }
            }
          }
        })
      )
    ).toBe("tenant_district");
    expect(
      clerkWebhookTenantExternalKey(
        validEvent({ data: { public_metadata: { tenantId: "tenant_spoofed" } } })
      )
    ).toBeUndefined();
    expect(
      clerkWebhookTenantExternalKey(
        validEvent({ data: { private_metadata: { tenantId: "invalid tenant" } } })
      )
    ).toBeUndefined();
  });

  it("derives the stable Clerk object identifier without trusting unrelated fields", () => {
    expect(clerkWebhookDataId(validEvent())).toBe("user_clerk_001");
    expect(
      clerkWebhookDataId(validEvent({ data: { organization_id: "org_clerk_001" } }))
    ).toBe("org_clerk_001");
    expect(clerkWebhookDataId(validEvent({ data: { email: "private@example.test" } }))).toBeUndefined();
  });

  it("persists only a digest and bounded Clerk event metadata", async () => {
    const event = validEvent({
      data: {
        email_addresses: [{ email_address: "private@example.test" }],
        id: "user_clerk_001",
        object: "user",
        private_metadata: { digentraTenantId: "tenant_northview" }
      }
    });
    const rawBody = JSON.stringify(event);
    const payload = await sanitizeClerkWebhookPayloadForPersistence({
      event,
      rawBody,
      svixId: "msg_clerk_primitives_001",
      tenantExternalKey: "tenant_northview"
    });

    expect(payload).toMatchObject({
      dataId: "user_clerk_001",
      dataObject: "user",
      eventType: "user.updated",
      redacted: true,
      svixId: "msg_clerk_primitives_001",
      tenantId: "tenant_northview"
    });
    expect(payload.rawBodySha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(payload)).not.toContain("private@example.test");
    expect(JSON.stringify(payload)).not.toContain(rawBody);
  });

  it("allowlists persisted headers and excludes signatures, authorization, and cookies", () => {
    const persisted = sanitizeClerkWebhookHeadersForPersistence(
      new Headers({
        Authorization: "Bearer should-not-persist",
        Cookie: "session=should-not-persist",
        "Content-Type": "application/json",
        "svix-id": "msg_clerk_primitives_001",
        "svix-signature": "v1,should-not-persist",
        "svix-timestamp": currentTimestamp,
        "User-Agent": "Clerk-Webhook/1.0"
      })
    );

    expect(persisted).toEqual({
      "content-type": "application/json",
      redacted: true,
      "svix-id": "msg_clerk_primitives_001",
      "svix-timestamp": currentTimestamp,
      "user-agent": "Clerk-Webhook/1.0"
    });
  });

  it("builds a tenant-scoped outbox envelope without raw webhook material", () => {
    expect(
      clerkWebhookOutboxPayload({
        dataId: "user_clerk_001",
        eventType: "user.updated",
        svixId: "msg_clerk_primitives_001",
        tenantExternalKey: "tenant_northview",
        webhookEventId: "webhook_event_001"
      })
    ).toEqual({
      dataId: "user_clerk_001",
      eventType: "user.updated",
      providerKey: "clerk",
      svixId: "msg_clerk_primitives_001",
      tenantId: "tenant_northview",
      webhookEventId: "webhook_event_001"
    });
  });
});
