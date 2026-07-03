import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildEnterpriseClerkSsoExchangeInput,
  buildEnterpriseSsoCallbackExchangeInput,
  buildEnterpriseSsoCallbackState,
  resolveEnterpriseClerkOrganizationActivation,
  sanitizeEnterpriseSsoCallbackUrl
} from "./enterpriseSsoCallbackState";

describe("enterprise SSO callback state", () => {
  it("keeps callback session parameters out of client runtime authority", () => {
    const state = buildEnterpriseSsoCallbackState(
      {
        request_id: "req_sso_callback",
        session_id: "session_secret_123",
        actor_id: "teacher_001",
        tenant_id: "tenant_northview"
      },
      enterpriseSnapshot
    );

    expect(state).toMatchObject({
      status: "pending",
      title: "Production SSO Callback Pending",
      requestId: "req_sso_callback",
      tenantId: "tenant_northview",
      accountSelection: {
        tenantId: "tenant_northview",
        tenantName: enterpriseSnapshot.tenant.name,
        primaryDomain: enterpriseSnapshot.tenant.primaryDomain,
        source: "callback"
      }
    });
    expect(state).not.toHaveProperty("sessionId");
    expect(state).not.toHaveProperty("actorId");
    expect(state.message).toContain("Backend session exchange");
    expect(state.message).not.toContain("session_secret_123");
    expect(state.message).not.toContain("teacher_001");
  });

  it("builds a backend-only SSO exchange payload from safe callback claims", () => {
    const idToken = [
      "eyJhbGciOiJSUzI1NiJ9",
      "eyJzdWIiOiJzdGFmZl8wMDEifQ",
      "signature_123"
    ].join(".");
    const params = {
      request_id: "req_sso_callback",
      tenant_id: "tenant_northview",
      id_token: idToken,
      session_id: "session_spoof",
      actor_id: "actor_spoof",
      email: "staff@northview.edu",
      name: "Northview Staff",
      groups: "northview-admins,security-team"
    };
    const state = buildEnterpriseSsoCallbackState(params, enterpriseSnapshot);
    const exchangeInput = buildEnterpriseSsoCallbackExchangeInput(
      params,
      state,
      "SSO callback test"
    );

    expect(exchangeInput).toEqual({
      claims: {
        groups: ["northview-admins", "security-team"]
      },
      deviceName: "SSO callback test",
      email: "staff@northview.edu",
      idToken,
      name: "Northview Staff",
      requestId: "req_sso_callback",
      tenantId: "tenant_northview"
    });
    expect(state).not.toHaveProperty("sessionId");
    expect(state).not.toHaveProperty("actorId");
    expect(JSON.stringify(state)).not.toContain(idToken);
  });

  it("does not exchange failed callbacks or malformed token payloads", () => {
    const failedState = buildEnterpriseSsoCallbackState(
      {
        error: "access_denied",
        tenant_id: "tenant_northview",
        id_token: "header.payload.signature"
      },
      enterpriseSnapshot
    );
    const malformedState = buildEnterpriseSsoCallbackState(
      {
        tenant_id: "tenant_northview",
        id_token: "raw-secret-token",
        login_hint: "not an email"
      },
      enterpriseSnapshot
    );

    expect(
      buildEnterpriseSsoCallbackExchangeInput(
        {
          error: "access_denied",
          tenant_id: "tenant_northview",
          id_token: "header.payload.signature"
        },
        failedState
      )
    ).toBeUndefined();
    expect(
      buildEnterpriseSsoCallbackExchangeInput(
        {
          tenant_id: "tenant_northview",
          id_token: "raw-secret-token",
          login_hint: "not an email"
        },
        malformedState
      )
    ).toBeUndefined();
  });

  it("builds a backend-only exchange payload from an active Clerk session JWT", () => {
    const idToken = [
      "eyJhbGciOiJSUzI1NiJ9",
      "eyJzdWIiOiJjbGVya191c2VyXzAwMSJ9",
      "signature_123"
    ].join(".");
    const state = buildEnterpriseSsoCallbackState(
      {
        request_id: "req_clerk_session",
        tenant_id: "tenant_northview"
      },
      enterpriseSnapshot
    );
    const exchangeInput = buildEnterpriseClerkSsoExchangeInput({
      callbackState: state,
      deviceName: "Clerk callback test",
      idToken
    });

    expect(exchangeInput).toEqual({
      deviceName: "Clerk callback test",
      idToken,
      requestId: "req_clerk_session",
      tenantId: "tenant_northview"
    });
    expect(JSON.stringify(state)).not.toContain(idToken);
  });

  it("does not exchange Clerk session tokens for failed callbacks or malformed JWTs", () => {
    const failedState = buildEnterpriseSsoCallbackState(
      {
        error: "access_denied",
        tenant_id: "tenant_northview"
      },
      enterpriseSnapshot
    );
    const pendingState = buildEnterpriseSsoCallbackState(
      {
        tenant_id: "tenant_northview"
      },
      enterpriseSnapshot
    );

    expect(
      buildEnterpriseClerkSsoExchangeInput({
        callbackState: failedState,
        idToken: "header.payload.signature"
      })
    ).toBeUndefined();
    expect(
      buildEnterpriseClerkSsoExchangeInput({
        callbackState: pendingState,
        idToken: "raw-secret-token"
      })
    ).toBeUndefined();
  });

  it("requires a Clerk organization membership mapped to the callback tenant", () => {
    expect(
      resolveEnterpriseClerkOrganizationActivation({
        activeOrganizationId: "org_northview",
        tenantId: "tenant_northview",
        memberships: [
          {
            organization: {
              id: "org_northview",
              publicMetadata: {
                digentra_tenant_id: "tenant_northview"
              }
            }
          }
        ]
      })
    ).toEqual({
      organizationId: "org_northview",
      status: "active"
    });

    expect(
      resolveEnterpriseClerkOrganizationActivation({
        activeOrganizationId: null,
        tenantId: "tenant_northview",
        memberships: [
          {
            organization: {
              id: "org_northview"
            },
            publicMetadata: {
              digentra_tenant_id: "tenant_northview"
            }
          }
        ]
      })
    ).toEqual({
      organizationId: "org_northview",
      status: "activate"
    });

    expect(
      resolveEnterpriseClerkOrganizationActivation({
        activeOrganizationId: null,
        tenantId: "tenant_northview",
        memberships: [
          {
            organization: {
              id: "org_other",
              publicMetadata: {
                digentra_tenant_id: "tenant_other"
              }
            }
          }
        ]
      })
    ).toEqual({ status: "missing_membership" });
  });

  it("maps IdP callback errors to safe operator messages", () => {
    const state = buildEnterpriseSsoCallbackState(
      {
        code: "authorization_code_should_not_render",
        error: "invalid_state",
        error_description: "raw provider state mismatch including token abc",
        request_id: "req_state"
      },
      enterpriseSnapshot
    );

    expect(state).toMatchObject({
      status: "failed",
      title: "Production SSO Callback Error",
      requestId: "req_state",
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(state.message).toBe("The identity provider callback state could not be verified.");
    expect(state.message).not.toContain("authorization_code_should_not_render");
    expect(state.message).not.toContain("token abc");
  });

  it("maps IdP MFA and step-up errors to a redacted recovery state", () => {
    const state = buildEnterpriseSsoCallbackState(
      {
        error: "mfa_required",
        error_description: "provider says send otp token 123456",
        request_id: "req_mfa_recovery",
        tenant_id: "tenant_northview"
      },
      enterpriseSnapshot
    );

    expect(state).toMatchObject({
      status: "failed",
      title: "Production SSO Step-up Required",
      recoveryActionLabel: "Retry SSO Handoff",
      recoveryKind: "step_up_mfa",
      recoveryTitle: "MFA recovery",
      requestId: "req_mfa_recovery",
      tenantId: "tenant_northview"
    });
    expect(state.message).toContain("requires MFA");
    expect(state.recoveryMessage).toContain("Raw provider details are redacted");
    expect(state.message).not.toContain("123456");
    expect(state.recoveryMessage).not.toContain("provider says");
  });

  it("maps IdP account assignment failures to the access review handoff route", () => {
    const state = buildEnterpriseSsoCallbackState(
      {
        error: "access_review_required",
        error_description: "raw provider group claim should not render",
        request_id: "req_access_review",
        tenant_id: "tenant_northview",
        actor_id: "teacher_001"
      },
      enterpriseSnapshot
    );

    expect(state).toMatchObject({
      accessReviewRoute: "/access-control?focus=access-review&request_id=req_access_review",
      recoveryActionLabel: "Open Access Review",
      recoveryKind: "access_review",
      recoveryTitle: "Account access review handoff",
      status: "failed",
      title: "Production SSO Access Review Required"
    });
    expect(state).not.toHaveProperty("actorId");
    expect(state.message).toBe(
      "This account needs an administrator access review before a tenant session can continue."
    );
    expect(state.message).not.toContain("group claim");
    expect(state.recoveryMessage).not.toContain("raw provider");
  });

  it("keeps only allow-listed callback history parameters", () => {
    const scrubbedUrl = sanitizeEnterpriseSsoCallbackUrl(
      "https://app.digentra.example/sso-callback?requestId=req_safe&tenantId=tenant_northview&actor_id=raw_actor_claim&userId=raw_user_claim&code=raw_authorization_code&id_token=raw_id_token&access_token=raw_access_token&refreshToken=raw_refresh_token&client_secret=raw_client_secret&session_token=raw_session_token&redirect_uri=https%3A%2F%2Fevil.example%2Fcallback%3Ftoken%3Draw_nested_token&login_hint=teacher@example.edu&custom_secret=raw_unknown_secret&error=raw_error_token#error_description=raw_fragment_error&access_token=raw_fragment_token&state=raw_fragment_state"
    );

    expect(scrubbedUrl).toBe(
      "/sso-callback?request_id=req_safe&tenant_id=tenant_northview"
    );
    expect(scrubbedUrl).not.toContain("raw_authorization_code");
    expect(scrubbedUrl).not.toContain("raw_id_token");
    expect(scrubbedUrl).not.toContain("raw_access_token");
    expect(scrubbedUrl).not.toContain("raw_refresh_token");
    expect(scrubbedUrl).not.toContain("raw_client_secret");
    expect(scrubbedUrl).not.toContain("raw_session_token");
    expect(scrubbedUrl).not.toContain("raw_actor_claim");
    expect(scrubbedUrl).not.toContain("raw_user_claim");
    expect(scrubbedUrl).not.toContain("raw_nested_token");
    expect(scrubbedUrl).not.toContain("raw_unknown_secret");
    expect(scrubbedUrl).not.toContain("raw_error_token");
    expect(scrubbedUrl).not.toContain("teacher@example.edu");
    expect(scrubbedUrl).not.toContain("raw_fragment_token");
    expect(scrubbedUrl).not.toContain("raw_fragment_error");
    expect(scrubbedUrl).not.toContain("#");
  });

  it("falls back when callback history cleanup receives a non-HTTP URL", () => {
    expect(
      sanitizeEnterpriseSsoCallbackUrl("javascript:alert('raw_access_token')")
    ).toBe("/sso-callback");
  });
});
