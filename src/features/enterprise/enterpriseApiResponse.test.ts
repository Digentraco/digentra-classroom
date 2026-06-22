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

  it("preserves structured API error metadata for clients", async () => {
    const details = [
      {
        field: "name",
        message: "Name is required.",
        code: "too_small"
      }
    ];
    const response = Response.json(
      {
        success: false,
        error: "Fallback validation message.",
        requestId: "req_payload",
        errorInfo: {
          code: "validation_error",
          message: "Request validation failed.",
          requestId: "req_error",
          status: 400,
          details
        }
      },
      {
        status: 400,
        headers: {
          "x-digentra-request-id": "req_header"
        }
      }
    );

    await expect(parseEnterpriseResponsePayload(response, "snapshot")).rejects.toMatchObject({
      name: "EnterpriseApiError",
      message: "Request validation failed.",
      code: "validation_error",
      requestId: "req_error",
      status: 400,
      details
    });
  });

  it("redacts secret-bearing API error payloads before client exceptions", async () => {
    const googleApiKey = "AIzaSyDClientGoogleProviderKey123456789012345";
    const githubToken = "ghp_1234567890abcdefABCDEF1234567890wxyz";
    const githubPat =
      "github_pat_1234567890abcdefghij_ZYXW1234567890abcdEFGH1234567890mnop";
    const awsAccessKey = "AKIA1234567890UVWXYZ";
    const response = Response.json(
      {
        success: false,
        error: "fallback accessToken=raw-fallback-token",
        requestId: "req_bad\nx-digentra-session-token:raw-request-id-token",
        errorInfo: {
          code: "validation_error",
          message: [
            "clientSecret=raw-client-secret",
            "Cookie: digentra_session=raw-cookie; other=raw-cookie-secondary",
            "SAMLResponse=raw-saml-response"
          ].join("\n"),
          requestId: "req_error\nx-digentra-session-token:raw-error-request-id-token",
          status: 400,
          details: [
            {
              field: "credentials.clientSecret",
              message:
                `authorizationHeader=raw-authorization-header csrfToken=raw-csrf-token xsrfToken=raw-xsrf-token GEMINI_API_KEY=${googleApiKey} FAL_KEY=fal-client-secret githubToken=${githubToken} pat=${githubPat} awsAccessKeyId=${awsAccessKey}`,
              setCookie: "__Host-digentra=raw-set-cookie; HttpOnly"
            }
          ]
        }
      },
      {
        status: 400,
        headers: {
          "x-digentra-request-id": "req header raw-header-token"
        }
      }
    );

    try {
      await parseEnterpriseResponsePayload(response, "snapshot");
      throw new Error("Expected enterprise API parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(EnterpriseApiError);

      const apiError = error as EnterpriseApiError;
      const serializedDetails = JSON.stringify(apiError.details);

      expect(apiError.message).toContain("[redacted]");
      expect(apiError.requestId).toBeUndefined();
      for (const unsafe of [
        "clientSecret",
        "raw-client-secret",
        "Cookie",
        "raw-cookie",
        "raw-cookie-secondary",
        "SAMLResponse",
        "raw-saml-response",
        "authorizationHeader",
        "raw-authorization-header",
        "csrfToken",
        "raw-csrf-token",
        "xsrfToken",
        "raw-xsrf-token",
        "setCookie",
        "raw-set-cookie",
        "raw-request-id-token",
        "raw-error-request-id-token",
        "raw-header-token",
        googleApiKey,
        "fal-client-secret",
        githubToken,
        githubPat,
        awsAccessKey
      ]) {
        expect(apiError.message).not.toContain(unsafe);
        expect(serializedDetails).not.toContain(unsafe);
      }
    }
  });

  it("redacts URL-encoded nested secret query material before client exceptions", async () => {
    const response = Response.json(
      {
        success: false,
        errorInfo: {
          code: "bad_gateway",
          message:
            "Provider redirect failed: redirect_uri=https%3A%2F%2Fidp.example%2Fcallback%3Faccess_token%3Draw-url-access-token%26refreshToken%3Draw-url-refresh-token%26clientSecret%3Draw-url-client-secret",
          requestId: "req_url_encoded_redaction",
          status: 502,
          details: [
            {
              field: "provider.redirect",
              message:
                "Relay URL https%3A%2F%2Fapp.example%2Fcallback%3FsessionId%3Draw-url-session-id%26setCookie%3Draw-url-set-cookie"
            }
          ]
        }
      },
      { status: 502 }
    );

    try {
      await parseEnterpriseResponsePayload(response, "snapshot");
      throw new Error("Expected enterprise API parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(EnterpriseApiError);

      const apiError = error as EnterpriseApiError;
      const serializedError = JSON.stringify({
        message: apiError.message,
        details: apiError.details
      });

      expect(serializedError).toContain("[redacted]");
      for (const unsafe of [
        "access_token",
        "raw-url-access-token",
        "refreshToken",
        "raw-url-refresh-token",
        "clientSecret",
        "raw-url-client-secret",
        "sessionId",
        "raw-url-session-id",
        "setCookie",
        "raw-url-set-cookie"
      ]) {
        expect(serializedError).not.toContain(unsafe);
      }
    }
  });

  it("supports API error objects without the legacy string error field", async () => {
    const response = Response.json(
      {
        success: false,
        error: {
          code: "not_found",
          message: "Enterprise tenant was not found.",
          requestId: "req_object",
          status: 404
        }
      },
      {
        status: 404
      }
    );

    await expect(parseEnterpriseResponsePayload(response, "snapshot")).rejects.toMatchObject({
      message: "Enterprise tenant was not found.",
      code: "not_found",
      requestId: "req_object",
      status: 404
    });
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
