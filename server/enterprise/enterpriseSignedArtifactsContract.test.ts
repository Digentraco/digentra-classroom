import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  enterpriseSignedArtifactsRequired,
  validateSignedArtifactEvidenceManifestWithLocalIntegrity,
  validateSignedArtifactEvidenceManifest,
  validateSignedArtifactProtectedReleaseWorkflow,
  validateSignedArtifactWorkflow
} from "../../scripts/verify/enterprise-signed-artifacts-contract.mjs";

const now = "2026-06-20T12:00:00.000Z";
const artifactKinds = [
  "api_server",
  "web_bundle",
  "cloudflare_worker",
  "mobile_ios",
  "mobile_android",
  "database_migration_bundle"
];
const hexChars = ["a", "b", "c", "d", "e", "f"];
const tempRoots: string[] = [];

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
        ...(kind === "api_server"
          ? {
              securityEvidence: {
                imagePolicyPath: "work/deployment-artifacts/api_server.image-policy.json",
                nodeArtifactReportPath: "work/enterprise-node-api-artifact-report.json",
                sbomPath: "work/deployment-artifacts/api_server.sbom.json",
                vulnerabilityScanPath:
                  "work/deployment-artifacts/api_server.vulnerability-scan.json"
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

    if (artifact.kind === "api_server") {
      await writeApiServerSecurityEvidenceFixture(rootDir);
    }
  }
}

async function writeApiServerSecurityEvidenceFixture(rootDir: string) {
  await writeFixtureFile(
    rootDir,
    "work/deployment-artifacts/api_server.sbom.json",
    JSON.stringify({
      artifactKind: "api_server",
      lockfile: {
        path: "package-lock.json",
        sha256: sha256("a")
      },
      missingRequiredRuntimeDependencies: [],
      productionComponentCount: 42,
      schema: "digentra-node-api-sbom-v1"
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/deployment-artifacts/api_server.image-policy.json",
    JSON.stringify({
      dockerfilePath: "Dockerfile.api",
      ok: true,
      schema: "digentra-node-api-image-policy-v1",
      violations: []
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/deployment-artifacts/api_server.vulnerability-scan.json",
    JSON.stringify({
      ok: true,
      scanner: "trivy",
      schema: "digentra-node-api-vulnerability-scan-v1",
      summary: {
        critical: 0,
        high: 0,
        scanner: "trivy",
        total: 0
      }
    }, null, 2)
  );
  await writeFixtureFile(
    rootDir,
    "work/enterprise-node-api-artifact-report.json",
    JSON.stringify({
      artifacts: {
        apiImagePolicyPath: "work/deployment-artifacts/api_server.image-policy.json",
        apiSbomPath: "work/deployment-artifacts/api_server.sbom.json",
        apiVulnerabilityScanPath:
          "work/deployment-artifacts/api_server.vulnerability-scan.json"
      },
      ok: true
    }, null, 2)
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

  it("requires API server artifacts to carry SBOM, image policy, scanner, and runtime report evidence", () => {
    const manifest = validSignedArtifactEvidence();
    const apiArtifact = manifest.artifacts.find((artifact) => artifact.kind === "api_server");

    delete (apiArtifact?.securityEvidence as Record<string, unknown>).vulnerabilityScanPath;

    const validation = validateSignedArtifactEvidenceManifest(
      manifest,
      { now }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_api_server_security_evidence_required"
    );
  });

  it("rejects API server signed artifact evidence when vulnerability scan evidence is absent or skipped", async () => {
    const rootDir = await mkdtemp(path.join(tmpdir(), "digentra-signed-artifacts-"));
    tempRoots.push(rootDir);
    const manifest = validSignedArtifactEvidence();
    await writeLocalSignedArtifactFixture(rootDir, manifest);

    await writeFixtureFile(
      rootDir,
      "work/deployment-artifacts/api_server.vulnerability-scan.json",
      JSON.stringify({
        ok: false,
        scanner: "none",
        schema: "digentra-node-api-vulnerability-scan-v1",
        summary: {
          critical: undefined,
          high: undefined,
          scanner: "none"
        }
      }, null, 2)
    );

    const validation = await validateSignedArtifactEvidenceManifestWithLocalIntegrity(
      manifest,
      { now, rootDir }
    );

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "signed_artifact_api_server_vulnerability_scan_invalid"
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
      "work/attestations/api_server.unreviewed-verifier-output.json"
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
permissions:
  contents: read
  id-token: write
  attestations: write
jobs:
  signed-artifacts:
    steps:
      - run: sudo apt-get install -y trivy
      - run: npm run docker:api:build
      - env:
          REQUIRE_API_IMAGE_VULNERABILITY_SCAN: "true"
        run: npm run scan:api:image
      - run: npm run verify:enterprise-node-api-artifact
      - run: npm run verify:enterprise-digitalocean-node-api-hosting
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
            work/enterprise-node-api-artifact-report.json
            work/digitalocean-node-api-hosting-report.json
            .do/app.yaml
            work/deployment-artifacts/api_server.artifact.json
            work/deployment-artifacts/api_server.image-policy.json
            work/deployment-artifacts/api_server.sbom.json
            work/deployment-artifacts/api_server.vulnerability-scan.json
`;

    expect(validateSignedArtifactWorkflow(validWorkflow)).toEqual({
      missing: [],
      valid: true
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
    env:
      ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: work/enterprise-signed-artifacts-evidence.json
      REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"
    steps:
      - name: Install Trivy CLI
        run: sudo apt-get install -y trivy
      - name: Build production Node API Docker image
        run: npm run docker:api:build
      - name: Scan production Node API Docker image
        env:
          REQUIRE_API_IMAGE_VULNERABILITY_SCAN: "true"
        run: npm run scan:api:image
      - name: Build production Node API artifact evidence
        run: npm run verify:enterprise-node-api-artifact
      - name: Verify DigitalOcean Node API hosting contract
        run: npm run verify:enterprise-digitalocean-node-api-hosting
      - name: Run enterprise signed artifact gate with production evidence
        run: npm run verify:enterprise-signed-artifacts
      - name: Run enterprise release gate
        run: npm run verify:enterprise
      - name: Build Cloudflare protected deployment evidence
        run: node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs
`;

    expect(validateSignedArtifactProtectedReleaseWorkflow(validWorkflow)).toEqual({
      missing: [],
      orderViolations: [],
      valid: true
    });
    expect(
      validateSignedArtifactProtectedReleaseWorkflow(`
jobs:
  cloudflare-protected-deployment:
    env:
      ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH: work/enterprise-signed-artifacts-evidence.json
    steps:
      - name: Run enterprise release gate
        run: npm run verify:enterprise
      - name: Build Cloudflare protected deployment evidence
        run: node scripts/deploy/build-cloudflare-protected-deployment-evidence.mjs
`)
    ).toMatchObject({
      missing: expect.arrayContaining([
        "REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: \"true\"",
        "Run enterprise signed artifact gate with production evidence",
        "protected_release_signed_artifact_gate_run_command"
      ]),
      orderViolations: expect.arrayContaining([
        "signed_artifact_gate_must_run_before_release_gate",
        "signed_artifact_gate_must_run_before_cloudflare_evidence_claim"
      ]),
      valid: false
    });
  });
});
