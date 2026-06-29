import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const reportPath = path.join(rootDir, "work", "cloudflare-live-edge-evidence-report.json");
const evidenceSchema = "digentra-cloudflare-live-edge-evidence-v1";
const securityPolicyId = "digentra-cloudflare-enterprise-security-2026-06-19";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 24;
const minCertificateValidityDays = 14;
const checkCurrentEnv = process.argv.includes("--current-env");

const expectedPackageScripts = new Map([
  [
    "verify:cloudflare-live-edge-evidence",
    "node scripts/verify/cloudflare-live-edge-evidence-contract.mjs"
  ],
  [
    "verify:cloudflare-live-edge-evidence:env",
    "node scripts/verify/cloudflare-live-edge-evidence-contract.mjs --current-env"
  ],
  [
    "cloudflare:live-edge:evidence:collect",
    "node scripts/deploy/collect-cloudflare-live-edge-evidence.mjs"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/deploy/collect-cloudflare-live-edge-evidence.mjs",
    tokens: [
      "validateCloudflareLiveEdgeEvidenceManifest",
      "CLOUDFLARE_API_TOKEN",
      "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH",
      "rawResponseStored: false",
      "recordSetSha256",
      "set-cookie",
      "rejectUnauthorized: true"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:cloudflare-live-edge-evidence",
      "verify:cloudflare-live-edge-evidence:env",
      "cloudflare-live-edge-evidence",
      "cloudflare-live-edge-evidence-env",
      "shouldRequireCloudflareLiveEdgeEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE",
      "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH",
      "cloudflare-live-edge-evidence.json"
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE=\"true\"",
      "CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH=\"work/cloudflare-live-edge-evidence.json\"",
      "CLOUDFLARE_API_TOKEN=\"<set-in-secret-manager>\"",
      "CLOUDFLARE_ZONE_ID=\"<set-in-secret-manager-or-protected-variable>\"",
      "CLOUDFLARE_ROUTE_HOST=\"api.classroom.digentra.co\"",
      "CLOUDFLARE_WORKER_NAME=\"digentra-classroom-edge\""
    ]
  },
  {
    path: "docs/enterprise-cloudflare-production.md",
    tokens: [
      "npm run cloudflare:live-edge:evidence:collect",
      "digentra-cloudflare-live-edge-evidence-v1",
      "npm run verify:cloudflare-live-edge-evidence:env",
      "raw response bodies or full headers are never written"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Cloudflare live edge evidence",
      "npm run verify:cloudflare-live-edge-evidence",
      "npm run verify:cloudflare-live-edge-evidence:env"
    ]
  }
];

const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/cloudflare-protected-deployment-report.json",
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/cloudflare-deployment-contract-report.json"
];

const requiredObservedHeaders = new Map([
  ["strict-transport-security", "present"],
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "no-referrer"],
  ["x-digentra-edge-security-policy", securityPolicyId],
  ["x-digentra-release-channel", "production"]
]);

const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\bCFPAT-[A-Za-z0-9_-]{20,}\b/u,
  /\b(?:bearer|authorization)\s+[A-Za-z0-9._~+/=-]{12,}\b/iu,
  /\b(?:cookie|set-cookie|session|token|secret)=/iu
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
  "requestHeaders",
  "responseBody",
  "responseHeaders",
  "responseText",
  "setCookie"
]);
const forbiddenSecretKeyPattern =
  /(?:api[_-]?key|api[_-]?token|authorization|bearer|client[_-]?secret|credential|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;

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

function isNotFutureTimestamp(value, now) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= maxFutureSkewMinutes * 60_000
  );
}

function isRecentTimestamp(value, now) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    nowMs - parsed >= 0 &&
    nowMs - parsed <= maxEvidenceAgeHours * 60 * 60_000
  );
}

function certificateIsValidLongEnough(value, now) {
  const expiresAt = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    expiresAt !== undefined &&
    nowMs !== undefined &&
    expiresAt - nowMs >= minCertificateValidityDays * 24 * 60 * 60_000
  );
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasChangeTicket(value) {
  return typeof value === "string" && /^CHG-\d{3,}$/u.test(value);
}

function isWorkerVersionId(value) {
  return typeof value === "string" &&
    (
      /^worker_version_[a-z0-9_-]{8,}$/u.test(value) ||
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(value)
    );
}

function isDnsName(value) {
  return typeof value === "string" &&
    value
      .trim()
      .toLowerCase()
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label));
}

function isHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function parseHttpsUrl(value) {
  try {
    const parsed = new URL(value);

    if (parsed.protocol !== "https:" || ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
      return undefined;
    }

    return parsed;
  } catch {
    return undefined;
  }
}

function routeHostBelongsToZone(routeHost, zoneName) {
  if (!isDnsName(routeHost) || !isDnsName(zoneName)) {
    return false;
  }

  const normalizedRouteHost = routeHost.trim().toLowerCase();
  const normalizedZoneName = zoneName.trim().toLowerCase();

  return (
    normalizedRouteHost === normalizedZoneName ||
    normalizedRouteHost.endsWith(`.${normalizedZoneName}`)
  );
}

function routePatternMatchesHost(routePattern, routeHost) {
  const parsed = parseHttpsUrl(routePattern);

  return Boolean(parsed && isDnsName(routeHost) && parsed.hostname === routeHost.trim().toLowerCase());
}

function edgeResponseUrlMatchesHost(url, routeHost) {
  const parsed = parseHttpsUrl(url);

  return Boolean(parsed && isDnsName(routeHost) && parsed.hostname === routeHost.trim().toLowerCase());
}

function routePatternCoversUrl(routePattern, url) {
  const route = parseHttpsUrl(routePattern);
  const response = parseHttpsUrl(url);

  if (!route || !response || route.hostname !== response.hostname) {
    return false;
  }

  if (route.pathname.endsWith("*")) {
    return response.pathname.startsWith(route.pathname.slice(0, -1));
  }

  return response.pathname === route.pathname;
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
    normalized.endsWith(".json")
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
        reason: "raw-edge-observation-key"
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

export function cloudflareLiveEdgeEvidenceRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    ) ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production"
  );
}

export function validateCloudflareLiveEdgeEvidenceManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(manifest);

  if (!isRecord(manifest)) {
    violations.push("cloudflare_live_edge_evidence_must_be_object");
  }

  if (manifest?.schema !== evidenceSchema) {
    violations.push("cloudflare_live_edge_schema_invalid");
  }

  if (!isNotFutureTimestamp(manifest?.capturedAt, now) || !isRecentTimestamp(manifest?.capturedAt, now)) {
    violations.push("cloudflare_live_edge_captured_at_invalid");
  }

  const environment = manifest?.environment;
  if (
    !isRecord(environment) ||
    environment.provider !== "cloudflare" ||
    environment.name !== "cloudflare-production" ||
    environment.releaseChannel !== "production" ||
    environment.securityPolicyId !== securityPolicyId ||
    !isDnsName(environment.zoneName) ||
    !isDnsName(environment.routeHost) ||
    !isHttpsUrl(environment.routePattern) ||
    !nonEmptyString(environment.workerName)
  ) {
    violations.push("cloudflare_live_edge_environment_invalid");
  }
  if (
    isRecord(environment) &&
    (
      !routeHostBelongsToZone(environment.routeHost, environment.zoneName) ||
      !routePatternMatchesHost(environment.routePattern, environment.routeHost)
    )
  ) {
    violations.push("cloudflare_live_edge_route_binding_required");
  }

  const dns = manifest?.dns;
  if (
    !isRecord(dns) ||
    dns.proxied !== true ||
    dns.authoritative !== true ||
    !hasSha256(dns.recordSetSha256) ||
    !["enabled", "not-applicable"].includes(dns.dnssecStatus)
  ) {
    violations.push("cloudflare_live_edge_dns_evidence_invalid");
  }

  const tls = manifest?.tls;
  if (
    !isRecord(tls) ||
    tls.httpsOnly !== true ||
    !["1.2", "1.3"].includes(tls.minTlsVersion) ||
    tls.hstsPreload !== true ||
    !nonEmptyString(tls.certificateIssuer) ||
    !certificateIsValidLongEnough(tls.certificateExpiresAt, now)
  ) {
    violations.push("cloudflare_live_edge_tls_evidence_invalid");
  }

  const waf = manifest?.waf;
  if (
    !isRecord(waf) ||
    waf.securityPolicyId !== securityPolicyId ||
    waf.managedRulesEnabled !== true ||
    waf.rateLimitRulesEnabled !== true ||
    waf.botProtectionEnabled !== true ||
    waf.apiShieldEnabled !== true ||
    !isNotFutureTimestamp(waf.lastRuleUpdateAt, now)
  ) {
    violations.push("cloudflare_live_edge_waf_evidence_invalid");
  }

  const observedHeaders = manifest?.edgeResponse?.observedHeaders;
  const missingHeaders = [];
  if (!isRecord(observedHeaders)) {
    violations.push("cloudflare_live_edge_headers_missing");
  } else {
    for (const [header, expected] of requiredObservedHeaders) {
      if (observedHeaders[header] !== expected) {
        missingHeaders.push(header);
      }
    }
  }

  const edgeResponse = manifest?.edgeResponse;
  if (
    !isRecord(edgeResponse) ||
    !isHttpsUrl(edgeResponse.url) ||
    !["GET", "HEAD"].includes(edgeResponse.method) ||
    !Number.isInteger(edgeResponse.status) ||
    edgeResponse.status < 200 ||
    edgeResponse.status >= 400 ||
    !hasSha256(edgeResponse.bodySha256) ||
    !hasSha256(edgeResponse.headerSetSha256) ||
    edgeResponse.rawResponseStored !== false ||
    missingHeaders.length > 0
  ) {
    violations.push("cloudflare_live_edge_response_evidence_invalid");
  }
  if (
    isRecord(edgeResponse) &&
    isRecord(environment) &&
    !edgeResponseUrlMatchesHost(edgeResponse.url, environment.routeHost)
  ) {
    violations.push("cloudflare_live_edge_response_target_mismatch");
  }
  if (
    isRecord(edgeResponse) &&
    isRecord(environment) &&
    !routePatternCoversUrl(environment.routePattern, edgeResponse.url)
  ) {
    violations.push("cloudflare_live_edge_response_route_pattern_mismatch");
  }

  const worker = manifest?.worker;
  if (
    !isRecord(worker) ||
    !isWorkerVersionId(worker.versionId) ||
    !isWorkerVersionId(worker.rollbackVersionId) ||
    !hasSha256(worker.bundleSha256) ||
    worker.deploymentStatus !== "active"
  ) {
    violations.push("cloudflare_live_edge_worker_evidence_invalid");
  }

  const approvals = manifest?.approvals;
  if (
    !isRecord(approvals) ||
    !hasChangeTicket(approvals.changeTicket) ||
    !nonEmptyString(approvals.reviewedBy) ||
    !Number.isInteger(approvals.reviewerCount) ||
    approvals.reviewerCount < 1 ||
    approvals.preventSelfReview !== true ||
    !isNotFutureTimestamp(approvals.reviewedAt, now)
  ) {
    violations.push("cloudflare_live_edge_approval_required");
  }

  if (
    !Array.isArray(manifest?.sourceReports) ||
    requiredSourceReports.some((report) => !manifest.sourceReports.includes(report)) ||
    !manifest.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("cloudflare_live_edge_source_reports_required");
  }

  if (secretFindings.length) {
    violations.push("cloudflare_live_edge_evidence_must_not_contain_secret_material");
  }

  return {
    missingHeaders,
    requiredSourceReports,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

function resolveEvidencePath(env = process.env) {
  const evidencePath = env.CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH?.trim();

  if (!evidencePath) {
    throw new Error("CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH is required for live Cloudflare edge evidence.");
  }

  if (!isEvidencePath(evidencePath)) {
    throw new Error("CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH must be a relative work/*.json evidence path.");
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

async function readText(filePath) {
  return fs.readFile(path.join(rootDir, filePath), "utf8");
}

export async function analyzeCloudflareLiveEdgeEvidenceStaticContract() {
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
      `${item.path} documents and wires Cloudflare live edge evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

export async function verifyCloudflareLiveEdgeEvidence(env = process.env) {
  const resolvedPath = resolveEvidencePath(env);
  const manifest = JSON.parse(await fs.readFile(resolvedPath, "utf8"));
  const validation = validateCloudflareLiveEdgeEvidenceManifest(manifest);

  if (!validation.valid) {
    throw new Error(
      `Cloudflare live edge evidence failed: ${validation.violations.join(", ")}`
    );
  }

  return {
    capturedAt: manifest.capturedAt,
    environment: manifest.environment,
    observedHeaderCount: Object.keys(manifest.edgeResponse.observedHeaders).length,
    reviewerCount: manifest.approvals.reviewerCount,
    reviewTicket: manifest.approvals.changeTicket,
    schema: manifest.schema,
    workerVersionId: manifest.worker.versionId
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        ok: true,
        evidence: await verifyCloudflareLiveEdgeEvidence()
      }
    : {
        mode: "static-contract",
        ...(await analyzeCloudflareLiveEdgeEvidenceStaticContract())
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
