import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-distributed-rate-limit-report.json");

export const distributedRateLimitContractFiles = {
  databaseCompletion: "scripts/verify/enterprise-database-completion-contract.mjs",
  deploymentDoc: "docs/enterprise-deployment.md",
  gapReport: "docs/enterprise-production-readiness-gap-report.md",
  ledger: "docs/enterprise-hardening-ledger.md",
  migration: "server/db/migrations/105_enterprise_distributed_rate_limit_counters.sql",
  packageJson: "package.json",
  productionConfig: "scripts/verify/enterprise-production-config-contract.mjs",
  rateLimit: "server/middleware/rateLimit.ts",
  rateLimitTest: "server/middleware/rateLimit.test.ts",
  runtimeConfig: "server/config/runtimeConfig.ts",
  runtimeConfigTest: "server/config/runtimeConfig.test.ts",
  securityBaseline: "docs/enterprise-security-baseline.md"
};

export const distributedRateLimitBehaviorTestFiles = [
  "server/middleware/rateLimit.test.ts",
  "server/config/runtimeConfig.test.ts",
  "server/enterprise/enterpriseSessionTokens.test.ts"
];

function pushResult(results, name, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed"
  });
}

async function read(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

function hasAll(source, tokens) {
  return tokens.filter((token) => !source.includes(token));
}

export function runDistributedRateLimitBehaviorTests(
  testFiles = distributedRateLimitBehaviorTestFiles
) {
  return spawnSync(
    "npm",
    [
      "exec",
      "--",
      "vitest",
      "run",
      ...testFiles,
      "--reporter=dot"
    ],
    {
      cwd: rootDir,
      encoding: "utf8",
      env: {
        ...process.env,
        ENTERPRISE_STATE_BACKEND: "file"
      },
      timeout: 120_000
    }
  );
}

export async function evaluateDistributedRateLimitContract(options = {}) {
  const results = [];
  const runBehaviorTests =
    options.runBehaviorTests ?? runDistributedRateLimitBehaviorTests;
  const sources = Object.fromEntries(
    await Promise.all(
      Object.entries(distributedRateLimitContractFiles).map(async ([key, relativePath]) => {
        const contents = await read(relativePath).catch(() => "");
        pushResult(results, `${relativePath}:exists`, Boolean(contents), { path: relativePath });
        return [key, contents];
      })
    )
  );

  const packageJson = JSON.parse(sources.packageJson || "{}");
  pushResult(
    results,
    "package-script-verify:enterprise-distributed-rate-limit",
    packageJson.scripts?.["verify:enterprise-distributed-rate-limit"] ===
      "node scripts/verify/enterprise-distributed-rate-limit-contract.mjs",
    {
      script: packageJson.scripts?.["verify:enterprise-distributed-rate-limit"]
    }
  );

  const rateLimitMissing = hasAll(sources.rateLimit, [
    "createPostgresRateLimitStore",
    "createMemoryRateLimitStore",
    "verifiedEnterpriseSessionTokenPayload",
    "enterpriseSessionTokenFromCookie",
    "scopeKey: `tenant:${tenantRef ?? \"unscoped\"}:actor:${actorRef}:route:${routeClass}`",
    "scopeKey: `network:${networkPeer}:route:${routeClass}`",
    "scopeKeyPreview: `network:sha256:${hashedPreview(networkPeer)}:route:${routeClass}`",
    "ON CONFLICT (scope_key_hash, window_start_at)",
    "blocked_count = enterprise_rate_limit_counters.blocked_count",
    "X-RateLimit-Store",
    "rate_limit_unavailable"
  ]);
  pushResult(results, "rate-limit-shared-store-source-contract", rateLimitMissing.length === 0, {
    missing: rateLimitMissing
  });

  const runtimeMissing = hasAll(sources.runtimeConfig, [
    "RATE_LIMIT_STORE?: string;",
    "rateLimitStore: \"memory\" | \"postgres\";",
    "parseRateLimitStore",
    "RATE_LIMIT_STORE is required in production.",
    "RATE_LIMIT_STORE must be postgres in production."
  ]);
  pushResult(results, "runtime-config-postgres-rate-limit-required", runtimeMissing.length === 0, {
    missing: runtimeMissing
  });

  const migrationMissing = hasAll(sources.migration, [
    "CREATE TABLE enterprise_rate_limit_counters",
    "scope_key_hash ~ '^sha256:[0-9a-f]{64}$'",
    "identity_kind IN ('network', 'signed-session')",
    "enterprise_rate_limit_counters_scope_window_unique",
    "enterprise_rate_limit_counters_actor_window_idx",
    "enterprise_rate_limit_counters_blocked_count_check"
  ]);
  pushResult(results, "postgres-rate-limit-counter-migration", migrationMissing.length === 0, {
    missing: migrationMissing
  });

  pushResult(
    results,
    "distributed-rate-limit-behavior-test-files",
    distributedRateLimitBehaviorTestFiles.includes("server/middleware/rateLimit.test.ts") &&
      distributedRateLimitBehaviorTestFiles.includes("server/config/runtimeConfig.test.ts") &&
      distributedRateLimitBehaviorTestFiles.includes(
        "server/enterprise/enterpriseSessionTokens.test.ts"
      ),
    {
      testFiles: distributedRateLimitBehaviorTestFiles
    }
  );

  const productionConfigMissing = hasAll(sources.productionConfig, [
    "\"RATE_LIMIT_STORE\"",
    "createPostgresRateLimitStore",
    "ON CONFLICT (scope_key_hash, window_start_at)",
    "uses signed enterprise session proofs for tenant actor route quotas"
  ]);
  pushResult(
    results,
    "production-config-pins-distributed-rate-limit",
    productionConfigMissing.length === 0,
    {
      missing: productionConfigMissing
    }
  );

  const databaseCompletionMissing = hasAll(sources.databaseCompletion, [
    "105_enterprise_distributed_rate_limit_counters.sql",
    "database-completion-enterprise-distributed-rate-limit",
    "verify:enterprise-distributed-rate-limit"
  ]);
  pushResult(
    results,
    "database-completion-runs-distributed-rate-limit",
    databaseCompletionMissing.length === 0,
    {
      missing: databaseCompletionMissing
    }
  );

  const documentationMissing = hasAll(
    [
      sources.gapReport,
      sources.ledger,
      sources.securityBaseline,
      sources.deploymentDoc
    ].join("\n"),
    [
      "P1-04",
      "distributed PostgreSQL rate-limit counters",
      "RATE_LIMIT_STORE=postgres",
      "verify:enterprise-distributed-rate-limit"
    ]
  );
  pushResult(results, "distributed-rate-limit-documented", documentationMissing.length === 0, {
    missing: documentationMissing
  });

  const behavior = runBehaviorTests(distributedRateLimitBehaviorTestFiles);
  pushResult(
    results,
    "distributed-rate-limit-behavior-tests",
    behavior.status === 0 && !behavior.error && !behavior.signal,
    {
      exitCode: behavior.status,
      signal: behavior.signal,
      stderrTail: behavior.stderr?.slice(-4000),
      stdoutTail: behavior.stdout?.slice(-4000)
    }
  );

  const report = {
    ok: results.every((result) => result.status === "passed"),
    reportPath,
    summary: {
      failed: results.filter((result) => result.status !== "passed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    },
    results
  };

  if (options.writeReport !== false) {
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  evaluateDistributedRateLimitContract()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));

      if (!report.ok) {
        process.exitCode = 1;
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
