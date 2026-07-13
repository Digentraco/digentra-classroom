import { describe, expect, it } from "vitest";
import {
  analyzeExternalApprovalEvidenceProvenance,
  analyzeGitHubEnvironmentReviewHistory
} from "../../scripts/deploy/resolve-github-environment-approvals.mjs";

const options = {
  environmentName: "cloudflare-production",
  gitCommitSha: "a".repeat(40),
  observedAt: "2026-07-13T09:00:00.000Z",
  requiredReviewerCount: 1,
  runAttempt: "2",
  runId: "123456789",
  triggeringActor: "dispatcher-a"
};

function approvedReview(login = "reviewer-b") {
  return {
    comment: "approved through protected environment",
    environments: [{ name: "cloudflare-production" }],
    state: "approved",
    user: { login }
  };
}

describe("Cloudflare approval provenance", () => {
  it("attributes approval to the actual environment reviewer rather than the dispatcher", () => {
    expect(
      analyzeGitHubEnvironmentReviewHistory([approvedReview()], options)
    ).toEqual({
      approvalObservedAt: "2026-07-13T09:00:00.000Z",
      approvedBy: "reviewer-b",
      environmentName: "cloudflare-production",
      gitCommitSha: "a".repeat(40),
      reviewerCount: 1,
      reviewerIdentities: ["reviewer-b"],
      reviewSource: "github_actions_workflow_run_review_history",
      runAttempt: "2",
      runId: "123456789",
      valid: true,
      violations: []
    });
  });

  it("fails closed on dispatcher self-review or insufficient target-environment approvals", () => {
    const selfReview = analyzeGitHubEnvironmentReviewHistory(
      [approvedReview("dispatcher-a")],
      options
    );
    const wrongEnvironment = analyzeGitHubEnvironmentReviewHistory(
      [{ ...approvedReview(), environments: [{ name: "staging" }] }],
      options
    );

    expect(selfReview).toMatchObject({
      valid: false,
      violations: expect.arrayContaining(["cloudflare_environment_self_review_forbidden"])
    });
    expect(wrongEnvironment).toMatchObject({
      valid: false,
      violations: expect.arrayContaining([
        "cloudflare_environment_approved_reviewer_count_insufficient"
      ])
    });
  });

  it("binds the review observation to a valid run, attempt, commit, and timestamp", () => {
    const validation = analyzeGitHubEnvironmentReviewHistory(
      [approvedReview()],
      {
        ...options,
        gitCommitSha: "not-a-sha",
        observedAt: "not-a-timestamp",
        runAttempt: "0",
        runId: "not-a-run"
      }
    );

    expect(validation).toMatchObject({
      valid: false,
      violations: expect.arrayContaining([
        "cloudflare_environment_approval_commit_sha_invalid",
        "cloudflare_environment_approval_observed_at_invalid",
        "cloudflare_environment_approval_run_attempt_invalid",
        "cloudflare_environment_approval_run_id_invalid"
      ])
    });
  });

  it("preserves the signed external-approval fallback without dispatcher attribution", () => {
    const evidence = {
      approvalModel: "external_signed_approval",
      approvedBy: "reviewer-c@digentra.example",
      approvers: [
        {
          approvedAt: "2026-07-13T08:58:00.000Z",
          identity: "reviewer-b@digentra.example",
          mfaVerified: true
        },
        {
          approvedAt: "2026-07-13T08:59:00.000Z",
          identity: "reviewer-c@digentra.example",
          mfaVerified: true
        }
      ],
      gitCommitSha: "a".repeat(40),
      preventSelfReview: true,
      productionTargets: { githubEnvironment: "cloudflare-production" },
      reviewerCount: 2,
      schema: "digentra-cloudflare-production-approval-v1"
    };

    expect(
      analyzeExternalApprovalEvidenceProvenance(evidence, {
        ...options,
        requiredReviewerCount: 2
      })
    ).toMatchObject({
      approvalObservedAt: "2026-07-13T08:59:00.000Z",
      approvedBy: "reviewer-b@digentra.example,reviewer-c@digentra.example",
      reviewerCount: 2,
      reviewerIdentities: [
        "reviewer-b@digentra.example",
        "reviewer-c@digentra.example"
      ],
      reviewSource: "external_signed_approval_evidence",
      valid: true,
      violations: []
    });
  });
});
