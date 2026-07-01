import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-ai-ops-evidence-access-report.json");
const aiOpsEvidenceAccessBehaviorTestFiles = [
  "server/api/enterpriseAiRoutes.test.ts",
  "server/ai/aiOperationsEvidenceExport.test.ts"
];

const sourceContracts = [
  {
    file: "server/enterprise/enterprisePostgresOperationalRecords.ts",
    title: "PostgreSQL operational records expose tenant-scoped AI evidence reads",
    checks: [
      {
        name: "postgres-ai-ops-evidence-read-model",
        tokens: [
          "listEnterpriseAiOperationsEvidenceFromPostgres",
          "aiOperationsEvidenceRecordTypeByCategory",
          "payload->>'releaseGate'",
          "SELECT set_config('app.tenant_id'",
          "LIMIT $5"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiOperationsEvidenceExport.ts",
    title: "AI operations evidence exports are built for procurement and incident review",
    checks: [
      {
        name: "ai-ops-evidence-export-builder",
        tokens: [
          "buildEnterpriseAiOperationsEvidenceExport",
          "incident_review",
          "procurement",
          "includedRecordIds",
          "byCategory"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "Enterprise AI routes expose secured AI operations evidence access",
    checks: [
      {
        name: "route-ai-ops-evidence-access",
        tokens: [
          "\"/api/enterprise/ai/operations-evidence\"",
          "aiOperationsEvidenceQuerySchema",
          "listEnterpriseAiOperationsEvidenceFromPostgres",
          "buildEnterpriseAiOperationsEvidenceExport",
          "getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, \"security.manage\")"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseAiJobs.ts",
    title: "Shared web and mobile types include AI operations evidence access contracts",
    checks: [
      {
        name: "shared-ai-ops-evidence-types",
        tokens: [
          "EnterpriseAiOperationsEvidenceRecord",
          "EnterpriseAiOperationsEvidenceFilter",
          "EnterpriseAiOperationsEvidenceExportBundle",
          "EnterpriseAiOperationsEvidenceResult"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAiJobs.ts",
    title: "Web and mobile API client can read AI operations evidence",
    checks: [
      {
        name: "client-ai-ops-evidence-access",
        tokens: [
          "listEnterpriseAiOperationsEvidence",
          "/api/enterprise/ai/operations-evidence",
          "parseEnterpriseResponse<EnterpriseAiOperationsEvidenceResult>(response, \"result\")"
        ]
      }
    ]
  },
  {
    file: "src/screens/AiOperationsScreen.tsx",
    title: "AI operations console surfaces archived evidence export filters safely",
    checks: [
      {
        name: "ui-ai-ops-evidence-export-filters",
        tokens: [
          "Archived Evidence Exports",
          "listEnterpriseAiOperationsEvidence",
          "Release gate",
          "Export profile",
          "No archived AI evidence matches these export filters",
          "redactEnterpriseUiSensitiveText",
          "redactSecretReference",
          "accessibilityLiveRegion"
        ]
      }
    ]
  },
  {
    file: "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
    title: "Enterprise UI read-model smoke observes archived evidence exports",
    checks: [
      {
        name: "e2e-ai-ops-evidence-endpoint-and-copy",
        tokens: [
          "/api/enterprise/ai/operations-evidence",
          "Archived Evidence Exports",
          "desktop-ai-operations"
        ]
      }
    ]
  },
  {
    file: "scripts/smoke/enterprise-ai-operations-console-smoke.mjs",
    title: "AI operations backend smoke covers evidence export access",
    checks: [
      {
        name: "smoke-ai-ops-evidence-export-access",
        tokens: [
          "/api/enterprise/ai/operations-evidence?exportProfile=procurement&limit=10",
          "summarizeResponse(\"AI operations evidence\", evidence, api)",
          "exportBundle"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "AI operations evidence route wiring is unit tested",
    checks: [
      {
        name: "ai-ops-evidence-route-tests",
        tokens: [
          "returns archived AI operations evidence with security scope and procurement export filters",
          "\"/api/enterprise/ai/operations-evidence\"",
          "listEnterpriseAiOperationsEvidenceFromPostgres",
          "exportBundle"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiOperationsEvidenceExport.test.ts",
    title: "AI operations evidence export builder is unit tested",
    checks: [
      {
        name: "ai-ops-evidence-export-tests",
        tokens: [
          "builds a procurement export bundle with filter echo and category summary",
          "surfaces failed critical evidence in incident-review exports",
          "incident commander review"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-api-contract.md",
    title: "API contract documents AI operations evidence access",
    checks: [
      {
        name: "api-contract-ai-ops-evidence-doc",
        tokens: [
          "GET /api/enterprise/ai/operations-evidence",
          "exportProfile=procurement",
          "exportProfile=incident_review",
          "security.manage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records AI operations evidence access",
    checks: [
      {
        name: "baseline-records-ai-ops-evidence-access",
        tokens: [
          "Backend AI ops evidence access",
          "AI operations evidence access",
          "npm run verify:enterprise-ai-ops-evidence-access"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-observability.md",
    title: "Observability runbook documents AI operations evidence access",
    checks: [
      {
        name: "observability-doc-ai-ops-evidence-access",
        tokens: [
          "/api/enterprise/ai/operations-evidence",
          "procurement",
          "incident_review",
          "AI operations evidence access"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-ai-ops-evidence-access",
    "node scripts/verify/enterprise-ai-ops-evidence-access-contract.mjs"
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
  const aiOpsEvidenceAccessBehaviorTestRun = runVitestBehaviorTests(aiOpsEvidenceAccessBehaviorTestFiles);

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
    "ai-ops-evidence-access-behavior-tests",
    "AI operations evidence access verifier executes security-scoped route and export bundle behavior tests",
    aiOpsEvidenceAccessBehaviorTestRun.exitCode === 0 &&
      !aiOpsEvidenceAccessBehaviorTestRun.signal &&
      !aiOpsEvidenceAccessBehaviorTestRun.error,
    aiOpsEvidenceAccessBehaviorTestRun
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

  const readiness = await readText(path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs"));

  pushResult(
    results,
    "production-readiness-requires-ai-ops-evidence-access",
    "Production readiness gate runs AI operations evidence access contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-ops-evidence-access") &&
        readiness.includes("enterprise-ai-ops-evidence-access")
    )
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
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        })),
        ok: report.ok,
        reportPath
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
