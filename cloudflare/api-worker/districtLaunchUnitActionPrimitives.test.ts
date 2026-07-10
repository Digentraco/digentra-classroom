import { describe, expect, it } from "vitest";

import { districtLaunchUnitActionInputFromRequest } from "./districtLaunchUnitActionPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function jsonRequest(body: string, headers: HeadersInit = {}): Request {
  return new Request(
    "https://api.digentra.example/api/enterprise/district-launch-console/actions",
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

  throw new Error("expected district launch unit action body rejection");
}

describe("Worker district launch unit action primitives", () => {
  it("accepts every action and normalizes organization unit ids and notes", async () => {
    const actions = [
      "activate_unit",
      "pause_unit",
      "create_capacity_plan",
      "open_review_triage"
    ] as const;
    for (const action of actions) {
      await expect(
        districtLaunchUnitActionInputFromRequest(
          jsonRequest(JSON.stringify({
            action,
            note: "  district review complete  ",
            organizationUnitId: "  ou.school:01  "
          }))
        )
      ).resolves.toEqual({
        action,
        note: "district review complete",
        organizationUnitId: "ou.school:01"
      });
    }
  });

  it("accepts absent, null, and blank notes without materializing them", async () => {
    for (const body of [
      { action: "activate_unit", organizationUnitId: "ou_school" },
      { action: "activate_unit", note: null, organizationUnitId: "ou_school" },
      { action: "activate_unit", note: "   ", organizationUnitId: "ou_school" }
    ]) {
      await expect(
        districtLaunchUnitActionInputFromRequest(jsonRequest(JSON.stringify(body)))
      ).resolves.toEqual({ action: "activate_unit", organizationUnitId: "ou_school" });
    }
  });

  it("accepts exact organization unit and note boundaries", async () => {
    const organizationUnitId = "o".repeat(160);
    const note = "n".repeat(500);

    await expect(
      districtLaunchUnitActionInputFromRequest(
        jsonRequest(JSON.stringify({ action: "pause_unit", note, organizationUnitId }))
      )
    ).resolves.toEqual({ action: "pause_unit", note, organizationUnitId });
  });

  it("rejects missing, unknown, identity, and secret-bearing fields", async () => {
    for (const body of [
      {},
      { organizationUnitId: "ou_school" },
      { action: "activate_unit" },
      { action: "activate_unit", organizationUnitId: "ou_school", unexpected: true },
      { action: "activate_unit", organizationUnitId: "ou_school", tenantId: "spoofed" },
      { action: "activate_unit", organizationUnitId: "ou_school", userId: "spoofed" },
      { action: "activate_unit", organizationUnitId: "ou_school", apiKey: "fixture-value" }
    ]) {
      await expectInvalidBody(
        districtLaunchUnitActionInputFromRequest(jsonRequest(JSON.stringify(body)))
      );
    }
  });

  it("rejects invalid actions", async () => {
    for (const action of [undefined, null, true, 0, {}, [], "", "activate", "ACTIVATE_UNIT"]) {
      await expectInvalidBody(
        districtLaunchUnitActionInputFromRequest(
          jsonRequest(JSON.stringify({ action, organizationUnitId: "ou_school" }))
        )
      );
    }
  });

  it("rejects invalid organization unit ids and notes", async () => {
    for (const organizationUnitId of [
      undefined,
      null,
      true,
      0,
      {},
      [],
      "",
      "   ",
      "../school",
      "o".repeat(161)
    ]) {
      await expectInvalidBody(
        districtLaunchUnitActionInputFromRequest(
          jsonRequest(JSON.stringify({ action: "activate_unit", organizationUnitId }))
        )
      );
    }
    for (const note of [true, 0, {}, [], "unsafe\nvalue", "n".repeat(501)]) {
      await expectInvalidBody(
        districtLaunchUnitActionInputFromRequest(
          jsonRequest(JSON.stringify({ action: "activate_unit", note, organizationUnitId: "ou" }))
        )
      );
    }
  });

  it("rejects malformed and non-object JSON roots", async () => {
    await expectInvalidBody(districtLaunchUnitActionInputFromRequest(jsonRequest("{")));
    for (const root of [null, [], "value", 0, true]) {
      await expectInvalidBody(
        districtLaunchUnitActionInputFromRequest(jsonRequest(JSON.stringify(root)))
      );
    }
  });

  it("rejects non-JSON content and oversized declared or actual bodies", async () => {
    await expectInvalidBody(
      districtLaunchUnitActionInputFromRequest(
        new Request("https://api.digentra.example/district-launch/actions", {
          body: JSON.stringify({ action: "activate_unit", organizationUnitId: "ou" }),
          headers: { "Content-Type": "text/plain" },
          method: "POST"
        })
      )
    );
    await expectInvalidBody(
      districtLaunchUnitActionInputFromRequest(
        new Request("https://api.digentra.example/district-launch/actions", {
          headers: { "Content-Length": "4097" },
          method: "POST"
        })
      )
    );
    const payload = JSON.stringify({ action: "activate_unit", organizationUnitId: "ou" });
    await expectInvalidBody(
      districtLaunchUnitActionInputFromRequest(jsonRequest(payload.padEnd(4097, " ")))
    );
  });

  it("accepts missing content type and exact declared and actual body boundaries", async () => {
    const payload = JSON.stringify({ action: "activate_unit", organizationUnitId: "ou" });

    await expect(
      districtLaunchUnitActionInputFromRequest(
        new Request("https://api.digentra.example/district-launch/actions", {
          body: new TextEncoder().encode(payload),
          method: "POST"
        })
      )
    ).resolves.toEqual({ action: "activate_unit", organizationUnitId: "ou" });
    await expect(
      districtLaunchUnitActionInputFromRequest(jsonRequest(payload.padEnd(4096, " ")))
    ).resolves.toEqual({ action: "activate_unit", organizationUnitId: "ou" });
    await expect(
      districtLaunchUnitActionInputFromRequest(
        jsonRequest(payload, { "Content-Length": "4096" })
      )
    ).resolves.toEqual({ action: "activate_unit", organizationUnitId: "ou" });
  });
});
