import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeCloudflareApiWorkerDomainOwnership,
  cloudflareApiWorkerOwnershipPrerequisiteDigest,
  loadCloudflareApiWorkerDomainOwnershipInput
} from "./cloudflare-api-worker-domain-ownership-contract.mjs";

const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const reportPath = path.join(rootDir, "work", "enterprise-signed-artifacts-report.json");
const defaultEvidencePath = path.join(rootDir, "work", "enterprise-signed-artifacts-evidence.json");
const evidenceSchema = "digentra-signed-deployment-artifacts-v1";
const maxFutureSkewMinutes = 5;
const maxEvidenceAgeHours = 48;
const maxEvidenceValidityDays = 14;
const requiredArtifactKinds = [
  "cloudflare_api_worker",
  "web_bundle",
  "cloudflare_worker",
  "mobile_ios",
  "mobile_android",
  "database_migration_bundle"
];
const requiredWorkflowTokens = [
  "npm run verify:enterprise-signed-artifacts",
  "actions/attest@v4",
  "id-token: write",
  "attestations: write",
  "contents: read",
  "subject-path: work/enterprise-signed-artifacts-report.json",
  "gh attestation verify work/enterprise-signed-artifacts-report.json",
  "--repo \"$GITHUB_REPOSITORY\"",
  "--cert-oidc-issuer https://token.actions.githubusercontent.com",
  "--predicate-type https://slsa.dev/provenance/v1",
  "--signer-workflow \"github.com/$GITHUB_REPOSITORY/.github/workflows/enterprise-readiness.yml\"",
  "--format=json > work/enterprise-signed-artifacts-report-attestation.json",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-api-worker-domain-ownership:analyze",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run deploy:cloudflare-api:dry-run",
  "enterprise-signed-artifact-reports",
  "work/enterprise-signed-artifacts-report.json",
  "work/enterprise-signed-artifacts-report-attestation.json",
  "work/cloudflare-api-worker-contract-report.json",
  "work/cloudflare-api-worker-domain-ownership-report.json",
  "work/cloudflare-hyperdrive-live-report.json",
  "work/cloudflare-api-worker-dry-run",
  "work/cloudflare-api-worker-dry-run.log"
];
const protectedReleaseJobName = "cloudflare-protected-deployment:";
const minimumSignedArtifactsJobTimeoutMinutes = 60;
const minimumProtectedReleaseJobTimeoutMinutes = 120;
const protectedReleaseEvidenceDownloadStep =
  "Download signed artifact evidence manifest";
const protectedReleaseSignedArtifactGateStep =
  "Run enterprise signed artifact gate with production evidence";
const protectedReleaseUnitGateStep = "Run enterprise unit regression suite";
const protectedReleaseSmokeGateStep = "Run enterprise smoke evidence";
const protectedReleaseGateStep = "Run protected production readiness gate";
const protectedReleaseEvidenceBuildStep = "Build Cloudflare protected deployment evidence";
const requiredProtectedReleaseWorkflowTokens = [
  protectedReleaseJobName,
  "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: work/enterprise-signed-artifacts-evidence.json",
  "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: \"true\"",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-api-worker-domain-ownership:analyze",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run deploy:cloudflare-api:dry-run",
  protectedReleaseEvidenceDownloadStep,
  "uses: actions/download-artifact@v4",
  "name: enterprise-signed-artifact-reports",
  "path: work",
  protectedReleaseSignedArtifactGateStep,
  "npm run verify:enterprise-signed-artifacts",
  protectedReleaseUnitGateStep,
  "npm run test:unit",
  protectedReleaseSmokeGateStep,
  "npm run smoke:enterprise",
  protectedReleaseGateStep,
  "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release"
];
const requiredSourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/enterprise-secops-provenance-report.json",
  "work/enterprise-sast-sarif-report.json",
  "work/enterprise-continuity-ledger-report.json"
];
const requiredCloudflareApiWorkerSecurityEvidencePaths = [
  "apiWorkerContractReportPath",
  "apiWorkerDomainOwnershipReportPath",
  "apiWorkerDryRunBundlePath",
  "apiWorkerDryRunLogPath",
  "hyperdriveLiveReportPath"
];
const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu
];
const forbiddenKeyPattern =
  /(?:api[_-]?key|authorization|bearer|client[_-]?secret|credential|database[_-]?url|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;
const isoTimestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u;
const timestampCandidateKeyPattern =
  /^(?:integratedTime|logTimestamp|time|timestamp|verifiedAt)$/iu;
const timestampSourceKeyPattern =
  /^(?:log|logSource|source|timestampSource|transparencyLog)$/iu;
const certificateRepositoryClaimKeyPattern =
  /^(?:githubRepository|repository|sourceRepository)$/iu;
const certificateWorkflowClaimKeyPattern =
  /^(?:jobWorkflowRef|signerWorkflow|subjectAlternativeName|subjectAltName|workflow|workflowRef)$/iu;
const trustedTimestampSourceTokens = new Set([
  "rekor",
  "rekor-v2",
  "sigstore",
  "sigstore-rekor",
  "sigstore-tlog",
  "sigstore-transparency-log",
  "transparency-log",
  "tlog"
]);

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, canonicalJson(value[key])])
  );
}

function canonicalEqual(left, right) {
  return JSON.stringify(canonicalJson(left)) === JSON.stringify(canonicalJson(right));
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

function parseIsoTimestamp(value) {
  if (!nonEmptyString(value) || !isoTimestampPattern.test(value)) {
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

function isNotFutureIsoTimestamp(value, now) {
  const parsed = parseIsoTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= maxFutureSkewMinutes * 60_000
  );
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function sha256Hex(value) {
  if (!hasSha256(value)) {
    return undefined;
  }

  return value.slice("sha256:".length);
}

function hasGitCommitSha(value) {
  return typeof value === "string" && /^[a-f0-9]{40}$/u.test(value);
}

function hasChangeTicket(value) {
  return typeof value === "string" && /^CHG-\d{3,}$/u.test(value);
}

function isEvidencePath(value, { allowBundle = false } = {}) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  const allowedExtensions = allowBundle
    ? [".json", ".bundle", ".intoto.jsonl", ".log", ".txt"]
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
    !/^https?:\/\//iu.test(normalized) &&
    normalized.startsWith("work/") &&
    !normalized.includes(".")
  );
}

function isArtifactUri(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");
  if (
    normalized.startsWith("oci://") &&
    /@sha256:[a-f0-9]{64}$/u.test(normalized)
  ) {
    return true;
  }

  return (
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    !/^[a-z][a-z0-9+.-]*:/iu.test(normalized) &&
    normalized.startsWith("work/deployment-artifacts/") &&
    /\.(?:apk|aab|app|bundle|json|tar|tgz|zip)$/iu.test(normalized)
  );
}

function artifactUriMatchesKind(kind, value) {
  if (!requiredArtifactKinds.includes(kind) || !nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  if (normalized.startsWith("oci://")) {
    return normalized.includes(`/digentra/${kind}@sha256:`);
  }

  const fileName = normalized.split("/").pop() ?? "";

  return (
    normalized.startsWith("work/deployment-artifacts/") &&
    (
      fileName === `${kind}.zip` ||
      fileName.startsWith(`${kind}.`) ||
      fileName.startsWith(`${kind}-`) ||
      fileName.startsWith(`${kind}_`)
    )
  );
}

function isLocalArtifactUri(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  return (
    !normalized.startsWith("oci://") &&
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    !/^[a-z][a-z0-9+.-]*:/iu.test(normalized) &&
    normalized.startsWith("work/deployment-artifacts/")
  );
}

function resolveWorkArtifactPath(rootDir, artifactPath) {
  const normalized = artifactPath.replaceAll("\\", "/");
  const resolved = path.resolve(rootDir, normalized);
  const workRoot = path.resolve(rootDir, "work");

  if (!resolved.startsWith(`${workRoot}${path.sep}`)) {
    return undefined;
  }

  return resolved;
}

async function fileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    let byteSize = 0;

    stream.on("data", (chunk) => {
      byteSize += chunk.byteLength;
      hash.update(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      resolve({
        byteSize,
        sha256: `sha256:${hash.digest("hex")}`
      });
    });
  });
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

function collectStringValues(value, values = []) {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectStringValues(entry, values));
    return values;
  }

  if (typeof value === "string") {
    values.push(value);
    return values;
  }

  if (isRecord(value)) {
    Object.values(value).forEach((entry) => collectStringValues(entry, values));
  }

  return values;
}

function commandIncludes(command, token) {
  return nonEmptyString(command) && command.includes(token);
}

function commandIncludesValue(command, flag, value) {
  return (
    commandIncludes(command, `${flag} ${value}`) ||
    commandIncludes(command, `${flag} "${value}"`) ||
    commandIncludes(command, `${flag} '${value}'`)
  );
}

function commandIncludesFormatJson(command) {
  return commandIncludes(command, "--format=json") || commandIncludes(command, "--format json");
}

function commandRedirectsToPath(command, outputPath) {
  return (
    nonEmptyString(outputPath) &&
    (commandIncludes(command, `> ${outputPath}`) ||
      commandIncludes(command, `> "${outputPath}"`) ||
      commandIncludes(command, `> '${outputPath}'`))
  );
}

function workflowJobBody(workflow, jobName) {
  if (!nonEmptyString(workflow) || !nonEmptyString(jobName)) {
    return "";
  }

  const jobHeaderPattern = new RegExp(`\\n  ${jobName.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}:`);
  const match = workflow.match(jobHeaderPattern);
  const start = match?.index ?? (workflow.startsWith(`  ${jobName}:`) ? 0 : -1);

  if (start < 0) {
    return "";
  }

  const jobBody = workflow.slice(start);
  const nextJobMatch = jobBody.slice(1).match(/\n  [A-Za-z0-9_-]+:/u);

  return nextJobMatch?.index === undefined
    ? jobBody
    : jobBody.slice(0, nextJobMatch.index + 1);
}

function workflowJobHasExclusiveMinimumTimeout(workflow, jobName, minimumMinutes) {
  const jobBody = workflowJobBody(workflow, jobName);
  const timeoutMatches = [
    ...jobBody.matchAll(/^    timeout-minutes:\s*([0-9]+)\s*$/gmu)
  ];

  if (timeoutMatches.length !== 1) {
    return false;
  }

  const timeoutMinutes = Number(timeoutMatches[0][1]);

  return (
    Number.isSafeInteger(timeoutMinutes) &&
    timeoutMinutes >= minimumMinutes
  );
}

export function enterpriseSignedArtifactsRequired(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    ) ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function validateSignedArtifactWorkflow(workflow) {
  const signedArtifactsJob = workflowJobBody(workflow, "signed-artifacts");
  const missing = requiredWorkflowTokens.filter((token) => !signedArtifactsJob.includes(token));

  if (
    !workflowJobHasExclusiveMinimumTimeout(
      workflow,
      "signed-artifacts",
      minimumSignedArtifactsJobTimeoutMinutes
    )
  ) {
    missing.push("signed_artifacts_job_timeout_minutes_minimum_60");
  }

  return {
    missing,
    valid: missing.length === 0
  };
}

function stepBody(workflow, stepName) {
  const start = workflow?.indexOf(`- name: ${stepName}`) ?? -1;
  if (start < 0) {
    return undefined;
  }

  const nextStep = workflow.indexOf("\n      - name:", start + 1);

  return workflow.slice(start, nextStep < 0 ? undefined : nextStep);
}

export function validateSignedArtifactProtectedReleaseWorkflow(workflow) {
  const protectedJob = workflowJobBody(
    workflow,
    "cloudflare-protected-deployment"
  );
  const signedArtifactGateIndex =
    protectedJob.indexOf(`- name: ${protectedReleaseSignedArtifactGateStep}`);
  const unitGateIndex = protectedJob.indexOf(`- name: ${protectedReleaseUnitGateStep}`);
  const smokeGateIndex = protectedJob.indexOf(`- name: ${protectedReleaseSmokeGateStep}`);
  const releaseGateIndex = protectedJob.indexOf(`- name: ${protectedReleaseGateStep}`);
  const evidenceBuildIndex = protectedJob.indexOf(`- name: ${protectedReleaseEvidenceBuildStep}`);
  const evidenceDownloadIndex =
    protectedJob.indexOf(`- name: ${protectedReleaseEvidenceDownloadStep}`);
  const apiWorkerContractIndex =
    protectedJob.indexOf("- name: Validate Cloudflare API Worker production contract");
  const apiWorkerDryRunIndex =
    protectedJob.indexOf("- name: Run Cloudflare API Worker production dry-run");
  const signedArtifactEvidenceDownloadStepBody =
    stepBody(protectedJob, protectedReleaseEvidenceDownloadStep);
  const signedArtifactGateStepBody = stepBody(protectedJob, protectedReleaseSignedArtifactGateStep);
  const releaseGateStepBody = stepBody(protectedJob, protectedReleaseGateStep);
  const missing = requiredProtectedReleaseWorkflowTokens.filter((token) => !protectedJob.includes(token));
  const orderViolations = [];

  if (
    !workflowJobHasExclusiveMinimumTimeout(
      workflow,
      "cloudflare-protected-deployment",
      minimumProtectedReleaseJobTimeoutMinutes
    )
  ) {
    missing.push("protected_release_job_timeout_minutes_minimum_120");
  }

  if (
    signedArtifactGateIndex < 0 ||
    unitGateIndex < 0 ||
    signedArtifactGateIndex > unitGateIndex
  ) {
    orderViolations.push("signed_artifact_gate_must_run_before_unit_gate");
  }

  if (
    unitGateIndex < 0 ||
    smokeGateIndex < 0 ||
    unitGateIndex > smokeGateIndex
  ) {
    orderViolations.push("unit_gate_must_run_before_smoke_gate");
  }

  if (
    smokeGateIndex < 0 ||
    releaseGateIndex < 0 ||
    smokeGateIndex > releaseGateIndex
  ) {
    orderViolations.push("smoke_gate_must_run_before_release_gate");
  }

  if (
    signedArtifactGateIndex < 0 ||
    evidenceBuildIndex < 0 ||
    signedArtifactGateIndex > evidenceBuildIndex
  ) {
    orderViolations.push("signed_artifact_gate_must_run_before_cloudflare_evidence_claim");
  }

  if (
    signedArtifactGateIndex < 0 ||
    evidenceDownloadIndex < 0 ||
    evidenceDownloadIndex > signedArtifactGateIndex
  ) {
    orderViolations.push("signed_artifact_evidence_must_be_downloaded_before_gate");
  }

  if (
    signedArtifactGateIndex < 0 ||
    apiWorkerContractIndex < 0 ||
    apiWorkerDryRunIndex < 0 ||
    apiWorkerContractIndex > signedArtifactGateIndex ||
    apiWorkerDryRunIndex > signedArtifactGateIndex
  ) {
    orderViolations.push("cloudflare_api_worker_evidence_must_run_before_signed_artifact_gate");
  }

  if (
    apiWorkerContractIndex >= 0 &&
    apiWorkerDryRunIndex >= 0 &&
    apiWorkerDryRunIndex < apiWorkerContractIndex
  ) {
    orderViolations.push("cloudflare_api_worker_contract_must_run_before_dry_run");
  }

  if (
    !signedArtifactEvidenceDownloadStepBody?.includes("uses: actions/download-artifact@v4") ||
    !signedArtifactEvidenceDownloadStepBody?.includes("name: enterprise-signed-artifact-reports") ||
    !signedArtifactEvidenceDownloadStepBody?.includes("path: work")
  ) {
    missing.push("protected_release_signed_artifact_evidence_download_step");
  }

  if (!signedArtifactGateStepBody?.includes("npm run verify:enterprise-signed-artifacts")) {
    missing.push("protected_release_signed_artifact_gate_run_command");
  }

  if (
    !releaseGateStepBody?.includes(
      "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release"
    )
  ) {
    missing.push("protected_release_gate_must_run_production_release_command");
  }

  return {
    missing: [...new Set(missing)],
    orderViolations,
    valid: missing.length === 0 && orderViolations.length === 0
  };
}

function validateArtifact(artifact, manifest, violations, seen, now) {
  if (!isRecord(artifact)) {
    violations.push("signed_artifact_entry_must_be_object");
    return;
  }

  if (!/^artifact_[a-z0-9_:-]+$/u.test(String(artifact.id ?? ""))) {
    violations.push("signed_artifact_id_invalid");
  } else if (seen.ids.has(artifact.id)) {
    violations.push("signed_artifact_id_duplicate");
  } else {
    seen.ids.add(artifact.id);
  }

  if (!requiredArtifactKinds.includes(artifact.kind)) {
    violations.push("signed_artifact_kind_invalid");
  } else if (seen.kinds.has(artifact.kind)) {
    violations.push("signed_artifact_kind_duplicate");
  } else {
    seen.kinds.add(artifact.kind);
  }

  if (!isArtifactUri(artifact.artifactUri)) {
    violations.push("signed_artifact_uri_invalid");
  } else if (seen.uris.has(artifact.artifactUri)) {
    violations.push("signed_artifact_uri_duplicate");
  } else {
    seen.uris.add(artifact.artifactUri);
  }

  if (
    isArtifactUri(artifact.artifactUri) &&
    !artifactUriMatchesKind(artifact.kind, artifact.artifactUri)
  ) {
    violations.push("signed_artifact_uri_kind_mismatch");
  }

  if (!hasSha256(artifact.sha256)) {
    violations.push("signed_artifact_sha256_invalid");
  }

  if (typeof artifact.artifactUri === "string" && artifact.artifactUri.startsWith("oci://")) {
    const digest = artifact.artifactUri.match(/@sha256:([a-f0-9]{64})$/u)?.[1];

    if (digest && `sha256:${digest}` !== artifact.sha256) {
      violations.push("signed_artifact_oci_digest_mismatch");
    }
  }

  if (!Number.isInteger(artifact.byteSize) || artifact.byteSize <= 0) {
    violations.push("signed_artifact_byte_size_invalid");
  }

  if (!nonEmptyString(artifact.buildCommand)) {
    violations.push("signed_artifact_build_command_required");
  }

  const attestation = artifact.attestation;

  if (!isRecord(attestation)) {
    violations.push("signed_artifact_attestation_required");
    return;
  }

  if (attestation.type !== "github_artifact_attestation") {
    violations.push("signed_artifact_attestation_type_invalid");
  }

  if (attestation.action !== "actions/attest@v4") {
    violations.push("signed_artifact_attestation_action_invalid");
  }

  if (attestation.verified !== true) {
    violations.push("signed_artifact_attestation_must_be_verified");
  }

  const verificationCommand = attestation.verificationCommand;
  const signerWorkflow = `github.com/${manifest.ci?.repository}/.github/workflows/enterprise-readiness.yml`;

  if (
    !nonEmptyString(verificationCommand) ||
    !commandIncludes(verificationCommand, "gh attestation verify") ||
    !commandIncludesValue(verificationCommand, "--repo", manifest.ci?.repository) ||
    !commandIncludes(
      verificationCommand,
      "--cert-oidc-issuer https://token.actions.githubusercontent.com"
    ) ||
    !commandIncludes(verificationCommand, "--predicate-type https://slsa.dev/provenance/v1") ||
    !commandIncludesValue(verificationCommand, "--signer-workflow", signerWorkflow) ||
    !commandIncludesFormatJson(verificationCommand)
  ) {
    violations.push("signed_artifact_attestation_verification_command_required");
  }

  if (
    isEvidencePath(attestation.verificationResultPath) &&
    !commandRedirectsToPath(verificationCommand, attestation.verificationResultPath)
  ) {
    violations.push("signed_artifact_attestation_verification_result_path_mismatch");
  }

  if (attestation.signerWorkflow !== signerWorkflow) {
    violations.push("signed_artifact_attestation_signer_workflow_mismatch");
  }

  if (attestation.issuer !== "https://token.actions.githubusercontent.com") {
    violations.push("signed_artifact_attestation_issuer_invalid");
  }

  if (attestation.predicateType !== "https://slsa.dev/provenance/v1") {
    violations.push("signed_artifact_attestation_predicate_invalid");
  }

  if (attestation.sourceRepository !== manifest.ci?.repository) {
    violations.push("signed_artifact_attestation_repository_mismatch");
  }

  if (attestation.workflow !== manifest.ci?.workflow) {
    violations.push("signed_artifact_attestation_workflow_mismatch");
  }

  if (attestation.subjectDigest !== artifact.sha256) {
    violations.push("signed_artifact_attestation_digest_mismatch");
  }

  const verifiedAt = parseTimestamp(attestation.verifiedAt);
  const generatedAt = parseTimestamp(manifest.generatedAt);
  if (
    !verifiedAt ||
    !generatedAt ||
    verifiedAt < generatedAt ||
    !isNotFutureTimestamp(attestation.verifiedAt, now)
  ) {
    violations.push("signed_artifact_attestation_verified_at_invalid");
  }

  if (!isEvidencePath(attestation.bundlePath, { allowBundle: true })) {
    violations.push("signed_artifact_attestation_bundle_path_invalid");
  }

  if (!isEvidencePath(attestation.verificationResultPath)) {
    violations.push("signed_artifact_attestation_verification_result_path_required");
  }

  if (artifact.kind === "cloudflare_api_worker") {
    validateCloudflareApiWorkerArtifactSecurityEvidence(artifact, violations);
  }
}

function validateCloudflareApiWorkerArtifactSecurityEvidence(artifact, violations) {
  const securityEvidence = artifact.securityEvidence;

  if (!isRecord(securityEvidence)) {
    violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
    return;
  }

  for (const field of requiredCloudflareApiWorkerSecurityEvidencePaths) {
    const validPath = field === "apiWorkerDryRunBundlePath"
      ? isWorkDirectoryPath(securityEvidence[field])
      : isEvidencePath(securityEvidence[field], { allowBundle: field.endsWith("LogPath") });

    if (!validPath) {
      violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
    }
  }
}

function subjectDigestMatches(subject, artifact) {
  if (!isRecord(subject) || !isRecord(subject.digest)) {
    return false;
  }

  return subject.digest.sha256 === sha256Hex(artifact.sha256);
}

function subjectNameMatches(subject, artifact) {
  return isRecord(subject) && subject.name === artifact.artifactUri;
}

function subjectIdentityMatches(subject, artifact) {
  return subjectDigestMatches(subject, artifact) && subjectNameMatches(subject, artifact);
}

function certificateClaimValueHasExactString(value, expected) {
  if (typeof value === "string") {
    return value === expected;
  }

  if (Array.isArray(value)) {
    return value.some((entry) => typeof entry === "string" && entry === expected);
  }

  return false;
}

function certificateClaimHasExactString(certificate, claimKeyPattern, expected) {
  if (!isRecord(certificate) || !nonEmptyString(expected)) {
    return false;
  }

  return Object.entries(certificate).some(([key, value]) =>
    claimKeyPattern.test(key) && certificateClaimValueHasExactString(value, expected)
  );
}

function certificateRepositoryMatches(certificate, expectedRepository) {
  return certificateClaimHasExactString(
    certificate,
    certificateRepositoryClaimKeyPattern,
    expectedRepository
  );
}

function certificateWorkflowMatches(certificate, expectedWorkflow) {
  return certificateClaimHasExactString(
    certificate,
    certificateWorkflowClaimKeyPattern,
    expectedWorkflow
  );
}

function collectTimestampCandidates(value, candidates = []) {
  if (typeof value === "string") {
    candidates.push(value);
    return candidates;
  }

  if (Array.isArray(value)) {
    value.forEach((entry) => collectTimestampCandidates(entry, candidates));
    return candidates;
  }

  if (isRecord(value)) {
    Object.entries(value).forEach(([key, entryValue]) => {
      if (timestampCandidateKeyPattern.test(key)) {
        collectTimestampCandidates(entryValue, candidates);
      }
    });
  }

  return candidates;
}

function normalizedTimestampSource(value) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
}

function isTrustedTimestampSourceValue(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = normalizedTimestampSource(value);

  return (
    trustedTimestampSourceTokens.has(normalized) ||
    normalized.includes("rekor-sigstore") ||
    normalized.includes("sigstore-rekor")
  );
}

function timestampSourceTrusted(value) {
  if (Array.isArray(value)) {
    return value.some((entry) => timestampSourceTrusted(entry));
  }

  if (!isRecord(value)) {
    return false;
  }

  return Object.entries(value).some(([key, entryValue]) => {
    if (timestampSourceKeyPattern.test(key)) {
      return collectStringValues(entryValue).some(isTrustedTimestampSourceValue);
    }

    return timestampSourceTrusted(entryValue);
  });
}

function verifiedTimestampValueValid(verifiedTimestamps, now) {
  return (
    Array.isArray(verifiedTimestamps) &&
    collectTimestampCandidates(verifiedTimestamps).some((timestamp) =>
      isNotFutureIsoTimestamp(timestamp, now)
    )
  );
}

function verifiedTimestampSourceTrusted(verifiedTimestamps) {
  return Array.isArray(verifiedTimestamps) && verifiedTimestamps.some(timestampSourceTrusted);
}

function verifiedTimestampValid(verifiedTimestamps, now) {
  return (
    Array.isArray(verifiedTimestamps) &&
    verifiedTimestamps.some((entry) =>
      timestampSourceTrusted(entry) &&
      collectTimestampCandidates(entry).some((timestamp) =>
        isNotFutureIsoTimestamp(timestamp, now)
      )
    )
  );
}

function verificationCheckPassed(check) {
  return Object.values(check).every(Boolean);
}

function verificationEvidenceSplitAcrossEntries(checks) {
  return (
    checks.every((check) => !verificationCheckPassed(check)) &&
    checks.some((check) => check.certificatePresent) &&
    checks.some((check) => check.certificateRepositoryMatches) &&
    checks.some((check) => check.certificateWorkflowMatches) &&
    checks.some((check) => check.predicateMatches) &&
    checks.some((check) => check.subjectDigestMatches) &&
    checks.some((check) => check.subjectIdentityMatches) &&
    checks.some((check) => check.subjectNameMatches) &&
    checks.some((check) => check.timestampSourceTrusted) &&
    checks.some((check) => check.timestampValueValid) &&
    checks.some((check) => check.timestampValid)
  );
}

function validateAttestationVerificationResultPayload(
  payload,
  artifact,
  manifest,
  attestation,
  now
) {
  const entries = Array.isArray(payload) ? payload : [payload];
  const violations = [];

  if (entries.length === 0) {
    return ["signed_artifact_attestation_verification_result_empty"];
  }

  const signerWorkflow = attestation.signerWorkflow;
  const checks = entries
    .map((entry) => entry?.verificationResult ?? entry)
    .filter(isRecord)
    .map((verificationResult) => {
      const statement = verificationResult.statement;
      const certificate = verificationResult.signature?.certificate;
      const subjects = Array.isArray(statement?.subject) ? statement.subject : [];
      const verifiedTimestamps = verificationResult.verifiedTimestamps;

      return {
        certificatePresent: isRecord(certificate),
        certificateRepositoryMatches:
          isRecord(certificate) && certificateRepositoryMatches(certificate, manifest.ci.repository),
        certificateWorkflowMatches:
          isRecord(certificate) && certificateWorkflowMatches(certificate, signerWorkflow),
        predicateMatches: statement?.predicateType === attestation.predicateType,
        subjectDigestMatches: subjects.some((subject) => subjectDigestMatches(subject, artifact)),
        subjectIdentityMatches: subjects.some((subject) => subjectIdentityMatches(subject, artifact)),
        subjectNameMatches: subjects.some((subject) => subjectNameMatches(subject, artifact)),
        timestampPresent: Array.isArray(verifiedTimestamps) && verifiedTimestamps.length > 0,
        timestampSourceTrusted: verifiedTimestampSourceTrusted(verifiedTimestamps),
        timestampValueValid: verifiedTimestampValueValid(verifiedTimestamps, now),
        timestampValid: verifiedTimestampValid(verifiedTimestamps, now)
      };
    });

  if (checks.length === 0) {
    return ["signed_artifact_attestation_verification_result_invalid"];
  }

  if (checks.some((check) => verificationCheckPassed(check))) {
    return [];
  }

  if (!checks.some((check) => check.subjectDigestMatches)) {
    violations.push("signed_artifact_attestation_verification_subject_digest_mismatch");
  }

  if (!checks.some((check) => check.subjectNameMatches)) {
    violations.push("signed_artifact_attestation_verification_subject_name_mismatch");
  }

  if (
    checks.some((check) => check.subjectDigestMatches) &&
    checks.some((check) => check.subjectNameMatches) &&
    !checks.some((check) => check.subjectIdentityMatches)
  ) {
    violations.push("signed_artifact_attestation_verification_subject_identity_mismatch");
  }

  if (!checks.some((check) => check.predicateMatches)) {
    violations.push("signed_artifact_attestation_verification_predicate_mismatch");
  }

  if (!checks.some((check) => check.certificatePresent)) {
    violations.push("signed_artifact_attestation_verification_certificate_required");
  }

  if (!checks.some((check) => check.certificateRepositoryMatches)) {
    violations.push("signed_artifact_attestation_verification_certificate_repository_mismatch");
  }

  if (!checks.some((check) => check.certificateWorkflowMatches)) {
    violations.push("signed_artifact_attestation_verification_certificate_workflow_mismatch");
  }

  if (!checks.some((check) => check.timestampPresent)) {
    violations.push("signed_artifact_attestation_verification_timestamp_required");
  }

  if (
    checks.some((check) => check.timestampPresent) &&
    !checks.some((check) => check.timestampValueValid)
  ) {
    violations.push("signed_artifact_attestation_verification_timestamp_invalid");
  }

  if (
    checks.some((check) => check.timestampValueValid) &&
    !checks.some((check) => check.timestampSourceTrusted)
  ) {
    violations.push("signed_artifact_attestation_verification_timestamp_source_untrusted");
  }

  if (
    checks.some((check) => check.timestampValueValid) &&
    checks.some((check) => check.timestampSourceTrusted) &&
    !checks.some((check) => check.timestampValid)
  ) {
    violations.push("signed_artifact_attestation_verification_timestamp_entry_mismatch");
  }

  if (verificationEvidenceSplitAcrossEntries(checks)) {
    violations.push("signed_artifact_attestation_verification_entry_mismatch");
  }

  return violations;
}

export function validateSignedArtifactEvidenceManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];
  const secretFindings = collectSecretFindings(manifest);
  const generatedAt = parseTimestamp(manifest?.generatedAt);
  const expiresAt = parseTimestamp(manifest?.expiresAt);

  if (!isRecord(manifest)) {
    violations.push("signed_artifact_evidence_must_be_object");
  }

  if (manifest?.schema !== evidenceSchema) {
    violations.push("signed_artifact_evidence_schema_invalid");
  }

  if (!/^release_[a-z0-9_:-]+$/u.test(String(manifest?.releaseId ?? ""))) {
    violations.push("signed_artifact_release_id_invalid");
  }

  if (!hasGitCommitSha(manifest?.gitCommitSha)) {
    violations.push("signed_artifact_git_commit_sha_invalid");
  }

  if (!isNotFutureTimestamp(manifest?.generatedAt, now)) {
    violations.push("signed_artifact_generated_at_invalid");
  }

  if (!expiresAt || !generatedAt || expiresAt <= generatedAt) {
    violations.push("signed_artifact_expires_at_after_generated_at_required");
  } else if (expiresAt - generatedAt > maxEvidenceValidityDays * 24 * 60 * 60_000) {
    violations.push("signed_artifact_evidence_validity_window_too_long");
  }

  const nowMs = parseTimestamp(now);
  if (generatedAt && nowMs && nowMs - generatedAt > maxEvidenceAgeHours * 60 * 60_000) {
    violations.push("signed_artifact_evidence_stale");
  }

  if (manifest?.ci?.provider !== "github_actions") {
    violations.push("signed_artifact_ci_provider_invalid");
  }

  if (!nonEmptyString(manifest?.ci?.repository) || !manifest.ci.repository.includes("/")) {
    violations.push("signed_artifact_ci_repository_required");
  }

  if (manifest?.ci?.workflow !== "Enterprise Readiness") {
    violations.push("signed_artifact_ci_workflow_invalid");
  }

  if (!nonEmptyString(manifest?.ci?.runId) || !nonEmptyString(manifest?.ci?.runAttempt)) {
    violations.push("signed_artifact_ci_run_identity_required");
  }

  const permissions = manifest?.attestationPolicy?.permissions;
  if (
    !Array.isArray(permissions) ||
    !permissions.includes("id-token: write") ||
    !permissions.includes("attestations: write") ||
    !permissions.includes("contents: read")
  ) {
    violations.push("signed_artifact_attestation_permissions_required");
  }

  if (manifest?.attestationPolicy?.action !== "actions/attest@v4") {
    violations.push("signed_artifact_attestation_policy_action_invalid");
  }

  const approval = manifest?.approval;
  if (
    !isRecord(approval) ||
    !nonEmptyString(approval.approvedBy) ||
    !hasChangeTicket(approval.changeTicket) ||
    !isNotFutureTimestamp(approval.approvedAt, now) ||
    !isEvidencePath(approval.rollbackPlan)
  ) {
    violations.push("signed_artifact_release_owner_approval_required");
  }

  if (
    !Array.isArray(manifest?.sourceReports) ||
    requiredSourceReports.some((report) => !manifest.sourceReports.includes(report)) ||
    !manifest.sourceReports.every((report) => isEvidencePath(report))
  ) {
    violations.push("signed_artifact_source_reports_required");
  }

  if (!Array.isArray(manifest?.artifacts)) {
    violations.push("signed_artifact_required_artifacts_missing");
  } else {
    const seen = {
      ids: new Set(),
      kinds: new Set(),
      uris: new Set()
    };

    manifest.artifacts.forEach((artifact) => validateArtifact(artifact, manifest, violations, seen, now));

    if (manifest.artifacts.length < requiredArtifactKinds.length) {
      violations.push("signed_artifact_required_artifacts_missing");
    }

    const missingKinds = requiredArtifactKinds.filter((kind) => !seen.kinds.has(kind));
    if (missingKinds.length) {
      violations.push("signed_artifact_required_kinds_missing");
    }
  }

  if (secretFindings.length) {
    violations.push("signed_artifact_evidence_must_not_contain_secret_material");
  }

  return {
    artifactKinds: Array.isArray(manifest?.artifacts)
      ? manifest.artifacts.map((artifact) => artifact?.kind).filter(Boolean)
      : [],
    generatedAt: manifest?.generatedAt,
    requiredArtifactKinds,
    secretFindings,
    valid: violations.length === 0,
    violations
  };
}

export async function validateSignedArtifactLocalArtifactIntegrity(manifest, options = {}) {
  const rootDirForArtifacts = options.rootDir ?? rootDir;
  const rootDirForSource = options.sourceRootDir ?? rootDir;
  const now = options.now ?? new Date().toISOString();
  const checks = [];
  const violations = [];

  if (!Array.isArray(manifest?.artifacts)) {
    return {
      checks,
      valid: true,
      violations
    };
  }

  for (const artifact of manifest.artifacts) {
    if (!isRecord(artifact)) {
      continue;
    }

    const check = {
      artifactUri: artifact.artifactUri,
      byteSize: artifact.byteSize,
      id: artifact.id,
      kind: artifact.kind,
      sha256: artifact.sha256,
      status: "skipped"
    };

    if (typeof artifact.artifactUri === "string" && artifact.artifactUri.startsWith("oci://")) {
      const digest = artifact.artifactUri.match(/@sha256:([a-f0-9]{64})$/u)?.[1];
      check.status = digest && `sha256:${digest}` === artifact.sha256 ? "passed" : "failed";

      if (check.status === "failed") {
        violations.push("signed_artifact_oci_digest_mismatch");
      }

      checks.push(check);
      continue;
    }

    if (!isLocalArtifactUri(artifact.artifactUri)) {
      checks.push(check);
      continue;
    }

    const artifactPath = resolveWorkArtifactPath(rootDirForArtifacts, artifact.artifactUri);
    if (!artifactPath) {
      check.status = "failed";
      violations.push("signed_artifact_local_artifact_path_invalid");
      checks.push(check);
      continue;
    }

    try {
      const digest = await fileSha256(artifactPath);

      check.actualByteSize = digest.byteSize;
      check.actualSha256 = digest.sha256;
      check.status = digest.sha256 === artifact.sha256 && digest.byteSize === artifact.byteSize
        ? "passed"
        : "failed";

      if (digest.sha256 !== artifact.sha256) {
        violations.push("signed_artifact_local_artifact_sha256_mismatch");
      }

      if (digest.byteSize !== artifact.byteSize) {
        violations.push("signed_artifact_local_artifact_byte_size_mismatch");
      }
    } catch {
      check.status = "failed";
      violations.push("signed_artifact_local_artifact_missing");
    }

    checks.push(check);
  }

  for (const artifact of manifest.artifacts) {
    if (!isRecord(artifact) || !isRecord(artifact.attestation)) {
      continue;
    }

    const bundlePath = artifact.attestation.bundlePath;
    if (!isEvidencePath(bundlePath, { allowBundle: true })) {
      continue;
    }

    const resolvedBundlePath = resolveWorkArtifactPath(rootDirForArtifacts, bundlePath);
    const check = {
      artifactId: artifact.id,
      bundlePath,
      status: "failed"
    };

    if (!resolvedBundlePath) {
      violations.push("signed_artifact_attestation_bundle_path_invalid");
      checks.push(check);
      continue;
    }

    try {
      const stats = await fs.stat(resolvedBundlePath);
      check.byteSize = stats.size;
      check.status = stats.isFile() && stats.size > 0 ? "passed" : "failed";

      if (check.status === "failed") {
        violations.push("signed_artifact_attestation_bundle_empty");
      }
    } catch {
      violations.push("signed_artifact_attestation_bundle_missing");
    }

    checks.push(check);
  }

  for (const artifact of manifest.artifacts) {
    if (!isRecord(artifact) || !isRecord(artifact.attestation)) {
      continue;
    }

    const verificationResultPath = artifact.attestation.verificationResultPath;
    if (!isEvidencePath(verificationResultPath)) {
      continue;
    }

    const resolvedVerificationResultPath =
      resolveWorkArtifactPath(rootDirForArtifacts, verificationResultPath);
    const check = {
      artifactId: artifact.id,
      status: "failed",
      verificationResultPath
    };

    if (!resolvedVerificationResultPath) {
      violations.push("signed_artifact_attestation_verification_result_path_required");
      checks.push(check);
      continue;
    }

    try {
      const payload = await readJson(resolvedVerificationResultPath);
      const verificationViolations = validateAttestationVerificationResultPayload(
        payload,
        artifact,
        manifest,
        artifact.attestation,
        now
      );

      check.status = verificationViolations.length === 0 ? "passed" : "failed";
      if (verificationViolations.length > 0) {
        check.violations = verificationViolations;
        violations.push(...verificationViolations);
      }
    } catch (error) {
      violations.push(
        error instanceof SyntaxError
          ? "signed_artifact_attestation_verification_result_invalid_json"
          : "signed_artifact_attestation_verification_result_missing"
      );
    }

    checks.push(check);
  }

  const apiSecurityEvidence = await validateCloudflareApiWorkerSecurityEvidenceLocalIntegrity(
    manifest,
    rootDirForArtifacts,
    rootDirForSource,
    options
  );
  checks.push(...apiSecurityEvidence.checks);
  violations.push(...apiSecurityEvidence.violations);

  return {
    checks,
    valid: violations.length === 0,
    violations: [...new Set(violations)]
  };
}

function validateCloudflareApiWorkerContractPayload(payload) {
  const prerequisiteDigest = payload?.ownershipPrerequisiteDigest;
  const checks = Array.isArray(payload?.checks) ? payload.checks : [];
  const checkNames = checks.map((check) => check?.name);
  const behaviorCheck = checks.find(
    (check) => check?.name === "cloudflare-api-worker-behavior-tests"
  );
  return Boolean(
    isRecord(payload) &&
      payload.ok === true &&
      payload.ownershipInputsStable === true &&
      /^[a-f0-9]{64}$/u.test(prerequisiteDigest ?? "") &&
      payload.ownershipPrerequisiteDigestBefore === prerequisiteDigest &&
      payload.ownershipPrerequisiteDigestAfter === prerequisiteDigest &&
      isRecord(payload.summary) &&
      payload.summary.failed === 0 &&
      payload.summary.passed === checks.length &&
      payload.summary.total === checks.length &&
      Number.isInteger(payload.summary.total) &&
      payload.summary.total > 0 &&
      checks.some((check) => check?.name === "cloudflare-api-worker-route-inventory") &&
      behaviorCheck?.status === "passed" &&
      isRecord(behaviorCheck.details?.assertionEvidence) &&
      behaviorCheck.details.assertionEvidence.schema ===
        "digentra-cloudflare-api-worker-passed-assertions-v1" &&
      isRecord(behaviorCheck.details?.requestTrace) &&
      behaviorCheck.details.requestTrace.valid === true &&
      behaviorCheck.details.requestTrace.traceChannel === "hmac-sha256-v1" &&
      checkNames.every((name) => typeof name === "string" && name.length > 0) &&
      new Set(checkNames).size === checks.length &&
      checks.every((check) => check?.status === "passed")
  );
}

function validateCloudflareApiWorkerDomainOwnershipPayload(payload) {
  const prerequisiteDigest = payload?.ownershipPrerequisiteDigest;
  const computedDigests = isRecord(payload?.computedDigests)
    ? payload.computedDigests
    : {};
  const inventories = isRecord(payload?.inventories) ? payload.inventories : {};
  const perDomain = isRecord(payload?.perDomain) ? payload.perDomain : {};
  return Boolean(
    isRecord(payload) &&
      payload.schema === "digentra-cloudflare-api-worker-domain-ownership-v1" &&
      payload.ok === true &&
      payload.ownershipInputsStable === true &&
      /^[a-f0-9]{64}$/u.test(prerequisiteDigest ?? "") &&
      payload.ownershipPrerequisiteDigestBefore === prerequisiteDigest &&
      payload.ownershipPrerequisiteDigestAfter === prerequisiteDigest &&
      Object.keys(computedDigests).length >= 20 &&
      Object.values(computedDigests).every((digest) =>
        /^[a-f0-9]{64}$/u.test(digest)
      ) &&
      isRecord(payload.evidence) &&
      Number.isInteger(payload.evidence.domains) &&
      payload.evidence.domains > 0 &&
      Object.keys(perDomain).length === payload.evidence.domains &&
      Object.values(perDomain).every(isRecord) &&
      Object.keys(inventories).length >= 10 &&
      Object.values(inventories).every(Array.isArray) &&
      inventories.effectiveRoutes?.length === payload.evidence.effectiveRoutes &&
      inventories.runtimeSources?.length === payload.evidence.runtimeSources &&
      inventories.integrationTests?.length === payload.evidence.integrationTests &&
      inventories.verifierChecks?.length === payload.evidence.verifierChecks &&
      payload.evidence.unowned === 0 &&
      payload.evidence.overlapping === 0 &&
      payload.reportPath ===
        "work/cloudflare-api-worker-domain-ownership-report.json" &&
      Array.isArray(payload.violations) &&
      payload.violations.length === 0
  );
}

function validateCloudflareHyperdriveLivePayload(payload) {
  return Boolean(
    isRecord(payload) &&
      payload.ok === true &&
      isRecord(payload.summary) &&
      payload.summary.failed === 0 &&
      Number.isInteger(payload.summary.total) &&
      payload.summary.total > 0 &&
      Array.isArray(payload.checks) &&
      payload.checks.some((check) => check?.name === "cloudflare-hyperdrive-live-config") &&
      payload.checks.every((check) => check?.status === "passed")
  );
}

function validateCloudflareApiWorkerDryRunLogPayload(payload) {
  return typeof payload === "string" &&
    /dry-?run/iu.test(payload) &&
    /wrangler|cloudflare/iu.test(payload) &&
    !secretValuePatterns.some((pattern) => pattern.test(payload));
}

async function readEvidencePayload(filePath) {
  if (filePath.endsWith(".log") || filePath.endsWith(".txt")) {
    return fs.readFile(filePath, "utf8");
  }

  return readJson(filePath);
}

async function directoryContainsFile(dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(dirPath, entry.name);

    if (entry.isFile()) {
      return true;
    }

    if (entry.isDirectory() && await directoryContainsFile(entryPath)) {
      return true;
    }
  }

  return false;
}

async function validateCloudflareApiWorkerSecurityEvidenceLocalIntegrity(
  manifest,
  rootDirForArtifacts,
  rootDirForSource,
  options = {}
) {
  const checks = [];
  const violations = [];
  const apiArtifact = Array.isArray(manifest?.artifacts)
    ? manifest.artifacts.find((artifact) => artifact?.kind === "cloudflare_api_worker")
    : undefined;

  if (!isRecord(apiArtifact?.securityEvidence)) {
    return {
      checks,
      violations
    };
  }

  const dryRunBundlePath = apiArtifact.securityEvidence.apiWorkerDryRunBundlePath;
  const dryRunBundleCheck = {
    artifactId: apiArtifact.id,
    evidencePath: dryRunBundlePath,
    field: "apiWorkerDryRunBundlePath",
    status: "failed"
  };

  if (!isWorkDirectoryPath(dryRunBundlePath)) {
    violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
    checks.push(dryRunBundleCheck);
  } else {
    const resolvedDryRunBundlePath = resolveWorkArtifactPath(
      rootDirForArtifacts,
      dryRunBundlePath
    );

    if (!resolvedDryRunBundlePath) {
      violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
      checks.push(dryRunBundleCheck);
    } else {
      try {
        dryRunBundleCheck.status = await directoryContainsFile(resolvedDryRunBundlePath)
          ? "passed"
          : "failed";

        if (dryRunBundleCheck.status === "failed") {
          violations.push("signed_artifact_cloudflare_api_worker_dry_run_bundle_invalid");
        }
      } catch {
        violations.push("signed_artifact_cloudflare_api_worker_dry_run_bundle_missing");
      }

      checks.push(dryRunBundleCheck);
    }
  }

  const validators = {
    apiWorkerContractReportPath: {
      validate: validateCloudflareApiWorkerContractPayload,
      violation: "signed_artifact_cloudflare_api_worker_contract_report_invalid"
    },
    apiWorkerDomainOwnershipReportPath: {
      validate: validateCloudflareApiWorkerDomainOwnershipPayload,
      violation:
        "signed_artifact_cloudflare_api_worker_domain_ownership_report_invalid"
    },
    apiWorkerDryRunLogPath: {
      validate: validateCloudflareApiWorkerDryRunLogPayload,
      violation: "signed_artifact_cloudflare_api_worker_dry_run_log_invalid"
    },
    hyperdriveLiveReportPath: {
      validate: validateCloudflareHyperdriveLivePayload,
      violation: "signed_artifact_cloudflare_api_worker_hyperdrive_report_invalid"
    }
  };
  const evidencePayloads = {};

  for (const [field, validator] of Object.entries(validators)) {
    const evidencePath = apiArtifact.securityEvidence[field];
    const check = {
      artifactId: apiArtifact.id,
      evidencePath,
      field,
      status: "failed"
    };

    if (!isEvidencePath(evidencePath, { allowBundle: field.endsWith("LogPath") })) {
      violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
      checks.push(check);
      continue;
    }

    const resolvedEvidencePath = resolveWorkArtifactPath(rootDirForArtifacts, evidencePath);

    if (!resolvedEvidencePath) {
      violations.push("signed_artifact_cloudflare_api_worker_security_evidence_required");
      checks.push(check);
      continue;
    }

    try {
      const payload = await readEvidencePayload(resolvedEvidencePath);
      evidencePayloads[field] = payload;
      check.status = validator.validate(payload) ? "passed" : "failed";

      if (check.status === "failed") {
        violations.push(validator.violation);
      }
    } catch (error) {
      violations.push(
        error instanceof SyntaxError
          ? `${validator.violation}_json`
          : `${validator.violation}_missing`
      );
    }

    checks.push(check);
  }

  const workerPrerequisiteDigest =
    evidencePayloads.apiWorkerContractReportPath?.ownershipPrerequisiteDigest;
  const ownershipPrerequisiteDigest =
    evidencePayloads.apiWorkerDomainOwnershipReportPath
      ?.ownershipPrerequisiteDigest;
  const prerequisiteBindingCheck = {
    artifactId: apiArtifact.id,
    field: "apiWorkerOwnershipPrerequisiteBinding",
    status: "failed"
  };
  if (
    /^[a-f0-9]{64}$/u.test(workerPrerequisiteDigest ?? "") &&
    ownershipPrerequisiteDigest === workerPrerequisiteDigest
  ) {
    prerequisiteBindingCheck.status = "passed";
  } else {
    violations.push(
      "signed_artifact_cloudflare_api_worker_ownership_prerequisite_mismatch"
    );
  }
  checks.push(prerequisiteBindingCheck);

  const currentSourceBindingCheck = {
    artifactId: apiArtifact.id,
    field: "apiWorkerCurrentSourcePrerequisiteBinding",
    status: "failed"
  };
  try {
    const currentSourcePrerequisiteDigest =
      await cloudflareApiWorkerOwnershipPrerequisiteDigest(rootDirForSource);
    currentSourceBindingCheck.currentSourcePrerequisiteDigest =
      currentSourcePrerequisiteDigest;
    if (
      workerPrerequisiteDigest === currentSourcePrerequisiteDigest &&
      ownershipPrerequisiteDigest === currentSourcePrerequisiteDigest
    ) {
      currentSourceBindingCheck.status = "passed";
    } else {
      violations.push(
        "signed_artifact_cloudflare_api_worker_current_source_mismatch"
      );
    }
  } catch {
    violations.push(
      "signed_artifact_cloudflare_api_worker_current_source_unavailable"
    );
  }
  checks.push(currentSourceBindingCheck);

  const reanalysisCheck = {
    artifactId: apiArtifact.id,
    field: "apiWorkerDomainOwnershipReanalysis",
    status: "failed"
  };
  try {
    const reanalyze =
      options.domainOwnershipReanalyzer ??
      (async ({ sourceRootDir, workerReport }) => {
        const input = await loadCloudflareApiWorkerDomainOwnershipInput(
          sourceRootDir,
          { workerVerifierReport: workerReport }
        );
        return analyzeCloudflareApiWorkerDomainOwnership(input);
      });
    const reanalysis = await reanalyze({
      ownershipReport:
        evidencePayloads.apiWorkerDomainOwnershipReportPath,
      sourceRootDir: rootDirForSource,
      workerReport: evidencePayloads.apiWorkerContractReportPath
    });
    const currentSourcePrerequisiteDigestAfter =
      await cloudflareApiWorkerOwnershipPrerequisiteDigest(rootDirForSource);
    reanalysisCheck.status = Boolean(
      reanalysis?.valid === true &&
        currentSourcePrerequisiteDigestAfter === workerPrerequisiteDigest &&
        canonicalEqual(
          evidencePayloads.apiWorkerDomainOwnershipReportPath?.computedDigests,
          reanalysis.computedDigests
        ) &&
        canonicalEqual(
          evidencePayloads.apiWorkerDomainOwnershipReportPath?.evidence,
          reanalysis.evidence
        ) &&
        canonicalEqual(
          evidencePayloads.apiWorkerDomainOwnershipReportPath?.inventories,
          reanalysis.inventories
        ) &&
        canonicalEqual(
          evidencePayloads.apiWorkerDomainOwnershipReportPath?.perDomain,
          reanalysis.perDomain
        ) &&
        canonicalEqual(
          evidencePayloads.apiWorkerDomainOwnershipReportPath?.violations,
          reanalysis.violations
        )
    )
      ? "passed"
      : "failed";
    if (reanalysisCheck.status === "failed") {
      violations.push(
        "signed_artifact_cloudflare_api_worker_domain_ownership_reanalysis_mismatch"
      );
    }
  } catch {
    violations.push(
      "signed_artifact_cloudflare_api_worker_domain_ownership_reanalysis_unavailable"
    );
  }
  checks.push(reanalysisCheck);

  return {
    checks,
    violations
  };
}

export async function validateSignedArtifactEvidenceManifestWithLocalIntegrity(
  manifest,
  options = {}
) {
  const manifestValidation = validateSignedArtifactEvidenceManifest(manifest, options);
  const localArtifactIntegrity =
    await validateSignedArtifactLocalArtifactIntegrity(manifest, options);
  const violations = [
    ...manifestValidation.violations,
    ...localArtifactIntegrity.violations
  ];

  return {
    ...manifestValidation,
    localArtifactIntegrity,
    valid: manifestValidation.valid && localArtifactIntegrity.valid,
    violations: [...new Set(violations)]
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
  const workflowValidation = validateSignedArtifactWorkflow(workflow);
  const protectedReleaseWorkflowValidation =
    validateSignedArtifactProtectedReleaseWorkflow(workflow);
  const evidenceRequired = enterpriseSignedArtifactsRequired(process.env);
  const evidencePathValue = process.env.ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH?.trim();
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
    artifactKinds: [],
    generatedAt: undefined,
    requiredArtifactKinds,
    secretFindings: [],
    valid: !evidenceRequired && !evidencePathValue,
    violations: []
  };

  if (evidencePathValue || evidenceRequired) {
    if (!evidencePathValue) {
      manifestValidation = {
        ...manifestValidation,
        valid: false,
        violations: ["signed_artifact_evidence_path_required"]
      };
    } else if (!evidencePathInWork) {
      manifestValidation = {
        ...manifestValidation,
        valid: false,
        violations: ["signed_artifact_evidence_path_must_be_work_json"]
      };
    } else {
      try {
        manifestValidation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
          await readJson(resolvedEvidencePath),
          { rootDir }
        );
      } catch (error) {
        manifestValidation = {
          ...manifestValidation,
          valid: false,
          violations: [`signed_artifact_evidence_parse_failed:${error.message}`]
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
        actualCommand: packageJson?.scripts?.["verify:enterprise-signed-artifacts"]
      },
      name: "package-script-verify-enterprise-signed-artifacts",
      required: true,
      status:
        packageJson?.scripts?.["verify:enterprise-signed-artifacts"] ===
        "node scripts/verify/enterprise-signed-artifacts-contract.mjs"
          ? "passed"
          : "failed",
      title: "package.json exposes signed artifact evidence verifier"
    },
    {
      details: {
        missing: workflowValidation.missing
      },
      name: "ci-signed-artifact-attestation-wiring",
      required: true,
      status: workflowValidation.valid ? "passed" : "failed",
      title: "CI signs release evidence with GitHub artifact attestations"
    },
    {
      details: protectedReleaseWorkflowValidation,
      name: "ci-protected-release-signed-artifact-evidence-wiring",
      required: true,
      status: protectedReleaseWorkflowValidation.valid ? "passed" : "failed",
      title: "Protected production release fails closed on signed artifact evidence"
    },
    {
      details: {
        evidencePath: evidencePathValue || undefined,
        required: evidenceRequired
      },
      name: "signed-artifact-evidence-path-policy",
      required: true,
      status: evidenceRequired ? (evidencePathValue && evidencePathInWork ? "passed" : "failed") : "passed",
      title: "Production signed artifact evidence path fails closed"
    },
    {
      details: manifestValidation,
      name: "signed-artifact-manifest-evidence",
      required: manifestEvidenceConfigured,
      status: manifestEvidenceStatus,
      title: "Signed deployment artifact manifest validates build provenance and signatures"
    }
  ];
  const failed = results.filter((result) => result.status === "failed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    signedArtifactEvidenceRequired: evidenceRequired,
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
        signedArtifactEvidenceRequired: evidenceRequired,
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
