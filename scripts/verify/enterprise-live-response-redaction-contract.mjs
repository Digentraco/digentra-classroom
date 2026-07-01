import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-live-response-redaction-report.json");
const defaultEvidencePath = path.join(rootDir, "work", "enterprise-live-response-redaction-evidence.json");
export const defaultEnterpriseLiveResponseRedactionEvidenceTemplatePath =
  "work/enterprise-live-response-redaction-evidence.template.json";
const checkCurrentEnv = process.argv.includes("--current-env");
export const enterpriseLiveResponseRedactionEvidenceSchema =
  "digentra-live-response-redaction-evidence-v1";
const maxFutureSkewMinutes = 5;
const defaultMaxEvidenceAgeHours = 48;

const requiredEndpointCategories = [
  "route_diagnostics",
  "api_error",
  "validation_error",
  "sso",
  "identity_access",
  "governance",
  "data_governance",
  "learning",
  "ai_provider_credentials",
  "web_mobile_client_exception"
];

const requiredEndpointAssertions = [
  "field-names-redacted",
  "values-redacted",
  "no-raw-response-stored",
  "request-id-sanitized"
];

const expectedPackageScripts = new Map([
  [
    "response:redaction-evidence:template",
    "node scripts/deploy/write-enterprise-live-response-redaction-evidence-template.mjs"
  ],
  [
    "verify:enterprise-live-response-redaction",
    "node scripts/verify/enterprise-live-response-redaction-contract.mjs"
  ],
  [
    "verify:enterprise-live-response-redaction:env",
    "node scripts/verify/enterprise-live-response-redaction-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/deploy/write-enterprise-live-response-redaction-evidence-template.mjs",
    tokens: [
      "buildEnterpriseLiveResponseRedactionEvidenceTemplate",
      "defaultEnterpriseLiveResponseRedactionEvidenceTemplatePath",
      "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-live-response-redaction",
      "verify:enterprise-live-response-redaction:env",
      "enterprise-live-response-redaction",
      "enterprise-live-response-redaction-env",
      "shouldRequireLiveResponseRedactionEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE",
      "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH",
      "enterprise-live-response-redaction-evidence.json"
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE=\"true\"",
      "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH=\"work/enterprise-live-response-redaction-evidence.json\""
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "npm run response:redaction-evidence:template",
      "npm run verify:enterprise-live-response-redaction:env",
      "digentra-live-response-redaction-evidence-v1",
      "raw response bodies or headers are never written"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Backend live response redaction evidence",
      "npm run response:redaction-evidence:template",
      "npm run verify:enterprise-live-response-redaction",
      "npm run verify:enterprise-live-response-redaction:env"
    ]
  }
];

const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\b(?:bearer|authorization)\s+[A-Za-z0-9._~+/=-]{12,}\b/iu,
  /\b(?:access_token|refresh_token|id_token|clientSecret|sessionId|setCookie|csrfToken|xsrfToken)=/iu,
  /\braw[-_ ]?(?:url[-_ ])?(?:access|refresh|session|client|cookie|set[-_ ]?cookie)[-_ ]?(?:token|secret|id|value)?\b/iu
];

const forbiddenRawEvidenceKeys = new Set([
  "authorization",
  "body",
  "cookie",
  "headers",
  "rawBody",
  "rawHeaders",
  "rawRequest",
  "rawResponse",
  "requestBody",
  "requestHeaders",
  "responseBody",
  "responseHeaders",
  "responseText",
  "setCookie"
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

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasChangeTicket(value) {
  return typeof value === "string" && /^CHG-\d{3,}$/u.test(value);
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
  const configuredPath = env.ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH?.trim();
  const evidencePath = configuredPath || path.relative(rootDir, defaultEvidencePath);

  if (!evidencePathAllowed(evidencePath)) {
    throw new Error(
      "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH must be a relative work/*.json evidence path."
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
    if (typeof value === "string" && secretValuePatterns.some((pattern) => pattern.test(value))) {
      findings.push({
        path: prefix,
        reason: "secret-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = `${prefix}.${key}`;

    if (forbiddenRawEvidenceKeys.has(key)) {
      findings.push({
        path: nextPath,
        reason: "raw-response-material-key"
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

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function endpointName(endpoint) {
  return nonEmptyString(endpoint?.name) ? endpoint.name.trim() : "";
}

function endpointAssertions(endpoint) {
  return Array.isArray(endpoint?.assertions)
    ? endpoint.assertions.filter((assertion) => typeof assertion === "string")
    : [];
}

export function buildEnterpriseLiveResponseRedactionEvidenceTemplate(options = {}) {
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const placeholderDigest = `sha256:${"0".repeat(64)}`;

  return {
    baseUrl: "https://api.classroom.digentra.co",
    capturedAt,
    endpoints: requiredEndpointCategories.map((category, index) => ({
      assertions: [...requiredEndpointAssertions],
      category,
      containsRawSecretCanaries: false,
      headerSha256: placeholderDigest,
      method: index % 2 === 0 ? "GET" : "POST",
      name: `${category}-redaction-sample`,
      path: `/api/enterprise/${category.replaceAll("_", "-")}`,
      rawResponseStored: false,
      responseSha256: placeholderDigest,
      status: index % 3 === 0 ? 403 : 200
    })),
    environment: "cloudflare-production",
    preventSelfReview: true,
    reviewTicket: "CHG-000",
    reviewedAt: capturedAt,
    reviewedBy: "REPLACE_WITH_SECURITY_AND_PLATFORM_REVIEWERS",
    reviewerCount: 2,
    schema: enterpriseLiveResponseRedactionEvidenceSchema,
    templateInstructions: [
      "Use this file only as a checklist for the protected response-redaction sign-off.",
      "Replace placeholder digests with SHA-256 digests of reviewed sanitized response/header samples.",
      "Do not include raw response bodies, raw headers, cookies, authorization values, session tokens, provider keys, database URLs, or user emails.",
      "Run npm run verify:enterprise-live-response-redaction:env against the reviewed evidence artifact before production sign-off."
    ],
    templateOnly: true
  };
}

export function analyzeEnterpriseLiveResponseRedactionEvidence(
  evidence,
  options = {}
) {
  const now = options.now ?? new Date().toISOString();
  const maxAgeHours = Math.max(
    Number(options.maxAgeHours ?? defaultMaxEvidenceAgeHours),
    1
  );
  const results = [];

  pushResult(
    results,
    "evidence-schema",
    "Live response redaction evidence uses the expected schema",
    evidence?.schema === enterpriseLiveResponseRedactionEvidenceSchema,
    { expected: enterpriseLiveResponseRedactionEvidenceSchema }
  );

  pushResult(
    results,
    "evidence-not-template",
    "Live response redaction evidence is produced from reviewed runtime samples, not an operator template",
    evidence?.templateOnly !== true,
    {
      issue:
        evidence?.templateOnly === true
          ? "live-response-redaction-template-cannot-satisfy-release-gate"
          : undefined
    }
  );

  pushResult(
    results,
    "evidence-captured-at",
    "Live response redaction evidence is recent and not future-dated",
    isNotFutureTimestamp(evidence?.capturedAt, now) &&
      isRecentTimestamp(evidence?.capturedAt, now, maxAgeHours),
    { capturedAt: evidence?.capturedAt, maxAgeHours }
  );

  pushResult(
    results,
    "evidence-production-environment",
    "Live response redaction evidence is captured from a production-like environment",
    ["production", "cloudflare-production"].includes(evidence?.environment),
    { environment: evidence?.environment }
  );

  pushResult(
    results,
    "evidence-base-url",
    "Live response redaction evidence uses a public HTTPS API origin",
    isHttpsUrl(evidence?.baseUrl ?? ""),
    { baseUrl: evidence?.baseUrl }
  );

  pushResult(
    results,
    "evidence-reviewer",
    "Live response redaction evidence has accountable two-reviewer approval",
    nonEmptyString(evidence?.reviewedBy) &&
      hasChangeTicket(evidence?.reviewTicket) &&
      Number.isInteger(evidence?.reviewerCount) &&
      evidence.reviewerCount >= 2 &&
      evidence?.preventSelfReview === true &&
      isNotFutureTimestamp(evidence?.reviewedAt, now) &&
      isRecentTimestamp(evidence?.reviewedAt, now, maxAgeHours),
    {
      preventSelfReview: evidence?.preventSelfReview,
      reviewedAt: evidence?.reviewedAt,
      reviewedBy: evidence?.reviewedBy,
      reviewerCount: evidence?.reviewerCount,
      reviewTicket: evidence?.reviewTicket
    }
  );

  const endpoints = Array.isArray(evidence?.endpoints) ? evidence.endpoints : [];
  const categories = new Set(
    endpoints.map((endpoint) => endpoint?.category).filter((category) => typeof category === "string")
  );
  const missingCategories = requiredEndpointCategories.filter(
    (category) => !categories.has(category)
  );

  pushResult(
    results,
    "endpoint-category-coverage",
    "Live response redaction evidence covers all high-risk response families",
    missingCategories.length === 0,
    { missingCategories, requiredEndpointCategories }
  );

  const invalidEndpoints = endpoints
    .map((endpoint, index) => {
      const assertions = endpointAssertions(endpoint);
      const missingAssertions = requiredEndpointAssertions.filter(
        (assertion) => !assertions.includes(assertion)
      );
      const invalid = [
        endpointName(endpoint) ? undefined : "name",
        requiredEndpointCategories.includes(endpoint?.category) ? undefined : "category",
        /^(GET|POST|PUT|PATCH|DELETE)$/u.test(endpoint?.method ?? "") ? undefined : "method",
        nonEmptyString(endpoint?.path) && endpoint.path.startsWith("/api/")
          ? undefined
          : "path",
        Number.isInteger(endpoint?.status) && endpoint.status >= 200 && endpoint.status < 500
          ? undefined
          : "status",
        hasSha256(endpoint?.responseSha256) ? undefined : "responseSha256",
        endpoint?.headerSha256 === undefined || hasSha256(endpoint.headerSha256)
          ? undefined
          : "headerSha256",
        endpoint?.rawResponseStored === false ? undefined : "rawResponseStored",
        endpoint?.containsRawSecretCanaries === false ? undefined : "containsRawSecretCanaries",
        missingAssertions.length === 0 ? undefined : `assertions:${missingAssertions.join(",")}`
      ].filter(Boolean);

      return invalid.length
        ? {
            index,
            invalid,
            name: endpointName(endpoint)
          }
        : undefined;
    })
    .filter(Boolean);

  pushResult(
    results,
    "endpoint-evidence-shape",
    "Each live response sample stores only sanitized digest evidence and required redaction assertions",
    endpoints.length >= requiredEndpointCategories.length && invalidEndpoints.length === 0,
    { invalidEndpoints }
  );

  const secretFindings = collectSecretFindings(evidence);

  pushResult(
    results,
    "evidence-secret-free",
    "Live response redaction evidence does not persist raw responses, headers, tokens, cookies, or secret-like values",
    secretFindings.length === 0,
    { secretFindings }
  );

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

async function readText(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

export async function analyzeEnterpriseLiveResponseRedactionStaticContract() {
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
      `${item.path} documents and wires live response redaction evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

export async function verifyEnterpriseLiveResponseRedactionEvidence(env = process.env) {
  const resolvedPath = resolveEvidencePath(env);
  const evidence = JSON.parse(await fs.readFile(resolvedPath, "utf8"));
  const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(evidence, {
    maxAgeHours: env.ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_MAX_AGE_HOURS
  });

  if (!analysis.ok) {
    const failed = analysis.results
      .filter((result) => result.status !== "passed")
      .map((result) => result.name)
      .join(", ");

    throw new Error(`Live response redaction evidence failed: ${failed}`);
  }

  return {
    approvalDigest: digest(
      JSON.stringify({
        preventSelfReview: evidence.preventSelfReview,
        reviewedAt: evidence.reviewedAt,
        reviewedBy: evidence.reviewedBy,
        reviewerCount: evidence.reviewerCount,
        reviewTicket: evidence.reviewTicket
      })
    ),
    baseUrl: evidence.baseUrl,
    capturedAt: evidence.capturedAt,
    endpointCount: evidence.endpoints.length,
    endpointEvidenceDigest: digest(
      JSON.stringify(
        evidence.endpoints.map((endpoint) => ({
          category: endpoint.category,
          name: endpoint.name,
          path: endpoint.path,
          responseSha256: endpoint.responseSha256
        }))
      )
    ),
    environment: evidence.environment,
    reviewTicket: evidence.reviewTicket,
    reviewedBy: evidence.reviewedBy,
    schema: evidence.schema
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        ok: true,
        evidence: await verifyEnterpriseLiveResponseRedactionEvidence()
      }
    : {
        mode: "static-contract",
        ...(await analyzeEnterpriseLiveResponseRedactionStaticContract())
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
