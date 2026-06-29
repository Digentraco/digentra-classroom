import fs from "node:fs/promises";
import path from "node:path";
import {
  buildDatabaseProviderRecoveryEvidenceGate,
  DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH,
  resolveDatabaseProviderRecoveryEvidencePath
} from "../lib/databaseProviderRecoveryEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-database-provider-recovery-evidence-report.json");

function positiveIntegerEnv(name, fallback) {
  const value = process.env[name]?.trim();

  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function redactError(value) {
  return String(value ?? "")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(/\bdop_v1_[a-z0-9_-]+/giu, "dop_v1_[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]");
}

async function readEvidence(evidencePath) {
  const resolved = resolveDatabaseProviderRecoveryEvidencePath(evidencePath, { rootDir });

  if (resolved.error) {
    return {
      error: resolved.error,
      path: resolved.path,
      relativePath: resolved.relativePath
    };
  }

  try {
    const contents = await fs.readFile(resolved.path, "utf8");

    return {
      data: JSON.parse(contents),
      path: resolved.path,
      relativePath: resolved.relativePath
    };
  } catch (error) {
    return {
      error: redactError(error instanceof Error ? error.message : String(error)),
      path: resolved.path,
      relativePath: resolved.relativePath
    };
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const evidencePath =
    process.env.ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH?.trim() ||
    DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH;
  const evidence = await readEvidence(evidencePath);
  const gate = buildDatabaseProviderRecoveryEvidenceGate(evidence.data, {
    maxAgeMinutes: positiveIntegerEnv("DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES", 60),
    maxRpoMinutes: positiveIntegerEnv("DATABASE_PITR_RPO_MINUTES", 15),
    maxRtoMinutes: positiveIntegerEnv("DATABASE_PITR_RTO_MINUTES", 30),
    minProviderRetentionDays: positiveIntegerEnv("DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS", 7),
    productDatabaseName: process.env.DATABASE_PRODUCT_DATABASE_NAME ?? "digentra_classroom"
  });
  const results = [
    {
      details: {
        error: evidence.error,
        path: evidence.path,
        relativePath: evidence.relativePath
      },
      name: "provider-recovery-evidence-exists",
      status: evidence.data && !evidence.error ? "passed" : "failed",
      title: "Provider recovery evidence artifact exists"
    },
    {
      details: gate,
      name: "provider-recovery-evidence-valid",
      status: gate.status === "valid" ? "passed" : "failed",
      title: "Provider recovery evidence proves managed PITR/WAL recovery posture"
    }
  ];
  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs"
    }),
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));

  if (failed.length) {
    process.exitCode = 1;
  }
}

main().catch(async (error) => {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    ok: false,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs"
    }),
    reportPath,
    results: [
      {
        details: {
          error: redactError(error instanceof Error ? error.message : String(error))
        },
        name: "provider-recovery-evidence-contract-exception",
        status: "failed",
        title: "Provider recovery evidence verifier did not complete"
      }
    ],
    summary: {
      failed: 1,
      passed: 0,
      total: 1
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
});
