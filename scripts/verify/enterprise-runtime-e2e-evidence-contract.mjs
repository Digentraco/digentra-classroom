import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const reportPath = path.join(rootDir, "work", "enterprise-runtime-e2e-evidence-report.json");
const evidenceSchema = "digentra-enterprise-runtime-e2e-evidence-v1";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 48;
const checkCurrentEnv = process.argv.includes("--current-env");

const requiredRuntimeSurfaces = [
  "web-admin-desktop",
  "web-mobile-viewport",
  "native-ios",
  "native-android",
  "role-journey",
  "cross-workflow",
  "session-tenant-operation",
  "postgres-read-model"
];

const requiredAssertions = [
  "signed-session-auth",
  "tenant-isolation",
  "network-recovery",
  "accessibility-smoke",
  "no-public-secrets",
  "screenshot-or-video-evidence",
  "postgres-authority"
];

export const requiredObservedFlows = [
  "api-ready-health",
  "sso-session-exchange",
  "signed-session-route-auth",
  "tenant-switch-isolation",
  "ai-generation-policy-job",
  "ai-provider-failover",
  "postgres-mutation-write",
  "postgres-read-model-refresh",
  "outbox-webhook-dispatch",
  "mobile-sso-handoff",
  "frontend-auth-gate-pre-sso",
  "frontend-auth-gate-post-hydration"
];

const requiredObservedFlowAssertions = [
  "real-runtime-request",
  "signed-session-or-idp-proof",
  "tenant-isolation",
  "no-demo-fallback",
  "secret-redaction",
  "artifact-digest"
];

const allowedObservedFlowAuthorities = [
  "cloudflare-edge",
  "idp-jwks",
  "postgres-authority",
  "provider-ledger",
  "signed-session",
  "worker-outbox"
];

const requiredObservedFlowSpecificContracts = new Map([
  [
    "frontend-auth-gate-pre-sso",
    {
      assertions: ["frontend-auth-required-before-sso"],
      authorities: ["cloudflare-edge", "idp-jwks"],
      observedCounts: ["blockedUnauthenticatedRequests"]
    }
  ],
  [
    "frontend-auth-gate-post-hydration",
    {
      assertions: ["frontend-session-hydrated-after-idp"],
      authorities: ["signed-session", "postgres-authority"],
      observedCounts: ["hydratedSessions"]
    }
  ]
]);

const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/enterprise-readiness-report.json",
  "work/enterprise-security-baseline-contract-report.json",
  "work/mobile-release-contract-report.json"
];

const expectedPackageScripts = new Map([
  [
    "verify:enterprise-runtime-e2e-evidence",
    "node scripts/verify/enterprise-runtime-e2e-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-runtime-e2e-evidence:env",
    "node scripts/verify/enterprise-runtime-e2e-evidence-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-runtime-e2e-evidence",
      "verify:enterprise-runtime-e2e-evidence:env",
      "enterprise-runtime-e2e-evidence",
      "enterprise-runtime-e2e-evidence-env",
      "shouldRequireRuntimeE2eEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE",
      "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH",
      "enterprise-runtime-e2e-evidence.json"
    ]
  },
  {
    path: ".env.example",
    tokens: [
      "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE=\"false\"",
      "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH=\"\""
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE=\"true\"",
      "ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH=\"work/enterprise-runtime-e2e-evidence.json\""
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "digentra-enterprise-runtime-e2e-evidence-v1",
      "npm run verify:enterprise-runtime-e2e-evidence:env",
      "api-ready-health",
      "postgres-mutation-write",
      "mobile-sso-handoff",
      "frontend-auth-gate-pre-sso",
      "frontend-auth-gate-post-hydration",
      "raw screenshots, videos, browser storage, cookies, headers, or API responses are never embedded"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Web/mobile runtime E2E evidence",
      "npm run verify:enterprise-runtime-e2e-evidence",
      "npm run verify:enterprise-runtime-e2e-evidence:env"
    ]
  }
];

const forbiddenRawEvidenceKeys = new Set([
  "apiResponse",
  "authorization",
  "body",
  "browserStorage",
  "cookie",
  "headers",
  "localStorage",
  "rawApiResponse",
  "rawConsole",
  "rawHeaders",
  "rawScreenshot",
  "rawVideo",
  "responseBody",
  "responseHeaders",
  "sessionStorage",
  "setCookie"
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
    /\.(?:json|png|webm|mp4|zip)$/iu.test(normalized)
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
        reason: "raw-runtime-evidence-key"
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

function evidenceArtifactsFor(value) {
  return Array.isArray(value?.evidenceArtifacts) ? value.evidenceArtifacts : [];
}

async function verifyRuntimeEvidenceArtifactFiles(manifest, baseDir = rootDir) {
  const findings = [];
  const artifactGroups = [
    ...(Array.isArray(manifest?.runs)
      ? manifest.runs.map((run, index) => ({
          artifacts: evidenceArtifactsFor(run),
          index,
          kind: "run",
          label: run?.surface
        }))
      : []),
    ...(Array.isArray(manifest?.observedFlows)
      ? manifest.observedFlows.map((flow, index) => ({
          artifacts: evidenceArtifactsFor(flow),
          index,
          kind: "observedFlow",
          label: flow?.name
        }))
      : [])
  ];

  for (const group of artifactGroups) {
    for (const [artifactIndex, artifact] of group.artifacts.entries()) {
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
          group: group.kind,
          groupIndex: group.index,
          label: group.label,
          path: artifact.path,
          reason: "runtime_e2e_artifact_file_missing",
        });
        continue;
      }

      const actualSha256 = sha256Digest(buffer);
      if (actualSha256 !== artifact.sha256) {
        findings.push({
          actualSha256,
          artifactIndex,
          expectedSha256: artifact.sha256,
          group: group.kind,
          groupIndex: group.index,
          label: group.label,
          path: artifact.path,
          reason: "runtime_e2e_artifact_digest_mismatch",
        });
      }
    }
  }

  return findings;
}

export function runtimeE2eEvidenceRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function validateRuntimeE2eEvidenceManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(manifest);

  if (!isRecord(manifest)) {
    violations.push("runtime_e2e_evidence_must_be_object");
  }

  if (manifest?.schema !== evidenceSchema) {
    violations.push("runtime_e2e_schema_invalid");
  }

  if (!timestampIsFresh(manifest?.capturedAt, now)) {
    violations.push("runtime_e2e_captured_at_invalid");
  }

  if (!["production", "cloudflare-production"].includes(manifest?.environment)) {
    violations.push("runtime_e2e_environment_invalid");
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
    violations.push("runtime_e2e_approval_required");
  }

  const runs = Array.isArray(manifest?.runs) ? manifest.runs : [];
  const coveredSurfaces = new Set(runs.map((run) => run?.surface).filter(Boolean));
  const missingSurfaces = requiredRuntimeSurfaces.filter((surface) => !coveredSurfaces.has(surface));
  if (missingSurfaces.length) {
    violations.push("runtime_e2e_surface_coverage_missing");
  }

  const invalidRuns = runs
    .map((run, index) => {
      const assertions = Array.isArray(run?.assertions)
        ? run.assertions.filter((assertion) => typeof assertion === "string")
        : [];
      const missingAssertions = requiredAssertions.filter(
        (assertion) => !assertions.includes(assertion)
      );
      const evidenceArtifacts = Array.isArray(run?.evidenceArtifacts) ? run.evidenceArtifacts : [];
      const invalidArtifacts = evidenceArtifacts.filter(
        (artifact) =>
          !isRecord(artifact) ||
          !isEvidencePath(artifact.path) ||
          !hasSha256(artifact.sha256) ||
          !["screenshot", "video", "trace", "json-report"].includes(artifact.kind)
      );
      const invalid = [
        requiredRuntimeSurfaces.includes(run?.surface) ? undefined : "surface",
        run?.status === "passed" ? undefined : "status",
        timestampIsFresh(run?.completedAt, now) ? undefined : "completedAt",
        hasSha256(run?.runtimeDigest) ? undefined : "runtimeDigest",
        evidenceArtifacts.length > 0 && invalidArtifacts.length === 0
          ? undefined
          : "evidenceArtifacts",
        missingAssertions.length === 0 ? undefined : `assertions:${missingAssertions.join(",")}`
      ].filter(Boolean);

      return invalid.length
        ? {
            index,
            invalid,
            surface: run?.surface
          }
        : undefined;
    })
    .filter(Boolean);

  if (invalidRuns.length || runs.length < requiredRuntimeSurfaces.length) {
    violations.push("runtime_e2e_run_evidence_invalid");
  }

  const observedFlows = Array.isArray(manifest?.observedFlows) ? manifest.observedFlows : [];
  const coveredFlows = new Set(observedFlows.map((flow) => flow?.name).filter(Boolean));
  const missingObservedFlows = requiredObservedFlows.filter((flow) => !coveredFlows.has(flow));
  if (missingObservedFlows.length) {
    violations.push("runtime_e2e_observed_flow_coverage_missing");
  }

  const invalidObservedFlows = observedFlows
    .map((flow, index) => {
      const assertions = Array.isArray(flow?.assertions)
        ? flow.assertions.filter((assertion) => typeof assertion === "string")
        : [];
      const missingAssertions = requiredObservedFlowAssertions.filter(
        (assertion) => !assertions.includes(assertion)
      );
      const authorities = Array.isArray(flow?.authorities)
        ? flow.authorities.filter((authority) => typeof authority === "string")
        : [];
      const invalidAuthorities = authorities.filter(
        (authority) => !allowedObservedFlowAuthorities.includes(authority)
      );
      const evidenceArtifacts = evidenceArtifactsFor(flow);
      const observedCounts = isRecord(flow?.observedCounts) ? flow.observedCounts : {};
      const specificContract = requiredObservedFlowSpecificContracts.get(flow?.name);
      const missingSpecificAssertions =
        specificContract?.assertions?.filter((assertion) => !assertions.includes(assertion)) ?? [];
      const missingSpecificAuthorities =
        specificContract?.authorities?.filter((authority) => !authorities.includes(authority)) ??
        [];
      const missingSpecificObservedCounts =
        specificContract?.observedCounts?.filter(
          (key) => !Number.isInteger(observedCounts[key]) || observedCounts[key] <= 0
        ) ?? [];
      const invalidArtifacts = evidenceArtifacts.filter(
        (artifact) =>
          !isRecord(artifact) ||
          !isEvidencePath(artifact.path) ||
          !hasSha256(artifact.sha256) ||
          !["json-report", "trace", "screenshot", "video"].includes(artifact.kind)
      );
      const hasPositiveObservation = Object.values(observedCounts).some(
        (value) => Number.isInteger(value) && value > 0
      );
      const invalid = [
        requiredObservedFlows.includes(flow?.name) ? undefined : "name",
        flow?.status === "passed" ? undefined : "status",
        timestampIsFresh(flow?.completedAt, now) ? undefined : "completedAt",
        authorities.length > 0 && invalidAuthorities.length === 0 ? undefined : "authorities",
        missingSpecificAuthorities.length === 0
          ? undefined
          : `authorities:${missingSpecificAuthorities.join(",")}`,
        hasPositiveObservation ? undefined : "observedCounts",
        missingSpecificObservedCounts.length === 0
          ? undefined
          : `observedCounts:${missingSpecificObservedCounts.join(",")}`,
        evidenceArtifacts.length > 0 && invalidArtifacts.length === 0
          ? undefined
          : "evidenceArtifacts",
        missingAssertions.length === 0 ? undefined : `assertions:${missingAssertions.join(",")}`,
        missingSpecificAssertions.length === 0
          ? undefined
          : `assertions:${missingSpecificAssertions.join(",")}`
      ].filter(Boolean);

      return invalid.length
        ? {
            index,
            invalid,
            name: flow?.name
          }
        : undefined;
    })
    .filter(Boolean);

  if (invalidObservedFlows.length || observedFlows.length < requiredObservedFlows.length) {
    violations.push("runtime_e2e_observed_flow_evidence_invalid");
  }

  if (
    !Array.isArray(manifest?.sourceReports) ||
    requiredSourceReports.some((report) => !manifest.sourceReports.includes(report)) ||
    !manifest.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("runtime_e2e_source_reports_required");
  }

  if (secretFindings.length) {
    violations.push("runtime_e2e_evidence_must_not_contain_secret_material");
  }

  return {
    invalidObservedFlows,
    invalidRuns,
    missingObservedFlows,
    missingSurfaces,
    requiredObservedFlows,
    requiredRuntimeSurfaces,
    requiredSourceReports,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

function resolveEvidencePath(env = process.env) {
  const evidencePath = env.ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH?.trim();

  if (!evidencePath) {
    throw new Error("ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH is required for runtime E2E evidence.");
  }

  if (!isEvidencePath(evidencePath)) {
    throw new Error("ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH must be a relative work/*.json evidence path.");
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

export async function analyzeRuntimeE2eEvidenceStaticContract() {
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
      `${item.path} documents and wires runtime E2E evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

export async function verifyRuntimeE2eEvidence(env = process.env) {
  const resolvedPath = resolveEvidencePath(env);
  const manifest = JSON.parse(await fs.readFile(resolvedPath, "utf8"));
  const validation = validateRuntimeE2eEvidenceManifest(manifest);
  const artifactFindings = await verifyRuntimeEvidenceArtifactFiles(manifest);
  const artifactViolations = Array.from(
    new Set(artifactFindings.map((finding) => finding.reason))
  );

  if (!validation.valid || artifactViolations.length) {
    throw new Error(
      `Runtime E2E evidence failed: ${[...validation.violations, ...artifactViolations].join(", ")}`
    );
  }

  return {
    artifactCount: manifest.runs.reduce(
      (count, run) =>
        count + (Array.isArray(run.evidenceArtifacts) ? run.evidenceArtifacts.length : 0),
      0
    ) + manifest.observedFlows.reduce(
      (count, flow) => count + evidenceArtifactsFor(flow).length,
      0
    ),
    artifactFindings,
    capturedAt: manifest.capturedAt,
    environment: manifest.environment,
    evidenceDigest: `sha256:${createHash("sha256")
      .update(JSON.stringify({
        observedFlows: manifest.observedFlows.map((flow) => ({
          authorities: flow.authorities,
          completedAt: flow.completedAt,
          evidenceArtifacts: flow.evidenceArtifacts?.map((artifact) => ({
            path: artifact.path,
            sha256: artifact.sha256
          })),
          name: flow.name,
          observedCounts: flow.observedCounts
        })),
        runs: manifest.runs.map((run) => ({
          completedAt: run.completedAt,
          evidenceArtifacts: run.evidenceArtifacts?.map((artifact) => ({
            path: artifact.path,
            sha256: artifact.sha256
          })),
          runtimeDigest: run.runtimeDigest,
          surface: run.surface
        }))
      }))
      .digest("hex")}`,
    observedFlowCount: manifest.observedFlows.length,
    reviewTicket: manifest.approvals.changeTicket,
    reviewedBy: manifest.approvals.reviewedBy,
    runCount: manifest.runs.length,
    schema: manifest.schema
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        ok: true,
        evidence: await verifyRuntimeE2eEvidence()
      }
    : {
        mode: "static-contract",
        ...(await analyzeRuntimeE2eEvidenceStaticContract())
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
