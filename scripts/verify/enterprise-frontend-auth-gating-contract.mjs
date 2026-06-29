import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-frontend-auth-gating-report.json");

const sourceContracts = [
  {
    checks: [
      {
        name: "protected-enterprise-routes",
        tokens: [
          "protectedEnterpriseRouteNames",
          "\"workspace\"",
          "\"admin-center\"",
          "\"access-control\"",
          "\"ai-operations\"",
          "\"security\"",
          "\"preview\"",
          "\"assign-resource\"",
          "isEnterpriseRouteProtected"
        ]
      },
      {
        name: "production-route-gate-state",
        tokens: [
          "enterpriseRouteGateState",
          "snapshotAuthority === \"verified\"",
          "reason: \"session_checking\"",
          "reason: \"auth_required\"",
          "reason: \"verified\""
        ]
      }
    ],
    file: "src/features/enterprise/enterpriseRouteGuard.ts",
    title: "Enterprise route guard policy"
  },
  {
    checks: [
      {
        name: "layout-wraps-stack-with-route-guard",
        tokens: [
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
        name: "route-guard-renders-auth-required-state",
        tokens: [
          "useSegments",
          "IS_ENTERPRISE_PRODUCTION_BUILD",
          "Enterprise Session Required",
          "Verifying Session",
          "ENTERPRISE_SSO_HANDOFF_URL",
          "void hydrate()"
        ]
      }
    ],
    file: "src/components/EnterpriseRouteGuard.tsx",
    title: "Enterprise route guard runtime component"
  },
  {
    checks: [
      {
        name: "store-tracks-snapshot-authority",
        tokens: [
          "snapshotAuthority: EnterpriseSnapshotAuthority",
          "snapshotAuthority: \"unverified\""
        ]
      }
    ],
    file: "src/features/enterprise/enterpriseStore.ts",
    title: "Enterprise store snapshot authority"
  },
  {
    checks: [
      {
        name: "hydration-promotes-verified-authority-only-after-snapshot-fetch",
        tokens: [
          "const snapshot = await fetchEnterpriseSnapshot()",
          "snapshotAuthority: \"verified\"",
          "snapshotAuthority: \"unverified\""
        ]
      }
    ],
    file: "src/features/enterprise/enterpriseStoreLoadActions.ts",
    title: "Enterprise hydration authority transition"
  },
  {
    checks: [
      {
        name: "route-guard-negative-tests",
        tokens: [
          "blocks protected production routes before verified hydration",
          "blocks protected production routes after failed hydration",
          "allows protected production routes only after verified snapshot authority",
          "keeps local development routes available"
        ]
      }
    ],
    file: "src/features/enterprise/enterpriseRouteGuard.test.ts",
    title: "Enterprise route guard behavior tests"
  },
  {
    checks: [
      {
        name: "production-readiness-frontend-auth-gating",
        tokens: [
          "verify:enterprise-frontend-auth-gating",
          "enterprise-frontend-auth-gating",
          "Enterprise frontend verified-session route gating"
        ]
      }
    ],
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs frontend auth gating"
  },
  {
    checks: [
      {
        name: "baseline-frontend-auth-gating",
        tokens: [
          "npm run verify:enterprise-frontend-auth-gating",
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
    "node scripts/verify/enterprise-frontend-auth-gating-contract.mjs"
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
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const behaviorTestRun = runVitestBehaviorTests();

  for (const contract of sourceContracts) {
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

  pushResult(
    results,
    "frontend-auth-gating-behavior-tests",
    "Frontend auth gating verifier executes production route guard negative behavior tests",
    behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error,
    behaviorTestRun
  );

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

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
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

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
