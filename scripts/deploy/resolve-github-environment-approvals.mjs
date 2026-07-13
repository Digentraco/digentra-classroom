import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const defaultEnvironmentName = "cloudflare-production";
const reviewSource = "github_actions_workflow_run_review_history";
const githubLoginPattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u;
const gitCommitShaPattern = /^[a-f0-9]{40}$/iu;
const positiveIntegerPattern = /^[1-9]\d*$/u;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function positiveInteger(value) {
  const normalized = String(value ?? "").trim();
  if (!positiveIntegerPattern.test(normalized)) {
    return undefined;
  }

  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function isExternalApprovalIdentity(value) {
  return (
    githubLoginPattern.test(value) ||
    (
      value.length <= 160 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value)
    )
  );
}

function reviewTargetsEnvironment(review, environmentName) {
  return Array.isArray(review?.environments) && review.environments.some(
    (environment) => isRecord(environment) && environment.name === environmentName
  );
}

export function analyzeGitHubEnvironmentReviewHistory(reviewHistory, options = {}) {
  const environmentName = String(options.environmentName ?? defaultEnvironmentName).trim();
  const gitCommitSha = String(options.gitCommitSha ?? "").trim();
  const observedAt = String(options.observedAt ?? "").trim();
  const requiredReviewerCount = positiveInteger(options.requiredReviewerCount);
  const runAttempt = String(options.runAttempt ?? "").trim();
  const runId = String(options.runId ?? "").trim();
  const triggeringActor = String(options.triggeringActor ?? "").trim();
  const violations = [];

  if (!Array.isArray(reviewHistory)) {
    violations.push("cloudflare_environment_review_history_must_be_array");
  }
  if (environmentName !== defaultEnvironmentName) {
    violations.push("cloudflare_environment_approval_target_invalid");
  }
  if (!gitCommitShaPattern.test(gitCommitSha)) {
    violations.push("cloudflare_environment_approval_commit_sha_invalid");
  }
  if (!Number.isFinite(Date.parse(observedAt))) {
    violations.push("cloudflare_environment_approval_observed_at_invalid");
  }
  if (!positiveInteger(runAttempt)) {
    violations.push("cloudflare_environment_approval_run_attempt_invalid");
  }
  if (!positiveInteger(runId)) {
    violations.push("cloudflare_environment_approval_run_id_invalid");
  }
  if (!requiredReviewerCount || requiredReviewerCount > 6) {
    violations.push("cloudflare_environment_required_reviewer_count_invalid");
  }
  if (!githubLoginPattern.test(triggeringActor)) {
    violations.push("cloudflare_environment_triggering_actor_invalid");
  }

  const reviewerIdentities = [...new Set(
    (Array.isArray(reviewHistory) ? reviewHistory : [])
      .filter((review) =>
        isRecord(review) &&
        String(review.state ?? "").trim().toLowerCase() === "approved" &&
        reviewTargetsEnvironment(review, environmentName)
      )
      .map((review) => String(review.user?.login ?? "").trim())
      .filter((login) => {
        if (!githubLoginPattern.test(login)) {
          violations.push("cloudflare_environment_approved_reviewer_identity_invalid");
          return false;
        }
        return true;
      })
  )].sort((left, right) => left.localeCompare(right));

  if (
    githubLoginPattern.test(triggeringActor) &&
    reviewerIdentities.some(
      (reviewer) => reviewer.toLowerCase() === triggeringActor.toLowerCase()
    )
  ) {
    violations.push("cloudflare_environment_self_review_forbidden");
  }

  if (
    requiredReviewerCount &&
    reviewerIdentities.length < requiredReviewerCount
  ) {
    violations.push("cloudflare_environment_approved_reviewer_count_insufficient");
  }

  return {
    approvalObservedAt: observedAt,
    approvedBy: reviewerIdentities.join(","),
    environmentName,
    gitCommitSha,
    reviewerCount: reviewerIdentities.length,
    reviewerIdentities,
    reviewSource,
    runAttempt,
    runId,
    valid: violations.length === 0,
    violations: [...new Set(violations)]
  };
}

export function analyzeExternalApprovalEvidenceProvenance(evidence, options = {}) {
  const environmentName = String(options.environmentName ?? defaultEnvironmentName).trim();
  const gitCommitSha = String(options.gitCommitSha ?? "").trim();
  const requiredReviewerCount = positiveInteger(options.requiredReviewerCount);
  const runAttempt = String(options.runAttempt ?? "").trim();
  const runId = String(options.runId ?? "").trim();
  const triggeringActor = String(options.triggeringActor ?? "").trim();
  const violations = [];

  if (!isRecord(evidence)) {
    violations.push("cloudflare_external_approval_provenance_must_be_object");
  }
  if (evidence?.schema !== "digentra-cloudflare-production-approval-v1") {
    violations.push("cloudflare_external_approval_provenance_schema_invalid");
  }
  if (evidence?.approvalModel !== "external_signed_approval") {
    violations.push("cloudflare_external_approval_provenance_model_invalid");
  }
  if (
    environmentName !== defaultEnvironmentName ||
    evidence?.productionTargets?.githubEnvironment !== environmentName
  ) {
    violations.push("cloudflare_environment_approval_target_invalid");
  }
  if (
    !gitCommitShaPattern.test(gitCommitSha) ||
    evidence?.gitCommitSha !== gitCommitSha
  ) {
    violations.push("cloudflare_environment_approval_commit_sha_invalid");
  }
  if (!positiveInteger(runAttempt)) {
    violations.push("cloudflare_environment_approval_run_attempt_invalid");
  }
  if (!positiveInteger(runId)) {
    violations.push("cloudflare_environment_approval_run_id_invalid");
  }
  if (!requiredReviewerCount || requiredReviewerCount > 6) {
    violations.push("cloudflare_environment_required_reviewer_count_invalid");
  }
  if (!githubLoginPattern.test(triggeringActor)) {
    violations.push("cloudflare_environment_triggering_actor_invalid");
  }
  if (evidence?.preventSelfReview !== true) {
    violations.push("cloudflare_environment_self_review_control_required");
  }

  const approvalTimestamps = [];
  const reviewerIdentities = [...new Set(
    (Array.isArray(evidence?.approvers) ? evidence.approvers : [])
      .map((approver) => {
        const identity = String(approver?.identity ?? "").trim();
        const approvedAt = String(approver?.approvedAt ?? "").trim();

        if (!isExternalApprovalIdentity(identity)) {
          violations.push("cloudflare_environment_approved_reviewer_identity_invalid");
          return "";
        }
        if (!Number.isFinite(Date.parse(approvedAt))) {
          violations.push("cloudflare_environment_approval_observed_at_invalid");
        } else {
          approvalTimestamps.push(approvedAt);
        }
        if (approver?.mfaVerified !== true) {
          violations.push("cloudflare_external_approval_reviewer_mfa_required");
        }

        return identity;
      })
      .filter(Boolean)
  )].sort((left, right) => left.localeCompare(right));
  const approvalObservedAt = approvalTimestamps
    .sort((left, right) => Date.parse(left) - Date.parse(right))
    .at(-1) ?? "";

  if (!approvalObservedAt) {
    violations.push("cloudflare_environment_approval_observed_at_invalid");
  }
  if (
    githubLoginPattern.test(triggeringActor) &&
    reviewerIdentities.some(
      (reviewer) => reviewer.toLowerCase() === triggeringActor.toLowerCase()
    )
  ) {
    violations.push("cloudflare_environment_self_review_forbidden");
  }
  if (
    !requiredReviewerCount ||
    reviewerIdentities.length < requiredReviewerCount ||
    evidence?.reviewerCount !== reviewerIdentities.length
  ) {
    violations.push("cloudflare_environment_approved_reviewer_count_insufficient");
  }
  if (!reviewerIdentities.includes(String(evidence?.approvedBy ?? "").trim())) {
    violations.push("cloudflare_external_approval_primary_reviewer_invalid");
  }

  return {
    approvalObservedAt,
    approvedBy: reviewerIdentities.join(","),
    environmentName,
    gitCommitSha,
    reviewerCount: reviewerIdentities.length,
    reviewerIdentities,
    reviewSource: "external_signed_approval_evidence",
    runAttempt,
    runId,
    valid: violations.length === 0,
    violations: [...new Set(violations)]
  };
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required to resolve protected environment approvals.`);
  }
  return value;
}

async function main() {
  const runId = requireEnv("GITHUB_RUN_ID");
  const runAttempt = requireEnv("GITHUB_RUN_ATTEMPT");
  const gitCommitSha = requireEnv("GITHUB_SHA");
  const triggeringActor = requireEnv("GITHUB_TRIGGERING_ACTOR");
  const requiredReviewerCount = requireEnv("CLOUDFLARE_REQUIRED_REVIEWER_COUNT");
  const githubEnvPath = requireEnv("GITHUB_ENV");
  let validation;

  if (process.argv.includes("--external-evidence")) {
    const configuredPath = requireEnv("CLOUDFLARE_APPROVAL_EVIDENCE_PATH");
    const normalizedPath = configuredPath.replaceAll("\\", "/");
    if (
      path.isAbsolute(normalizedPath) ||
      !normalizedPath.startsWith("work/") ||
      normalizedPath.includes("..") ||
      !normalizedPath.endsWith(".json")
    ) {
      throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_PATH must be a relative work/*.json path.");
    }

    const evidence = JSON.parse(
      await fs.readFile(path.resolve(process.cwd(), normalizedPath), "utf8")
    );
    validation = analyzeExternalApprovalEvidenceProvenance(evidence, {
      environmentName: defaultEnvironmentName,
      gitCommitSha,
      requiredReviewerCount,
      runAttempt,
      runId,
      triggeringActor
    });
  } else {
    const repository = requireEnv("GITHUB_REPOSITORY");
    const endpoint = `repos/${repository}/actions/runs/${runId}/approvals`;
    const result = spawnSync(
      "gh",
      [
        "api",
        "--method",
        "GET",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "X-GitHub-Api-Version: 2022-11-28",
        endpoint
      ],
      {
        encoding: "utf8",
        env: process.env,
        maxBuffer: 1024 * 1024
      }
    );

    if (result.error || result.status !== 0) {
      throw new Error("GitHub protected-environment review history could not be read.");
    }

    let reviewHistory;
    try {
      reviewHistory = JSON.parse(result.stdout);
    } catch {
      throw new Error("GitHub protected-environment review history was not valid JSON.");
    }

    validation = analyzeGitHubEnvironmentReviewHistory(reviewHistory, {
      environmentName: defaultEnvironmentName,
      gitCommitSha,
      observedAt: new Date().toISOString(),
      requiredReviewerCount,
      runAttempt,
      runId,
      triggeringActor
    });
  }

  if (!validation.valid) {
    throw new Error(
      `GitHub protected-environment approval provenance failed: ${validation.violations.join(",")}`
    );
  }

  await fs.appendFile(
    githubEnvPath,
    [
      `CLOUDFLARE_APPROVAL_GIT_COMMIT_SHA=${validation.gitCommitSha}`,
      `CLOUDFLARE_APPROVAL_OBSERVED_AT=${validation.approvalObservedAt}`,
      `CLOUDFLARE_APPROVAL_RUN_ATTEMPT=${validation.runAttempt}`,
      `CLOUDFLARE_APPROVAL_RUN_ID=${validation.runId}`,
      `CLOUDFLARE_APPROVAL_TRIGGERING_ACTOR=${triggeringActor}`,
      `CLOUDFLARE_APPROVED_BY=${validation.approvedBy}`,
      `CLOUDFLARE_REVIEWED_BY=${validation.approvedBy}`,
      `CLOUDFLARE_REVIEWER_COUNT=${validation.reviewerCount}`,
      `CLOUDFLARE_REVIEW_SOURCE=${validation.reviewSource}`,
      ""
    ].join("\n"),
    "utf8"
  );

  console.log(JSON.stringify(validation));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
