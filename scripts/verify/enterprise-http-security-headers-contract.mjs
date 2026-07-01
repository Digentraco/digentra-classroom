import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-http-security-headers-report.json");
const behaviorReportPath = path.join(
  rootDir,
  "work",
  "enterprise-http-security-headers-vitest-report.json"
);
const behaviorTestPath = path.join(
  rootDir,
  "server",
  "enterprise",
  "enterpriseHttpSecurityHeadersContract.test.ts"
);
const behaviorTestCommandPath = path.join(
  "server",
  "enterprise",
  "enterpriseHttpSecurityHeadersContract.test.ts"
);

const requiredApiHeaderTokens = [
  ["api_x_content_type_options", "X-Content-Type-Options", "nosniff"],
  ["api_x_frame_options", "X-Frame-Options", "DENY"],
  ["api_x_permitted_cross_domain_policies", "X-Permitted-Cross-Domain-Policies", "none"],
  ["api_referrer_policy", "Referrer-Policy", "no-referrer"],
  ["api_origin_agent_cluster", "Origin-Agent-Cluster", "?1"],
  ["api_cross_origin_opener_policy", "Cross-Origin-Opener-Policy", "same-origin"],
  ["api_cross_origin_resource_policy", "Cross-Origin-Resource-Policy", "same-site"],
  ["api_cache_control", "Cache-Control", "no-store"],
  ["api_permissions_policy", "Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ["api_content_security_policy", "Content-Security-Policy", "default-src 'none'"],
  ["api_csp_frame_ancestors", "frame-ancestors 'none'"],
  ["api_hsts_production_only", "config.isProduction"],
  ["api_hsts_preload", "max-age=63072000; includeSubDomains; preload"]
];

const requiredEdgeHeaderTokens = [
  ["edge_x_content_type_options", "X-Content-Type-Options", "nosniff"],
  ["edge_x_frame_options", "X-Frame-Options", "DENY"],
  ["edge_x_permitted_cross_domain_policies", "X-Permitted-Cross-Domain-Policies", "none"],
  ["edge_referrer_policy", "Referrer-Policy", "strict-origin-when-cross-origin"],
  ["edge_origin_agent_cluster", "Origin-Agent-Cluster", "?1"],
  ["edge_cache_control_guard", "if (!headers.has(\"Cache-Control\"))"],
  ["edge_cache_control_no_store", "Cache-Control", "no-store"],
  ["edge_content_security_policy_guard", "if (!headers.has(\"Content-Security-Policy\"))"],
  ["edge_frame_ancestors", "frame-ancestors"],
  ["edge_hsts_production_only", "config.isProduction"],
  ["edge_hsts_preload", "includeSubDomains; preload"],
  ["edge_security_policy_header", "X-Digentra-Edge-Security-Policy"]
];

function missingTokenGroups(contents, tokenGroups) {
  return tokenGroups
    .map(([name, ...tokens]) => ({
      missing: tokens.filter((token) => !contents.includes(token)),
      name,
      tokens
    }))
    .filter((group) => group.missing.length > 0);
}

function validateApiMiddlewareOrder(apiEntrySource) {
  const securityIndex = apiEntrySource.indexOf("app.use(createSecurityHeadersMiddleware(runtimeConfig));");
  const observabilityIndex = apiEntrySource.indexOf("app.use(createRequestObservabilityMiddleware());");
  const corsIndex = apiEntrySource.indexOf("app.use(cors(createCorsOptions(runtimeConfig)))");
  const jsonIndex = apiEntrySource.indexOf("app.use(express.json");
  const routeIndex = apiEntrySource.indexOf("registerEnterpriseOverviewRoutes(app)");
  const violations = [];

  if (securityIndex < 0) {
    violations.push("api_security_headers_middleware_missing");
  }

  const orderedBefore = [
    ["observability", observabilityIndex],
    ["cors", corsIndex],
    ["json_body_parser", jsonIndex],
    ["enterprise_routes", routeIndex]
  ];

  for (const [name, index] of orderedBefore) {
    if (index < 0) {
      violations.push(`api_${name}_mount_missing`);
      continue;
    }

    if (securityIndex >= 0 && securityIndex > index) {
      violations.push(`api_security_headers_must_run_before_${name}`);
    }
  }

  return {
    details: {
      corsIndex,
      jsonIndex,
      observabilityIndex,
      routeIndex,
      securityIndex
    },
    valid: violations.length === 0,
    violations
  };
}

function validateHttpSecurityHeaderSources({
  apiEntrySource,
  apiMiddlewareSource,
  edgeRouterSource,
  packageJson,
  productionReadinessSource,
  securityBaselineSource
}) {
  const apiMissing = missingTokenGroups(apiMiddlewareSource, requiredApiHeaderTokens);
  const edgeMissing = missingTokenGroups(edgeRouterSource, requiredEdgeHeaderTokens);
  const order = validateApiMiddlewareOrder(apiEntrySource);
  const scriptCommand = packageJson?.scripts?.["verify:enterprise-http-security-headers"];
  const violations = [];

  if (apiMissing.length > 0) {
    violations.push("api_security_header_tokens_missing");
  }

  if (edgeMissing.length > 0) {
    violations.push("edge_security_header_tokens_missing");
  }

  violations.push(...order.violations);

  if (scriptCommand !== "node scripts/verify/enterprise-http-security-headers-contract.mjs") {
    violations.push("package_script_missing");
  }

  if (
    !productionReadinessSource.includes("verify:enterprise-http-security-headers") ||
    !productionReadinessSource.includes("enterprise-http-security-headers") ||
    !productionReadinessSource.includes("Enterprise HTTP security headers and cache policy")
  ) {
    violations.push("production_readiness_gate_missing");
  }

  if (
    !securityBaselineSource.includes("Backend HTTP security headers") ||
    !securityBaselineSource.includes("verify:enterprise-http-security-headers") ||
    !securityBaselineSource.includes("Content-Security-Policy") ||
    !securityBaselineSource.includes("Cache-Control: no-store")
  ) {
    violations.push("security_baseline_doc_missing");
  }

  return {
    apiMissing,
    edgeMissing,
    order,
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

function isFailedAssertion(assertion) {
  return ["failed", "fail"].includes(String(assertion?.status ?? "").toLowerCase());
}

function evaluateVitestJsonReport(report) {
  const testResults = Array.isArray(report?.testResults) ? report.testResults : [];
  const failedAssertions = testResults.flatMap((testFile) =>
    Array.isArray(testFile?.assertionResults)
      ? testFile.assertionResults.filter(isFailedAssertion)
      : []
  );
  const failedTestFiles = testResults.filter((testFile) =>
    ["failed", "fail"].includes(String(testFile?.status ?? "").toLowerCase())
  );
  const totalTests =
    Number.isFinite(Number(report?.numTotalTests)) && Number(report?.numTotalTests) >= 0
      ? Number(report.numTotalTests)
      : testResults.reduce(
          (total, testFile) =>
            total + (Array.isArray(testFile?.assertionResults) ? testFile.assertionResults.length : 0),
          0
        );
  const failedTests =
    Number.isFinite(Number(report?.numFailedTests)) && Number(report?.numFailedTests) >= 0
      ? Number(report.numFailedTests)
      : failedAssertions.length;
  const failedSuites =
    Number.isFinite(Number(report?.numFailedTestSuites)) &&
    Number(report?.numFailedTestSuites) >= 0
      ? Number(report.numFailedTestSuites)
      : failedTestFiles.length;
  const success = report?.success !== false && failedTests === 0 && failedSuites === 0 && totalTests > 0;

  return {
    failedAssertions: failedAssertions.map((assertion) => assertion.fullName ?? assertion.title),
    failedSuites,
    failedTests,
    totalTests,
    valid: success
  };
}

async function runHttpSecurityHeaderBehaviorTests() {
  const args = [
    "run",
    "test:unit",
    "--",
    "--run",
    behaviorTestCommandPath,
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
        stderr: truncateOutput(stderr),
        stdout: truncateOutput(stdout)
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
    exitCode: childResult.exitCode,
    generatedAt: new Date().toISOString(),
    reportPath: behaviorReportPath,
    schema: "digentra-http-security-headers-runtime-behavior-v1",
    stderr: childResult.stderr,
    stdout: childResult.stdout,
    testCommandPath: behaviorTestCommandPath,
    testPath: behaviorTestPath,
    valid: childResult.exitCode === 0
  };

  await fs.writeFile(behaviorReportPath, `${JSON.stringify(behaviorReport, null, 2)}\n`);

  return behaviorReport;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const apiMiddlewarePath = path.join(rootDir, "server", "middleware", "securityHeaders.ts");
  const apiEntryPath = path.join(rootDir, "server", "legacy", "legacyExpressApi.ts");
  const edgeRouterPath = path.join(rootDir, "cloudflare", "edge-router.ts");
  const packagePath = path.join(rootDir, "package.json");
  const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
  const baselinePath = path.join(rootDir, "docs", "enterprise-security-baseline.md");

  const [
    apiMiddlewareSource,
    apiEntrySource,
    edgeRouterSource,
    packageSource,
    productionReadinessSource,
    securityBaselineSource
  ] = await Promise.all([
    readText(apiMiddlewarePath),
    readText(apiEntryPath),
    readText(edgeRouterPath),
    readText(packagePath),
    readText(readinessPath),
    readText(baselinePath)
  ]);

  const results = [];
  const files = [
    ["api-middleware-source", "API security headers middleware exists", apiMiddlewareSource, apiMiddlewarePath],
    ["api-entry-source", "API server entry exists", apiEntrySource, apiEntryPath],
    ["edge-router-source", "Cloudflare edge router exists", edgeRouterSource, edgeRouterPath],
    ["package-json", "package.json exists", packageSource, packagePath],
    ["production-readiness-source", "Production readiness verifier exists", productionReadinessSource, readinessPath],
    ["security-baseline-doc", "Security baseline document exists", securityBaselineSource, baselinePath]
  ];

  for (const [name, title, contents, filePath] of files) {
    pushResult(results, name, title, Boolean(contents), { path: filePath });
  }

  const validation = validateHttpSecurityHeaderSources({
    apiEntrySource: apiEntrySource || "",
    apiMiddlewareSource: apiMiddlewareSource || "",
    edgeRouterSource: edgeRouterSource || "",
    packageJson: packageSource ? JSON.parse(packageSource) : undefined,
    productionReadinessSource: productionReadinessSource || "",
    securityBaselineSource: securityBaselineSource || ""
  });

  pushResult(
    results,
    "api-security-header-policy",
    "API middleware pins no-sniff, frame denial, strict CSP, no-store cache, origin isolation, and production HSTS preload",
    validation.apiMissing.length === 0,
    { missing: validation.apiMissing }
  );
  pushResult(
    results,
    "api-security-header-middleware-order",
    "API security headers run before observability, CORS, body parsing, and enterprise routes",
    validation.order.valid,
    validation.order
  );
  pushResult(
    results,
    "edge-security-header-policy",
    "Cloudflare edge responses preserve or add enterprise security headers and no-store cache policy",
    validation.edgeMissing.length === 0,
    { missing: validation.edgeMissing }
  );
  pushResult(
    results,
    "package-script",
    "package.json exposes verify:enterprise-http-security-headers",
    !validation.violations.includes("package_script_missing"),
    { actualCommand: validation.scriptCommand }
  );
  pushResult(
    results,
    "production-readiness-gate",
    "Production readiness runs the HTTP security headers contract",
    !validation.violations.includes("production_readiness_gate_missing"),
    { path: readinessPath }
  );
  pushResult(
    results,
    "security-baseline-doc",
    "Security baseline documents the HTTP security headers gate",
    !validation.violations.includes("security_baseline_doc_missing"),
    { path: baselinePath }
  );

  const runtimeBehavior = await runHttpSecurityHeaderBehaviorTests();
  pushResult(
    results,
    "runtime-security-header-behavior",
    "Focused runtime tests prove Express and Cloudflare responses emit the required security headers",
    runtimeBehavior.valid,
    runtimeBehavior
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
    runtimeBehavior,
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

export {
  evaluateVitestJsonReport,
  runHttpSecurityHeaderBehaviorTests,
  validateApiMiddlewareOrder,
  validateHttpSecurityHeaderSources
};
