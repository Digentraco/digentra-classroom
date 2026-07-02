import { describe, expect, it } from "vitest";
import { operationalRecordPayloadDigest } from "./cryptoPrimitives";
import {
  aiOperationsEvidenceCategory,
  aiOperationsEvidenceChecks,
  aiOperationsEvidenceFromRow,
  aiOperationsEvidenceRecordType,
  aiOperationsEvidenceRowFromQueryRow,
  aiOperationsEvidenceSeverity,
  aiOperationsEvidenceSourceReport,
  aiOperationsEvidenceStatus,
  buildAiOperationsEvidenceExport,
  type WorkerAiOperationsEvidenceRow
} from "./aiOperationsEvidencePrimitives";

function evidencePayload(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    category: "ai_provider_observability",
    checks: {
      failed: [],
      passed: 12,
      total: 12
    },
    completedAt: "2026-06-25T09:10:00.000Z",
    evidence: ["Provider latency SLO passed", "Provider error rate within limit"],
    generatedAt: "2026-06-25T09:00:00.000Z",
    id: "ai_ops_evidence_provider_observability_2026_06_25",
    incidentUse: "provider_reopen_decision",
    recommendations: ["Keep provider traffic open"],
    releaseGate: "verify:enterprise-ai-provider-observability",
    severity: "info",
    sourceAction: "ai_operations_evidence_archive",
    sourceEntityId: "enterprise_ai_provider_observability_report_2026_06_25",
    sourceEntityType: "enterprise_readiness_report",
    sourceReport: {
      path: "work/enterprise-ai-provider-observability-report.json",
      sha256: "a".repeat(64)
    },
    status: "passed",
    tenantId: "tenant_northview",
    title: "AI provider observability evidence",
    ...overrides
  };
}

async function evidenceRow(
  overrides: Partial<WorkerAiOperationsEvidenceRow> & {
    payload?: Record<string, unknown>;
    tamperDigest?: boolean;
  } = {}
): Promise<WorkerAiOperationsEvidenceRow> {
  const payload = overrides.payload ?? evidencePayload();

  return {
    external_key: "ai_ops_evidence_provider_observability_2026_06_25",
    payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: overrides.tamperDigest
      ? "0".repeat(64)
      : await operationalRecordPayloadDigest(payload),
    record_type: "ai_provider_observability_evidence",
    ...overrides
  };
}

describe("Worker AI operations evidence primitives", () => {
  it("projects digest-sealed tenant evidence rows", async () => {
    await expect(
      aiOperationsEvidenceFromRow(await evidenceRow(), "tenant_northview")
    ).resolves.toEqual({
      category: "ai_provider_observability",
      checks: {
        failed: [],
        passed: 12,
        total: 12
      },
      completedAt: "2026-06-25T09:10:00.000Z",
      evidence: ["Provider latency SLO passed", "Provider error rate within limit"],
      generatedAt: "2026-06-25T09:00:00.000Z",
      id: "ai_ops_evidence_provider_observability_2026_06_25",
      incidentUse: "provider_reopen_decision",
      recommendations: ["Keep provider traffic open"],
      releaseGate: "verify:enterprise-ai-provider-observability",
      severity: "info",
      sourceAction: "ai_operations_evidence_archive",
      sourceEntityId: "enterprise_ai_provider_observability_report_2026_06_25",
      sourceEntityType: "enterprise_readiness_report",
      sourceReport: {
        path: "work/enterprise-ai-provider-observability-report.json",
        sha256: "a".repeat(64)
      },
      status: "passed",
      tenantId: "tenant_northview",
      title: "AI provider observability evidence"
    });
  });

  it("fails closed for digest, tenant, category, source, and temporal corruption", async () => {
    await expect(
      aiOperationsEvidenceFromRow(await evidenceRow({ tamperDigest: true }), "tenant_northview")
    ).rejects.toThrow("operational_record_payload_digest_mismatch");
    await expect(
      aiOperationsEvidenceFromRow(
        await evidenceRow({
          payload: evidencePayload({
            tenantId: "tenant_other"
          })
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_operations_evidence_payload");
    await expect(
      aiOperationsEvidenceFromRow(
        await evidenceRow({
          payload: evidencePayload({
            category: "ai_provider_failover"
          })
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_operations_evidence_payload");
    await expect(
      aiOperationsEvidenceFromRow(
        await evidenceRow({
          payload: evidencePayload({
            sourceAction: "manual_upload"
          })
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_operations_evidence_payload");
    await expect(
      aiOperationsEvidenceFromRow(
        await evidenceRow({
          payload: evidencePayload({
            completedAt: "not-a-date"
          })
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_operations_evidence_payload");
  });

  it("normalizes query rows and validates enum-like evidence fields", async () => {
    const row = aiOperationsEvidenceRowFromQueryRow({
      external_key: "",
      payload: evidencePayload(),
      payload_integrity_version: "canonical-json-sha256-v1",
      payload_sha256: await operationalRecordPayloadDigest(evidencePayload()),
      record_type: ""
    });

    expect(row.external_key).toBe("unknown_ai_operations_evidence");
    expect(row.record_type).toBe("unknown_ai_operations_evidence_type");
    expect(aiOperationsEvidenceCategory("ai_provider_failover")).toBe("ai_provider_failover");
    expect(aiOperationsEvidenceCategory("unknown")).toBeUndefined();
    expect(aiOperationsEvidenceRecordType("ai_provider_failover_evidence")).toBe(
      "ai_provider_failover_evidence"
    );
    expect(aiOperationsEvidenceRecordType("unknown")).toBeUndefined();
    expect(aiOperationsEvidenceStatus("failed")).toBe("failed");
    expect(aiOperationsEvidenceStatus("warning")).toBeUndefined();
    expect(aiOperationsEvidenceSeverity("critical")).toBe("critical");
    expect(aiOperationsEvidenceSeverity("warning")).toBeUndefined();
    expect(aiOperationsEvidenceChecks({ failed: ["a"], passed: 1.4, total: 2 })).toEqual({
      failed: ["a"],
      passed: 1,
      total: 2
    });
    expect(aiOperationsEvidenceChecks({ passed: "1", total: 2 })).toBeUndefined();
    expect(aiOperationsEvidenceSourceReport({ path: "work/report.json", sha256: "b".repeat(64) }))
      .toEqual({
        path: "work/report.json",
        sha256: "b".repeat(64)
      });
    expect(aiOperationsEvidenceSourceReport({ path: "", sha256: "b".repeat(64) })).toBeUndefined();
  });

  it("builds incident and procurement export summaries without mutating evidence", async () => {
    const passed = await aiOperationsEvidenceFromRow(await evidenceRow(), "tenant_northview");
    const failed = await aiOperationsEvidenceFromRow(
      await evidenceRow({
        external_key: "ai_ops_evidence_provider_failover_2026_06_25",
        payload: evidencePayload({
          category: "ai_provider_failover",
          checks: {
            failed: ["failover_probe"],
            passed: 8,
            total: 9
          },
          id: "ai_ops_evidence_provider_failover_2026_06_25",
          releaseGate: "verify:enterprise-ai-eval-failover",
          severity: "critical",
          sourceEntityId: "enterprise_ai_provider_failover_report_2026_06_25",
          sourceReport: {
            path: "work/enterprise-ai-provider-failover-report.json",
            sha256: "c".repeat(64)
          },
          status: "failed",
          title: "AI provider failover evidence"
        }),
        record_type: "ai_provider_failover_evidence"
      }),
      "tenant_northview"
    );

    const incident = buildAiOperationsEvidenceExport({
      evidence: [passed, failed],
      filters: {
        exportProfile: "incident_review"
      },
      profile: "incident_review"
    });

    expect(incident.summary).toEqual({
      byCategory: {
        ai_evaluation_regression: 0,
        ai_provider_failover: 1,
        ai_provider_observability: 1
      },
      critical: 1,
      failed: 1,
      passed: 1,
      total: 2
    });
    expect(incident.includedRecordIds).toEqual([
      "ai_ops_evidence_provider_observability_2026_06_25",
      "ai_ops_evidence_provider_failover_2026_06_25"
    ]);
    expect(incident.checklist.join(" ")).toContain("incident commander");

    const procurement = buildAiOperationsEvidenceExport({
      evidence: [passed],
      filters: {
        exportProfile: "procurement"
      },
      profile: "procurement"
    });

    expect(procurement.checklist.join(" ")).toContain("procurement");
    expect(procurement.summary.failed).toBe(0);
  });
});
