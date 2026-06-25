import { describe, expect, it } from "vitest";
import {
  cloudflareProtectedDeploymentEvidenceRequired,
  validateCloudflareProtectedDeploymentManifest,
  validateCloudflareProtectedDeploymentWorkflow
} from "../../scripts/verify/cloudflare-protected-deployment-contract.mjs";

const now = "2026-06-20T12:00:00.000Z";

function sha256(char: string) {
  return `sha256:${char.repeat(64)}`;
}

function validCloudflareDeploymentEvidence() {
  return {
    approvals: {
      approvedAt: "2026-06-20T10:50:00.000Z",
      approvedBy: "cloudflare-release-owner@digentra.example",
      changeTicket: "CHG-3042",
      githubEnvironment: "cloudflare-production",
      preventSelfReview: true,
      requiredReviewers: true,
      reviewerCount: 2
    },
    environment: {
      githubEnvironment: "cloudflare-production",
      name: "production",
      provider: "cloudflare_workers",
      routePattern: "https://api.digentra.example/*",
      workerName: "digentra-classroom-edge",
      zoneIdSha256: sha256("a"),
      zoneName: "digentra.example"
    },
    expiresAt: "2026-06-26T11:00:00.000Z",
    generatedAt: "2026-06-20T11:00:00.000Z",
    gitCommitSha: "1".repeat(40),
    releaseId: "cloudflare_release_2026_06_20_enterprise",
    rollback: {
      previousVersionId: "worker_version_previous_20260620",
      rollbackCommand:
        "npx wrangler@latest rollback worker_version_previous_20260620 --name digentra-classroom-edge --message cloudflare-production-rollback",
      runbookPath: "docs/enterprise-cloudflare-production.md"
    },
    schema: "digentra-cloudflare-protected-deployment-v1",
    signedArtifacts: {
      cloudflareWorkerKind: "cloudflare_worker",
      evidencePath: "work/enterprise-signed-artifacts-evidence.json",
      verified: true
    },
    sourceReports: [
      "work/enterprise-production-readiness-report.json",
      "work/cloudflare-deployment-contract-report.json",
      "work/cloudflare-api-worker-contract-report.json",
      "work/cloudflare-hyperdrive-live-report.json",
      "work/cloudflare-edge-preview-smoke-report.json",
      "work/enterprise-signed-artifacts-report.json",
      "work/enterprise-secops-provenance-report.json"
    ],
    workerVersion: {
      bundleBytes: 42_000,
      bundleSha256: sha256("b"),
      releaseChannel: "production",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      versionId: "worker_version_current_20260620"
    },
    wrangler: {
      auditClean: true,
      checkCommand:
        "npm run verify:cloudflare-deployment && npm run verify:cloudflare-api-worker && npm run verify:cloudflare-hyperdrive-live",
      checkPassed: true,
      deployCommand:
        "npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name digentra-classroom-edge --dry-run --outdir work/cloudflare-worker-dry-run",
      dryRunBundlePath: "work/cloudflare-worker-dry-run",
      dryRunLogPath: "work/cloudflare-wrangler-dry-run.log",
      dryRunPassed: true,
      statusCommand: "npx wrangler@latest deployments status --env production --name digentra-classroom-edge --json",
      statusJsonPath: "work/cloudflare-deployment-status.json",
      version: "4.102.0"
    }
  };
}

function validSignedArtifactEvidence(cloudflareWorkerSha256 = sha256("b")) {
  return {
    artifacts: [
      {
        attestation: {
          subjectDigest: cloudflareWorkerSha256,
          verified: true
        },
        kind: "cloudflare_worker",
        sha256: cloudflareWorkerSha256
      }
    ],
    generatedAt: "2026-06-20T10:55:00.000Z",
    gitCommitSha: "1".repeat(40),
    schema: "digentra-signed-deployment-artifacts-v1"
  };
}

describe("Cloudflare protected deployment contract", () => {
  it("accepts protected production deployment evidence with Wrangler dry-run and rollback proof", () => {
    const validation = validateCloudflareProtectedDeploymentManifest(
      validCloudflareDeploymentEvidence(),
      {
        now,
        signedArtifactEvidence: validSignedArtifactEvidence()
      }
    );

    expect(validation).toMatchObject({
      secretFindings: [],
      valid: true,
      violations: []
    });
    expect(validation.workerVersionId).toBe("worker_version_current_20260620");
  });

  it("rejects signed Cloudflare worker artifact evidence that does not match the dry-run bundle digest", () => {
    const validation = validateCloudflareProtectedDeploymentManifest(
      validCloudflareDeploymentEvidence(),
      {
        now,
        signedArtifactEvidence: validSignedArtifactEvidence(sha256("c"))
      }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "cloudflare_deployment_signed_artifact_digest_mismatch"
    );
  });

  it("requires Cloudflare deployment evidence for production release surfaces", () => {
    expect(
      cloudflareProtectedDeploymentEvidenceRequired({
        APP_ENV: "production",
        CLOUDFLARE_ENV: "production",
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareProtectedDeploymentEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareProtectedDeploymentEvidenceRequired({
        NODE_ENV: "test",
        REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: "true"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareProtectedDeploymentEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(false);
  });

  it("rejects stale evidence, weak approval, missing Wrangler proof, and secret material", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareDeploymentEvidence()));
    invalid.generatedAt = "2026-06-18T11:00:00.000Z";
    invalid.approvals.reviewerCount = 0;
    invalid.approvals.changeTicket = "ticket-3042";
    invalid.wrangler.dryRunPassed = false;
    invalid.wrangler.deployCommand = "npx wrangler deploy";
    invalid.signedArtifacts.verified = false;
    invalid.metadata = {
      apiToken: "cloudflare-prod-token-fixture"
    };

    const validation = validateCloudflareProtectedDeploymentManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_deployment_evidence_stale",
        "cloudflare_deployment_protected_approval_required",
        "cloudflare_deployment_signed_artifact_evidence_required",
        "cloudflare_deployment_wrangler_evidence_invalid",
        "cloudflare_deployment_evidence_must_not_contain_secret_material"
      ])
    );
  });

  it("rejects Wrangler evidence commands that are not bound to the manifest worker target", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareDeploymentEvidence()));
    invalid.wrangler.deployCommand =
      "npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --dry-run --outdir work/cloudflare-worker-dry-run";
    invalid.wrangler.statusCommand =
      "npx wrangler@latest deployments status --env production --json";
    invalid.rollback.rollbackCommand =
      "npx wrangler@latest rollback worker_version_previous_20260620 --message cloudflare-production-rollback";

    const validation = validateCloudflareProtectedDeploymentManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_deployment_wrangler_target_binding_required",
        "cloudflare_deployment_rollback_target_binding_required"
      ])
    );
  });

  it("requires CI to expose a protected manual Cloudflare deployment evidence workflow", () => {
    const validWorkflow = `
on:
  workflow_dispatch:
jobs:
  cloudflare-protected-deployment:
    environment: cloudflare-production
    env:
      CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH: work/cloudflare-protected-deployment-evidence.json
      REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: "true"
    steps:
      - run: npm run verify:cloudflare-deployment
      - run: npm run verify:cloudflare-api-worker
      - run: npm run verify:cloudflare-hyperdrive-live
      - run: npm run verify:enterprise-production-config:env
      - run: npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name "$CLOUDFLARE_WORKER_NAME" --dry-run --outdir work/cloudflare-worker-dry-run
      - run: npm run deploy:cloudflare-api:dry-run
      - run: npx wrangler@latest deployments status --env production --name "$CLOUDFLARE_WORKER_NAME" --json
      - run: npm run verify:cloudflare-protected-deployment
      - uses: actions/upload-artifact@v4
        with:
          name: cloudflare-protected-deployment-evidence
          path: |
            work/cloudflare-protected-deployment-report.json
            work/cloudflare-protected-deployment-evidence.json
            work/cloudflare-worker-dry-run
`;

    expect(validateCloudflareProtectedDeploymentWorkflow(validWorkflow)).toEqual({
      missing: [],
      valid: true
    });
    expect(validateCloudflareProtectedDeploymentWorkflow("jobs: {}")).toMatchObject({
      valid: false
    });
  });
});
