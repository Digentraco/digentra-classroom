import { createHash, createPublicKey, createVerify } from "node:crypto";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const approvalEvidenceWriterPath = path.join(
  rootDir,
  "scripts",
  "deploy",
  "write-cloudflare-approval-evidence.mjs"
);
const approvalProvenanceResolverPath = path.join(
  rootDir,
  "scripts",
  "deploy",
  "resolve-github-environment-approvals.mjs"
);
const wranglerAttestorPath = path.join(
  rootDir,
  "scripts",
  "deploy",
  "attest-locked-wrangler.mjs"
);
const reportPath = path.join(rootDir, "work", "cloudflare-protected-deployment-report.json");
const defaultEvidencePath = path.join(
  rootDir,
  "work",
  "cloudflare-protected-deployment-evidence.json"
);
const evidenceSchema = "digentra-cloudflare-protected-deployment-v1";
const externalApprovalEvidenceSchema = "digentra-cloudflare-production-approval-v1";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 24;
const maxEvidenceValidityDays = 7;
const checkCurrentEnv = process.argv.includes("--current-env");
const requiredWorkflowTokens = [
  "workflow_dispatch:",
  "previous_api_worker_version_id:",
  "cloudflare-protected-deployment:",
  "environment: cloudflare-production",
  "actions: read",
  "deployments: read",
  "GH_TOKEN: ${{ github.token }}",
  "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
  "CLOUDFLARE_API_WORKER_NAME: digentra-classroom-api-production",
  "CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID: ${{ inputs.previous_api_worker_version_id }}",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH: work/cloudflare-protected-deployment-evidence.json",
  "CLOUDFLARE_APPROVAL_EVIDENCE_PATH: work/cloudflare-production-approval-evidence.json",
  "CLOUDFLARE_APPROVAL_EVIDENCE_JSON: ${{ secrets.CLOUDFLARE_PRODUCTION_APPROVAL_EVIDENCE_JSON }}",
  "CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY: ${{ vars.CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY }}",
  "CLOUDFLARE_ROUTE_HOST: ${{ vars.CLOUDFLARE_ROUTE_HOST }}",
  "CLOUDFLARE_REQUIRED_REVIEWER_COUNT: ${{ vars.CLOUDFLARE_REVIEWER_COUNT }}",
  "CLOUDFLARE_ZONE_ID: ${{ vars.CLOUDFLARE_ZONE_ID }}",
  "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: ${{ secrets.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY }}",
  "ENTERPRISE_METRICS_ACCESS_TOKEN: ${{ secrets.ENTERPRISE_METRICS_ACCESS_TOKEN }}",
  "REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: \"true\"",
  "REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE: \"true\"",
  "npm run verify:cloudflare-deployment",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-api-worker-domain-ownership:analyze",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run verify:cloudflare-wrangler-lock",
  "umask 077",
  "secrets_dir=\"$(mktemp -d \"$RUNNER_TEMP/digentra-api-worker-secrets.XXXXXX\")\"",
  "secrets_file=\"$secrets_dir/secrets.json\"",
  "trap 'rm -rf \"$secrets_dir\"' EXIT HUP INT TERM",
  "node scripts/deploy/write-cloudflare-api-worker-secrets-file.mjs \"$secrets_file\"",
  "--secrets-file \"$secrets_file\"",
  "npm run verify:cloudflare-remote-resources:env",
  "npm run verify:enterprise-production-config:env",
  "Run protected production readiness gate",
  "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release",
  "npm run test:unit",
  "npm run smoke:enterprise",
  "npm run audit",
  "node scripts/deploy/resolve-github-environment-approvals.mjs",
  "node scripts/deploy/resolve-github-environment-approvals.mjs --external-evidence",
  "Materialize Cloudflare production approval evidence",
  "npm run cloudflare:approval-evidence:write",
  "Run Cloudflare production approval gate",
  "npm run verify:cloudflare-approval-evidence:env",
  "./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --dry-run --outdir work/cloudflare-api-worker-dry-run",
  "./node_modules/.bin/wrangler versions list --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --json > work/cloudflare-api-worker-versions-before.json",
  "./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --tag \"$CLOUDFLARE_CHANGE_TICKET\"",
  "./node_modules/.bin/wrangler versions list --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --json > work/cloudflare-api-worker-versions-after.json",
  "node scripts/deploy/resolve-cloudflare-worker-version-id.mjs --before=work/cloudflare-api-worker-versions-before.json --after=work/cloudflare-api-worker-versions-after.json --capture=work/cloudflare-api-worker-version-capture.json --github-env-name=CLOUDFLARE_API_WORKER_VERSION_ID",
  "./node_modules/.bin/wrangler versions deploy \"$CLOUDFLARE_API_WORKER_VERSION_ID@100\" --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\"",
  "./node_modules/.bin/wrangler deployments status --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --json",
  "./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --dry-run --outdir work/cloudflare-worker-dry-run",
  "./node_modules/.bin/wrangler versions list --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json > work/cloudflare-worker-versions-before.json",
  "./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --tag \"$CLOUDFLARE_CHANGE_TICKET\"",
  "./node_modules/.bin/wrangler versions list --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json > work/cloudflare-worker-versions-after.json",
  "node scripts/deploy/resolve-cloudflare-worker-version-id.mjs",
  "./node_modules/.bin/wrangler versions deploy \"$CLOUDFLARE_WORKER_VERSION_ID@100\" --env production --name \"$CLOUDFLARE_WORKER_NAME\"",
  "npm run deploy:cloudflare-api:dry-run",
  "./node_modules/.bin/wrangler deployments status --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json",
  "npm run cloudflare:live-edge:evidence:collect",
  "npm run verify:cloudflare-live-edge-evidence:env",
  "Download production database release evidence packet",
  "name: production-database-release-evidence",
  "npm run verify:cloudflare-protected-deployment:env",
  "cloudflare-protected-deployment-evidence",
  "work/cloudflare-protected-deployment-report.json",
  "work/cloudflare-protected-deployment-evidence.json",
  "work/cloudflare-api-worker-deployment-status.json",
  "work/cloudflare-api-worker-dry-run",
  "work/cloudflare-api-worker-version-capture.json",
  "work/cloudflare-api-worker-versions-after.json",
  "work/cloudflare-api-worker-versions-before.json",
  "work/cloudflare-worker-dry-run",
  "work/cloudflare-worker-version-capture.json",
  "work/cloudflare-remote-resources-report.json",
  "work/cloudflare-worker-versions-after.json",
  "work/cloudflare-worker-versions-before.json",
  "work/cloudflare-api-worker-domain-ownership-report.json"
];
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
const requiredPrePromotionSmokeCommands = [
  "npm run verify:cloudflare-deployment",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-api-worker-domain-ownership:analyze",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run deploy:cloudflare-api:dry-run"
];
const requiredPostRollbackSmokeCommands = [
  "npm run verify:cloudflare-live-edge-evidence:env",
  "npm run verify:enterprise-runtime-e2e-evidence:env"
];
const requiredRollbackSmokeReportPaths = [
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/cloudflare-live-edge-evidence-report.json",
  "work/enterprise-runtime-e2e-evidence-report.json"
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
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(value);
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

function findSignedCloudflareApiWorkerArtifact(signedArtifactEvidence) {
  if (
    !isRecord(signedArtifactEvidence) ||
    signedArtifactEvidence.schema !== "digentra-signed-deployment-artifacts-v1" ||
    !Array.isArray(signedArtifactEvidence.artifacts)
  ) {
    return undefined;
  }

  return signedArtifactEvidence.artifacts.find((artifact) =>
    isRecord(artifact) && artifact.kind === "cloudflare_api_worker"
  );
}

function signedCloudflareWorkerArtifactDigest(signedArtifactEvidence) {
  const artifact = findSignedCloudflareWorkerArtifact(signedArtifactEvidence);

  return isRecord(artifact) && hasSha256(artifact.sha256) ? artifact.sha256 : undefined;
}

function signedCloudflareApiWorkerArtifactDigest(signedArtifactEvidence) {
  const artifact = findSignedCloudflareApiWorkerArtifact(signedArtifactEvidence);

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

function signedApiWorkerArtifactEvidenceMatchesDeployment(manifest, signedArtifactEvidence) {
  const artifact = findSignedCloudflareApiWorkerArtifact(signedArtifactEvidence);
  const bundleSha256 = manifest?.apiWorkerVersion?.bundleSha256;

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

function arrayIncludesEvery(value, requiredValues) {
  return (
    Array.isArray(value) &&
    requiredValues.every((requiredValue) => value.includes(requiredValue))
  );
}

function isFileDigest(value) {
  return (
    isRecord(value) &&
    isEvidencePath(value.path) &&
    Number.isInteger(value.bytes) &&
    value.bytes > 0 &&
    hasSha256(value.sha256)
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
  return `./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name ${workerName} --dry-run --outdir work/cloudflare-worker-dry-run`;
}

function expectedWranglerStatusCommand(workerName) {
  return `./node_modules/.bin/wrangler deployments status --env production --name ${workerName} --json`;
}

function expectedWranglerApiWorkerDryRunCommand(workerName) {
  return `./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --name ${workerName} --dry-run --outdir work/cloudflare-api-worker-dry-run`;
}

function expectedWranglerApiWorkerStatusCommand(workerName) {
  return `./node_modules/.bin/wrangler deployments status --config wrangler.api.jsonc --env production --name ${workerName} --json`;
}

function expectedWranglerRollbackCommand(previousVersionId, workerName) {
  return `./node_modules/.bin/wrangler rollback ${previousVersionId} --name ${workerName} --message cloudflare-production-rollback`;
}

function expectedWranglerApiWorkerRollbackCommand(previousVersionId, workerName) {
  return `./node_modules/.bin/wrangler rollback ${previousVersionId} --config wrangler.api.jsonc --env production --name ${workerName} --message cloudflare-production-api-worker-rollback`;
}

function expectedRollbackTrafficSwitch(trafficSwitch, { environment, rollback, version, wrangler }) {
  return (
    isRecord(trafficSwitch) &&
    trafficSwitch.strategy === "cloudflare_worker_blue_green_version_promotion" &&
    trafficSwitch.activeVersionIdBeforeDeploy === rollback?.previousVersionId &&
    trafficSwitch.candidateVersionId === version?.versionId &&
    trafficSwitch.productionRoutePattern === environment?.routePattern &&
    trafficSwitch.statusCommand === expectedWranglerStatusCommand(environment?.workerName) &&
    isFileDigest(trafficSwitch.statusJson) &&
    trafficSwitch.statusJson.path === wrangler?.statusJsonPath &&
    trafficSwitch.rollbackVerificationCommand ===
      "npm run verify:cloudflare-live-edge-evidence:env"
  );
}

function expectedApiWorkerTrafficSwitch(trafficSwitch, {
  apiVersion,
  environment,
  rollback,
  wrangler
}) {
  return (
    isRecord(trafficSwitch) &&
    trafficSwitch.strategy === "cloudflare_api_worker_blue_green_version_promotion" &&
    trafficSwitch.activeVersionIdBeforeDeploy === rollback?.apiPreviousVersionId &&
    trafficSwitch.candidateVersionId === apiVersion?.versionId &&
    trafficSwitch.productionRoutePattern === environment?.routePattern &&
    trafficSwitch.statusCommand === expectedWranglerApiWorkerStatusCommand(environment?.apiWorkerName) &&
    isFileDigest(trafficSwitch.statusJson) &&
    trafficSwitch.statusJson.path === wrangler?.apiWorkerStatusJsonPath &&
    trafficSwitch.rollbackVerificationCommand ===
      "npm run verify:cloudflare-live-edge-evidence:env"
  );
}

function expectedRollbackSmokeTests(smokeTests) {
  return (
    isRecord(smokeTests) &&
    arrayIncludesEvery(smokeTests.prePromotionCommands, requiredPrePromotionSmokeCommands) &&
    arrayIncludesEvery(smokeTests.postRollbackCommands, requiredPostRollbackSmokeCommands) &&
    arrayIncludesEvery(smokeTests.reportPaths, requiredRollbackSmokeReportPaths) &&
    smokeTests.reportPaths.every((reportPath) => isEvidencePath(reportPath))
  );
}

function expectedRollbackDrill(drill) {
  return (
    isRecord(drill) &&
    drill.required === true &&
    drill.mode === "protected_current_env_rehearsal" &&
    drill.command === "npm run verify:cloudflare-protected-deployment" &&
    drill.reportPath === "work/cloudflare-protected-deployment-report.json" &&
    Number.isInteger(drill.cadenceDays) &&
    drill.cadenceDays > 0 &&
    drill.cadenceDays <= 30 &&
    isRunbookPath(drill.runbookPath)
  );
}

function expectedDatabaseMigrationPosture(databaseMigrationPosture) {
  return (
    isRecord(databaseMigrationPosture) &&
    databaseMigrationPosture.strategy === "forward_only_backward_compatible" &&
    databaseMigrationPosture.releaseEvidenceArtifact === "production-database-release-evidence" &&
    databaseMigrationPosture.promotionReportPath ===
      "work/enterprise-database-promotion-evidence-report.json" &&
    databaseMigrationPosture.operationsArchiveReportPath ===
      "work/database-operations-evidence-archive-report.json" &&
    databaseMigrationPosture.preDeploymentBackupCommand === "npm run db:backup:encrypted" &&
    databaseMigrationPosture.restoreDrillCommand ===
      "npm run db:restore-drill -- --require-encrypted-backup" &&
    databaseMigrationPosture.liveMigrationGateCommand === "npm run db:verify:live" &&
    databaseMigrationPosture.postgresReleaseGateCommand === "npm run verify:enterprise:postgres" &&
    databaseMigrationPosture.runbookPath === "docs/enterprise-deployment.md"
  );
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

function sortJsonForSignature(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => sortJsonForSignature(entry));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => [key, sortJsonForSignature(entryValue)])
  );
}

function approvalPayloadForSignature(approvalEvidence) {
  if (!isRecord(approvalEvidence)) {
    return undefined;
  }

  const { signature: _signature, ...payload } = approvalEvidence;
  return sortJsonForSignature(payload);
}

function canonicalApprovalPayload(approvalEvidence) {
  const payload = approvalPayloadForSignature(approvalEvidence);

  return payload ? JSON.stringify(payload) : undefined;
}

function sha256OfString(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function normalizePem(value) {
  if (!nonEmptyString(value)) {
    return undefined;
  }

  return value.replaceAll("\\n", "\n").trim();
}

function publicKeySha256(publicKeyPem) {
  try {
    const key = createPublicKey(publicKeyPem);
    const der = key.export({ format: "der", type: "spki" });
    return `sha256:${createHash("sha256").update(der).digest("hex")}`;
  } catch {
    return undefined;
  }
}

function verifyApprovalSignature(approvalEvidence, publicKeyPem) {
  const canonicalPayload = canonicalApprovalPayload(approvalEvidence);
  const signature = approvalEvidence?.signature;

  if (!canonicalPayload || !isRecord(signature) || !nonEmptyString(publicKeyPem)) {
    return false;
  }

  if (signature.algorithm !== "RS256" || !nonEmptyString(signature.signatureBase64)) {
    return false;
  }

  try {
    const verifier = createVerify("RSA-SHA256");
    verifier.update(canonicalPayload);
    verifier.end();
    return verifier.verify(publicKeyPem, Buffer.from(signature.signatureBase64, "base64"));
  } catch {
    return false;
  }
}

function evidenceDigestMatches(value, actualDigest) {
  return !nonEmptyString(value) || (hasSha256(value) && value === actualDigest);
}

export function validateExternalCloudflareApprovalEvidence(
  approvalEvidence,
  manifest,
  options = {}
) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(approvalEvidence);
  const publicKeyPem = normalizePem(options.publicKeyPem);
  const canonicalPayload = canonicalApprovalPayload(approvalEvidence);
  const payloadSha256 = canonicalPayload ? sha256OfString(canonicalPayload) : undefined;
  const expectedPublicKeySha256 = publicKeyPem ? publicKeySha256(publicKeyPem) : undefined;
  const signature = approvalEvidence?.signature;
  const approvers = Array.isArray(approvalEvidence?.approvers) ? approvalEvidence.approvers : [];
  const roles = new Set(
    approvers
      .map((approver) => typeof approver?.role === "string" ? approver.role : undefined)
      .filter(Boolean)
  );
  const targets = approvalEvidence?.productionTargets;
  const artifactDigests = approvalEvidence?.artifactDigests;
  const generatedAt = parseTimestamp(approvalEvidence?.generatedAt);
  const expiresAt = parseTimestamp(approvalEvidence?.expiresAt);
  const generatedBy = approvalEvidence?.requestedBy;
  const approvedBy = approvalEvidence?.approvedBy;

  if (!isRecord(approvalEvidence)) {
    violations.push("cloudflare_external_approval_evidence_must_be_object");
  }
  if (approvalEvidence?.schema !== externalApprovalEvidenceSchema) {
    violations.push("cloudflare_external_approval_schema_invalid");
  }
  if (approvalEvidence?.approvalModel !== "external_signed_approval") {
    violations.push("cloudflare_external_approval_model_invalid");
  }
  if (approvalEvidence?.templateOnly === true) {
    violations.push("cloudflare_external_approval_template_cannot_satisfy_release_gate");
  }
  if (!/^cloudflare_approval_[a-z0-9_:-]+$/u.test(String(approvalEvidence?.approvalId ?? ""))) {
    violations.push("cloudflare_external_approval_id_invalid");
  }
  if (approvalEvidence?.gitCommitSha !== manifest?.gitCommitSha || !hasGitCommitSha(approvalEvidence?.gitCommitSha)) {
    violations.push("cloudflare_external_approval_git_sha_mismatch");
  }
  if (
    approvalEvidence?.changeTicket !== manifest?.approvals?.changeTicket ||
    !hasChangeTicket(approvalEvidence?.changeTicket)
  ) {
    violations.push("cloudflare_external_approval_change_ticket_mismatch");
  }
  if (!isNotFutureTimestamp(approvalEvidence?.generatedAt, now)) {
    violations.push("cloudflare_external_approval_generated_at_invalid");
  }
  if (!expiresAt || !generatedAt || expiresAt <= generatedAt) {
    violations.push("cloudflare_external_approval_expires_at_after_generated_at_required");
  } else if (expiresAt - generatedAt > maxEvidenceValidityDays * 24 * 60 * 60_000) {
    violations.push("cloudflare_external_approval_validity_window_too_long");
  }
  if (!nonEmptyString(generatedBy) || !nonEmptyString(approvedBy) || generatedBy === approvedBy) {
    violations.push("cloudflare_external_approval_self_review_forbidden");
  }
  if (
    approvalEvidence?.preventSelfReview !== true ||
    !Number.isInteger(approvalEvidence?.reviewerCount) ||
    approvalEvidence.reviewerCount < 2 ||
    approvers.length < 2 ||
    !roles.has("security") ||
    !roles.has("platform") ||
    approvers.some((approver) =>
      !isRecord(approver) ||
      !nonEmptyString(approver.identity) ||
      approver.identity === generatedBy ||
      approver.mfaVerified !== true ||
      !isNotFutureTimestamp(approver.approvedAt, now)
    )
  ) {
    violations.push("cloudflare_external_approval_reviewer_controls_required");
  }
  if (
    !isRecord(targets) ||
    targets.githubEnvironment !== "cloudflare-production" ||
    targets.workerName !== manifest?.environment?.workerName ||
    targets.workerVersionId !== manifest?.workerVersion?.versionId ||
    targets.previousWorkerVersionId !== manifest?.rollback?.previousVersionId ||
    targets.apiWorkerName !== manifest?.environment?.apiWorkerName ||
    targets.apiWorkerVersionId !== manifest?.apiWorkerVersion?.versionId ||
    targets.previousApiWorkerVersionId !== manifest?.rollback?.apiPreviousVersionId ||
    targets.routePattern !== manifest?.environment?.routePattern
  ) {
    violations.push("cloudflare_external_approval_target_mismatch");
  }
  if (
    !isRecord(artifactDigests) ||
    artifactDigests.cloudflareWorkerBundleSha256 !== manifest?.workerVersion?.bundleSha256 ||
    artifactDigests.cloudflareApiWorkerBundleSha256 !== manifest?.apiWorkerVersion?.bundleSha256 ||
    !evidenceDigestMatches(
      artifactDigests.signedArtifactEvidenceSha256,
      options.signedArtifactEvidenceSha256
    )
  ) {
    violations.push("cloudflare_external_approval_artifact_digest_mismatch");
  }
  if (
    !Array.isArray(approvalEvidence?.sourceReports) ||
    requiredSourceReports.some((report) => !approvalEvidence.sourceReports.includes(report)) ||
    !approvalEvidence.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("cloudflare_external_approval_source_reports_required");
  }
  if (
    !isRecord(signature) ||
    signature.algorithm !== "RS256" ||
    signature.payloadSha256 !== payloadSha256 ||
    !hasSha256(signature.payloadSha256) ||
    signature.publicKeySha256 !== expectedPublicKeySha256 ||
    !isNotFutureTimestamp(signature.signedAt, now) ||
    verifyApprovalSignature(approvalEvidence, publicKeyPem) !== true
  ) {
    violations.push("cloudflare_external_approval_signature_invalid");
  }
  if (options.approvalEvidenceSha256 && !evidenceDigestMatches(manifest?.approvals?.evidenceSha256, options.approvalEvidenceSha256)) {
    violations.push("cloudflare_external_approval_manifest_digest_mismatch");
  }
  if (secretFindings.length) {
    violations.push("cloudflare_external_approval_must_not_contain_secret_material");
  }

  return {
    approvalId: approvalEvidence?.approvalId,
    payloadSha256,
    publicKeySha256: expectedPublicKeySha256,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

export function validateCloudflareProtectedApprovalPolicy({
  externalApproval,
  githubEnvironment
}) {
  const nativeValid = githubEnvironment?.valid === true;
  const externalValid = externalApproval?.valid === true;

  return {
    approvalModel: nativeValid ? "github_environment_required_reviewers" : (
      externalValid ? "external_signed_approval" : "unverified"
    ),
    nativeGitHubEnvironmentValid: nativeValid,
    externalSignedApprovalValid: externalValid,
    valid: nativeValid || externalValid,
    violations: nativeValid || externalValid
      ? []
      : [
          ...(githubEnvironment?.violations ?? []),
          ...(externalApproval?.violations ?? ["cloudflare_external_approval_evidence_missing"])
        ]
  };
}

export function validateGitHubEnvironmentProtection(environment) {
  const violations = [];
  const protectionRules = Array.isArray(environment?.protection_rules)
    ? environment.protection_rules
    : [];
  const requiredReviewersRule = protectionRules.find(
    (rule) => isRecord(rule) && rule.type === "required_reviewers"
  );
  const reviewerCount = Array.isArray(requiredReviewersRule?.reviewers)
    ? requiredReviewersRule.reviewers.length
    : 0;

  if (!isRecord(environment)) {
    violations.push("cloudflare_github_environment_payload_invalid");
  }
  if (environment?.name !== "cloudflare-production") {
    violations.push("cloudflare_github_environment_name_invalid");
  }
  if (!requiredReviewersRule) {
    violations.push("cloudflare_github_environment_required_reviewers_missing");
  }
  if (reviewerCount < 1) {
    violations.push("cloudflare_github_environment_reviewer_count_invalid");
  }
  if (requiredReviewersRule?.prevent_self_review !== true) {
    violations.push("cloudflare_github_environment_prevent_self_review_required");
  }
  if (environment?.can_admins_bypass !== false) {
    violations.push("cloudflare_github_environment_admin_bypass_must_be_disabled");
  }

  return {
    canAdminsBypass: environment?.can_admins_bypass,
    environmentName: environment?.name,
    protectionRuleTypes: protectionRules
      .map((rule) => rule?.type)
      .filter((type) => typeof type === "string"),
    reviewerCount,
    valid: violations.length === 0,
    violations
  };
}

export function runGitHubEnvironmentProtectionProbe(env = process.env) {
  const repository = env.GITHUB_REPOSITORY?.trim() || "Digentraco/digentraclassroom";
  const environmentName = env.CLOUDFLARE_GITHUB_ENVIRONMENT?.trim() || "cloudflare-production";
  const command = process.platform === "win32" ? "gh.exe" : "gh";
  const result = spawnSync(
    command,
    ["api", `repos/${repository}/environments/${environmentName}`],
    {
      cwd: rootDir,
      encoding: "utf8",
      env: {
        ...env,
        GH_TOKEN: env.GH_TOKEN || env.GITHUB_TOKEN || env.GH_TOKEN
      },
      maxBuffer: 1024 * 1024 * 4
    }
  );

  if (result.status !== 0) {
    return {
      command: `${command} api repos/${repository}/environments/${environmentName}`,
      error: result.error?.message,
      exitCode: result.status,
      stderrTail: result.stderr?.trim().split(/\r?\n/u).slice(-12).join("\n"),
      valid: false,
      violations: ["cloudflare_github_environment_probe_failed"]
    };
  }

  try {
    const environment = JSON.parse(result.stdout);
    return {
      command: `${command} api repos/${repository}/environments/${environmentName}`,
      ...validateGitHubEnvironmentProtection(environment)
    };
  } catch (error) {
    return {
      command: `${command} api repos/${repository}/environments/${environmentName}`,
      error: error.message,
      valid: false,
      violations: ["cloudflare_github_environment_probe_parse_failed"]
    };
  }
}

export function cloudflareProtectedDeploymentEvidenceRequired(env = process.env, options = {}) {
  return (
    options.currentEnv === true ||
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
  let protectedJob;

  try {
    const parsedWorkflow = parseYaml(workflow ?? "");
    protectedJob = parsedWorkflow?.jobs?.["cloudflare-protected-deployment"];
  } catch {
    missing.push("cloudflare_workflow_yaml_invalid");
  }

  const protectedSteps = Array.isArray(protectedJob?.steps) ? protectedJob.steps : [];
  const runCommands = protectedSteps.map((step) =>
    isRecord(step) && typeof step.run === "string" ? step.run : ""
  );
  const firstRunIndex = (fragment) => runCommands.findIndex((command) => command.includes(fragment));
  const remoteMutationIndexes = runCommands
    .map((command, index) => ({ command, index }))
    .filter(({ command }) => {
      if (!/\bwrangler(?:@[^\s]+)?\b/u.test(command)) {
        return false;
      }

      return (
        /\b(?:versions\s+)?secret\s+(?:put|delete|bulk)\b/u.test(command) ||
        /\bversions\s+deploy\b/u.test(command) ||
        /\brollback\b/u.test(command) ||
        (/\bversions\s+upload\b/u.test(command) && !command.includes("--dry-run"))
      );
    })
    .map(({ index }) => index);
  const firstRemoteMutationIndex = remoteMutationIndexes.length
    ? Math.min(...remoteMutationIndexes)
    : -1;
  const requiredReadOnlyGateFragments = [
    "npm run verify:cloudflare-remote-resources:env",
    "npm run verify:enterprise-signed-artifacts",
    "npm run verify:enterprise-production-config:env",
    "npm run test:unit",
    "npm run smoke:enterprise",
    "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release",
    "npm run audit"
  ];
  const readOnlyGateIndexes = requiredReadOnlyGateFragments.map(firstRunIndex);
  const nativeApprovalResolverIndex = runCommands.findIndex(
    (command) =>
      command.trim() === "node scripts/deploy/resolve-github-environment-approvals.mjs"
  );
  const externalApprovalResolverIndex = firstRunIndex(
    "node scripts/deploy/resolve-github-environment-approvals.mjs --external-evidence"
  );
  const productionApprovalGateIndex = firstRunIndex(
    "npm run verify:cloudflare-approval-evidence:env"
  );
  const protectedSecretMutationPresent = runCommands.some(
    (command) =>
      /\bwrangler(?:@[^\s]+)?\b/u.test(command) &&
      /\b(?:versions\s+)?secret\s+(?:put|delete|bulk)\b/u.test(command)
  );
  const apiCandidateUploadCommand =
    runCommands.find(
      (command) =>
        /\bwrangler(?:@[^\s]+)?\b/u.test(command) &&
        /\bversions\s+upload\b/u.test(command) &&
        command.includes("--config wrangler.api.jsonc") &&
        !command.includes("--dry-run")
    ) ?? "";
  const wranglerAttestationIndex = firstRunIndex(
    "npm run verify:cloudflare-wrangler-lock"
  );
  const firstDirectWranglerIndex = runCommands.findIndex((command) =>
    command.includes("./node_modules/.bin/wrangler") || /\bnpx\s+wrangler(?:@[^\s]+)?\b/u.test(command)
  );

  if (
    firstRemoteMutationIndex !== -1 &&
    readOnlyGateIndexes.some(
      (gateIndex) => gateIndex === -1 || gateIndex > firstRemoteMutationIndex
    )
  ) {
    missing.push("cloudflare_remote_mutation_before_read_only_release_gates");
  }
  if (runCommands.some((command) => /\bnpx\s+wrangler(?:@[^\s]+)?\b/u.test(command))) {
    missing.push("cloudflare_floating_wrangler_execution_forbidden");
  }
  if (
    wranglerAttestationIndex === -1 ||
    (firstDirectWranglerIndex !== -1 && wranglerAttestationIndex > firstDirectWranglerIndex)
  ) {
    missing.push("cloudflare_wrangler_lock_attestation_before_execution_required");
  }
  if (nativeApprovalResolverIndex === -1) {
    missing.push("cloudflare_approval_review_history_resolution_required");
  }
  if (protectedSecretMutationPresent) {
    missing.push("cloudflare_protected_secret_put_forbidden");
  }
  if (!apiCandidateUploadCommand.includes('--secrets-file "$secrets_file"')) {
    missing.push("cloudflare_api_worker_candidate_secrets_file_required");
  }
  if (!apiCandidateUploadCommand.includes("trap 'rm -rf \"$secrets_dir\"' EXIT HUP INT TERM")) {
    missing.push("cloudflare_api_worker_candidate_secret_file_cleanup_required");
  }
  if (
    !apiCandidateUploadCommand.includes("umask 077") ||
    !apiCandidateUploadCommand.includes(
      'secrets_dir="$(mktemp -d "$RUNNER_TEMP/digentra-api-worker-secrets.XXXXXX")"'
    ) ||
    !apiCandidateUploadCommand.includes(
      'node scripts/deploy/write-cloudflare-api-worker-secrets-file.mjs "$secrets_file"'
    )
  ) {
    missing.push("cloudflare_api_worker_candidate_secret_file_custody_required");
  }
  if (
    firstRemoteMutationIndex !== -1 &&
    (nativeApprovalResolverIndex === -1 || nativeApprovalResolverIndex > firstRemoteMutationIndex)
  ) {
    missing.push("cloudflare_approval_resolution_before_remote_mutation_required");
  }
  if (protectedJob?.permissions?.actions !== "read") {
    missing.push("cloudflare_workflow_actions_read_permission_required");
  }
  if (
    protectedJob?.env?.CLOUDFLARE_REQUIRED_REVIEWER_COUNT !==
      "${{ vars.CLOUDFLARE_REVIEWER_COUNT }}"
  ) {
    missing.push("cloudflare_required_reviewer_count_policy_mapping_required");
  }
  if (
    protectedJob?.env?.CLOUDFLARE_APPROVED_BY !== undefined ||
    protectedJob?.env?.CLOUDFLARE_REVIEWED_BY !== undefined ||
    protectedJob?.env?.CLOUDFLARE_REVIEWER_COUNT !== undefined
  ) {
    missing.push("cloudflare_static_approval_attribution_forbidden");
  }
  const approvalGateIndex =
    workflow?.indexOf("npm run verify:cloudflare-approval-evidence:env") ?? -1;
  const approvalMaterializeIndex =
    workflow?.indexOf("Materialize Cloudflare production approval evidence") ?? -1;
  const apiWorkerResolveIndex =
    workflow?.indexOf("node scripts/deploy/resolve-cloudflare-worker-version-id.mjs --before=work/cloudflare-api-worker-versions-before.json --after=work/cloudflare-api-worker-versions-after.json --capture=work/cloudflare-api-worker-version-capture.json --github-env-name=CLOUDFLARE_API_WORKER_VERSION_ID") ?? -1;
  const apiWorkerDeployIndex =
    workflow?.indexOf("./node_modules/.bin/wrangler versions deploy \"$CLOUDFLARE_API_WORKER_VERSION_ID@100\"") ?? -1;
  const edgeWorkerUploadIndex =
    workflow?.indexOf("./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --dry-run") ?? -1;
  const edgeWorkerResolveIndex =
    workflow?.indexOf("Resolve uploaded Cloudflare Worker version id") ?? -1;
  const edgeWorkerDeployIndex =
    workflow?.indexOf("./node_modules/.bin/wrangler versions deploy \"$CLOUDFLARE_WORKER_VERSION_ID@100\"") ?? -1;
  const evidenceBuildIndex =
    workflow?.indexOf("node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs") ?? -1;

  if (
    apiWorkerDeployIndex === -1 ||
    edgeWorkerUploadIndex === -1 ||
    apiWorkerDeployIndex > edgeWorkerDeployIndex
  ) {
    missing.push("cloudflare_api_worker_deploy_before_edge_worker_deploy");
  }
  if (
    apiWorkerDeployIndex === -1 ||
    evidenceBuildIndex === -1 ||
    apiWorkerDeployIndex > evidenceBuildIndex
  ) {
    missing.push("cloudflare_api_worker_deploy_before_protected_evidence_claim");
  }
  if (
    approvalMaterializeIndex === -1 ||
    approvalGateIndex === -1 ||
    approvalMaterializeIndex > approvalGateIndex
  ) {
    missing.push("cloudflare_approval_evidence_materialized_before_gate");
  }
  if (
    apiWorkerResolveIndex === -1 ||
    edgeWorkerResolveIndex === -1 ||
    approvalGateIndex === -1 ||
    apiWorkerResolveIndex > approvalGateIndex ||
    edgeWorkerResolveIndex > approvalGateIndex
  ) {
    missing.push("cloudflare_candidate_versions_resolved_before_approval_gate");
  }
  if (
    approvalGateIndex === -1 ||
    apiWorkerDeployIndex === -1 ||
    edgeWorkerDeployIndex === -1 ||
    approvalGateIndex > apiWorkerDeployIndex ||
    approvalGateIndex > edgeWorkerDeployIndex
  ) {
    missing.push("cloudflare_approval_gate_before_worker_deploy");
  }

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
    !isWorkerName(environment.apiWorkerName) ||
    !isWorkerName(environment.workerName) ||
    !isDnsName(environment.zoneName) ||
    !isRoutePattern(environment.routePattern, environment.zoneName) ||
    !hasSha256(environment.zoneIdSha256)
  ) {
    violations.push("cloudflare_deployment_environment_invalid");
  }

  const approvals = manifest?.approvals;
  const approvalModel = approvals?.approvalModel ?? "github_environment_required_reviewers";
  const reviewedBy = Array.isArray(approvals?.reviewedBy) ? approvals.reviewedBy : [];
  const uniqueReviewedBy = [...new Set(reviewedBy)];
  const approvalReviewSource = approvals?.reviewSource;
  if (
    !isRecord(approvals) ||
    approvals.githubEnvironment !== "cloudflare-production" ||
    !["github_environment_required_reviewers", "external_signed_approval"].includes(approvalModel) ||
    approvals.requiredReviewers !== true ||
    !Number.isInteger(approvals.reviewerCount) ||
    approvals.reviewerCount < 1 ||
    approvals.preventSelfReview !== true ||
    !nonEmptyString(approvals.approvedBy) ||
    !hasChangeTicket(approvals.changeTicket) ||
    !isNotFutureTimestamp(approvals.approvalObservedAt, now) ||
    reviewedBy.length !== approvals.reviewerCount ||
    uniqueReviewedBy.length !== reviewedBy.length ||
    reviewedBy.some((identity) => !nonEmptyString(identity) || identity.length > 160) ||
    approvals.approvedBy !== reviewedBy.join(",") ||
    !nonEmptyString(approvals.triggeringActor)
  ) {
    violations.push("cloudflare_deployment_protected_approval_required");
  }
  if (
    approvals?.gitCommitSha !== manifest?.gitCommitSha ||
    (options.expectedGitCommitSha && approvals?.gitCommitSha !== options.expectedGitCommitSha)
  ) {
    violations.push("cloudflare_deployment_approval_commit_binding_required");
  }
  if (
    !/^[1-9]\d*$/u.test(String(approvals?.workflowRunId ?? "")) ||
    !/^[1-9]\d*$/u.test(String(approvals?.workflowRunAttempt ?? "")) ||
    (options.expectedWorkflowRunId &&
      String(approvals?.workflowRunId) !== String(options.expectedWorkflowRunId)) ||
    (options.expectedWorkflowRunAttempt &&
      String(approvals?.workflowRunAttempt) !== String(options.expectedWorkflowRunAttempt))
  ) {
    violations.push("cloudflare_deployment_approval_run_binding_required");
  }
  if (
    reviewedBy.some(
      (identity) =>
        String(identity).toLowerCase() === String(approvals?.triggeringActor ?? "").toLowerCase()
    )
  ) {
    violations.push("cloudflare_deployment_approval_self_review_forbidden");
  }
  if (
    (approvalModel === "github_environment_required_reviewers" &&
      approvalReviewSource !== "github_actions_workflow_run_review_history") ||
    (approvalModel === "external_signed_approval" &&
      approvalReviewSource !== "external_signed_approval_evidence")
  ) {
    violations.push("cloudflare_deployment_approval_source_binding_required");
  }
  if (
    approvalModel === "external_signed_approval" &&
    (
      !isEvidencePath(approvals?.evidencePath) ||
      !hasSha256(approvals?.evidenceSha256) ||
      options.externalApprovalValidation?.valid !== true
    )
  ) {
    violations.push("cloudflare_deployment_external_approval_evidence_required");
  }

  const wrangler = manifest?.wrangler;
  if (
    !isRecord(wrangler) ||
    !isWranglerVersion(wrangler.version) ||
    wrangler.auditClean !== true ||
    wrangler.checkPassed !== true ||
    wrangler.dryRunPassed !== true ||
    wrangler.checkCommand !== "npm run verify:cloudflare-deployment && npm run verify:cloudflare-api-worker && npm run verify:cloudflare-api-worker-domain-ownership:analyze && npm run verify:cloudflare-hyperdrive-live" ||
    wrangler.apiWorkerDryRunCommand !== expectedWranglerApiWorkerDryRunCommand(environment?.apiWorkerName) ||
    wrangler.apiWorkerStatusCommand !== expectedWranglerApiWorkerStatusCommand(environment?.apiWorkerName) ||
    !isWorkDirectoryPath(wrangler.apiWorkerDryRunBundlePath) ||
    wrangler.apiWorkerDryRunBundlePath !== "work/cloudflare-api-worker-dry-run" ||
    !isEvidencePath(wrangler.apiWorkerDryRunLogPath, { allowBundle: true }) ||
    !isEvidencePath(wrangler.apiWorkerStatusJsonPath) ||
    wrangler.deployCommand !== expectedWranglerDryRunCommand(environment?.workerName) ||
    wrangler.statusCommand !== expectedWranglerStatusCommand(environment?.workerName) ||
    !isEvidencePath(wrangler.dryRunLogPath, { allowBundle: true }) ||
    !isWorkDirectoryPath(wrangler.dryRunBundlePath) ||
    !isEvidencePath(wrangler.statusJsonPath)
  ) {
    violations.push("cloudflare_deployment_wrangler_evidence_invalid");
  }
  if (
    !isRecord(wrangler) ||
    wrangler.binaryPath !== "./node_modules/.bin/wrangler" ||
    wrangler.installationMode !== "npm_ci_lockfile" ||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(String(wrangler.dependencySpecifier ?? "")) ||
    wrangler.version !== wrangler.dependencySpecifier ||
    (options.expectedWranglerVersion && wrangler.version !== options.expectedWranglerVersion) ||
    !isFileDigest(wrangler.supplyChainReport) ||
    wrangler.supplyChainReport?.path !== "work/cloudflare-wrangler-lock-report.json"
  ) {
    violations.push("cloudflare_deployment_wrangler_supply_chain_invalid");
  }
  if (
    isRecord(wrangler) &&
    isRecord(environment) &&
    isWorkerName(environment.workerName) &&
    (
      wrangler.deployCommand !== expectedWranglerDryRunCommand(environment.workerName) ||
      wrangler.statusCommand !== expectedWranglerStatusCommand(environment.workerName) ||
      wrangler.apiWorkerDryRunCommand !==
        expectedWranglerApiWorkerDryRunCommand(environment.apiWorkerName) ||
      wrangler.apiWorkerStatusCommand !==
        expectedWranglerApiWorkerStatusCommand(environment.apiWorkerName)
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
    version.securityPolicyId !== "digentra-cloudflare-enterprise-security-2026-06-19" ||
    !isFileDigest(version.versionCaptureJson)
  ) {
    violations.push("cloudflare_deployment_worker_version_invalid");
  }

  const apiVersion = manifest?.apiWorkerVersion;
  if (
    !isRecord(apiVersion) ||
    !isWorkerVersionId(apiVersion.versionId) ||
    !hasSha256(apiVersion.bundleSha256) ||
    !Number.isInteger(apiVersion.bundleBytes) ||
    apiVersion.bundleBytes <= 0 ||
    apiVersion.releaseChannel !== "production" ||
    apiVersion.securityPolicyId !== "digentra-cloudflare-enterprise-security-2026-06-19" ||
    !isFileDigest(apiVersion.versionCaptureJson)
  ) {
    violations.push("cloudflare_deployment_api_worker_version_invalid");
  }

  const rollback = manifest?.rollback;
  if (
    !isRecord(rollback) ||
    !isWorkerVersionId(rollback.apiPreviousVersionId) ||
    !isWorkerVersionId(rollback.previousVersionId) ||
    rollback.apiRollbackCommand !==
      expectedWranglerApiWorkerRollbackCommand(
        rollback.apiPreviousVersionId,
        environment?.apiWorkerName
      ) ||
    rollback.rollbackCommand !==
      expectedWranglerRollbackCommand(rollback.previousVersionId, environment?.workerName) ||
    !isRunbookPath(rollback.runbookPath) ||
    !expectedApiWorkerTrafficSwitch(rollback.apiWorkerTrafficSwitch, {
      apiVersion,
      environment,
      rollback,
      wrangler
    }) ||
    !expectedRollbackTrafficSwitch(rollback.trafficSwitch, {
      environment,
      rollback,
      version,
      wrangler
    }) ||
    !expectedRollbackSmokeTests(rollback.smokeTests) ||
    !expectedRollbackDrill(rollback.drill) ||
    !expectedDatabaseMigrationPosture(rollback.databaseMigrationPosture)
  ) {
    violations.push("cloudflare_deployment_rollback_evidence_required");
  }
  if (
    isRecord(rollback) &&
    isRecord(version) &&
    isWorkerVersionId(rollback.previousVersionId) &&
    isWorkerVersionId(version.versionId) &&
    rollback.previousVersionId === version.versionId
  ) {
    violations.push("cloudflare_deployment_rollback_previous_version_must_differ");
  }
  if (
    isRecord(rollback) &&
    isRecord(apiVersion) &&
    isWorkerVersionId(rollback.apiPreviousVersionId) &&
    isWorkerVersionId(apiVersion.versionId) &&
    rollback.apiPreviousVersionId === apiVersion.versionId
  ) {
    violations.push("cloudflare_deployment_api_worker_rollback_previous_version_must_differ");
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
    isRecord(rollback) &&
    isRecord(environment) &&
    isWorkerName(environment.apiWorkerName) &&
    isWorkerVersionId(rollback.apiPreviousVersionId) &&
    rollback.apiRollbackCommand !==
      expectedWranglerApiWorkerRollbackCommand(
        rollback.apiPreviousVersionId,
        environment.apiWorkerName
      )
  ) {
    violations.push("cloudflare_deployment_api_worker_rollback_target_binding_required");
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
    signedArtifacts.cloudflareApiWorkerKind !== "cloudflare_api_worker" ||
    signedArtifacts.cloudflareWorkerKind !== "cloudflare_worker" ||
    signedArtifacts.verified !== true
  ) {
    violations.push("cloudflare_deployment_signed_artifact_evidence_required");
  }
  if (!signedArtifactEvidenceMatchesDeployment(manifest, options.signedArtifactEvidence)) {
    violations.push("cloudflare_deployment_signed_artifact_digest_mismatch");
  }
  if (!signedApiWorkerArtifactEvidenceMatchesDeployment(manifest, options.signedArtifactEvidence)) {
    violations.push("cloudflare_deployment_signed_api_worker_artifact_digest_mismatch");
  }

  if (secretFindings.length) {
    violations.push("cloudflare_deployment_evidence_must_not_contain_secret_material");
  }

  return {
    generatedAt: manifest?.generatedAt,
    requiredSourceReports,
    secretFindings,
    signedCloudflareApiWorkerArtifactDigest: signedCloudflareApiWorkerArtifactDigest(
      options.signedArtifactEvidence
    ),
    signedCloudflareWorkerArtifactDigest: signedCloudflareWorkerArtifactDigest(
      options.signedArtifactEvidence
    ),
    valid: violations.length === 0,
    violations,
    apiWorkerVersionId: manifest?.apiWorkerVersion?.versionId,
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

async function digestEvidenceFile(relativePath) {
  const contents = await fs.readFile(path.resolve(rootDir, relativePath));

  return {
    bytes: contents.byteLength,
    sha256: `sha256:${createHash("sha256").update(contents).digest("hex")}`
  };
}

function collectJsonStrings(value, strings = []) {
  if (typeof value === "string") {
    strings.push(value);
    return strings;
  }

  if (Array.isArray(value)) {
    value.forEach((entry) => collectJsonStrings(entry, strings));
    return strings;
  }

  if (isRecord(value)) {
    Object.values(value).forEach((entry) => collectJsonStrings(entry, strings));
  }

  return strings;
}

export async function validateCloudflareProtectedDeploymentFileEvidence(manifest) {
  const violations = [];
  const apiWorkerStatusJson = manifest?.rollback?.apiWorkerTrafficSwitch?.statusJson;
  const apiWorkerVersionCaptureJson = manifest?.apiWorkerVersion?.versionCaptureJson;
  const statusJson = manifest?.rollback?.trafficSwitch?.statusJson;
  const versionCaptureJson = manifest?.workerVersion?.versionCaptureJson;
  const wranglerLockReport = manifest?.wrangler?.supplyChainReport;

  if (isFileDigest(wranglerLockReport)) {
    try {
      const reportPath = path.resolve(rootDir, wranglerLockReport.path);
      const actual = await digestEvidenceFile(wranglerLockReport.path);
      if (
        actual.bytes !== wranglerLockReport.bytes ||
        actual.sha256 !== wranglerLockReport.sha256
      ) {
        violations.push("cloudflare_deployment_wrangler_lock_report_digest_mismatch");
      }
      const report = JSON.parse(await fs.readFile(reportPath, "utf8"));
      if (
        report?.schema !== "digentra-cloudflare-wrangler-lock-v1" ||
        report?.ok !== true ||
        report?.version !== manifest?.wrangler?.version
      ) {
        violations.push("cloudflare_deployment_wrangler_lock_report_invalid");
      }
    } catch {
      violations.push("cloudflare_deployment_wrangler_lock_report_read_failed");
    }
  }

  if (isFileDigest(apiWorkerStatusJson)) {
    try {
      const statusJsonPath = path.resolve(rootDir, apiWorkerStatusJson.path);
      const actual = await digestEvidenceFile(apiWorkerStatusJson.path);
      if (
        actual.bytes !== apiWorkerStatusJson.bytes ||
        actual.sha256 !== apiWorkerStatusJson.sha256
      ) {
        violations.push("cloudflare_deployment_api_worker_status_json_digest_mismatch");
      }
      const statusJsonContents = JSON.parse(await fs.readFile(statusJsonPath, "utf8"));
      const statusJsonStrings = collectJsonStrings(statusJsonContents);
      const candidateVersionId = manifest?.apiWorkerVersion?.versionId;
      const previousVersionId = manifest?.rollback?.apiPreviousVersionId;

      if (
        !statusJsonStrings.includes(candidateVersionId) ||
        !statusJsonStrings.includes(previousVersionId)
      ) {
        violations.push("cloudflare_deployment_api_worker_status_json_version_mismatch");
      }
    } catch {
      violations.push("cloudflare_deployment_api_worker_status_json_read_failed");
    }
  }

  if (isFileDigest(apiWorkerVersionCaptureJson)) {
    try {
      const versionCapturePath = path.resolve(rootDir, apiWorkerVersionCaptureJson.path);
      const actual = await digestEvidenceFile(apiWorkerVersionCaptureJson.path);
      if (
        actual.bytes !== apiWorkerVersionCaptureJson.bytes ||
        actual.sha256 !== apiWorkerVersionCaptureJson.sha256
      ) {
        violations.push("cloudflare_deployment_api_worker_version_capture_digest_mismatch");
      }
      const capture = JSON.parse(await fs.readFile(versionCapturePath, "utf8"));

      if (
        capture?.schema !== "digentra-cloudflare-worker-version-capture-v1" ||
        capture?.versionId !== manifest?.apiWorkerVersion?.versionId
      ) {
        violations.push("cloudflare_deployment_api_worker_version_capture_version_mismatch");
      }
    } catch {
      violations.push("cloudflare_deployment_api_worker_version_capture_read_failed");
    }
  }

  if (isFileDigest(statusJson)) {
    try {
      const statusJsonPath = path.resolve(rootDir, statusJson.path);
      const actual = await digestEvidenceFile(statusJson.path);
      if (actual.bytes !== statusJson.bytes || actual.sha256 !== statusJson.sha256) {
        violations.push("cloudflare_deployment_status_json_digest_mismatch");
      }
      const statusJsonContents = JSON.parse(await fs.readFile(statusJsonPath, "utf8"));
      const statusJsonStrings = collectJsonStrings(statusJsonContents);
      const candidateVersionId = manifest?.workerVersion?.versionId;
      const previousVersionId = manifest?.rollback?.previousVersionId;

      if (
        !statusJsonStrings.includes(candidateVersionId) ||
        !statusJsonStrings.includes(previousVersionId)
      ) {
        violations.push("cloudflare_deployment_status_json_version_mismatch");
      }
    } catch {
      violations.push("cloudflare_deployment_status_json_read_failed");
    }
  }

  if (isFileDigest(versionCaptureJson)) {
    try {
      const versionCapturePath = path.resolve(rootDir, versionCaptureJson.path);
      const actual = await digestEvidenceFile(versionCaptureJson.path);
      if (actual.bytes !== versionCaptureJson.bytes || actual.sha256 !== versionCaptureJson.sha256) {
        violations.push("cloudflare_deployment_version_capture_digest_mismatch");
      }
      const capture = JSON.parse(await fs.readFile(versionCapturePath, "utf8"));

      if (
        capture?.schema !== "digentra-cloudflare-worker-version-capture-v1" ||
        capture?.versionId !== manifest?.workerVersion?.versionId
      ) {
        violations.push("cloudflare_deployment_version_capture_version_mismatch");
      }
    } catch {
      violations.push("cloudflare_deployment_version_capture_read_failed");
    }
  }

  if (Array.isArray(manifest?.sourceReports)) {
    for (const report of manifest.sourceReports) {
      try {
        await fs.access(path.resolve(rootDir, report));
      } catch {
        violations.push(`cloudflare_deployment_source_report_missing:${report}`);
      }
    }
  }

  return violations;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    packageContents,
    workflow,
    approvalEvidenceWriter,
    approvalProvenanceResolver,
    wranglerAttestor
  ] = await Promise.all([
    readText(packagePath),
    readText(workflowPath),
    readText(approvalEvidenceWriterPath),
    readText(approvalProvenanceResolverPath),
    readText(wranglerAttestorPath)
  ]);
  const packageJson = packageContents ? JSON.parse(packageContents) : undefined;
  const workflowValidation = validateCloudflareProtectedDeploymentWorkflow(workflow);
  const approvalEvidenceWriterTokens = [
    "validateCloudflareApprovalEvidenceForWrite",
    "cloudflare_approval_writer_template_not_allowed",
    "cloudflare_approval_writer_secret_material_detected",
    "secretValuePatterns",
    "forbiddenKeyPattern",
    "maxApprovalEvidenceBytes"
  ];
  const missingApprovalWriterTokens = approvalEvidenceWriterTokens.filter((token) =>
    !approvalEvidenceWriter?.includes(token)
  );
  const releaseProvenanceSourceTokens = [
    [
      approvalProvenanceResolver,
      [
        "analyzeGitHubEnvironmentReviewHistory",
        "analyzeExternalApprovalEvidenceProvenance",
        "actions/runs/${runId}/approvals",
        "cloudflare_environment_self_review_forbidden",
        "--external-evidence"
      ]
    ],
    [
      wranglerAttestor,
      [
        "validateLockedWranglerInstallation",
        "wrangler_dependency_specifier_must_be_exact",
        "wrangler_binary_version_mismatch",
        "./node_modules/.bin/wrangler",
        "GITHUB_ENV"
      ]
    ]
  ];
  const missingReleaseProvenanceSourceTokens = releaseProvenanceSourceTokens.flatMap(
    ([source, tokens]) => tokens.filter((token) => !source?.includes(token))
  );
  const evidenceRequired = cloudflareProtectedDeploymentEvidenceRequired(process.env, {
    currentEnv: checkCurrentEnv
  });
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
  let githubEnvironmentProtection = {
    valid: !evidenceRequired,
    violations: []
  };
  let externalApprovalValidation = {
    valid: false,
    violations: []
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
        let signedArtifactEvidenceSha256;
        let signedArtifactEvidenceReadFailed = false;
        let externalApprovalEvidenceReadFailed = false;

        if (isEvidencePath(manifest?.signedArtifacts?.evidencePath)) {
          try {
            const signedArtifactEvidencePath = path.resolve(
              rootDir,
              manifest.signedArtifacts.evidencePath
            );
            const signedArtifactEvidenceContents = await fs.readFile(
              signedArtifactEvidencePath,
              "utf8"
            );
            signedArtifactEvidenceSha256 = sha256OfString(signedArtifactEvidenceContents);
            signedArtifactEvidence = JSON.parse(signedArtifactEvidenceContents);
          } catch {
            signedArtifactEvidenceReadFailed = true;
          }
        }

        const approvalEvidencePath =
          process.env.CLOUDFLARE_APPROVAL_EVIDENCE_PATH?.trim() ||
          manifest?.approvals?.evidencePath;
        const approvalPublicKeyPem = normalizePem(
          process.env.CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY
        );

        if (isEvidencePath(approvalEvidencePath)) {
          try {
            const approvalEvidenceContents = await fs.readFile(
              path.resolve(rootDir, approvalEvidencePath),
              "utf8"
            );
            const approvalEvidence = JSON.parse(approvalEvidenceContents);
            externalApprovalValidation = validateExternalCloudflareApprovalEvidence(
              approvalEvidence,
              manifest,
              {
                approvalEvidenceSha256: sha256OfString(approvalEvidenceContents),
                publicKeyPem: approvalPublicKeyPem,
                signedArtifactEvidenceSha256
              }
            );
          } catch {
            externalApprovalEvidenceReadFailed = true;
          }
        }

        manifestValidation = validateCloudflareProtectedDeploymentManifest(
          manifest,
          {
            externalApprovalValidation,
            expectedGitCommitSha: process.env.GITHUB_SHA?.trim(),
            expectedWorkflowRunAttempt: process.env.GITHUB_RUN_ATTEMPT?.trim(),
            expectedWorkflowRunId: process.env.GITHUB_RUN_ID?.trim(),
            expectedWranglerVersion:
              packageJson?.devDependencies?.wrangler ?? packageJson?.dependencies?.wrangler,
            signedArtifactEvidence
          }
        );
        const fileEvidenceViolations = await validateCloudflareProtectedDeploymentFileEvidence(
          manifest
        );
        if (fileEvidenceViolations.length) {
          manifestValidation = {
            ...manifestValidation,
            valid: false,
            violations: [
              ...manifestValidation.violations,
              ...fileEvidenceViolations
            ]
          };
        }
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
        if (externalApprovalEvidenceReadFailed) {
          externalApprovalValidation = {
            valid: false,
            violations: ["cloudflare_external_approval_evidence_read_failed"]
          };
          manifestValidation = {
            ...manifestValidation,
            valid: false,
            violations: [
              ...manifestValidation.violations,
              "cloudflare_external_approval_evidence_read_failed"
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

  if (evidenceRequired || checkCurrentEnv) {
    githubEnvironmentProtection = runGitHubEnvironmentProtectionProbe();
  }
  const approvalPolicyValidation = validateCloudflareProtectedApprovalPolicy({
    externalApproval: externalApprovalValidation,
    githubEnvironment: githubEnvironmentProtection
  });

  const manifestEvidenceConfigured = evidenceRequired || Boolean(evidencePathValue);
  let manifestEvidenceStatus = "skipped";
  if (manifestEvidenceConfigured) {
    manifestEvidenceStatus = manifestValidation.valid ? "passed" : "failed";
  }
  const results = [
    {
      details: {
        actualCommand: packageJson?.scripts?.["verify:cloudflare-protected-deployment"],
        actualCurrentEnvCommand:
          packageJson?.scripts?.["verify:cloudflare-protected-deployment:env"]
      },
      name: "package-script-verify-cloudflare-protected-deployment",
      required: true,
      status:
        packageJson?.scripts?.["verify:cloudflare-protected-deployment"] ===
        "node scripts/verify/cloudflare-protected-deployment-contract.mjs" &&
        packageJson?.scripts?.["verify:cloudflare-protected-deployment:env"] ===
        "node scripts/verify/cloudflare-protected-deployment-contract.mjs --current-env"
          ? "passed"
          : "failed",
      title: "package.json exposes static and current-env protected Cloudflare deployment evidence verifiers"
    },
    {
      details: {
        actualTemplateCommand: packageJson?.scripts?.["cloudflare:approval-evidence:template"],
        actualWriteCommand: packageJson?.scripts?.["cloudflare:approval-evidence:write"],
        missingApprovalWriterTokens
      },
      name: "package-script-cloudflare-approval-evidence-writers",
      required: true,
      status:
        packageJson?.scripts?.["cloudflare:approval-evidence:template"] ===
        "node scripts/deploy/write-cloudflare-approval-evidence-template.mjs" &&
        packageJson?.scripts?.["cloudflare:approval-evidence:write"] ===
        "node scripts/deploy/write-cloudflare-approval-evidence.mjs" &&
        missingApprovalWriterTokens.length === 0
          ? "passed"
          : "failed",
      title: "package.json exposes Cloudflare approval evidence template and protected materializer commands"
    },
    {
      details: {
        actualWranglerLockCommand: packageJson?.scripts?.["verify:cloudflare-wrangler-lock"],
        missingReleaseProvenanceSourceTokens
      },
      name: "cloudflare-release-supply-chain-and-approval-provenance-sources",
      required: true,
      status:
        packageJson?.scripts?.["verify:cloudflare-wrangler-lock"] ===
          "node scripts/deploy/attest-locked-wrangler.mjs" &&
        missingReleaseProvenanceSourceTokens.length === 0
          ? "passed"
          : "failed",
      title: "Cloudflare release uses lockfile-attested Wrangler and authoritative approval provenance"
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
    },
    {
      details: githubEnvironmentProtection,
      name: "cloudflare-github-environment-protection",
      required: evidenceRequired || checkCurrentEnv,
      status:
        evidenceRequired || checkCurrentEnv
          ? (
              githubEnvironmentProtection.valid
                ? "passed"
                : (approvalPolicyValidation.valid ? "skipped" : "failed")
            )
          : "skipped",
      title: "Cloudflare production GitHub environment has required reviewer protection and admin bypass disabled"
    },
    {
      details: externalApprovalValidation,
      name: "cloudflare-external-signed-approval",
      required:
        (evidenceRequired || checkCurrentEnv) &&
        approvalPolicyValidation.approvalModel === "external_signed_approval",
      status:
        externalApprovalValidation.valid
          ? "passed"
          : (approvalPolicyValidation.approvalModel === "external_signed_approval" ? "failed" : "skipped"),
      title: "Cloudflare production fallback approval evidence is signed and target-bound"
    },
    {
      details: approvalPolicyValidation,
      name: "cloudflare-production-approval-policy",
      required: evidenceRequired || checkCurrentEnv,
      status:
        evidenceRequired || checkCurrentEnv
          ? (approvalPolicyValidation.valid ? "passed" : "failed")
          : "skipped",
      title: "Cloudflare production promotion has native GitHub protection or a signed external approval"
    }
  ];
  const failed = results.filter((result) => result.status === "failed");
  const report = {
    cloudflareProtectedDeploymentEvidenceRequired: evidenceRequired,
    checkCurrentEnv,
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
