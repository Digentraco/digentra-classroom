import { describe, expect, it } from "vitest";

import { adoptionReadinessHardeningInputFromRequest } from "./adoptionReadinessHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/adoption-readiness/hardening",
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

  throw new Error("expected adoption readiness hardening body rejection");
}

describe("Worker adoption readiness hardening primitives", () => {
  it("accepts an empty command and preserves every independent boolean switch", async () => {
    await expect(
      adoptionReadinessHardeningInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      adoptionReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          acknowledgeCriticalRisks: false,
          acknowledgeWarnings: true,
          activateBilling: false,
          completeTeacherEnablement: true,
          publishAssignments: false,
          syncAssignmentsToLms: true
        }))
      )
    ).resolves.toEqual({
      acknowledgeCriticalRisks: false,
      acknowledgeWarnings: true,
      activateBilling: false,
      completeTeacherEnablement: true,
      publishAssignments: false,
      syncAssignmentsToLms: true
    });
  });

  it("normalizes notes and integration ids at their exact boundaries", async () => {
    await expect(
      adoptionReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          lmsIntegrationId: "  lms.primary:01  ",
          note: "  adoption reviewed  "
        }))
      )
    ).resolves.toEqual({
      lmsIntegrationId: "lms.primary:01",
      note: "adoption reviewed"
    });

    const lmsIntegrationId = "i".repeat(160);
    const note = "n".repeat(800);
    await expect(
      adoptionReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ lmsIntegrationId, note }))
      )
    ).resolves.toEqual({ lmsIntegrationId, note });
  });

  it("accepts absent, null, and blank notes without materializing them", async () => {
    for (const body of [{}, { note: null }, { note: "   " }]) {
      await expect(
        adoptionReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      ).resolves.toEqual({});
    }
  });

  it("rejects invalid readiness switch values", async () => {
    for (const key of [
      "activateBilling",
      "acknowledgeWarnings",
      "acknowledgeCriticalRisks",
      "publishAssignments",
      "completeTeacherEnablement",
      "syncAssignmentsToLms"
    ] as const) {
      for (const value of [null, 0, 1, "true", {}, []]) {
        await expectInvalidBody(
          adoptionReadinessHardeningInputFromRequest(
            jsonRequest(JSON.stringify({ [key]: value }))
          )
        );
      }
    }
  });

  it("rejects invalid integration ids and notes", async () => {
    for (const lmsIntegrationId of [null, 0, true, {}, [], "", "   ", "../lms", "i".repeat(161)]) {
      await expectInvalidBody(
        adoptionReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ lmsIntegrationId }))
        )
      );
    }
    for (const note of [0, true, {}, [], "unsafe\nvalue", "n".repeat(801)]) {
      await expectInvalidBody(
        adoptionReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
      );
    }
  });

  it("rejects unknown keys, identity injection, and secret fields", async () => {
    for (const body of [
      { unexpected: true },
      { tenantId: "tenant_spoofed" },
      { userId: "user_spoofed" },
      { organizationId: "org_spoofed" },
      { apiKey: "fixture-value" }
    ]) {
      await expectInvalidBody(
        adoptionReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects malformed and non-object JSON roots", async () => {
    await expectInvalidBody(
      adoptionReadinessHardeningInputFromRequest(jsonRequest("{"))
    );
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        adoptionReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      adoptionReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/adoption-readiness/hardening", {
          body: JSON.stringify({ publishAssignments: true }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      adoptionReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/adoption-readiness/hardening", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ publishAssignments: true });
    await expectInvalidBody(
      adoptionReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ publishAssignments: true });

    await expect(
      adoptionReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/adoption-readiness/hardening", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ publishAssignments: true });
    await expect(
      adoptionReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ publishAssignments: true });
    await expect(
      adoptionReadinessHardeningInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ publishAssignments: true });
  });
});
