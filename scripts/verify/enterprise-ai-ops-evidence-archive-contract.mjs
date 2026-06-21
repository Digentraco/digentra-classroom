import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-ai-ops-evidence-archive-report.json");
const aiOpsEvidenceArchiveBehaviorTestFiles = [
  "server/db/archiveAiOperationsEvidence.test.ts",
  "server/db/enterpriseEvidenceTenant.test.ts",
  "server/db/verifyEnterpriseDatabase.test.ts"
];

const sourceContracts = [
  {
    file: "scripts/db/archiveAiOperationsEvidence.ts",
    title: "AI operations evidence is archived into PostgreSQL operational records",
    checks: [
      {
        name: "ai-ops-archive-builder",
        tokens: [
          "buildAiOperationsEvidenceArchive",
          "buildAiOperationalEvidencePayload",
          "ai_operations_evidence_archive",
          "ai-operations-evidence-archive-report.json",
          "resolveEnterpriseEvidenceTenantExternalKey",
          "parseAiOperationsEvidenceArchiveArgs",
          "allowDefaultTenant: options.dryRun",
          "before archiving AI operations evidence to PostgreSQL"
        ]
      },
      {
        name: "ai-ops-archive-record-types",
        tokens: [
          "ai_evaluation_regression_evidence",
          "ai_provider_failover_evidence",
          "ai_provider_observability_evidence",
          "upsertEnterpriseOperationalRecordsToPostgres"
        ]
      },
      {
        name: "ai-ops-archive-safe-payload",
        tokens: [
          "without raw stdout or local absolute paths",
          "sourceReport",
          "sha256",
          "incidentUse",
          "recommendations"
        ]
      }
    ]
  },
  {
    file: "scripts/db/enterpriseEvidenceTenant.ts",
    title: "AI operations evidence archival uses server-side tenant authority",
    checks: [
      {
        name: "ai-ops-archive-server-side-tenant-resolver",
        tokens: [
          "resolveEnterpriseEvidenceTenantExternalKey",
          "ENTERPRISE_EVIDENCE_TENANT_ID",
          "ENTERPRISE_RUNTIME_TENANT_ID",
          "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants",
          "tenantExternalKeyPattern"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/017_ai_operations_evidence_record_types.sql",
    title: "Operational records accept AI evidence record types",
    checks: [
      {
        name: "migration-ai-ops-record-types",
        tokens: [
          "enterprise_operational_records_record_type_check",
          "ai_evaluation_regression_evidence",
          "ai_provider_failover_evidence",
          "ai_provider_observability_evidence"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/018_ai_operations_evidence_index.sql",
    title: "AI evidence records have a no-downtime read index",
    checks: [
      {
        name: "migration-ai-ops-evidence-index",
        tokens: [
          "-- migrate:no-transaction",
          "CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_ai_evidence_idx",
          "record_type IN",
          "DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_ai_evidence_idx"
        ]
      }
    ]
  },
  {
    file: "server/db/archiveAiOperationsEvidence.test.ts",
    title: "AI operations evidence archival is unit tested",
    checks: [
      {
        name: "ai-ops-archive-tests",
        tokens: [
          "builds deterministic PostgreSQL operational evidence from AI readiness reports",
          "marks failed readiness reports critical and keeps a bounded failed-check list",
          "sourceReport.sha256",
          "requires explicit tenant authority before writing AI operations evidence",
          "parseAiOperationsEvidenceArchiveArgs",
          "before archiving AI operations evidence to PostgreSQL"
        ]
      }
    ]
  },
  {
    file: "server/db/enterpriseEvidenceTenant.test.ts",
    title: "AI operations evidence tenant authority is unit tested",
    checks: [
      {
        name: "ai-ops-archive-tenant-authority-tests",
        tokens: [
          "uses only server-side tenant authorities for database operations",
          "does not trust public frontend tenant identifiers for database operations",
          "fails closed when production has only public frontend tenant authority"
        ]
      }
    ]
  },
  {
    file: "server/db/verifyEnterpriseDatabase.ts",
    title: "Database readiness includes AI operations evidence archival",
    checks: [
      {
        name: "database-verifier-ai-ops-evidence",
        tokens: [
          "checkAiOperationsEvidenceContract",
          "ai-operations-evidence-contract",
          "db:archive-ai-ops-evidence",
          "enterprise-ai-ops-evidence-archive-postgres",
          "enterprise_operational_records_ai_evidence_idx"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs static and live AI evidence gates",
    checks: [
      {
        name: "production-readiness-ai-ops-evidence",
        tokens: [
          "verify:enterprise-ai-ops-evidence-archive",
          "enterprise-ai-ops-evidence-archive",
          "db:archive-ai-ops-evidence",
          "enterprise-ai-ops-evidence-archive-postgres"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-postgres-foundation.md",
    title: "PostgreSQL foundation documents AI operations evidence archival",
    checks: [
      {
        name: "postgres-foundation-ai-ops-evidence-doc",
        tokens: [
          "npm run db:archive-ai-ops-evidence",
          "AI operations evidence archival",
          "ai_evaluation_regression_evidence",
          "ai_provider_failover_evidence",
          "ai_provider_observability_evidence"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records AI operations evidence archival",
    checks: [
      {
        name: "baseline-records-ai-ops-evidence-archive",
        tokens: [
          "Backend AI ops evidence archive",
          "AI operations evidence archival",
          "npm run verify:enterprise-ai-ops-evidence-archive",
          "npm run db:archive-ai-ops-evidence"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents AI operations evidence archival",
    checks: [
      {
        name: "deployment-doc-ai-ops-evidence",
        tokens: [
          "verify:enterprise-ai-ops-evidence-archive",
          "db:archive-ai-ops-evidence",
          "AI operations evidence"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-observability.md",
    title: "Observability runbook documents AI operations evidence archival",
    checks: [
      {
        name: "observability-doc-ai-ops-evidence",
        tokens: [
          "AI operations evidence archival",
          "enterprise_operational_records",
          "ai_evaluation_regression_evidence",
          "ai_provider_failover_evidence"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "db:archive-ai-ops-evidence",
    "tsx scripts/db/archiveAiOperationsEvidence.ts"
  ],
  [
    "verify:enterprise-ai-ops-evidence-archive",
    "node scripts/verify/enterprise-ai-ops-evidence-archive-contract.mjs"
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
  const aiOpsEvidenceArchiveBehaviorTestRun = runVitestBehaviorTests(aiOpsEvidenceArchiveBehaviorTestFiles);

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
    "ai-ops-evidence-archive-behavior-tests",
    "AI operations evidence archive verifier executes archival, tenant-authority, and database verifier behavior tests",
    aiOpsEvidenceArchiveBehaviorTestRun.exitCode === 0 &&
      !aiOpsEvidenceArchiveBehaviorTestRun.signal &&
      !aiOpsEvidenceArchiveBehaviorTestRun.error,
    aiOpsEvidenceArchiveBehaviorTestRun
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
