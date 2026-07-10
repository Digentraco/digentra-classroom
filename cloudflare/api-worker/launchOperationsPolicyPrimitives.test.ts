import { describe, expect, it } from "vitest";

import { launchOperationsPolicyInputFromRequest } from "./launchOperationsPolicyPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const validPolicy = {
  autoReviewEnabled: true,
  dueSoonHours: 24,
  escalateOverdueHours: 48,
  notifyOnDueSoon: true,
  notifyOnOverdue: true
};

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/launch-operations-policy",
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

  throw new Error("expected launch operations policy body rejection");
}

describe("Worker launch operations policy primitives", () => {
  it("accepts and preserves a complete launch operations policy", async () => {
    await expect(
      launchOperationsPolicyInputFromRequest(jsonRequest(JSON.stringify(validPolicy)))
    ).resolves.toEqual(validPolicy);
  });

  it("accepts exact hour boundaries and independent boolean values", async () => {
    const lowerBoundary = {
      autoReviewEnabled: false,
      dueSoonHours: 1,
      escalateOverdueHours: 1,
      notifyOnDueSoon: false,
      notifyOnOverdue: true
    };
    const upperBoundary = {
      autoReviewEnabled: true,
      dueSoonHours: 168,
      escalateOverdueHours: 720,
      notifyOnDueSoon: true,
      notifyOnOverdue: false
    };

    await expect(
      launchOperationsPolicyInputFromRequest(jsonRequest(JSON.stringify(lowerBoundary)))
    ).resolves.toEqual(lowerBoundary);
    await expect(
      launchOperationsPolicyInputFromRequest(jsonRequest(JSON.stringify(upperBoundary)))
    ).resolves.toEqual(upperBoundary);
  });

  it("rejects missing, unknown, identity, and secret fields", async () => {
    const { notifyOnOverdue: _omitted, ...missingField } = validPolicy;

    for (const body of [
      missingField,
      { ...validPolicy, unexpected: true },
      { ...validPolicy, tenantId: "tenant_spoofed" },
      { ...validPolicy, userId: "user_spoofed" },
      { ...validPolicy, apiKey: "raw-secret" }
    ]) {
      await expectInvalidBody(
        launchOperationsPolicyInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects non-boolean policy switches", async () => {
    for (const key of [
      "autoReviewEnabled",
      "notifyOnDueSoon",
      "notifyOnOverdue"
    ] as const) {
      for (const value of [null, 0, 1, "true", {}, []]) {
        await expectInvalidBody(
          launchOperationsPolicyInputFromRequest(
            jsonRequest(JSON.stringify({ ...validPolicy, [key]: value }))
          )
        );
      }
    }
  });

  it("rejects invalid due-soon hour values", async () => {
    for (const dueSoonHours of [null, "24", 0, 169, 1.5, true, {}, []]) {
      await expectInvalidBody(
        launchOperationsPolicyInputFromRequest(
          jsonRequest(JSON.stringify({ ...validPolicy, dueSoonHours }))
        )
      );
    }
  });

  it("rejects invalid escalation hour values", async () => {
    for (const escalateOverdueHours of [null, "48", 0, 721, 1.5, false, {}, []]) {
      await expectInvalidBody(
        launchOperationsPolicyInputFromRequest(
          jsonRequest(JSON.stringify({ ...validPolicy, escalateOverdueHours }))
        )
      );
    }
  });

  it("rejects empty, malformed, and non-object JSON roots", async () => {
    await expectInvalidBody(launchOperationsPolicyInputFromRequest(jsonRequest("")));
    await expectInvalidBody(launchOperationsPolicyInputFromRequest(jsonRequest("{")));

    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        launchOperationsPolicyInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      launchOperationsPolicyInputFromRequest(
        new Request("https://api.digentra.example/launch-operations-policy", {
          body: JSON.stringify(validPolicy),
          headers: { "Content-Type": "text/plain" },
          method: "PATCH"
        })
      )
    );
    await expectInvalidBody(
      launchOperationsPolicyInputFromRequest(
        new Request("https://api.digentra.example/launch-operations-policy", {
          headers: { "Content-Length": "4097" },
          method: "PATCH"
        })
      )
    );
    const payload = JSON.stringify(validPolicy);
    await expectInvalidBody(
      launchOperationsPolicyInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify(validPolicy);

    await expect(
      launchOperationsPolicyInputFromRequest(
        new Request("https://api.digentra.example/launch-operations-policy", {
          body: new TextEncoder().encode(payload),
          method: "PATCH"
        })
      )
    ).resolves.toEqual(validPolicy);
    await expect(
      launchOperationsPolicyInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual(validPolicy);
    await expect(
      launchOperationsPolicyInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual(validPolicy);
  });
});
