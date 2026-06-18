import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildAiOperationalEvidencePayload,
  buildAiOperationsEvidenceArchive,
  parseAiOperationsEvidenceArchiveArgs
} from "../../scripts/db/archiveAiOperationsEvidence";

const tempDirs: string[] = [];

async function tempReportDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-ai-ops-evidence-"));
  tempDirs.push(dir);

  return dir;
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

describe("AI operations evidence archival", () => {
  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => fs.rm(dir, { force: true, recursive: true }))
    );
  });

  it("requires explicit tenant authority before writing AI operations evidence", () => {
    expect(parseAiOperationsEvidenceArchiveArgs(["--dry-run"], {})).toMatchObject({
      dryRun: true,
      tenantExternalKey: "tenant_northview"
    });

    expect(() => parseAiOperationsEvidenceArchiveArgs([], {})).toThrow(
      "before archiving AI operations evidence to PostgreSQL"
    );

    expect(
      parseAiOperationsEvidenceArchiveArgs([], {
        ENTERPRISE_EVIDENCE_TENANT_ID: " tenant_evidence "
      })
    ).toMatchObject({
      dryRun: false,
      tenantExternalKey: "tenant_evidence"
    });

    expect(parseAiOperationsEvidenceArchiveArgs(["--tenant-id=tenant_cli"], {})).toMatchObject({
      dryRun: false,
      tenantExternalKey: "tenant_cli"
    });
  });

  it("builds deterministic PostgreSQL operational evidence from AI readiness reports", async () => {
    const dir = await tempReportDir();
    const evalReportPath = path.join(dir, "enterprise-ai-eval-failover-report.json");
    const observabilityReportPath = path.join(
      dir,
      "enterprise-ai-provider-observability-report.json"
    );

    await writeJson(evalReportPath, {
      generatedAt: "2026-06-18T10:00:00.000Z",
      ok: true,
      results: [
        {
          name: "ai-evaluation-regression-cases",
          status: "passed",
          title: "AI evaluation regression cases pass"
        },
        {
          name: "provider-failover-policy",
          status: "passed",
          title: "Provider failover policy is bounded"
        }
      ],
      summary: { failed: 0, passed: 2, total: 2 }
    });
    await writeJson(observabilityReportPath, {
      generatedAt: "2026-06-18T10:01:00.000Z",
      ok: true,
      results: [
        {
          name: "provider-observability-sla-metrics",
          status: "passed",
          title: "Provider SLA metrics pass"
        },
        {
          name: "provider-observability-cost-anomaly-alerts",
          status: "passed",
          title: "Provider cost anomaly alerts pass"
        }
      ],
      summary: { failed: 0, passed: 2, total: 2 }
    });

    const archive = await buildAiOperationsEvidenceArchive({
      dryRun: true,
      evalFailoverReportPath: evalReportPath,
      outputPath: path.join(dir, "archive.json"),
      providerObservabilityReportPath: observabilityReportPath,
      tenantExternalKey: "tenant_enterprise"
    });

    expect(archive.evaluationRegression).toMatchObject({
      category: "ai_evaluation_regression",
      releaseGate: "verify:enterprise-ai-eval-failover",
      severity: "info",
      status: "passed",
      tenantId: "tenant_enterprise"
    });
    expect(archive.providerFailover).toMatchObject({
      category: "ai_provider_failover",
      checks: { failed: [], passed: 1, total: 1 },
      releaseGate: "verify:enterprise-ai-eval-failover",
      status: "passed"
    });
    expect(archive.providerObservability).toMatchObject({
      category: "ai_provider_observability",
      releaseGate: "verify:enterprise-ai-provider-observability",
      status: "passed"
    });
    expect(archive.providerObservability.sourceReport.sha256).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(archive.evaluationRegression.sourceReport.path).not.toContain(os.tmpdir());
  });

  it("marks failed readiness reports critical and keeps a bounded failed-check list", () => {
    const payload = buildAiOperationalEvidencePayload({
      category: "ai_provider_failover",
      incidentUse: "Incident review",
      keywords: ["failover"],
      releaseGate: "verify:enterprise-ai-eval-failover",
      report: {
        generatedAt: "2026-06-18T11:00:00.000Z",
        ok: false,
        results: Array.from({ length: 12 }, (_, index) => ({
          name: `provider-failover-check-${index + 1}`,
          status: "failed",
          title: "Provider failover check failed"
        }))
      },
      reportContents: "{\"ok\":false}",
      reportPath: path.join(process.cwd(), "work", "enterprise-ai-eval-failover-report.json"),
      tenantExternalKey: "tenant_enterprise",
      title: "AI provider failover evidence"
    });

    expect(payload).toMatchObject({
      checks: {
        total: 12
      },
      severity: "critical",
      status: "failed"
    });
    expect(payload.checks.failed).toHaveLength(10);
    expect(payload.recommendations[0]).toContain("provider failover policy");
  });
});
