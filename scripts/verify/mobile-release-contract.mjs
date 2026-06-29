import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const require = createRequire(import.meta.url);
const appConfigJsPath = path.join(rootDir, "app.config.js");
const appJsonPath = path.join(rootDir, "app.json");
const easJsonPath = path.join(rootDir, "eas.json");
const packageJsonPath = path.join(rootDir, "package.json");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const mobileDocPath = path.join(rootDir, "docs", "enterprise-mobile-release.md");
const mobileReadinessPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseMobileReleaseReadiness.ts"
);
const mobileReadinessTestPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseMobileReleaseReadiness.test.ts"
);
const apiRuntimeTestPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiRuntime.test.ts"
);
const resourceHistoryStoragePath = path.join(rootDir, "src", "storage", "resourceHistoryStorage.ts");
const resourceHistoryStorageTestPath = path.join(
  rootDir,
  "src",
  "storage",
  "resourceHistoryStorage.test.ts"
);
const apiRuntimePath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiRuntime.ts"
);
const reportPath = path.join(rootDir, "work", "mobile-release-contract-report.json");
const defaultStoreReleaseEvidencePath = path.join(
  rootDir,
  "work",
  "mobile-store-release-evidence.json"
);
const storeReleaseEvidenceSchema = "digentra-mobile-store-release-evidence-v1";
const defaultExpectedAppIdentity = {
  androidPackage: "com.digentra.classroom",
  appScheme: "digentraclassroom",
  mobileAppVariant: "production",
  secureStoreKeychainService: "digentra.enterprise.session.production.v1",
  iosBundleIdentifier: "com.digentra.classroom"
};
const mobileReleaseBehaviorTestFiles = [
  "src/config/appConfig.test.ts",
  "src/features/enterprise/enterpriseMobileReleaseReadiness.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts",
  "src/storage/resourceHistoryStorage.test.ts"
];

const forbiddenEnvKeys = new Set([
  "DATABASE_MIGRATION_URL",
  "DATABASE_URL",
  "FAL_KEY",
  "OPENAI_API_KEY"
]);
const forbiddenPublicIdentifiers = new Set([
  "EXPO_PUBLIC_ENTERPRISE_ACTOR_ID",
  "EXPO_PUBLIC_ENTERPRISE_SESSION_ID",
  "EXPO_PUBLIC_ENTERPRISE_TENANT_ID"
]);

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=dot"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 10
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
  };
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

export function mobileStoreReleaseEvidenceRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isReverseDnsIdentifier(value) {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/.test(String(value ?? ""));
}

function isMobileAppScheme(value) {
  return /^[a-z][a-z0-9+.-]*$/u.test(String(value ?? ""));
}

function expectedMobileAppIdentity(options = {}) {
  return {
    androidPackage:
      options.expectedAndroidPackage ??
      options.appIdentity?.androidPackage ??
      defaultExpectedAppIdentity.androidPackage,
    appScheme:
      options.expectedAppScheme ??
      options.appIdentity?.appScheme ??
      defaultExpectedAppIdentity.appScheme,
    iosBundleIdentifier:
      options.expectedIosBundleIdentifier ??
      options.appIdentity?.iosBundleIdentifier ??
      defaultExpectedAppIdentity.iosBundleIdentifier,
    mobileAppVariant:
      options.expectedMobileAppVariant ??
      options.appIdentity?.mobileAppVariant ??
      defaultExpectedAppIdentity.mobileAppVariant,
    secureStoreKeychainService:
      options.expectedSecureStoreKeychainService ??
      options.appIdentity?.secureStoreKeychainService ??
      defaultExpectedAppIdentity.secureStoreKeychainService
  };
}

function appIdentityFromConfig(appConfig) {
  const mobileIdentity = appConfig?.expo?.extra?.enterprise?.mobileIdentity ?? {};

  return {
    androidPackage: appConfig?.expo?.android?.package,
    appScheme: mobileIdentity.appScheme ?? appConfig?.expo?.scheme,
    iosBundleIdentifier: appConfig?.expo?.ios?.bundleIdentifier,
    mobileAppVariant: mobileIdentity.variant,
    secureStoreKeychainService: mobileIdentity.secureStoreKeychainService
  };
}

function isLocalOrDemoOrigin(value) {
  if (isReservedOrLocalOrigin(value)) {
    return true;
  }

  try {
    const parsed = new URL(value);
    return /(^|[.-])(dev|demo|local|preview|sandbox|stage|staging)([.-]|$)/i.test(
      parsed.hostname.toLowerCase()
    );
  } catch {
    return true;
  }
}

function isReservedOrLocalOrigin(value) {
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
      hostname.endsWith(".lan");
  } catch {
    return true;
  }
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasGitCommitSha(value) {
  return typeof value === "string" && /^[a-f0-9]{40}$/u.test(value);
}

function validTimestamp(value, options = {}) {
  const timestampMs = Date.parse(value ?? "");
  const nowMs = Date.parse(options.now ?? new Date().toISOString());
  const maxFutureSkewMs = Number(options.maxFutureSkewMinutes ?? 5) * 60_000;

  return (
    typeof value === "string" &&
    Number.isFinite(timestampMs) &&
    Number.isFinite(nowMs) &&
    timestampMs - nowMs <= maxFutureSkewMs
  );
}

const forbiddenEvidenceAssignmentKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "OPENAI_API_KEY",
  "FAL_KEY"
];
const privateKeyMarker = ["BEGIN", "PRIVATE KEY"].join(" ");

function hasSecretLikeEvidenceValue(value) {
  return (
    /postgres(?:ql)?:\/\//iu.test(value) ||
    /sk-[a-z0-9_-]{12,}/iu.test(value) ||
    value.includes(privateKeyMarker) ||
    forbiddenEvidenceAssignmentKeys.some((key) => value.includes(`${key}=`))
  );
}

function collectForbiddenEvidenceMaterial(value, pathSegments = [], findings = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectForbiddenEvidenceMaterial(item, [...pathSegments, String(index)], findings)
    );

    return findings;
  }

  if (!value || typeof value !== "object") {
    if (typeof value === "string" && hasSecretLikeEvidenceValue(value)) {
      findings.push({
        path: pathSegments.join("."),
        reason: "secret-like-value"
      });
    }

    return findings;
  }

  for (const [key, child] of Object.entries(value)) {
    const childPath = [...pathSegments, key];
    const lowerKey = key.toLowerCase();

    if (/(?:password|secret|privatekey|credential|access_token|refresh_token)/u.test(lowerKey)) {
      findings.push({
        path: childPath.join("."),
        reason: "secret-like-key"
      });
      continue;
    }

    collectForbiddenEvidenceMaterial(child, childPath, findings);
  }

  return findings;
}

export function validateMobileStoreReleaseEvidenceManifest(evidence, options = {}) {
  const violations = [];
  const secretFindings = collectForbiddenEvidenceMaterial(evidence);
  const expectedIdentity = expectedMobileAppIdentity(options);
  const privacyReviewedAt = evidence?.privacyManifestReview?.reviewedAt;
  const recoveryReviewedAt = evidence?.highRiskSessionRecoveryRunbook?.reviewedAt;
  const networkReviewedAt = evidence?.networkTransportReview?.reviewedAt;
  const secureStorageReviewedAt = evidence?.nativeSecureSessionStorageReview?.reviewedAt;
  const policyEvidenceCapturedAt = evidence?.policyExceptionExpiryReviewEvidence?.capturedAt;
  const approvedAt = evidence?.ownerApproval?.approvedAt;
  const privacyReviewedAtMs = Date.parse(privacyReviewedAt ?? "");
  const recoveryReviewedAtMs = Date.parse(recoveryReviewedAt ?? "");
  const networkReviewedAtMs = Date.parse(networkReviewedAt ?? "");
  const secureStorageReviewedAtMs = Date.parse(secureStorageReviewedAt ?? "");
  const policyEvidenceCapturedAtMs = Date.parse(policyEvidenceCapturedAt ?? "");
  const approvedAtMs = Date.parse(approvedAt ?? "");

  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    violations.push("mobile_store_release_evidence_must_be_object");
  }

  if (evidence?.schema !== storeReleaseEvidenceSchema) {
    violations.push("mobile_store_release_evidence_schema_invalid");
  }

  if (typeof evidence?.easBuildId !== "string" || !evidence.easBuildId.trim()) {
    violations.push("mobile_store_release_eas_build_id_required");
  }

  if (!hasGitCommitSha(evidence?.gitCommitSha)) {
    violations.push("mobile_store_release_git_commit_sha_invalid");
  }

  if (
    !evidence?.appIdentity ||
    typeof evidence.appIdentity !== "object" ||
    Array.isArray(evidence.appIdentity)
  ) {
    violations.push("mobile_store_release_app_identity_required");
  } else {
    if (!isReverseDnsIdentifier(evidence.appIdentity.iosBundleIdentifier)) {
      violations.push("mobile_store_release_ios_bundle_identifier_invalid");
    } else if (evidence.appIdentity.iosBundleIdentifier !== expectedIdentity.iosBundleIdentifier) {
      violations.push("mobile_store_release_ios_bundle_identifier_mismatch");
    }

    if (!isReverseDnsIdentifier(evidence.appIdentity.androidPackage)) {
      violations.push("mobile_store_release_android_package_invalid");
    } else if (evidence.appIdentity.androidPackage !== expectedIdentity.androidPackage) {
      violations.push("mobile_store_release_android_package_mismatch");
    }

    if (!isMobileAppScheme(evidence.appIdentity.appScheme)) {
      violations.push("mobile_store_release_app_scheme_invalid");
    } else if (evidence.appIdentity.appScheme !== expectedIdentity.appScheme) {
      violations.push("mobile_store_release_app_scheme_mismatch");
    }

    if (evidence.appIdentity.mobileAppVariant !== expectedIdentity.mobileAppVariant) {
      violations.push("mobile_store_release_mobile_app_variant_mismatch");
    }

    if (
      evidence.appIdentity.secureStoreKeychainService !==
      expectedIdentity.secureStoreKeychainService
    ) {
      violations.push("mobile_store_release_keychain_service_mismatch");
    }
  }

  if (
    typeof evidence?.appStoreConnectBuildNumber !== "string" ||
    !evidence.appStoreConnectBuildNumber.trim()
  ) {
    violations.push("mobile_store_release_app_store_build_number_required");
  }

  if (!Number.isInteger(evidence?.playConsoleVersionCode) || evidence.playConsoleVersionCode < 1) {
    violations.push("mobile_store_release_play_version_code_invalid");
  }

  if (evidence?.releaseChannel !== "production") {
    violations.push("mobile_store_release_channel_must_be_production");
  }

  if (evidence?.runtimeVersionPolicy !== "appVersion") {
    violations.push("mobile_store_release_runtime_version_policy_invalid");
  }

  if (!isHttpsUrl(evidence?.productionApiOrigin) || isLocalOrDemoOrigin(evidence?.productionApiOrigin)) {
    violations.push("mobile_store_release_api_origin_must_be_https_production");
  }

  if (evidence?.privacyManifestReview?.reviewed !== true) {
    violations.push("mobile_store_release_privacy_manifest_review_required");
  }

  if (
    typeof evidence?.privacyManifestReview?.reviewer !== "string" ||
    !evidence.privacyManifestReview.reviewer.trim()
  ) {
    violations.push("mobile_store_release_privacy_manifest_reviewer_required");
  }

  if (!validTimestamp(privacyReviewedAt, options)) {
    violations.push("mobile_store_release_privacy_manifest_reviewed_at_invalid");
  }

  if (!hasSha256(evidence?.signedArtifactChecksum)) {
    violations.push("mobile_store_release_signed_artifact_checksum_invalid");
  }

  if (evidence?.networkTransportReview?.reviewed !== true) {
    violations.push("mobile_store_release_network_transport_review_required");
  }

  if (
    typeof evidence?.networkTransportReview?.reviewer !== "string" ||
    !evidence.networkTransportReview.reviewer.trim()
  ) {
    violations.push("mobile_store_release_network_transport_reviewer_required");
  }

  if (!validTimestamp(networkReviewedAt, options)) {
    violations.push("mobile_store_release_network_transport_reviewed_at_invalid");
  }

  if (evidence?.networkTransportReview?.androidCleartextTrafficAllowed !== false) {
    violations.push("mobile_store_release_android_cleartext_must_be_disabled");
  }

  if (evidence?.networkTransportReview?.iosArbitraryLoadsAllowed !== false) {
    violations.push("mobile_store_release_ios_arbitrary_loads_must_be_disabled");
  }

  if (evidence?.networkTransportReview?.iosLocalNetworkingAllowed !== false) {
    violations.push("mobile_store_release_ios_local_networking_must_be_disabled");
  }

  if (evidence?.networkTransportReview?.atsExceptionDomainsAllowed !== false) {
    violations.push("mobile_store_release_ats_exception_domains_must_be_disabled");
  }

  if (evidence?.nativeSecureSessionStorageReview?.reviewed !== true) {
    violations.push("mobile_store_release_native_secure_storage_review_required");
  }

  if (
    typeof evidence?.nativeSecureSessionStorageReview?.reviewer !== "string" ||
    !evidence.nativeSecureSessionStorageReview.reviewer.trim()
  ) {
    violations.push("mobile_store_release_native_secure_storage_reviewer_required");
  }

  if (!validTimestamp(secureStorageReviewedAt, options)) {
    violations.push("mobile_store_release_native_secure_storage_reviewed_at_invalid");
  }

  if (evidence?.nativeSecureSessionStorageReview?.nativeSecureStoreRequiredForSessionTokens !== true) {
    violations.push("mobile_store_release_native_secure_store_required_for_session_tokens");
  }

  if (evidence?.nativeSecureSessionStorageReview?.browserPersistentTokenStorageAllowed !== false) {
    violations.push("mobile_store_release_browser_persistent_token_storage_must_be_disabled");
  }

  if (evidence?.nativeSecureSessionStorageReview?.androidAutoBackupExcludesSecureStore !== true) {
    violations.push("mobile_store_release_android_secure_store_backup_must_be_excluded");
  }

  if (
    typeof evidence?.rollbackTarget?.easBuildId !== "string" ||
    !evidence.rollbackTarget.easBuildId.trim()
  ) {
    violations.push("mobile_store_release_rollback_eas_build_id_required");
  }

  if (evidence?.rollbackTarget?.releaseChannel !== "production") {
    violations.push("mobile_store_release_rollback_channel_must_be_production");
  }

  if (!hasGitCommitSha(evidence?.rollbackTarget?.gitCommitSha)) {
    violations.push("mobile_store_release_rollback_git_commit_sha_invalid");
  }

  if (evidence?.rollbackTarget?.runtimeVersionPolicy !== "appVersion") {
    violations.push("mobile_store_release_rollback_runtime_policy_invalid");
  }

  if (
    typeof evidence?.highRiskSessionRecoveryRunbook?.path !== "string" ||
    !evidence.highRiskSessionRecoveryRunbook.path.startsWith("docs/")
  ) {
    violations.push("mobile_store_release_high_risk_runbook_path_required");
  }

  if (!validTimestamp(recoveryReviewedAt, options)) {
    violations.push("mobile_store_release_high_risk_runbook_reviewed_at_invalid");
  }

  if (
    typeof evidence?.policyExceptionExpiryReviewEvidence?.path !== "string" ||
    !evidence.policyExceptionExpiryReviewEvidence.path.startsWith("work/e2e/")
  ) {
    violations.push("mobile_store_release_policy_exception_evidence_path_required");
  }

  if (!hasSha256(evidence?.policyExceptionExpiryReviewEvidence?.sha256)) {
    violations.push("mobile_store_release_policy_exception_evidence_checksum_invalid");
  }

  if (!validTimestamp(policyEvidenceCapturedAt, options)) {
    violations.push("mobile_store_release_policy_exception_evidence_captured_at_invalid");
  }

  if (
    typeof evidence?.ownerApproval?.approvedBy !== "string" ||
    !evidence.ownerApproval.approvedBy.trim()
  ) {
    violations.push("mobile_store_release_owner_approval_required");
  }

  if (
    typeof evidence?.ownerApproval?.changeTicket !== "string" ||
    !/^CHG-[0-9]{4,}$/u.test(evidence.ownerApproval.changeTicket)
  ) {
    violations.push("mobile_store_release_change_ticket_required");
  }

  if (!validTimestamp(approvedAt, options)) {
    violations.push("mobile_store_release_owner_approval_at_invalid");
  }

  if (
    Number.isFinite(approvedAtMs) &&
    Number.isFinite(privacyReviewedAtMs) &&
    approvedAtMs < privacyReviewedAtMs
  ) {
    violations.push("mobile_store_release_owner_approval_before_privacy_review");
  }

  if (
    Number.isFinite(approvedAtMs) &&
    Number.isFinite(recoveryReviewedAtMs) &&
    approvedAtMs < recoveryReviewedAtMs
  ) {
    violations.push("mobile_store_release_owner_approval_before_recovery_runbook_review");
  }

  if (
    Number.isFinite(approvedAtMs) &&
    Number.isFinite(networkReviewedAtMs) &&
    approvedAtMs < networkReviewedAtMs
  ) {
    violations.push("mobile_store_release_owner_approval_before_network_transport_review");
  }

  if (
    Number.isFinite(approvedAtMs) &&
    Number.isFinite(secureStorageReviewedAtMs) &&
    approvedAtMs < secureStorageReviewedAtMs
  ) {
    violations.push("mobile_store_release_owner_approval_before_native_secure_storage_review");
  }

  if (
    Number.isFinite(approvedAtMs) &&
    Number.isFinite(policyEvidenceCapturedAtMs) &&
    approvedAtMs < policyEvidenceCapturedAtMs
  ) {
    violations.push("mobile_store_release_owner_approval_before_policy_exception_evidence");
  }

  if (secretFindings.length) {
    violations.push("mobile_store_release_evidence_must_not_contain_secret_material");
  }

  return {
    schema: storeReleaseEvidenceSchema,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

function resolveStoreReleaseEvidencePath(evidencePath) {
  const requestedPath = evidencePath?.trim() || defaultStoreReleaseEvidencePath;
  const absolutePath = path.isAbsolute(requestedPath)
    ? path.normalize(requestedPath)
    : path.resolve(rootDir, requestedPath);
  const workRoot = path.join(rootDir, "work");
  const relativePath = path.relative(rootDir, absolutePath).split(path.sep).join("/");
  const workRelativePath = path.relative(workRoot, absolutePath);

  if (
    workRelativePath.startsWith("..") ||
    path.isAbsolute(workRelativePath) ||
    path.extname(absolutePath) !== ".json"
  ) {
    return {
      error: "Mobile store release evidence must be a local JSON artifact under work/.",
      path: absolutePath,
      relativePath
    };
  }

  return {
    path: absolutePath,
    relativePath
  };
}

async function checkMobileStoreReleaseEvidence(env = process.env, appIdentity = defaultExpectedAppIdentity) {
  const requiredForCurrentEnv = mobileStoreReleaseEvidenceRequired(env);
  const resolved = resolveStoreReleaseEvidencePath(env.MOBILE_STORE_RELEASE_EVIDENCE_PATH);

  if (resolved.error) {
    return failed("mobile-store-release-evidence", {
      error: resolved.error,
      path: resolved.relativePath,
      requiredForCurrentEnv
    });
  }

  if (!requiredForCurrentEnv) {
    return passed("mobile-store-release-evidence", {
      path: resolved.relativePath,
      requiredForCurrentEnv,
      schema: storeReleaseEvidenceSchema
    });
  }

  let evidence;

  try {
    evidence = JSON.parse(await fs.readFile(resolved.path, "utf8"));
  } catch (error) {
    return failed("mobile-store-release-evidence", {
      error: error instanceof Error ? error.message : String(error),
      path: resolved.relativePath,
      requiredForCurrentEnv
    });
  }

  const validation = validateMobileStoreReleaseEvidenceManifest(evidence, {
    appIdentity
  });

  if (!validation.valid) {
    return failed("mobile-store-release-evidence", {
      path: resolved.relativePath,
      requiredForCurrentEnv,
      secretFindings: validation.secretFindings,
      violations: validation.violations
    });
  }

  return passed("mobile-store-release-evidence", {
    changeTicket: evidence.ownerApproval.changeTicket,
    easBuildId: evidence.easBuildId,
    appIdentity: evidence.appIdentity,
    path: resolved.relativePath,
    requiredForCurrentEnv,
    signedArtifactChecksum: evidence.signedArtifactChecksum
  });
}

function collectBuildProfileEnv(easConfig) {
  return Object.entries(easConfig.build ?? {}).flatMap(([profile, config]) =>
    Object.entries(config.env ?? {}).map(([key, value]) => ({
      key,
      profile,
      value
    }))
  );
}

function expoPluginConfig(plugins, pluginName) {
  if (!Array.isArray(plugins)) {
    return undefined;
  }

  for (const plugin of plugins) {
    if (plugin === pluginName) {
      return {};
    }

    if (Array.isArray(plugin) && plugin[0] === pluginName) {
      return plugin[1] ?? {};
    }
  }

  return undefined;
}

function checkAppConfig(appConfig) {
  const expo = appConfig.expo ?? {};
  const ats = expo.ios?.infoPlist?.NSAppTransportSecurity ?? {};
  const buildProperties = expoPluginConfig(expo.plugins, "expo-build-properties");
  const secureStore = expoPluginConfig(expo.plugins, "expo-secure-store");
  const missing = [];

  if (expo.name !== "Digentra Classroom") {
    missing.push("expo.name");
  }

  if (expo.slug !== "digentra-classroom") {
    missing.push("expo.slug");
  }

  if (expo.runtimeVersion?.policy !== "appVersion") {
    missing.push("expo.runtimeVersion.policy=appVersion");
  }

  if (!isReverseDnsIdentifier(expo.ios?.bundleIdentifier)) {
    missing.push("expo.ios.bundleIdentifier");
  }

  if (expo.ios?.supportsTablet !== true) {
    missing.push("expo.ios.supportsTablet=true");
  }

  if (expo.ios?.infoPlist?.ITSAppUsesNonExemptEncryption !== false) {
    missing.push("expo.ios.infoPlist.ITSAppUsesNonExemptEncryption=false");
  }

  if (ats.NSAllowsArbitraryLoads !== false) {
    missing.push("expo.ios.infoPlist.NSAppTransportSecurity.NSAllowsArbitraryLoads=false");
  }

  if (ats.NSAllowsLocalNetworking !== false) {
    missing.push("expo.ios.infoPlist.NSAppTransportSecurity.NSAllowsLocalNetworking=false");
  }

  if (
    !ats.NSExceptionDomains ||
    typeof ats.NSExceptionDomains !== "object" ||
    Object.keys(ats.NSExceptionDomains).length !== 0
  ) {
    missing.push("expo.ios.infoPlist.NSAppTransportSecurity.NSExceptionDomains={}");
  }

  if (!isReverseDnsIdentifier(expo.android?.package)) {
    missing.push("expo.android.package");
  }

  if (!Number.isInteger(expo.android?.versionCode) || expo.android.versionCode < 1) {
    missing.push("expo.android.versionCode");
  }

  if (!Array.isArray(expo.android?.permissions) || expo.android.permissions.length !== 0) {
    missing.push("expo.android.permissions=[]");
  }

  if (!buildProperties || buildProperties.android?.usesCleartextTraffic !== false) {
    missing.push("expo-build-properties.android.usesCleartextTraffic=false");
  }

  if (!secureStore || secureStore.configureAndroidBackup !== true) {
    missing.push("expo-secure-store.configureAndroidBackup=true");
  }

  if (
    typeof secureStore?.faceIDPermission !== "string" ||
    !secureStore.faceIDPermission.includes("protect enterprise session credentials")
  ) {
    missing.push("expo-secure-store.faceIDPermission=session-credential-purpose");
  }

  if (expo.extra?.enterprise?.apiBaseUrlEnv !== "EXPO_PUBLIC_API_BASE_URL") {
    missing.push("expo.extra.enterprise.apiBaseUrlEnv");
  }

  if (expo.extra?.enterprise?.mobileReleaseContract !== "2026-06-20") {
    missing.push("expo.extra.enterprise.mobileReleaseContract=2026-06-20");
  }

  if (missing.length) {
    return failed("mobile-app-config", {
      bundleIdentifier: expo.ios?.bundleIdentifier,
      missing,
      package: expo.android?.package
    });
  }

  return passed("mobile-app-config", {
    androidPackage: expo.android.package,
    androidUsesCleartextTraffic: buildProperties.android.usesCleartextTraffic,
    iosArbitraryLoadsAllowed: ats.NSAllowsArbitraryLoads,
    iosBundleIdentifier: expo.ios.bundleIdentifier,
    runtimeVersionPolicy: expo.runtimeVersion.policy,
    secureStoreAndroidBackupConfigured: secureStore.configureAndroidBackup
  });
}

function checkEasConfig(easConfig) {
  const preview = easConfig.build?.preview ?? {};
  const production = easConfig.build?.production ?? {};
  const profileEnvEntries = collectBuildProfileEnv(easConfig);
  const forbiddenEnv = profileEnvEntries.filter(({ key }) => forbiddenEnvKeys.has(key));
  const forbiddenPublicIds = profileEnvEntries.filter(({ key }) => forbiddenPublicIdentifiers.has(key));
  const missing = [];

  if (easConfig.cli?.version !== ">= 20.2.0") {
    missing.push("cli.version>=20.2.0");
  }

  if (easConfig.cli?.appVersionSource !== "remote") {
    missing.push("cli.appVersionSource=remote");
  }

  if (preview.distribution !== "internal") {
    missing.push("build.preview.distribution=internal");
  }

  if (preview.channel !== "preview") {
    missing.push("build.preview.channel=preview");
  }

  if (preview.android?.buildType !== "apk") {
    missing.push("build.preview.android.buildType=apk");
  }

  if (preview.ios?.simulator !== false) {
    missing.push("build.preview.ios.simulator=false");
  }

  if (production.channel !== "production") {
    missing.push("build.production.channel=production");
  }

  if (production.autoIncrement !== true) {
    missing.push("build.production.autoIncrement=true");
  }

  const productionEnv = production.env ?? {};
	  const requiredProductionEnv = {
	    APP_ENV: "production",
	    DEPLOYMENT_TARGET: "cloudflare",
	    ENTERPRISE_STATE_BACKEND: "postgres",
    EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE:
      "digentra.enterprise.session.production.v1",
    EXPO_PUBLIC_MOBILE_APP_VARIANT: "production",
	    REQUIRE_ENTERPRISE_SSO_JWT: "true",
	    REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true",
	    REQUIRE_ENTERPRISE_SESSION: "true",
	    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true",
	    REQUIRE_SIGNED_ENTERPRISE_SESSION: "true",
	    REQUIRE_TENANT_HEADER: "true"
	  };

  for (const [key, value] of Object.entries(requiredProductionEnv)) {
    if (productionEnv[key] !== value) {
      missing.push(`build.production.env.${key}=${value}`);
    }
  }

  if (!isHttpsUrl(productionEnv.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.production.env.EXPO_PUBLIC_API_BASE_URL=https");
  } else if (isLocalOrDemoOrigin(productionEnv.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.production.env.EXPO_PUBLIC_API_BASE_URL=non-local-non-demo-production-origin");
  }

  if (!isHttpsUrl(productionEnv.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL)) {
    missing.push("build.production.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL=https");
  } else if (isLocalOrDemoOrigin(productionEnv.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL)) {
    missing.push(
      "build.production.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL=non-local-non-demo-production-origin"
    );
  }

  if (!isHttpsUrl(preview.env?.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.preview.env.EXPO_PUBLIC_API_BASE_URL=https");
  } else if (isReservedOrLocalOrigin(preview.env?.EXPO_PUBLIC_API_BASE_URL)) {
    missing.push("build.preview.env.EXPO_PUBLIC_API_BASE_URL=non-placeholder-origin");
  }

  if (!isHttpsUrl(preview.env?.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL)) {
    missing.push("build.preview.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL=https");
  } else if (isReservedOrLocalOrigin(preview.env?.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL)) {
    missing.push("build.preview.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL=non-placeholder-origin");
  }

  if (preview.env?.EXPO_PUBLIC_MOBILE_APP_VARIANT !== "preview") {
    missing.push("build.preview.env.EXPO_PUBLIC_MOBILE_APP_VARIANT=preview");
  }

  if (
    preview.env?.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE !==
    "digentra.enterprise.session.preview.v1"
  ) {
    missing.push(
      "build.preview.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE=preview-keychain"
    );
  }

  if (missing.length || forbiddenEnv.length || forbiddenPublicIds.length) {
    return failed("mobile-eas-config", {
      forbiddenEnv,
      forbiddenPublicIds,
      missing
    });
  }

  return passed("mobile-eas-config", {
    cliVersion: easConfig.cli.version,
    previewDistribution: preview.distribution,
    productionChannel: production.channel
  });
}

function withTemporaryEnv(env, operation) {
  const previousValues = new Map(
    Object.keys(env).map((key) => [key, process.env[key]])
  );

  try {
    for (const [key, value] of Object.entries(env)) {
      process.env[key] = value;
    }

    return operation();
  } finally {
    for (const [key, value] of previousValues.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function resolveExpoConfigForProfile(buildExpoConfig, appConfig, profile) {
  const env =
    profile === "production"
      ? {
          APP_ENV: "production",
          EAS_BUILD_PROFILE: "production",
          EXPO_PUBLIC_APP_NAME: "Digentra Classroom",
          EXPO_PUBLIC_MOBILE_APP_VARIANT: "production"
        }
      : {
          APP_ENV: "staging",
          EAS_BUILD_PROFILE: "preview",
          EXPO_PUBLIC_APP_NAME: "Digentra Classroom Preview",
          EXPO_PUBLIC_MOBILE_APP_VARIANT: "preview"
        };

  return withTemporaryEnv(env, () =>
    buildExpoConfig({
      config: appConfig.expo,
      profile
    })
  );
}

function identityFromResolvedExpoConfig(config) {
  const mobileIdentity = config?.extra?.enterprise?.mobileIdentity ?? {};

  return {
    androidPackage: config?.android?.package,
    appScheme: config?.scheme,
    iosBundleIdentifier: config?.ios?.bundleIdentifier,
    mobileAppVariant: mobileIdentity.variant,
    secureStoreKeychainService: mobileIdentity.secureStoreKeychainService
  };
}

function assertResolvedIdentity(identity, expected, prefix, missing) {
  for (const [key, value] of Object.entries(expected)) {
    if (identity[key] !== value) {
      missing.push(`${prefix}.${key}=${value}`);
    }
  }
}

function checkMobileIdentitySeparation(appConfigJsSource, appConfig, easConfig) {
  const missing = [];

  for (const fragment of [
    "resolveMobileAppIdentity",
    "digentraclassroompreview",
    "com.digentra.classroom.preview",
    "digentra.enterprise.session.preview.v1",
    "digentra.enterprise.session.production.v1"
  ]) {
    if (!appConfigJsSource.includes(fragment)) {
      missing.push(`app.config.js fragment: ${fragment}`);
    }
  }

  let buildExpoConfig;

  try {
    const resolvedPath = require.resolve(appConfigJsPath);
    delete require.cache[resolvedPath];
    buildExpoConfig = require(appConfigJsPath);
  } catch (error) {
    return failed("mobile-identity-separation", {
      error: error instanceof Error ? error.message : String(error),
      missing
    });
  }

  if (typeof buildExpoConfig !== "function") {
    return failed("mobile-identity-separation", {
      missing: [...missing, "app.config.js must export a config function"]
    });
  }

  const productionIdentity = identityFromResolvedExpoConfig(
    resolveExpoConfigForProfile(buildExpoConfig, appConfig, "production")
  );
  const previewIdentity = identityFromResolvedExpoConfig(
    resolveExpoConfigForProfile(buildExpoConfig, appConfig, "preview")
  );
  const expectedProductionIdentity = {
    androidPackage: "com.digentra.classroom",
    appScheme: "digentraclassroom",
    iosBundleIdentifier: "com.digentra.classroom",
    mobileAppVariant: "production",
    secureStoreKeychainService: "digentra.enterprise.session.production.v1"
  };
  const expectedPreviewIdentity = {
    androidPackage: "com.digentra.classroom.preview",
    appScheme: "digentraclassroompreview",
    iosBundleIdentifier: "com.digentra.classroom.preview",
    mobileAppVariant: "preview",
    secureStoreKeychainService: "digentra.enterprise.session.preview.v1"
  };

  assertResolvedIdentity(
    productionIdentity,
    expectedProductionIdentity,
    "production identity",
    missing
  );
  assertResolvedIdentity(previewIdentity, expectedPreviewIdentity, "preview identity", missing);

  for (const key of [
    "androidPackage",
    "appScheme",
    "iosBundleIdentifier",
    "secureStoreKeychainService"
  ]) {
    if (productionIdentity[key] === previewIdentity[key]) {
      missing.push(`preview and production identity must not share ${key}`);
    }
  }

  if (
    easConfig.build?.production?.env?.EXPO_PUBLIC_MOBILE_APP_VARIANT !==
    expectedProductionIdentity.mobileAppVariant
  ) {
    missing.push("eas production mobile app variant");
  }

  if (
    easConfig.build?.preview?.env?.EXPO_PUBLIC_MOBILE_APP_VARIANT !==
    expectedPreviewIdentity.mobileAppVariant
  ) {
    missing.push("eas preview mobile app variant");
  }

  if (
    easConfig.build?.production?.env?.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE !==
    expectedProductionIdentity.secureStoreKeychainService
  ) {
    missing.push("eas production keychain service");
  }

  if (
    easConfig.build?.preview?.env?.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE !==
    expectedPreviewIdentity.secureStoreKeychainService
  ) {
    missing.push("eas preview keychain service");
  }

  if (missing.length) {
    return failed("mobile-identity-separation", {
      missing,
      previewIdentity,
      productionIdentity
    });
  }

  return passed("mobile-identity-separation", {
    previewIdentity,
    productionIdentity
  });
}

function checkDocsAndAutomation(packageJson, readinessSource, mobileDocSource) {
  const missing = [];

  if (!packageJson.scripts?.["verify:mobile-release"]) {
    missing.push("package.json scripts.verify:mobile-release");
  }

  if (!packageJson.dependencies?.["expo-secure-store"]) {
    missing.push("package.json dependencies.expo-secure-store");
  }

  if (!readinessSource.includes("mobile-release")) {
    missing.push("enterprise-production-readiness mobile-release check");
  }

  for (const fragment of [
    "eas.json",
    "app.json",
    "app.config.js",
    "EXPO_PUBLIC_API_BASE_URL",
    "EXPO_PUBLIC_MOBILE_APP_VARIANT",
    "EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE",
    "EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL",
    "Preview and Production Identity Isolation",
    "digentraclassroompreview",
    "com.digentra.classroom.preview",
    "Do not put server secrets",
    "Native Storage and Offline Data",
    "Native Secure Session Storage",
    "Native Network Transport",
    "Android cleartext traffic is disabled",
    "iOS App Transport Security",
    "Production Auth Flow",
    "High-Risk Session Recovery",
    "expired-session mobile auth handoff evidence",
	    "Network Failure States",
	    "Store Release Evidence",
	    "MOBILE_STORE_RELEASE_EVIDENCE_PATH",
	    "digentra-mobile-store-release-evidence-v1",
	    "networkTransportReview",
	    "nativeSecureSessionStorageReview",
	    "enterpriseMobileReleaseReadiness"
	  ]) {
    if (!mobileDocSource.includes(fragment)) {
      missing.push(`docs fragment: ${fragment}`);
    }
  }

  if (missing.length) {
    return failed("mobile-docs-and-automation", {
      missing
    });
  }

  return passed("mobile-docs-and-automation", {
    docs: "docs/enterprise-mobile-release.md",
    script: "verify:mobile-release"
  });
}

function checkMobileRuntimeHardening(
  readinessSource,
  readinessTestSource,
  apiRuntimeSource,
  apiRuntimeTestSource,
  resourceHistoryStorageSource,
  resourceHistoryStorageTestSource
) {
  const requiredReadinessFragments = [
    "asyncStorageAllowedForSensitiveData: false",
    "browserPersistentTokenStorageAllowed: false",
    "nativeSecureStorageRequiredBeforeOfflineSensitiveData: true",
    "nativeSecureStoreRequiredForSessionSecrets: true",
    "secureStoreAndroidBackupExcluded: true",
    "secureStorePluginRequired: true",
	    "sensitiveOfflineStorageAllowed: false",
	    "production_api_base_url_must_not_use_local_or_demo_origin",
	    "production_mobile_build_must_not_bundle_public_enterprise_identity",
	    "signed_enterprise_session_required_flag_must_be_true",
	    "postgres_enterprise_session_auth_required_flag_must_be_true",
	    "enterprise_sso_jwt_required_flag_must_be_true",
	    "enterprise_sso_jwt_tenant_claim_required_flag_must_be_true",
	    "safeFailureStates",
	    "androidCleartextTrafficAllowed: false",
	    "iosArbitraryLoadsAllowed: false",
	    "iosLocalNetworkingAllowed: false",
	    "atsExceptionDomainsAllowed: false",
	    "signed artifact checksum",
	    "network transport policy review",
	    "native secure session storage review",
	    "sessionRecoveryPolicy",
	    "policyExceptionExpiryReviewRequired: true",
	    "privilegedAnomalyOwnerReviewRequired: true",
	    "machineReadableManifestRequired: true",
	    "storeReleaseEvidenceSchema",
      "mobile_app_variant_must_match_build_profile",
      "mobile_keychain_service_must_match_build_profile"
	  ];
  const requiredReadinessTestFragments = [
    "requires secure storage, enterprise auth, safe network states, and store evidence",
    "rejects production mobile config with localhost",
    "rejects production mobile config with staging API origin leakage",
	    "allows preview builds to use public demo identity only outside production",
    "rejects production mobile releases that reuse preview identity",
    "high-risk session recovery runbook",
    "network transport policy review",
    "native secure session storage review",
    "policy exception expiry review evidence",
	    "machine-readable store release evidence manifest"
	  ];
  const requiredApiRuntimeFragments = [
    "const enterpriseHeaderValuePattern = /^[A-Za-z0-9._~+:/=-]+$/;",
    "enterpriseHeaderValuePattern.test(value)",
    "function safeEnterpriseHeaderValue(value: string): string",
    "const trimmedSessionId = safeEnterpriseHeaderValue(sessionId);",
    "const sessionIdHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionId);",
    "const sessionTokenHeader = safeEnterpriseHeaderValue(runtimeEnterpriseSessionToken);",
    "ENTERPRISE_SESSION_KEYCHAIN_SERVICE"
  ];
  const requiredApiRuntimeTestFragments = [
    "does not bootstrap demo sessions in production mobile releases",
    "clears stale mobile sessions when production requires high-risk recovery",
    "keeps runtime sessions in memory when native storage is unavailable",
    "rejects malformed native runtime session header values before persistence",
    "does not persist bearer session tokens in browser localStorage",
    "drops malformed browser stored session ids before enterprise headers",
    "persists native runtime session secrets in Expo SecureStore",
    "restores runtime sessions from native SecureStore",
    "deletes malformed native SecureStore session secrets before headers",
    "deletes rejected native SecureStore session tokens during high-risk recovery"
  ];
  const requiredResourceHistoryFragments = [
    "IS_ENTERPRISE_PRODUCTION_BUILD",
    "RESOURCE_HISTORY_STORAGE_KEY",
    "function plaintextResourceHistoryStorageEnabled(): boolean",
    "return !IS_ENTERPRISE_PRODUCTION_BUILD",
    "async function purgePlaintextResourceHistory(): Promise<void>",
    "await AsyncStorage.removeItem(HISTORY_KEY)",
    "if (!plaintextResourceHistoryStorageEnabled())"
  ];
  const requiredResourceHistoryTestFragments = [
    "keeps plaintext resource history available for local development",
    "purges plaintext resource history instead of using AsyncStorage setItem in production builds",
    "expect(asyncStorageMock.setItem).not.toHaveBeenCalled()",
    "expect(asyncStorageMock.removeItem).toHaveBeenCalledWith(storage.RESOURCE_HISTORY_STORAGE_KEY)"
  ];
  const missing = [
    ...requiredReadinessFragments
      .filter((fragment) => !readinessSource.includes(fragment))
      .map((fragment) => `readiness source: ${fragment}`),
    ...requiredReadinessTestFragments
      .filter((fragment) => !readinessTestSource.includes(fragment))
      .map((fragment) => `readiness test: ${fragment}`),
    ...requiredApiRuntimeFragments
      .filter((fragment) => !apiRuntimeSource.includes(fragment))
      .map((fragment) => `api runtime source: ${fragment}`),
    ...requiredApiRuntimeTestFragments
      .filter((fragment) => !apiRuntimeTestSource.includes(fragment))
      .map((fragment) => `api runtime test: ${fragment}`),
    ...requiredResourceHistoryFragments
      .filter((fragment) => !resourceHistoryStorageSource.includes(fragment))
      .map((fragment) => `resource history source: ${fragment}`),
    ...requiredResourceHistoryTestFragments
      .filter((fragment) => !resourceHistoryStorageTestSource.includes(fragment))
      .map((fragment) => `resource history test: ${fragment}`)
  ];

  if (missing.length) {
    return failed("mobile-runtime-hardening", {
      missing
    });
  }

  return passed("mobile-runtime-hardening", {
    readiness: "src/features/enterprise/enterpriseMobileReleaseReadiness.ts",
    runtimeTests: [
      "src/features/enterprise/enterpriseApiRuntime.ts",
      "src/features/enterprise/enterpriseMobileReleaseReadiness.test.ts",
      "src/features/enterprise/enterpriseApiRuntime.test.ts",
      "src/storage/resourceHistoryStorage.ts",
      "src/storage/resourceHistoryStorage.test.ts"
    ]
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

    const [
    appConfigJsSource,
    appJsonSource,
    easJsonSource,
    packageJsonSource,
    readinessSource,
    mobileDocSource,
    mobileReadinessSource,
    mobileReadinessTestSource,
    apiRuntimeSource,
    apiRuntimeTestSource,
    resourceHistoryStorageSource,
    resourceHistoryStorageTestSource
  ] =
    await Promise.all([
      fs.readFile(appConfigJsPath, "utf8"),
      fs.readFile(appJsonPath, "utf8"),
      fs.readFile(easJsonPath, "utf8"),
      fs.readFile(packageJsonPath, "utf8"),
      fs.readFile(readinessPath, "utf8"),
      fs.readFile(mobileDocPath, "utf8"),
      fs.readFile(mobileReadinessPath, "utf8"),
      fs.readFile(mobileReadinessTestPath, "utf8"),
      fs.readFile(apiRuntimePath, "utf8"),
      fs.readFile(apiRuntimeTestPath, "utf8"),
      fs.readFile(resourceHistoryStoragePath, "utf8"),
      fs.readFile(resourceHistoryStorageTestPath, "utf8")
    ]);
  const appConfig = JSON.parse(appJsonSource);
  const easConfig = JSON.parse(easJsonSource);
  const packageJson = JSON.parse(packageJsonSource);
  const behaviorTestRun = runVitestBehaviorTests(mobileReleaseBehaviorTestFiles);
  const checks = [
    checkAppConfig(appConfig),
    checkEasConfig(easConfig),
    checkMobileIdentitySeparation(appConfigJsSource, appConfig, easConfig),
    checkDocsAndAutomation(packageJson, readinessSource, mobileDocSource),
    checkMobileRuntimeHardening(
      mobileReadinessSource,
      mobileReadinessTestSource,
      apiRuntimeSource,
      apiRuntimeTestSource,
      resourceHistoryStorageSource,
      resourceHistoryStorageTestSource
    ),
    behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error
      ? passed("mobile-runtime-behavior-tests", behaviorTestRun)
      : failed("mobile-runtime-behavior-tests", behaviorTestRun),
    await checkMobileStoreReleaseEvidence(process.env, appIdentityFromConfig(appConfig))
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    checks,
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
