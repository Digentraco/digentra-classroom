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
export const DEFAULT_CLOUDFLARE_APPROVAL_EVIDENCE_TEMPLATE_PATH =
  "work/cloudflare-production-approval-evidence.template.json";
const defaultSignedArtifactEvidencePath = "work/enterprise-signed-artifacts-evidence.json";
const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/cloudflare-deployment-contract-report.json",
  "work/cloudflare-api-worker-contract-report.json",
  "work/cloudflare-api-worker-domain-ownership-report.json",
  "work/cloudflare-hyperdrive-live-report.json",
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/enterprise-database-promotion-evidence-report.json",
  "work/database-operations-evidence-archive-report.json",
  "work/enterprise-signed-artifacts-report.json",
  "work/enterprise-secops-provenance-report.json",
  "work/cloudflare-wrangler-lock-report.json"
];
const requiredCandidateEnvKeys = [
  "CLOUDFLARE_API_WORKER_NAME",
  "CLOUDFLARE_API_WORKER_VERSION_ID",
  "CLOUDFLARE_CHANGE_TICKET",
  "CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID",
  "CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID",
  "CLOUDFLARE_ROUTE_PATTERN",
  "CLOUDFLARE_WORKER_NAME",
  "CLOUDFLARE_WORKER_VERSION_ID",
  "GITHUB_SHA"
];
const requiredExternalApprovalEnvKeys = [
  "CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY"
];

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function envValue(env, key) {
  return env[key]?.trim();
}

function envPresence(env, keys) {
  return keys.map((key) => ({
    key,
    present: nonEmptyString(envValue(env, key))
  }));
}

function missingEnvKeys(env, keys) {
  return envPresence(env, keys)
    .filter((entry) => !entry.present)
    .map((entry) => entry.key);
}

function hasReadViolation(readViolations, prefix) {
  return readViolations.some((violation) => violation.startsWith(prefix));
}

function addAction(actions, condition, action) {
  if (condition) {
    actions.add(action);
  }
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

function placeholderSha256(label) {
  return `sha256:REPLACE_WITH_${label}_SHA256`;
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

export function buildCloudflareApprovalEvidenceTemplate({
  apiWorkerBundleSha256 = placeholderSha256("API_WORKER_BUNDLE"),
  edgeWorkerBundleSha256 = placeholderSha256("EDGE_WORKER_BUNDLE"),
  env = process.env,
  expiresAt = "REPLACE_WITH_EXPIRY_ISO8601_WITHIN_7_DAYS",
  generatedAt = new Date().toISOString(),
  signedArtifactEvidenceSha256 = placeholderSha256("SIGNED_ARTIFACT_EVIDENCE")
} = {}) {
  const candidate = buildCloudflareApprovalCandidateManifest({
    apiWorkerBundleSha256,
    edgeWorkerBundleSha256,
    env
  });

  return {
    approvalId: "cloudflare_approval_template_replace",
    approvalModel: "external_signed_approval",
    approvedBy: "REPLACE_WITH_APPROVAL_COORDINATOR_ID",
    approvers: [
      {
        approvedAt: "REPLACE_WITH_SECURITY_APPROVAL_ISO8601",
        identity: "REPLACE_WITH_SECURITY_APPROVER_ID",
        mfaVerified: true,
        role: "security"
      },
      {
        approvedAt: "REPLACE_WITH_PLATFORM_APPROVAL_ISO8601",
        identity: "REPLACE_WITH_PLATFORM_APPROVER_ID",
        mfaVerified: true,
        role: "platform"
      }
    ],
    artifactDigests: {
      cloudflareApiWorkerBundleSha256: candidate.apiWorkerVersion.bundleSha256,
      cloudflareWorkerBundleSha256: candidate.workerVersion.bundleSha256,
      signedArtifactEvidenceSha256
    },
    changeTicket: candidate.approvals.changeTicket || "CHG-REPLACE-WITH-APPROVED-TICKET",
    expiresAt,
    generatedAt,
    gitCommitSha: candidate.gitCommitSha || "REPLACE_WITH_GITHUB_SHA",
    instructions: {
      protectedEnvironmentVariable: "Set the completed signed JSON as CLOUDFLARE_PRODUCTION_APPROVAL_EVIDENCE_JSON.",
      signingPolicy: "Sign the canonical payload with the approved release-signing private key outside this repository.",
      targetPolicy: "Regenerate this evidence after API and edge Worker candidate version ids and bundle digests are final."
    },
    preventSelfReview: true,
    productionTargets: {
      apiWorkerName: candidate.environment.apiWorkerName || "REPLACE_WITH_API_WORKER_NAME",
      apiWorkerVersionId: candidate.apiWorkerVersion.versionId || "REPLACE_WITH_API_WORKER_VERSION_ID",
      githubEnvironment: "cloudflare-production",
      previousApiWorkerVersionId:
        candidate.rollback.apiPreviousVersionId || "REPLACE_WITH_PREVIOUS_API_WORKER_VERSION_ID",
      previousWorkerVersionId:
        candidate.rollback.previousVersionId || "REPLACE_WITH_PREVIOUS_EDGE_WORKER_VERSION_ID",
      routePattern: candidate.environment.routePattern || "REPLACE_WITH_PRODUCTION_ROUTE_PATTERN",
      workerName: candidate.environment.workerName || "REPLACE_WITH_EDGE_WORKER_NAME",
      workerVersionId: candidate.workerVersion.versionId || "REPLACE_WITH_EDGE_WORKER_VERSION_ID"
    },
    requestedBy: "REPLACE_WITH_RELEASE_REQUESTER_ID",
    reviewerCount: 2,
    schema: "digentra-cloudflare-production-approval-v1",
    signature: {
      algorithm: "RS256",
      payloadSha256: placeholderSha256("CANONICAL_APPROVAL_PAYLOAD"),
      publicKeySha256: placeholderSha256("APPROVAL_PUBLIC_KEY"),
      signatureBase64: "REPLACE_WITH_RS256_SIGNATURE_BASE64",
      signedAt: "REPLACE_WITH_SIGNATURE_ISO8601"
    },
    sourceReports: candidate.sourceReports,
    templateOnly: true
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

/**
 * @param {{
 *   apiWorkerBundle?: { bytes?: number, sha256?: string },
 *   approvalEvidencePath?: string,
 *   edgeWorkerBundle?: { bytes?: number, sha256?: string },
 *   env?: NodeJS.ProcessEnv,
 *   githubEnvironment?: { valid?: boolean, violations?: string[] },
 *   readViolations?: string[],
 *   selectedApprovalModel?: string,
 *   signedArtifactEvidencePath?: string,
 *   validation?: { externalApproval?: { valid?: boolean, violations?: string[] } }
 * }} options
 */
export function buildCloudflareApprovalPreflightSummary({
  apiWorkerBundle,
  approvalEvidencePath = defaultApprovalEvidencePath,
  edgeWorkerBundle,
  env = process.env,
  githubEnvironment,
  readViolations = [],
  selectedApprovalModel,
  signedArtifactEvidencePath = defaultSignedArtifactEvidencePath,
  validation
}) {
  const externalApprovalRequired =
    selectedApprovalModel === "external_signed_approval" || githubEnvironment?.valid !== true;
  const missingCandidateEnvKeys = missingEnvKeys(env, requiredCandidateEnvKeys);
  const missingExternalApprovalEnvKeys = externalApprovalRequired
    ? missingEnvKeys(env, requiredExternalApprovalEnvKeys)
    : [];
  const signedArtifactReadFailed = hasReadViolation(
    readViolations,
    "cloudflare_signed_artifact_evidence_read_failed:"
  );
  const externalApprovalReadFailed = hasReadViolation(
    readViolations,
    "cloudflare_external_approval_evidence_read_failed:"
  );
  const apiWorkerBundleReadFailed = hasReadViolation(
    readViolations,
    "cloudflare_api_worker_dry_run_bundle_read_failed:"
  );
  const edgeWorkerBundleReadFailed = hasReadViolation(
    readViolations,
    "cloudflare_edge_worker_dry_run_bundle_read_failed:"
  );
  const nextActions = new Set();

  addAction(
    nextActions,
    githubEnvironment?.valid !== true,
    "Configure native GitHub required reviewers for cloudflare-production, or use the signed external approval fallback."
  );
  addAction(
    nextActions,
    githubEnvironment?.valid !== true && selectedApprovalModel !== "external_signed_approval",
    "Set CLOUDFLARE_APPROVAL_MODEL=external_signed_approval when native GitHub environment protection is unavailable."
  );
  addAction(
    nextActions,
    missingCandidateEnvKeys.length > 0,
    "Run the protected workflow through both Worker version upload/resolve steps before the approval gate."
  );
  addAction(
    nextActions,
    missingExternalApprovalEnvKeys.length > 0,
    "Set CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY from the approved release-signing public key."
  );
  addAction(
    nextActions,
    externalApprovalRequired && externalApprovalReadFailed,
    `Materialize signed approval evidence at ${approvalEvidencePath} before running the approval gate.`
  );
  addAction(
    nextActions,
    signedArtifactReadFailed,
    `Download or materialize signed artifact evidence at ${signedArtifactEvidencePath}.`
  );
  addAction(
    nextActions,
    apiWorkerBundleReadFailed,
    "Run the API Worker Wrangler version dry-run into work/cloudflare-api-worker-dry-run."
  );
  addAction(
    nextActions,
    edgeWorkerBundleReadFailed,
    "Run the edge Worker Wrangler version dry-run into work/cloudflare-worker-dry-run."
  );
  addAction(
    nextActions,
    validation?.externalApproval?.violations?.includes("cloudflare_external_approval_target_mismatch"),
    "Regenerate approval evidence for the exact resolved API Worker and edge Worker candidate version ids."
  );
  addAction(
    nextActions,
    validation?.externalApproval?.violations?.includes("cloudflare_external_approval_artifact_digest_mismatch"),
    "Regenerate approval evidence after the signed-artifact and Worker dry-run bundle digests are final."
  );
  addAction(
    nextActions,
    validation?.externalApproval?.violations?.includes("cloudflare_external_approval_signature_invalid"),
    "Re-sign the approval evidence with the approved release-signing private key."
  );

  return {
    candidateEnvironment: {
      missing: missingCandidateEnvKeys,
      present: requiredCandidateEnvKeys.length - missingCandidateEnvKeys.length,
      required: requiredCandidateEnvKeys
    },
    evidenceInputs: [
      {
        name: "signed-artifact-evidence",
        path: signedArtifactEvidencePath,
        ready: !signedArtifactReadFailed
      },
      {
        name: "external-approval-evidence",
        path: approvalEvidencePath,
        required: externalApprovalRequired,
        ready: !externalApprovalRequired || !externalApprovalReadFailed
      },
      {
        bytes: apiWorkerBundle?.bytes,
        name: "api-worker-dry-run-bundle",
        path: "work/cloudflare-api-worker-dry-run",
        ready: Boolean(apiWorkerBundle?.sha256)
      },
      {
        bytes: edgeWorkerBundle?.bytes,
        name: "edge-worker-dry-run-bundle",
        path: "work/cloudflare-worker-dry-run",
        ready: Boolean(edgeWorkerBundle?.sha256)
      }
    ],
    externalApprovalEnvironment: {
      missing: missingExternalApprovalEnvKeys,
      present: requiredExternalApprovalEnvKeys.length - missingExternalApprovalEnvKeys.length,
      required: externalApprovalRequired ? requiredExternalApprovalEnvKeys : []
    },
    externalApprovalRequired,
    nextActions: [...nextActions],
    secretMaterialIncluded: false,
    selectedApprovalModel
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
  const readViolations = /** @type {string[]} */ ([]);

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
  const preflight = buildCloudflareApprovalPreflightSummary({
    apiWorkerBundle,
    approvalEvidencePath,
    edgeWorkerBundle,
    env: process.env,
    githubEnvironment,
    readViolations,
    selectedApprovalModel,
    signedArtifactEvidencePath,
    validation
  });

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
    preflight,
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
    nextActions: preflight.nextActions,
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
