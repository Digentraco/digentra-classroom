import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-observability-privacy-report.json");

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

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function presentForbiddenTokens(contents, tokens) {
  return tokens.filter((token) => contents.includes(token));
}

function validateObservabilityPrivacySources({
  deploymentDocSource,
  httpMetricsSource,
  packageJson,
  productionReadinessSource,
  securityBaselineSource,
  testSource
}) {
  const missingRuntimeTokens = missingTokens(httpMetricsSource, requiredHttpMetricsTokens);
  const forbiddenRuntimeTokens = presentForbiddenTokens(
    httpMetricsSource,
    forbiddenHttpMetricsTokens
  );
  const missingTestTokens = missingTokens(testSource, requiredTestTokens);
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
    !securityBaselineSource.includes("spoofable identity headers")
  ) {
    violations.push("security_baseline_doc_missing");
  }

  if (
    !deploymentDocSource.includes("verify:enterprise-observability-privacy") ||
    !deploymentDocSource.includes("work/enterprise-observability-privacy-report.json") ||
    !deploymentDocSource.includes("enterprise audit log")
  ) {
    violations.push("deployment_doc_missing");
  }

  return {
    forbiddenRuntimeTokens,
    missingRuntimeTokens,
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const httpMetricsPath = path.join(rootDir, "server", "observability", "httpMetrics.ts");
  const testPath = path.join(rootDir, "server", "observability", "httpMetrics.test.ts");
  const packagePath = path.join(rootDir, "package.json");
  const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
  const baselinePath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
  const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");

  const [
    httpMetricsSource,
    testSource,
    packageSource,
    productionReadinessSource,
    securityBaselineSource,
    deploymentDocSource
  ] = await Promise.all([
    readText(httpMetricsPath),
    readText(testPath),
    readText(packagePath),
    readText(readinessPath),
    readText(baselinePath),
    readText(deploymentDocPath)
  ]);

  const results = [];
  const files = [
    ["http-metrics-source", "HTTP metrics middleware exists", httpMetricsSource, httpMetricsPath],
    ["http-metrics-test", "HTTP metrics privacy test exists", testSource, testPath],
    ["package-json", "package.json exists", packageSource, packagePath],
    ["production-readiness-source", "Production readiness verifier exists", productionReadinessSource, readinessPath],
    ["security-baseline-doc", "Security baseline document exists", securityBaselineSource, baselinePath],
    ["deployment-doc", "Deployment runbook exists", deploymentDocSource, deploymentDocPath]
  ];

  for (const [name, title, contents, filePath] of files) {
    pushResult(results, name, title, Boolean(contents), { path: filePath });
  }

  const validation = validateObservabilityPrivacySources({
    deploymentDocSource: deploymentDocSource || "",
    httpMetricsSource: httpMetricsSource || "",
    packageJson: packageSource ? JSON.parse(packageSource) : undefined,
    productionReadinessSource: productionReadinessSource || "",
    securityBaselineSource: securityBaselineSource || "",
    testSource: testSource || ""
  });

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
