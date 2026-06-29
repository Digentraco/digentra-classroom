export interface EnterpriseMobileRuntimeConfig {
  apiBaseUrl: string;
  appEnv: "development" | "preview" | "production" | "staging" | string;
  publicActorId?: string;
  publicSessionId?: string;
  publicTenantId?: string;
  requireEnterpriseSsoJwt?: boolean;
  requireEnterpriseSsoJwtTenantClaim?: boolean;
  requireEnterpriseSession: boolean;
  requirePostgresEnterpriseSessionAuth?: boolean;
  requireSignedEnterpriseSession?: boolean;
  requireTenantHeader: boolean;
}

export interface EnterpriseMobileReleaseEvidenceInput {
  androidPackage: string;
  androidVersionCode: number;
  appScheme: string;
  buildProfile: "preview" | "production";
  channel: string;
  iosBundleIdentifier: string;
  iosBuildNumber: string;
  mobileAppVariant: "preview" | "production";
  runtimeVersionPolicy: string;
  secureStoreKeychainService: string;
}

export interface EnterpriseMobileReleaseReadiness {
	  authPolicy: {
	    demoSessionAllowed: boolean;
	    publicIdentityAllowed: boolean;
	    requiresEnterpriseSsoJwt: boolean;
	    requiresEnterpriseSsoJwtTenantClaim: boolean;
	    requiresPostgresEnterpriseSessionAuth: boolean;
	    requiresEnterpriseSession: boolean;
	    requiresSignedEnterpriseSession: boolean;
	    requiresTenantHeader: boolean;
	  };
  networkPolicy: {
    apiBaseUrl: string;
    androidCleartextTrafficAllowed: boolean;
    atsExceptionDomainsAllowed: boolean;
    httpsRequired: boolean;
    iosArbitraryLoadsAllowed: boolean;
    iosLocalNetworkingAllowed: boolean;
    localOriginRejected: boolean;
    safeFailureStates: string[];
  };
  sessionRecoveryPolicy: {
    clearsRejectedRuntimeSessions: boolean;
    demoBootstrapDisabledInProduction: boolean;
    highRiskRecoveryStates: string[];
    policyExceptionExpiryReviewRequired: boolean;
    privilegedAnomalyOwnerReviewRequired: boolean;
  };
  ready: boolean;
  releaseEvidence: {
    androidPackage: string;
    androidVersionCode: number;
    appScheme: string;
    buildProfile: string;
    channel: string;
	  iosBuildNumber: string;
	  iosBundleIdentifier: string;
	  machineReadableManifestRequired: boolean;
    mobileAppVariant: string;
	  requiredEvidence: string[];
	  runtimeVersionPolicy: string;
    secureStoreKeychainService: string;
	  storeReleaseEvidenceSchema: string;
	};
  storagePolicy: {
    asyncStorageAllowedForSensitiveData: boolean;
    browserPersistentTokenStorageAllowed: boolean;
    forbiddenClientStorageKeys: string[];
    nativeSecureStorageRequiredBeforeOfflineSensitiveData: boolean;
    nativeSecureStoreRequiredForSessionSecrets: boolean;
    secureStoreAndroidBackupExcluded: boolean;
    secureStorePluginRequired: boolean;
    sensitiveOfflineStorageAllowed: boolean;
  };
  violations: string[];
}

const forbiddenClientStorageKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "FAL_KEY",
  "OPENAI_API_KEY",
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
  "digentra.enterprise.sessionToken"
];

const safeFailureStates = [
  "offline_or_unreachable_api",
  "enterprise_session_required",
  "tenant_header_required",
  "rate_limited",
  "invalid_json_or_wrong_origin",
  "maintenance_or_retryable_server_error",
  "high_risk_session_recovery",
  "policy_exception_expired",
  "privileged_session_anomaly"
];

const requiredStoreEvidence = [
  "EAS build id",
  "Git commit SHA",
  "mobile app variant",
  "app scheme",
  "iOS bundle identifier",
  "Android package name",
  "secure storage keychain service",
  "App Store Connect build number",
  "Play Console version code",
  "release channel",
  "runtimeVersion policy",
  "production API origin",
  "privacy manifest review",
  "signed artifact checksum",
  "rollback target",
  "network transport policy review",
  "native secure session storage review",
  "high-risk session recovery runbook",
  "policy exception expiry review evidence"
];
const storeReleaseEvidenceSchema = "digentra-mobile-store-release-evidence-v1";

const highRiskRecoveryStates = [
  "expired_enterprise_session_rejected",
  "policy_exception_expired",
  "privileged_session_anomaly_requires_owner_review",
  "runtime_session_cleared_before_reauth"
];
const mobileIdentityByBuildProfile = {
  preview: {
    androidPackage: "com.digentra.classroom.preview",
    appScheme: "digentraclassroompreview",
    iosBundleIdentifier: "com.digentra.classroom.preview",
    mobileAppVariant: "preview",
    secureStoreKeychainService: "digentra.enterprise.session.preview.v1"
  },
  production: {
    androidPackage: "com.digentra.classroom",
    appScheme: "digentraclassroom",
    iosBundleIdentifier: "com.digentra.classroom",
    mobileAppVariant: "production",
    secureStoreKeychainService: "digentra.enterprise.session.production.v1"
  }
} as const;

function isHttpsUrl(value: string) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isLocalOrDemoOrigin(value: string) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase();
    return [
      "0.0.0.0",
      "127.0.0.1",
      "localhost",
      "::1",
      "[::1]"
    ].includes(hostname) ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
      /^169\.254\./.test(hostname) ||
      hostname.endsWith(".example") ||
      hostname.endsWith(".invalid") ||
      hostname.endsWith(".test") ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".lan") ||
      /(^|[.-])(dev|demo|local|preview|sandbox|stage|staging)([.-]|$)/i.test(hostname);
  } catch {
    return true;
  }
}

function publicIdentityConfigured(config: EnterpriseMobileRuntimeConfig) {
  return Boolean(
    config.publicActorId?.trim() ||
      config.publicSessionId?.trim() ||
      config.publicTenantId?.trim()
  );
}

export function buildEnterpriseMobileReleaseReadiness(
  runtime: EnterpriseMobileRuntimeConfig,
  evidence: EnterpriseMobileReleaseEvidenceInput
): EnterpriseMobileReleaseReadiness {
  const production = runtime.appEnv === "production";
  const violations: string[] = [];

  if (production && !isHttpsUrl(runtime.apiBaseUrl)) {
    violations.push("production_api_base_url_must_be_https");
  }

  if (production && isLocalOrDemoOrigin(runtime.apiBaseUrl)) {
    violations.push("production_api_base_url_must_not_use_local_or_demo_origin");
  }

  if (production && publicIdentityConfigured(runtime)) {
    violations.push("production_mobile_build_must_not_bundle_public_enterprise_identity");
  }

  if (!runtime.requireEnterpriseSession) {
    violations.push("enterprise_session_required_flag_must_be_true");
  }

  if (!runtime.requireSignedEnterpriseSession) {
    violations.push("signed_enterprise_session_required_flag_must_be_true");
  }

  if (!runtime.requirePostgresEnterpriseSessionAuth) {
    violations.push("postgres_enterprise_session_auth_required_flag_must_be_true");
  }

  if (!runtime.requireEnterpriseSsoJwt) {
    violations.push("enterprise_sso_jwt_required_flag_must_be_true");
  }

  if (!runtime.requireEnterpriseSsoJwtTenantClaim) {
    violations.push("enterprise_sso_jwt_tenant_claim_required_flag_must_be_true");
  }

  if (!runtime.requireTenantHeader) {
    violations.push("tenant_header_required_flag_must_be_true");
  }

  if (evidence.buildProfile === "production" && evidence.channel !== "production") {
    violations.push("production_build_profile_must_use_production_channel");
  }

  const expectedMobileIdentity = mobileIdentityByBuildProfile[evidence.buildProfile];

  if (evidence.mobileAppVariant !== expectedMobileIdentity.mobileAppVariant) {
    violations.push("mobile_app_variant_must_match_build_profile");
  }

  if (evidence.appScheme !== expectedMobileIdentity.appScheme) {
    violations.push("mobile_app_scheme_must_match_build_profile");
  }

  if (evidence.iosBundleIdentifier !== expectedMobileIdentity.iosBundleIdentifier) {
    violations.push("mobile_ios_bundle_identifier_must_match_build_profile");
  }

  if (evidence.androidPackage !== expectedMobileIdentity.androidPackage) {
    violations.push("mobile_android_package_must_match_build_profile");
  }

  if (
    evidence.secureStoreKeychainService !==
    expectedMobileIdentity.secureStoreKeychainService
  ) {
    violations.push("mobile_keychain_service_must_match_build_profile");
  }

  if (evidence.runtimeVersionPolicy !== "appVersion") {
    violations.push("runtime_version_policy_must_follow_app_version");
  }

  if (!Number.isInteger(evidence.androidVersionCode) || evidence.androidVersionCode < 1) {
    violations.push("android_version_code_must_be_positive_integer");
  }

  return {
    authPolicy: {
	      demoSessionAllowed: !production,
	      publicIdentityAllowed: !production,
	      requiresEnterpriseSsoJwt: Boolean(runtime.requireEnterpriseSsoJwt),
	      requiresEnterpriseSsoJwtTenantClaim: Boolean(runtime.requireEnterpriseSsoJwtTenantClaim),
	      requiresEnterpriseSession: runtime.requireEnterpriseSession,
	      requiresPostgresEnterpriseSessionAuth: Boolean(runtime.requirePostgresEnterpriseSessionAuth),
	      requiresSignedEnterpriseSession: Boolean(runtime.requireSignedEnterpriseSession),
	      requiresTenantHeader: runtime.requireTenantHeader
	    },
  networkPolicy: {
      androidCleartextTrafficAllowed: false,
      atsExceptionDomainsAllowed: false,
      apiBaseUrl: runtime.apiBaseUrl,
      httpsRequired: production,
      iosArbitraryLoadsAllowed: false,
      iosLocalNetworkingAllowed: false,
      localOriginRejected: production,
      safeFailureStates
    },
    sessionRecoveryPolicy: {
      clearsRejectedRuntimeSessions: true,
      demoBootstrapDisabledInProduction: production,
      highRiskRecoveryStates,
      policyExceptionExpiryReviewRequired: true,
      privilegedAnomalyOwnerReviewRequired: true
    },
    ready: violations.length === 0,
    releaseEvidence: {
      androidPackage: evidence.androidPackage,
      androidVersionCode: evidence.androidVersionCode,
      appScheme: evidence.appScheme,
      buildProfile: evidence.buildProfile,
      channel: evidence.channel,
	      iosBuildNumber: evidence.iosBuildNumber,
	      iosBundleIdentifier: evidence.iosBundleIdentifier,
	      machineReadableManifestRequired: true,
      mobileAppVariant: evidence.mobileAppVariant,
	      requiredEvidence: requiredStoreEvidence,
	      runtimeVersionPolicy: evidence.runtimeVersionPolicy,
      secureStoreKeychainService: evidence.secureStoreKeychainService,
	      storeReleaseEvidenceSchema
	    },
    storagePolicy: {
      asyncStorageAllowedForSensitiveData: false,
      browserPersistentTokenStorageAllowed: false,
      forbiddenClientStorageKeys,
      nativeSecureStorageRequiredBeforeOfflineSensitiveData: true,
      nativeSecureStoreRequiredForSessionSecrets: true,
      secureStoreAndroidBackupExcluded: true,
      secureStorePluginRequired: true,
      sensitiveOfflineStorageAllowed: false
    },
    violations
  };
}
