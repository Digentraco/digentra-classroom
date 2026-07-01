import fs from "node:fs/promises";
import path from "node:path";
import {
  buildAuthKeyCustodyEvidenceGate,
  DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH,
  resolveAuthKeyCustodyEvidencePath
} from "../lib/authKeyCustodyEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const currentEnv = process.argv.includes("--current-env");
const reportPath = path.join(rootDir, "work", "enterprise-auth-key-custody-report.json");

const staticContracts = [
  {
    file: "package.json",
    name: "auth-key-custody-package-scripts",
    title: "Auth key custody commands are exposed",
    tokens: [
      "\"db:auth-key-custody-evidence:template\": \"node scripts/db/write-auth-key-custody-evidence-template.mjs\"",
      "\"db:auth-key-custody-evidence:write\": \"node scripts/db/write-auth-key-custody-evidence-from-env.mjs\"",
      "\"verify:enterprise-auth-key-custody\": \"node scripts/verify/enterprise-auth-key-custody-contract.mjs\"",
      "\"verify:enterprise-auth-key-custody:env\": \"node scripts/verify/enterprise-auth-key-custody-contract.mjs --current-env\""
    ]
  },
  {
    file: ".github/workflows/enterprise-readiness.yml",
    name: "auth-key-custody-protected-workflow",
    title: "Protected production deployment materializes and verifies auth key custody evidence",
    tokens: [
      "PRODUCTION_AUTH_KEY_CUSTODY_EVIDENCE_JSON",
      "ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_PATH: work/enterprise-auth-key-custody-evidence.json",
      "Materialize production auth key custody evidence",
      "npm run db:auth-key-custody-evidence:write",
      "Verify production auth key custody evidence",
      "npm run verify:enterprise-auth-key-custody:env"
    ]
  },
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    name: "auth-key-custody-protected-release-gate",
    title: "Protected release requires current-environment auth key custody proof",
    tokens: [
      "authKeyCustodyEvidenceEnvCheck",
      "enterprise-auth-key-custody-evidence-env",
      "verify:enterprise-auth-key-custody:env",
      "shouldRequireAuthKeyCustodyEvidenceEnvCheck"
    ]
  },
  {
    file: "scripts/db/write-auth-key-custody-evidence-template.mjs",
    name: "auth-key-custody-template-writer",
    title: "Auth key custody evidence template writer is secret-free and non-authoritative",
    tokens: [
      "DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_TEMPLATE_PATH",
      "buildAuthKeyCustodyEvidenceTemplate",
      "ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true",
      "jwt.[redacted]"
    ]
  },
  {
    file: "scripts/db/write-auth-key-custody-evidence-from-env.mjs",
    name: "auth-key-custody-materializer",
    title: "Auth key custody materializer avoids stdout secret leaks",
    tokens: [
      "ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_JSON",
      "DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH",
      "resolveAuthKeyCustodyEvidencePath",
      "buildReleaseProvenance",
      "jwt.[redacted]"
    ]
  },
  {
    file: "scripts/lib/authKeyCustodyEvidence.mjs",
    name: "auth-key-custody-semantic-validator",
    title: "Auth key custody validator enforces Clerk JWT, session-secret, rotation, and Worker secret boundaries",
    tokens: [
      "digentra-auth-key-custody-evidence-v1",
      "buildAuthKeyCustodyEvidenceTemplate",
      "buildAuthKeyCustodyEvidenceGate",
      "auth-key-custody-template-cannot-satisfy-release-gate",
      "invalid-clerk-jwt-template",
      "clerk-production-instance-not-configured",
      "forbidden-worker-secret-ref",
      "exact-issued-session-token-hash-not-stored",
      "secret-like-value"
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    name: "auth-key-custody-security-baseline-doc",
    title: "Security baseline documents the auth key custody release gate",
    tokens: [
      "Auth key custody evidence",
      "npm run verify:enterprise-auth-key-custody",
      "npm run verify:enterprise-auth-key-custody:env",
      "Clerk JWT template `digentra-classroom-api`"
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    name: "auth-key-custody-deployment-doc",
    title: "Deployment runbook documents Clerk JWT and auth secret custody",
    tokens: [
      "ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_JSON",
      "work/enterprise-auth-key-custody-evidence.json",
      "digentra-auth-key-custody-evidence-v1",
      "verify:enterprise-auth-key-custody:env"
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
    .replace(/\bsk_(?:live|test)_[a-z0-9_-]+/giu, "sk_[redacted]")
    .replace(/\bwhsec_[a-z0-9_-]+/giu, "whsec_[redacted]")
    .replace(/\bsk-[a-z0-9_-]+/giu, "sk-[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/gu, "jwt.[redacted]");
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
  const resolved = resolveAuthKeyCustodyEvidencePath(evidencePath, { rootDir });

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
    process.env.ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_PATH?.trim() ||
    DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH;
  const evidence = await readEvidence(evidencePath);
  const gate = buildAuthKeyCustodyEvidenceGate(evidence.data, {
    maxAgeMinutes: positiveIntegerEnv("AUTH_KEY_CUSTODY_EVIDENCE_MAX_AGE_MINUTES", 60),
    maxCustodianReviewAgeDays: positiveIntegerEnv(
      "AUTH_KEY_CUSTODIAN_REVIEW_MAX_AGE_DAYS",
      90
    ),
    maxRotationCadenceDays: positiveIntegerEnv("AUTH_KEY_ROTATION_CADENCE_DAYS", 90)
  });

  return [
    {
      details: {
        error: evidence.error,
        path: evidence.path,
        relativePath: evidence.relativePath
      },
      name: "auth-key-custody-evidence-exists",
      status: evidence.data && !evidence.error ? "passed" : "failed",
      title: "Auth key custody evidence artifact exists"
    },
    {
      details: gate,
      name: "auth-key-custody-evidence-valid",
      status: gate.status === "valid" ? "passed" : "failed",
      title: "Auth key custody evidence proves Clerk JWT, session-secret, and Worker secret boundaries"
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
      tool: "scripts/verify/enterprise-auth-key-custody-contract.mjs"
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
      tool: "scripts/verify/enterprise-auth-key-custody-contract.mjs"
    }),
    reportPath,
    results: [
      {
        details: {
          error: redactError(error instanceof Error ? error.message : String(error))
        },
        name: "auth-key-custody-contract-exception",
        status: "failed",
        title: "Auth key custody contract raised an exception"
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
