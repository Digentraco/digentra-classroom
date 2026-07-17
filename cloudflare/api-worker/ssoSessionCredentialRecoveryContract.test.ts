import { describe, expect, it } from "vitest";
import {
  enterpriseSsoSessionCreateOperationKey,
  enterpriseSsoSessionCreateRoutePath,
  enterpriseSsoSessionCredentialRecoveryPurpose,
  enterpriseSsoSessionCredentialRecoveryWindowSeconds,
  enterpriseSsoSessionRecoveryAdditionalData,
  enterpriseSsoSessionRecoverySafeResponse,
  parseEnterpriseSsoSessionRecoverySafeResponse
} from "./ssoSessionCredentialRecoveryContract";

const recoveryContext = {
  actorUserUuid: "22222222-2222-2222-2222-222222222222",
  credentialCustody: "browser-cookie" as const,
  deviceName: "Chrome on macOS",
  recordId: "idem_sso_001",
  requestHash: "sha256:request",
  sessionId: "session_001",
  tenantExternalKey: "tenant_enterprise",
  tenantUuid: "11111111-1111-1111-1111-111111111111",
  userId: "user_001",
  verifiedIdentityProofDigest: "sha256:identity-proof"
};

describe("Worker SSO session credential recovery contract", () => {
  it("pins operation, route, purpose, and maximum recovery-window authority", () => {
    expect(enterpriseSsoSessionCreateOperationKey).toBe("enterprise.sso.sessions.create");
    expect(enterpriseSsoSessionCreateRoutePath).toBe("/api/enterprise/auth/sso-session");
    expect(enterpriseSsoSessionCredentialRecoveryPurpose).toBe("sso_session_token");
    expect(enterpriseSsoSessionCredentialRecoveryWindowSeconds).toBe(300);
  });

  it("builds and parses an exact secret-free replay response", () => {
    const safeResponse = enterpriseSsoSessionRecoverySafeResponse({
      sessionId: "session_001",
      userId: "user_001"
    });

    expect(parseEnterpriseSsoSessionRecoverySafeResponse(safeResponse)).toEqual(safeResponse);
    expect(JSON.stringify(safeResponse)).not.toContain("token");
    expect(JSON.stringify(safeResponse)).not.toContain("credential");
  });

  it("rejects extra, missing, blank, and unsuccessful replay response fields", () => {
    for (const invalidResponse of [
      { result: { sessionId: "session_001" }, success: true },
      { result: { sessionId: "session_001", userId: "user_001", token: "secret" }, success: true },
      { result: { sessionId: "", userId: "user_001" }, success: true },
      { result: { sessionId: "session_001", userId: "user_001" }, success: false }
    ]) {
      expect(() => parseEnterpriseSsoSessionRecoverySafeResponse(invalidResponse)).toThrow(
        "sso_session_recovery_safe_response_invalid"
      );
    }
  });

  it("binds canonical AES-GCM additional data to every recovery authority field", () => {
    const canonical = enterpriseSsoSessionRecoveryAdditionalData(recoveryContext);

    expect(enterpriseSsoSessionRecoveryAdditionalData({ ...recoveryContext })).toBe(canonical);
    for (const [field, replacement] of [
      ["actorUserUuid", "33333333-3333-3333-3333-333333333333"],
      ["credentialCustody", "native-bearer"],
      ["deviceName", "Native iOS"],
      ["recordId", "idem_sso_002"],
      ["requestHash", "sha256:other-request"],
      ["sessionId", "session_002"],
      ["tenantExternalKey", "tenant_other"],
      ["tenantUuid", "44444444-4444-4444-4444-444444444444"],
      ["userId", "user_002"],
      ["verifiedIdentityProofDigest", "sha256:other-proof"]
    ] as const) {
      expect(
        enterpriseSsoSessionRecoveryAdditionalData({
          ...recoveryContext,
          [field]: replacement
        })
      ).not.toBe(canonical);
    }
  });
});
