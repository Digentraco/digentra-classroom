import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  parseEnterpriseJsonPayload,
  parseEnterpriseResponse,
  parseEnterpriseResponsePayload,
  parseEnterpriseSnapshotResponse,
  parseEnterpriseResultWithSnapshot
} from "./enterpriseApiResponse";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseSnapshot } from "./types";

describe("enterprise API response parsing", () => {
  it("normalizes nested snapshots on result payloads", async () => {
    const response = Response.json({
      success: true,
      result: {
        snapshot: enterpriseSnapshot,
        completedChecklistItemIds: ["step_launch_roster"]
      }
    });

    const result = await parseEnterpriseResultWithSnapshot<{
      snapshot: EnterpriseSnapshot;
      completedChecklistItemIds: string[];
    }>(response, {
      normalizeSnapshot: (snapshot) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          name: "Normalized Tenant"
        }
      })
    });

    expect(result.completedChecklistItemIds).toEqual(["step_launch_roster"]);
    expect(result.snapshot.tenant.name).toBe("Normalized Tenant");
  });

  it("uses API error messages when result payload validation fails", async () => {
    const response = Response.json(
      {
        success: false,
        error: "Launch readiness is blocked."
      },
      {
        status: 409
      }
    );

    await expect(
      parseEnterpriseResultWithSnapshot<{ snapshot: EnterpriseSnapshot }>(response)
    ).rejects.toThrow(new EnterpriseApiError("Launch readiness is blocked."));
  });

  it("uses domain-specific fallback messages when the API omits an error", async () => {
    const response = Response.json(
      {
        success: false
      },
      {
        status: 502
      }
    );

    await expect(
      parseEnterpriseResultWithSnapshot<{ snapshot: EnterpriseSnapshot }>(response, {
        failureMessagePrefix: "LMS readiness hardening"
      })
    ).rejects.toThrow("LMS readiness hardening failed with status 502.");
  });

  it("rejects invalid JSON before payload validation", async () => {
    const response = new Response("<!DOCTYPE html><title>Expo</title>", {
      headers: {
        "content-type": "text/html"
      },
      status: 200
    });

    await expect(parseEnterpriseJsonPayload(response)).rejects.toThrow(
      "Enterprise API returned the web app instead of JSON."
    );
  });

  it("normalizes top-level snapshots through the existing response parser", async () => {
    const response = Response.json({
      success: true,
      snapshot: enterpriseSnapshot
    });

    const snapshot = await parseEnterpriseResponsePayload<EnterpriseSnapshot>(
      response,
      "snapshot",
      {
        normalizeSnapshot: (input) => ({
          ...input,
          tenant: {
            ...input.tenant,
            name: "Top Level Normalized"
          }
        })
      }
    );

    expect(snapshot.tenant.name).toBe("Top Level Normalized");
  });

  it("normalizes keyed enterprise response payloads with enterprise defaults", async () => {
    const response = Response.json({
      success: true,
      auth: {
        snapshot: {
          ...enterpriseSnapshot,
          branding: undefined
        },
        session: {
          id: "session_test",
          userId: enterpriseSnapshot.user.id,
          createdAt: new Date().toISOString()
        }
      }
    });

    const auth = await parseEnterpriseResponse<{
      snapshot: EnterpriseSnapshot;
      session: { id: string };
    }>(response, "auth");

    expect(auth.snapshot.branding).toEqual(enterpriseSnapshot.branding);
    expect(auth.session.id).toBe("session_test");
  });

  it("normalizes top-level snapshot responses with enterprise defaults", async () => {
    const response = Response.json({
      success: true,
      snapshot: {
        ...enterpriseSnapshot,
        branding: undefined
      }
    });

    const snapshot = await parseEnterpriseSnapshotResponse(response);

    expect(snapshot.branding).toEqual(enterpriseSnapshot.branding);
  });
});
