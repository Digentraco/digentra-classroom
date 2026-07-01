import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-ai-eval-failover-report.json");
const aiEvalFailoverBehaviorTestFiles = [
  "server/ai/aiEvaluationRegression.test.ts",
  "server/ai/aiJobPipeline.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "server/enterprise/enterpriseIncidentRunbook.test.ts"
];

const sourceContracts = [
  {
    file: "server/ai/aiEvaluationRegression.ts",
    title: "AI evaluation regression harness is deterministic",
    checks: [
      {
        name: "ai-evaluation-regression-cases",
        tokens: [
          "buildEnterpriseAiEvaluationRegressionReport",
          "ai-eval-ledger-present",
          "ai-eval-policy-metadata",
          "ai-eval-no-blocked-high-risk",
          "ai-eval-no-demo-provider",
          "ai-eval-teacher-review-boundary"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.ts",
    title: "AI job pipeline applies bounded provider failover",
    checks: [
      {
        name: "provider-failover-policy",
        tokens: [
          "AI_PROVIDER_FAILOVER_ENABLED",
          "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
          "buildAiProviderFailoverChain",
          "explicitProviderRequested",
          "rawWithFailoverMetadata",
          "markAiGenerationJobFailed(job.id, error,"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.ts",
    title: "AI job repository reassigns provider and budget ledger after failover",
    checks: [
      {
        name: "repository-provider-ledger-reassignment",
        tokens: [
          "provider_key = $5",
          "provider_key = $7",
          "providerFailoverBudgetReassignedAt",
          "providerFailoverBudgetCompletedAt",
          "submittedProviderKey",
          "completedProviderKey"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/types.ts",
    title: "AI provider adapters declare modality support",
    checks: [
      {
        name: "provider-supported-modalities-contract",
        tokens: [
          "supportedModalities?: AiModality[]"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/providerRegistry.ts",
    title: "AI provider registry uses configured provider order",
    checks: [
      {
        name: "provider-registry-ordered-list",
        tokens: [
          "parseProviderOrder()",
          "orderedProviders",
          "return orderedProviders();"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "Enterprise AI API exposes evaluation regression report",
    checks: [
      {
        name: "route-ai-evaluation-regressions",
        tokens: [
          "\"/api/enterprise/ai/evaluation-regressions\"",
          "buildEnterpriseAiEvaluationRegressionReport",
          "getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, \"security.manage\")"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseAiJobs.ts",
    title: "Shared web and mobile types include regression and failover contracts",
    checks: [
      {
        name: "shared-regression-failover-types",
        tokens: [
          "EnterpriseAiEvaluationRegressionReport",
          "EnterpriseAiEvaluationRegressionCase",
          "EnterpriseAiProviderFailoverAttempt",
          "EnterpriseAiProviderFailoverReport"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAiJobs.ts",
    title: "Web and mobile API client can read evaluation regression report",
    checks: [
      {
        name: "client-ai-evaluation-regressions",
        tokens: [
          "getEnterpriseAiEvaluationRegressionReport",
          "/api/enterprise/ai/evaluation-regressions",
          "parseEnterpriseResponse<EnterpriseAiEvaluationRegressionReport>(response, \"report\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentRunbook.ts",
    title: "AI safety incidents include provider and regression playbook steps",
    checks: [
      {
        name: "ai-incident-runbook-steps",
        tokens: [
          "category?: EnterpriseIncident[\"category\"]",
          "input.category !== \"ai_safety\"",
          "Freeze risky model policy and capture provider observability",
          "Run AI evaluation regression harness and attach failing cases",
          "Apply provider failover, model rollback, or credential disablement"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiEvaluationRegression.test.ts",
    title: "AI evaluation regression harness is unit tested",
    checks: [
      {
        name: "ai-evaluation-regression-tests",
        tokens: [
          "fails production regression when governed evaluations are missing, blocked, or demo-backed",
          "passes when the regression set is governed, cleared, and policy-pinned",
          "ai-eval-no-demo-provider"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.test.ts",
    title: "Provider failover behavior is unit tested",
    checks: [
      {
        name: "ai-provider-failover-tests",
        tokens: [
          "fails over to the next compatible provider and records redacted attempt metadata",
          "does not fail over when the request explicitly pins a provider",
          "failoverUsed: true",
          "explicitProviderRequested: true"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "AI evaluation regression route wiring is unit tested",
    checks: [
      {
        name: "ai-evaluation-regression-route-tests",
        tokens: [
          "returns AI evaluation regression report with security scope",
          "\"/api/enterprise/ai/evaluation-regressions\"",
          "status: \"failed\""
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIncidentRunbook.test.ts",
    title: "AI incident runbook playbook is unit tested",
    checks: [
      {
        name: "ai-incident-runbook-tests",
        tokens: [
          "adds AI provider regression and failover steps for AI safety incidents",
          "Freeze risky model policy and capture provider observability",
          "Apply provider failover, model rollback, or credential disablement"
        ]
      }
    ]
  },
  {
    file: ".env.production.example",
    title: "Production env template declares failover policy",
    checks: [
      {
        name: "production-env-failover-policy",
        tokens: [
          "AI_PROVIDER_FAILOVER_ENABLED=\"true\"",
          "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS=\"2\""
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-config-contract.mjs",
    title: "Production config verifier enforces failover policy",
    checks: [
      {
        name: "production-config-failover-policy",
        tokens: [
          "AI_PROVIDER_FAILOVER_ENABLED",
          "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
          "ai-provider-failover-policy"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records AI eval and failover controls",
    checks: [
      {
        name: "baseline-records-ai-eval-failover",
        tokens: [
          "Backend AI eval failover",
          "AI evaluation regression",
          "provider failover policy",
          "npm run verify:enterprise-ai-eval-failover"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents AI eval and failover controls",
    checks: [
      {
        name: "deployment-doc-ai-eval-failover",
        tokens: [
          "AI_PROVIDER_FAILOVER_ENABLED",
          "AI_PROVIDER_FAILOVER_MAX_ATTEMPTS",
          "/api/enterprise/ai/evaluation-regressions",
          "verify:enterprise-ai-eval-failover"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-observability.md",
    title: "Observability runbook documents AI eval and failover evidence",
    checks: [
      {
        name: "observability-doc-ai-eval-failover",
        tokens: [
          "AI Operations Visibility",
          "/api/enterprise/ai/evaluation-regressions",
          "Provider failover attempt metadata",
          "evaluation regression harness"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-ai-eval-failover",
    "node scripts/verify/enterprise-ai-eval-failover-contract.mjs"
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

function redactProcessOutput(output) {
  return output
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/giu, "[redacted]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [redacted]")
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/giu, "Basic [redacted]")
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/giu, "$1=[redacted]");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    ...testFiles,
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
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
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
  const aiEvalFailoverBehaviorTestRun = runVitestBehaviorTests(aiEvalFailoverBehaviorTestFiles);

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
    "ai-eval-failover-behavior-tests",
    "AI eval failover verifier executes regression harness, provider failover, route, and incident runbook behavior tests",
    aiEvalFailoverBehaviorTestRun.exitCode === 0 &&
      !aiEvalFailoverBehaviorTestRun.signal &&
      !aiEvalFailoverBehaviorTestRun.error,
    aiEvalFailoverBehaviorTestRun
  );

  const packageJson = await readText(path.join(rootDir, "package.json"));
  const parsedPackage = packageJson ? JSON.parse(packageJson) : undefined;

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = parsedPackage?.scripts?.[scriptName];

    pushResult(results, `package-script-${scriptName}`, `package.json exposes ${scriptName}`, actualCommand === expectedCommand, {
      actualCommand,
      expectedCommand
    });
  }

  const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
  const readiness = await readText(readinessPath);

  pushResult(
    results,
    "production-readiness-requires-ai-eval-failover",
    "Production readiness gate runs the AI eval failover contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-eval-failover") &&
        readiness.includes("enterprise-ai-eval-failover")
    ),
    {
      path: readinessPath
    }
  );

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
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        }))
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
