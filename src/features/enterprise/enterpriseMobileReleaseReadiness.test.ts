import { describe, expect, it } from "vitest";
import { buildEnterpriseMobileReleaseReadiness } from "./enterpriseMobileReleaseReadiness";

const productionEvidence = {
  androidPackage: "com.digentra.classroom",
  androidVersionCode: 12,
  buildProfile: "production" as const,
  channel: "production",
  iosBuildNumber: "12",
  iosBundleIdentifier: "com.digentra.classroom",
  runtimeVersionPolicy: "appVersion"
};

describe("enterprise mobile release readiness", () => {
  it("requires secure storage, enterprise auth, safe network states, and store evidence", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "https://api.digentra.com",
        appEnv: "production",
        requireEnterpriseSession: true,
        requireTenantHeader: true
      },
      productionEvidence
    );

    expect(readiness.ready).toBe(true);
    expect(readiness.authPolicy).toMatchObject({
      demoSessionAllowed: false,
      publicIdentityAllowed: false,
      requiresEnterpriseSession: true,
      requiresTenantHeader: true
    });
    expect(readiness.storagePolicy).toMatchObject({
      asyncStorageAllowedForSensitiveData: false,
      nativeSecureStorageRequiredBeforeOfflineSensitiveData: true,
      sensitiveOfflineStorageAllowed: false
    });
    expect(readiness.storagePolicy.forbiddenClientStorageKeys).toEqual(
      expect.arrayContaining([
        "DATABASE_URL",
        "OPENAI_API_KEY",
        "EXPO_PUBLIC_ENTERPRISE_SESSION_ID"
      ])
    );
    expect(readiness.networkPolicy.safeFailureStates).toEqual(
      expect.arrayContaining([
        "offline_or_unreachable_api",
        "enterprise_session_required",
        "tenant_header_required",
        "invalid_json_or_wrong_origin",
        "high_risk_session_recovery",
        "policy_exception_expired",
        "privileged_session_anomaly"
      ])
    );
    expect(readiness.sessionRecoveryPolicy).toMatchObject({
      clearsRejectedRuntimeSessions: true,
      demoBootstrapDisabledInProduction: true,
      policyExceptionExpiryReviewRequired: true,
      privilegedAnomalyOwnerReviewRequired: true
    });
    expect(readiness.sessionRecoveryPolicy.highRiskRecoveryStates).toEqual(
      expect.arrayContaining([
        "expired_enterprise_session_rejected",
        "policy_exception_expired",
        "privileged_session_anomaly_requires_owner_review",
        "runtime_session_cleared_before_reauth"
      ])
    );
    expect(readiness.releaseEvidence.requiredEvidence).toEqual(
      expect.arrayContaining([
        "EAS build id",
        "Git commit SHA",
        "App Store Connect build number",
        "Play Console version code",
        "signed artifact checksum",
        "high-risk session recovery runbook",
        "policy exception expiry review evidence"
      ])
    );
  });

  it("rejects production mobile config with localhost, demo origins, or bundled identity", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "http://localhost:8787",
        appEnv: "production",
        publicActorId: "user_001",
        publicSessionId: "session_demo",
        publicTenantId: "tenant_northview",
        requireEnterpriseSession: false,
        requireTenantHeader: false
      },
      {
        ...productionEvidence,
        androidVersionCode: 0,
        channel: "preview",
        runtimeVersionPolicy: "sdkVersion"
      }
    );

    expect(readiness.ready).toBe(false);
    expect(readiness.violations).toEqual(
      expect.arrayContaining([
        "production_api_base_url_must_be_https",
        "production_api_base_url_must_not_use_local_or_demo_origin",
        "production_mobile_build_must_not_bundle_public_enterprise_identity",
        "enterprise_session_required_flag_must_be_true",
        "tenant_header_required_flag_must_be_true",
        "production_build_profile_must_use_production_channel",
        "runtime_version_policy_must_follow_app_version",
        "android_version_code_must_be_positive_integer"
      ])
    );
  });

  it("allows preview builds to use public demo identity only outside production", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "https://staging-api.digentra.example",
        appEnv: "preview",
        publicActorId: "user_001",
        publicTenantId: "tenant_northview",
        requireEnterpriseSession: true,
        requireTenantHeader: true
      },
      {
        ...productionEvidence,
        buildProfile: "preview",
        channel: "preview"
      }
    );

    expect(readiness.ready).toBe(true);
    expect(readiness.authPolicy.demoSessionAllowed).toBe(true);
    expect(readiness.authPolicy.publicIdentityAllowed).toBe(true);
  });
});
