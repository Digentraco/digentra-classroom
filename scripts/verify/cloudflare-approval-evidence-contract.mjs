import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  runGitHubEnvironmentProtectionProbe,
  validateCloudflareProtectedApprovalPolicy,
  validateExternalCloudflareApprovalEvidence
} from "./cloudflare-protected-deployment-contract.mjs";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-approval-evidence-report.json");
const defaultApprovalEvidencePath = "work/cloudflare-production-approval-evidence.json";
const defaultSignedArtifactEvidencePath = "work/enterprise-signed-artifacts-evidence.json";
const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/cloudflare-deployment-contract-report.json",
  "work/cloudflare-api-worker-contract-report.json",
  "work/cloudflare-hyperdrive-live-report.json",
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/enterprise-database-promotion-evidence-report.json",
  "work/database-operations-evidence-archive-report.json",
  "work/enterprise-signed-artifacts-report.json",
  "work/enterprise-secops-provenance-report.json"
];

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function envValue(env, key) {
  return env[key]?.trim();
}

function isWorkJsonPath(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  return (
    !path.isAbsolute(normalized) &&
    normalized.startsWith("work/") &&
    !normalized.includes("..") &&
    normalized.endsWith(".json")
  );
}

function sha256OfString(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

async function listFiles(dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(entryPath));
      continue;
    }

    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files.sort();
}

async function hashDirectory(relativePath) {
  const dirPath = path.resolve(rootDir, relativePath);
  const files = await listFiles(dirPath);
  if (!files.length) {
    throw new Error(`${relativePath} is empty.`);
  }

  const hash = createHash("sha256");
  let bytes = 0;

  for (const filePath of files) {
    const relativeFilePath = path.relative(dirPath, filePath).replaceAll(path.sep, "/");
    const contents = await fs.readFile(filePath);
    hash.update(relativeFilePath);
    hash.update("\0");
    hash.update(contents);
    bytes += contents.byteLength;
  }

  return {
    bytes,
    sha256: `sha256:${hash.digest("hex")}`
  };
}

async function readEvidenceJson(relativePath) {
  if (!isWorkJsonPath(relativePath)) {
    throw new Error(`${relativePath} must be a relative work/*.json path.`);
  }

  const contents = await fs.readFile(path.resolve(rootDir, relativePath), "utf8");
  return {
    contents,
    json: JSON.parse(contents),
    sha256: sha256OfString(contents)
  };
}

export function buildCloudflareApprovalCandidateManifest({
  apiWorkerBundleSha256,
  edgeWorkerBundleSha256,
  env = process.env
}) {
  return {
    approvals: {
      changeTicket: envValue(env, "CLOUDFLARE_CHANGE_TICKET")
    },
    apiWorkerVersion: {
      bundleSha256: apiWorkerBundleSha256,
      versionId: envValue(env, "CLOUDFLARE_API_WORKER_VERSION_ID")
    },
    environment: {
      apiWorkerName: envValue(env, "CLOUDFLARE_API_WORKER_NAME"),
      routePattern: envValue(env, "CLOUDFLARE_ROUTE_PATTERN"),
      workerName: envValue(env, "CLOUDFLARE_WORKER_NAME")
    },
    gitCommitSha: envValue(env, "GITHUB_SHA"),
    rollback: {
      apiPreviousVersionId: envValue(env, "CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID"),
      previousVersionId: envValue(env, "CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID")
    },
    sourceReports: requiredSourceReports,
    workerVersion: {
      bundleSha256: edgeWorkerBundleSha256,
      versionId: envValue(env, "CLOUDFLARE_WORKER_VERSION_ID")
    }
  };
}

export function validateCloudflareApprovalCandidate({
  approvalEvidence,
  approvalEvidenceSha256,
  apiWorkerBundleSha256,
  edgeWorkerBundleSha256,
  env = process.env,
  githubEnvironment,
  now,
  publicKeyPem,
  signedArtifactEvidenceSha256
}) {
  const candidateManifest = buildCloudflareApprovalCandidateManifest({
    apiWorkerBundleSha256,
    edgeWorkerBundleSha256,
    env
  });
  const externalApproval = approvalEvidence
    ? validateExternalCloudflareApprovalEvidence(
        approvalEvidence,
        candidateManifest,
        {
          approvalEvidenceSha256,
          now,
          publicKeyPem,
          signedArtifactEvidenceSha256
        }
      )
    : {
        valid: false,
        violations: ["cloudflare_external_approval_evidence_missing"]
      };
  const approvalPolicy = validateCloudflareProtectedApprovalPolicy({
    externalApproval,
    githubEnvironment
  });

  return {
    approvalPolicy,
    candidateManifest,
    externalApproval,
    valid: approvalPolicy.valid
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const approvalEvidencePath = envValue(process.env, "CLOUDFLARE_APPROVAL_EVIDENCE_PATH") ||
    defaultApprovalEvidencePath;
  const signedArtifactEvidencePath =
    envValue(process.env, "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH") ||
    defaultSignedArtifactEvidencePath;
  const selectedApprovalModel =
    envValue(process.env, "CLOUDFLARE_APPROVAL_MODEL") ||
    "github_environment_required_reviewers";
  const githubEnvironment = runGitHubEnvironmentProtectionProbe();
  let approvalEvidence;
  let approvalEvidenceSha256;
  let signedArtifactEvidenceSha256;
  const readViolations = [];

  try {
    signedArtifactEvidenceSha256 = (await readEvidenceJson(signedArtifactEvidencePath)).sha256;
  } catch (error) {
    readViolations.push(`cloudflare_signed_artifact_evidence_read_failed:${error.message}`);
  }

  if (selectedApprovalModel === "external_signed_approval" || !githubEnvironment.valid) {
    try {
      const evidence = await readEvidenceJson(approvalEvidencePath);
      approvalEvidence = evidence.json;
      approvalEvidenceSha256 = evidence.sha256;
    } catch (error) {
      readViolations.push(`cloudflare_external_approval_evidence_read_failed:${error.message}`);
    }
  }

  let apiWorkerBundle;
  let edgeWorkerBundle;
  try {
    apiWorkerBundle = await hashDirectory("work/cloudflare-api-worker-dry-run");
  } catch (error) {
    readViolations.push(`cloudflare_api_worker_dry_run_bundle_read_failed:${error.message}`);
  }
  try {
    edgeWorkerBundle = await hashDirectory("work/cloudflare-worker-dry-run");
  } catch (error) {
    readViolations.push(`cloudflare_edge_worker_dry_run_bundle_read_failed:${error.message}`);
  }

  const validation = validateCloudflareApprovalCandidate({
    approvalEvidence,
    approvalEvidenceSha256,
    apiWorkerBundleSha256: apiWorkerBundle?.sha256,
    edgeWorkerBundleSha256: edgeWorkerBundle?.sha256,
    env: process.env,
    githubEnvironment,
    publicKeyPem: envValue(process.env, "CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY"),
    signedArtifactEvidenceSha256
  });
  if (readViolations.length) {
    validation.valid = false;
    validation.approvalPolicy = {
      ...validation.approvalPolicy,
      valid: false,
      violations: [
        ...validation.approvalPolicy.violations,
        ...readViolations
      ]
    };
  }

  const results = [
    {
      details: githubEnvironment,
      name: "cloudflare-github-environment-protection",
      status: githubEnvironment.valid ? "passed" : "failed",
      title: "Cloudflare production GitHub environment has required reviewer protection"
    },
    {
      details: validation.externalApproval,
      name: "cloudflare-external-signed-approval",
      status: validation.externalApproval.valid ? "passed" : "failed",
      title: "External Cloudflare production approval evidence is signed and candidate-bound"
    },
    {
      details: validation.approvalPolicy,
      name: "cloudflare-pre-promotion-approval-policy",
      status: validation.approvalPolicy.valid ? "passed" : "failed",
      title: "Cloudflare production promotion is approved before Worker deploy"
    }
  ];
  const failedRequired = results.filter((result) =>
    result.name === "cloudflare-pre-promotion-approval-policy" &&
    result.status === "failed"
  );
  const report = {
    approvalEvidencePath,
    check: "pre_promotion",
    generatedAt: new Date().toISOString(),
    ok: failedRequired.length === 0,
    reportPath,
    results,
    selectedApprovalModel,
    summary: {
      failed: results.filter((result) => result.status === "failed").length,
      passed: results.filter((result) => result.status === "passed").length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    ok: report.ok,
    reportPath,
    selectedApprovalModel,
    summary: report.summary,
    checks: results.map((result) => ({
      name: result.name,
      status: result.status
    }))
  }, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
