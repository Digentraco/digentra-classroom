import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  analyzeObservabilityEvidenceStaticContract,
  observabilityEvidenceRequired,
  requiredAlertRules,
  requiredDashboardKinds,
  requiredExportSignals,
  requiredRunbookRefs,
  requiredSloObjectives,
  validateObservabilityEvidenceManifest,
  verifyObservabilityEvidence
} from "../../scripts/verify/enterprise-observability-evidence-contract.mjs";

function digest(seed: string) {
  return `sha256:${seed.repeat(64).slice(0, 64)}`;
}

function artifactDigest(contents: string) {
  return `sha256:${createHash("sha256").update(contents).digest("hex")}`;
}

function artifact(path: string, kind: string, seed: string) {
  return {
    kind,
    path,
    sha256: digest(seed)
  };
}

function validObservabilityEvidence(now = new Date().toISOString()) {
  return {
    alertRules: requiredAlertRules.map((name, index) => ({
      enabled: true,
      evidenceArtifacts: [
        artifact(`work/observability/alerts/${name}.json`, "alert-export", String(index + 1))
      ],
      lastEvaluatedAt: now,
      name,
      routedTo: "on-call",
      runbookRef: requiredRunbookRefs[index % requiredRunbookRefs.length],
      severity: index % 2 === 0 ? "page" : "ticket",
      threshold: index % 2 === 0 ? "5m burn rate >= 14x" : "30m burn rate >= 6x"
    })),
    approvals: {
      changeTicket: "CHG-6201",
      preventSelfReview: true,
      reviewedAt: now,
      reviewedBy: "observability-release-reviewer",
      reviewerCount: 2
    },
    capturedAt: now,
    dashboards: requiredDashboardKinds.map((kind, index) => ({
      evidenceArtifacts: [
        artifact(`work/observability/dashboards/${kind}.json`, "dashboard-snapshot", String(index + 1))
      ],
      kind,
      reviewedAt: now,
      status: index % 2 === 0 ? "published" : "reviewed",
      url: `https://observability.digentra.example/dashboards/${kind}`
    })),
    environment: "cloudflare-production",
    exports: requiredExportSignals.map((signal, index) => ({
      evidenceArtifacts: [
        artifact(`work/observability/exports/${signal}.json`, "json-report", String(index + 1))
      ],
      exportedAt: now,
      freshnessMinutes: 5,
      sampleWindowMinutes: 15,
      signal,
      status: "active"
    })),
    provider: {
      dashboardBaseUrl: "https://observability.digentra.example",
      name: "digentra-observability-prod",
      telemetryExport: "otel",
      workspace: "digentra-classroom-prod"
    },
    runbooks: requiredRunbookRefs.map((ref) => ({
      owner: "sre-on-call",
      ref,
      reviewedAt: now,
      url: `docs/runbooks/${ref}.md`
    })),
    schema: "digentra-enterprise-observability-evidence-v1",
    slos: requiredSloObjectives.map((objective, index) => ({
      burnRateAlert: true,
      errorBudgetPolicy: index % 2 === 0 ? "freeze-release" : "page-on-burn",
      evidenceArtifacts: [
        artifact(`work/observability/slos/${objective}.json`, "slo-report", String(index + 1))
      ],
      objective,
      targetPercentage: objective === "latency" ? 95 : 99.5,
      windowDays: 28
    })),
    sourceReports: [
      "work/enterprise-observability-privacy-report.json",
      "work/enterprise-ai-provider-observability-report.json",
      "work/enterprise-production-readiness-report.json",
      "work/enterprise-database-readiness-report.json"
    ]
  };
}

async function writeObservabilityArtifacts(manifest: ReturnType<typeof validObservabilityEvidence>) {
  const sections = ["exports", "dashboards", "alertRules", "slos"] as const;

  for (const section of sections) {
    for (const entry of manifest[section]) {
      for (const evidenceArtifact of entry.evidenceArtifacts) {
        const contents = `${section} evidence for ${
          "signal" in entry
            ? entry.signal
            : "kind" in entry
              ? entry.kind
              : "name" in entry
                ? entry.name
                : entry.objective
        }`;

        await fs.mkdir(evidenceArtifact.path.slice(0, evidenceArtifact.path.lastIndexOf("/")), {
          recursive: true
        });
        await fs.writeFile(evidenceArtifact.path, contents);
        evidenceArtifact.sha256 = artifactDigest(contents);
      }
    }
  }
}

describe("enterprise observability evidence contract", () => {
  it("accepts reviewed export, dashboard, alert, SLO, and runbook evidence", () => {
    const now = "2026-06-23T12:00:00.000Z";
    const validation = validateObservabilityEvidenceManifest(validObservabilityEvidence(now), {
      now
    });

    expect(validation).toMatchObject({
      missingAlertRules: [],
      missingDashboards: [],
      missingRunbooks: [],
      missingSignals: [],
      missingSlos: [],
      secretFindings: [],
      valid: true,
      violations: []
    });
  });

  it("verifies a reviewed observability evidence manifest from the configured path", async () => {
    const evidencePath = "work/unit-observability-evidence.json";
    const manifest = validObservabilityEvidence(new Date().toISOString());

    await fs.mkdir("work", { recursive: true });
    await writeObservabilityArtifacts(manifest);
    await fs.writeFile(evidencePath, JSON.stringify(manifest, null, 2));

    const verified = await verifyObservabilityEvidence({
      ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH: evidencePath,
      NODE_ENV: "test"
    });

    expect(verified).toMatchObject({
      alertRuleCount: requiredAlertRules.length,
      dashboardCount: requiredDashboardKinds.length,
      environment: "cloudflare-production",
      exportCount: requiredExportSignals.length,
      provider: "digentra-observability-prod",
      reviewTicket: "CHG-6201",
      reviewedBy: "observability-release-reviewer",
      runbookCount: requiredRunbookRefs.length,
      schema: "digentra-enterprise-observability-evidence-v1",
      sloCount: requiredSloObjectives.length
    });
    expect(verified.artifactCount).toBe(
      requiredExportSignals.length +
        requiredDashboardKinds.length +
        requiredAlertRules.length +
        requiredSloObjectives.length
    );
    expect(verified.artifactFindings).toEqual([]);
    expect(verified.evidenceDigest).toMatch(/^sha256:[a-f0-9]{64}$/u);
  });

  it("rejects observability evidence when referenced artifacts are missing or digest mismatched", async () => {
    const evidencePath = "work/unit-observability-missing-artifact.json";
    const missingArtifactManifest = validObservabilityEvidence(new Date().toISOString());
    missingArtifactManifest.exports[0].evidenceArtifacts[0].path =
      "work/unit-observability-missing-artifacts/http-metrics.json";

    await fs.mkdir("work", { recursive: true });
    await fs.rm("work/unit-observability-missing-artifacts", {
      force: true,
      recursive: true
    });
    await fs.writeFile(evidencePath, JSON.stringify(missingArtifactManifest, null, 2));

    await expect(
      verifyObservabilityEvidence({
        ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH: evidencePath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("observability_evidence_artifact_file_missing");

    const mismatchPath = "work/unit-observability-mismatched-artifact.json";
    const mismatchManifest = validObservabilityEvidence(new Date().toISOString());

    await writeObservabilityArtifacts(mismatchManifest);
    mismatchManifest.alertRules[0].evidenceArtifacts[0].sha256 = digest("f");
    await fs.writeFile(mismatchPath, JSON.stringify(mismatchManifest, null, 2));

    await expect(
      verifyObservabilityEvidence({
        ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH: mismatchPath,
        NODE_ENV: "test"
      })
    ).rejects.toThrow("observability_evidence_artifact_digest_mismatch");
  });

  it("rejects missing alert coverage, raw exports, secret material, or weak SLO evidence", () => {
    const now = "2026-06-23T12:00:00.000Z";
    const manifest = validObservabilityEvidence(now);
    manifest.alertRules = manifest.alertRules.filter((rule) => rule.name !== "auth-failure-spike");
    manifest.exports[0] = {
      ...manifest.exports[0],
      rawMetricPayload: "never embed raw metric payloads",
      secretRef: "prod/observability/token"
    } as (typeof manifest.exports)[number];
    manifest.slos[0].burnRateAlert = false;

    const validation = validateObservabilityEvidenceManifest(manifest, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "observability_alert_coverage_missing",
        "observability_alert_evidence_invalid",
        "observability_evidence_must_not_contain_secret_material",
        "observability_slo_evidence_invalid"
      ])
    );
    expect(validation.missingAlertRules).toEqual(["auth-failure-spike"]);
    expect(validation.secretFindings.map((finding) => finding.reason)).toEqual(
      expect.arrayContaining(["raw-observability-evidence-key", "secret-like-key"])
    );
  });

  it("requires observability evidence for production, Cloudflare production, mobile release, or explicit cutover", () => {
    expect(observabilityEvidenceRequired({ APP_ENV: "production", NODE_ENV: "test" })).toBe(true);
    expect(observabilityEvidenceRequired({ CLOUDFLARE_ENV: "production", NODE_ENV: "test" })).toBe(
      true
    );
    expect(
      observabilityEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      })
    ).toBe(true);
    expect(
      observabilityEvidenceRequired({ MOBILE_RELEASE_CHANNEL: "production", NODE_ENV: "test" })
    ).toBe(true);
    expect(
      observabilityEvidenceRequired({
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE: "true"
      })
    ).toBe(true);
    expect(
      observabilityEvidenceRequired({
        APP_ENV: "development",
        CLOUDFLARE_ENV: "local",
        DEPLOYMENT_TARGET: "local",
        MOBILE_RELEASE_CHANNEL: "preview",
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE: "false"
      })
    ).toBe(false);
  });

  it("keeps the static production observability evidence contract wired", async () => {
    const staticContract = await analyzeObservabilityEvidenceStaticContract();

    expect(staticContract.ok).toBe(true);
    expect(staticContract.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-verify:enterprise-observability-evidence",
          status: "passed"
        }),
        expect.objectContaining({
          name: "package-script-verify:enterprise-observability-evidence:env",
          status: "passed"
        })
      ])
    );
  });
});
