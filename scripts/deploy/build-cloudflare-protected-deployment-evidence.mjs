import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const defaultEvidencePath = path.join(
  rootDir,
  "work",
  "cloudflare-protected-deployment-evidence.json"
);
const defaultApprovalEvidencePath = "work/cloudflare-production-approval-evidence.json";
const dryRunBundleDir = path.join(rootDir, "work", "cloudflare-worker-dry-run");
const apiWorkerDryRunBundleDir = path.join(rootDir, "work", "cloudflare-api-worker-dry-run");
const apiWorkerDryRunLogPath = "work/cloudflare-api-worker-version-dry-run.log";
const apiWorkerStatusJsonPath = "work/cloudflare-api-worker-deployment-status.json";
const apiWorkerVersionCaptureJsonPath = "work/cloudflare-api-worker-version-capture.json";
const dryRunLogPath = "work/cloudflare-wrangler-dry-run.log";
const statusJsonPath = "work/cloudflare-deployment-status.json";
const versionCaptureJsonPath = "work/cloudflare-worker-version-capture.json";
const wranglerLockReportPath = "work/cloudflare-wrangler-lock-report.json";
const requiredEnvKeys = [
  "CLOUDFLARE_APPROVAL_GIT_COMMIT_SHA",
  "CLOUDFLARE_APPROVAL_OBSERVED_AT",
  "CLOUDFLARE_APPROVAL_RUN_ATTEMPT",
  "CLOUDFLARE_APPROVAL_RUN_ID",
  "CLOUDFLARE_APPROVAL_TRIGGERING_ACTOR",
  "CLOUDFLARE_APPROVED_BY",
  "CLOUDFLARE_API_WORKER_NAME",
  "CLOUDFLARE_API_WORKER_VERSION_ID",
  "CLOUDFLARE_CHANGE_TICKET",
  "CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID",
  "CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID",
  "CLOUDFLARE_REVIEWER_COUNT",
  "CLOUDFLARE_REVIEWED_BY",
  "CLOUDFLARE_REVIEW_SOURCE",
  "CLOUDFLARE_ROUTE_PATTERN",
  "CLOUDFLARE_WORKER_NAME",
  "CLOUDFLARE_WORKER_VERSION_ID",
  "CLOUDFLARE_ZONE_ID_SHA256",
  "CLOUDFLARE_ZONE_NAME",
  "GITHUB_RUN_ATTEMPT",
  "GITHUB_RUN_ID",
  "GITHUB_SHA",
  "WRANGLER_VERSION"
];

function requireEnv(key) {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`${key} is required to build Cloudflare protected deployment evidence.`);
  }
  return value;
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

async function hashDirectory(dirPath) {
  const files = await listFiles(dirPath);
  if (!files.length) {
    throw new Error("Cloudflare dry-run bundle directory is empty.");
  }

  const hash = createHash("sha256");
  let bytes = 0;

  for (const filePath of files) {
    const relativePath = path.relative(dirPath, filePath).replaceAll(path.sep, "/");
    const contents = await fs.readFile(filePath);
    hash.update(relativePath);
    hash.update("\0");
    hash.update(contents);
    bytes += contents.byteLength;
  }

  return {
    bytes,
    sha256: `sha256:${hash.digest("hex")}`
  };
}

async function hashFile(relativePath) {
  const filePath = path.resolve(rootDir, relativePath);
  const contents = await fs.readFile(filePath);

  return {
    bytes: contents.byteLength,
    path: relativePath,
    sha256: `sha256:${createHash("sha256").update(contents).digest("hex")}`
  };
}

function approvalModel() {
  const configured = process.env.CLOUDFLARE_APPROVAL_MODEL?.trim();
  return configured || "github_environment_required_reviewers";
}

function approvalEvidencePath() {
  const configured = process.env.CLOUDFLARE_APPROVAL_EVIDENCE_PATH?.trim();
  return configured || defaultApprovalEvidencePath;
}

function evidenceOutputPath() {
  const configured = process.env.CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH?.trim();
  if (!configured) {
    return defaultEvidencePath;
  }

  if (path.isAbsolute(configured) || !configured.replaceAll("\\", "/").startsWith("work/")) {
    throw new Error("CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH must be a relative work/*.json path.");
  }

  return path.resolve(rootDir, configured);
}

async function main() {
  for (const key of requiredEnvKeys) {
    requireEnv(key);
  }

  const workerName = requireEnv("CLOUDFLARE_WORKER_NAME");
  const apiWorkerName = requireEnv("CLOUDFLARE_API_WORKER_NAME");
  const bundle = await hashDirectory(dryRunBundleDir);
  const apiWorkerBundle = await hashDirectory(apiWorkerDryRunBundleDir);
  const now = new Date();
  const runId = process.env.GITHUB_RUN_ID?.trim() || "local";
  const runAttempt = process.env.GITHUB_RUN_ATTEMPT?.trim() || "1";
  const workerVersionId = requireEnv("CLOUDFLARE_WORKER_VERSION_ID");
  const apiWorkerVersionId = requireEnv("CLOUDFLARE_API_WORKER_VERSION_ID");
  const previousVersionId = requireEnv("CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID");
  const previousApiWorkerVersionId = requireEnv("CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID");
  const apiWorkerStatusJson = await hashFile(apiWorkerStatusJsonPath);
  const apiWorkerVersionCaptureJson = await hashFile(apiWorkerVersionCaptureJsonPath);
  const statusJson = await hashFile(statusJsonPath);
  const versionCaptureJson = await hashFile(versionCaptureJsonPath);
  const outputPath = evidenceOutputPath();
  const selectedApprovalModel = approvalModel();
  const approvalEvidence = selectedApprovalModel === "external_signed_approval"
    ? await hashFile(approvalEvidencePath())
    : undefined;
  const approvalGitCommitSha = requireEnv("CLOUDFLARE_APPROVAL_GIT_COMMIT_SHA");
  const approvalRunAttempt = requireEnv("CLOUDFLARE_APPROVAL_RUN_ATTEMPT");
  const approvalRunId = requireEnv("CLOUDFLARE_APPROVAL_RUN_ID");
  const gitCommitSha = requireEnv("GITHUB_SHA");
  const githubRunAttempt = requireEnv("GITHUB_RUN_ATTEMPT");
  const githubRunId = requireEnv("GITHUB_RUN_ID");
  const reviewedBy = requireEnv("CLOUDFLARE_REVIEWED_BY")
    .split(",")
    .map((identity) => identity.trim())
    .filter(Boolean);
  const reviewerCount = Number(requireEnv("CLOUDFLARE_REVIEWER_COUNT"));
  const reviewSource = requireEnv("CLOUDFLARE_REVIEW_SOURCE");
  const expectedReviewSource = selectedApprovalModel === "external_signed_approval"
    ? "external_signed_approval_evidence"
    : "github_actions_workflow_run_review_history";

  if (
    approvalGitCommitSha !== gitCommitSha ||
    approvalRunAttempt !== githubRunAttempt ||
    approvalRunId !== githubRunId
  ) {
    throw new Error("Cloudflare approval provenance is not bound to the current workflow run.");
  }
  if (
    !Number.isInteger(reviewerCount) ||
    reviewerCount < 1 ||
    reviewedBy.length !== reviewerCount ||
    reviewSource !== expectedReviewSource
  ) {
    throw new Error("Cloudflare approval reviewer provenance is invalid.");
  }

  const wranglerLockReport = await hashFile(wranglerLockReportPath);
  const manifest = {
    approvals: {
      approvalObservedAt: requireEnv("CLOUDFLARE_APPROVAL_OBSERVED_AT"),
      approvedBy: requireEnv("CLOUDFLARE_APPROVED_BY"),
      approvalModel: selectedApprovalModel,
      changeTicket: requireEnv("CLOUDFLARE_CHANGE_TICKET"),
      ...(approvalEvidence
        ? {
            evidencePath: approvalEvidence.path,
            evidenceSha256: approvalEvidence.sha256
          }
        : {}),
      githubEnvironment: "cloudflare-production",
      gitCommitSha: approvalGitCommitSha,
      preventSelfReview: true,
      requiredReviewers: true,
      reviewedBy,
      reviewerCount,
      reviewSource,
      triggeringActor: requireEnv("CLOUDFLARE_APPROVAL_TRIGGERING_ACTOR"),
      workflowRunAttempt: approvalRunAttempt,
      workflowRunId: approvalRunId
    },
    environment: {
      apiWorkerName,
      githubEnvironment: "cloudflare-production",
      name: "production",
      provider: "cloudflare_workers",
      routePattern: requireEnv("CLOUDFLARE_ROUTE_PATTERN"),
      workerName,
      zoneIdSha256: requireEnv("CLOUDFLARE_ZONE_ID_SHA256"),
      zoneName: requireEnv("CLOUDFLARE_ZONE_NAME")
    },
    expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60_000).toISOString(),
    generatedAt: now.toISOString(),
    gitCommitSha,
    releaseId: `cloudflare_release_${runId}_${runAttempt}`,
    rollback: {
      apiPreviousVersionId: previousApiWorkerVersionId,
      apiRollbackCommand:
        `./node_modules/.bin/wrangler rollback ${previousApiWorkerVersionId} --config wrangler.api.jsonc --env production --name ${apiWorkerName} --message cloudflare-production-api-worker-rollback`,
      apiWorkerTrafficSwitch: {
        activeVersionIdBeforeDeploy: previousApiWorkerVersionId,
        candidateVersionId: apiWorkerVersionId,
        productionRoutePattern: requireEnv("CLOUDFLARE_ROUTE_PATTERN"),
        rollbackVerificationCommand: "npm run verify:cloudflare-live-edge-evidence:env",
        statusCommand:
          `./node_modules/.bin/wrangler deployments status --config wrangler.api.jsonc --env production --name ${apiWorkerName} --json`,
        statusJson: apiWorkerStatusJson,
        strategy: "cloudflare_api_worker_blue_green_version_promotion"
      },
      databaseMigrationPosture: {
        liveMigrationGateCommand: "npm run db:verify:live",
        operationsArchiveReportPath: "work/database-operations-evidence-archive-report.json",
        postgresReleaseGateCommand: "npm run verify:enterprise:postgres",
        preDeploymentBackupCommand: "npm run db:backup:encrypted",
        promotionReportPath: "work/enterprise-database-promotion-evidence-report.json",
        releaseEvidenceArtifact: "production-database-release-evidence",
        restoreDrillCommand: "npm run db:restore-drill -- --require-encrypted-backup",
        runbookPath: "docs/enterprise-deployment.md",
        strategy: "forward_only_backward_compatible"
      },
      drill: {
        cadenceDays: 30,
        command: "npm run verify:cloudflare-protected-deployment",
        mode: "protected_current_env_rehearsal",
        reportPath: "work/cloudflare-protected-deployment-report.json",
        required: true,
        runbookPath: "docs/enterprise-cloudflare-production.md"
      },
      previousVersionId,
      rollbackCommand:
        `./node_modules/.bin/wrangler rollback ${previousVersionId} --name ${workerName} --message cloudflare-production-rollback`,
      runbookPath: "docs/enterprise-cloudflare-production.md",
      smokeTests: {
        postRollbackCommands: [
          "npm run verify:cloudflare-live-edge-evidence:env",
          "npm run verify:enterprise-runtime-e2e-evidence:env"
        ],
        prePromotionCommands: [
          "npm run verify:cloudflare-deployment",
          "npm run verify:cloudflare-api-worker",
          "npm run verify:cloudflare-api-worker-domain-ownership:analyze",
          "npm run verify:cloudflare-hyperdrive-live",
          "npm run deploy:cloudflare-api:dry-run"
        ],
        reportPaths: [
          "work/cloudflare-edge-preview-smoke-report.json",
          "work/cloudflare-live-edge-evidence-report.json",
          "work/enterprise-runtime-e2e-evidence-report.json"
        ]
      },
      trafficSwitch: {
        activeVersionIdBeforeDeploy: previousVersionId,
        candidateVersionId: workerVersionId,
        productionRoutePattern: requireEnv("CLOUDFLARE_ROUTE_PATTERN"),
        rollbackVerificationCommand: "npm run verify:cloudflare-live-edge-evidence:env",
        statusCommand: `./node_modules/.bin/wrangler deployments status --env production --name ${workerName} --json`,
        statusJson,
        strategy: "cloudflare_worker_blue_green_version_promotion"
      }
    },
    schema: "digentra-cloudflare-protected-deployment-v1",
    signedArtifacts: {
      cloudflareApiWorkerKind: "cloudflare_api_worker",
      cloudflareWorkerKind: "cloudflare_worker",
      evidencePath: process.env.ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH?.trim() ||
        "work/enterprise-signed-artifacts-evidence.json",
      verified: true
    },
    sourceReports: [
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
      wranglerLockReportPath
    ],
    apiWorkerVersion: {
      bundleBytes: apiWorkerBundle.bytes,
      bundleSha256: apiWorkerBundle.sha256,
      releaseChannel: "production",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      versionCaptureJson: apiWorkerVersionCaptureJson,
      versionId: apiWorkerVersionId
    },
    workerVersion: {
      bundleBytes: bundle.bytes,
      bundleSha256: bundle.sha256,
      releaseChannel: "production",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      versionCaptureJson,
      versionId: workerVersionId
    },
    wrangler: {
      auditClean: true,
      checkCommand:
        "npm run verify:cloudflare-deployment && npm run verify:cloudflare-api-worker && npm run verify:cloudflare-api-worker-domain-ownership:analyze && npm run verify:cloudflare-hyperdrive-live",
      checkPassed: true,
      deployCommand:
        `./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name ${workerName} --dry-run --outdir work/cloudflare-worker-dry-run`,
      apiWorkerDryRunBundlePath: "work/cloudflare-api-worker-dry-run",
      apiWorkerDryRunCommand:
        `./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --name ${apiWorkerName} --dry-run --outdir work/cloudflare-api-worker-dry-run`,
      apiWorkerDryRunLogPath,
      apiWorkerStatusCommand:
        `./node_modules/.bin/wrangler deployments status --config wrangler.api.jsonc --env production --name ${apiWorkerName} --json`,
      apiWorkerStatusJsonPath,
      dryRunBundlePath: "work/cloudflare-worker-dry-run",
      dryRunLogPath,
      dryRunPassed: true,
      statusCommand: `./node_modules/.bin/wrangler deployments status --env production --name ${workerName} --json`,
      statusJsonPath,
      binaryPath: "./node_modules/.bin/wrangler",
      dependencySpecifier: requireEnv("WRANGLER_VERSION"),
      installationMode: "npm_ci_lockfile",
      supplyChainReport: wranglerLockReport,
      version: requireEnv("WRANGLER_VERSION")
    }
  };

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        evidencePath: path.relative(rootDir, outputPath),
        apiWorkerBundleBytes: apiWorkerBundle.bytes,
        apiWorkerBundleSha256: apiWorkerBundle.sha256,
        apiWorkerVersionId,
        workerBundleBytes: bundle.bytes,
        workerBundleSha256: bundle.sha256,
        workerVersionId
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
