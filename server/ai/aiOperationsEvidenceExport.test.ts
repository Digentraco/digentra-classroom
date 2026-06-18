import { describe, expect, it } from "vitest";
import {
  buildEnterpriseAiOperationsEvidenceExport
} from "./aiOperationsEvidenceExport";
import type { EnterpriseAiOperationsEvidenceRecord } from "../../src/features/enterprise/enterpriseAiJobs";

function evidenceRecord(
  input: Partial<EnterpriseAiOperationsEvidenceRecord> = {}
): EnterpriseAiOperationsEvidenceRecord {
  return {
    category: "ai_evaluation_regression",
    checks: {
      failed: [],
      passed: 7,
      total: 7
    },
    completedAt: "2026-06-18T10:00:00.000Z",
    evidence: ["Evidence archived."],
    generatedAt: "2026-06-18T10:00:00.000Z",
    id: "ai_evidence_1",
    incidentUse: "Incident review.",
    recommendations: ["Attach to procurement."],
    releaseGate: "verify:enterprise-ai-eval-failover",
    severity: "info",
    sourceAction: "ai_operations_evidence_archive",
    sourceEntityId: "verify:enterprise-ai-eval-failover",
    sourceEntityType: "enterprise_readiness_report",
    sourceReport: {
      path: "work/enterprise-ai-eval-failover-report.json",
      sha256: "sha256:abc"
    },
    status: "passed",
    tenantId: "tenant_prod",
    title: "AI evaluation regression evidence",
    ...input
  };
}

describe("AI operations evidence export", () => {
  it("builds a procurement export bundle with filter echo and category summary", () => {
    const exportBundle = buildEnterpriseAiOperationsEvidenceExport({
      evidence: [
        evidenceRecord(),
        evidenceRecord({
          category: "ai_provider_failover",
          id: "ai_evidence_2",
          title: "AI provider failover evidence"
        })
      ],
      filters: {
        exportProfile: "procurement",
        limit: 50,
        status: "passed"
      },
      generatedAt: "2026-06-18T12:00:00.000Z",
      profile: "procurement"
    });

    expect(exportBundle).toMatchObject({
      filters: {
        exportProfile: "procurement",
        status: "passed"
      },
      includedRecordIds: ["ai_evidence_1", "ai_evidence_2"],
      profile: "procurement",
      summary: {
        byCategory: {
          ai_evaluation_regression: 1,
          ai_provider_failover: 1,
          ai_provider_observability: 0
        },
        failed: 0,
        passed: 2,
        total: 2
      }
    });
    expect(exportBundle.checklist.join(" ")).toContain("Procurement packet can cite");
  });

  it("surfaces failed critical evidence in incident-review exports", () => {
    const exportBundle = buildEnterpriseAiOperationsEvidenceExport({
      evidence: [
        evidenceRecord({
          checks: {
            failed: ["provider-failover-policy"],
            passed: 2,
            total: 3
          },
          category: "ai_provider_failover",
          id: "ai_evidence_failed",
          severity: "critical",
          status: "failed"
        })
      ],
      filters: {
        exportProfile: "incident_review",
        status: "failed"
      },
      generatedAt: "2026-06-18T12:00:00.000Z",
      profile: "incident_review"
    });

    expect(exportBundle.summary).toMatchObject({
      critical: 1,
      failed: 1,
      passed: 0,
      total: 1
    });
    expect(exportBundle.checklist.join(" ")).toContain("incident commander review");
  });
});
