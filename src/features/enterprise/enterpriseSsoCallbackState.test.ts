import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { buildEnterpriseSsoCallbackState } from "./enterpriseSsoCallbackState";

describe("enterprise SSO callback state", () => {
  it("builds a complete callback state without exposing the opaque session id", () => {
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
      status: "complete",
      title: "Production SSO Callback Complete",
      requestId: "req_sso_callback",
      tenantId: "tenant_northview",
      actorId: "teacher_001",
      sessionId: "session_secret_123",
      accountSelection: {
        tenantId: "tenant_northview",
        tenantName: enterpriseSnapshot.tenant.name,
        primaryDomain: enterpriseSnapshot.tenant.primaryDomain,
        source: "callback"
      }
    });
    expect(state.message).toContain("Enterprise session stored");
    expect(state.message).not.toContain("session_secret_123");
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
    expect(state.message).toBe(
      "This account needs an administrator access review before a tenant session can continue."
    );
    expect(state.message).not.toContain("group claim");
    expect(state.recoveryMessage).not.toContain("raw provider");
  });
});
