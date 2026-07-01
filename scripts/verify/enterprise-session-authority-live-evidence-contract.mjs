import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-session-authority-live-evidence-report.json");
const defaultEvidencePath = path.join(rootDir, "work", "enterprise-session-authority-live-evidence.json");
export const defaultSessionAuthorityEvidenceTemplatePath =
  "work/enterprise-session-authority-live-evidence.template.json";
const checkCurrentEnv = process.argv.includes("--current-env");
const maxFutureSkewMinutes = 5;
const defaultMaxEvidenceAgeHours = 24;

export const sessionAuthorityEvidenceSchema =
  "digentra-postgres-session-authority-evidence-v1";

const requiredAssertions = [
  "enterprise_sessions-token-hash-present",
  "enterprise_sessions-external-key-authority",
  "runtime-auth-token-hash-match",
  "same-tenant-user-join",
  "deleted-user-session-fail-closed",
  "rls-forced"
];

const expectedPackageScripts = new Map([
  [
    "db:session-authority-live-evidence:template",
    "node scripts/db/write-session-authority-live-evidence-template.mjs"
  ],
  [
    "db:session-authority-live-evidence",
    "tsx scripts/db/buildSessionAuthorityLiveEvidence.ts"
  ],
  [
    "verify:enterprise-session-authority-live-evidence",
    "node scripts/verify/enterprise-session-authority-live-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-session-authority-live-evidence:env",
    "node scripts/verify/enterprise-session-authority-live-evidence-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/db/write-session-authority-live-evidence-template.mjs",
    tokens: [
      "buildEnterpriseSessionAuthorityLiveEvidenceTemplate",
      "defaultSessionAuthorityEvidenceTemplatePath",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true"
    ]
  },
  {
    path: ".github/workflows/enterprise-readiness.yml",
    tokens: [
      "PostgreSQL session authority live evidence",
      "PRODUCTION_DATABASE_URL",
      "Build PostgreSQL session authority live evidence",
      "npm run db:session-authority-live-evidence",
      "Verify PostgreSQL session authority live evidence",
      "npm run verify:enterprise-session-authority-live-evidence:env",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_API_BASE_URL",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
      "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE: \"true\""
    ]
  },
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-session-authority-live-evidence",
      "verify:enterprise-session-authority-live-evidence:env",
      "enterprise-session-authority-live-evidence",
      "enterprise-session-authority-live-evidence-env",
      "shouldRequireSessionAuthorityLiveEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
      "enterprise-session-authority-live-evidence.json"
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE=\"true\"",
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH=\"work/enterprise-session-authority-live-evidence.json\""
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "npm run verify:enterprise-session-authority-live-evidence:env",
      "digentra-postgres-session-authority-evidence-v1",
      "raw session tokens, token hashes, user emails, or session ids are never written"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "PostgreSQL session authority live evidence",
      "npm run verify:enterprise-session-authority-live-evidence",
      "npm run verify:enterprise-session-authority-live-evidence:env"
    ]
  }
];

const secretValuePatterns = [
  /\bdst1\.[A-Za-z0-9._~+/=-]{12,}\b/u,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\b(?:bearer|authorization)\s+[A-Za-z0-9._~+/=-]{12,}\b/iu,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu,
  /\bsession_[A-Za-z0-9_-]{4,}\b/u
];

const forbiddenRawEvidenceKeys = new Set([
  "authorization",
  "cookie",
  "email",
  "jwt",
  "rawSession",
  "rawSessionId",
  "rawToken",
  "sessionId",
  "sessionToken",
  "token",
  "tokenHash",
  "userEmail"
]);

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

function isHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      !["127.0.0.1", "::1", "localhost", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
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
  const configuredPath = env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH?.trim();
  const evidencePath = configuredPath || path.relative(rootDir, defaultEvidencePath);

  if (!evidencePathAllowed(evidencePath)) {
    throw new Error(
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH must be a relative work/*.json evidence path."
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
        reason: "secret-or-pii-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = `${prefix}.${key}`;

    if (forbiddenRawEvidenceKeys.has(key)) {
      findings.push({
        path: nextPath,
        reason: "raw-session-authority-key"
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

export function buildEnterpriseSessionAuthorityLiveEvidenceTemplate(options = {}) {
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const querySha256 = `sha256:${"0".repeat(64)}`;

  return {
    apiBaseUrl: "https://api.classroom.digentra.co",
    assertions: requiredAssertions.map((name) => ({
      name,
      querySha256,
      status: "passed"
    })),
    capturedAt,
    environment: "cloudflare-production",
    metrics: {
      activeSessions: 0,
      activeSessionsMissingTokenHash: 0,
      crossTenantAuthorityDrift: 0,
      deletedUserAuthorityDrift: 0,
      metadataSessionIdFallbackRows: 0,
      revokedSessions: 0,
      sessionsMissingExternalKey: 0,
      sessionsMissingTokenHash: 0,
      totalSessions: 0
    },
    reviewedBy: "REPLACE_WITH_SECURITY_REVIEWER",
    reviewTicket: "REPLACE_WITH_CHANGE_TICKET",
    schema: sessionAuthorityEvidenceSchema,
    sessionAuthority: {
      databaseBackend: "postgres",
      postgresReadModelAuthority: true,
      rlsForced: true,
      runtimeAuthorizationUsesTokenHash: true,
      sourceTable: "enterprise_sessions",
      tokenHashAuthority: true
    },
    templateInstructions: [
      "Populate this file from aggregate live PostgreSQL evidence only.",
      "Replace placeholder query digests with SHA-256 digests of the reviewed aggregate queries or redacted source reports.",
      "Do not include raw session tokens, token hashes, session ids, user emails, cookies, authorization headers, JWTs, or database connection strings."
    ],
    templateOnly: true,
    tenantId: "REPLACE_WITH_TENANT_EXTERNAL_KEY"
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

export function analyzeEnterpriseSessionAuthorityLiveEvidence(evidence, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const maxAgeHours = Math.max(
    Number(options.maxAgeHours ?? defaultMaxEvidenceAgeHours),
    1
  );
  const results = [];

  pushResult(
    results,
    "evidence-schema",
    "PostgreSQL session authority evidence uses the expected schema",
    evidence?.schema === sessionAuthorityEvidenceSchema,
    { expected: sessionAuthorityEvidenceSchema }
  );

  pushResult(
    results,
    "evidence-not-template",
    "PostgreSQL session authority evidence is live proof, not an operator template",
    evidence?.templateOnly !== true,
    {
      issue:
        evidence?.templateOnly === true
          ? "session-authority-template-cannot-satisfy-release-gate"
          : undefined
    }
  );

  pushResult(
    results,
    "evidence-captured-at",
    "PostgreSQL session authority evidence is recent and not future-dated",
    isNotFutureTimestamp(evidence?.capturedAt, now) &&
      isRecentTimestamp(evidence?.capturedAt, now, maxAgeHours),
    { capturedAt: evidence?.capturedAt, maxAgeHours }
  );

  pushResult(
    results,
    "evidence-production-environment",
    "PostgreSQL session authority evidence is captured from a production-like environment",
    ["production", "cloudflare-production"].includes(evidence?.environment),
    { environment: evidence?.environment }
  );

  pushResult(
    results,
    "evidence-api-origin",
    "PostgreSQL session authority evidence is tied to a public HTTPS API origin",
    isHttpsUrl(evidence?.apiBaseUrl ?? ""),
    { apiBaseUrl: evidence?.apiBaseUrl }
  );

  pushResult(
    results,
    "evidence-tenant",
    "PostgreSQL session authority evidence names the tenant authority under review",
    nonEmptyString(evidence?.tenantId),
    { tenantId: evidence?.tenantId }
  );

  pushResult(
    results,
    "evidence-reviewer",
    "PostgreSQL session authority evidence has accountable reviewer approval",
    nonEmptyString(evidence?.reviewedBy) && nonEmptyString(evidence?.reviewTicket),
    { reviewedBy: evidence?.reviewedBy, reviewTicket: evidence?.reviewTicket }
  );

  const authority = isRecord(evidence?.sessionAuthority) ? evidence.sessionAuthority : {};
  const metrics = isRecord(evidence?.metrics) ? evidence.metrics : {};

  pushResult(
    results,
    "session-authority-source",
    "Runtime session authority comes from PostgreSQL enterprise_sessions",
    authority.databaseBackend === "postgres" &&
      authority.sourceTable === "enterprise_sessions" &&
      authority.runtimeAuthorizationUsesTokenHash === true &&
      authority.postgresReadModelAuthority === true &&
      authority.tokenHashAuthority === true &&
      authority.rlsForced === true,
    { authority }
  );

  pushResult(
    results,
    "session-authority-counts",
    "PostgreSQL session authority evidence contains bounded session counts",
    [
      metrics.totalSessions,
      metrics.activeSessions,
      metrics.revokedSessions
    ].every(isNonNegativeInteger) &&
      metrics.totalSessions >= metrics.activeSessions + metrics.revokedSessions,
    {
      activeSessions: metrics.activeSessions,
      revokedSessions: metrics.revokedSessions,
      totalSessions: metrics.totalSessions
    }
  );

  const zeroDriftMetrics = [
    "activeSessionsMissingTokenHash",
    "crossTenantAuthorityDrift",
    "deletedUserAuthorityDrift",
    "metadataSessionIdFallbackRows",
    "sessionsMissingExternalKey",
    "sessionsMissingTokenHash"
  ];
  const nonZeroDrift = zeroDriftMetrics.filter((key) => metrics[key] !== 0);

  pushResult(
    results,
    "session-authority-zero-drift",
    "PostgreSQL session authority evidence reports zero token, tenant, user, and metadata-fallback drift",
    nonZeroDrift.length === 0,
    { nonZeroDrift }
  );

  const names = assertionNames(evidence);
  const missingAssertions = requiredAssertions.filter((assertion) => !names.includes(assertion));
  const invalidAssertions = assertionFailures(evidence);

  pushResult(
    results,
    "session-authority-assertion-coverage",
    "PostgreSQL session authority evidence covers required live assertions",
    missingAssertions.length === 0 && invalidAssertions.length === 0,
    { invalidAssertions, missingAssertions, requiredAssertions }
  );

  const secretFindings = collectSecretFindings(evidence);

  pushResult(
    results,
    "evidence-secret-hygiene",
    "PostgreSQL session authority evidence contains no raw tokens, hashes, session ids, emails, or connection strings",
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

export async function readEnterpriseSessionAuthorityLiveEvidence(env = process.env) {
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

export async function analyzeEnterpriseSessionAuthorityLiveEvidenceStaticContract() {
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
      `${item.path} documents and wires PostgreSQL session authority live evidence`,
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
          const { evidence, evidencePath } =
            await readEnterpriseSessionAuthorityLiveEvidence();
          return {
            evidencePath,
            ...analyzeEnterpriseSessionAuthorityLiveEvidence(evidence)
          };
        })())
      }
    : {
        mode: "static-contract",
        ...(await analyzeEnterpriseSessionAuthorityLiveEvidenceStaticContract())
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
