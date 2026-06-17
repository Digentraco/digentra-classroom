import { describe, expect, it } from "vitest";
import { buildLocalTrustEvidenceControls } from "./enterpriseLocalTrustControls";
import { buildLocalTrustEvidenceSections } from "./enterpriseLocalTrustSections";
import { buildLocalAuditIntegrityReport } from "./enterpriseLocalReports";
import { buildLocalPolicyRemediationEvidence } from "./enterpriseLocalPolicyRemediation";
import {
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseLegalPrivacySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary
} from "./enterpriseLocalReadModels";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { EnterpriseSnapshot } from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local trust sections", () => {
  it("builds section readiness from explicit trust inputs", () => {
    const snapshot = cloneEnterpriseSnapshot();
    snapshot.sso = {
      ...snapshot.sso,
      status: "not_connected"
    };
    snapshot.dataSubjectRequests = [
      {
        id: "dsr_open",
        tenantId: snapshot.tenant.id,
        studentId: snapshot.students[0]?.id ?? "student_test",
        studentName: snapshot.students[0]?.name ?? "Test Student",
        requesterName: "Parent",
        requestType: "access",
        status: "open",
        reason: "Open student data request.",
        createdAt: "2026-06-15T12:00:00.000Z"
      }
    ];
    snapshot.enterpriseIncidents = [
      {
        id: "incident_sev1",
        tenantId: snapshot.tenant.id,
        title: "Core API outage",
        description: "Core API outage requires response.",
        category: "availability",
        severity: "sev1",
        status: "open",
        impact: "Teachers cannot generate classroom resources.",
        ownerRole: "owner",
        dueAt: "2026-06-15T12:30:00.000Z",
        slaStatus: "breached",
        runbookSteps: [],
        timeline: [],
        createdAt: "2026-06-15T12:00:00.000Z",
        updatedAt: "2026-06-15T12:05:00.000Z"
      }
    ];
    const auditIntegrity = buildLocalAuditIntegrityReport([]);
    const policyRemediationEvidence = buildLocalPolicyRemediationEvidence(snapshot, []);
    const serviceHealthSummary = buildLocalEnterpriseServiceHealthSummary(snapshot);
    const continuitySummary = buildLocalEnterpriseContinuitySummary(snapshot);
    const legalPrivacySummary = buildLocalEnterpriseLegalPrivacySummary(snapshot);
    const supportSlaSummary = buildLocalEnterpriseSupportSlaSummary(snapshot);
    const accessibilitySummary = buildLocalEnterpriseAccessibilitySummary(snapshot);
    const controls = buildLocalTrustEvidenceControls({
      snapshot,
      auditIntegrity,
      policyRemediationEvidence,
      serviceHealthSummary,
      continuitySummary,
      legalPrivacySummary,
      supportSlaSummary,
      accessibilitySummary
    });

    const sections = buildLocalTrustEvidenceSections({
      snapshot,
      controls,
      policyRemediationEvidence,
      serviceHealthSummary,
      continuitySummary,
      legalPrivacySummary,
      supportSlaSummary,
      accessibilitySummary
    });
    const sectionByHeading = new Map(sections.map((section) => [section.heading, section]));
    const expectedLaunchReadinessEvidence =
      `${snapshot.launchReadiness.completedRequiredSteps}/${snapshot.launchReadiness.requiredSteps} ` +
      "launch readiness step(s) complete";

    expect(sectionByHeading.get("Identity and Access")).toMatchObject({
      status: "blocked"
    });
    expect(sectionByHeading.get("Operations and Incident Response")).toMatchObject({
      status: "blocked"
    });
    expect(sectionByHeading.get("Data and Privacy")).toMatchObject({
      status: "needs_attention"
    });
    expect(sectionByHeading.get("Classroom Delivery Safety")?.evidence).toEqual(
      expect.arrayContaining([expectedLaunchReadinessEvidence])
    );
  });
});
