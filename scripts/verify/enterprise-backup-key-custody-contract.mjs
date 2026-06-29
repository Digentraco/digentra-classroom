import fs from "node:fs/promises";
import path from "node:path";
import {
  buildBackupKeyCustodyEvidenceGate,
  DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH,
  resolveBackupKeyCustodyEvidencePath
} from "../lib/backupKeyCustodyEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const currentEnv = process.argv.includes("--current-env");
const reportPath = path.join(rootDir, "work", "enterprise-backup-key-custody-report.json");

const staticContracts = [
  {
    file: "package.json",
    name: "backup-key-custody-package-scripts",
    title: "Backup key custody commands are exposed",
    tokens: [
      "\"db:backup-key-custody-evidence:write\": \"node scripts/db/write-backup-key-custody-evidence-from-env.mjs\"",
      "\"verify:enterprise-backup-key-custody\": \"node scripts/verify/enterprise-backup-key-custody-contract.mjs\"",
      "\"verify:enterprise-backup-key-custody:env\": \"node scripts/verify/enterprise-backup-key-custody-contract.mjs --current-env\""
    ]
  },
  {
    file: ".github/workflows/enterprise-readiness.yml",
    name: "backup-key-custody-protected-workflow",
    title: "Protected production database release materializes and verifies key custody evidence",
    tokens: [
      "PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
      "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_PATH: work/enterprise-backup-key-custody-evidence.json",
      "Materialize production backup key custody evidence",
      "npm run db:backup-key-custody-evidence:write",
      "Verify production backup key custody evidence",
      "npm run verify:enterprise-backup-key-custody:env"
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    name: "backup-key-custody-protected-release-gate",
    title: "Protected release requires current-environment backup key custody proof",
    tokens: [
      "backupKeyCustodyEvidenceEnvCheck",
      "enterprise-backup-key-custody-evidence-env",
      "verify:enterprise-backup-key-custody:env",
      "REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE"
    ]
  },
  {
    file: "scripts/db/write-backup-key-custody-evidence-from-env.mjs",
    name: "backup-key-custody-materializer",
    title: "Backup key custody materializer avoids stdout secret leaks",
    tokens: [
      "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
      "DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH",
      "resolveBackupKeyCustodyEvidencePath",
      "buildReleaseProvenance",
      "DATABASE_BACKUP_ENCRYPTION_KEY=[redacted]"
    ]
  },
  {
    file: "scripts/lib/backupKeyCustodyEvidence.mjs",
    name: "backup-key-custody-semantic-validator",
    title: "Backup key custody validator enforces KMS, rotation, ownership, and secret-free metadata",
    tokens: [
      "digentra-backup-key-custody-evidence-v1",
      "buildBackupKeyCustodyEvidenceGate",
      "kms-rotation-not-enabled",
      "missing-custodian-role:",
      "separation-of-duties-not-enforced",
      "invalid-backup-evidence-command",
      "secret-like-key"
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    name: "backup-key-custody-security-baseline-doc",
    title: "Security baseline documents the backup key custody release gate",
    tokens: [
      "Backup key custody evidence",
      "npm run verify:enterprise-backup-key-custody",
      "npm run verify:enterprise-backup-key-custody:env",
      "KMS-backed backup key custody"
    ]
  }
];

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
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/DATABASE_BACKUP_ENCRYPTION_KEY=[^\s"']+/gu, "DATABASE_BACKUP_ENCRYPTION_KEY=[redacted]");
}

async function readText(relativePath) {
  try {
    return {
      contents: await fs.readFile(path.join(rootDir, relativePath), "utf8")
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function buildStaticResults() {
  const results = [];

  for (const contract of staticContracts) {
    const source = await readText(contract.file);
    const missingTokens = source.contents
      ? contract.tokens.filter((token) => !source.contents.includes(token))
      : contract.tokens;

    results.push({
      details: {
        file: contract.file,
        missingTokens,
        readError: source.error
      },
      name: contract.name,
      status: source.contents && missingTokens.length === 0 ? "passed" : "failed",
      title: contract.title
    });
  }

  return results;
}

async function readEvidence(evidencePath) {
  const resolved = resolveBackupKeyCustodyEvidencePath(evidencePath, { rootDir });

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

async function buildCurrentEnvResults() {
  const evidencePath =
    process.env.ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_PATH?.trim() ||
    DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH;
  const evidence = await readEvidence(evidencePath);
  const gate = buildBackupKeyCustodyEvidenceGate(evidence.data, {
    maxAgeMinutes: positiveIntegerEnv("DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES", 60),
    maxCustodianReviewAgeDays: positiveIntegerEnv(
      "BACKUP_KEY_CUSTODIAN_REVIEW_MAX_AGE_DAYS",
      90
    ),
    maxRotationCadenceDays: positiveIntegerEnv("BACKUP_KEY_ROTATION_CADENCE_DAYS", 90),
    maxRotationDrillAgeDays: positiveIntegerEnv(
      "BACKUP_KEY_ROTATION_DRILL_MAX_AGE_DAYS",
      180
    )
  });

  return [
    {
      details: {
        error: evidence.error,
        path: evidence.path,
        relativePath: evidence.relativePath
      },
      name: "backup-key-custody-evidence-exists",
      status: evidence.data && !evidence.error ? "passed" : "failed",
      title: "Backup key custody evidence artifact exists"
    },
    {
      details: gate,
      name: "backup-key-custody-evidence-valid",
      status: gate.status === "valid" ? "passed" : "failed",
      title: "Backup key custody evidence proves KMS ownership, rotation, and recovery control"
    }
  ];
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [
    ...(await buildStaticResults()),
    ...(currentEnv ? await buildCurrentEnvResults() : [])
  ];
  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    currentEnv,
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-backup-key-custody-contract.mjs"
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
    currentEnv,
    generatedAt: new Date().toISOString(),
    ok: false,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-backup-key-custody-contract.mjs"
    }),
    reportPath,
    results: [
      {
        details: {
          error: redactError(error instanceof Error ? error.message : String(error))
        },
        name: "backup-key-custody-contract-exception",
        status: "failed",
        title: "Backup key custody verifier did not complete"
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
