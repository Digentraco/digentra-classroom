import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const reportPath = path.join(rootDir, "work", "cloudflare-protected-deployment-report.json");
const defaultEvidencePath = path.join(
  rootDir,
  "work",
  "cloudflare-protected-deployment-evidence.json"
);
const evidenceSchema = "digentra-cloudflare-protected-deployment-v1";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 24;
const maxEvidenceValidityDays = 7;
const requiredWorkflowTokens = [
  "workflow_dispatch:",
  "cloudflare-protected-deployment:",
  "environment: cloudflare-production",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH: work/cloudflare-protected-deployment-evidence.json",
  "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: \"true\"",
  "npm run verify:cloudflare-deployment",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run verify:enterprise-production-config:env",
  "npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --dry-run --outdir work/cloudflare-worker-dry-run",
  "npm run deploy:cloudflare-api:dry-run",
  "npx wrangler@latest deployments status --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json",
  "npm run verify:cloudflare-protected-deployment",
  "cloudflare-protected-deployment-evidence",
  "work/cloudflare-protected-deployment-report.json",
  "work/cloudflare-protected-deployment-evidence.json",
  "work/cloudflare-worker-dry-run"
];
const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/cloudflare-deployment-contract-report.json",
  "work/cloudflare-api-worker-contract-report.json",
  "work/cloudflare-hyperdrive-live-report.json",
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/enterprise-signed-artifacts-report.json",
  "work/enterprise-secops-provenance-report.json"
];
const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\bCFPAT-[A-Za-z0-9_-]{20,}\b/u
];
const forbiddenKeyPattern =
  /(?:api[_-]?key|authorization|bearer|client[_-]?secret|credential|database[_-]?url|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function parseTimestamp(value) {
  if (!nonEmptyString(value)) {
    return undefined;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isNotFutureTimestamp(value, now) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= maxFutureSkewMinutes * 60_000
  );
}

function hasGitCommitSha(value) {
  return typeof value === "string" && /^[a-f0-9]{40}$/u.test(value);
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function hasChangeTicket(value) {
  return typeof value === "string" && /^CHG-\d{3,}$/u.test(value);
}

function isWorkerVersionId(value) {
  return typeof value === "string" &&
    (
      /^worker_version_[a-z0-9_-]{8,}$/u.test(value) ||
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(value)
    );
}

function findSignedCloudflareWorkerArtifact(signedArtifactEvidence) {
  if (
    !isRecord(signedArtifactEvidence) ||
    signedArtifactEvidence.schema !== "digentra-signed-deployment-artifacts-v1" ||
    !Array.isArray(signedArtifactEvidence.artifacts)
  ) {
    return undefined;
  }

  return signedArtifactEvidence.artifacts.find((artifact) =>
    isRecord(artifact) && artifact.kind === "cloudflare_worker"
  );
}

function signedCloudflareWorkerArtifactDigest(signedArtifactEvidence) {
  const artifact = findSignedCloudflareWorkerArtifact(signedArtifactEvidence);

  return isRecord(artifact) && hasSha256(artifact.sha256) ? artifact.sha256 : undefined;
}

function signedArtifactEvidenceMatchesDeployment(manifest, signedArtifactEvidence) {
  const artifact = findSignedCloudflareWorkerArtifact(signedArtifactEvidence);
  const bundleSha256 = manifest?.workerVersion?.bundleSha256;

  return (
    isRecord(artifact) &&
    hasSha256(bundleSha256) &&
    artifact.sha256 === bundleSha256 &&
    artifact.attestation?.subjectDigest === bundleSha256 &&
    artifact.attestation?.verified === true &&
    signedArtifactEvidence?.gitCommitSha === manifest?.gitCommitSha
  );
}

function isEvidencePath(value, { allowBundle = false } = {}) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  const allowedExtensions = allowBundle
    ? [".json", ".log", ".txt", ".tar", ".tgz", ".zip"]
    : [".json", ".md", ".sarif"];

  return (
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    !/^https?:\/\//iu.test(normalized) &&
    normalized.startsWith("work/") &&
    allowedExtensions.some((extension) => normalized.endsWith(extension))
  );
}

function isWorkDirectoryPath(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  return (
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    normalized.startsWith("work/") &&
    !normalized.includes(".")
  );
}

function isRunbookPath(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  return (
    normalized === "docs/enterprise-cloudflare-production.md" ||
    normalized === "docs/enterprise-deployment.md"
  );
}

function isWorkerName(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{2,62}$/u.test(value);
}

function isDnsName(value) {
  return typeof value === "string" &&
    value
      .trim()
      .toLowerCase()
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label));
}

function isRoutePattern(value, expectedZoneName) {
  if (!nonEmptyString(value) || !nonEmptyString(expectedZoneName)) {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  return (
    normalized.startsWith("https://") &&
    normalized.includes(expectedZoneName.trim().toLowerCase()) &&
    !normalized.includes("localhost") &&
    !normalized.includes("127.0.0.1") &&
    !normalized.includes("..")
  );
}

function isWranglerVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/u.exec(String(value ?? ""));
  if (!match) {
    return false;
  }

  return Number(match[1]) >= 4;
}

function expectedWranglerDryRunCommand(workerName) {
  return `npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name ${workerName} --dry-run --outdir work/cloudflare-worker-dry-run`;
}

function expectedWranglerStatusCommand(workerName) {
  return `npx wrangler@latest deployments status --env production --name ${workerName} --json`;
}

function expectedWranglerRollbackCommand(previousVersionId, workerName) {
  return `npx wrangler@latest rollback ${previousVersionId} --name ${workerName} --message cloudflare-production-rollback`;
}

function collectSecretFindings(value, prefix = "$", findings = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => collectSecretFindings(entry, `${prefix}[${index}]`, findings));
    return findings;
  }

  if (!isRecord(value)) {
    if (typeof value === "string" && secretValuePatterns.some((pattern) => pattern.test(value))) {
      findings.push({
        path: prefix,
        reason: "secret-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = `${prefix}.${key}`;

    if (forbiddenKeyPattern.test(key)) {
      findings.push({
        path: nextPath,
        reason: "secret-like-key"
      });
      continue;
    }

    collectSecretFindings(entryValue, nextPath, findings);
  }

  return findings;
}

export function cloudflareProtectedDeploymentEvidenceRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE) ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    ) ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production"
  );
}

export function validateCloudflareProtectedDeploymentWorkflow(workflow) {
  const missing = requiredWorkflowTokens.filter((token) => !workflow?.includes(token));

  return {
    missing,
    valid: missing.length === 0
  };
}

export function validateCloudflareProtectedDeploymentManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(manifest);
  const generatedAt = parseTimestamp(manifest?.generatedAt);
  const expiresAt = parseTimestamp(manifest?.expiresAt);

  if (!isRecord(manifest)) {
    violations.push("cloudflare_deployment_evidence_must_be_object");
  }

  if (manifest?.schema !== evidenceSchema) {
    violations.push("cloudflare_deployment_schema_invalid");
  }

  if (!/^cloudflare_release_[a-z0-9_:-]+$/u.test(String(manifest?.releaseId ?? ""))) {
    violations.push("cloudflare_deployment_release_id_invalid");
  }

  if (!hasGitCommitSha(manifest?.gitCommitSha)) {
    violations.push("cloudflare_deployment_git_commit_sha_invalid");
  }

  if (!isNotFutureTimestamp(manifest?.generatedAt, now)) {
    violations.push("cloudflare_deployment_generated_at_invalid");
  }

  if (!expiresAt || !generatedAt || expiresAt <= generatedAt) {
    violations.push("cloudflare_deployment_expires_at_after_generated_at_required");
  } else if (expiresAt - generatedAt > maxEvidenceValidityDays * 24 * 60 * 60_000) {
    violations.push("cloudflare_deployment_evidence_validity_window_too_long");
  }

  const nowMs = parseTimestamp(now);
  if (generatedAt && nowMs && nowMs - generatedAt > maxEvidenceAgeHours * 60 * 60_000) {
    violations.push("cloudflare_deployment_evidence_stale");
  }

  const environment = manifest?.environment;
  if (
    !isRecord(environment) ||
    environment.provider !== "cloudflare_workers" ||
    environment.name !== "production" ||
    environment.githubEnvironment !== "cloudflare-production" ||
    !isWorkerName(environment.workerName) ||
    !isDnsName(environment.zoneName) ||
    !isRoutePattern(environment.routePattern, environment.zoneName) ||
    !hasSha256(environment.zoneIdSha256)
  ) {
    violations.push("cloudflare_deployment_environment_invalid");
  }

  const approvals = manifest?.approvals;
  if (
    !isRecord(approvals) ||
    approvals.githubEnvironment !== "cloudflare-production" ||
    approvals.requiredReviewers !== true ||
    !Number.isInteger(approvals.reviewerCount) ||
    approvals.reviewerCount < 1 ||
    approvals.preventSelfReview !== true ||
    !nonEmptyString(approvals.approvedBy) ||
    !hasChangeTicket(approvals.changeTicket) ||
    !isNotFutureTimestamp(approvals.approvedAt, now)
  ) {
    violations.push("cloudflare_deployment_protected_approval_required");
  }

  const wrangler = manifest?.wrangler;
  if (
    !isRecord(wrangler) ||
    !isWranglerVersion(wrangler.version) ||
    wrangler.auditClean !== true ||
    wrangler.checkPassed !== true ||
    wrangler.dryRunPassed !== true ||
    wrangler.checkCommand !== "npm run verify:cloudflare-deployment && npm run verify:cloudflare-api-worker && npm run verify:cloudflare-hyperdrive-live" ||
    wrangler.deployCommand !== expectedWranglerDryRunCommand(environment?.workerName) ||
    wrangler.statusCommand !== expectedWranglerStatusCommand(environment?.workerName) ||
    !isEvidencePath(wrangler.dryRunLogPath, { allowBundle: true }) ||
    !isWorkDirectoryPath(wrangler.dryRunBundlePath) ||
    !isEvidencePath(wrangler.statusJsonPath)
  ) {
    violations.push("cloudflare_deployment_wrangler_evidence_invalid");
  }
  if (
    isRecord(wrangler) &&
    isRecord(environment) &&
    isWorkerName(environment.workerName) &&
    (
      wrangler.deployCommand !== expectedWranglerDryRunCommand(environment.workerName) ||
      wrangler.statusCommand !== expectedWranglerStatusCommand(environment.workerName)
    )
  ) {
    violations.push("cloudflare_deployment_wrangler_target_binding_required");
  }

  const version = manifest?.workerVersion;
  if (
    !isRecord(version) ||
    !isWorkerVersionId(version.versionId) ||
    !hasSha256(version.bundleSha256) ||
    !Number.isInteger(version.bundleBytes) ||
    version.bundleBytes <= 0 ||
    version.releaseChannel !== "production" ||
    version.securityPolicyId !== "digentra-cloudflare-enterprise-security-2026-06-19"
  ) {
    violations.push("cloudflare_deployment_worker_version_invalid");
  }

  const rollback = manifest?.rollback;
  if (
    !isRecord(rollback) ||
    !isWorkerVersionId(rollback.previousVersionId) ||
    rollback.rollbackCommand !==
      expectedWranglerRollbackCommand(rollback.previousVersionId, environment?.workerName) ||
    !isRunbookPath(rollback.runbookPath)
  ) {
    violations.push("cloudflare_deployment_rollback_evidence_required");
  }
  if (
    isRecord(rollback) &&
    isRecord(environment) &&
    isWorkerName(environment.workerName) &&
    isWorkerVersionId(rollback.previousVersionId) &&
    rollback.rollbackCommand !==
      expectedWranglerRollbackCommand(rollback.previousVersionId, environment.workerName)
  ) {
    violations.push("cloudflare_deployment_rollback_target_binding_required");
  }

  if (
    !Array.isArray(manifest?.sourceReports) ||
    requiredSourceReports.some((report) => !manifest.sourceReports.includes(report)) ||
    !manifest.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("cloudflare_deployment_source_reports_required");
  }

  const signedArtifacts = manifest?.signedArtifacts;
  if (
    !isRecord(signedArtifacts) ||
    signedArtifacts.evidencePath !== "work/enterprise-signed-artifacts-evidence.json" ||
    signedArtifacts.cloudflareWorkerKind !== "cloudflare_worker" ||
    signedArtifacts.verified !== true
  ) {
    violations.push("cloudflare_deployment_signed_artifact_evidence_required");
  }
  if (!signedArtifactEvidenceMatchesDeployment(manifest, options.signedArtifactEvidence)) {
    violations.push("cloudflare_deployment_signed_artifact_digest_mismatch");
  }

  if (secretFindings.length) {
    violations.push("cloudflare_deployment_evidence_must_not_contain_secret_material");
  }

  return {
    generatedAt: manifest?.generatedAt,
    requiredSourceReports,
    secretFindings,
    signedCloudflareWorkerArtifactDigest: signedCloudflareWorkerArtifactDigest(
      options.signedArtifactEvidence
    ),
    valid: violations.length === 0,
    violations,
    workerVersionId: manifest?.workerVersion?.versionId
  };
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [packageContents, workflow] = await Promise.all([
    readText(packagePath),
    readText(workflowPath)
  ]);
  const packageJson = packageContents ? JSON.parse(packageContents) : undefined;
  const workflowValidation = validateCloudflareProtectedDeploymentWorkflow(workflow);
  const evidenceRequired = cloudflareProtectedDeploymentEvidenceRequired(process.env);
  const evidencePathValue = process.env.CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH?.trim();
  const resolvedEvidencePath = evidencePathValue
    ? path.resolve(rootDir, evidencePathValue)
    : defaultEvidencePath;
  const evidencePathInWork =
    !evidencePathValue ||
    (
      !path.isAbsolute(evidencePathValue) &&
      evidencePathValue.replaceAll("\\", "/").startsWith("work/") &&
      evidencePathValue.endsWith(".json")
    );
  let manifestValidation = {
    generatedAt: undefined,
    requiredSourceReports,
    secretFindings: [],
    valid: !evidenceRequired && !evidencePathValue,
    violations: [],
    workerVersionId: undefined
  };

  if (evidencePathValue || evidenceRequired) {
    if (!evidencePathValue) {
      manifestValidation = {
        ...manifestValidation,
        valid: false,
        violations: ["cloudflare_deployment_evidence_path_required"]
      };
    } else if (!evidencePathInWork) {
      manifestValidation = {
        ...manifestValidation,
        valid: false,
        violations: ["cloudflare_deployment_evidence_path_must_be_work_json"]
      };
    } else {
      try {
        const manifest = await readJson(resolvedEvidencePath);
        let signedArtifactEvidence;
        let signedArtifactEvidenceReadFailed = false;

        if (isEvidencePath(manifest?.signedArtifacts?.evidencePath)) {
          try {
            signedArtifactEvidence = await readJson(
              path.resolve(rootDir, manifest.signedArtifacts.evidencePath)
            );
          } catch {
            signedArtifactEvidenceReadFailed = true;
          }
        }

        manifestValidation = validateCloudflareProtectedDeploymentManifest(
          manifest,
          { signedArtifactEvidence }
        );
        if (signedArtifactEvidenceReadFailed) {
          manifestValidation = {
            ...manifestValidation,
            valid: false,
            violations: [
              ...manifestValidation.violations,
              "cloudflare_deployment_signed_artifact_evidence_read_failed"
            ]
          };
        }
      } catch (error) {
        manifestValidation = {
          ...manifestValidation,
          valid: false,
          violations: [`cloudflare_deployment_evidence_parse_failed:${error.message}`]
        };
      }
    }
  }

  const manifestEvidenceConfigured = evidenceRequired || Boolean(evidencePathValue);
  let manifestEvidenceStatus = "skipped";
  if (manifestEvidenceConfigured) {
    manifestEvidenceStatus = manifestValidation.valid ? "passed" : "failed";
  }
  const results = [
    {
      details: {
        actualCommand: packageJson?.scripts?.["verify:cloudflare-protected-deployment"]
      },
      name: "package-script-verify-cloudflare-protected-deployment",
      required: true,
      status:
        packageJson?.scripts?.["verify:cloudflare-protected-deployment"] ===
        "node scripts/verify/cloudflare-protected-deployment-contract.mjs"
          ? "passed"
          : "failed",
      title: "package.json exposes protected Cloudflare deployment evidence verifier"
    },
    {
      details: {
        missing: workflowValidation.missing
      },
      name: "ci-cloudflare-protected-deployment-wiring",
      required: true,
      status: workflowValidation.valid ? "passed" : "failed",
      title: "CI exposes protected Cloudflare production deployment evidence workflow"
    },
    {
      details: {
        evidencePath: evidencePathValue || undefined,
        required: evidenceRequired
      },
      name: "cloudflare-deployment-evidence-path-policy",
      required: true,
      status: evidenceRequired ? (evidencePathValue && evidencePathInWork ? "passed" : "failed") : "passed",
      title: "Cloudflare production deployment evidence path fails closed"
    },
    {
      details: manifestValidation,
      name: "cloudflare-protected-deployment-manifest",
      required: manifestEvidenceConfigured,
      status: manifestEvidenceStatus,
      title: "Cloudflare protected deployment manifest validates dry-run, approval, and rollback evidence"
    }
  ];
  const failed = results.filter((result) => result.status === "failed");
  const report = {
    cloudflareProtectedDeploymentEvidenceRequired: evidenceRequired,
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.filter((result) => result.status === "passed").length,
      skipped: results.filter((result) => result.status === "skipped").length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        cloudflareProtectedDeploymentEvidenceRequired: evidenceRequired,
        summary: report.summary,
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
