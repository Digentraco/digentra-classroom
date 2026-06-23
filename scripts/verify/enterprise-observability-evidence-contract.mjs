import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const reportPath = path.join(rootDir, "work", "enterprise-observability-evidence-report.json");
const evidenceSchema = "digentra-enterprise-observability-evidence-v1";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 48;
const checkCurrentEnv = process.argv.includes("--current-env");

export const requiredExportSignals = [
  "http-metrics",
  "runtime-readiness",
  "database-posture",
  "ai-provider-sla"
];

export const requiredDashboardKinds = [
  "api-slo",
  "database-slo",
  "ai-provider-slo",
  "security-operations"
];

const alertRuleName = (...parts) => parts.join("-");

export const requiredAlertRules = [
  alertRuleName("api", "5xx", "rate"),
  alertRuleName("api", "p95", "latency"),
  "database-unavailable",
  "database-pool-saturation",
  "ai-provider-error-rate",
  "ai-cost-anomaly",
  "worker-stalled",
  "auth-failure-spike"
];

export const requiredSloObjectives = [
  "availability",
  "latency",
  "error-budget",
  "ai-provider-success",
  "database-readiness"
];

export const requiredRunbookRefs = [
  "on-call-escalation",
  "rollback",
  "incident-commander",
  "privacy-redaction",
  "database-failover"
];

const requiredSourceReports = [
  "work/enterprise-observability-privacy-report.json",
  "work/enterprise-ai-provider-observability-report.json",
  "work/enterprise-production-readiness-report.json",
  "work/enterprise-database-readiness-report.json"
];

const expectedPackageScripts = new Map([
  [
    "verify:enterprise-observability-evidence",
    "node scripts/verify/enterprise-observability-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-observability-evidence:env",
    "node scripts/verify/enterprise-observability-evidence-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-observability-evidence",
      "verify:enterprise-observability-evidence:env",
      "enterprise-observability-evidence",
      "enterprise-observability-evidence-env",
      "shouldRequireObservabilityEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE",
      "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH",
      "enterprise-observability-evidence.json"
    ]
  },
  {
    path: ".env.example",
    tokens: [
      "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE=\"false\"",
      "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH=\"\""
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE=\"true\"",
      "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH=\"work/enterprise-observability-evidence.json\""
    ]
  },
  {
    path: "docs/enterprise-observability.md",
    tokens: [
      "digentra-enterprise-observability-evidence-v1",
      "OTEL/Prometheus/vendor export",
      "dashboard, alert rule, SLO, and on-call runbook evidence"
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "digentra-enterprise-observability-evidence-v1",
      "npm run verify:enterprise-observability-evidence:env",
      "raw metric payloads, logs, traces, headers, or provider exports are never embedded"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Production observability evidence",
      "npm run verify:enterprise-observability-evidence",
      "npm run verify:enterprise-observability-evidence:env"
    ]
  }
];

const forbiddenRawEvidenceKeys = new Set([
  "apiResponse",
  "authorization",
  "body",
  "cookie",
  "headers",
  "logs",
  "rawExport",
  "rawHeaders",
  "rawLogs",
  "rawMetricPayload",
  "rawMetrics",
  "rawProviderExport",
  "rawTrace",
  "responseBody",
  "responseHeaders",
  "setCookie",
  "tracePayload"
]);
const forbiddenSecretKeyPattern =
  /(?:api[_-]?key|authorization|bearer|client[_-]?secret|credential|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;
const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\b(?:bearer|authorization)\s+[A-Za-z0-9._~+/=-]{12,}\b/iu,
  /\b(?:cookie|set-cookie|session|token|secret)=/iu
];

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function parseTimestamp(value) {
  if (!nonEmptyString(value)) {
    return undefined;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function timestampIsFresh(value, now) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= maxFutureSkewMinutes * 60_000 &&
    nowMs - parsed >= 0 &&
    nowMs - parsed <= maxEvidenceAgeHours * 60 * 60_000
  );
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasChangeTicket(value) {
  return typeof value === "string" && /^CHG-\d{3,}$/u.test(value);
}

function isHttpsUrl(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isEvidencePath(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  return (
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    !/^https?:\/\//iu.test(normalized) &&
    normalized.startsWith("work/") &&
    /\.(?:json|png|webm|mp4|zip|txt|ya?ml)$/iu.test(normalized)
  );
}

function isRunbookReference(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  return (
    isHttpsUrl(value) ||
    (
      !path.isAbsolute(normalized) &&
      !normalized.includes("..") &&
      normalized.startsWith("docs/") &&
      normalized.endsWith(".md")
    )
  );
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
        reason: "raw-observability-evidence-key"
      });
      continue;
    }

    if (forbiddenSecretKeyPattern.test(key)) {
      findings.push({
        path: nextPath,
        reason: "secret-like-key"
      });
      continue;
    }

    collectSecretFindings(entryValue, nextPath, findings);
  }

  return findings;
}

function sha256Digest(buffer) {
  return `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
}

function artifactList(value) {
  return Array.isArray(value?.evidenceArtifacts) ? value.evidenceArtifacts : [];
}

function invalidArtifactReasons(value) {
  const artifacts = artifactList(value);
  const invalidArtifacts = artifacts.filter(
    (artifact) =>
      !isRecord(artifact) ||
      !isEvidencePath(artifact.path) ||
      !hasSha256(artifact.sha256) ||
      !["dashboard-snapshot", "alert-export", "slo-report", "json-report", "runbook-review"].includes(
        artifact.kind
      )
  );

  return artifacts.length > 0 && invalidArtifacts.length === 0
    ? []
    : ["evidenceArtifacts"];
}

async function verifyObservabilityEvidenceArtifactFiles(manifest, baseDir = rootDir) {
  const findings = [];
  const sections = [
    ["exports", Array.isArray(manifest?.exports) ? manifest.exports : []],
    ["dashboards", Array.isArray(manifest?.dashboards) ? manifest.dashboards : []],
    ["alertRules", Array.isArray(manifest?.alertRules) ? manifest.alertRules : []],
    ["slos", Array.isArray(manifest?.slos) ? manifest.slos : []]
  ];

  for (const [section, entries] of sections) {
    for (const [entryIndex, entry] of entries.entries()) {
      for (const [artifactIndex, artifact] of artifactList(entry).entries()) {
        if (!isRecord(artifact) || !isEvidencePath(artifact.path) || !hasSha256(artifact.sha256)) {
          continue;
        }

        const artifactPath = path.resolve(baseDir, artifact.path);
        let buffer;

        try {
          buffer = await fs.readFile(artifactPath);
        } catch (_error) {
          findings.push({
            artifactIndex,
            entryIndex,
            path: artifact.path,
            reason: "observability_evidence_artifact_file_missing",
            section
          });
          continue;
        }

        const actualSha256 = sha256Digest(buffer);
        if (actualSha256 !== artifact.sha256) {
          findings.push({
            actualSha256,
            artifactIndex,
            entryIndex,
            expectedSha256: artifact.sha256,
            path: artifact.path,
            reason: "observability_evidence_artifact_digest_mismatch",
            section
          });
        }
      }
    }
  }

  return findings;
}

export function observabilityEvidenceRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function validateObservabilityEvidenceManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(manifest);

  if (!isRecord(manifest)) {
    violations.push("observability_evidence_must_be_object");
  }

  if (manifest?.schema !== evidenceSchema) {
    violations.push("observability_schema_invalid");
  }

  if (!timestampIsFresh(manifest?.capturedAt, now)) {
    violations.push("observability_captured_at_invalid");
  }

  if (!["production", "cloudflare-production"].includes(manifest?.environment)) {
    violations.push("observability_environment_invalid");
  }

  const approvals = manifest?.approvals;
  if (
    !isRecord(approvals) ||
    !hasChangeTicket(approvals.changeTicket) ||
    !nonEmptyString(approvals.reviewedBy) ||
    !Number.isInteger(approvals.reviewerCount) ||
    approvals.reviewerCount < 1 ||
    approvals.preventSelfReview !== true ||
    !timestampIsFresh(approvals.reviewedAt, now)
  ) {
    violations.push("observability_approval_required");
  }

  const provider = manifest?.provider;
  if (
    !isRecord(provider) ||
    !nonEmptyString(provider.name) ||
    !nonEmptyString(provider.workspace) ||
    !["otel", "prometheus", "vendor"].includes(provider.telemetryExport) ||
    !isHttpsUrl(provider.dashboardBaseUrl)
  ) {
    violations.push("observability_provider_invalid");
  }

  const exports = Array.isArray(manifest?.exports) ? manifest.exports : [];
  const coveredSignals = new Set(exports.map((entry) => entry?.signal).filter(Boolean));
  const missingSignals = requiredExportSignals.filter((signal) => !coveredSignals.has(signal));
  const invalidExports = exports
    .map((entry, index) => {
      const invalid = [
        requiredExportSignals.includes(entry?.signal) ? undefined : "signal",
        entry?.status === "active" ? undefined : "status",
        timestampIsFresh(entry?.exportedAt, now) ? undefined : "exportedAt",
        Number.isFinite(entry?.freshnessMinutes) &&
        entry.freshnessMinutes >= 0 &&
        entry.freshnessMinutes <= 15
          ? undefined
          : "freshnessMinutes",
        Number.isFinite(entry?.sampleWindowMinutes) && entry.sampleWindowMinutes >= 5
          ? undefined
          : "sampleWindowMinutes",
        ...invalidArtifactReasons(entry)
      ].filter(Boolean);

      return invalid.length ? { index, invalid, signal: entry?.signal } : undefined;
    })
    .filter(Boolean);

  if (missingSignals.length) {
    violations.push("observability_export_signal_coverage_missing");
  }

  if (invalidExports.length || exports.length < requiredExportSignals.length) {
    violations.push("observability_export_evidence_invalid");
  }

  const dashboards = Array.isArray(manifest?.dashboards) ? manifest.dashboards : [];
  const coveredDashboards = new Set(dashboards.map((entry) => entry?.kind).filter(Boolean));
  const missingDashboards = requiredDashboardKinds.filter((kind) => !coveredDashboards.has(kind));
  const invalidDashboards = dashboards
    .map((entry, index) => {
      const invalid = [
        requiredDashboardKinds.includes(entry?.kind) ? undefined : "kind",
        ["published", "reviewed"].includes(entry?.status) ? undefined : "status",
        isHttpsUrl(entry?.url) ? undefined : "url",
        timestampIsFresh(entry?.reviewedAt, now) ? undefined : "reviewedAt",
        ...invalidArtifactReasons(entry)
      ].filter(Boolean);

      return invalid.length ? { index, invalid, kind: entry?.kind } : undefined;
    })
    .filter(Boolean);

  if (missingDashboards.length) {
    violations.push("observability_dashboard_coverage_missing");
  }

  if (invalidDashboards.length || dashboards.length < requiredDashboardKinds.length) {
    violations.push("observability_dashboard_evidence_invalid");
  }

  const alertRules = Array.isArray(manifest?.alertRules) ? manifest.alertRules : [];
  const coveredAlertRules = new Set(alertRules.map((entry) => entry?.name).filter(Boolean));
  const missingAlertRules = requiredAlertRules.filter((name) => !coveredAlertRules.has(name));
  const invalidAlertRules = alertRules
    .map((entry, index) => {
      const invalid = [
        requiredAlertRules.includes(entry?.name) ? undefined : "name",
        entry?.enabled === true ? undefined : "enabled",
        ["page", "ticket"].includes(entry?.severity) ? undefined : "severity",
        entry?.routedTo === "on-call" ? undefined : "routedTo",
        requiredRunbookRefs.includes(entry?.runbookRef) ? undefined : "runbookRef",
        timestampIsFresh(entry?.lastEvaluatedAt, now) ? undefined : "lastEvaluatedAt",
        nonEmptyString(entry?.threshold) ? undefined : "threshold",
        ...invalidArtifactReasons(entry)
      ].filter(Boolean);

      return invalid.length ? { index, invalid, name: entry?.name } : undefined;
    })
    .filter(Boolean);

  if (missingAlertRules.length) {
    violations.push("observability_alert_coverage_missing");
  }

  if (invalidAlertRules.length || alertRules.length < requiredAlertRules.length) {
    violations.push("observability_alert_evidence_invalid");
  }

  const slos = Array.isArray(manifest?.slos) ? manifest.slos : [];
  const coveredSlos = new Set(slos.map((entry) => entry?.objective).filter(Boolean));
  const missingSlos = requiredSloObjectives.filter((objective) => !coveredSlos.has(objective));
  const invalidSlos = slos
    .map((entry, index) => {
      const invalid = [
        requiredSloObjectives.includes(entry?.objective) ? undefined : "objective",
        Number.isFinite(entry?.targetPercentage) &&
        entry.targetPercentage >= 90 &&
        entry.targetPercentage <= 100
          ? undefined
          : "targetPercentage",
        Number.isInteger(entry?.windowDays) && entry.windowDays >= 7 ? undefined : "windowDays",
        entry?.burnRateAlert === true ? undefined : "burnRateAlert",
        ["freeze-release", "page-on-burn", "ticket-on-burn"].includes(entry?.errorBudgetPolicy)
          ? undefined
          : "errorBudgetPolicy",
        ...invalidArtifactReasons(entry)
      ].filter(Boolean);

      return invalid.length ? { index, invalid, objective: entry?.objective } : undefined;
    })
    .filter(Boolean);

  if (missingSlos.length) {
    violations.push("observability_slo_coverage_missing");
  }

  if (invalidSlos.length || slos.length < requiredSloObjectives.length) {
    violations.push("observability_slo_evidence_invalid");
  }

  const runbooks = Array.isArray(manifest?.runbooks) ? manifest.runbooks : [];
  const coveredRunbooks = new Set(runbooks.map((entry) => entry?.ref).filter(Boolean));
  const missingRunbooks = requiredRunbookRefs.filter((ref) => !coveredRunbooks.has(ref));
  const invalidRunbooks = runbooks
    .map((entry, index) => {
      const invalid = [
        requiredRunbookRefs.includes(entry?.ref) ? undefined : "ref",
        isRunbookReference(entry?.url) ? undefined : "url",
        nonEmptyString(entry?.owner) ? undefined : "owner",
        timestampIsFresh(entry?.reviewedAt, now) ? undefined : "reviewedAt"
      ].filter(Boolean);

      return invalid.length ? { index, invalid, ref: entry?.ref } : undefined;
    })
    .filter(Boolean);

  if (missingRunbooks.length) {
    violations.push("observability_runbook_coverage_missing");
  }

  if (invalidRunbooks.length || runbooks.length < requiredRunbookRefs.length) {
    violations.push("observability_runbook_evidence_invalid");
  }

  if (
    !Array.isArray(manifest?.sourceReports) ||
    requiredSourceReports.some((report) => !manifest.sourceReports.includes(report)) ||
    !manifest.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("observability_source_reports_required");
  }

  if (secretFindings.length) {
    violations.push("observability_evidence_must_not_contain_secret_material");
  }

  return {
    invalidAlertRules,
    invalidDashboards,
    invalidExports,
    invalidRunbooks,
    invalidSlos,
    missingAlertRules,
    missingDashboards,
    missingRunbooks,
    missingSignals,
    missingSlos,
    requiredAlertRules,
    requiredDashboardKinds,
    requiredExportSignals,
    requiredRunbookRefs,
    requiredSourceReports,
    requiredSloObjectives,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

function resolveEvidencePath(env = process.env) {
  const evidencePath = env.ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH?.trim();

  if (!evidencePath) {
    throw new Error(
      "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH is required for observability evidence."
    );
  }

  if (!isEvidencePath(evidencePath) || !evidencePath.endsWith(".json")) {
    throw new Error(
      "ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH must be a relative work/*.json evidence path."
    );
  }

  return path.resolve(rootDir, evidencePath);
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function readText(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

export async function analyzeObservabilityEvidenceStaticContract() {
  const [packageJsonText, ...sourceTexts] = await Promise.all([
    fs.readFile(packagePath, "utf8"),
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
      `${item.path} documents and wires production observability evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

export async function verifyObservabilityEvidence(env = process.env) {
  const resolvedPath = resolveEvidencePath(env);
  const manifest = JSON.parse(await fs.readFile(resolvedPath, "utf8"));
  const validation = validateObservabilityEvidenceManifest(manifest);
  const artifactFindings = await verifyObservabilityEvidenceArtifactFiles(manifest);
  const artifactViolations = Array.from(
    new Set(artifactFindings.map((finding) => finding.reason))
  );

  if (!validation.valid || artifactViolations.length) {
    throw new Error(
      `Observability evidence failed: ${[...validation.violations, ...artifactViolations].join(", ")}`
    );
  }

  return {
    alertRuleCount: manifest.alertRules.length,
    artifactCount: ["exports", "dashboards", "alertRules", "slos"].reduce(
      (count, section) =>
        count + manifest[section].reduce((sectionCount, entry) => sectionCount + artifactList(entry).length, 0),
      0
    ),
    artifactFindings,
    capturedAt: manifest.capturedAt,
    dashboardCount: manifest.dashboards.length,
    environment: manifest.environment,
    evidenceDigest: `sha256:${createHash("sha256")
      .update(JSON.stringify({
        alertRules: manifest.alertRules.map((entry) => ({
          name: entry.name,
          routedTo: entry.routedTo,
          severity: entry.severity
        })),
        dashboards: manifest.dashboards.map((entry) => ({
          kind: entry.kind,
          url: entry.url
        })),
        exports: manifest.exports.map((entry) => ({
          freshnessMinutes: entry.freshnessMinutes,
          signal: entry.signal
        })),
        slos: manifest.slos.map((entry) => ({
          objective: entry.objective,
          targetPercentage: entry.targetPercentage
        }))
      }))
      .digest("hex")}`,
    exportCount: manifest.exports.length,
    provider: manifest.provider.name,
    reviewTicket: manifest.approvals.changeTicket,
    reviewedBy: manifest.approvals.reviewedBy,
    runbookCount: manifest.runbooks.length,
    schema: manifest.schema,
    sloCount: manifest.slos.length
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        ok: true,
        evidence: await verifyObservabilityEvidence()
      }
    : {
        mode: "static-contract",
        ...(await analyzeObservabilityEvidenceStaticContract())
      };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ ...report, reportPath }, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
