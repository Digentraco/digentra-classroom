import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-web-session-cookie-report.json");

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
      "setEnterpriseSessionTokenCookie(response, auth);",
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
  const checks = [
    checkCookieHelper(sources.cookieHelper, sources.cookieHelperTest),
    checkServerAuthBoundary(sources),
    checkClientRuntimeBoundary(sources.runtime, sources.runtimeTest),
    checkWiring(sources)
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

await main();
