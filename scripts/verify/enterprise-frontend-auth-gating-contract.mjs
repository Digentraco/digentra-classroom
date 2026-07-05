import { spawnSync } from "node:child_process";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  enterpriseRouteGateState,
  isEnterpriseRouteExplicitlyPublic,
  isEnterpriseRouteProtected,
  normalizeEnterpriseRouteName,
  publicEnterpriseRouteNames,
  protectedEnterpriseRouteNames
} from "../../src/features/enterprise/enterpriseRouteGuard.ts";

const rootDir = process.cwd();
const currentEnv = process.argv.includes("--current-env");
const reportPath = path.join(rootDir, "work", "enterprise-frontend-auth-gating-report.json");

const expectedProtectedRoutes = [
  "access-control",
  "admin-center",
  "ai-operations",
  "analytics",
  "approvals",
  "assign-resource",
  "assignments",
  "billing",
  "branding",
  "compliance",
  "data-governance",
  "district-launch",
  "implementation",
  "organizations",
  "preview",
  "reports",
  "roster",
  "school",
  "security",
  "standards",
  "student",
  "templates",
  "workspace"
];

const publicRouteExamples = ["index", "sso-callback", "create"];

const wiringContracts = [
  {
    checks: [
      {
        name: "layout-wraps-stack-with-route-guard",
        tokens: [
          "EnterpriseClerkProvider",
          "<EnterpriseClerkProvider>",
          "EnterpriseRouteGuard",
          "<EnterpriseRouteGuard>",
          "<Stack",
          "sso-callback"
        ]
      }
    ],
    file: "src/app/_layout.tsx",
    title: "Expo root layout route gating"
  },
  {
    checks: [
      {
        name: "expo-clerk-provider-uses-native-token-cache-only",
        tokens: [
          "ClerkProvider",
          "@clerk/expo/token-cache",
          "CLERK_PUBLISHABLE_KEY",
          "Platform.OS === \"web\" ? undefined : tokenCache",
          "publishableKey={CLERK_PUBLISHABLE_KEY}"
        ]
      }
    ],
    file: "src/features/enterprise/EnterpriseClerkProvider.tsx",
    title: "Expo Clerk provider keeps web cookie and native token storage separated"
  },
  {
    checks: [
      {
        name: "route-guard-renders-generic-session-states",
        tokens: [
          "Enterprise Session Required",
          "Verifying Session",
          "Tenant workspace data will load after the signed enterprise session is verified.",
          "Complete SSO before this workspace can render tenant data.",
          "Retry enterprise session verification",
          "Open enterprise SSO handoff",
          "ENTERPRISE_SSO_HANDOFF_URL"
        ]
      }
    ],
    file: "src/components/EnterpriseRouteGuard.tsx",
    title: "Enterprise route guard runtime component wiring"
  },
  {
    checks: [
      {
        name: "production-readiness-frontend-auth-gating",
        tokens: [
          "verify:enterprise-frontend-auth-gating",
          "verify:enterprise-frontend-auth-gating:env",
          "enterprise-frontend-auth-gating",
          "enterprise-frontend-auth-gating-env",
          "Enterprise frontend verified-session route gating"
        ]
      }
    ],
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs static and current-env frontend auth gating"
  },
  {
    checks: [
      {
        name: "workflow-injects-frontend-auth-public-env",
        tokens: [
          "EXPO_PUBLIC_API_BASE_URL: ${{ vars.DIGENTRA_CLASSROOM_API_BASE_URL }}",
          "EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: ${{ vars.DIGENTRA_CLASSROOM_SSO_HANDOFF_URL }}",
          "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: ${{ vars.DIGENTRA_CLASSROOM_CLERK_PUBLISHABLE_KEY }}"
        ]
      }
    ],
    file: ".github/workflows/enterprise-readiness.yml",
    title: "Protected release workflow injects frontend auth public environment"
  },
  {
    checks: [
      {
        name: "baseline-frontend-auth-gating",
        tokens: [
          "npm run verify:enterprise-frontend-auth-gating",
          "npm run verify:enterprise-frontend-auth-gating:env",
          "Frontend verified-session route gating",
          "protected enterprise routes render auth-required state"
        ]
      }
    ],
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records frontend auth gating"
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-frontend-auth-gating",
    "node --import tsx scripts/verify/enterprise-frontend-auth-gating-contract.mjs"
  ],
  [
    "verify:enterprise-frontend-auth-gating:env",
    "node --import tsx scripts/verify/enterprise-frontend-auth-gating-contract.mjs --current-env"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function runVitestBehaviorTests() {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    "src/features/enterprise/enterpriseRouteGuard.test.ts",
    "src/features/enterprise/enterpriseStoreLoadActions.test.ts",
    "src/config/appConfig.test.ts",
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      APP_ENV: "test",
      CI: "true",
      EAS_BUILD_PROFILE: "test",
      EXPO_PUBLIC_APP_ENV: "test",
      EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE:
        "digentra.enterprise.session.development.v1",
      EXPO_PUBLIC_MOBILE_APP_VARIANT: "development",
      MOBILE_RELEASE_CHANNEL: "test",
      NODE_ENV: "test"
    },
    maxBuffer: 1024 * 1024 * 10
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal
  };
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

function redactedUrlEvidence(value) {
  if (!value) {
    return { configured: false };
  }

  try {
    const parsed = new URL(value);
    return {
      configured: true,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      protocol: parsed.protocol
    };
  } catch {
    return {
      configured: true,
      parseable: false
    };
  }
}

function isLocalOrReservedHost(hostname) {
  const normalized = hostname.toLowerCase();

  return (
    ["0.0.0.0", "127.0.0.1", "localhost", "[::1]", "::1"].includes(normalized) ||
    /^127\./u.test(normalized) ||
    /^10\./u.test(normalized) ||
    /^192\.168\./u.test(normalized) ||
    /^172\.(1[6-9]|2\d|3[01])\./u.test(normalized) ||
    /^169\.254\./u.test(normalized) ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".lan") ||
    normalized.endsWith(".example") ||
    normalized.endsWith(".invalid") ||
    normalized.endsWith(".test")
  );
}

function hasNonProductionHostSignal(hostname) {
  return /(^|[.-])(dev|demo|local|preview|sandbox|stage|staging)([.-]|$)/iu.test(hostname);
}

function validateProductionPublicUrl(value) {
  const normalizedValue = value?.trim().replace(/\/$/u, "") || "";

  if (!normalizedValue) {
    return { ok: false, reason: "missing" };
  }

  let parsed;

  try {
    parsed = new URL(normalizedValue);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "non_https", evidence: redactedUrlEvidence(normalizedValue) };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "contains_credentials", evidence: redactedUrlEvidence(normalizedValue) };
  }

  if (parsed.search || parsed.hash) {
    return { ok: false, reason: "contains_query_or_fragment", evidence: redactedUrlEvidence(normalizedValue) };
  }

  if (isLocalOrReservedHost(parsed.hostname) || hasNonProductionHostSignal(parsed.hostname)) {
    return { ok: false, reason: "non_production_origin", evidence: redactedUrlEvidence(normalizedValue) };
  }

  return { ok: true, evidence: redactedUrlEvidence(normalizedValue) };
}

function hasProductionSignal(env) {
  return [
    env.APP_ENV,
    env.EXPO_PUBLIC_APP_ENV,
    env.EAS_BUILD_PROFILE,
    env.MOBILE_RELEASE_CHANNEL,
    env.NODE_ENV
  ]
    .map((value) => value?.trim().toLowerCase())
    .includes("production");
}

function isLiveClerkPublishableKey(value) {
  return /^pk_live_[^\s"']{16,}$/u.test(value?.trim() ?? "");
}

function isSeedIdentity(value, seeds) {
  const normalizedValue = value?.trim().toLowerCase() ?? "";

  return normalizedValue ? seeds.includes(normalizedValue) : false;
}

export function buildRoutePolicyBehaviorResults() {
  const results = [];
  const actualRoutes = [...protectedEnterpriseRouteNames];
  const publicRoutes = [...publicEnterpriseRouteNames];
  const missingProtectedRoutes = expectedProtectedRoutes.filter(
    (routeName) => !isEnterpriseRouteProtected(routeName)
  );
  const unexpectedUnprotectedRoutes = actualRoutes.filter(
    (routeName) => !isEnterpriseRouteProtected(routeName)
  );

  pushResult(
    results,
    "protected-route-list-covers-production-surfaces",
    "Protected route list covers enterprise tenant and admin surfaces",
    missingProtectedRoutes.length === 0 && unexpectedUnprotectedRoutes.length === 0,
    {
      actualRoutes,
      expectedProtectedRoutes,
      missingProtectedRoutes,
      unexpectedUnprotectedRoutes
    }
  );

  const appRouteFiles = fsSync
    .readdirSync(path.join(rootDir, "src", "app"), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".tsx") && entry.name !== "_layout.tsx")
    .map((entry) => entry.name.replace(/\.tsx$/u, ""))
    .sort();
  const unclassifiedAppRoutes = appRouteFiles.filter(
    (routeName) =>
      !isEnterpriseRouteProtected(routeName) && !isEnterpriseRouteExplicitlyPublic(routeName)
  );
  const overlappingRouteClassifications = appRouteFiles.filter(
    (routeName) =>
      isEnterpriseRouteProtected(routeName) && isEnterpriseRouteExplicitlyPublic(routeName)
  );

  pushResult(
    results,
    "app-routes-are-explicitly-protected-or-public",
    "Every Expo route is explicitly classified as protected tenant/admin surface or public handoff/local surface",
    unclassifiedAppRoutes.length === 0 && overlappingRouteClassifications.length === 0,
    {
      appRouteFiles,
      protectedRoutes: actualRoutes,
      publicRoutes,
      overlappingRouteClassifications,
      unclassifiedAppRoutes
    }
  );

  const unverifiedDecisions = actualRoutes.map((routeName) => ({
    routeName,
    state: enterpriseRouteGateState({
      hasHydrated: false,
      isHydrating: false,
      isProductionBuild: true,
      routeName,
      snapshotAuthority: "unverified"
    })
  }));
  pushResult(
    results,
    "protected-production-routes-block-before-hydration",
    "Protected production routes block before verified API/session hydration",
    unverifiedDecisions.every(
      ({ state }) => !state.allowRender && state.reason === "session_checking"
    ),
    { decisions: unverifiedDecisions }
  );

  const failedHydrationDecisions = actualRoutes.map((routeName) => ({
    routeName,
    state: enterpriseRouteGateState({
      error: "Enterprise session is required.",
      hasHydrated: true,
      isHydrating: false,
      isProductionBuild: true,
      routeName,
      snapshotAuthority: "unverified"
    })
  }));
  pushResult(
    results,
    "protected-production-routes-block-after-failed-hydration",
    "Protected production routes render auth-required state after failed hydration",
    failedHydrationDecisions.every(
      ({ state }) => !state.allowRender && state.reason === "auth_required"
    ),
    { decisions: failedHydrationDecisions }
  );

  const verifiedDecisions = actualRoutes.map((routeName) => ({
    routeName,
    state: enterpriseRouteGateState({
      hasHydrated: true,
      isHydrating: false,
      isProductionBuild: true,
      routeName,
      snapshotAuthority: "verified"
    })
  }));
  pushResult(
    results,
    "protected-production-routes-open-only-after-verified-authority",
    "Protected production routes open after verified snapshot authority",
    verifiedDecisions.every(({ state }) => state.allowRender && state.reason === "verified"),
    { decisions: verifiedDecisions }
  );

  const verifiedWithErrorDecisions = actualRoutes.map((routeName) => ({
    routeName,
    state: enterpriseRouteGateState({
      error: "Enterprise session is required.",
      hasHydrated: true,
      isHydrating: false,
      isProductionBuild: true,
      routeName,
      snapshotAuthority: "verified"
    })
  }));
  pushResult(
    results,
    "protected-production-routes-require-error-free-verified-authority",
    "Protected production routes still block if verified authority carries a session error",
    verifiedWithErrorDecisions.every(
      ({ state }) => !state.allowRender && state.reason === "auth_required"
    ),
    { decisions: verifiedWithErrorDecisions }
  );

  const publicRouteDecisions = publicRouteExamples.map((routeName) => ({
    routeName,
    state: enterpriseRouteGateState({
      hasHydrated: false,
      isHydrating: false,
      isProductionBuild: true,
      routeName,
      snapshotAuthority: "unverified"
    })
  }));
  pushResult(
    results,
    "public-and-sso-routes-remain-open",
    "Public, create, and SSO callback routes remain open without tenant data authority",
    publicRouteDecisions.every(
      ({ state }) => state.allowRender && state.reason === "unprotected"
    ),
    { decisions: publicRouteDecisions }
  );

  pushResult(
    results,
    "route-normalization-does-not-trust-empty-segments",
    "Route normalization falls back to public index for empty route segments",
    normalizeEnterpriseRouteName([]) === "index" &&
      normalizeEnterpriseRouteName([""]) === "index" &&
      normalizeEnterpriseRouteName(["workspace"]) === "workspace",
    {
      empty: normalizeEnterpriseRouteName([]),
      blank: normalizeEnterpriseRouteName([""]),
      workspace: normalizeEnterpriseRouteName(["workspace"])
    }
  );

  const nonProductionDecision = enterpriseRouteGateState({
    hasHydrated: false,
    isHydrating: false,
    isProductionBuild: false,
    routeName: "workspace",
    snapshotAuthority: "unverified"
  });
  pushResult(
    results,
    "local-development-keeps-demo-workflows-available",
    "Local development may render protected demo workflows without production auth",
    nonProductionDecision.allowRender && nonProductionDecision.reason === "non_production",
    { decision: nonProductionDecision }
  );

  return results;
}

export function buildCurrentEnvResults(env = process.env) {
  const results = [];
  const apiBaseUrl = validateProductionPublicUrl(env.EXPO_PUBLIC_API_BASE_URL);
  const ssoHandoffUrl = validateProductionPublicUrl(env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL);
  const productionVariant =
    (env.EXPO_PUBLIC_MOBILE_APP_VARIANT?.trim().toLowerCase() || "production") === "production";
  const productionKeychain =
    !env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE?.trim() ||
    env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE?.trim() ===
      "digentra.enterprise.session.production.v1";

  pushResult(
    results,
    "frontend-auth-current-env-production-signal",
    "Current environment is a production frontend auth-gating profile",
    hasProductionSignal(env),
    {
      appEnv: env.APP_ENV || "",
      easBuildProfile: env.EAS_BUILD_PROFILE || "",
      mobileReleaseChannel: env.MOBILE_RELEASE_CHANNEL || "",
      nodeEnv: env.NODE_ENV || ""
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-api-origin",
    "Production frontend API origin is HTTPS, credentialless, and non-local",
    apiBaseUrl.ok,
    apiBaseUrl
  );
  pushResult(
    results,
    "frontend-auth-current-env-sso-handoff-origin",
    "Production frontend SSO handoff origin is HTTPS, credentialless, and non-local",
    ssoHandoffUrl.ok,
    ssoHandoffUrl
  );
  pushResult(
    results,
    "frontend-auth-current-env-clerk-live-publishable-key",
    "Production frontend bundle uses a live Clerk publishable key",
    isLiveClerkPublishableKey(env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY),
    {
      configured: Boolean(env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim()),
      prefix: env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim().slice(0, 8) || ""
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-clerk-provider-enabled",
    "Production frontend bundle must not disable the Clerk provider",
    env.EXPO_PUBLIC_DISABLE_CLERK_PROVIDER !== "true",
    {
      disableFlagConfigured: Boolean(env.EXPO_PUBLIC_DISABLE_CLERK_PROVIDER?.trim())
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-no-seed-actor-id",
    "Production frontend bundle does not expose the seed demo actor id",
    !isSeedIdentity(env.EXPO_PUBLIC_ENTERPRISE_ACTOR_ID, ["user_001"]),
    {
      configured: Boolean(env.EXPO_PUBLIC_ENTERPRISE_ACTOR_ID?.trim())
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-no-seed-tenant-id",
    "Production frontend bundle does not expose the seed demo tenant id",
    !isSeedIdentity(env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID, ["tenant_northview"]),
    {
      configured: Boolean(env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID?.trim())
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-production-mobile-variant",
    "Production frontend/mobile bundle uses the production app variant",
    productionVariant,
    {
      mobileAppVariant: env.EXPO_PUBLIC_MOBILE_APP_VARIANT || ""
    }
  );
  pushResult(
    results,
    "frontend-auth-current-env-production-keychain-service",
    "Production mobile session storage uses the production keychain namespace",
    productionKeychain,
    {
      keychainServiceConfigured: Boolean(
        env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE?.trim()
      )
    }
  );

  return results;
}

async function buildWiringResults() {
  const results = [];

  for (const contract of wiringContracts) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: absolutePath
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  return results;
}

async function buildPackageResults() {
  const results = [];
  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      {
        actualCommand,
        expectedCommand
      }
    );
  }

  return results;
}

export async function buildFrontendAuthGatingContractReport(options = {}) {
  const includeCurrentEnv = options.currentEnv ?? currentEnv;
  const behaviorTestRun = runVitestBehaviorTests();
  const results = [
    ...buildRoutePolicyBehaviorResults(),
    ...(await buildWiringResults()),
    ...(await buildPackageResults()),
    {
      details: behaviorTestRun,
      name: "frontend-auth-gating-behavior-tests",
      status:
        behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error
          ? "passed"
          : "failed",
      title:
        "Frontend auth gating verifier executes route policy, snapshot authority, and production config behavior tests"
    },
    ...(includeCurrentEnv ? buildCurrentEnvResults(options.env ?? process.env) : [])
  ];
  const failed = results.filter((result) => result.status !== "passed");

  return {
    currentEnv: includeCurrentEnv,
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = await buildFrontendAuthGatingContractReport();

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        currentEnv: report.currentEnv,
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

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
