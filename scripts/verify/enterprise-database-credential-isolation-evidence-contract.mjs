import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(
  rootDir,
  "work",
  "enterprise-database-credential-isolation-evidence-report.json"
);
const defaultEvidencePath = path.join(
  rootDir,
  "work",
  "enterprise-database-credential-isolation-evidence.json"
);
export const defaultDatabaseCredentialIsolationEvidenceTemplatePath =
  "work/enterprise-database-credential-isolation-evidence.template.json";
const checkCurrentEnv = process.argv.includes("--current-env");
const maxFutureSkewMinutes = 5;
const defaultMaxEvidenceAgeHours = 24;

export const databaseCredentialIsolationEvidenceSchema =
  "digentra-postgres-credential-isolation-evidence-v1";

const requiredAssertions = [
  "managed-database-urls-bind-expected-roles",
  "managed-database-roles-are-distinct",
  "managed-database-roles-cannot-bypass-rls",
  "owner-role-is-nologin",
  "migration-role-has-owner-membership",
  "backup-role-is-select-only",
  "backup-role-has-full-export-rls-policy",
  "restore-admin-credential-is-not-managed-role",
  "restore-role-is-nocreatedb",
  "role-drill-credential-is-not-managed-role"
];

const expectedPackageScripts = new Map([
  [
    "db:credential-isolation-live-evidence:template",
    "node scripts/db/write-database-credential-isolation-evidence-template.mjs"
  ],
  [
    "db:credential-isolation-live-evidence",
    "tsx scripts/db/buildDatabaseCredentialIsolationEvidence.ts"
  ],
  [
    "verify:enterprise-database-credential-isolation-live-evidence",
    "node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-database-credential-isolation-live-evidence:env",
    "node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/db/write-database-credential-isolation-evidence-template.mjs",
    tokens: [
      "buildDatabaseCredentialIsolationEvidenceTemplate",
      "defaultDatabaseCredentialIsolationEvidenceTemplatePath",
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true"
    ]
  },
  {
    path: ".github/workflows/enterprise-readiness.yml",
    tokens: [
      "PostgreSQL database credential isolation live evidence",
      "PRODUCTION_DATABASE_BACKUP_URL",
      "PRODUCTION_DATABASE_MIGRATION_URL",
      "PRODUCTION_DATABASE_RESTORE_URL",
      "PRODUCTION_DATABASE_RESTORE_ADMIN_URL",
      "PRODUCTION_DATABASE_ROLE_DRILL_URL",
      "Build PostgreSQL database credential isolation live evidence",
      "npm run db:credential-isolation-live-evidence",
      "Verify PostgreSQL database credential isolation live evidence",
      "npm run verify:enterprise-database-credential-isolation-live-evidence:env",
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH",
      "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE: \"true\""
    ]
  },
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-database-credential-isolation-live-evidence",
      "verify:enterprise-database-credential-isolation-live-evidence:env",
      "enterprise-database-credential-isolation-live-evidence",
      "enterprise-database-credential-isolation-live-evidence-env",
      "shouldRequireDatabaseCredentialIsolationEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE",
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH",
      "enterprise-database-credential-isolation-evidence.json"
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE=\"true\"",
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH=\"work/enterprise-database-credential-isolation-evidence.json\""
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "npm run verify:enterprise-database-credential-isolation-live-evidence:env",
      "digentra-postgres-credential-isolation-evidence-v1",
      "runtime, migration, backup, restore, restore-admin, and role-drill credentials are distinct"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "PostgreSQL database credential isolation live evidence",
      "npm run verify:enterprise-database-credential-isolation-live-evidence",
      "npm run verify:enterprise-database-credential-isolation-live-evidence:env"
    ]
  }
];

const secretValuePatterns = [
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu,
  /\b(?:password|secret|token|authorization|bearer)\s*[=:]\s*["']?[^"'\s]{8,}/iu,
  /\b(?:DATABASE|DB)_[A-Z0-9_]*=/u,
  /:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/u
];

const forbiddenRawKeyPatterns = [
  /^DATABASE_/u,
  /^DB_PASSWORD$/u,
  /connection.*string/iu,
  /connection.*url/iu,
  /database.*url/iu,
  /dsn/iu,
  /password/iu,
  /raw.*url/iu,
  /secret/iu
];

const managedBindingKeys = ["backup", "migration", "restore", "runtime"];
const managedRoleSummaryKeys = ["backup", "migration", "owner", "restore", "runtime"];

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parseTimestamp(value) {
  if (!nonEmptyString(value)) {
    return undefined;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isNotFutureTimestamp(value, now) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= maxFutureSkewMinutes * 60_000
  );
}

function isRecentTimestamp(value, now, maxAgeHours) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    nowMs - parsed >= 0 &&
    nowMs - parsed <= maxAgeHours * 60 * 60_000
  );
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function evidencePathAllowed(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  return (
    normalized.startsWith("work/") &&
    normalized.endsWith(".json") &&
    !normalized.includes("..") &&
    !path.isAbsolute(normalized) &&
    !/^https?:\/\//iu.test(normalized)
  );
}

function resolveEvidencePath(env = process.env) {
  const configuredPath = env.ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH?.trim();
  const evidencePath = configuredPath || path.relative(rootDir, defaultEvidencePath);

  if (!evidencePathAllowed(evidencePath)) {
    throw new Error(
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH must be a relative work/*.json evidence path."
    );
  }

  return path.resolve(rootDir, evidencePath);
}

function collectSecretFindings(value, prefix = "$", findings = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => collectSecretFindings(entry, `${prefix}[${index}]`, findings));
    return findings;
  }

  if (!isRecord(value)) {
    if (
      typeof value === "string" &&
      secretValuePatterns.some((pattern) => pattern.test(value))
    ) {
      findings.push({
        path: prefix,
        reason: "secret-or-connection-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = `${prefix}.${key}`;

    if (forbiddenRawKeyPatterns.some((pattern) => pattern.test(key))) {
      findings.push({
        path: nextPath,
        reason: "raw-database-credential-key"
      });
      continue;
    }

    collectSecretFindings(entryValue, nextPath, findings);
  }

  return findings;
}

function digest(value) {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

export function buildDatabaseCredentialIsolationEvidenceTemplate(options = {}) {
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const querySha256 = `sha256:${"0".repeat(64)}`;
  const roleFlags = {
    canBypassRls: false,
    canCreateDb: false,
    canCreateRole: false,
    canLogin: true,
    inheritsPrivileges: false,
    isSuperuser: false
  };

  return {
    assertions: requiredAssertions.map((name) => ({
      name,
      querySha256,
      status: "passed"
    })),
    capturedAt,
    connectionBindings: {
      backup: "digentra_backup",
      migration: "digentra_migrator",
      restore: "digentra_restore",
      restoreAdmin: "REPLACE_WITH_RESTORE_ADMIN_ROLE",
      roleDrill: "REPLACE_WITH_ROLE_DRILL_ROLE",
      runtime: "digentra_app"
    },
    environment: "cloudflare-production",
    grantSummary: {
      applicationTableCount: 1,
      backupSelectPolicyCount: 1,
      backupWriteGrantViolations: 0,
      missingBackupSelectPolicyCount: 0,
      runtimeWriteGrantCount: 1
    },
    membershipSummary: {
      migrationHasOwnerMembership: true
    },
    reviewedBy: "REPLACE_WITH_DATABASE_REVIEWER",
    reviewTicket: "REPLACE_WITH_CHANGE_TICKET",
    roleSummary: {
      backup: roleFlags,
      migration: roleFlags,
      owner: {
        ...roleFlags,
        canLogin: false
      },
      restore: roleFlags,
      runtime: roleFlags
    },
    schema: databaseCredentialIsolationEvidenceSchema,
    templateInstructions: [
      "Populate this file from aggregate live PostgreSQL role, grant, membership, and policy evidence only.",
      "Replace placeholder query digests with SHA-256 digests of reviewed aggregate queries or redacted source reports.",
      "Do not include raw database URLs, credential values, tokens, connection strings, environment assignments, or email addresses."
    ],
    templateOnly: true
  };
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function assertionNames(evidence) {
  if (!Array.isArray(evidence?.assertions)) {
    return [];
  }

  return evidence.assertions
    .map((assertion) => assertion?.name)
    .filter((name) => typeof name === "string" && name.trim());
}

function assertionFailures(evidence) {
  if (!Array.isArray(evidence?.assertions)) {
    return [];
  }

  return evidence.assertions
    .map((assertion, index) => {
      const invalid = [
        nonEmptyString(assertion?.name) ? undefined : "name",
        assertion?.status === "passed" ? undefined : "status",
        nonEmptyString(assertion?.querySha256) &&
        /^sha256:[a-f0-9]{64}$/u.test(assertion.querySha256)
          ? undefined
          : "querySha256"
      ].filter(Boolean);

      return invalid.length
        ? {
            index,
            invalid,
            name: assertion?.name
          }
        : undefined;
    })
    .filter(Boolean);
}

function roleFlag(role, key) {
  return isRecord(role) ? role[key] : undefined;
}

function hasSafeManagedRolePrivileges(role) {
  return (
    roleFlag(role, "canBypassRls") === false &&
    roleFlag(role, "canCreateDb") === false &&
    roleFlag(role, "canCreateRole") === false &&
    roleFlag(role, "inheritsPrivileges") === false &&
    roleFlag(role, "isSuperuser") === false
  );
}

function hasExpectedConnectionBindings(bindings) {
  if (!isRecord(bindings)) {
    return false;
  }

  return [...managedBindingKeys, "restoreAdmin", "roleDrill"].every((key) =>
    nonEmptyString(bindings[key])
  );
}

function hasDistinctManagedBindings(bindings) {
  if (!hasExpectedConnectionBindings(bindings)) {
    return false;
  }

  const managedValues = managedBindingKeys.map((key) => bindings[key]);
  const allValues = [...managedValues, bindings.restoreAdmin, bindings.roleDrill];

  return (
    new Set(managedValues).size === managedValues.length &&
    !managedValues.includes(bindings.restoreAdmin) &&
    !managedValues.includes(bindings.roleDrill) &&
    new Set(allValues).size === allValues.length
  );
}

function backupGrantSummaryValid(grantSummary) {
  if (!isRecord(grantSummary)) {
    return false;
  }

  return [
    grantSummary.applicationTableCount,
    grantSummary.backupSelectPolicyCount,
    grantSummary.backupWriteGrantViolations,
    grantSummary.missingBackupSelectPolicyCount,
    grantSummary.runtimeWriteGrantCount
  ].every(isNonNegativeInteger);
}

export function analyzeDatabaseCredentialIsolationEvidence(evidence, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const maxAgeHours = Math.max(
    Number(options.maxAgeHours ?? defaultMaxEvidenceAgeHours),
    1
  );
  const results = [];

  pushResult(
    results,
    "evidence-schema",
    "PostgreSQL credential isolation evidence uses the expected schema",
    evidence?.schema === databaseCredentialIsolationEvidenceSchema,
    { expected: databaseCredentialIsolationEvidenceSchema }
  );

  pushResult(
    results,
    "evidence-not-template",
    "PostgreSQL credential isolation evidence is live proof, not an operator template",
    evidence?.templateOnly !== true,
    {
      issue:
        evidence?.templateOnly === true
          ? "database-credential-isolation-template-cannot-satisfy-release-gate"
          : undefined
    }
  );

  pushResult(
    results,
    "evidence-captured-at",
    "PostgreSQL credential isolation evidence is recent and not future-dated",
    isNotFutureTimestamp(evidence?.capturedAt, now) &&
      isRecentTimestamp(evidence?.capturedAt, now, maxAgeHours),
    { capturedAt: evidence?.capturedAt, maxAgeHours }
  );

  pushResult(
    results,
    "evidence-production-environment",
    "PostgreSQL credential isolation evidence is captured from a production-like environment",
    ["production", "cloudflare-production"].includes(evidence?.environment),
    { environment: evidence?.environment }
  );

  pushResult(
    results,
    "evidence-reviewer",
    "PostgreSQL credential isolation evidence has accountable reviewer approval",
    nonEmptyString(evidence?.reviewedBy) && nonEmptyString(evidence?.reviewTicket),
    { reviewedBy: evidence?.reviewedBy, reviewTicket: evidence?.reviewTicket }
  );

  const bindings = isRecord(evidence?.connectionBindings) ? evidence.connectionBindings : {};

  pushResult(
    results,
    "connection-binding-role-coverage",
    "Runtime, migration, backup, restore, restore-admin, and role-drill credentials declare sanitized role bindings",
    hasExpectedConnectionBindings(bindings),
    { bindings }
  );

  pushResult(
    results,
    "managed-role-credential-separation",
    "Managed database credentials are distinct and restore-admin/role-drill cannot authenticate as managed roles",
    hasDistinctManagedBindings(bindings),
    { bindings }
  );

  const roleSummary = isRecord(evidence?.roleSummary) ? evidence.roleSummary : {};
  const missingRoles = managedRoleSummaryKeys.filter((key) => !isRecord(roleSummary[key]));
  const unsafeRoles = managedRoleSummaryKeys.filter(
    (key) => isRecord(roleSummary[key]) && !hasSafeManagedRolePrivileges(roleSummary[key])
  );

  pushResult(
    results,
    "managed-role-privilege-boundary",
    "Managed database roles cannot bypass RLS, create databases, create roles, inherit privileges, or be superusers",
    missingRoles.length === 0 && unsafeRoles.length === 0,
    { missingRoles, unsafeRoles }
  );

  pushResult(
    results,
    "restore-role-createdb-boundary",
    "Restore role cannot create databases; disposable restore database create/drop uses the separate restore-admin credential",
    roleFlag(roleSummary.restore, "canCreateDb") === false,
    { restore: roleSummary.restore }
  );

  pushResult(
    results,
    "owner-role-login-boundary",
    "Database owner role is non-login and cannot be used by application pools",
    roleFlag(roleSummary.owner, "canLogin") === false,
    { owner: roleSummary.owner }
  );

  pushResult(
    results,
    "migration-owner-membership",
    "Migration role has explicit membership in the owner role for schema changes",
    evidence?.membershipSummary?.migrationHasOwnerMembership === true,
    { membershipSummary: evidence?.membershipSummary }
  );

  const grantSummary = isRecord(evidence?.grantSummary) ? evidence.grantSummary : {};
  const grantSummaryShapeValid = backupGrantSummaryValid(grantSummary);

  pushResult(
    results,
    "backup-role-select-only",
    "Backup role has no write grants on application tables",
    grantSummaryShapeValid && grantSummary.backupWriteGrantViolations === 0,
    { grantSummary }
  );

  pushResult(
    results,
    "backup-role-full-export-policy",
    "Backup role has explicit full-export SELECT RLS policy coverage for every application table",
    grantSummaryShapeValid &&
      grantSummary.applicationTableCount > 0 &&
      grantSummary.backupSelectPolicyCount === grantSummary.applicationTableCount &&
      grantSummary.missingBackupSelectPolicyCount === 0,
    { grantSummary }
  );

  const names = assertionNames(evidence);
  const missingAssertions = requiredAssertions.filter((assertion) => !names.includes(assertion));
  const invalidAssertions = assertionFailures(evidence);

  pushResult(
    results,
    "credential-isolation-assertion-coverage",
    "PostgreSQL credential isolation evidence covers required live assertions",
    missingAssertions.length === 0 && invalidAssertions.length === 0,
    { invalidAssertions, missingAssertions, requiredAssertions }
  );

  const secretFindings = collectSecretFindings(evidence);

  pushResult(
    results,
    "evidence-secret-hygiene",
    "PostgreSQL credential isolation evidence contains no raw URLs, credentials, tokens, secrets, or emails",
    secretFindings.length === 0,
    { secretFindings }
  );

  return {
    evidenceDigest: digest(JSON.stringify(evidence ?? {})),
    ok: results.every((result) => result.status === "passed"),
    results,
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    }
  };
}

export async function readDatabaseCredentialIsolationEvidence(env = process.env) {
  const evidencePath = resolveEvidencePath(env);
  const evidence = JSON.parse(await fs.readFile(evidencePath, "utf8"));

  return {
    evidence,
    evidencePath
  };
}

async function readText(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

export async function analyzeDatabaseCredentialIsolationEvidenceStaticContract() {
  const [packageJsonText, ...sourceTexts] = await Promise.all([
    readText("package.json"),
    ...requiredStaticTokens.map((item) => readText(item.path))
  ]);
  const packageJson = JSON.parse(packageJsonText);
  const results = [];

  for (const [scriptName, expectedCommand] of expectedPackageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      { actualCommand, expectedCommand }
    );
  }

  requiredStaticTokens.forEach((item, index) => {
    const text = sourceTexts[index] ?? "";
    const missing = item.tokens.filter((token) => !text.includes(token));

    pushResult(
      results,
      `source-contract-${item.path}`,
      `${item.path} documents and wires PostgreSQL database credential isolation live evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        evidencePath: undefined,
        ...(await (async () => {
          const { evidence, evidencePath } = await readDatabaseCredentialIsolationEvidence();
          return {
            evidencePath,
            ...analyzeDatabaseCredentialIsolationEvidence(evidence)
          };
        })())
      }
    : {
        mode: "static-contract",
        ...(await analyzeDatabaseCredentialIsolationEvidenceStaticContract())
      };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ ...report, reportPath }, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

const cliPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (cliPath && fileURLToPath(import.meta.url) === cliPath) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
