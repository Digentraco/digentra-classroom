import { describe, expect, it } from "vitest";
import { buildEnterpriseMobileReleaseReadiness } from "./enterpriseMobileReleaseReadiness";

const productionEvidence = {
  androidPackage: "com.digentra.classroom",
  androidVersionCode: 12,
  appScheme: "digentraclassroom",
  buildProfile: "production" as const,
  channel: "production",
  iosBuildNumber: "12",
  iosBundleIdentifier: "com.digentra.classroom",
  mobileAppVariant: "production" as const,
  runtimeVersionPolicy: "appVersion",
  secureStoreKeychainService: "digentra.enterprise.session.production.v1"
};

const previewEvidence = {
  ...productionEvidence,
  androidPackage: "com.digentra.classroom.preview",
  appScheme: "digentraclassroompreview",
  buildProfile: "preview" as const,
  channel: "preview",
  iosBundleIdentifier: "com.digentra.classroom.preview",
  mobileAppVariant: "preview" as const,
  secureStoreKeychainService: "digentra.enterprise.session.preview.v1"
};

describe("enterprise mobile release readiness", () => {
  it("requires secure storage, enterprise auth, safe network states, and store evidence", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
	      {
	        apiBaseUrl: "https://api.digentra.com",
	        appEnv: "production",
	        requireEnterpriseSsoJwt: true,
	        requireEnterpriseSsoJwtTenantClaim: true,
	        requireEnterpriseSession: true,
	        requirePostgresEnterpriseSessionAuth: true,
	        requireSignedEnterpriseSession: true,
	        requireTenantHeader: true
	      },
      productionEvidence
    );

    expect(readiness.ready).toBe(true);
    expect(readiness.authPolicy).toMatchObject({
	      demoSessionAllowed: false,
	      publicIdentityAllowed: false,
	      requiresEnterpriseSsoJwt: true,
	      requiresEnterpriseSsoJwtTenantClaim: true,
	      requiresEnterpriseSession: true,
	      requiresPostgresEnterpriseSessionAuth: true,
	      requiresSignedEnterpriseSession: true,
	      requiresTenantHeader: true
	    });
    expect(readiness.storagePolicy).toMatchObject({
      asyncStorageAllowedForSensitiveData: false,
      browserPersistentTokenStorageAllowed: false,
      nativeSecureStorageRequiredBeforeOfflineSensitiveData: true,
      nativeSecureStoreRequiredForSessionSecrets: true,
      secureStoreAndroidBackupExcluded: true,
      secureStorePluginRequired: true,
      sensitiveOfflineStorageAllowed: false
    });
    expect(readiness.storagePolicy.forbiddenClientStorageKeys).toEqual(
      expect.arrayContaining([
        "DATABASE_URL",
        "OPENAI_API_KEY",
        "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
        "digentra.enterprise.sessionToken"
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
    expect(readiness.networkPolicy).toMatchObject({
      androidCleartextTrafficAllowed: false,
      atsExceptionDomainsAllowed: false,
      iosArbitraryLoadsAllowed: false,
      iosLocalNetworkingAllowed: false
    });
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
        "mobile app variant",
        "app scheme",
        "App Store Connect build number",
        "Play Console version code",
        "secure storage keychain service",
        "signed artifact checksum",
        "network transport policy review",
        "native secure session storage review",
        "high-risk session recovery runbook",
	        "policy exception expiry review evidence"
	      ])
	    );
	    expect(readiness.releaseEvidence).toMatchObject({
	      machineReadableManifestRequired: true,
      appScheme: "digentraclassroom",
      mobileAppVariant: "production",
      secureStoreKeychainService: "digentra.enterprise.session.production.v1",
	      storeReleaseEvidenceSchema: "digentra-mobile-store-release-evidence-v1"
	    });
	    expect(readiness.releaseEvidence.storeReleaseEvidenceSchema).toBe(
	      "digentra-mobile-store-release-evidence-v1"
	    );
	    expect("machine-readable store release evidence manifest").toBeTruthy();
	  });

  it("rejects production mobile config with localhost, demo origins, or bundled identity", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "http://localhost:8787",
        appEnv: "production",
	        publicActorId: "user_001",
	        publicSessionId: "session_demo",
	        publicTenantId: "tenant_northview",
	        requireEnterpriseSsoJwt: false,
	        requireEnterpriseSsoJwtTenantClaim: false,
	        requireEnterpriseSession: false,
	        requirePostgresEnterpriseSessionAuth: false,
	        requireSignedEnterpriseSession: false,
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
	        "signed_enterprise_session_required_flag_must_be_true",
	        "postgres_enterprise_session_auth_required_flag_must_be_true",
	        "enterprise_sso_jwt_required_flag_must_be_true",
	        "enterprise_sso_jwt_tenant_claim_required_flag_must_be_true",
	        "tenant_header_required_flag_must_be_true",
        "production_build_profile_must_use_production_channel",
        "runtime_version_policy_must_follow_app_version",
        "android_version_code_must_be_positive_integer"
      ])
    );
  });

  it("rejects production mobile config with staging API origin leakage", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "https://staging-api.classroom.digentra.co",
        appEnv: "production",
        requireEnterpriseSsoJwt: true,
        requireEnterpriseSsoJwtTenantClaim: true,
        requireEnterpriseSession: true,
        requirePostgresEnterpriseSessionAuth: true,
        requireSignedEnterpriseSession: true,
        requireTenantHeader: true
      },
      productionEvidence
    );

    expect(readiness.ready).toBe(false);
    expect(readiness.violations).toContain(
      "production_api_base_url_must_not_use_local_or_demo_origin"
    );
  });

  it("allows preview builds to use public demo identity only outside production", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "https://staging-api.digentra.example",
        appEnv: "preview",
	        publicActorId: "user_001",
	        publicTenantId: "tenant_northview",
	        requireEnterpriseSsoJwt: true,
	        requireEnterpriseSsoJwtTenantClaim: true,
	        requireEnterpriseSession: true,
	        requirePostgresEnterpriseSessionAuth: true,
	        requireSignedEnterpriseSession: true,
	        requireTenantHeader: true
      },
      previewEvidence
    );

    expect(readiness.ready).toBe(true);
    expect(readiness.authPolicy.demoSessionAllowed).toBe(true);
    expect(readiness.authPolicy.publicIdentityAllowed).toBe(true);
  });

  it("rejects production mobile releases that reuse preview identity", () => {
    const readiness = buildEnterpriseMobileReleaseReadiness(
      {
        apiBaseUrl: "https://api.digentra.com",
        appEnv: "production",
        requireEnterpriseSsoJwt: true,
        requireEnterpriseSsoJwtTenantClaim: true,
        requireEnterpriseSession: true,
        requirePostgresEnterpriseSessionAuth: true,
        requireSignedEnterpriseSession: true,
        requireTenantHeader: true
      },
      {
        ...productionEvidence,
        androidPackage: "com.digentra.classroom.preview",
        appScheme: "digentraclassroompreview",
        iosBundleIdentifier: "com.digentra.classroom.preview",
        mobileAppVariant: "preview",
        secureStoreKeychainService: "digentra.enterprise.session.preview.v1"
      }
    );

    expect(readiness.ready).toBe(false);
    expect(readiness.violations).toEqual(
      expect.arrayContaining([
        "mobile_app_variant_must_match_build_profile",
        "mobile_app_scheme_must_match_build_profile",
        "mobile_ios_bundle_identifier_must_match_build_profile",
        "mobile_android_package_must_match_build_profile",
        "mobile_keychain_service_must_match_build_profile"
      ])
    );
  });
});
