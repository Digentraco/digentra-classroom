import { createHash, createPublicKey, createSign, generateKeyPairSync } from "node:crypto";
import fs from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  validateCloudflareProtectedDeploymentFileEvidence,
  cloudflareProtectedDeploymentEvidenceRequired,
  validateCloudflareProtectedApprovalPolicy,
  validateExternalCloudflareApprovalEvidence,
  validateGitHubEnvironmentProtection,
  validateCloudflareProtectedDeploymentManifest,
  validateCloudflareProtectedDeploymentWorkflow
} from "../../scripts/verify/cloudflare-protected-deployment-contract.mjs";
import {
  buildCloudflareApprovalEvidenceTemplate,
  buildCloudflareApprovalPreflightSummary,
  buildCloudflareApprovalCandidateManifest,
  validateCloudflareApprovalCandidate
} from "../../scripts/verify/cloudflare-approval-evidence-contract.mjs";
import {
  validateCloudflareApprovalEvidenceForWrite
} from "../../scripts/deploy/write-cloudflare-approval-evidence.mjs";

const now = "2026-06-20T12:00:00.000Z";

type ApprovalManifestFixture = {
  approvals: {
    changeTicket: string;
  };
  apiWorkerVersion: {
    bundleSha256: string;
    versionId: string;
  };
  environment: {
    apiWorkerName: string;
    routePattern: string;
    workerName: string;
  };
  gitCommitSha: string;
  rollback: {
    apiPreviousVersionId: string;
    previousVersionId: string;
  };
  sourceReports: string[];
  workerVersion: {
    bundleSha256: string;
    versionId: string;
  };
};

function sha256(char: string) {
  return `sha256:${char.repeat(64)}`;
}

function digest(value: string) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function sortJsonForSignature(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sortJsonForSignature(entry));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => [key, sortJsonForSignature(entryValue)])
  );
}

function approvalSignaturePayload(approvalEvidence: Record<string, unknown>) {
  const { signature: _signature, ...payload } = approvalEvidence;
  return JSON.stringify(sortJsonForSignature(payload));
}

function publicKeySha256(publicKeyPem: string) {
  const publicKey = createPublicKey(publicKeyPem);
  return `sha256:${createHash("sha256").update(
    publicKey.export({ format: "der", type: "spki" })
  ).digest("hex")}`;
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
      apiWorkerName: "digentra-classroom-api",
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
      apiPreviousVersionId: "00000000-0000-4000-8000-000000000011",
      apiRollbackCommand:
        "npx wrangler@latest rollback 00000000-0000-4000-8000-000000000011 --config wrangler.api.jsonc --env production --name digentra-classroom-api --message cloudflare-production-api-worker-rollback",
      apiWorkerTrafficSwitch: {
        activeVersionIdBeforeDeploy: "00000000-0000-4000-8000-000000000011",
        candidateVersionId: "00000000-0000-4000-8000-000000000012",
        productionRoutePattern: "https://api.digentra.example/*",
        rollbackVerificationCommand: "npm run verify:cloudflare-live-edge-evidence:env",
        statusCommand:
          "npx wrangler@latest deployments status --config wrangler.api.jsonc --env production --name digentra-classroom-api --json",
        statusJson: {
          bytes: 2048,
          path: "work/cloudflare-api-worker-deployment-status.json",
          sha256: sha256("a")
        },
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
      previousVersionId: "00000000-0000-4000-8000-000000000001",
      rollbackCommand:
        "npx wrangler@latest rollback 00000000-0000-4000-8000-000000000001 --name digentra-classroom-edge --message cloudflare-production-rollback",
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
        activeVersionIdBeforeDeploy: "00000000-0000-4000-8000-000000000001",
        candidateVersionId: "00000000-0000-4000-8000-000000000002",
        productionRoutePattern: "https://api.digentra.example/*",
        rollbackVerificationCommand: "npm run verify:cloudflare-live-edge-evidence:env",
        statusCommand:
          "npx wrangler@latest deployments status --env production --name digentra-classroom-edge --json",
        statusJson: {
          bytes: 2048,
          path: "work/cloudflare-deployment-status.json",
          sha256: sha256("d")
        },
        strategy: "cloudflare_worker_blue_green_version_promotion"
      }
    },
    schema: "digentra-cloudflare-protected-deployment-v1",
    signedArtifacts: {
      cloudflareApiWorkerKind: "cloudflare_api_worker",
      cloudflareWorkerKind: "cloudflare_worker",
      evidencePath: "work/enterprise-signed-artifacts-evidence.json",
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
      "work/enterprise-secops-provenance-report.json"
    ],
    apiWorkerVersion: {
      bundleBytes: 42_500,
      bundleSha256: sha256("c"),
      releaseChannel: "production",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      versionCaptureJson: {
        bytes: 2048,
        path: "work/cloudflare-api-worker-version-capture.json",
        sha256: sha256("e")
      },
      versionId: "00000000-0000-4000-8000-000000000012"
    },
    workerVersion: {
      bundleBytes: 42_000,
      bundleSha256: sha256("b"),
      releaseChannel: "production",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      versionCaptureJson: {
        bytes: 2048,
        path: "work/cloudflare-worker-version-capture.json",
        sha256: sha256("f")
      },
      versionId: "00000000-0000-4000-8000-000000000002"
    },
    wrangler: {
      auditClean: true,
      checkCommand:
        "npm run verify:cloudflare-deployment && npm run verify:cloudflare-api-worker && npm run verify:cloudflare-api-worker-domain-ownership:analyze && npm run verify:cloudflare-hyperdrive-live",
      checkPassed: true,
      deployCommand:
        "npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name digentra-classroom-edge --dry-run --outdir work/cloudflare-worker-dry-run",
      apiWorkerDryRunBundlePath: "work/cloudflare-api-worker-dry-run",
      apiWorkerDryRunCommand:
        "npx wrangler@latest versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api --dry-run --outdir work/cloudflare-api-worker-dry-run",
      apiWorkerDryRunLogPath: "work/cloudflare-api-worker-version-dry-run.log",
      apiWorkerStatusCommand:
        "npx wrangler@latest deployments status --config wrangler.api.jsonc --env production --name digentra-classroom-api --json",
      apiWorkerStatusJsonPath: "work/cloudflare-api-worker-deployment-status.json",
      dryRunBundlePath: "work/cloudflare-worker-dry-run",
      dryRunLogPath: "work/cloudflare-wrangler-dry-run.log",
      dryRunPassed: true,
      statusCommand: "npx wrangler@latest deployments status --env production --name digentra-classroom-edge --json",
      statusJsonPath: "work/cloudflare-deployment-status.json",
      version: "4.102.0"
    }
  };
}

function validSignedArtifactEvidence(
  cloudflareWorkerSha256 = sha256("b"),
  cloudflareApiWorkerSha256 = sha256("c")
) {
  return {
    artifacts: [
      {
        attestation: {
          subjectDigest: cloudflareApiWorkerSha256,
          verified: true
        },
        kind: "cloudflare_api_worker",
        sha256: cloudflareApiWorkerSha256
      },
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

function validExternalApprovalEvidence(
  manifest: ApprovalManifestFixture = validCloudflareDeploymentEvidence(),
  signedArtifactEvidenceSha256 = sha256("9")
) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048
  });
  const publicKeyPem = publicKey.export({ format: "pem", type: "spki" }).toString();
  const approvalEvidence: Record<string, unknown> = {
    approvalId: "cloudflare_approval_2026_06_20_enterprise",
    approvalModel: "external_signed_approval",
    approvedBy: "platform-approver@digentra.example",
    approvers: [
      {
        approvedAt: "2026-06-20T10:46:00.000Z",
        identity: "security-approver@digentra.example",
        mfaVerified: true,
        role: "security"
      },
      {
        approvedAt: "2026-06-20T10:47:00.000Z",
        identity: "platform-approver@digentra.example",
        mfaVerified: true,
        role: "platform"
      }
    ],
    artifactDigests: {
      cloudflareApiWorkerBundleSha256: manifest.apiWorkerVersion.bundleSha256,
      cloudflareWorkerBundleSha256: manifest.workerVersion.bundleSha256,
      signedArtifactEvidenceSha256
    },
    changeTicket: manifest.approvals.changeTicket,
    expiresAt: "2026-06-26T11:00:00.000Z",
    generatedAt: "2026-06-20T11:00:00.000Z",
    gitCommitSha: manifest.gitCommitSha,
    preventSelfReview: true,
    productionTargets: {
      apiWorkerName: manifest.environment.apiWorkerName,
      apiWorkerVersionId: manifest.apiWorkerVersion.versionId,
      githubEnvironment: "cloudflare-production",
      previousApiWorkerVersionId: manifest.rollback.apiPreviousVersionId,
      previousWorkerVersionId: manifest.rollback.previousVersionId,
      routePattern: manifest.environment.routePattern,
      workerName: manifest.environment.workerName,
      workerVersionId: manifest.workerVersion.versionId
    },
    requestedBy: "release-requester@digentra.example",
    reviewerCount: 2,
    schema: "digentra-cloudflare-production-approval-v1",
    sourceReports: manifest.sourceReports
  };
  const payload = approvalSignaturePayload(approvalEvidence);
  const signer = createSign("RSA-SHA256");
  signer.update(payload);
  signer.end();
  approvalEvidence.signature = {
    algorithm: "RS256",
    payloadSha256: digest(payload),
    publicKeySha256: publicKeySha256(publicKeyPem),
    signatureBase64: signer.sign(privateKey).toString("base64"),
    signedAt: "2026-06-20T10:48:00.000Z"
  };

  return {
    approvalEvidence,
    publicKeyPem,
    sha256: digest(`${JSON.stringify(approvalEvidence, null, 2)}\n`),
    signedArtifactEvidenceSha256
  };
}

describe("Cloudflare protected deployment contract", () => {
  it("requires live GitHub environment reviewer protection for protected promotion", () => {
    const validation = validateGitHubEnvironmentProtection({
      can_admins_bypass: false,
      name: "cloudflare-production",
      protection_rules: [
        {
          prevent_self_review: true,
          reviewers: [
            {
              reviewer: {
                id: 220346818,
                login: "Digentra"
              },
              type: "User"
            }
          ],
          type: "required_reviewers"
        }
      ]
    });

    expect(validation).toMatchObject({
      protectionRuleTypes: ["required_reviewers"],
      reviewerCount: 1,
      valid: true,
      violations: []
    });
  });

  it("rejects live GitHub environments without required reviewers or with admin bypass", () => {
    const validation = validateGitHubEnvironmentProtection({
      can_admins_bypass: true,
      name: "cloudflare-production",
      protection_rules: []
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_github_environment_required_reviewers_missing",
        "cloudflare_github_environment_reviewer_count_invalid",
        "cloudflare_github_environment_prevent_self_review_required",
        "cloudflare_github_environment_admin_bypass_must_be_disabled"
      ])
    );
  });

  it("accepts signed external approval evidence when native GitHub environment protection is unavailable", () => {
    const manifest = validCloudflareDeploymentEvidence();
    const external = validExternalApprovalEvidence(manifest);
    const approvals = manifest.approvals as typeof manifest.approvals & {
      approvalModel: string;
      evidencePath: string;
      evidenceSha256: string;
    };
    approvals.approvalModel = "external_signed_approval";
    approvals.evidencePath = "work/cloudflare-production-approval-evidence.json";
    approvals.evidenceSha256 = external.sha256;

    const externalApproval = validateExternalCloudflareApprovalEvidence(
      external.approvalEvidence,
      manifest,
      {
        approvalEvidenceSha256: external.sha256,
        now,
        publicKeyPem: external.publicKeyPem,
        signedArtifactEvidenceSha256: external.signedArtifactEvidenceSha256
      }
    );
    const manifestValidation = validateCloudflareProtectedDeploymentManifest(manifest, {
      externalApprovalValidation: externalApproval,
      now,
      signedArtifactEvidence: validSignedArtifactEvidence()
    });
    const policy = validateCloudflareProtectedApprovalPolicy({
      externalApproval,
      githubEnvironment: validateGitHubEnvironmentProtection({
        can_admins_bypass: true,
        name: "cloudflare-production",
        protection_rules: []
      })
    });

    expect(externalApproval).toMatchObject({
      secretFindings: [],
      valid: true,
      violations: []
    });
    expect(manifestValidation).toMatchObject({
      valid: true,
      violations: []
    });
    expect(policy).toMatchObject({
      approvalModel: "external_signed_approval",
      externalSignedApprovalValid: true,
      nativeGitHubEnvironmentValid: false,
      valid: true
    });
  });

  it("accepts a signed pre-promotion Cloudflare approval bound to resolved Worker candidates", () => {
    const env = {
      CLOUDFLARE_API_WORKER_NAME: "digentra-classroom-api",
      CLOUDFLARE_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000012",
      CLOUDFLARE_CHANGE_TICKET: "CHG-3042",
      CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000011",
      CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000001",
      CLOUDFLARE_ROUTE_PATTERN: "https://api.digentra.example/*",
      CLOUDFLARE_WORKER_NAME: "digentra-classroom-edge",
      CLOUDFLARE_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000002",
      GITHUB_SHA: "1".repeat(40),
      NODE_ENV: "test"
    } satisfies NodeJS.ProcessEnv;
    const apiWorkerBundleSha256 = sha256("c");
    const edgeWorkerBundleSha256 = sha256("b");
    const candidateManifest = buildCloudflareApprovalCandidateManifest({
      apiWorkerBundleSha256,
      edgeWorkerBundleSha256,
      env
    });
    const external = validExternalApprovalEvidence(candidateManifest);

    const validation = validateCloudflareApprovalCandidate({
      approvalEvidence: external.approvalEvidence,
      approvalEvidenceSha256: external.sha256,
      apiWorkerBundleSha256,
      edgeWorkerBundleSha256,
      env,
      githubEnvironment: {
        valid: false,
        violations: ["cloudflare_github_environment_required_reviewers_missing"]
      },
      now,
      publicKeyPem: external.publicKeyPem,
      signedArtifactEvidenceSha256: external.signedArtifactEvidenceSha256
    });

    expect(validation).toMatchObject({
      approvalPolicy: {
        approvalModel: "external_signed_approval",
        externalSignedApprovalValid: true,
        nativeGitHubEnvironmentValid: false,
        valid: true
      },
      externalApproval: {
        valid: true,
        violations: []
      },
      valid: true
    });
  });

  it("builds a non-authoritative external approval template that cannot satisfy promotion", () => {
    const env = {
      CLOUDFLARE_API_WORKER_NAME: "digentra-classroom-api",
      CLOUDFLARE_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000012",
      CLOUDFLARE_CHANGE_TICKET: "CHG-3042",
      CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000011",
      CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000001",
      CLOUDFLARE_ROUTE_PATTERN: "https://api.digentra.example/*",
      CLOUDFLARE_WORKER_NAME: "digentra-classroom-edge",
      CLOUDFLARE_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000002",
      GITHUB_SHA: "1".repeat(40),
      NODE_ENV: "test"
    } satisfies NodeJS.ProcessEnv;
    const apiWorkerBundleSha256 = sha256("c");
    const edgeWorkerBundleSha256 = sha256("b");
    const template = buildCloudflareApprovalEvidenceTemplate({
      apiWorkerBundleSha256,
      edgeWorkerBundleSha256,
      env,
      generatedAt: now,
      signedArtifactEvidenceSha256: digest("signed-artifacts")
    });
    const validation = validateCloudflareApprovalCandidate({
      approvalEvidence: template,
      approvalEvidenceSha256: digest(JSON.stringify(template)),
      apiWorkerBundleSha256,
      edgeWorkerBundleSha256,
      env,
      githubEnvironment: {
        valid: false,
        violations: ["cloudflare_github_environment_required_reviewers_missing"]
      },
      now,
      publicKeyPem: "not-a-real-public-key",
      signedArtifactEvidenceSha256: digest("signed-artifacts")
    });

    expect(template).toMatchObject({
      approvalModel: "external_signed_approval",
      changeTicket: "CHG-3042",
      gitCommitSha: "1".repeat(40),
      templateOnly: true
    });
    expect(template.productionTargets).toMatchObject({
      apiWorkerVersionId: "00000000-0000-4000-8000-000000000012",
      workerVersionId: "00000000-0000-4000-8000-000000000002"
    });
    expect(validation.valid).toBe(false);
    expect(validation.externalApproval.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_external_approval_signature_invalid",
        "cloudflare_external_approval_template_cannot_satisfy_release_gate"
      ])
    );
  });

  it("rejects a signed pre-promotion approval when the resolved Worker candidate drifts", () => {
    const env = {
      CLOUDFLARE_API_WORKER_NAME: "digentra-classroom-api",
      CLOUDFLARE_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000012",
      CLOUDFLARE_CHANGE_TICKET: "CHG-3042",
      CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000011",
      CLOUDFLARE_PREVIOUS_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000001",
      CLOUDFLARE_ROUTE_PATTERN: "https://api.digentra.example/*",
      CLOUDFLARE_WORKER_NAME: "digentra-classroom-edge",
      CLOUDFLARE_WORKER_VERSION_ID: "00000000-0000-4000-8000-000000000002",
      GITHUB_SHA: "1".repeat(40),
      NODE_ENV: "test"
    } satisfies NodeJS.ProcessEnv;
    const candidateManifest = buildCloudflareApprovalCandidateManifest({
      apiWorkerBundleSha256: sha256("c"),
      edgeWorkerBundleSha256: sha256("b"),
      env
    });
    const external = validExternalApprovalEvidence(candidateManifest);

    const validation = validateCloudflareApprovalCandidate({
      approvalEvidence: external.approvalEvidence,
      approvalEvidenceSha256: external.sha256,
      apiWorkerBundleSha256: sha256("c"),
      edgeWorkerBundleSha256: sha256("0"),
      env,
      githubEnvironment: {
        valid: false,
        violations: ["cloudflare_github_environment_required_reviewers_missing"]
      },
      now,
      publicKeyPem: external.publicKeyPem,
      signedArtifactEvidenceSha256: external.signedArtifactEvidenceSha256
    });

    expect(validation.valid).toBe(false);
    expect(validation.externalApproval.violations).toEqual(
      expect.arrayContaining(["cloudflare_external_approval_artifact_digest_mismatch"])
    );
  });

  it("summarizes missing pre-promotion approval inputs without serializing secret values", () => {
    const preflight = buildCloudflareApprovalPreflightSummary({
      approvalEvidencePath: "work/cloudflare-production-approval-evidence.json",
      env: {
        CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY: "public-key-material-must-not-be-serialized",
        CLOUDFLARE_APPROVAL_MODEL: "external_signed_approval",
        NODE_ENV: "test"
      } satisfies NodeJS.ProcessEnv,
      githubEnvironment: {
        valid: false,
        violations: ["cloudflare_github_environment_required_reviewers_missing"]
      },
      readViolations: [
        "cloudflare_signed_artifact_evidence_read_failed:missing",
        "cloudflare_external_approval_evidence_read_failed:missing",
        "cloudflare_api_worker_dry_run_bundle_read_failed:missing",
        "cloudflare_edge_worker_dry_run_bundle_read_failed:missing"
      ],
      selectedApprovalModel: "external_signed_approval",
      signedArtifactEvidencePath: "work/enterprise-signed-artifacts-evidence.json",
      validation: {
        externalApproval: {
          valid: false,
          violations: [
            "cloudflare_external_approval_artifact_digest_mismatch",
            "cloudflare_external_approval_signature_invalid",
            "cloudflare_external_approval_target_mismatch"
          ]
        }
      }
    });
    const serialized = JSON.stringify(preflight);

    expect(preflight).toMatchObject({
      candidateEnvironment: {
        missing: expect.arrayContaining([
          "CLOUDFLARE_API_WORKER_VERSION_ID",
          "CLOUDFLARE_WORKER_VERSION_ID",
          "GITHUB_SHA"
        ])
      },
      externalApprovalEnvironment: {
        missing: []
      },
      externalApprovalRequired: true,
      secretMaterialIncluded: false
    });
    expect(preflight.nextActions).toEqual(
      expect.arrayContaining([
        "Configure native GitHub required reviewers for cloudflare-production, or use the signed external approval fallback.",
        "Run the protected workflow through both Worker version upload/resolve steps before the approval gate.",
        "Materialize signed approval evidence at work/cloudflare-production-approval-evidence.json before running the approval gate.",
        "Download or materialize signed artifact evidence at work/enterprise-signed-artifacts-evidence.json.",
        "Run the API Worker Wrangler version dry-run into work/cloudflare-api-worker-dry-run.",
        "Run the edge Worker Wrangler version dry-run into work/cloudflare-worker-dry-run.",
        "Regenerate approval evidence for the exact resolved API Worker and edge Worker candidate version ids.",
        "Regenerate approval evidence after the signed-artifact and Worker dry-run bundle digests are final.",
        "Re-sign the approval evidence with the approved release-signing private key."
      ])
    );
    expect(serialized).not.toContain("public-key-material-must-not-be-serialized");
  });

  it("fails closed before writing Cloudflare approval evidence with templates or secret material", () => {
    const manifest = validCloudflareDeploymentEvidence();
    const external = validExternalApprovalEvidence(manifest);
    const safeValidation = validateCloudflareApprovalEvidenceForWrite(
      external.approvalEvidence,
      JSON.stringify(external.approvalEvidence)
    );
    const templateValidation = validateCloudflareApprovalEvidenceForWrite(
      buildCloudflareApprovalEvidenceTemplate(),
      JSON.stringify(buildCloudflareApprovalEvidenceTemplate())
    );
    const unsafeEvidence = {
      ...external.approvalEvidence,
      cloudflareApiToken: "CFPAT-12345678901234567890",
      notes: "bearer abcdefghijklmnopqrstuvwxyz123456"
    };
    const unsafeValidation = validateCloudflareApprovalEvidenceForWrite(
      unsafeEvidence,
      JSON.stringify(unsafeEvidence)
    );

    expect(safeValidation).toMatchObject({
      secretFindings: [],
      valid: true,
      violations: []
    });
    expect(templateValidation).toMatchObject({
      valid: false,
      violations: expect.arrayContaining(["cloudflare_approval_writer_template_not_allowed"])
    });
    expect(unsafeValidation).toMatchObject({
      valid: false,
      violations: expect.arrayContaining(["cloudflare_approval_writer_secret_material_detected"])
    });
    expect(unsafeValidation.secretFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "$.cloudflareApiToken",
          type: "secret-like-key"
        }),
        expect.objectContaining({
          path: "$.cloudflareApiToken",
          type: "secret-like-value"
        }),
        expect.objectContaining({
          path: "$.notes",
          type: "secret-like-value"
        })
      ])
    );
  });

  it("rejects unsigned, self-reviewed, or target-drifted external approval fallback evidence", () => {
    const manifest = validCloudflareDeploymentEvidence();
    const external = validExternalApprovalEvidence(manifest);
    const invalid = JSON.parse(JSON.stringify(external.approvalEvidence));
    invalid.requestedBy = invalid.approvedBy;
    invalid.productionTargets.workerVersionId = "00000000-0000-4000-8000-000000000099";
    invalid.artifactDigests.cloudflareWorkerBundleSha256 = sha256("0");
    invalid.signature.signatureBase64 = Buffer.from("tampered").toString("base64");

    const validation = validateExternalCloudflareApprovalEvidence(invalid, manifest, {
      now,
      publicKeyPem: external.publicKeyPem,
      signedArtifactEvidenceSha256: external.signedArtifactEvidenceSha256
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_external_approval_artifact_digest_mismatch",
        "cloudflare_external_approval_self_review_forbidden",
        "cloudflare_external_approval_signature_invalid",
        "cloudflare_external_approval_target_mismatch"
      ])
    );
  });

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
    expect(validation.workerVersionId).toBe("00000000-0000-4000-8000-000000000002");
  });

  it("rejects protected deployment evidence without the Worker ownership report", () => {
    const evidence = validCloudflareDeploymentEvidence();
    evidence.sourceReports = evidence.sourceReports.filter(
      (report) => report !== "work/cloudflare-api-worker-domain-ownership-report.json"
    );

    const validation = validateCloudflareProtectedDeploymentManifest(evidence, {
      now,
      signedArtifactEvidence: validSignedArtifactEvidence()
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain("cloudflare_deployment_source_reports_required");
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

  it("rejects signed Cloudflare API Worker artifact evidence that does not match the API Worker bundle digest", () => {
    const validation = validateCloudflareProtectedDeploymentManifest(
      validCloudflareDeploymentEvidence(),
      {
        now,
        signedArtifactEvidence: validSignedArtifactEvidence(sha256("b"), sha256("d"))
      }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "cloudflare_deployment_signed_api_worker_artifact_digest_mismatch"
    );
  });

  it("rejects synthetic Worker version ids in protected production evidence", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareDeploymentEvidence()));
    invalid.workerVersion.versionId = "worker_version_current_20260620";
    invalid.rollback.trafficSwitch.candidateVersionId = "worker_version_current_20260620";

    const validation = validateCloudflareProtectedDeploymentManifest(invalid, {
      now,
      signedArtifactEvidence: validSignedArtifactEvidence()
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain("cloudflare_deployment_worker_version_invalid");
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
    expect(
      cloudflareProtectedDeploymentEvidenceRequired(
        {
          DEPLOYMENT_TARGET: "cloudflare",
          NODE_ENV: "test"
        } as NodeJS.ProcessEnv,
        { currentEnv: true }
      )
    ).toBe(true);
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
      "npx wrangler@latest rollback 00000000-0000-4000-8000-000000000001 --message cloudflare-production-rollback";

    const validation = validateCloudflareProtectedDeploymentManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_deployment_wrangler_target_binding_required",
        "cloudflare_deployment_rollback_target_binding_required"
      ])
    );
  });

  it("rejects rollback evidence without blue-green traffic, smoke, drill, and migration posture proof", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareDeploymentEvidence()));
    invalid.rollback.previousVersionId = invalid.workerVersion.versionId;
    invalid.rollback.trafficSwitch.strategy = "manual_dns_cutover";
    invalid.rollback.trafficSwitch.candidateVersionId = "00000000-0000-4000-8000-000000000003";
    invalid.rollback.smokeTests.postRollbackCommands = ["npm run verify:cloudflare-deployment"];
    invalid.rollback.drill.cadenceDays = 90;
    invalid.rollback.databaseMigrationPosture.strategy = "down_migrations_allowed";

    const validation = validateCloudflareProtectedDeploymentManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_deployment_rollback_evidence_required",
        "cloudflare_deployment_rollback_previous_version_must_differ"
      ])
    );
  });

  it("checks the Cloudflare deployment status JSON digest against the real evidence file", async () => {
    const apiStatusPath = "work/cloudflare-api-status-digest-fixture.json";
    const apiCapturePath = "work/cloudflare-api-version-capture-fixture.json";
    const statusPath = "work/cloudflare-status-digest-fixture.json";
    const capturePath = "work/cloudflare-version-capture-fixture.json";
    const apiStatusContents = JSON.stringify({
      deployments: [
        { id: "00000000-0000-4000-8000-000000000011", status: "active" },
        { id: "00000000-0000-4000-8000-000000000012", status: "candidate" }
      ]
    });
    const apiCaptureContents = JSON.stringify({
      schema: "digentra-cloudflare-worker-version-capture-v1",
      versionId: "00000000-0000-4000-8000-000000000012"
    });
    const statusContents = JSON.stringify({
      deployments: [
        { id: "00000000-0000-4000-8000-000000000001", status: "active" },
        { id: "00000000-0000-4000-8000-000000000002", status: "candidate" }
      ]
    });
    const captureContents = JSON.stringify({
      schema: "digentra-cloudflare-worker-version-capture-v1",
      versionId: "00000000-0000-4000-8000-000000000002"
    });
    await fs.mkdir("work", { recursive: true });
    await fs.writeFile(apiStatusPath, apiStatusContents);
    await fs.writeFile(apiCapturePath, apiCaptureContents);
    await fs.writeFile(statusPath, statusContents);
    await fs.writeFile(capturePath, captureContents);

    const evidence = JSON.parse(JSON.stringify(validCloudflareDeploymentEvidence()));
    evidence.sourceReports = [];
    evidence.rollback.apiWorkerTrafficSwitch.statusJson = {
      bytes: Buffer.byteLength(apiStatusContents),
      path: apiStatusPath,
      sha256: digest(apiStatusContents)
    };
    evidence.apiWorkerVersion.versionCaptureJson = {
      bytes: Buffer.byteLength(apiCaptureContents),
      path: apiCapturePath,
      sha256: digest(apiCaptureContents)
    };
    evidence.rollback.trafficSwitch.statusJson = {
      bytes: Buffer.byteLength(statusContents),
      path: statusPath,
      sha256: digest(statusContents)
    };
    evidence.workerVersion.versionCaptureJson = {
      bytes: Buffer.byteLength(captureContents),
      path: capturePath,
      sha256: digest(captureContents)
    };

    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toEqual([]);

    evidence.rollback.trafficSwitch.statusJson.sha256 = sha256("e");
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_status_json_digest_mismatch"
    );
    evidence.rollback.trafficSwitch.statusJson.sha256 = digest(statusContents);

    evidence.rollback.apiWorkerTrafficSwitch.statusJson.sha256 = sha256("e");
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_api_worker_status_json_digest_mismatch"
    );
    evidence.rollback.apiWorkerTrafficSwitch.statusJson.sha256 = digest(apiStatusContents);

    const mismatchContents = JSON.stringify({
      deployments: [{ id: "00000000-0000-4000-8000-000000000001", status: "active" }]
    });
    await fs.writeFile(statusPath, mismatchContents);
    evidence.rollback.trafficSwitch.statusJson = {
      bytes: Buffer.byteLength(mismatchContents),
      path: statusPath,
      sha256: digest(mismatchContents)
    };
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_status_json_version_mismatch"
    );
    await fs.writeFile(statusPath, statusContents);
    evidence.rollback.trafficSwitch.statusJson = {
      bytes: Buffer.byteLength(statusContents),
      path: statusPath,
      sha256: digest(statusContents)
    };

    const apiMismatchContents = JSON.stringify({
      deployments: [{ id: "00000000-0000-4000-8000-000000000011", status: "active" }]
    });
    await fs.writeFile(apiStatusPath, apiMismatchContents);
    evidence.rollback.apiWorkerTrafficSwitch.statusJson = {
      bytes: Buffer.byteLength(apiMismatchContents),
      path: apiStatusPath,
      sha256: digest(apiMismatchContents)
    };
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_api_worker_status_json_version_mismatch"
    );
    await fs.writeFile(apiStatusPath, apiStatusContents);
    evidence.rollback.apiWorkerTrafficSwitch.statusJson = {
      bytes: Buffer.byteLength(apiStatusContents),
      path: apiStatusPath,
      sha256: digest(apiStatusContents)
    };

    evidence.workerVersion.versionCaptureJson.sha256 = sha256("0");
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_version_capture_digest_mismatch"
    );
    evidence.workerVersion.versionCaptureJson.sha256 = digest(captureContents);

    evidence.apiWorkerVersion.versionCaptureJson.sha256 = sha256("0");
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_api_worker_version_capture_digest_mismatch"
    );
    evidence.apiWorkerVersion.versionCaptureJson.sha256 = digest(apiCaptureContents);

    const wrongCaptureContents = JSON.stringify({
      schema: "digentra-cloudflare-worker-version-capture-v1",
      versionId: "00000000-0000-4000-8000-000000000099"
    });
    await fs.writeFile(capturePath, wrongCaptureContents);
    evidence.workerVersion.versionCaptureJson = {
      bytes: Buffer.byteLength(wrongCaptureContents),
      path: capturePath,
      sha256: digest(wrongCaptureContents)
    };
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_version_capture_version_mismatch"
    );

    const wrongApiCaptureContents = JSON.stringify({
      schema: "digentra-cloudflare-worker-version-capture-v1",
      versionId: "00000000-0000-4000-8000-000000000099"
    });
    await fs.writeFile(apiCapturePath, wrongApiCaptureContents);
    evidence.apiWorkerVersion.versionCaptureJson = {
      bytes: Buffer.byteLength(wrongApiCaptureContents),
      path: apiCapturePath,
      sha256: digest(wrongApiCaptureContents)
    };
    await expect(validateCloudflareProtectedDeploymentFileEvidence(evidence)).resolves.toContain(
      "cloudflare_deployment_api_worker_version_capture_version_mismatch"
    );

    await fs.rm(apiStatusPath, { force: true });
    await fs.rm(apiCapturePath, { force: true });
    await fs.rm(statusPath, { force: true });
    await fs.rm(capturePath, { force: true });
  });

  it("requires CI to expose a protected manual Cloudflare deployment evidence workflow", () => {
    const validWorkflow = `
on:
  workflow_dispatch:
    inputs:
      previous_api_worker_version_id:
        required: true
jobs:
  cloudflare-protected-deployment:
    environment: cloudflare-production
    permissions:
      contents: read
      deployments: read
    env:
      GH_TOKEN: \${{ github.token }}
      CLOUDFLARE_APPROVAL_MODEL: \${{ vars.CLOUDFLARE_APPROVAL_MODEL }}
      CLOUDFLARE_APPROVAL_EVIDENCE_PATH: work/cloudflare-production-approval-evidence.json
      CLOUDFLARE_APPROVAL_EVIDENCE_JSON: \${{ secrets.CLOUDFLARE_PRODUCTION_APPROVAL_EVIDENCE_JSON }}
      CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY: \${{ vars.CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY }}
      CLOUDFLARE_API_WORKER_NAME: digentra-classroom-api-production
      CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}
      CLOUDFLARE_PREVIOUS_API_WORKER_VERSION_ID: \${{ inputs.previous_api_worker_version_id }}
      CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH: work/cloudflare-protected-deployment-evidence.json
      CLOUDFLARE_ROUTE_HOST: \${{ vars.CLOUDFLARE_ROUTE_HOST }}
      CLOUDFLARE_ZONE_ID: \${{ vars.CLOUDFLARE_ZONE_ID }}
      ENTERPRISE_METRICS_ACCESS_TOKEN: \${{ secrets.ENTERPRISE_METRICS_ACCESS_TOKEN }}
      REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: "true"
      REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE: "true"
    steps:
      - run: npm run verify:cloudflare-deployment
      - run: npm run verify:cloudflare-api-worker
      - run: npm run verify:cloudflare-api-worker-domain-ownership:analyze
      - run: npm run verify:cloudflare-hyperdrive-live
      - name: Sync Cloudflare API Worker runtime secrets
        run: printf '%s' "$ENTERPRISE_METRICS_ACCESS_TOKEN" | WRANGLER_LOG=none npx wrangler@latest secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production
      - run: npm run verify:cloudflare-remote-resources:env
      - name: Download signed artifact evidence manifest
        uses: actions/download-artifact@v4
        with:
          name: enterprise-signed-artifact-reports
          path: work
      - run: npm run verify:enterprise-signed-artifacts
      - run: npm run verify:enterprise-production-config:env
      - name: Run protected production readiness gate
        run: node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release
      - run: npx wrangler@latest versions upload --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --dry-run --outdir work/cloudflare-api-worker-dry-run
      - run: npx wrangler@latest versions list --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --json > work/cloudflare-api-worker-versions-before.json
      - run: npx wrangler@latest versions upload --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --tag "$CLOUDFLARE_CHANGE_TICKET" --message "$CLOUDFLARE_CHANGE_TICKET protected api worker upload" --keep-vars --outdir work/cloudflare-api-worker-upload
      - run: npx wrangler@latest versions list --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --json > work/cloudflare-api-worker-versions-after.json
      - run: node scripts/deploy/resolve-cloudflare-worker-version-id.mjs --before=work/cloudflare-api-worker-versions-before.json --after=work/cloudflare-api-worker-versions-after.json --capture=work/cloudflare-api-worker-version-capture.json --github-env-name=CLOUDFLARE_API_WORKER_VERSION_ID
      - run: npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name "$CLOUDFLARE_WORKER_NAME" --dry-run --outdir work/cloudflare-worker-dry-run
      - run: npx wrangler@latest versions list --env production --name "$CLOUDFLARE_WORKER_NAME" --json > work/cloudflare-worker-versions-before.json
      - run: npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name "$CLOUDFLARE_WORKER_NAME" --tag "$CLOUDFLARE_CHANGE_TICKET" --message "$CLOUDFLARE_CHANGE_TICKET protected production upload" --keep-vars --outdir work/cloudflare-worker-upload
      - run: npx wrangler@latest versions list --env production --name "$CLOUDFLARE_WORKER_NAME" --json > work/cloudflare-worker-versions-after.json
      - name: Resolve uploaded Cloudflare Worker version id
        run: node scripts/deploy/resolve-cloudflare-worker-version-id.mjs
      - name: Materialize Cloudflare production approval evidence
        if: env.CLOUDFLARE_APPROVAL_MODEL == 'external_signed_approval'
        run: npm run cloudflare:approval-evidence:write
      - name: Run Cloudflare production approval gate
        run: npm run verify:cloudflare-approval-evidence:env
      - run: npx wrangler@latest versions deploy "$CLOUDFLARE_API_WORKER_VERSION_ID@100" --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --message "$CLOUDFLARE_CHANGE_TICKET protected api worker deploy" --yes
      - run: npx wrangler@latest deployments status --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --json
      - run: npx wrangler@latest versions deploy "$CLOUDFLARE_WORKER_VERSION_ID@100" --env production --name "$CLOUDFLARE_WORKER_NAME" --message "$CLOUDFLARE_CHANGE_TICKET protected production deploy" --yes
      - run: npm run deploy:cloudflare-api:dry-run
      - run: npx wrangler@latest deployments status --env production --name "$CLOUDFLARE_WORKER_NAME" --json
      - name: Download production database release evidence packet
        uses: actions/download-artifact@v4
        with:
          name: production-database-release-evidence
          path: work
      - run: node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs
      - run: npm run verify:cloudflare-protected-deployment:env
      - run: npm run cloudflare:live-edge:evidence:collect
      - run: npm run verify:cloudflare-live-edge-evidence:env
      - uses: actions/upload-artifact@v4
        with:
          name: cloudflare-protected-deployment-evidence
          path: |
            work/cloudflare-protected-deployment-report.json
            work/cloudflare-protected-deployment-evidence.json
            work/cloudflare-live-edge-evidence-report.json
            work/cloudflare-live-edge-evidence.json
            work/cloudflare-remote-resources-report.json
            work/cloudflare-api-worker-deployment-status.json
            work/cloudflare-api-worker-domain-ownership-report.json
            work/cloudflare-api-worker-dry-run
            work/cloudflare-api-worker-version-capture.json
            work/cloudflare-api-worker-versions-before.json
            work/cloudflare-api-worker-versions-after.json
            work/cloudflare-worker-dry-run
            work/cloudflare-worker-version-capture.json
            work/cloudflare-worker-versions-before.json
            work/cloudflare-worker-versions-after.json
`;

    expect(validateCloudflareProtectedDeploymentWorkflow(validWorkflow)).toEqual({
      missing: [],
      valid: true
    });
    expect(validateCloudflareProtectedDeploymentWorkflow("jobs: {}")).toMatchObject({
      valid: false
    });

    const missingSecretSync = validWorkflow.replace(
      "      - name: Sync Cloudflare API Worker runtime secrets\n        run: printf '%s' \"$ENTERPRISE_METRICS_ACCESS_TOKEN\" | WRANGLER_LOG=none npx wrangler@latest secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production\n",
      ""
    );

    expect(validateCloudflareProtectedDeploymentWorkflow(missingSecretSync)).toMatchObject({
      missing: expect.arrayContaining([
        "Sync Cloudflare API Worker runtime secrets",
        "cloudflare_worker_secret_sync_before_remote_resource_gate"
      ]),
      valid: false
    });

    const lateSecretSync = validWorkflow
      .replace(
        "      - name: Sync Cloudflare API Worker runtime secrets\n        run: printf '%s' \"$ENTERPRISE_METRICS_ACCESS_TOKEN\" | WRANGLER_LOG=none npx wrangler@latest secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production\n      - run: npm run verify:cloudflare-remote-resources:env",
        "      - run: npm run verify:cloudflare-remote-resources:env\n      - name: Sync Cloudflare API Worker runtime secrets\n        run: printf '%s' \"$ENTERPRISE_METRICS_ACCESS_TOKEN\" | WRANGLER_LOG=none npx wrangler@latest secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production"
      );

    expect(validateCloudflareProtectedDeploymentWorkflow(lateSecretSync)).toMatchObject({
      missing: expect.arrayContaining([
        "cloudflare_worker_secret_sync_before_remote_resource_gate"
      ]),
      valid: false
    });

    const lateApprovalGate = validWorkflow
      .replace(
        "      - name: Run Cloudflare production approval gate\n        run: npm run verify:cloudflare-approval-evidence:env\n      - run: npx wrangler@latest versions deploy \"$CLOUDFLARE_API_WORKER_VERSION_ID@100\" --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --message \"$CLOUDFLARE_CHANGE_TICKET protected api worker deploy\" --yes",
        "      - run: npx wrangler@latest versions deploy \"$CLOUDFLARE_API_WORKER_VERSION_ID@100\" --config wrangler.api.jsonc --env production --name \"$CLOUDFLARE_API_WORKER_NAME\" --message \"$CLOUDFLARE_CHANGE_TICKET protected api worker deploy\" --yes"
      )
      .replace(
        "      - run: npm run deploy:cloudflare-api:dry-run\n      - run: npx wrangler@latest deployments status --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json",
        "      - run: npm run deploy:cloudflare-api:dry-run\n      - name: Run Cloudflare production approval gate\n        run: npm run verify:cloudflare-approval-evidence:env\n      - run: npx wrangler@latest deployments status --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json"
      );

    expect(validateCloudflareProtectedDeploymentWorkflow(lateApprovalGate)).toMatchObject({
      missing: expect.arrayContaining(["cloudflare_approval_gate_before_worker_deploy"]),
      valid: false
    });
  });
});
