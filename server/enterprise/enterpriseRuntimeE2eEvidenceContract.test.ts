import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  analyzeRuntimeE2eEvidenceStaticContract,
  requiredObservedFlows,
  runtimeE2eEvidenceRequired,
  validateRuntimeE2eEvidenceManifest,
  verifyRuntimeE2eEvidence
} from "../../scripts/verify/enterprise-runtime-e2e-evidence-contract.mjs";

const runtimeSurfaces = [
  "web-admin-desktop",
  "web-mobile-viewport",
  "native-ios",
  "native-android",
  "role-journey",
  "cross-workflow",
  "session-tenant-operation",
  "postgres-read-model"
];

const runtimeAssertions = [
  "signed-session-auth",
  "tenant-isolation",
  "network-recovery",
  "accessibility-smoke",
  "no-public-secrets",
  "screenshot-or-video-evidence",
  "postgres-authority"
];

const observedFlowAssertions = [
  "real-runtime-request",
  "signed-session-or-idp-proof",
  "tenant-isolation",
  "no-demo-fallback",
  "secret-redaction",
  "artifact-digest"
];

const observedFlowSpecificAssertions: Record<string, string[]> = {
  "frontend-auth-gate-post-hydration": ["frontend-session-hydrated-after-idp"],
  "frontend-auth-gate-pre-sso": ["frontend-auth-required-before-sso"]
};

const observedFlowSpecificAuthorities: Record<string, string[]> = {
  "frontend-auth-gate-post-hydration": ["signed-session", "postgres-authority"],
  "frontend-auth-gate-pre-sso": ["cloudflare-edge", "idp-jwks"]
};

const observedFlowSpecificCounts: Record<string, Record<string, number>> = {
  "frontend-auth-gate-post-hydration": { hydratedSessions: 2 },
  "frontend-auth-gate-pre-sso": { blockedUnauthenticatedRequests: 3 }
};

function digest(seed: string) {
  return `sha256:${seed.repeat(64).slice(0, 64)}`;
}

function artifactDigest(contents: string) {
  return `sha256:${createHash("sha256").update(contents).digest("hex")}`;
}

function validRuntimeE2eEvidence(now = new Date().toISOString()) {
  return {
    approvals: {
      changeTicket: "CHG-5120",
      preventSelfReview: true,
      reviewedAt: now,
      reviewedBy: "security-release-reviewer",
      reviewerCount: 2
    },
    capturedAt: now,
    environment: "cloudflare-production",
    observedFlows: requiredObservedFlows.map((name, index) => ({
      assertions: [...observedFlowAssertions, ...(observedFlowSpecificAssertions[name] ?? [])],
      authorities: observedFlowSpecificAuthorities[name] ?? [
        index % 3 === 0
          ? "signed-session"
          : index % 3 === 1
            ? "postgres-authority"
            : "provider-ledger"
      ],
      completedAt: now,
      evidenceArtifacts: [
        {
          kind: index % 2 === 0 ? "trace" : "json-report",
          path: `work/e2e/flows/${name}-${index % 2 === 0 ? "trace.json" : "report.json"}`,
          sha256: digest(String(index + 9))
        }
      ],
      name,
      observedCounts: {
        apiRequests: index + 1,
        databaseWrites: name === "postgres-mutation-write" ? 1 : 0,
        providerJobs: name.includes("ai-") ? 1 : 0,
        ...(observedFlowSpecificCounts[name] ?? {})
      },
      status: "passed"
    })),
    runs: runtimeSurfaces.map((surface, index) => ({
      assertions: runtimeAssertions,
      completedAt: now,
      evidenceArtifacts: [
        {
          kind: index % 2 === 0 ? "screenshot" : "json-report",
          path: `work/e2e/${surface}-${index % 2 === 0 ? "screenshot.png" : "report.json"}`,
          sha256: digest(String(index + 1))
        }
      ],
      runtimeDigest: digest(["a", "b", "c", "d", "e", "f", "0", "1"][index]),
      status: "passed",
      surface
    })),
    schema: "digentra-enterprise-runtime-e2e-evidence-v1",
    sourceReports: [
      "work/enterprise-production-readiness-report.json",
      "work/enterprise-readiness-report.json",
      "work/enterprise-security-baseline-contract-report.json",
      "work/mobile-release-contract-report.json"
    ]
  };
}

async function writeRuntimeEvidenceArtifacts(manifest: ReturnType<typeof validRuntimeE2eEvidence>) {
  for (const run of manifest.runs) {
    for (const artifact of run.evidenceArtifacts) {
      const contents = `runtime evidence for ${run.surface} at ${run.completedAt}`;

      await fs.mkdir(artifact.path.slice(0, artifact.path.lastIndexOf("/")), { recursive: true });
      await fs.writeFile(artifact.path, contents);
      artifact.sha256 = artifactDigest(contents);
    }
  }

  for (const flow of manifest.observedFlows) {
    for (const artifact of flow.evidenceArtifacts) {
      const contents = `runtime observed flow evidence for ${flow.name} at ${flow.completedAt}`;

      await fs.mkdir(artifact.path.slice(0, artifact.path.lastIndexOf("/")), { recursive: true });
      await fs.writeFile(artifact.path, contents);
      artifact.sha256 = artifactDigest(contents);
    }
  }
}

function moveRuntimeEvidenceArtifacts(
  manifest: ReturnType<typeof validRuntimeE2eEvidence>,
  directory: string
) {
  manifest.runs.forEach((run, index) => {
    run.evidenceArtifacts.forEach((artifact, artifactIndex) => {
      artifact.path = `${directory}/${run.surface}-${index}-${artifactIndex}.${artifact.kind === "json-report" ? "json" : "png"}`;
    });
  });
}

describe("enterprise runtime E2E evidence contract", () => {
  it("accepts secret-free web, mobile, role, workflow, session, and Postgres runtime evidence", () => {
    const now = "2026-06-20T12:00:00.000Z";
    const validation = validateRuntimeE2eEvidenceManifest(validRuntimeE2eEvidence(now), {
      now
    });

    expect(validation).toMatchObject({
      invalidObservedFlows: [],
      invalidRuns: [],
      missingObservedFlows: [],
      missingSurfaces: [],
      secretFindings: [],
      valid: true,
      violations: []
    });
  });

  it("verifies a reviewed runtime E2E evidence manifest from the configured path", async () => {
    const evidencePath = "work/unit-runtime-e2e-evidence.json";
    const manifest = validRuntimeE2eEvidence(new Date().toISOString());

    await fs.mkdir("work", { recursive: true });
    await writeRuntimeEvidenceArtifacts(manifest);
    await fs.writeFile(evidencePath, JSON.stringify(manifest, null, 2));

    const verified = await verifyRuntimeE2eEvidence({
      ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH: evidencePath,
      NODE_ENV: "test"
    });

    expect(verified).toMatchObject({
      environment: "cloudflare-production",
      observedFlowCount: requiredObservedFlows.length,
      reviewTicket: "CHG-5120",
      reviewedBy: "security-release-reviewer",
      runCount: runtimeSurfaces.length,
      schema: "digentra-enterprise-runtime-e2e-evidence-v1"
    });
    expect(verified.artifactCount).toBe(runtimeSurfaces.length + requiredObservedFlows.length);
    expect(verified.artifactFindings).toEqual([]);
    expect(verified.evidenceDigest).toMatch(/^sha256:[a-f0-9]{64}$/u);
  });

  it("rejects runtime E2E evidence when referenced artifacts are missing or digest mismatched", async () => {
    const evidencePath = "work/unit-runtime-e2e-missing-artifact.json";
    const missingArtifactManifest = validRuntimeE2eEvidence(new Date().toISOString());

    await fs.mkdir("work", { recursive: true });
    await fs.rm("work/unit-runtime-e2e-missing-artifacts", { force: true, recursive: true });
    moveRuntimeEvidenceArtifacts(
      missingArtifactManifest,
      "work/unit-runtime-e2e-missing-artifacts"
    );
    await fs.writeFile(evidencePath, JSON.stringify(missingArtifactManifest, null, 2));

    await expect(
      verifyRuntimeE2eEvidence({
        ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH: evidencePath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("runtime_e2e_artifact_file_missing");

    const mismatchPath = "work/unit-runtime-e2e-mismatched-artifact.json";
    const mismatchManifest = validRuntimeE2eEvidence(new Date().toISOString());

    moveRuntimeEvidenceArtifacts(
      mismatchManifest,
      "work/unit-runtime-e2e-mismatched-artifacts"
    );
    await writeRuntimeEvidenceArtifacts(mismatchManifest);
    mismatchManifest.runs[0].evidenceArtifacts[0].sha256 = digest("f");
    await fs.writeFile(mismatchPath, JSON.stringify(mismatchManifest, null, 2));

    await expect(
      verifyRuntimeE2eEvidence({
        ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH: mismatchPath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("runtime_e2e_artifact_digest_mismatch");
  });

  it("rejects missing observed API, SSO, AI, DB mutation, outbox, mobile, and auth-gate flows", () => {
    const now = "2026-06-20T12:00:00.000Z";
    const invalid = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));

    invalid.observedFlows = invalid.observedFlows.filter(
      (flow: { name: string }) => flow.name !== "postgres-mutation-write"
    );
    invalid.observedFlows[0].status = "failed";
    invalid.observedFlows[0].assertions = invalid.observedFlows[0].assertions.filter(
      (assertion: string) => assertion !== "no-demo-fallback"
    );
    invalid.observedFlows[1].authorities = ["header-spoof"];
    invalid.observedFlows[2].observedCounts = {
      apiRequests: 0
    };
    invalid.observedFlows[3].rawApiResponse = {
      body: "never embed raw response bodies"
    };

    const validation = validateRuntimeE2eEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.missingObservedFlows).toEqual(["postgres-mutation-write"]);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "runtime_e2e_observed_flow_coverage_missing",
        "runtime_e2e_observed_flow_evidence_invalid",
        "runtime_e2e_evidence_must_not_contain_secret_material"
      ])
    );
    expect(validation.invalidObservedFlows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invalid: expect.arrayContaining(["status", "assertions:no-demo-fallback"]),
          name: "api-ready-health"
        }),
        expect.objectContaining({
          invalid: expect.arrayContaining(["authorities"]),
          name: "sso-session-exchange"
        }),
        expect.objectContaining({
          invalid: expect.arrayContaining(["observedCounts"]),
          name: "signed-session-route-auth"
        })
      ])
    );
    expect(validation.secretFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "raw-runtime-evidence-key"
        })
      ])
    );
  });

  it("rejects frontend auth-gate observed flows without pre-SSO denial and post-hydration proof", () => {
    const now = "2026-06-20T12:00:00.000Z";
    const invalid = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));

    invalid.observedFlows = invalid.observedFlows.filter(
      (flow: { name: string }) => flow.name !== "frontend-auth-gate-pre-sso"
    );

    const postHydrationFlow = invalid.observedFlows.find(
      (flow: { name: string }) => flow.name === "frontend-auth-gate-post-hydration"
    );
    postHydrationFlow.assertions = postHydrationFlow.assertions.filter(
      (assertion: string) => assertion !== "frontend-session-hydrated-after-idp"
    );
    postHydrationFlow.authorities = ["signed-session"];
    postHydrationFlow.observedCounts = {
      apiRequests: 1,
      hydratedSessions: 0
    };

    const validation = validateRuntimeE2eEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.requiredObservedFlows).toEqual(
      expect.arrayContaining([
        "frontend-auth-gate-pre-sso",
        "frontend-auth-gate-post-hydration"
      ])
    );
    expect(validation.missingObservedFlows).toEqual(["frontend-auth-gate-pre-sso"]);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "runtime_e2e_observed_flow_coverage_missing",
        "runtime_e2e_observed_flow_evidence_invalid"
      ])
    );
    expect(validation.invalidObservedFlows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          invalid: expect.arrayContaining([
            "authorities:postgres-authority",
            "observedCounts:hydratedSessions",
            "assertions:frontend-session-hydrated-after-idp"
          ]),
          name: "frontend-auth-gate-post-hydration"
        })
      ])
    );
  });

  it("rejects observed flow evidence when referenced artifacts are missing or digest mismatched", async () => {
    const evidencePath = "work/unit-runtime-e2e-missing-flow-artifact.json";
    const missingArtifactManifest = validRuntimeE2eEvidence(new Date().toISOString());

    await fs.mkdir("work", { recursive: true });
    await writeRuntimeEvidenceArtifacts(missingArtifactManifest);
    missingArtifactManifest.observedFlows[0].evidenceArtifacts[0].path =
      "work/unit-runtime-e2e-missing-flow-artifacts/api-ready-health.json";
    await fs.rm("work/unit-runtime-e2e-missing-flow-artifacts", {
      force: true,
      recursive: true
    });
    await fs.writeFile(evidencePath, JSON.stringify(missingArtifactManifest, null, 2));

    await expect(
      verifyRuntimeE2eEvidence({
        ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH: evidencePath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("runtime_e2e_artifact_file_missing");

    const mismatchPath = "work/unit-runtime-e2e-mismatched-flow-artifact.json";
    const mismatchManifest = validRuntimeE2eEvidence(new Date().toISOString());

    await writeRuntimeEvidenceArtifacts(mismatchManifest);
    mismatchManifest.observedFlows[0].evidenceArtifacts[0].sha256 = digest("f");
    await fs.writeFile(mismatchPath, JSON.stringify(mismatchManifest, null, 2));

    await expect(
      verifyRuntimeE2eEvidence({
        ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH: mismatchPath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("runtime_e2e_artifact_digest_mismatch");
  });

  it("requires runtime E2E evidence for production, Cloudflare production, mobile release, or explicit cutover", () => {
    expect(
      runtimeE2eEvidenceRequired({
        APP_ENV: "production",
        NODE_ENV: "test"
      })
    ).toBe(true);
    expect(
      runtimeE2eEvidenceRequired({
        CLOUDFLARE_ENV: "production",
        NODE_ENV: "test"
      })
    ).toBe(true);
    expect(
      runtimeE2eEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      })
    ).toBe(true);
    expect(
      runtimeE2eEvidenceRequired({
        MOBILE_RELEASE_CHANNEL: "production",
        NODE_ENV: "test"
      })
    ).toBe(true);
    expect(
      runtimeE2eEvidenceRequired({
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE: "true"
      })
    ).toBe(true);
    expect(
      runtimeE2eEvidenceRequired({
        APP_ENV: "development",
        CLOUDFLARE_ENV: "local",
        DEPLOYMENT_TARGET: "local",
        MOBILE_RELEASE_CHANNEL: "preview",
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE: "false"
      })
    ).toBe(false);
  });

  it("rejects missing surfaces, failed runs, missing assertions, raw evidence, or secret-like keys", () => {
    const now = "2026-06-20T12:00:00.000Z";
    const invalid = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));

    invalid.runs = invalid.runs.slice(1);
    invalid.runs[0].status = "failed";
    invalid.runs[0].assertions = invalid.runs[0].assertions.filter(
      (assertion: string) => assertion !== "postgres-authority"
    );
    invalid.runs[0].rawScreenshot = "<png bytes>";
    invalid.runs[1].evidenceMetadata = {
      enterpriseSessionToken: "fixture-redacted-value"
    };

    const validation = validateRuntimeE2eEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "runtime_e2e_surface_coverage_missing",
        "runtime_e2e_run_evidence_invalid",
        "runtime_e2e_evidence_must_not_contain_secret_material"
      ])
    );
    expect(validation.secretFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "raw-runtime-evidence-key"
        }),
        expect.objectContaining({
          reason: "secret-like-key"
        })
      ])
    );
  });

  it("rejects stale or future runtime E2E evidence timestamps", () => {
    const now = "2026-06-20T12:00:00.000Z";
    const staleManifest = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));
    staleManifest.capturedAt = "2026-06-18T11:59:59.000Z";

    expect(
      validateRuntimeE2eEvidenceManifest(staleManifest, { now }).violations
    ).toContain("runtime_e2e_captured_at_invalid");

    const futureApproval = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));
    futureApproval.approvals.reviewedAt = "2026-06-20T12:06:00.000Z";

    expect(
      validateRuntimeE2eEvidenceManifest(futureApproval, { now }).violations
    ).toContain("runtime_e2e_approval_required");

    const staleRun = JSON.parse(JSON.stringify(validRuntimeE2eEvidence(now)));
    staleRun.runs[0].completedAt = "2026-06-18T11:59:59.000Z";
    const validation = validateRuntimeE2eEvidenceManifest(staleRun, { now });

    expect(validation.violations).toContain("runtime_e2e_run_evidence_invalid");
    expect(validation.invalidRuns).toEqual([
      expect.objectContaining({
        index: 0,
        invalid: expect.arrayContaining(["completedAt"]),
        surface: "web-admin-desktop"
      })
    ]);
  });

  it("keeps the static web and mobile runtime E2E production contract wired", async () => {
    const analysis = await analyzeRuntimeE2eEvidenceStaticContract();

    expect(analysis.ok).toBe(true);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-verify:enterprise-runtime-e2e-evidence"
        }),
        expect.objectContaining({
          name: "package-script-verify:enterprise-runtime-e2e-evidence:env"
        }),
        expect.objectContaining({
          name: "source-contract-scripts/verify/enterprise-production-readiness.mjs"
        }),
        expect.objectContaining({
          name: "source-contract-docs/enterprise-deployment.md"
        }),
        expect.objectContaining({
          name: "source-contract-docs/enterprise-security-baseline.md"
        })
      ])
    );
  });
});
