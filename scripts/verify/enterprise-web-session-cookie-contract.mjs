import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-web-session-cookie-report.json");

const webSessionCookieBehaviorTestFiles = [
  "server/enterprise/enterpriseSessionCookies.test.ts",
  "server/enterprise/enterpriseWebSessionCookieContract.test.ts",
  "server/api/enterpriseIdentityAccessRoutes.test.ts",
  "server/api/enterpriseIdentityAccessRoutes.supertest.test.ts",
  "server/enterprise/authorization.test.ts",
  "src/features/enterprise/enterpriseApiRuntime.test.ts"
];

const files = {
  authorization: "server/enterprise/authorization.ts",
  authorizationTest: "server/enterprise/authorization.test.ts",
  cookieHelper: "server/enterprise/enterpriseSessionCookies.ts",
  cookieHelperTest: "server/enterprise/enterpriseSessionCookies.test.ts",
  identityRoutes: "server/api/enterpriseIdentityAccessRoutes.ts",
  identityRoutesTest: "server/api/enterpriseIdentityAccessRoutes.test.ts",
  packageJson: "package.json",
  productionReadiness: "scripts/verify/enterprise-production-readiness.mjs",
  runtime: "src/features/enterprise/enterpriseApiRuntime.ts",
  runtimeTest: "src/features/enterprise/enterpriseApiRuntime.test.ts",
  securityBaseline: "docs/enterprise-security-baseline.md",
  authorizationDocs: "docs/enterprise-authorization.md",
  supertest: "server/api/enterpriseIdentityAccessRoutes.supertest.test.ts"
};

function result(name, status, details = {}) {
  return {
    details,
    name,
    status
  };
}

function passed(name, details = {}) {
  return result(name, "passed", details);
}

function failed(name, details = {}) {
  return result(name, "failed", details);
}

function missingFragments(source, fragments) {
  return fragments.filter((fragment) => !source.includes(fragment));
}

function outputTail(output, maxLines = 80) {
  if (!output) {
    return "";
  }

  return output
    .split(/\r?\n/)
    .slice(-maxLines)
    .join("\n")
    .trim();
}

function redactProcessOutput(output) {
  return output
    .replace(
      /(authorization|cookie|set-cookie|csrf|xsrf|session|token|secret)[:=]\s*[^\s,'"<>]+/gi,
      "$1=[REDACTED]"
    )
    .replace(/bearer\s+[a-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/__Host-digentra-enterprise-session-token=[^;\s,'"<>]+/gi, "__Host-digentra-enterprise-session-token=[REDACTED]")
    .replace(/sk-[a-z0-9_-]+/gi, "sk-[REDACTED]");
}

function fileBackedBehaviorEnv() {
  return {
    ...process.env,
    ENTERPRISE_STATE_BACKEND: "file",
    NODE_ENV: "test",
    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "false"
  };
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=verbose"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: fileBackedBehaviorEnv(),
    maxBuffer: 1024 * 1024 * 8
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: `${command} ${args.join(" ")}`,
    durationMs: Date.now() - startedAt,
    error: result.error ? result.error.message : null,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
  };
}

async function readProjectFile(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

async function readSources() {
  return Object.fromEntries(
    await Promise.all(
      Object.entries(files).map(async ([key, relativePath]) => [
        key,
        await readProjectFile(relativePath)
      ])
    )
  );
}

function isApprovedSessionAuthArgument(node) {
  return (
    ts.isIdentifier(node) && node.text === "auth"
  ) || (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "result" &&
    node.name.text === "auth"
  );
}

export function countEnterpriseAuthResponseProjections(source) {
  const sourceFile = ts.createSourceFile(
    "enterpriseIdentityAccessRoutes.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  let count = 0;

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "enterpriseAuthResponseForClient" &&
      node.arguments.length === 3 &&
      ts.isIdentifier(node.arguments[0]) &&
      node.arguments[0].text === "request" &&
      ts.isIdentifier(node.arguments[1]) &&
      node.arguments[1].text === "response" &&
      isApprovedSessionAuthArgument(node.arguments[2])
    ) {
      count += 1;
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return count;
}

function checkCookieHelper(source, testSource) {
  const missing = [
    ...missingFragments(source, [
      "__Host-digentra-enterprise-session-token",
      "HttpOnly",
      "Secure",
      "SameSite=Strict",
      "Path=/",
      "Max-Age=",
      "enterpriseSessionTokenFromCookie",
      "clearEnterpriseSessionTokenCookie"
    ]),
    ...missingFragments(testSource, [
      "sets HttpOnly Secure SameSite enterprise session cookies without a Domain",
      "parses encoded session proofs from the cookie header",
      "clears the enterprise session token cookie with the same hardened attributes",
      "not.toMatch(/;\\s*Domain=/i)"
    ]).map((fragment) => `test:${fragment}`)
  ];

  if (source.includes("Domain=")) {
    missing.push("must-not-set-cookie-domain");
  }

  return missing.length
    ? failed("web-session-cookie-helper", { missing })
    : passed("web-session-cookie-helper", {
        cookie: "__Host-digentra-enterprise-session-token"
      });
}

function checkServerAuthBoundary(sources) {
  const missing = [
    ...missingFragments(sources.identityRoutes, [
      "function enterpriseAuthResponseForClient(",
      "enterpriseSessionCredentialCustodyForClient(request)",
      'if (custody === "browser-cookie")',
      "setEnterpriseSessionTokenCookie(",
      "enterpriseSessionResponseForClient(",
      "sanitizeEnterpriseAuthResultSecrets(auth)",
      "acceptEnterpriseInvitation",
      "createEnterpriseDemoSession",
      "createEnterpriseSsoSession"
    ]).map((fragment) => `identity-routes:${fragment}`),
    ...missingFragments(sources.authorization, [
      "enterpriseSessionTokenFromCookie(request)",
      "x-digentra-session-token",
      "authorization"
    ]).map((fragment) => `authorization:${fragment}`),
    ...missingFragments(sources.authorizationTest, [
      "accepts HttpOnly cookie session proofs when header tokens are absent"
    ]).map((fragment) => `authorization-test:${fragment}`),
    ...missingFragments(sources.identityRoutesTest, [
      "sets an HttpOnly secure enterprise session cookie on SSO session creation"
    ]).map((fragment) => `identity-routes-test:${fragment}`),
    ...missingFragments(sources.supertest, [
      "response.headers[\"set-cookie\"]",
      "HttpOnly",
      "SameSite=Strict"
    ]).map((fragment) => `supertest:${fragment}`)
  ];
  const routeProjectionCount = countEnterpriseAuthResponseProjections(sources.identityRoutes);

  if (routeProjectionCount !== 3) {
    missing.push(`identity-routes:session-response-route-count:${routeProjectionCount}`);
  }

  return missing.length
    ? failed("web-session-cookie-server-boundary", { missing })
    : passed("web-session-cookie-server-boundary");
}

function checkClientRuntimeBoundary(source, testSource) {
  const missing = [
    ...missingFragments(source, [
      "credentials: init?.credentials ?? \"include\"",
      "function shouldSendSessionTokenHeader",
      "return !isBrowserRuntime();",
      "sessionTokenHeader && shouldSendSessionTokenHeader()"
    ]),
    ...missingFragments(testSource, [
      "does not persist bearer session tokens in browser localStorage",
      "request.credentials === \"include\"",
      "keeps runtime sessions in memory when native storage is unavailable"
    ]).map((fragment) => `test:${fragment}`)
  ];

  return missing.length
    ? failed("web-session-cookie-client-runtime", { missing })
    : passed("web-session-cookie-client-runtime");
}

function checkWiring(sources) {
  const packageJson = JSON.parse(sources.packageJson);
  const missing = [];

  if (packageJson.scripts?.["verify:enterprise-web-session-cookie"] !==
    "node scripts/verify/enterprise-web-session-cookie-contract.mjs") {
    missing.push("package.json scripts.verify:enterprise-web-session-cookie");
  }

  missing.push(
    ...missingFragments(sources.productionReadiness, [
      "verify:enterprise-web-session-cookie",
      "enterprise-web-session-cookie"
    ]).map((fragment) => `production-readiness:${fragment}`),
    ...missingFragments(sources.securityBaseline, [
      "Web HttpOnly session cookie boundary",
      "HttpOnly",
      "SameSite=Strict"
    ]).map((fragment) => `security-baseline:${fragment}`),
    ...missingFragments(sources.authorizationDocs, [
      "HttpOnly",
      "SameSite=Strict",
      "__Host-digentra-enterprise-session-token",
      "verify:enterprise-web-session-cookie"
    ]).map((fragment) => `authorization-docs:${fragment}`)
  );

  return missing.length
    ? failed("web-session-cookie-wiring", { missing })
    : passed("web-session-cookie-wiring");
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const sources = await readSources();
  const webSessionCookieBehaviorTestRun = runVitestBehaviorTests(webSessionCookieBehaviorTestFiles);
  const checks = [
    checkCookieHelper(sources.cookieHelper, sources.cookieHelperTest),
    checkServerAuthBoundary(sources),
    checkClientRuntimeBoundary(sources.runtime, sources.runtimeTest),
    checkWiring(sources),
    webSessionCookieBehaviorTestRun.exitCode === 0 &&
    !webSessionCookieBehaviorTestRun.signal &&
    !webSessionCookieBehaviorTestRun.error
      ? passed("web-session-cookie-behavior-tests", {
          ...webSessionCookieBehaviorTestRun,
          scope: "runtime cookie, SSO route, HTTP header, authorization, and client session behavior"
        })
      : failed("web-session-cookie-behavior-tests", webSessionCookieBehaviorTestRun)
  ];
  const report = {
    generatedAt: new Date().toISOString(),
    ok: checks.every((check) => check.status === "passed"),
    reportPath,
    results: checks,
    summary: {
      failed: checks.filter((check) => check.status !== "passed").length,
      passed: checks.filter((check) => check.status === "passed").length,
      total: checks.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
