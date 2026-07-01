import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  buildKmsKeyringLiveEvidenceGate,
  DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH,
  resolveKmsKeyringLiveEvidencePath
} from "../lib/kmsKeyringLiveEvidence.mjs";
import {
  ENTERPRISE_KMS_KEYRING_PATH,
  validateEnterpriseKmsKeyring
} from "./enterprise-kms-keyring-contract.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const currentEnv = process.argv.includes("--current-env");
const reportPath = path.join(rootDir, "work", "enterprise-kms-keyring-live-evidence-report.json");

const staticContracts = [
  {
    file: "package.json",
    name: "kms-keyring-live-evidence-package-scripts",
    title: "KMS keyring live evidence commands are exposed",
    tokens: [
      "\"db:kms-keyring-live-evidence:template\": \"node scripts/db/write-kms-keyring-live-evidence-template.mjs\"",
      "\"db:kms-keyring-live-evidence:write\": \"node scripts/db/write-kms-keyring-live-evidence-from-env.mjs\"",
      "\"db:kms-keyring-live-evidence:collect:aws\": \"node scripts/db/collect-aws-kms-keyring-live-evidence.mjs\"",
      "\"verify:enterprise-kms-keyring-live-evidence\": \"node scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs\"",
      "\"verify:enterprise-kms-keyring-live-evidence:env\": \"node scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs --current-env\""
    ]
  },
  {
    file: ".github/workflows/enterprise-readiness.yml",
    name: "kms-keyring-live-evidence-protected-workflow",
    title: "Protected production deployment materializes and verifies KMS keyring live evidence",
    tokens: [
      "PRODUCTION_KMS_KEYRING_LIVE_EVIDENCE_JSON",
      "ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_PATH: work/enterprise-kms-keyring-live-evidence.json",
      "Materialize production KMS keyring live evidence",
      "npm run db:kms-keyring-live-evidence:write",
      "Verify production KMS keyring live evidence",
      "npm run verify:enterprise-kms-keyring-live-evidence:env"
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    name: "kms-keyring-live-evidence-protected-release-gate",
    title: "Protected release requires current-environment KMS keyring proof",
    tokens: [
      "kmsKeyringLiveEvidenceEnvCheck",
      "enterprise-kms-keyring-live-evidence-env",
      "verify:enterprise-kms-keyring-live-evidence:env",
      "REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE"
    ]
  },
  {
    file: "scripts/db/write-kms-keyring-live-evidence-template.mjs",
    name: "kms-keyring-live-evidence-template-writer",
    title: "KMS keyring live evidence template writer is secret-free and non-authoritative",
    tokens: [
      "DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH",
      "buildKmsKeyringLiveEvidenceTemplate",
      "ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true"
    ]
  },
  {
    file: "scripts/db/write-kms-keyring-live-evidence-from-env.mjs",
    name: "kms-keyring-live-evidence-materializer",
    title: "KMS keyring live evidence materializer avoids stdout secret leaks",
    tokens: [
      "ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_JSON",
      "DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH",
      "resolveKmsKeyringLiveEvidencePath",
      "buildReleaseProvenance",
      "arn:aws:kms:[redacted]"
    ]
  },
  {
    file: "scripts/db/collect-aws-kms-keyring-live-evidence.mjs",
    name: "kms-keyring-live-evidence-aws-collector",
    title: "AWS KMS keyring live evidence collector is read-only, secret-free, and gate-backed",
    tokens: [
      "awsJson([\"kms\", \"list-aliases\"",
      "\"describe-key\"",
      "\"get-key-rotation-status\"",
      "awsJson([\"sts\", \"get-caller-identity\"",
      "buildAwsKmsKeyringLiveEvidence",
      "buildKmsKeyringLiveEvidenceGate",
      "ENTERPRISE_KMS_SECURITY_APPROVER_SHA256",
      "arn:aws:kms:[redacted]"
    ]
  },
  {
    file: "scripts/lib/kmsKeyringLiveEvidence.mjs",
    name: "kms-keyring-live-evidence-semantic-validator",
    title: "KMS keyring live evidence validator enforces provider existence, rotation, isolation, and secret-free metadata",
    tokens: [
      "digentra-enterprise-kms-keyring-live-evidence-v1",
      "buildKmsKeyringLiveEvidenceGate",
      "kms-live-keyring-sha256-mismatch",
      "shared-kms-keys-with-other-products-not-denied",
      "kms-live-key-raw-provider-id-not-denied",
      "secret-like-key"
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    name: "kms-keyring-live-evidence-security-baseline-doc",
    title: "Security baseline documents the KMS keyring live evidence release gate",
    tokens: [
      "KMS keyring live evidence",
      "npm run verify:enterprise-kms-keyring-live-evidence",
      "npm run verify:enterprise-kms-keyring-live-evidence:env",
      "8 production AWS KMS keys"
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
    .replace(/arn:aws:kms:[^\s"']+/giu, "arn:aws:kms:[redacted]")
    .replace(/projects\/[^/\s"']+\/locations\/[^/\s"']+\/keyRings\/[^/\s"']+\/cryptoKeys\/[^\s"']+/giu, "projects/[redacted]/cryptoKeys/[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\bdop_v1_[a-z0-9_-]+/giu, "dop_v1_[redacted]")
    .replace(/\bsk-[a-z0-9_-]+/giu, "sk-[redacted]");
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
  const resolved = resolveKmsKeyringLiveEvidencePath(evidencePath, { rootDir });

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

async function readKeyring() {
  const contents = await fs.readFile(path.join(rootDir, ENTERPRISE_KMS_KEYRING_PATH), "utf8");

  return {
    data: JSON.parse(contents),
    sha256: `sha256:${createHash("sha256").update(contents).digest("hex")}`
  };
}

async function buildCurrentEnvResults() {
  const evidencePath =
    process.env.ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_PATH?.trim() ||
    DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH;
  const evidence = await readEvidence(evidencePath);
  const keyring = await readKeyring();
  const keyringValidation = validateEnterpriseKmsKeyring(keyring.data);
  const gate = buildKmsKeyringLiveEvidenceGate(evidence.data, keyring.data, {
    expectedKeyringSha256: keyring.sha256,
    maxApprovalAgeDays: positiveIntegerEnv("KMS_KEYRING_APPROVAL_MAX_AGE_DAYS", 90),
    maxEvidenceAgeMinutes: positiveIntegerEnv("KMS_KEYRING_LIVE_EVIDENCE_MAX_AGE_MINUTES", 60),
    maxRotationCadenceDays: positiveIntegerEnv("KMS_KEYRING_ROTATION_CADENCE_DAYS", 90)
  });

  return [
    {
      details: {
        status: keyringValidation.status,
        issues: keyringValidation.issues
      },
      name: "kms-keyring-plan-valid",
      status: keyringValidation.status === "valid" ? "passed" : "failed",
      title: "Checked-in KMS keyring plan is valid before live evidence is trusted"
    },
    {
      details: {
        error: evidence.error,
        path: evidence.path,
        relativePath: evidence.relativePath
      },
      name: "kms-keyring-live-evidence-exists",
      status: evidence.data && !evidence.error ? "passed" : "failed",
      title: "KMS keyring live evidence artifact exists"
    },
    {
      details: gate,
      name: "kms-keyring-live-evidence-valid",
      status: gate.status === "valid" ? "passed" : "failed",
      title: "KMS keyring live evidence proves provider keys, rotation, and product isolation"
    }
  ];
}

async function writeReport(report) {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));
}

async function main() {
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
      tool: "scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs"
    }),
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await writeReport(report);

  if (failed.length) {
    process.exitCode = 1;
  }
}

main().catch(async (error) => {
  await writeReport({
    currentEnv,
    generatedAt: new Date().toISOString(),
    ok: false,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs"
    }),
    reportPath,
    results: [
      {
        details: {
          error: redactError(error instanceof Error ? error.message : String(error))
        },
        name: "kms-keyring-live-evidence-contract-exception",
        status: "failed",
        title: "KMS keyring live evidence contract raised an exception"
      }
    ],
    summary: {
      failed: 1,
      passed: 0,
      total: 1
    }
  });
  process.exitCode = 1;
});
