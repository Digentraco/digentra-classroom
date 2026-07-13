import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cloudflareApiWorkerOwnershipPrerequisiteDigest } from "../../scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs";
import {
  enterpriseSignedArtifactsRequired,
  validateSignedArtifactEvidenceManifestWithLocalIntegrity as validateSignedArtifactEvidenceManifestWithRealLocalIntegrity,
  validateSignedArtifactEvidenceManifest,
  validateSignedArtifactProtectedReleaseWorkflow,
  validateSignedArtifactWorkflow
} from "../../scripts/verify/enterprise-signed-artifacts-contract.mjs";

const now = "2026-06-20T12:00:00.000Z";
const artifactKinds = [
  "cloudflare_api_worker",
  "web_bundle",
  "cloudflare_worker",
  "mobile_ios",
  "mobile_android",
  "database_migration_bundle"
];
const hexChars = ["a", "b", "c", "d", "e", "f"];
const tempRoots: string[] = [];
let currentWorkerPrerequisiteDigest: string;
const ownershipDomainIds = Array.from(
  { length: 26 },
  (_value, index) => `domain_${String(index + 1).padStart(2, "0")}`
);

function fixtureOwnershipAnalysis() {
  const inventories = {
    aggregateClosureEdges: [],
    currentDependencyDebtEdges: [],
    currentDependencyEdges: [],
    effectiveRoutes: [{ method: "GET", path: "/health" }],
    forwardDependencyPortEdges: [],
    forwardPortContracts: [],
    integrationTests: [{ title: "health" }],
    openApiOperations: [],
    registrars: [],
    runtimeEdges: [],
    runtimeSources: [{ path: "cloudflare/api-worker.ts" }],
    sideEffectOperations: [],
    sliceLedger: [],
    sqlDeclarations: [],
    topLevelTargetSplits: [],
    topLevelStatements: [],
    verifierChecks: [{ name: "cloudflare-api-worker-behavior-tests" }]
  };
  return {
    computedDigests: Object.fromEntries(
      Array.from({ length: 20 }, (_value, index) => [
        `digest_${String(index + 1).padStart(2, "0")}`,
        ((index % 6) + 10).toString(16).repeat(64)
      ])
    ),
    evidence: {
      domains: ownershipDomainIds.length,
      effectiveRoutes: inventories.effectiveRoutes.length,
      integrationTests: inventories.integrationTests.length,
      overlapping: 0,
      runtimeSources: inventories.runtimeSources.length,
      unowned: 0,
      verifierChecks: inventories.verifierChecks.length
    },
    inventories,
    perDomain: Object.fromEntries(
      ownershipDomainIds.map((id) => [id, { effectiveRoutes: 0 }])
    ),
    valid: true,
    violations: []
  };
}

async function validateSignedArtifactEvidenceManifestWithLocalIntegrity(
  manifest: unknown,
  options: Record<string, unknown>
) {
  return validateSignedArtifactEvidenceManifestWithRealLocalIntegrity(
    manifest,
    {
      domainOwnershipReanalyzer: async () => fixtureOwnershipAnalysis(),
      ...options
    }
  );
}

beforeAll(async () => {
  currentWorkerPrerequisiteDigest =
    await cloudflareApiWorkerOwnershipPrerequisiteDigest(process.cwd());
});

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, {
    force: true,
    recursive: true
  })));
});

function sha256(char: string) {
  return `sha256:${char.repeat(64)}`;
}

function contentDigest(contents: string) {
  return {
    byteSize: Buffer.byteLength(contents),
    sha256: `sha256:${createHash("sha256").update(contents).digest("hex")}`
  };
}

async function writeFixtureFile(rootDir: string, relativePath: string, contents: string) {
  const resolved = path.join(rootDir, relativePath);

  await mkdir(path.dirname(resolved), { recursive: true });
  await writeFile(resolved, contents, "utf8");

  return contentDigest(contents);
}

function signerWorkflowForRepository(repository: string) {
  return `github.com/${repository}/.github/workflows/enterprise-readiness.yml`;
}

function verificationCommandForArtifact(
  artifactUri: string,
  repository: string,
  verificationResultPath: string
) {
  return [
    "gh attestation verify",
    artifactUri,
    `--repo ${repository}`,
    "--cert-oidc-issuer https://token.actions.githubusercontent.com",
    "--predicate-type https://slsa.dev/provenance/v1",
    `--signer-workflow ${signerWorkflowForRepository(repository)}`,
    `--format=json > ${verificationResultPath}`
  ].join(" ");
}

function validSignedArtifactEvidence() {
  const ci = {
    provider: "github_actions",
    repository: "digentra/classroom",
    runAttempt: "1",
    runId: "123456789",
    workflow: "Enterprise Readiness"
  };

  return {
    approval: {
      approvedAt: "2026-06-20T10:20:00.000Z",
      approvedBy: "release-owner@digentra.example",
      changeTicket: "CHG-2042",
      rollbackPlan: "work/release/rollback-plan.json"
    },
    artifacts: artifactKinds.map((kind, index) => {
      const digest = sha256(hexChars[index]);
      const verificationResultPath = `work/attestations/${kind}.verification.json`;
      const artifactUri =
        kind === "cloudflare_worker"
          ? `oci://registry.example.com/digentra/${kind}@${digest}`
          : `work/deployment-artifacts/${kind}.zip`;

      return {
        artifactUri,
        attestation: {
          action: "actions/attest@v4",
          bundlePath: `work/attestations/${kind}.intoto.jsonl`,
          issuer: "https://token.actions.githubusercontent.com",
          predicateType: "https://slsa.dev/provenance/v1",
          signerWorkflow: signerWorkflowForRepository(ci.repository),
          sourceRepository: ci.repository,
          subjectDigest: digest,
          type: "github_artifact_attestation",
          verificationCommand: verificationCommandForArtifact(
            artifactUri,
            ci.repository,
            verificationResultPath
          ),
          verificationResultPath,
          verified: true,
          verifiedAt: "2026-06-20T10:35:00.000Z",
          workflow: ci.workflow
        },
        buildCommand: `npm run build:${kind}`,
        byteSize: 1024 + index,
        id: `artifact_${kind}`,
        kind,
        ...(kind === "cloudflare_api_worker"
          ? {
              securityEvidence: {
                apiWorkerContractReportPath: "work/cloudflare-api-worker-contract-report.json",
                apiWorkerDomainOwnershipReportPath:
                  "work/cloudflare-api-worker-domain-ownership-report.json",
                apiWorkerDryRunBundlePath: "work/cloudflare-api-worker-dry-run",
                apiWorkerDryRunLogPath: "work/cloudflare-api-worker-dry-run.log",
                hyperdriveLiveReportPath: "work/cloudflare-hyperdrive-live-report.json"
              }
            }
          : {}),
        sha256: digest
      };
    }),
    attestationPolicy: {
      action: "actions/attest@v4",
      permissions: ["contents: read", "id-token: write", "attestations: write"]
    },
    ci,
    expiresAt: "2026-06-27T10:30:00.000Z",
    generatedAt: "2026-06-20T10:30:00.000Z",
    gitCommitSha: "1".repeat(40),
    releaseId: "release_2026_06_20_enterprise",
    schema: "digentra-signed-deployment-artifacts-v1",
    sourceReports: [
      "work/enterprise-production-readiness-report.json",
      "work/enterprise-secops-provenance-report.json",
      "work/enterprise-sast-sarif-report.json",
      "work/enterprise-continuity-ledger-report.json"
    ]
  };
}

function verificationResultForArtifact(
  manifest: ReturnType<typeof validSignedArtifactEvidence>,
  artifact: ReturnType<typeof validSignedArtifactEvidence>["artifacts"][number],
  digest = artifact.sha256
) {
  return JSON.stringify([
    {
      verificationResult: {
        signature: {
          certificate: {
            sourceRepository: manifest.ci.repository,
            subjectAlternativeName: artifact.attestation.signerWorkflow
          }
        },
        statement: {
          predicateType: artifact.attestation.predicateType,
          subject: [
            {
              digest: {
                sha256: digest.replace("sha256:", "")
              },
              name: artifact.artifactUri
            }
          ]
        },
        verifiedTimestamps: [
          {
            source: "sigstore-transparency-log",
            timestamp: artifact.attestation.verifiedAt
          }
        ]
      }
    }
  ], null, 2);
}

async function writeLocalSignedArtifactFixture(
  rootDir: string,
  manifest: ReturnType<typeof validSignedArtifactEvidence>
) {
  for (const artifact of manifest.artifacts) {
    const artifactUri = `work/deployment-artifacts/${artifact.kind}.zip`;
    const digest = await writeFixtureFile(
      rootDir,
      artifactUri,
      `artifact:${artifact.kind}`
    );

    artifact.artifactUri = artifactUri;
    artifact.byteSize = digest.byteSize;
    artifact.sha256 = digest.sha256;
    artifact.attestation.bundlePath = `work/attestations/${artifact.kind}.intoto.jsonl`;
    artifact.attestation.subjectDigest = digest.sha256;
    artifact.attestation.verificationCommand = verificationCommandForArtifact(
      artifactUri,
      manifest.ci.repository,
      artifact.attestation.verificationResultPath
    );

    await writeFixtureFile(
      rootDir,
      artifact.attestation.bundlePath,
      `attestation:${artifact.kind}`
    );
    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      verificationResultForArtifact(manifest, artifact)
    );

    if (artifact.kind === "cloudflare_api_worker") {
      await writeCloudflareApiWorkerSecurityEvidenceFixture(rootDir);
    }
  }
}

async function writeCloudflareApiWorkerSecurityEvidenceFixture(
  rootDir: string,
  options: {
    ownershipInputsStable?: boolean;
    ownershipPrerequisiteDigest?: string;
    workerPrerequisiteDigest?: string;
  } = {}
) {
  const workerPrerequisiteDigest =
    options.workerPrerequisiteDigest ?? currentWorkerPrerequisiteDigest;
  const ownershipPrerequisiteDigest =
    options.ownershipPrerequisiteDigest ?? workerPrerequisiteDigest;
  const ownershipAnalysis = fixtureOwnershipAnalysis();
  await writeFixtureFile(
    rootDir,
    "work/cloudflare-api-worker-contract-report.json",
    JSON.stringify({
      checks: [
        {
          name: "cloudflare-api-worker-route-inventory",
          status: "passed"
        },
        {
          name: "cloudflare-api-package-scripts",
          status: "passed"
        },
        {
          details: {
            assertionEvidence: {
              digest: "a".repeat(64),
              files: [{ path: "cloudflare/api-worker.test.ts", titleSha256: ["b".repeat(64)] }],
              schema: "digentra-cloudflare-api-worker-passed-assertions-v1",
              total: 1
            },
            requestTrace: {
              traceChannel: "hmac-sha256-v1",
              valid: true
            }
          },
          name: "cloudflare-api-worker-behavior-tests",
          status: "passed"
        }
      ],
      ok: true,
      ownershipInputsStable: true,
      ownershipPrerequisiteDigest: workerPrerequisiteDigest,
      ownershipPrerequisiteDigestAfter: workerPrerequisiteDigest,
      ownershipPrerequisiteDigestBefore: workerPrerequisiteDigest,
      summary: {
        failed: 0,
        passed: 3,
        total: 3
      }
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/cloudflare-api-worker-domain-ownership-report.json",
    JSON.stringify({
      computedDigests: ownershipAnalysis.computedDigests,
      evidence: ownershipAnalysis.evidence,
      inventories: ownershipAnalysis.inventories,
      ok: true,
      ownershipInputsStable: options.ownershipInputsStable ?? true,
      ownershipPrerequisiteDigest,
      ownershipPrerequisiteDigestAfter: ownershipPrerequisiteDigest,
      ownershipPrerequisiteDigestBefore: ownershipPrerequisiteDigest,
      perDomain: ownershipAnalysis.perDomain,
      reportPath: "work/cloudflare-api-worker-domain-ownership-report.json",
      schema: "digentra-cloudflare-api-worker-domain-ownership-v1",
      violations: []
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/cloudflare-hyperdrive-live-report.json",
    JSON.stringify({
      checks: [
        {
          name: "cloudflare-hyperdrive-live-config",
          status: "passed"
        }
      ],
      ok: true,
      summary: {
        failed: 0,
        passed: 1,
        total: 1
      }
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/cloudflare-api-worker-dry-run.log",
    "wrangler cloudflare api worker dry-run completed"
  );
  await writeFixtureFile(
    rootDir,
    "work/cloudflare-api-worker-dry-run/index.js",
    "export default { fetch() { return new Response('ok'); } };"
  );
}

describe("enterprise signed deployment artifact contract", () => {
  it("accepts owner-approved GitHub-attested deployment artifact evidence", () => {
    const validation = validateSignedArtifactEvidenceManifest(
      validSignedArtifactEvidence(),
      { now }
    );

    expect(validation).toMatchObject({
      secretFindings: [],
      valid: true,
      violations: []
    });
    expect(validation.artifactKinds).toEqual(artifactKinds);
  });

  it("verifies local artifact bytes and attestation bundle files before accepting manifest evidence", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();

    await writeLocalSignedArtifactFixture(rootDir, manifest);

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(true);
    expect(validation.localArtifactIntegrity.violations).toEqual([]);
    expect(
      validation.localArtifactIntegrity.checks.every((check: { status: string }) =>
        check.status === "passed"
      )
    ).toBe(true);

    await writeFixtureFile(rootDir, manifest.artifacts[1].artifactUri, "tampered-web");
    await rm(path.join(rootDir, manifest.artifacts[2].attestation.bundlePath));

    const invalid = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(invalid.valid).toBe(false);
    expect(invalid.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_attestation_bundle_missing",
        "signed_artifact_local_artifact_byte_size_mismatch",
        "signed_artifact_local_artifact_sha256_mismatch"
      ])
    );
  });

  it("rejects self-asserted attestation booleans without verifier output", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    await rm(path.join(rootDir, manifest.artifacts[0].attestation.verificationResultPath));

    const missingVerifierOutput =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(missingVerifierOutput.valid).toBe(false);
    expect(missingVerifierOutput.violations).toContain(
      "signed_artifact_attestation_verification_result_missing"
    );

    await writeFixtureFile(
      rootDir,
      manifest.artifacts[0].attestation.verificationResultPath,
      verificationResultForArtifact(manifest, manifest.artifacts[0], sha256("0"))
    );

    const mismatchedVerifierOutput =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(mismatchedVerifierOutput.valid).toBe(false);
    expect(mismatchedVerifierOutput.violations).toContain(
      "signed_artifact_attestation_verification_subject_digest_mismatch"
    );
  });

  it("requires Cloudflare API Worker artifacts to carry the canonical ownership report", () => {
    const manifest = validSignedArtifactEvidence();
    const apiArtifact = manifest.artifacts.find((artifact) =>
      artifact.kind === "cloudflare_api_worker"
    );

    delete (apiArtifact?.securityEvidence as Record<string, unknown>)
      .apiWorkerDomainOwnershipReportPath;

    const validation = validateSignedArtifactEvidenceManifest(
      manifest,
      { now }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_security_evidence_required"
    );
  });

  it("rejects ownership evidence from a different Worker prerequisite snapshot", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    await writeCloudflareApiWorkerSecurityEvidenceFixture(rootDir, {
      ownershipPrerequisiteDigest: "b".repeat(64),
      workerPrerequisiteDigest: "a".repeat(64)
    });

    const validation =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_ownership_prerequisite_mismatch"
    );
  });

  it("rejects paired ownership reports from a stale source snapshot", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    await writeCloudflareApiWorkerSecurityEvidenceFixture(rootDir, {
      ownershipPrerequisiteDigest: "d".repeat(64),
      workerPrerequisiteDigest: "d".repeat(64)
    });

    const validation =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_current_source_mismatch"
    );
  });

  it("fails closed when the current Worker source snapshot is unavailable", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    const validation =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        {
          now,
          rootDir,
          sourceRootDir: path.join(rootDir, "missing-source-root")
        }
      );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_current_source_unavailable"
    );
  });

  it("rejects ownership evidence that changed during analysis", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    await writeCloudflareApiWorkerSecurityEvidenceFixture(rootDir, {
      ownershipInputsStable: false
    });

    const validation =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_domain_ownership_report_invalid"
    );
  });

  it("rejects minimal Worker and ownership reports that copy only the current digest", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    await writeFixtureFile(
      rootDir,
      "work/cloudflare-api-worker-contract-report.json",
      JSON.stringify({
        checks: [
          { name: "cloudflare-api-worker-route-inventory", status: "passed" }
        ],
        ok: true,
        ownershipInputsStable: true,
        ownershipPrerequisiteDigest: currentWorkerPrerequisiteDigest,
        ownershipPrerequisiteDigestAfter: currentWorkerPrerequisiteDigest,
        ownershipPrerequisiteDigestBefore: currentWorkerPrerequisiteDigest,
        summary: { failed: 0, passed: 1, total: 1 }
      })
    );
    await writeFixtureFile(
      rootDir,
      "work/cloudflare-api-worker-domain-ownership-report.json",
      JSON.stringify({
        evidence: { domains: 26, overlapping: 0, unowned: 0 },
        ok: true,
        ownershipInputsStable: true,
        ownershipPrerequisiteDigest: currentWorkerPrerequisiteDigest,
        ownershipPrerequisiteDigestAfter: currentWorkerPrerequisiteDigest,
        ownershipPrerequisiteDigestBefore: currentWorkerPrerequisiteDigest,
        schema: "digentra-cloudflare-api-worker-domain-ownership-v1",
        violations: []
      })
    );

    const validation =
      await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
        manifest,
        { now, rootDir }
      );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_cloudflare_api_worker_contract_report_invalid",
        "signed_artifact_cloudflare_api_worker_domain_ownership_report_invalid"
      ])
    );
  });

  it("rejects Cloudflare API Worker signed artifact evidence when dry-run proof is absent or skipped", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    await writeFixtureFile(
      rootDir,
      "work/cloudflare-api-worker-dry-run.log",
      "cloudflare api worker deploy skipped"
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_dry_run_log_invalid"
    );
  });

  it("rejects Cloudflare API Worker signed artifact evidence when the dry-run bundle is missing", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    await rm(path.join(rootDir, "work/cloudflare-api-worker-dry-run"), {
      force: true,
      recursive: true
    });

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_cloudflare_api_worker_dry_run_bundle_missing"
    );
  });

  it("rejects verifier commands that do not write to the pinned verifier output path", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    manifest.artifacts[0].attestation.verificationCommand = verificationCommandForArtifact(
      manifest.artifacts[0].artifactUri,
      manifest.ci.repository,
      "work/attestations/cloudflare_api_worker.unreviewed-verifier-output.json"
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_result_path_mismatch"
    );
  });

  it("rejects verifier output whose subject name does not match the artifact URI", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    await writeFixtureFile(
      rootDir,
      manifest.artifacts[0].attestation.verificationResultPath,
      verificationResultForArtifact(manifest, {
        ...manifest.artifacts[0],
        artifactUri: "work/deployment-artifacts/web_bundle.zip"
      })
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_subject_name_mismatch"
    );
  });

  it("rejects verifier output that stitches digest and subject name across different entries", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const digestOnlyEntry = JSON.parse(verificationResultForArtifact(manifest, {
      ...artifact,
      artifactUri: "work/deployment-artifacts/web_bundle.zip"
    }));
    const nameOnlyEntry = JSON.parse(verificationResultForArtifact(manifest, artifact, sha256("0")));

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify([...digestOnlyEntry, ...nameOnlyEntry], null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_subject_identity_mismatch"
    );
  });

  it("rejects verifier certificates whose repository and workflow are only substring matches", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const verifierOutput = JSON.parse(verificationResultForArtifact(manifest, artifact));
    const certificate = verifierOutput[0].verificationResult.signature.certificate;

    certificate.sourceRepository = `evil/${manifest.ci.repository}-fork`;
    certificate.subjectAlternativeName = `${artifact.attestation.signerWorkflow}/untrusted`;

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify(verifierOutput, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_attestation_verification_certificate_repository_mismatch",
        "signed_artifact_attestation_verification_certificate_workflow_mismatch"
      ])
    );
  });

  it("rejects verifier certificates that place repository and workflow matches in untrusted fields", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const verifierOutput = JSON.parse(verificationResultForArtifact(manifest, artifact));
    const certificate = verifierOutput[0].verificationResult.signature.certificate;

    certificate.sourceRepository = "evil/digentra-classroom";
    certificate.subjectAlternativeName = "github.com/evil/classroom/.github/workflows/release.yml";
    certificate.untrustedMetadata = {
      repositoryEvidence: manifest.ci.repository,
      workflowEvidence: artifact.attestation.signerWorkflow
    };

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify(verifierOutput, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_attestation_verification_certificate_repository_mismatch",
        "signed_artifact_attestation_verification_certificate_workflow_mismatch"
      ])
    );
  });

  it("rejects verifier certificates that hide repository and workflow matches inside nested claim values", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const verifierOutput = JSON.parse(verificationResultForArtifact(manifest, artifact));
    const certificate = verifierOutput[0].verificationResult.signature.certificate;

    certificate.sourceRepository = { nestedEvidence: manifest.ci.repository };
    certificate.subjectAlternativeName = {
      nestedEvidence: artifact.attestation.signerWorkflow
    };

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify(verifierOutput, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_attestation_verification_certificate_repository_mismatch",
        "signed_artifact_attestation_verification_certificate_workflow_mismatch"
      ])
    );
  });

  it("rejects verifier output that stitches subject identity and certificate trust across entries", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const trustedSubjectEntry = JSON.parse(verificationResultForArtifact(manifest, artifact));
    const certificate = trustedSubjectEntry[0].verificationResult.signature.certificate;
    const trustedCertificateEntry = JSON.parse(
      verificationResultForArtifact(manifest, artifact, sha256("0"))
    );

    certificate.sourceRepository = "evil/digentra-classroom";
    certificate.subjectAlternativeName = "github.com/evil/classroom/.github/workflows/release.yml";

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify([...trustedSubjectEntry, ...trustedCertificateEntry], null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_entry_mismatch"
    );
  });

  it("rejects verifier output whose transparency timestamp is malformed or in the future", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const verifierOutput = JSON.parse(verificationResultForArtifact(manifest, artifact));

    verifierOutput[0].verificationResult.verifiedTimestamps = [
      {
        source: "sigstore-transparency-log",
        timestamp: "2099-06-20T10:35:00.000Z"
      },
      {
        source: "sigstore-transparency-log",
        timestamp: "not-a-date"
      }
    ];

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify(verifierOutput, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_timestamp_invalid"
    );
  });

  it("rejects verifier timestamps that are not backed by a trusted transparency source", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const verifierOutput = JSON.parse(verificationResultForArtifact(manifest, artifact));

    verifierOutput[0].verificationResult.verifiedTimestamps = [
      {
        source: "internal-build-log",
        timestamp: artifact.attestation.verifiedAt
      }
    ];

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify(verifierOutput, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_timestamp_source_untrusted"
    );
  });

  it("rejects verifier output that stitches timestamp value and source trust across entries", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);
    const artifact = manifest.artifacts[0];
    const trustedSourceEntry = JSON.parse(verificationResultForArtifact(manifest, artifact));
    const validTimestampEntry = JSON.parse(verificationResultForArtifact(manifest, artifact));

    trustedSourceEntry[0].verificationResult.verifiedTimestamps = [
      {
        source: "sigstore-transparency-log",
        timestamp: "not-a-date"
      }
    ];
    validTimestampEntry[0].verificationResult.verifiedTimestamps = [
      {
        source: "internal-build-log",
        timestamp: artifact.attestation.verifiedAt
      }
    ];

    await writeFixtureFile(
      rootDir,
      artifact.attestation.verificationResultPath,
      JSON.stringify([...trustedSourceEntry, ...validTimestampEntry], null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_attestation_verification_timestamp_entry_mismatch"
    );
  });

  it("rejects artifacts whose URI target does not match the declared artifact kind", () => {
    const invalid = validSignedArtifactEvidence();
    const cloudflare = invalid.artifacts.find((artifact) => artifact.kind === "cloudflare_worker");
    const mobileIos = invalid.artifacts.find((artifact) => artifact.kind === "mobile_ios");

    if (!cloudflare || !mobileIos) {
      throw new Error("Expected fixture artifacts to include Cloudflare and iOS mobile entries.");
    }

    cloudflare.artifactUri = `oci://registry.example.com/digentra/web_bundle@${cloudflare.sha256}`;
    mobileIos.artifactUri = "work/deployment-artifacts/mobile-store-build.zip";
    cloudflare.attestation.verificationCommand = verificationCommandForArtifact(
      cloudflare.artifactUri,
      invalid.ci.repository,
      cloudflare.attestation.verificationResultPath
    );
    mobileIos.attestation.verificationCommand = verificationCommandForArtifact(
      mobileIos.artifactUri,
      invalid.ci.repository,
      mobileIos.attestation.verificationResultPath
    );

    const validation = validateSignedArtifactEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_uri_kind_mismatch"
      ])
    );
  });

  it("requires signed artifact evidence for production release surfaces", () => {
    expect(
      enterpriseSignedArtifactsRequired({
        APP_ENV: "production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      enterpriseSignedArtifactsRequired({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      enterpriseSignedArtifactsRequired({
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      enterpriseSignedArtifactsRequired({
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(false);
  });

  it("rejects missing artifact kinds, unverified attestations, stale evidence, and secret material", () => {
    const invalid = JSON.parse(JSON.stringify(validSignedArtifactEvidence()));
    invalid.generatedAt = "2026-06-17T10:30:00.000Z";
    invalid.expiresAt = "2026-07-15T10:30:00.000Z";
    invalid.metadata = {
      DATABASE_URL: "postgres://" + "user:pass@example.internal/prod"
    };
    invalid.artifacts = invalid.artifacts.slice(0, -1);
    invalid.artifacts[0].attestation.verified = false;
    invalid.artifacts[1].attestation.subjectDigest = sha256("0");
    invalid.artifacts[2].artifactUri =
      `oci://registry.example.com/digentra/${invalid.artifacts[2].kind}@${sha256("0")}`;

    const validation = validateSignedArtifactEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "signed_artifact_attestation_digest_mismatch",
        "signed_artifact_attestation_must_be_verified",
        "signed_artifact_evidence_must_not_contain_secret_material",
        "signed_artifact_evidence_stale",
        "signed_artifact_evidence_validity_window_too_long",
        "signed_artifact_oci_digest_mismatch",
        "signed_artifact_required_artifacts_missing"
      ])
    );
  });

  it("requires CI to attest the signed artifact report with GitHub OIDC permissions", () => {
    const validWorkflow = `
jobs:
  signed-artifacts:
    timeout-minutes: 60
    permissions:
      contents: read
      id-token: write
      attestations: write
    steps:
      - run: npm run verify:cloudflare-api-worker
      - run: npm run verify:cloudflare-api-worker-domain-ownership:analyze
      - run: npm run verify:cloudflare-hyperdrive-live
      - run: npm run deploy:cloudflare-api:dry-run
      - run: npm run verify:enterprise-signed-artifacts
      - uses: actions/attest@v4
        with:
          subject-path: work/enterprise-signed-artifacts-report.json
      - run: |
          gh attestation verify work/enterprise-signed-artifacts-report.json \\
            --repo "$GITHUB_REPOSITORY" \\
            --cert-oidc-issuer https://token.actions.githubusercontent.com \\
            --predicate-type https://slsa.dev/provenance/v1 \\
            --signer-workflow "github.com/$GITHUB_REPOSITORY/.github/workflows/enterprise-readiness.yml" \\
            --format=json > work/enterprise-signed-artifacts-report-attestation.json
      - uses: actions/upload-artifact@v4
        with:
          name: enterprise-signed-artifact-reports
          path: |
            work/enterprise-signed-artifacts-report.json
            work/enterprise-signed-artifacts-report-attestation.json
            work/cloudflare-api-worker-contract-report.json
            work/cloudflare-api-worker-domain-ownership-report.json
            work/cloudflare-hyperdrive-live-report.json
            work/cloudflare-api-worker-dry-run
            work/cloudflare-api-worker-dry-run.log
`;

    expect(validateSignedArtifactWorkflow(validWorkflow)).toEqual({
      missing: [],
      valid: true
    });
    expect(
      validateSignedArtifactWorkflow(
        validWorkflow.replace("timeout-minutes: 60", "timeout-minutes: 10")
      )
    ).toMatchObject({
      missing: expect.arrayContaining([
        "signed_artifacts_job_timeout_minutes_minimum_60"
      ]),
      valid: false
    });
    expect(
      validateSignedArtifactWorkflow(
        validWorkflow.replace(
          "timeout-minutes: 60",
          "timeout-minutes: 60\n    timeout-minutes: 120"
        )
      )
    ).toMatchObject({
      missing: expect.arrayContaining([
        "signed_artifacts_job_timeout_minutes_minimum_60"
      ]),
      valid: false
    });
    expect(
      validateSignedArtifactWorkflow(`
permissions:
  contents: read
  id-token: write
  attestations: write
jobs:
  signed-artifacts:
    steps:
      - run: npm run verify:enterprise-signed-artifacts
      - uses: actions/attest@v4
        with:
          subject-path: work/enterprise-signed-artifacts-report.json
      - uses: actions/upload-artifact@v4
        with:
          name: enterprise-signed-artifact-reports
          path: work/enterprise-signed-artifacts-report.json
`)
    ).toMatchObject({
      missing: expect.arrayContaining([
        "gh attestation verify work/enterprise-signed-artifacts-report.json",
        "--cert-oidc-issuer https://token.actions.githubusercontent.com",
        "--predicate-type https://slsa.dev/provenance/v1",
        "work/enterprise-signed-artifacts-report-attestation.json"
      ]),
      valid: false
    });
    expect(validateSignedArtifactWorkflow("jobs: {}")).toMatchObject({
      valid: false
    });
  });

  it("requires protected production release jobs to validate signed artifact evidence before release claims", () => {
    const validWorkflow = `
jobs:
  cloudflare-protected-deployment:
    timeout-minutes: 120
    env:
      ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: work/enterprise-signed-artifacts-evidence.json
      REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"
    steps:
      - name: Validate Cloudflare API Worker production contract
        run: npm run verify:cloudflare-api-worker
      - name: Validate Cloudflare API Worker production domain ownership contract
        run: npm run verify:cloudflare-api-worker-domain-ownership:analyze
      - name: Verify Cloudflare Hyperdrive production config
        run: npm run verify:cloudflare-hyperdrive-live
      - name: Run Cloudflare API Worker production dry-run
        run: npm run deploy:cloudflare-api:dry-run
      - name: Download signed artifact evidence manifest
        uses: actions/download-artifact@v4
        with:
          name: enterprise-signed-artifact-reports
          path: work
      - name: Run enterprise signed artifact gate with production evidence
        run: npm run verify:enterprise-signed-artifacts
      - name: Run enterprise unit regression suite
        run: npm run test:unit
      - name: Run enterprise smoke evidence
        run: npm run smoke:enterprise
      - name: Run protected production readiness gate
        run: node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release
      - name: Build Cloudflare protected deployment evidence
        run: node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs
`;

    expect(validateSignedArtifactProtectedReleaseWorkflow(validWorkflow)).toEqual({
      missing: [],
      orderViolations: [],
      valid: true
    });
    expect(
      validateSignedArtifactProtectedReleaseWorkflow(
        validWorkflow.replace("timeout-minutes: 120", "timeout-minutes: 20")
      )
    ).toMatchObject({
      missing: expect.arrayContaining([
        "protected_release_job_timeout_minutes_minimum_120"
      ]),
      valid: false
    });
    expect(
      validateSignedArtifactProtectedReleaseWorkflow(
        validWorkflow.replace(
          "timeout-minutes: 120",
          "timeout-minutes: 120\n    timeout-minutes: 180"
        )
      )
    ).toMatchObject({
      missing: expect.arrayContaining([
        "protected_release_job_timeout_minutes_minimum_120"
      ]),
      valid: false
    });
    expect(
      validateSignedArtifactProtectedReleaseWorkflow(
        `${validWorkflow.replace(
          'REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"',
          'REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "false"'
        )}
  unrelated-job:
    env:
      REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"
`
      )
    ).toMatchObject({
      missing: expect.arrayContaining([
        'REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"'
      ]),
      valid: false
    });
    expect(
      validateSignedArtifactProtectedReleaseWorkflow(`
jobs:
  cloudflare-protected-deployment:
    env:
      ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: work/enterprise-signed-artifacts-evidence.json
    steps:
      - name: Run protected production readiness gate
        run: npm run verify:enterprise
      - name: Build Cloudflare protected deployment evidence
        run: node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs
`)
    ).toMatchObject({
      missing: expect.arrayContaining([
        "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: \"true\"",
        "Download signed artifact evidence manifest",
        "protected_release_signed_artifact_evidence_download_step",
        "Run enterprise signed artifact gate with production evidence",
        "protected_release_signed_artifact_gate_run_command",
        "Run enterprise unit regression suite",
        "npm run test:unit",
        "Run enterprise smoke evidence",
        "npm run smoke:enterprise",
        "node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release",
        "protected_release_gate_must_run_production_release_command"
      ]),
      orderViolations: expect.arrayContaining([
        "signed_artifact_evidence_must_be_downloaded_before_gate",
        "signed_artifact_gate_must_run_before_unit_gate",
        "unit_gate_must_run_before_smoke_gate",
        "smoke_gate_must_run_before_release_gate",
        "signed_artifact_gate_must_run_before_cloudflare_evidence_claim"
      ]),
      valid: false
    });
  });
});
