import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ENTERPRISE_KMS_KEYRING_SCHEMA = "digentra-enterprise-kms-keyring-v1";
export const ENTERPRISE_KMS_KEYRING_PATH = "docs/enterprise-kms-keyring.json";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-kms-keyring-report.json");
const requiredPurposeIds = [
  "db-backup",
  "ai-provider-credentials",
  "webhook-outbox",
  "auth-session",
  "sso-idp-material",
  "release-signing",
  "media-assets",
  "data-exports"
];
const requiredManagedEnvironments = ["production", "staging"];
const allowedProviderClasses = new Set([
  "external_kms",
  "aws_kms",
  "gcp_cloud_kms",
  "azure_key_vault"
]);
const secretKeyPattern = /(?:secret|token|password|private[_-]?key|credential|database_url|api[_-]?key)$/iu;
const secretValuePattern = /\b(?:sk_(?:live|test)_|sk-[a-z0-9_-]{16,}|whsec_|dop_v1_|eyJ[a-zA-Z0-9_-]+\.)/u;

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function pushIf(issues, condition, issue) {
  if (condition) {
    issues.push(issue);
  }
}

function collectSecretFindings(value, pathParts = []) {
  const findings = [];

  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      findings.push(...collectSecretFindings(entry, [...pathParts, String(index)]));
    });
    return findings;
  }

  if (!isObject(value)) {
    if (typeof value === "string" && secretValuePattern.test(value)) {
      findings.push({
        path: pathParts.join("."),
        reason: "secret-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = [...pathParts, key];
    if (secretKeyPattern.test(key) && nonEmptyString(entryValue)) {
      findings.push({
        path: nextPath.join("."),
        reason: "secret-like-key"
      });
    }
    findings.push(...collectSecretFindings(entryValue, nextPath));
  }

  return findings;
}

function validatePurpose(purpose, issues, expectedPurposeIds) {
  if (!isObject(purpose)) {
    issues.push("kms-purpose-must-be-object");
    return;
  }

  pushIf(
    issues,
    !expectedPurposeIds.has(purpose.id),
    `unknown-kms-purpose:${String(purpose.id ?? "missing")}`
  );
  pushIf(issues, !nonEmptyString(purpose.description), `missing-kms-purpose-description:${purpose.id}`);
  pushIf(
    issues,
    !nonEmptyString(purpose.dataKeyModel) ||
      !/\bDEKs?\b/u.test(purpose.dataKeyModel) ||
      !/\bwrapped\b/u.test(purpose.dataKeyModel),
    `kms-purpose-must-describe-wrapped-dek-model:${purpose.id}`
  );

  const roles = Array.isArray(purpose.requiredCustodianRoles)
    ? purpose.requiredCustodianRoles
    : [];
  pushIf(issues, roles.length < 2, `kms-purpose-needs-two-custodian-roles:${purpose.id}`);
  pushIf(issues, !roles.includes("security-owner"), `kms-purpose-needs-security-owner:${purpose.id}`);
}

function validateKey(key, issues, keyring) {
  if (!isObject(key)) {
    issues.push("kms-key-must-be-object");
    return;
  }

  const environment = key.environment;
  const aliasPrefix = keyring.environments?.[environment]?.aliasPrefix;

  pushIf(issues, !requiredManagedEnvironments.includes(environment), `invalid-kms-key-environment:${key.alias}`);
  pushIf(issues, !requiredPurposeIds.includes(key.purpose), `invalid-kms-key-purpose:${key.alias}`);
  pushIf(issues, !nonEmptyString(key.alias), "missing-kms-key-alias");
  pushIf(
    issues,
    nonEmptyString(aliasPrefix) && !String(key.alias ?? "").startsWith(`${aliasPrefix}-`),
    `kms-key-alias-prefix-mismatch:${key.alias}`
  );
  pushIf(
    issues,
    key.scope !== "digentra-classroom-only",
    `kms-key-scope-must-be-classroom-only:${key.alias}`
  );
  pushIf(
    issues,
    !allowedProviderClasses.has(key.providerClass),
    `invalid-kms-provider-class:${key.alias}`
  );
  pushIf(
    issues,
    !Number.isInteger(key.rotationCadenceDays) ||
      key.rotationCadenceDays <= 0 ||
      key.rotationCadenceDays > keyring.rotationPolicy?.maxCadenceDays,
    `kms-key-rotation-cadence-invalid:${key.alias}`
  );
}

export function validateEnterpriseKmsKeyring(keyring) {
  const issues = [];
  const secretFindings = collectSecretFindings(keyring);

  pushIf(issues, !isObject(keyring), "kms-keyring-must-be-object");
  pushIf(issues, keyring?.schema !== ENTERPRISE_KMS_KEYRING_SCHEMA, "kms-keyring-schema-invalid");
  pushIf(issues, keyring?.product !== "digentra-classroom", "kms-keyring-product-invalid");

  const counts = keyring?.requiredKeyCounts ?? {};
  pushIf(issues, counts.production !== 8, "kms-keyring-production-count-must-be-8");
  pushIf(issues, counts.staging !== 8, "kms-keyring-staging-count-must-be-8");
  pushIf(issues, counts.managedTotal !== 16, "kms-keyring-managed-total-must-be-16");
  pushIf(issues, counts.localDevelopment !== 0, "kms-keyring-local-dev-must-not-use-managed-kms");
  pushIf(
    issues,
    keyring?.isolation?.defaultTenantModel !== "purpose-scoped-kms-key-per-environment",
    "kms-keyring-must-not-default-to-per-tenant-kms-keys"
  );
  pushIf(
    issues,
    !String(keyring?.isolation?.tenantDataKeyModel ?? "").includes("DEKs") ||
      !String(keyring?.isolation?.tenantDataKeyModel ?? "").includes("wrapped"),
    "kms-keyring-must-use-wrapped-data-keys"
  );

  const forbidden = Array.isArray(keyring?.isolation?.forbidden) ? keyring.isolation.forbidden : [];
  for (const requiredForbidden of [
    "shared-kms-key-with-digentra-core",
    "one-kms-key-per-tenant-by-default",
    "raw-secret-material-in-repository",
    "raw-secret-material-in-evidence"
  ]) {
    pushIf(issues, !forbidden.includes(requiredForbidden), `kms-keyring-missing-forbidden:${requiredForbidden}`);
  }

  for (const productName of ["digentra", "digentra-core"]) {
    pushIf(
      issues,
      !keyring?.isolation?.separateFromProducts?.includes(productName),
      `kms-keyring-must-be-separated-from:${productName}`
    );
  }

  const rotationPolicy = keyring?.rotationPolicy ?? {};
  pushIf(issues, rotationPolicy.maxCadenceDays !== 90, "kms-keyring-rotation-max-must-be-90-days");
  pushIf(issues, rotationPolicy.emergencyRotationRequired !== true, "kms-keyring-emergency-rotation-required");
  pushIf(issues, rotationPolicy.breakGlassReviewRequired !== true, "kms-keyring-break-glass-review-required");
  pushIf(issues, rotationPolicy.custodianMfaRequired !== true, "kms-keyring-custodian-mfa-required");
  pushIf(issues, rotationPolicy.separationOfDutiesRequired !== true, "kms-keyring-separation-of-duties-required");

  const purposeIds = new Set();
  const expectedPurposeIds = new Set(requiredPurposeIds);
  const purposes = Array.isArray(keyring?.keyPurposes) ? keyring.keyPurposes : [];
  pushIf(issues, purposes.length !== requiredPurposeIds.length, "kms-keyring-purpose-count-invalid");
  for (const purpose of purposes) {
    if (isObject(purpose) && nonEmptyString(purpose.id)) {
      pushIf(issues, purposeIds.has(purpose.id), `duplicate-kms-purpose:${purpose.id}`);
      purposeIds.add(purpose.id);
    }
    validatePurpose(purpose, issues, expectedPurposeIds);
  }
  for (const purposeId of requiredPurposeIds) {
    pushIf(issues, !purposeIds.has(purposeId), `missing-kms-purpose:${purposeId}`);
  }

  const keys = Array.isArray(keyring?.keys) ? keyring.keys : [];
  const aliasSet = new Set();
  pushIf(issues, keys.length !== counts.managedTotal, "kms-keyring-key-count-invalid");
  for (const key of keys) {
    if (isObject(key) && nonEmptyString(key.alias)) {
      pushIf(issues, aliasSet.has(key.alias), `duplicate-kms-key-alias:${key.alias}`);
      aliasSet.add(key.alias);
    }
    validateKey(key, issues, keyring);
  }

  for (const environment of requiredManagedEnvironments) {
    const environmentKeys = keys.filter((key) => key?.environment === environment);
    pushIf(
      issues,
      environmentKeys.length !== counts[environment],
      `kms-keyring-${environment}-key-count-invalid`
    );

    for (const purposeId of requiredPurposeIds) {
      const matches = environmentKeys.filter((key) => key?.purpose === purposeId);
      pushIf(
        issues,
        matches.length !== 1,
        `kms-keyring-${environment}-purpose-cardinality-invalid:${purposeId}`
      );
    }
  }

  if (secretFindings.length) {
    issues.push("kms-keyring-must-not-contain-secret-material");
  }

  return {
    issues,
    keyCounts: {
      managedTotal: keys.length,
      production: keys.filter((key) => key?.environment === "production").length,
      staging: keys.filter((key) => key?.environment === "staging").length
    },
    purposeIds: [...purposeIds].sort(),
    secretFindings,
    status: issues.length === 0 ? "valid" : "invalid"
  };
}

async function readKeyring() {
  const contents = await fs.readFile(path.join(rootDir, ENTERPRISE_KMS_KEYRING_PATH), "utf8");
  return JSON.parse(contents);
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  let keyring;
  try {
    keyring = await readKeyring();
  } catch (error) {
    results.push({
      details: {
        error: error instanceof Error ? error.message : String(error),
        path: ENTERPRISE_KMS_KEYRING_PATH
      },
      name: "enterprise-kms-keyring-file",
      status: "failed",
      title: "Enterprise KMS keyring contract exists and is readable"
    });
  }

  if (keyring) {
    const validation = validateEnterpriseKmsKeyring(keyring);
    results.push({
      details: validation,
      name: "enterprise-kms-keyring-contract",
      status: validation.status === "valid" ? "passed" : "failed",
      title: "Enterprise KMS keyring defines isolated prod/staging purpose keys"
    });
  }

  const report = {
    generatedAt: new Date().toISOString(),
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    results,
    summary: {
      failed: results.filter((result) => result.status === "failed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    ok: report.ok,
    reportPath,
    summary: report.summary
  }, null, 2));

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
