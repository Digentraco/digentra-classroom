import { describe, expect, it } from "vitest";
import {
  lmsReadinessHardeningInputFromRequest,
  optionalLmsReadinessBoolean
} from "./lmsReadinessPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/lms/readiness-hardening",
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

  throw new Error("expected invalid LMS readiness body rejection");
}

describe("Worker LMS readiness primitives", () => {
  it("preserves optional boolean values and rejects every non-boolean value", () => {
    expect(optionalLmsReadinessBoolean(undefined)).toBeUndefined();
    expect(optionalLmsReadinessBoolean(true)).toBe(true);
    expect(optionalLmsReadinessBoolean(false)).toBe(false);

    for (const value of [null, "true", 1, {}, []]) {
      expect(() => optionalLmsReadinessBoolean(value)).toThrow(
        WorkerAuthorizationError
      );
      try {
        optionalLmsReadinessBoolean(value);
      } catch (error) {
        expect(error).toMatchObject({ code: "invalid_request_body", status: 400 });
      }
    }
  });

  it("normalizes a complete readiness command without dropping explicit false values", async () => {
    await expect(
      lmsReadinessHardeningInputFromRequest(
        jsonRequest(
          JSON.stringify({
            completeChecklist: false,
            integrationId: "  lms.canvas:school-001  ",
            note: "  Reconcile failed LMS sync jobs.  ",
            retryFailedRuns: true,
            syncDeliveredAssignments: false
          })
        )
      )
    ).resolves.toEqual({
      completeChecklist: false,
      integrationId: "lms.canvas:school-001",
      note: "Reconcile failed LMS sync jobs.",
      retryFailedRuns: true,
      syncDeliveredAssignments: false
    });
  });

  it("accepts each actionable true flag and a note-only command", async () => {
    for (const key of [
      "completeChecklist",
      "retryFailedRuns",
      "syncDeliveredAssignments"
    ] as const) {
      await expect(
        lmsReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ [key]: true }))
        )
      ).resolves.toEqual({ [key]: true });
    }

    await expect(
      lmsReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ note: "  Readiness reviewed  " }))
      )
    ).resolves.toEqual({ note: "Readiness reviewed" });
  });

  it("rejects empty, integration-only, blank-note, and all-false commands", async () => {
    for (const body of [
      {},
      { integrationId: "lms_canvas_001" },
      { note: " " },
      {
        completeChecklist: false,
        retryFailedRuns: false,
        syncDeliveredAssignments: false
      }
    ]) {
      await expectInvalidBody(
        lmsReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("accepts exact integration identifier and note boundaries", async () => {
    const integrationId = "i".repeat(160);
    const note = "n".repeat(500);

    await expect(
      lmsReadinessHardeningInputFromRequest(
        jsonRequest(JSON.stringify({ integrationId, note }))
      )
    ).resolves.toEqual({ integrationId, note });
  });

  it("rejects malformed integration identifiers and unsafe or oversized notes", async () => {
    for (const body of [
      { integrationId: "lms integration", note: "reviewed" },
      { integrationId: "i".repeat(161), note: "reviewed" },
      { integrationId: 123, note: "reviewed" },
      { integrationId: null, note: "reviewed" },
      { note: "n".repeat(501) },
      { note: "unsafe\u0000note" },
      { note: 123 }
    ]) {
      await expectInvalidBody(
        lmsReadinessHardeningInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects unknown keys and tenant identity injection", async () => {
    for (const extra of [
      { tenantId: "tenant_spoofed" },
      { userId: "user_spoofed" },
      { unexpected: true }
    ]) {
      await expectInvalidBody(
        lmsReadinessHardeningInputFromRequest(
          jsonRequest(JSON.stringify({ note: "reviewed", ...extra }))
        )
      );
    }
  });

  it("rejects malformed JSON, non-object bodies, and non-JSON content", async () => {
    await expectInvalidBody(lmsReadinessHardeningInputFromRequest(jsonRequest("{")));
    await expectInvalidBody(lmsReadinessHardeningInputFromRequest(jsonRequest("[]")));
    await expectInvalidBody(
      lmsReadinessHardeningInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/lms/readiness-hardening",
          {
            body: JSON.stringify({ note: "reviewed" }),
            headers: { "Content-Type": "text/plain" },
            method: "POST"
          }
        )
      )
    );
  });

  it("accepts Content-Length 4096 and rejects larger declarations", async () => {
    const payload = JSON.stringify({ note: "reviewed" });

    await expect(
      lmsReadinessHardeningInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ note: "reviewed" });
    await expectInvalidBody(
      lmsReadinessHardeningInputFromRequest(
        new Request(
          "https://api.digentra.example/api/enterprise/lms/readiness-hardening",
          { headers: { "Content-Length": "4097" }, method: "POST" }
        )
      )
    );
  });

  it("accepts exactly 4096 body characters and rejects larger bodies", async () => {
    const payload = JSON.stringify({ note: "reviewed" });

    await expect(
      lmsReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ note: "reviewed" });
    await expectInvalidBody(
      lmsReadinessHardeningInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });
});
