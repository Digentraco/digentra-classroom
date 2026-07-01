import path from "node:path";

export const KMS_KEYRING_LIVE_EVIDENCE_SCHEMA =
  "digentra-enterprise-kms-keyring-live-evidence-v1";
export const DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH =
  "work/enterprise-kms-keyring-live-evidence.json";
export const DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH =
  "work/enterprise-kms-keyring-live-evidence.template.json";

const allowedProviderClasses = new Set([
  "aws_kms",
  "azure_key_vault",
  "external_kms",
  "gcp_cloud_kms"
]);
const allowedSourceKinds = new Set([
  "kms-api",
  "provider-console-export",
  "secret-manager-export",
  "change-management-export"
]);
const requiredApprovalRoles = new Set(["platform-owner", "security-owner"]);
const requiredSeparateProducts = new Set(["digentra", "digentra-core"]);

const rawSecretKeyPattern =
  /(?:api[_-]?key|arn|connection[_-]?string|database[_-]?url|dsn|key[_-]?id|password|plain[_-]?text|plaintext|private[_-]?key|provider[_-]?key[_-]?id|raw|resource[_-]?id|secret|token|uri|url)$/iu;
const rawSecretValuePatterns = [
  /arn:aws:kms:/iu,
  /projects\/[^/\s"']+\/locations\/[^/\s"']+\/keyRings\/[^/\s"']+\/cryptoKeys\//iu,
  /https:\/\/[^\s"']+/iu,
  /postgres(?:ql)?:\/\/[^\s"']+/iu,
  /\bbearer\s+[a-z0-9._~+/=-]{12,}/iu,
  /\bdop_v1_[a-z0-9_-]+/iu,
  /\bsk_(?:live|test)_[a-z0-9_-]{8,}/iu,
  /\bsk-[a-z0-9_-]{16,}/iu,
  /\bwhsec_[a-z0-9_-]{8,}/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u
];

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function parseTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestampMs = Date.parse(value);

  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  return {
    iso: new Date(timestampMs).toISOString(),
    timestampMs
  };
}

function minutesBetween(later, earlier) {
  return (later.timestampMs - earlier.timestampMs) / 60000;
}

function daysBetween(later, earlier) {
  return minutesBetween(later, earlier) / (60 * 24);
}

function isWorkJsonArtifactPath(value) {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  const normalized = value.trim().replace(/\\/gu, "/");

  return (
    !path.isAbsolute(normalized) &&
    normalized.startsWith("work/") &&
    normalized.endsWith(".json") &&
    !normalized.split("/").includes("..")
  );
}

function validateBoundedTimestamp({
  futureIssue,
  issues,
  maxAgeDays,
  maxAgeMinutes,
  missingIssue,
  now,
  staleIssue,
  value
}) {
  const timestamp = parseTimestamp(value);

  if (!timestamp) {
    issues.push(missingIssue);
    return undefined;
  }

  if (!now) {
    return timestamp;
  }

  if (minutesBetween(timestamp, now) > 5) {
    issues.push(futureIssue);
  }

  if (maxAgeMinutes && minutesBetween(now, timestamp) > maxAgeMinutes) {
    issues.push(staleIssue);
  }

  if (maxAgeDays && daysBetween(now, timestamp) > maxAgeDays) {
    issues.push(staleIssue);
  }

  return timestamp;
}

function collectSecretIssues(value, issues, segments = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectSecretIssues(item, issues, [...segments, String(index)]));
    return issues;
  }

  if (!isObject(value)) {
    if (
      typeof value === "string" &&
      rawSecretValuePatterns.some((pattern) => pattern.test(value))
    ) {
      issues.push(`secret-like-value:${segments.join(".") || "$"}`);
    }

    return issues;
  }

  for (const [key, child] of Object.entries(value)) {
    const childSegments = [...segments, key];

    if (rawSecretKeyPattern.test(key) && !/Sha256$/u.test(key)) {
      issues.push(`secret-like-key:${childSegments.join(".")}`);
    }

    collectSecretIssues(child, issues, childSegments);
  }

  return issues;
}

export function resolveKmsKeyringLiveEvidencePath(evidencePath, options = {}) {
  const baseRoot = options.rootDir ?? process.cwd();
  const workRoot = path.join(baseRoot, "work");
  const candidate = evidencePath?.trim() || DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH;

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(candidate)) {
    return {
      error: "KMS keyring live evidence path must be a local JSON artifact."
    };
  }

  const absolutePath = path.isAbsolute(candidate)
    ? path.normalize(candidate)
    : path.resolve(baseRoot, candidate);
  const relativePath = path.relative(baseRoot, absolutePath).split(path.sep).join("/");
  const relativeToWork = path.relative(workRoot, absolutePath);

  if (
    !relativeToWork ||
    relativeToWork.startsWith("..") ||
    path.isAbsolute(relativeToWork)
  ) {
    return {
      error: "KMS keyring live evidence path must stay under work/.",
      path: absolutePath
    };
  }

  if (path.extname(absolutePath) !== ".json") {
    return {
      error: "KMS keyring live evidence path must be a JSON artifact.",
      path: absolutePath
    };
  }

  return {
    path: absolutePath,
    relativePath
  };
}

export function buildKmsKeyringLiveEvidenceTemplate(keyring, options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const keyringSha256 =
    options.keyringSha256 ?? "sha256:REPLACE_WITH_CHECKED_IN_KEYRING_SHA256";

  return {
    approvals: [
      {
        approvedAt: "REPLACE_WITH_PLATFORM_OWNER_APPROVAL_ISO8601",
        approverSha256: "sha256:REPLACE_WITH_PLATFORM_OWNER_IDENTITY_HASH",
        mfaReviewed: true,
        role: "platform-owner"
      },
      {
        approvedAt: "REPLACE_WITH_SECURITY_OWNER_APPROVAL_ISO8601",
        approverSha256: "sha256:REPLACE_WITH_SECURITY_OWNER_IDENTITY_HASH",
        mfaReviewed: true,
        role: "security-owner"
      }
    ],
    generatedAt,
    instructions: {
      hashPolicy: "Hash provider identifiers outside this repository; store only sha256: digests here.",
      protectedEnvironmentVariable: "Set the completed JSON as PRODUCTION_KMS_KEYRING_LIVE_EVIDENCE_JSON in the protected environment.",
      rawIdentifierPolicy: "Do not paste provider key ids, ARNs, URLs, tokens, or secret values into this file."
    },
    isolation: {
      localDevelopmentManagedKmsKeys: false,
      noRawSecretMaterialObserved: true,
      noSharedKeysWithOtherProducts: true,
      separateFromProducts: ["digentra", "digentra-core", "digentra-main"],
      tenantDataKeyModel: "tenant and artifact DEKs are generated separately and wrapped by the purpose-scoped key"
    },
    keyringSchema: keyring?.schema ?? "digentra-enterprise-kms-keyring-v1",
    keyringSha256,
    keys: asArray(keyring?.keys).map((plannedKey) => ({
      alias: plannedKey.alias,
      deletionProtectionEnabled: true,
      enabled: true,
      environment: plannedKey.environment,
      lastRotatedAt: "REPLACE_WITH_LAST_ROTATED_ISO8601",
      nextRotationDueAt: "REPLACE_WITH_NEXT_ROTATION_DUE_ISO8601",
      providerClass: plannedKey.providerClass,
      providerKeyIdSha256: "sha256:REPLACE_WITH_PROVIDER_KEY_ID_HASH",
      providerObservedAt: "REPLACE_WITH_PROVIDER_OBSERVED_ISO8601",
      providerResourceSha256: "sha256:REPLACE_WITH_PROVIDER_RESOURCE_HASH",
      purpose: plannedKey.purpose,
      rawProviderIdentifierStored: false,
      rotationEnabled: true,
      scope: plannedKey.scope
    })),
    product: "digentra-classroom",
    provider: {
      crossRegionRecoveryReviewed: true,
      deletionProtectionRequired: true,
      managementPlaneMfaRequired: true,
      providerAccountSha256: "sha256:REPLACE_WITH_PROVIDER_ACCOUNT_HASH",
      providerClass: asArray(keyring?.keys)[0]?.providerClass ?? "aws_kms"
    },
    schema: KMS_KEYRING_LIVE_EVIDENCE_SCHEMA,
    source: {
      capturedBy: "REPLACE_WITH_CAPTURE_AUTOMATION_OR_OPERATOR",
      changeTicket: "CHG-REPLACE-WITH-APPROVED-TICKET",
      evidenceArtifacts: [
        {
          label: "provider-kms-inventory-redacted",
          path: "work/provider-kms-inventory-redacted.json",
          sha256: "sha256:REPLACE_WITH_REDACTED_PROVIDER_INVENTORY_HASH"
        }
      ],
      kind: "kms-api"
    },
    templateOnly: true
  };
}

function buildSourceIssues(evidence) {
  const source = evidence?.source;
  const issues = [];

  if (!isObject(source)) {
    return ["missing-source"];
  }

  if (!allowedSourceKinds.has(source.kind)) {
    issues.push("invalid-source-kind");
  }

  if (typeof source.capturedBy !== "string" || !source.capturedBy.trim()) {
    issues.push("missing-source-captured-by");
  }

  if (typeof source.changeTicket !== "string" || !/^CHG-[A-Z0-9-]+$/u.test(source.changeTicket)) {
    issues.push("invalid-source-change-ticket");
  }

  const artifacts = asArray(source.evidenceArtifacts);

  if (!artifacts.length) {
    issues.push("missing-kms-keyring-live-evidence-artifacts");
  }

  artifacts.forEach((artifact, index) => {
    if (!isWorkJsonArtifactPath(artifact?.path)) {
      issues.push(`invalid-kms-live-evidence-artifact-path:${index}`);
    }

    if (!hasSha256(artifact?.sha256)) {
      issues.push(`invalid-kms-live-evidence-artifact-sha256:${index}`);
    }

    if (typeof artifact?.label !== "string" || !artifact.label.trim()) {
      issues.push(`missing-kms-live-evidence-artifact-label:${index}`);
    }
  });

  return issues;
}

function buildIsolationIssues(evidence) {
  const isolation = evidence?.isolation;
  const issues = [];

  if (!isObject(isolation)) {
    return ["missing-kms-live-isolation"];
  }

  if (isolation.noSharedKeysWithOtherProducts !== true) {
    issues.push("shared-kms-keys-with-other-products-not-denied");
  }

  if (isolation.localDevelopmentManagedKmsKeys !== false) {
    issues.push("local-development-managed-kms-keys-not-denied");
  }

  if (isolation.noRawSecretMaterialObserved !== true) {
    issues.push("raw-secret-material-not-denied");
  }

  if (
    typeof isolation.tenantDataKeyModel !== "string" ||
    !/\bDEKs?\b/u.test(isolation.tenantDataKeyModel) ||
    !/\bwrapped\b/u.test(isolation.tenantDataKeyModel)
  ) {
    issues.push("kms-live-isolation-must-use-wrapped-deks");
  }

  const separateFromProducts = asArray(isolation.separateFromProducts);

  for (const productName of requiredSeparateProducts) {
    if (!separateFromProducts.includes(productName)) {
      issues.push(`kms-live-isolation-missing-product:${productName}`);
    }
  }

  return issues;
}

function buildProviderIssues(evidence) {
  const provider = evidence?.provider;
  const issues = [];

  if (!isObject(provider)) {
    return ["missing-kms-live-provider"];
  }

  if (!allowedProviderClasses.has(provider.providerClass)) {
    issues.push("invalid-kms-live-provider-class");
  }

  if (!hasSha256(provider.providerAccountSha256)) {
    issues.push("invalid-kms-live-provider-account-sha256");
  }

  if (provider.managementPlaneMfaRequired !== true) {
    issues.push("kms-live-management-plane-mfa-not-required");
  }

  if (provider.deletionProtectionRequired !== true) {
    issues.push("kms-live-deletion-protection-not-required");
  }

  if (provider.crossRegionRecoveryReviewed !== true) {
    issues.push("kms-live-cross-region-recovery-not-reviewed");
  }

  return issues;
}

function buildApprovalIssues(evidence, now, maxApprovalAgeDays) {
  const approvals = asArray(evidence?.approvals);
  const issues = [];
  const roles = new Set();

  if (approvals.length < 2) {
    issues.push("kms-live-needs-two-approvals");
  }

  approvals.forEach((approval, index) => {
    if (!isObject(approval)) {
      issues.push(`invalid-kms-live-approval:${index}`);
      return;
    }

    if (typeof approval.role !== "string" || !approval.role.trim()) {
      issues.push(`missing-kms-live-approval-role:${index}`);
    } else {
      roles.add(approval.role);
    }

    if (!hasSha256(approval.approverSha256)) {
      issues.push(`invalid-kms-live-approval-approver-sha256:${index}`);
    }

    if (approval.mfaReviewed !== true) {
      issues.push(`kms-live-approval-mfa-not-reviewed:${index}`);
    }

    validateBoundedTimestamp({
      futureIssue: `kms-live-approval-in-future:${index}`,
      issues,
      maxAgeDays: maxApprovalAgeDays,
      missingIssue: `invalid-kms-live-approval-timestamp:${index}`,
      now,
      staleIssue: `kms-live-approval-stale:${index}`,
      value: approval.approvedAt
    });
  });

  for (const role of requiredApprovalRoles) {
    if (!roles.has(role)) {
      issues.push(`missing-kms-live-approval-role:${role}`);
    }
  }

  return issues;
}

function expectedKeyMap(keyring) {
  return new Map(
    asArray(keyring?.keys)
      .filter((key) => isObject(key) && typeof key.alias === "string")
      .map((key) => [key.alias, key])
  );
}

function buildKeyIssues(evidence, keyring, now, options) {
  const issues = [];
  const evidenceKeys = asArray(evidence?.keys);
  const expectedKeys = expectedKeyMap(keyring);
  const seenAliases = new Set();

  if (evidenceKeys.length !== expectedKeys.size) {
    issues.push("kms-live-key-count-mismatch");
  }

  evidenceKeys.forEach((key, index) => {
    if (!isObject(key)) {
      issues.push(`invalid-kms-live-key:${index}`);
      return;
    }

    const alias = typeof key.alias === "string" ? key.alias : "";
    const expected = expectedKeys.get(alias);

    if (!alias) {
      issues.push(`missing-kms-live-key-alias:${index}`);
    } else if (seenAliases.has(alias)) {
      issues.push(`duplicate-kms-live-key-alias:${alias}`);
    } else {
      seenAliases.add(alias);
    }

    if (!expected) {
      issues.push(`unexpected-kms-live-key:${alias || index}`);
    } else {
      for (const field of ["environment", "purpose", "scope"]) {
        if (key[field] !== expected[field]) {
          issues.push(`kms-live-key-${field}-mismatch:${alias}`);
        }
      }
    }

    if (!allowedProviderClasses.has(key.providerClass)) {
      issues.push(`invalid-kms-live-key-provider-class:${alias || index}`);
    }

    if (!hasSha256(key.providerKeyIdSha256)) {
      issues.push(`invalid-kms-live-key-provider-id-sha256:${alias || index}`);
    }

    if (!hasSha256(key.providerResourceSha256)) {
      issues.push(`invalid-kms-live-key-provider-resource-sha256:${alias || index}`);
    }

    if (key.rawProviderIdentifierStored !== false) {
      issues.push(`kms-live-key-raw-provider-id-not-denied:${alias || index}`);
    }

    if (key.enabled !== true) {
      issues.push(`kms-live-key-not-enabled:${alias || index}`);
    }

    if (key.rotationEnabled !== true) {
      issues.push(`kms-live-key-rotation-not-enabled:${alias || index}`);
    }

    if (key.deletionProtectionEnabled !== true) {
      issues.push(`kms-live-key-deletion-protection-not-enabled:${alias || index}`);
    }

    const lastRotatedAt = validateBoundedTimestamp({
      futureIssue: `kms-live-key-last-rotated-in-future:${alias || index}`,
      issues,
      maxAgeDays: options.maxRotationCadenceDays,
      missingIssue: `invalid-kms-live-key-last-rotated-at:${alias || index}`,
      now,
      staleIssue: `kms-live-key-rotation-overdue:${alias || index}`,
      value: key.lastRotatedAt
    });
    const nextRotationDueAt = parseTimestamp(key.nextRotationDueAt);

    if (!nextRotationDueAt) {
      issues.push(`invalid-kms-live-key-next-rotation-due-at:${alias || index}`);
    } else if (now) {
      if (nextRotationDueAt.timestampMs <= now.timestampMs) {
        issues.push(`kms-live-key-next-rotation-overdue:${alias || index}`);
      }

      if (daysBetween(nextRotationDueAt, now) > options.maxRotationCadenceDays + 7) {
        issues.push(`kms-live-key-next-rotation-too-far:${alias || index}`);
      }
    }

    if (
      lastRotatedAt &&
      nextRotationDueAt &&
      daysBetween(nextRotationDueAt, lastRotatedAt) > options.maxRotationCadenceDays + 7
    ) {
      issues.push(`kms-live-key-rotation-window-exceeds-policy:${alias || index}`);
    }

    validateBoundedTimestamp({
      futureIssue: `kms-live-key-observed-in-future:${alias || index}`,
      issues,
      maxAgeMinutes: options.maxEvidenceAgeMinutes,
      missingIssue: `invalid-kms-live-key-observed-at:${alias || index}`,
      now,
      staleIssue: `kms-live-key-observation-stale:${alias || index}`,
      value: key.providerObservedAt
    });
  });

  for (const alias of expectedKeys.keys()) {
    if (!seenAliases.has(alias)) {
      issues.push(`missing-kms-live-key:${alias}`);
    }
  }

  return issues;
}

export function buildKmsKeyringLiveEvidenceGate(evidence, keyring, options = {}) {
  const issues = [];
  const now = parseTimestamp(options.now ?? new Date().toISOString());
  const maxEvidenceAgeMinutes = Number.isInteger(options.maxEvidenceAgeMinutes)
    ? options.maxEvidenceAgeMinutes
    : 60;
  const maxApprovalAgeDays = Number.isInteger(options.maxApprovalAgeDays)
    ? options.maxApprovalAgeDays
    : 90;
  const maxRotationCadenceDays = Number.isInteger(options.maxRotationCadenceDays)
    ? options.maxRotationCadenceDays
    : 90;
  const normalizedOptions = {
    maxApprovalAgeDays,
    maxEvidenceAgeMinutes,
    maxRotationCadenceDays
  };

  if (!isObject(evidence)) {
    issues.push("kms-live-evidence-must-be-object");
  }

  if (!isObject(keyring)) {
    issues.push("kms-live-keyring-must-be-object");
  }

  if (evidence?.schema !== KMS_KEYRING_LIVE_EVIDENCE_SCHEMA) {
    issues.push("kms-live-evidence-schema-invalid");
  }

  if (evidence?.templateOnly === true) {
    issues.push("kms-live-evidence-template-cannot-satisfy-release-gate");
  }

  if (evidence?.product !== "digentra-classroom") {
    issues.push("kms-live-evidence-product-invalid");
  }

  if (evidence?.keyringSchema !== keyring?.schema) {
    issues.push("kms-live-keyring-schema-mismatch");
  }

  if (!hasSha256(evidence?.keyringSha256)) {
    issues.push("invalid-kms-live-keyring-sha256");
  } else if (
    typeof options.expectedKeyringSha256 === "string" &&
    evidence.keyringSha256 !== options.expectedKeyringSha256
  ) {
    issues.push("kms-live-keyring-sha256-mismatch");
  }

  validateBoundedTimestamp({
    futureIssue: "kms-live-evidence-generated-in-future",
    issues,
    maxAgeMinutes: maxEvidenceAgeMinutes,
    missingIssue: "invalid-kms-live-evidence-generated-at",
    now,
    staleIssue: "kms-live-evidence-stale",
    value: evidence?.generatedAt
  });

  issues.push(...buildSourceIssues(evidence));
  issues.push(...buildProviderIssues(evidence));
  issues.push(...buildIsolationIssues(evidence));
  issues.push(...buildApprovalIssues(evidence, now, maxApprovalAgeDays));
  issues.push(...buildKeyIssues(evidence, keyring, now, normalizedOptions));
  issues.push(...collectSecretIssues(evidence, []));

  return {
    issues,
    keyCounts: {
      planned: asArray(keyring?.keys).length,
      proven: asArray(evidence?.keys).length,
      production: asArray(evidence?.keys).filter((key) => key?.environment === "production").length,
      staging: asArray(evidence?.keys).filter((key) => key?.environment === "staging").length
    },
    status: issues.length === 0 ? "valid" : "invalid"
  };
}
