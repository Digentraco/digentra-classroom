import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-observability-privacy-report.json");
const behaviorReportPath = path.join(
  rootDir,
  "work",
  "enterprise-observability-privacy-behavior-report.json"
);
const behaviorTestCommandPaths = [
  path.join("server", "observability", "httpMetrics.test.ts"),
  path.join("server", "api", "generate-resource.metricsBoundary.test.ts"),
  path.join("server", "api", "enterpriseRuntimeReadiness.test.ts")
];
const minimumBehaviorTestCount = 11;

const forbiddenHttpMetricsTokens = [
  "tenantId: request.header(\"x-digentra-tenant-id\")",
  "userId: request.header(\"x-digentra-user-id\")",
  "request.header(\"x-digentra-user-id\")?.trim()",
  "request.header(\"x-digentra-tenant-id\")?.trim()"
];

const requiredHttpMetricsTokens = [
  "export interface HttpRequestLogEntry",
  "identityContext: \"enterprise_audit_log\"",
  "export function buildHttpRequestLogEntry",
  "message: \"HTTP request completed\"",
  "requestId: input.requestId"
];

const requiredTestTokens = [
  "does not place spoofable identity headers into structured request logs",
  "identityContext: \"enterprise_audit_log\"",
  "expect(entry).not.toHaveProperty(\"tenantId\")",
  "expect(entry).not.toHaveProperty(\"userId\")"
];

const requiredMetricsRouteTokens = [
  "authorizeMetricsRequest",
  "timingSafeEqual",
  "WWW-Authenticate",
  "runtimeConfig.metricsAccessToken",
  "buildEnterpriseRuntimeReadinessChecks"
];

const requiredRuntimeReadinessTokens = [
  "auth-session-authority",
  "sso-jwt-authority",
  "ai-provider-runtime",
  "ai-outbox-runtime",
  "ai-worker-runtime",
  "metrics-access",
  "accessTokenConfigured"
];

const requiredMetricsTestTokens = [
  "blocks production metrics before database readiness when the token is missing",
  "blocks production metrics with an invalid bearer token",
  "Metrics access token is required."
];

const requiredRuntimeReadinessTestTokens = [
  "requires production auth, SSO, AI, outbox, worker, and metrics dependencies",
  "fails closed for missing production metrics, worker, and outbox dependencies",
  "redacts secret values from readiness details"
];

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function presentForbiddenTokens(contents, tokens) {
  return tokens.filter((token) => contents.includes(token));
}

function validateObservabilityPrivacySources({
  apiSource,
  deploymentDocSource,
  httpMetricsSource,
  packageJson,
  productionReadinessSource,
  runtimeReadinessSource,
  runtimeReadinessTestSource,
  securityBaselineSource,
  testSource,
  metricsTestSource
}) {
  const missingRuntimeTokens = missingTokens(httpMetricsSource, requiredHttpMetricsTokens);
  const forbiddenRuntimeTokens = presentForbiddenTokens(
    httpMetricsSource,
    forbiddenHttpMetricsTokens
  );
  const missingTestTokens = missingTokens(testSource, requiredTestTokens);
  const missingMetricsRouteTokens = missingTokens(apiSource, requiredMetricsRouteTokens);
  const missingRuntimeReadinessTokens = missingTokens(
    runtimeReadinessSource,
    requiredRuntimeReadinessTokens
  );
  const missingMetricsTestTokens = missingTokens(metricsTestSource, requiredMetricsTestTokens);
  const missingRuntimeReadinessTestTokens = missingTokens(
    runtimeReadinessTestSource,
    requiredRuntimeReadinessTestTokens
  );
  const scriptCommand = packageJson?.scripts?.["verify:enterprise-observability-privacy"];
  const violations = [];

  if (missingRuntimeTokens.length > 0) {
    violations.push("observability_privacy_runtime_contract_missing");
  }

  if (forbiddenRuntimeTokens.length > 0) {
    violations.push("observability_must_not_log_spoofable_identity_headers");
  }

  if (missingTestTokens.length > 0) {
    violations.push("observability_privacy_unit_coverage_missing");
  }

  if (missingMetricsRouteTokens.length > 0) {
    violations.push("metrics_access_guard_missing");
  }

  if (missingRuntimeReadinessTokens.length > 0) {
    violations.push("runtime_readiness_dependency_coverage_missing");
  }

  if (missingMetricsTestTokens.length > 0 || missingRuntimeReadinessTestTokens.length > 0) {
    violations.push("metrics_readiness_unit_coverage_missing");
  }

  if (scriptCommand !== "node scripts/verify/enterprise-observability-privacy-contract.mjs") {
    violations.push("package_script_missing");
  }

  if (
    !productionReadinessSource.includes("verify:enterprise-observability-privacy") ||
    !productionReadinessSource.includes("enterprise-observability-privacy") ||
    !productionReadinessSource.includes("Enterprise observability privacy and spoofed identity log hygiene")
  ) {
    violations.push("production_readiness_gate_missing");
  }

  if (
    !securityBaselineSource.includes("Backend observability privacy") ||
    !securityBaselineSource.includes("verify:enterprise-observability-privacy") ||
    !securityBaselineSource.includes("spoofable identity headers") ||
    !securityBaselineSource.includes("ENTERPRISE_METRICS_ACCESS_TOKEN")
  ) {
    violations.push("security_baseline_doc_missing");
  }

  if (
    !deploymentDocSource.includes("verify:enterprise-observability-privacy") ||
    !deploymentDocSource.includes("work/enterprise-observability-privacy-report.json") ||
    !deploymentDocSource.includes("enterprise audit log") ||
    !deploymentDocSource.includes("ENTERPRISE_METRICS_ACCESS_TOKEN") ||
    !deploymentDocSource.includes("auth/session, SSO, AI providers, outbox, worker, and metrics")
  ) {
    violations.push("deployment_doc_missing");
  }

  return {
    forbiddenRuntimeTokens,
    missingMetricsRouteTokens,
    missingMetricsTestTokens,
    missingRuntimeTokens,
    missingRuntimeReadinessTestTokens,
    missingRuntimeReadinessTokens,
    missingTestTokens,
    scriptCommand,
    valid: violations.length === 0,
    violations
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

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

function truncateOutput(value, maxLength = 8000) {
  if (typeof value !== "string") {
    return "";
  }

  return value.length > maxLength ? `${value.slice(0, maxLength)}...<truncated>` : value;
}

function redactBehaviorOutput(value) {
  return truncateOutput(value)
    .replace(/(authorization|cookie|set-cookie|x-digentra-metrics-token)[:=]\s*[^\s,'"<>]+/gi, "$1=[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}\b/gi, "Bearer [REDACTED]")
    .replace(/fixture-[A-Za-z0-9-]*credential[A-Za-z0-9-]*/gi, "[REDACTED]")
    .replace(/postgres:\/\/[^\s,'"<>]+/gi, "postgres://[REDACTED]");
}

function extractVitestDotSummary(stdout) {
  const testFilesMatch = stdout.match(/Test Files\s+(\d+)\s+passed\s+\((\d+)\)/);
  const testsMatch = stdout.match(/Tests\s+(\d+)\s+passed\s+\((\d+)\)/);

  return {
    testFilesPassed: testFilesMatch ? Number(testFilesMatch[1]) : 0,
    testFilesTotal: testFilesMatch ? Number(testFilesMatch[2]) : 0,
    testsPassed: testsMatch ? Number(testsMatch[1]) : 0,
    testsTotal: testsMatch ? Number(testsMatch[2]) : 0
  };
}

export function assertObservabilityPrivacyBehavior(report) {
  const summary = report?.summary ?? {};
  const violations = [];

  if (report?.exitCode !== 0 || report?.signal || report?.error) {
    violations.push("observability_privacy_behavior_command_failed");
  }

  if (summary.testFilesPassed !== behaviorTestCommandPaths.length) {
    violations.push("observability_privacy_behavior_test_files_missing");
  }

  if (summary.testFilesTotal !== behaviorTestCommandPaths.length) {
    violations.push("observability_privacy_behavior_test_file_total_mismatch");
  }

  if (
    summary.testsPassed < minimumBehaviorTestCount ||
    summary.testsTotal < minimumBehaviorTestCount ||
    summary.testsPassed !== summary.testsTotal
  ) {
    violations.push("observability_privacy_behavior_tests_incomplete");
  }

  if (violations.length > 0) {
    throw new Error(`Enterprise observability privacy behavior failed: ${violations.join(", ")}`);
  }
}

async function runObservabilityPrivacyBehaviorTests() {
  const args = [
    "run",
    "test:unit",
    "--",
    "--run",
    ...behaviorTestCommandPaths,
    "--reporter=dot"
  ];
  const childResult = await new Promise((resolve) => {
    const child = spawn("npm", args, {
      cwd: rootDir,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("close", (exitCode, signal) => {
      resolve({
        exitCode,
        signal,
        stderr: redactBehaviorOutput(stderr),
        stdout: redactBehaviorOutput(stdout)
      });
    });
    child.on("error", (error) => {
      resolve({
        error: error.message,
        exitCode: 1,
        signal: undefined,
        stderr: "",
        stdout: ""
      });
    });
  });
  const behaviorReport = {
    command: ["npm", ...args].join(" "),
    error: childResult.error,
    exitCode: childResult.exitCode,
    generatedAt: new Date().toISOString(),
    minimumBehaviorTestCount,
    reportPath: behaviorReportPath,
    schema: "digentra-enterprise-observability-privacy-behavior-v1",
    signal: childResult.signal,
    stderr: childResult.stderr,
    stdout: childResult.stdout,
    summary: extractVitestDotSummary(childResult.stdout),
    testCommandPaths: behaviorTestCommandPaths,
    testPaths: behaviorTestCommandPaths.map((testPath) => path.join(rootDir, testPath))
  };

  try {
    assertObservabilityPrivacyBehavior(behaviorReport);
    behaviorReport.valid = true;
  } catch (error) {
    behaviorReport.valid = false;
    behaviorReport.validationError = error.message;
  }

  await fs.writeFile(behaviorReportPath, `${JSON.stringify(behaviorReport, null, 2)}\n`, "utf8");

  return behaviorReport;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const behaviorReport = await runObservabilityPrivacyBehaviorTests();

  const httpMetricsPath = path.join(rootDir, "server", "observability", "httpMetrics.ts");
  const testPath = path.join(rootDir, "server", "observability", "httpMetrics.test.ts");
  const apiPath = path.join(rootDir, "server", "legacy", "legacyExpressApi.ts");
  const metricsTestPath = path.join(rootDir, "server", "api", "generate-resource.metrics.test.ts");
  const runtimeReadinessPath = path.join(
    rootDir,
    "server",
    "api",
    "enterpriseRuntimeReadiness.ts"
  );
  const runtimeReadinessTestPath = path.join(
    rootDir,
    "server",
    "api",
    "enterpriseRuntimeReadiness.test.ts"
  );
  const packagePath = path.join(rootDir, "package.json");
  const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
  const baselinePath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
  const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");

  const [
    httpMetricsSource,
    testSource,
    apiSource,
    metricsTestSource,
    runtimeReadinessSource,
    runtimeReadinessTestSource,
    packageSource,
    productionReadinessSource,
    securityBaselineSource,
    deploymentDocSource
  ] = await Promise.all([
    readText(httpMetricsPath),
    readText(testPath),
    readText(apiPath),
    readText(metricsTestPath),
    readText(runtimeReadinessPath),
    readText(runtimeReadinessTestPath),
    readText(packagePath),
    readText(readinessPath),
    readText(baselinePath),
    readText(deploymentDocPath)
  ]);

  const results = [];
  const files = [
    ["http-metrics-source", "HTTP metrics middleware exists", httpMetricsSource, httpMetricsPath],
    ["http-metrics-test", "HTTP metrics privacy test exists", testSource, testPath],
    ["api-source", "API source exists", apiSource, apiPath],
    ["metrics-route-test", "Metrics route access test exists", metricsTestSource, metricsTestPath],
    [
      "runtime-readiness-source",
      "Enterprise runtime readiness source exists",
      runtimeReadinessSource,
      runtimeReadinessPath
    ],
    [
      "runtime-readiness-test",
      "Enterprise runtime readiness test exists",
      runtimeReadinessTestSource,
      runtimeReadinessTestPath
    ],
    ["package-json", "package.json exists", packageSource, packagePath],
    ["production-readiness-source", "Production readiness verifier exists", productionReadinessSource, readinessPath],
    ["security-baseline-doc", "Security baseline document exists", securityBaselineSource, baselinePath],
    ["deployment-doc", "Deployment runbook exists", deploymentDocSource, deploymentDocPath]
  ];

  for (const [name, title, contents, filePath] of files) {
    pushResult(results, name, title, Boolean(contents), { path: filePath });
  }

  const validation = validateObservabilityPrivacySources({
    apiSource: apiSource || "",
    deploymentDocSource: deploymentDocSource || "",
    httpMetricsSource: httpMetricsSource || "",
    metricsTestSource: metricsTestSource || "",
    packageJson: packageSource ? JSON.parse(packageSource) : undefined,
    productionReadinessSource: productionReadinessSource || "",
    runtimeReadinessSource: runtimeReadinessSource || "",
    runtimeReadinessTestSource: runtimeReadinessTestSource || "",
    securityBaselineSource: securityBaselineSource || "",
    testSource: testSource || ""
  });

  pushResult(
    results,
    "observability-privacy-behavior-tests",
    "Verifier executes runtime request log privacy, metrics access, and readiness redaction behavior tests",
    behaviorReport.valid,
    {
      command: behaviorReport.command,
      reportPath: behaviorReportPath,
      summary: behaviorReport.summary,
      testCommandPaths: behaviorReport.testCommandPaths,
      validationError: behaviorReport.validationError
    }
  );
  pushResult(
    results,
    "runtime-does-not-log-spoofable-identity-headers",
    "HTTP request logs do not read spoofable tenant/user identity headers",
    !validation.violations.includes("observability_must_not_log_spoofable_identity_headers"),
    { forbiddenRuntimeTokens: validation.forbiddenRuntimeTokens }
  );
  pushResult(
    results,
    "runtime-identifies-audit-log-authority",
    "HTTP request log entries point identity investigations at the enterprise audit log",
    !validation.violations.includes("observability_privacy_runtime_contract_missing"),
    { missingRuntimeTokens: validation.missingRuntimeTokens }
  );
  pushResult(
    results,
    "unit-coverage",
    "HTTP observability privacy unit coverage rejects tenantId/userId fields",
    !validation.violations.includes("observability_privacy_unit_coverage_missing"),
    { missingTestTokens: validation.missingTestTokens }
  );
  pushResult(
    results,
    "metrics-access-guard",
    "Production metrics require a timing-safe bearer token before readiness work runs",
    !validation.violations.includes("metrics_access_guard_missing"),
    { missingMetricsRouteTokens: validation.missingMetricsRouteTokens }
  );
  pushResult(
    results,
    "readiness-dependency-coverage",
    "Readiness covers auth/session, SSO, AI providers, outbox, worker, and metrics access",
    !validation.violations.includes("runtime_readiness_dependency_coverage_missing"),
    { missingRuntimeReadinessTokens: validation.missingRuntimeReadinessTokens }
  );
  pushResult(
    results,
    "metrics-readiness-unit-coverage",
    "Metrics and enterprise runtime readiness unit tests prove fail-closed behavior and redaction",
    !validation.violations.includes("metrics_readiness_unit_coverage_missing"),
    {
      missingMetricsTestTokens: validation.missingMetricsTestTokens,
      missingRuntimeReadinessTestTokens: validation.missingRuntimeReadinessTestTokens
    }
  );
  pushResult(
    results,
    "package-script",
    "package.json exposes verify:enterprise-observability-privacy",
    !validation.violations.includes("package_script_missing"),
    { actualCommand: validation.scriptCommand }
  );
  pushResult(
    results,
    "production-readiness-gate",
    "Production readiness runs the observability privacy contract",
    !validation.violations.includes("production_readiness_gate_missing"),
    { path: readinessPath }
  );
  pushResult(
    results,
    "security-baseline-doc",
    "Security baseline documents observability privacy controls",
    !validation.violations.includes("security_baseline_doc_missing"),
    { path: baselinePath }
  );
  pushResult(
    results,
    "deployment-doc",
    "Deployment runbook documents observability privacy evidence",
    !validation.violations.includes("deployment_doc_missing"),
    { path: deploymentDocPath }
  );

  const failed = results.filter((result) => result.status === "failed");
  const report = {
    generatedAt: new Date().toISOString(),
    behaviorReport: {
      reportPath: behaviorReportPath,
      summary: behaviorReport.summary,
      valid: behaviorReport.valid
    },
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    },
    validation
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));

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

export { validateObservabilityPrivacySources };
