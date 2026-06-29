import { describe, expect, it } from "vitest";
import {
  mobileStoreReleaseEvidenceRequired,
  validateMobileStoreReleaseEvidenceManifest
} from "../../scripts/verify/mobile-release-contract.mjs";

const now = "2026-06-20T10:00:00.000Z";

function validMobileStoreReleaseEvidence() {
  return {
    appStoreConnectBuildNumber: "42",
    easBuildId: "eas_build_prod_42",
    gitCommitSha: "a".repeat(40),
    appIdentity: {
      androidPackage: "com.digentra.classroom",
      appScheme: "digentraclassroom",
      iosBundleIdentifier: "com.digentra.classroom",
      mobileAppVariant: "production",
      secureStoreKeychainService: "digentra.enterprise.session.production.v1"
    },
    highRiskSessionRecoveryRunbook: {
      path: "docs/enterprise-mobile-release.md",
      reviewedAt: "2026-06-20T09:30:00.000Z"
    },
    ownerApproval: {
      approvedAt: "2026-06-20T09:55:00.000Z",
      approvedBy: "release-owner@digentra.example",
      changeTicket: "CHG-1042"
    },
    networkTransportReview: {
      androidCleartextTrafficAllowed: false,
      atsExceptionDomainsAllowed: false,
      iosArbitraryLoadsAllowed: false,
      iosLocalNetworkingAllowed: false,
      reviewed: true,
      reviewedAt: "2026-06-20T09:40:00.000Z",
      reviewer: "mobile-security-owner@digentra.example"
    },
    nativeSecureSessionStorageReview: {
      androidAutoBackupExcludesSecureStore: true,
      browserPersistentTokenStorageAllowed: false,
      nativeSecureStoreRequiredForSessionTokens: true,
      reviewed: true,
      reviewedAt: "2026-06-20T09:50:00.000Z",
      reviewer: "mobile-platform-owner@digentra.example"
    },
    playConsoleVersionCode: 42,
    policyExceptionExpiryReviewEvidence: {
      capturedAt: "2026-06-20T09:45:00.000Z",
      path: "work/e2e/enterprise-policy-exception-expiry-review.png",
      sha256: `sha256:${"b".repeat(64)}`
    },
    privacyManifestReview: {
      reviewed: true,
      reviewedAt: "2026-06-20T09:20:00.000Z",
      reviewer: "privacy-owner@digentra.example"
    },
    productionApiOrigin: "https://api.digentra.com",
    releaseChannel: "production",
    rollbackTarget: {
      easBuildId: "eas_build_prod_41",
      gitCommitSha: "c".repeat(40),
      releaseChannel: "production",
      runtimeVersionPolicy: "appVersion"
    },
    runtimeVersionPolicy: "appVersion",
    schema: "digentra-mobile-store-release-evidence-v1",
    signedArtifactChecksum: `sha256:${"d".repeat(64)}`
  };
}

describe("mobile store release evidence manifest", () => {
  it("accepts owner-approved production store release evidence", () => {
    const validation = validateMobileStoreReleaseEvidenceManifest(
      validMobileStoreReleaseEvidence(),
      { now }
    );

    expect(validation).toMatchObject({
      secretFindings: [],
      valid: true,
      violations: []
    });
  });

  it("rejects local origins, missing approval, and invalid artifact evidence", () => {
    const invalid = {
      ...validMobileStoreReleaseEvidence(),
      ownerApproval: {
        approvedAt: "2026-06-20T09:10:00.000Z",
        approvedBy: "",
        changeTicket: "ticket-1"
      },
      networkTransportReview: {
        androidCleartextTrafficAllowed: true,
        atsExceptionDomainsAllowed: true,
        iosArbitraryLoadsAllowed: true,
        iosLocalNetworkingAllowed: true,
        reviewed: false,
        reviewedAt: "2026-06-20T09:40:00.000Z",
        reviewer: ""
      },
      nativeSecureSessionStorageReview: {
        androidAutoBackupExcludesSecureStore: false,
        browserPersistentTokenStorageAllowed: true,
        nativeSecureStoreRequiredForSessionTokens: false,
        reviewed: false,
        reviewedAt: "2026-06-20T09:50:00.000Z",
        reviewer: ""
      },
      policyExceptionExpiryReviewEvidence: {
        capturedAt: "2026-06-20T09:45:00.000Z",
        path: "docs/not-a-runtime-screenshot.md",
        sha256: "not-a-sha"
      },
      productionApiOrigin: "http://localhost:8787",
      releaseChannel: "preview"
    };

    const validation = validateMobileStoreReleaseEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "mobile_store_release_api_origin_must_be_https_production",
        "mobile_store_release_channel_must_be_production",
        "mobile_store_release_policy_exception_evidence_path_required",
        "mobile_store_release_policy_exception_evidence_checksum_invalid",
        "mobile_store_release_network_transport_review_required",
        "mobile_store_release_network_transport_reviewer_required",
        "mobile_store_release_android_cleartext_must_be_disabled",
        "mobile_store_release_ios_arbitrary_loads_must_be_disabled",
        "mobile_store_release_ios_local_networking_must_be_disabled",
        "mobile_store_release_ats_exception_domains_must_be_disabled",
        "mobile_store_release_native_secure_storage_review_required",
        "mobile_store_release_native_secure_storage_reviewer_required",
        "mobile_store_release_native_secure_store_required_for_session_tokens",
        "mobile_store_release_browser_persistent_token_storage_must_be_disabled",
        "mobile_store_release_android_secure_store_backup_must_be_excluded",
        "mobile_store_release_owner_approval_required",
        "mobile_store_release_change_ticket_required",
        "mobile_store_release_owner_approval_before_privacy_review",
        "mobile_store_release_owner_approval_before_network_transport_review",
        "mobile_store_release_owner_approval_before_native_secure_storage_review"
      ])
    );
  });

  it("rejects store release evidence that is not bound to the Digentra app identity", () => {
    const missingIdentity = {
      ...validMobileStoreReleaseEvidence(),
      appIdentity: undefined
    };
    const wrongIdentity = {
      ...validMobileStoreReleaseEvidence(),
      appIdentity: {
        androidPackage: "com.other.classroom",
        appScheme: "otherclassroom",
        iosBundleIdentifier: "com.other.classroom",
        mobileAppVariant: "preview",
        secureStoreKeychainService: "digentra.enterprise.session.preview.v1"
      }
    };

    const missingValidation = validateMobileStoreReleaseEvidenceManifest(missingIdentity, { now });
    const wrongValidation = validateMobileStoreReleaseEvidenceManifest(wrongIdentity, { now });

    expect(missingValidation.valid).toBe(false);
    expect(missingValidation.violations).toContain(
      "mobile_store_release_app_identity_required"
    );
    expect(wrongValidation.valid).toBe(false);
    expect(wrongValidation.violations).toEqual(
      expect.arrayContaining([
        "mobile_store_release_ios_bundle_identifier_mismatch",
        "mobile_store_release_android_package_mismatch",
        "mobile_store_release_app_scheme_mismatch",
        "mobile_store_release_mobile_app_variant_mismatch",
        "mobile_store_release_keychain_service_mismatch"
      ])
    );
  });

  it("rejects secret material embedded in mobile release evidence", () => {
    const validation = validateMobileStoreReleaseEvidenceManifest(
      {
	        ...validMobileStoreReleaseEvidence(),
	        metadata: {
	          DATABASE_URL: "postgres://" + "user:pass@example.internal/prod"
	        }
	      },
      { now }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "mobile_store_release_evidence_must_not_contain_secret_material"
    );
    expect(validation.secretFindings).toEqual([
      {
        path: "metadata.DATABASE_URL",
        reason: "secret-like-value"
      }
    ]);
  });

  it("requires store release evidence for production and explicit release gates", () => {
    expect(
      mobileStoreReleaseEvidenceRequired({
        APP_ENV: "production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      mobileStoreReleaseEvidenceRequired({
        MOBILE_RELEASE_CHANNEL: "production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      mobileStoreReleaseEvidenceRequired({
        NODE_ENV: "test",
        REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      mobileStoreReleaseEvidenceRequired({
        APP_ENV: "development",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(false);
  });
});
