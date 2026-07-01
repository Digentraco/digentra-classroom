import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-ai-provider-observability-report.json");
const aiProviderObservabilityBehaviorTestFiles = [
  "server/ai/aiJobRepository.test.ts",
  "server/ai/aiProviderObservability.test.ts",
  "server/api/enterpriseAiRoutes.test.ts"
];

const sourceContracts = [
  {
    file: "server/ai/aiProviderObservability.ts",
    title: "AI provider SLA and cost observability is computed from ledger data",
    checks: [
      {
        name: "provider-observability-sla-metrics",
        tokens: [
          "buildEnterpriseAiProviderObservabilityReport",
          "providerLatencySlaMs",
          "providerFailureRateThreshold",
          "providerMinimumSampleSize",
          "status: slaStatus"
        ]
      },
      {
        name: "provider-observability-cost-anomaly-alerts",
        tokens: [
          "costAnomalyMultiplier",
          "expectedCostCentsForJob",
          "costAnomalyForJob",
          "recommendedAction",
          "severity: ratio >= input.policy.costAnomalyMultiplier * 2 ? \"critical\" : \"warning\""
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.ts",
    title: "AI job repository exposes observability and rollback controls",
    checks: [
      {
        name: "repository-provider-observability",
        tokens: [
          "getAiProviderObservabilityReport",
          "buildEnterpriseAiProviderObservabilityReport",
          "jobs.created_at >= now() - ($2::int * interval '1 hour')",
          "LIMIT 2000"
        ]
      },
      {
        name: "repository-provider-budget-accounting-guards",
        tokens: [
          "MAX_AI_PROVIDER_COST_CENTS",
          "AI_PROVIDER_COST_CENTS_SCALE",
          "MAX_AI_PROVIDER_LATENCY_MS",
          "sanitizeAiProviderCostCentsForPersistence",
          "sanitizeAiProviderLatencyMsForPersistence",
          "value <= MAX_AI_PROVIDER_COST_CENTS",
          "value.toFixed(AI_PROVIDER_COST_CENTS_SCALE)",
          "Number.isInteger(value)",
          "value <= MAX_AI_PROVIDER_LATENCY_MS",
          "costPolicyNumber",
          "requiredAiEstimatedCostCents",
          "requiredAiTenantBudgetLimitCents",
          "AI_COST_POLICY_DECIMAL_STORAGE_PATTERN",
          "Object.prototype.hasOwnProperty.call(policy, key)",
          "must be a finite number",
          "must fit NUMERIC(12,4) cents storage",
          "Enterprise AI approved model cost policy must define estimatedCostCents or costCentsPerRun.",
          "Enterprise AI approved model cost policy must define monthlyBudgetCents or tenantMonthlyBudgetCents.",
          "Enterprise AI approved model cost estimate must be greater than zero.",
          "Enterprise AI approved model tenant budget must be greater than zero.",
          "actualCostCents = sanitizeAiProviderCostCentsForPersistence",
          "costCents = sanitizeAiProviderCostCentsForPersistence",
          "latencyMs = sanitizeAiProviderLatencyMsForPersistence"
        ]
      },
      {
        name: "repository-model-policy-rollback",
        tokens: [
          "rollbackEnterpriseAiModelConfigPolicy",
          "readTenantAiModelConfigById",
          "FOR UPDATE",
          "modelPolicyRollback",
          "rolledBackByExternalKey"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "Enterprise AI routes expose secured observability and rollback endpoints",
    checks: [
      {
        name: "route-provider-observability",
        tokens: [
          "\"/api/enterprise/ai/provider-observability\"",
          "aiProviderObservabilityQuerySchema",
          "getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, \"security.manage\")",
          "getAiProviderObservabilityReport"
        ]
      },
      {
        name: "route-model-policy-rollback",
        tokens: [
          "\"/api/enterprise/ai/model-configs/:id/rollback\"",
          "aiModelPolicyRollbackSchema",
          "aiCostPolicySchema",
          "aiCostPolicyDecimalStoragePattern",
          "aiCostPolicyMaxCents",
          "rollbackEnterpriseAiModelConfigPolicy",
          "actorExternalKey: actor.id"
        ]
      },
      {
        name: "route-model-policy-payload-boundary",
        tokens: [
          "aiModelPolicyPayloadSchema",
          "AI model policy payload",
          "capabilities: aiModelPolicyPayloadSchema.optional()",
          "safetyPolicy: aiModelPolicyPayloadSchema.optional()"
        ]
      },
      {
        name: "route-ai-job-payload-boundary",
        tokens: [
          "aiJobPayloadSchema",
          "aiJobPayloadSensitiveFieldPattern",
          "aiJobPayloadBinaryFieldPattern",
          "aiJobPayloadInlineDataUrlPattern",
          "validateAiJobPayloadValue",
          "input: aiJobPayloadSchema",
          "metadata: aiJobPayloadSchema.optional()"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseAiJobs.ts",
    title: "Shared enterprise AI types include observability and rollback contracts",
    checks: [
      {
        name: "shared-observability-types",
        tokens: [
          "EnterpriseAiProviderObservabilityReport",
          "EnterpriseAiProviderSlaMetric",
          "EnterpriseAiCostAnomaly",
          "EnterpriseAiModelPolicyRollbackResult"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAiJobs.ts",
    title: "Web and mobile API client can call observability and rollback endpoints",
    checks: [
      {
        name: "client-observability-and-rollback",
        tokens: [
          "getEnterpriseAiProviderObservability",
          "rollbackEnterpriseAiModelPolicy",
          "/api/enterprise/ai/provider-observability",
          "/api/enterprise/ai/model-configs/${encodeURIComponent(modelConfigId)}/rollback"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiProviderObservability.test.ts",
    title: "Provider observability calculation is unit tested",
    checks: [
      {
        name: "provider-observability-unit-tests",
        tokens: [
          "detects provider SLA breaches and cost anomalies from the AI job ledger",
          "marks small samples as insufficient data without raising SLA breach",
          "severity: \"critical\""
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.test.ts",
    title: "AI repository budget accounting guards are unit tested",
    checks: [
      {
        name: "repository-budget-accounting-guard-unit-test",
        tokens: [
          "rejects negative or non-finite provider cost and latency before DB persistence",
          "sanitizeAiProviderCostCentsForPersistence(12.1234)",
          "sanitizeAiProviderCostCentsForPersistence(12.12345)",
          "sanitizeAiProviderCostCentsForPersistence(100_000_000)",
          "sanitizeAiProviderCostCentsForPersistence(Number.MAX_SAFE_INTEGER)",
          "sanitizeAiProviderLatencyMsForPersistence(12.5)",
          "sanitizeAiProviderLatencyMsForPersistence(2_147_483_648)",
          "sanitizeAiProviderCostCentsForPersistence(-0.01)",
          "sanitizeAiProviderCostCentsForPersistence(Number.NaN)",
          "sanitizeAiProviderLatencyMsForPersistence(-1)",
          "fails closed on malformed model cost policy values before budget reservation",
          "costPolicyNumber({ estimatedCostCents: \"free\" }, \"estimatedCostCents\")",
          "costPolicyNumber({ estimatedCostCents: \"1e5\" }, \"estimatedCostCents\")",
          "costPolicyNumber({ estimatedCostCents: \" 12\" }, \"estimatedCostCents\")",
          "costPolicyNumber({ estimatedCostCents: 12.12345 }, \"estimatedCostCents\")",
          "costPolicyNumber({ monthlyBudgetCents: 100_000_000 }, \"monthlyBudgetCents\")",
          "requires approved model pricing and tenant quota before budget reservation",
          "requiredAiEstimatedCostCents({})",
          "requiredAiEstimatedCostCents({ estimatedCostCents: 0 })",
          "requiredAiTenantBudgetLimitCents({})",
          "requiredAiTenantBudgetLimitCents({ tenantMonthlyBudgetCents: \"0\" })"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "Provider observability and rollback route wiring is unit tested",
    checks: [
      {
        name: "provider-observability-route-tests",
        tokens: [
          "returns provider SLA observability with security scope",
          "passes model policy rollback requests with actor and tenant scope",
          "rejects model config cost policies that cannot fit budget storage",
          "req_model_cost_policy_storage",
          "rollbackEnterpriseAiModelConfigPolicy"
        ]
      },
      {
        name: "model-policy-payload-boundary-route-tests",
        tokens: [
          "rejects model config secret and inline binary policy fields before repository mutation",
          "rejects model policy rollback secret and inline binary fields before repository mutation",
          "expect(upsertEnterpriseAiModelConfig).not.toHaveBeenCalled()",
          "expect(rollbackEnterpriseAiModelConfigPolicy).not.toHaveBeenCalled()",
          "base64Content"
        ]
      },
      {
        name: "ai-job-payload-boundary-route-tests",
        tokens: [
          "rejects secret and inline binary AI job payload fields before idempotency claims",
          "b64_json",
          "apiKey",
          "expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled()",
          "expect(submitEnterpriseAiGenerationJob).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records provider observability controls",
    checks: [
      {
        name: "baseline-records-provider-observability",
        tokens: [
          "Backend provider observability",
          "provider SLA observability",
          "cost anomaly alerts",
          "model policy rollback"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents provider observability controls",
    checks: [
      {
        name: "deployment-doc-records-provider-observability",
        tokens: [
          "verify:enterprise-ai-provider-observability",
          "/api/enterprise/ai/provider-observability",
          "/api/enterprise/ai/model-configs/:id/rollback"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-ai-provider-observability",
    "node scripts/verify/enterprise-ai-provider-observability-contract.mjs"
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
  const aiProviderObservabilityBehaviorTestRun = runVitestBehaviorTests(aiProviderObservabilityBehaviorTestFiles);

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
    "ai-provider-observability-behavior-tests",
    "AI provider observability verifier executes SLA, cost-anomaly, security-scope route, and rollback behavior tests",
    aiProviderObservabilityBehaviorTestRun.exitCode === 0 &&
      !aiProviderObservabilityBehaviorTestRun.signal &&
      !aiProviderObservabilityBehaviorTestRun.error,
    aiProviderObservabilityBehaviorTestRun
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
    "production-readiness-requires-provider-observability",
    "Production readiness gate runs the provider observability contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-provider-observability") &&
        readiness.includes("enterprise-ai-provider-observability")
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
