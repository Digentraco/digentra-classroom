import { describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import {
  validateCloudflareProtectedDeploymentWorkflow
} from "../../scripts/verify/cloudflare-protected-deployment-contract.mjs";

function protectedWorkflow() {
  return parse(`
on:
  workflow_dispatch:
jobs:
  cloudflare-protected-deployment:
    environment: cloudflare-production
    permissions:
      actions: read
      contents: read
      deployments: read
    env:
      CLOUDFLARE_REQUIRED_REVIEWER_COUNT: \${{ vars.CLOUDFLARE_REVIEWER_COUNT }}
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: \${{ secrets.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY }}
    steps:
      - name: Attest lockfile-installed Wrangler
        run: npm run verify:cloudflare-wrangler-lock
      - name: Verify remote resources
        run: npm run verify:cloudflare-remote-resources:env
      - name: Verify signed artifacts
        run: npm run verify:enterprise-signed-artifacts
      - name: Verify current environment
        run: npm run verify:enterprise-production-config:env
      - name: Run unit tests
        run: npm run test:unit
      - name: Run smoke tests
        run: npm run smoke:enterprise
      - name: Run protected readiness
        run: node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release
      - name: Run dependency audit
        run: npm run audit
      - name: Resolve native approval provenance
        run: node scripts/deploy/resolve-github-environment-approvals.mjs
      - name: Run Cloudflare production approval gate
        run: npm run verify:cloudflare-approval-evidence:env
      - name: Resolve signed external approval provenance
        run: node scripts/deploy/resolve-github-environment-approvals.mjs --external-evidence
      - name: Upload candidate
        shell: bash
        run: |
          set -euo pipefail
          umask 077
          secrets_dir="$(mktemp -d "$RUNNER_TEMP/digentra-api-worker-secrets.XXXXXX")"
          secrets_file="$secrets_dir/secrets.json"
          trap 'rm -rf "$secrets_dir"' EXIT HUP INT TERM
          node scripts/deploy/write-cloudflare-api-worker-secrets-file.mjs "$secrets_file"
          ./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --secrets-file "$secrets_file"
      - name: Deploy candidate
        run: ./node_modules/.bin/wrangler versions deploy "$CLOUDFLARE_API_WORKER_VERSION_ID@100" --config wrangler.api.jsonc --env production
`);
}

function validationFor(workflow: unknown) {
  return validateCloudflareProtectedDeploymentWorkflow(stringify(workflow));
}

describe("Cloudflare protected workflow security contract", () => {
  it("allows remote mutations only after every read-only release gate", () => {
    const safeWorkflow = protectedWorkflow();
    const unsafeWorkflow = protectedWorkflow();
    const steps = unsafeWorkflow.jobs["cloudflare-protected-deployment"].steps;
    const uploadIndex = steps.findIndex(
      (step: { name?: string }) => step.name === "Upload candidate"
    );
    const [uploadStep] = steps.splice(uploadIndex, 1);
    steps.splice(1, 0, uploadStep);

    expect(validationFor(safeWorkflow).missing).not.toContain(
      "cloudflare_remote_mutation_before_read_only_release_gates"
    );
    expect(validationFor(unsafeWorkflow).missing).toContain(
      "cloudflare_remote_mutation_before_read_only_release_gates"
    );
  });

  it("rejects package-manager Wrangler execution in the production credential boundary", () => {
    const workflow = protectedWorkflow();
    const steps = workflow.jobs["cloudflare-protected-deployment"].steps;
    const uploadStep = steps.find((step: { name?: string }) => step.name === "Upload candidate");
    uploadStep.run = uploadStep.run.replace(
      "./node_modules/.bin/wrangler",
      "npx wrangler@latest"
    );

    expect(validationFor(workflow).missing).toContain(
      "cloudflare_floating_wrangler_execution_forbidden"
    );
  });

  it("rejects immediately-deploying secret mutations outside the captured candidate", () => {
    const workflow = protectedWorkflow();
    const steps = workflow.jobs["cloudflare-protected-deployment"].steps;
    const approvalIndex = steps.findIndex(
      (step: { name?: string }) => step.name === "Run Cloudflare production approval gate"
    );
    steps.splice(approvalIndex + 1, 0, {
      name: "Unsafe secret deploy",
      run: "printf '%s' \"$ENTERPRISE_METRICS_ACCESS_TOKEN\" | ./node_modules/.bin/wrangler secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production"
    });

    expect(validationFor(workflow).missing).toContain(
      "cloudflare_protected_secret_put_forbidden"
    );
  });

  it("requires candidate-bound secrets in an ephemeral cleaned-up file", () => {
    const missingSecretsFile = protectedWorkflow();
    const missingCleanup = protectedWorkflow();
    const missingSecretsFileUpload = missingSecretsFile.jobs[
      "cloudflare-protected-deployment"
    ].steps.find((step: { name?: string }) => step.name === "Upload candidate");
    const missingCleanupUpload = missingCleanup.jobs[
      "cloudflare-protected-deployment"
    ].steps.find((step: { name?: string }) => step.name === "Upload candidate");
    missingSecretsFileUpload.run = missingSecretsFileUpload.run.replace(
      ' --secrets-file "$secrets_file"',
      ""
    );
    missingCleanupUpload.run = missingCleanupUpload.run.replace(
      'trap \'rm -rf "$secrets_dir"\' EXIT HUP INT TERM\n',
      ""
    );

    expect(validationFor(missingSecretsFile).missing).toContain(
      "cloudflare_api_worker_candidate_secrets_file_required"
    );
    expect(validationFor(missingCleanup).missing).toContain(
      "cloudflare_api_worker_candidate_secret_file_cleanup_required"
    );
  });

  it("requires actual review-history provenance and Actions read permission", () => {
    const workflow = protectedWorkflow();
    delete workflow.jobs["cloudflare-protected-deployment"].permissions.actions;
    workflow.jobs["cloudflare-protected-deployment"].steps =
      workflow.jobs["cloudflare-protected-deployment"].steps.filter(
        (step: { name?: string }) => step.name !== "Resolve native approval provenance"
      );

    expect(validationFor(workflow).missing).toEqual(
      expect.arrayContaining([
        "cloudflare_approval_review_history_resolution_required",
        "cloudflare_workflow_actions_read_permission_required"
      ])
    );
  });
});
