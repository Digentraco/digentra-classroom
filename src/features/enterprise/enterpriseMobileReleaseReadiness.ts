export interface EnterpriseMobileRuntimeConfig {
  apiBaseUrl: string;
  appEnv: "development" | "preview" | "production" | "staging" | string;
  publicActorId?: string;
  publicSessionId?: string;
  publicTenantId?: string;
  requireEnterpriseSession: boolean;
  requireTenantHeader: boolean;
}

export interface EnterpriseMobileReleaseEvidenceInput {
  androidPackage: string;
  androidVersionCode: number;
  buildProfile: "preview" | "production";
  channel: string;
  iosBundleIdentifier: string;
  iosBuildNumber: string;
  runtimeVersionPolicy: string;
}

export interface EnterpriseMobileReleaseReadiness {
  authPolicy: {
    demoSessionAllowed: boolean;
    publicIdentityAllowed: boolean;
    requiresEnterpriseSession: boolean;
    requiresTenantHeader: boolean;
  };
  networkPolicy: {
    apiBaseUrl: string;
    httpsRequired: boolean;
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
    buildProfile: string;
    channel: string;
    iosBuildNumber: string;
    iosBundleIdentifier: string;
    requiredEvidence: string[];
    runtimeVersionPolicy: string;
  };
  storagePolicy: {
    asyncStorageAllowedForSensitiveData: boolean;
    forbiddenClientStorageKeys: string[];
    nativeSecureStorageRequiredBeforeOfflineSensitiveData: boolean;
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
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID"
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
  "App Store Connect build number",
  "Play Console version code",
  "release channel",
  "runtimeVersion policy",
  "production API origin",
  "privacy manifest review",
  "signed artifact checksum",
  "rollback target",
  "high-risk session recovery runbook",
  "policy exception expiry review evidence"
];

const highRiskRecoveryStates = [
  "expired_enterprise_session_rejected",
  "policy_exception_expired",
  "privileged_session_anomaly_requires_owner_review",
  "runtime_session_cleared_before_reauth"
];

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
    return [
      "127.0.0.1",
      "localhost",
      "::1",
      "[::1]"
    ].includes(parsed.hostname) || parsed.hostname.endsWith(".example");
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

  if (!runtime.requireTenantHeader) {
    violations.push("tenant_header_required_flag_must_be_true");
  }

  if (evidence.buildProfile === "production" && evidence.channel !== "production") {
    violations.push("production_build_profile_must_use_production_channel");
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
      requiresEnterpriseSession: runtime.requireEnterpriseSession,
      requiresTenantHeader: runtime.requireTenantHeader
    },
    networkPolicy: {
      apiBaseUrl: runtime.apiBaseUrl,
      httpsRequired: production,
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
      buildProfile: evidence.buildProfile,
      channel: evidence.channel,
      iosBuildNumber: evidence.iosBuildNumber,
      iosBundleIdentifier: evidence.iosBundleIdentifier,
      requiredEvidence: requiredStoreEvidence,
      runtimeVersionPolicy: evidence.runtimeVersionPolicy
    },
    storagePolicy: {
      asyncStorageAllowedForSensitiveData: false,
      forbiddenClientStorageKeys,
      nativeSecureStorageRequiredBeforeOfflineSensitiveData: true,
      sensitiveOfflineStorageAllowed: false
    },
    violations
  };
}
