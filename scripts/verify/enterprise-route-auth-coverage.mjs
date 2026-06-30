import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-route-auth-coverage-report.json");
const behaviorReportPath = path.join(rootDir, "work", "enterprise-route-auth-boundary-report.json");
const boundarySmokeScript = "smoke:enterprise-route-auth-boundary";
const routePathPattern =
  /app\.(get|post|patch|put|delete)\(\s*(["'`])([^"'`]+)\2\s*,/g;
const protectedApiPrefixes = ["/api/enterprise", "/api/generate-resource"];
const seedIdentityFallbackPattern =
  /(?:\?\?|\|\|)\s*(["'`])(tenant_northview|user_001)\1/g;
const contextualAuthRoutes = new Set([
  "POST /api/enterprise/auth/accept-invitation",
  "POST /api/enterprise/auth/demo-session",
  "POST /api/enterprise/auth/sso-session"
]);
const requiredBoundaryStatuses = {
  conflictingActor: 401,
  invalidProof: 401,
  missingProof: 401,
  mutationNoSession: 401,
  resourceNoSession: 401,
  signedProof: 200,
  snapshotNoSession: 401,
  webhookMissingTenant: 400
};

function lineNumberForOffset(text, offset) {
  return text.slice(0, offset).split("\n").length;
}

function isProtectedApiRoute(routePath) {
  return protectedApiPrefixes.some((prefix) => routePath.startsWith(prefix));
}

async function enterpriseRouteFiles(rootDir) {
  const apiDir = path.join(rootDir, "server/api");
  const fileNames = await fs.readdir(apiDir);

  return fileNames
    .filter((fileName) =>
      fileName === "resourceGenerationRoutes.ts" ||
      /^enterprise.*Routes\.ts$/.test(fileName)
    )
    .sort()
    .map((fileName) => path.join(apiDir, fileName));
}

function extractRoutes(filePath, text) {
  const matches = [...text.matchAll(routePathPattern)];

  return matches
    .map((match, index) => {
      const method = match[1].toUpperCase();
      const routePath = match[3];

      return {
        block: text.slice(match.index, matches[index + 1]?.index ?? text.length),
        file: path.relative(process.cwd(), filePath),
        line: lineNumberForOffset(text, match.index),
        method,
        path: routePath,
        route: `${method} ${routePath}`
      };
    })
    .filter((route) => isProtectedApiRoute(route.path));
}

function permissionNames(block) {
  const singlePermissions = [
    ...block.matchAll(/getEnterpriseActorWithPermission\([\s\S]*?["'`]([^"'`]+)["'`]\s*\)/g)
  ].map((match) => match[1]);
  const anyPermissionLists = [
    ...block.matchAll(/getEnterpriseActorWithAnyPermission\([\s\S]*?\[([\s\S]*?)\]\s*\)/g)
  ].flatMap((match) => [...match[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((item) => item[1]));

  return Array.from(new Set([...singlePermissions, ...anyPermissionLists])).sort();
}

function routeCoverage(route) {
  const permissions = permissionNames(route.block);
  const hasPermissionGate = permissions.length > 0;
  const hasRoleGate = /getAuthorizedEnterpriseActor\(/.test(route.block);
  const hasRequestContext = /getEnterpriseRequestContext\(/.test(route.block);
  const hasSignedWebhookGate =
    (
      route.path.includes("/api/enterprise/security/idp-directory-sync/webhook/") &&
      /runIdentityProviderDirectoryWebhook\(/.test(route.block) &&
      /x-digentra-idp-signature/.test(route.block) &&
      /x-digentra-idp-timestamp/.test(route.block)
    ) ||
    (
      route.path === "/api/enterprise/ai/webhooks/fal" &&
      /verifyAiWebhookSignature\(/.test(route.block) &&
      /processFalAiWebhook\(/.test(route.block) &&
      /x-digentra-ai-signature/.test(route.block) &&
      /x-digentra-ai-timestamp/.test(route.block)
    );
  const hasContextualAuthGate =
    contextualAuthRoutes.has(route.route) && hasRequestContext;
  const hasSeedIdentityFallback = seedIdentityFallbackPattern.test(route.block);
  seedIdentityFallbackPattern.lastIndex = 0;
  const hasRequiredFalWebhookTenantScope =
    route.path !== "/api/enterprise/ai/webhooks/fal" ||
    /requiredHeader\([\s\S]*x-digentra-tenant-id/.test(route.block);
  const coverage = hasPermissionGate
    ? "permission"
    : hasSignedWebhookGate
      ? "signed_webhook"
      : hasContextualAuthGate
        ? "auth_context"
        : hasRoleGate
          ? "role_only"
          : hasRequestContext
            ? "context_only"
            : "missing";

  return {
    ...route,
    coverage,
    hasRequiredFalWebhookTenantScope,
    hasSeedIdentityFallback,
    permissions
  };
}

function routeViolations(routes) {
  if (routes.length === 0) {
    return [
      {
        file: "server/api",
        line: 0,
        message: "No protected enterprise API routes were discovered.",
        route: "DISCOVERY"
      }
    ];
  }

  return routes.flatMap((route) => {
    if (route.coverage === "missing") {
      return [
        {
          file: route.file,
          line: route.line,
          message: "Enterprise API route has no permission, auth context, or signed webhook gate.",
          route: route.route
        }
      ];
    }

    if (route.coverage === "role_only") {
      return [
        {
          file: route.file,
          line: route.line,
          message: "Enterprise API route uses role-only authorization; require an explicit permission gate.",
          route: route.route
        }
      ];
    }

    if (route.coverage === "context_only") {
      return [
        {
          file: route.file,
          line: route.line,
          message: "Enterprise API route is context-only but is not an approved auth bootstrap route.",
          route: route.route
        }
      ];
    }

    if (route.hasSeedIdentityFallback) {
      return [
        {
          file: route.file,
          line: route.line,
          message: "Enterprise API route must not fall back to seed tenant or actor identifiers.",
          route: route.route
        }
      ];
    }

    if (!route.hasRequiredFalWebhookTenantScope) {
      return [
        {
          file: route.file,
          line: route.line,
          message: "Signed fal AI webhook route must require an explicit tenant header.",
          route: route.route
        }
      ];
    }

    return [];
  });
}

export async function analyzeEnterpriseRouteAuthCoverage(rootDir = process.cwd()) {
  const files = await enterpriseRouteFiles(rootDir);
  const routes = [];

  for (const filePath of files) {
    const text = await fs.readFile(filePath, "utf8");
    routes.push(...extractRoutes(filePath, text).map(routeCoverage));
  }

  const violations = routeViolations(routes);

  return {
    ok: violations.length === 0,
    protectedRouteCount: routes.length,
    routeCoverage: {
      authContext: routes.filter((route) => route.coverage === "auth_context").length,
      permission: routes.filter((route) => route.coverage === "permission").length,
      signedWebhook: routes.filter((route) => route.coverage === "signed_webhook").length
    },
    routes: routes.map(({ block, ...route }) => route),
    violations
  };
}

export function assertEnterpriseRouteAuthCoverage(analysis) {
  if (analysis.ok) {
    return;
  }

  throw new Error(
    `Enterprise route auth coverage failed:\n${analysis.violations
      .map((violation) => `${violation.file}:${violation.line} ${violation.route} - ${violation.message}`)
      .join("\n")}`
  );
}

function truncateOutput(value, maxLength = 8000) {
  if (typeof value !== "string") {
    return "";
  }

  return value.length > maxLength ? `${value.slice(0, maxLength)}...<truncated>` : value;
}

function redactRouteAuthOutput(value) {
  return truncateOutput(value)
    .replace(/session_[A-Za-z0-9_:-]+/g, "session_[redacted]")
    .replace(/\bdst1\.[A-Za-z0-9._~+/=-]+\.[A-Za-z0-9._~+/=-]+\b/g, "dst1.[redacted]");
}

function parseJsonFromOutput(output) {
  const start = output.indexOf("{");
  const end = output.lastIndexOf("}");

  if (start < 0 || end < start) {
    throw new Error("Route auth boundary smoke did not emit a JSON result.");
  }

  return JSON.parse(output.slice(start, end + 1));
}

function summarizeBoundarySmokeResult(parsed) {
  const checks = parsed?.checks && typeof parsed.checks === "object" ? parsed.checks : {};
  const statusChecks = Object.fromEntries(
    Object.keys(requiredBoundaryStatuses).map((name) => [name, checks[name]])
  );

  return {
    ok: parsed?.ok === true,
    checks: statusChecks,
    sessionIdPresent: typeof checks.sessionId === "string" && checks.sessionId.length > 0
  };
}

export function assertEnterpriseRouteAuthBoundaryBehavior(summary) {
  const violations = [];

  if (summary?.ok !== true) {
    violations.push("route_auth_boundary_smoke_not_ok");
  }

  if (summary?.sessionIdPresent !== true) {
    violations.push("route_auth_boundary_session_id_missing");
  }

  for (const [name, expectedStatus] of Object.entries(requiredBoundaryStatuses)) {
    if (summary?.checks?.[name] !== expectedStatus) {
      violations.push(`route_auth_boundary_${name}_expected_${expectedStatus}`);
    }
  }

  if (violations.length > 0) {
    throw new Error(`Enterprise route auth boundary behavior failed: ${violations.join(", ")}`);
  }
}

async function runEnterpriseRouteAuthBoundaryBehavior() {
  const args = ["run", boundarySmokeScript];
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
        stderr: redactRouteAuthOutput(stderr),
        stdout: redactRouteAuthOutput(stdout)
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

  let summary;
  let validationError;

  try {
    summary = summarizeBoundarySmokeResult(parseJsonFromOutput(childResult.stdout));
    assertEnterpriseRouteAuthBoundaryBehavior(summary);
  } catch (error) {
    validationError = error.message;
  }

  const behaviorReport = {
    command: ["npm", ...args].join(" "),
    error: childResult.error,
    exitCode: childResult.exitCode,
    generatedAt: new Date().toISOString(),
    reportPath: behaviorReportPath,
    schema: "digentra-enterprise-route-auth-boundary-behavior-v1",
    signal: childResult.signal,
    smokeSummary: summary,
    stderr: childResult.stderr,
    stdout: childResult.stdout,
    valid: childResult.exitCode === 0 && !childResult.signal && !childResult.error && !validationError,
    validationError
  };

  await fs.writeFile(behaviorReportPath, `${JSON.stringify(behaviorReport, null, 2)}\n`, "utf8");

  return behaviorReport;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const analysis = await analyzeEnterpriseRouteAuthCoverage();
  const behaviorReport = await runEnterpriseRouteAuthBoundaryBehavior();
  const ok = analysis.ok && behaviorReport.valid;
  const output = {
    ok,
    protectedRouteCount: analysis.protectedRouteCount,
    routeAuthBoundary: {
      command: behaviorReport.command,
      reportPath: behaviorReportPath,
      smokeSummary: behaviorReport.smokeSummary,
      valid: behaviorReport.valid,
      validationError: behaviorReport.validationError
    },
    routeCoverage: analysis.routeCoverage,
    violations: [
      ...analysis.violations,
      ...(behaviorReport.valid
        ? []
        : [
            {
              file: path.relative(rootDir, behaviorReportPath),
              line: 0,
              message:
                behaviorReport.validationError ??
                behaviorReport.error ??
                "Enterprise route auth boundary smoke failed.",
              route: "RUNTIME_BOUNDARY"
            }
          ])
    ]
  };

  await fs.writeFile(reportPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");

  console.log(JSON.stringify(output, null, 2));

  if (!ok) {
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
