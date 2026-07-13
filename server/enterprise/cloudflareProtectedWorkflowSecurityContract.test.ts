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
      - name: Sync Cloudflare API Worker runtime secrets
        run: printf '%s' "$ENTERPRISE_METRICS_ACCESS_TOKEN" | WRANGLER_LOG=none ./node_modules/.bin/wrangler secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production
      - name: Upload candidate
        run: ./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production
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
    const secretIndex = steps.findIndex(
      (step: { name?: string }) => step.name === "Sync Cloudflare API Worker runtime secrets"
    );
    const [secretStep] = steps.splice(secretIndex, 1);
    steps.splice(1, 0, secretStep);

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

  it("rotates active runtime secrets only after the production approval gate", () => {
    const workflow = protectedWorkflow();
    const steps = workflow.jobs["cloudflare-protected-deployment"].steps;
    const secretIndex = steps.findIndex(
      (step: { name?: string }) => step.name === "Sync Cloudflare API Worker runtime secrets"
    );
    const [secretStep] = steps.splice(secretIndex, 1);
    const approvalIndex = steps.findIndex(
      (step: { name?: string }) => step.name === "Run Cloudflare production approval gate"
    );
    steps.splice(approvalIndex, 0, secretStep);

    expect(validationFor(workflow).missing).toContain(
      "cloudflare_secret_rotation_after_approval_gate_required"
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
