import { describe, expect, it } from "vitest";

import { renewalReadinessHardeningInputFromRequest } from "./renewalReadinessHardeningPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/renewal-readiness/hardening",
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

  throw new Error("expected renewal readiness hardening body rejection");
}

describe("Worker renewal readiness hardening primitives", () => {
  it("accepts an empty command and preserves every independent boolean switch", async () => {
    await expect(
      renewalReadinessHardeningInputFromRequest(jsonRequest(""))
    ).resolves.toEqual({});
    await expect(
      renewalReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({
          acknowledgeCriticalRisks: false,
          acknowledgeWarnings: true,
          activateBilling: false,
          completeOpenWorkOrders: true,
          completeTeacherEnablement: true,
          publishAssignments: false,
          syncAssignmentsToLms: true
        }))
      )
    ).resolves.toEqual({
      acknowledgeCriticalRisks: false,
      acknowledgeWarnings: true,
      activateBilling: false,
      completeOpenWorkOrders: true,
      completeTeacherEnablement: true,
      publishAssignments: false,
      syncAssignmentsToLms: true
    });
  });

  it("normalizes notes and integration ids while preserving both export formats", async () => {
    for (const exportFormat of ["json", "csv"] as const) {
      await expect(
        renewalReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({
            exportFormat,
            lmsIntegrationId: "  lms.primary:01  ",
            note: "  renewal reviewed  "
          }))
        )
      ).resolves.toEqual({
        exportFormat,
        lmsIntegrationId: "lms.primary:01",
        note: "renewal reviewed"
      });
    }

    const lmsIntegrationId = "i".repeat(160);
    const note = "n".repeat(800);
    await expect(
      renewalReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ lmsIntegrationId, note }))
      )
    ).resolves.toEqual({ lmsIntegrationId, note });
  });

  it("accepts absent, null, and blank notes without materializing them", async () => {
    for (const body of [{}, { note: null }, { note: "   " }]) {
      await expect(
        renewalReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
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
      "syncAssignmentsToLms",
      "completeOpenWorkOrders"
    ] as const) {
      for (const value of [null, 0, 1, "true", {}, []]) {
        await expectInvalidBody(
          renewalReadinessHardeningInputFromRequest(
            jsonRequest(JSON.stringify({ [key]: value }))
          )
        );
      }
    }
  });

  it("rejects invalid export formats, integration ids, and notes", async () => {
    for (const exportFormat of [null, 0, true, {}, [], "", "xml", "JSON"]) {
      await expectInvalidBody(
        renewalReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ exportFormat }))
        )
      );
    }
    for (const lmsIntegrationId of [null, 0, true, {}, [], "", "   ", "../lms", "i".repeat(161)]) {
      await expectInvalidBody(
        renewalReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ lmsIntegrationId }))
        )
      );
    }
    for (const note of [0, true, {}, [], "unsafe\nvalue", "n".repeat(801)]) {
      await expectInvalidBody(
        renewalReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify({ note })))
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
        renewalReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects malformed and non-object JSON roots", async () => {
    await expectInvalidBody(
      renewalReadinessHardeningInputFromRequest(jsonRequest("{"))
    );
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        renewalReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      renewalReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/renewal-readiness/hardening", {
          body: JSON.stringify({ completeOpenWorkOrders: true }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      renewalReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/renewal-readiness/hardening", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ completeOpenWorkOrders: true });
    await expectInvalidBody(
      renewalReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ completeOpenWorkOrders: true });

    await expect(
      renewalReadinessHardeningInputFromRequest(
        new Request("https://api.digentra.example/renewal-readiness/hardening", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ completeOpenWorkOrders: true });
    await expect(
      renewalReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ completeOpenWorkOrders: true });
    await expect(
      renewalReadinessHardeningInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ completeOpenWorkOrders: true });
  });
});
