import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import {
  recordCountForDataExport,
  recordCountForEnterpriseEvidenceBundle,
  recordCountForLaunchEvidence,
  recordCountForLaunchOperations,
  recordCountForProcurementReadiness,
  recordCountForRenewalEvidence,
  recordCountForTrustEvidence
} from "./enterpriseEvidenceRecordCounts";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

describe("enterprise evidence record counts", () => {
  it("counts data export records by requested scope", () => {
    const snapshot = snapshotFixture();
    const student = snapshot.students[0];

    expect(recordCountForDataExport(snapshot, { format: "json", scope: "students" })).toBe(
      snapshot.students.length
    );
    expect(
      recordCountForDataExport(snapshot, {
        format: "json",
        scope: "students",
        studentId: student.id
      })
    ).toBe(1);
    expect(
      recordCountForDataExport(snapshot, {
        format: "json",
        organizationUnitId: student.organizationUnitId,
        scope: "students"
      })
    ).toBe(
      snapshot.students.filter((item) => item.organizationUnitId === student.organizationUnitId).length
    );
    expect(recordCountForDataExport(snapshot, { format: "json", scope: "audit" })).toBe(
      snapshot.policyDecisions.length + snapshot.policyViolations.length
    );
    expect(recordCountForDataExport(snapshot, { format: "json", scope: "resources" })).toBe(
      snapshot.assignments.filter((assignment) => assignment.resource).length + snapshot.templates.length
    );
  });

  it("counts launch operations rows including nested work-order histories", () => {
    const snapshot = snapshotFixture();
    const firstWorkOrder = snapshot.launchWorkOrders[0];

    const recordCount = recordCountForLaunchOperations({
      ...snapshot,
      launchSlaDigests: [{ ...snapshot.launchSlaDigests[0] }],
      launchWorkOrders: [
        {
          ...firstWorkOrder,
          assignmentHistory: [
            {
              actorId: "user_001",
              actorName: "Unit Test Admin",
              createdAt: "2026-06-14T00:00:00.000Z",
              id: "assignment_event",
              nextOwnerName: "Next Owner",
              nextOwnerUserId: "user_002"
            }
          ],
          escalationHistory: [
            {
              actorId: "user_001",
              actorName: "Unit Test Admin",
              createdAt: "2026-06-14T01:00:00.000Z",
              id: "escalation_event",
              level: 1,
              reason: "Unit test escalation"
            }
          ],
          slaEvents: [
            {
              actorId: "user_001",
              actorName: "Unit Test Admin",
              createdAt: "2026-06-14T02:00:00.000Z",
              id: "sla_event",
              message: "Due soon",
              type: "due_soon"
            }
          ]
        }
      ]
    });

    expect(recordCount).toBe(6);
  });

  it("counts each enterprise evidence packet from visible rows and nested evidence", () => {
    const trustPacket = {
      auditIntegrity: { totalEntries: 2 },
      controls: [{ id: "control_1" }, { id: "control_2" }],
      executiveSummary: ["summary"],
      recommendedActions: ["action"],
      sections: [
        { evidence: ["a", "b"], risks: ["risk"] },
        { evidence: ["c"] }
      ]
    } as unknown as EnterpriseTrustEvidencePacket;
    const procurementPacket = {
      accessibility: { artifacts: [{ id: "a11y" }] },
      auditIntegrity: { totalEntries: 3 },
      buyerSummary: ["summary"],
      continuity: { backups: [{ id: "backup" }], restoreDrills: [{ id: "drill" }] },
      evidenceItems: [
        { evidence: ["one", "two"], action: "act" },
        { evidence: ["three"] }
      ],
      legalPrivacy: { documents: [{ id: "doc" }] },
      requiredActions: ["required"],
      serviceHealth: { checks: [{ id: "service" }] },
      supportSla: { cases: [{ id: "case" }] }
    } as unknown as EnterpriseProcurementReadinessPacket;
    const launchPacket = {
      approvalGate: { requirements: [{ id: "gate" }] },
      auditIntegrity: { totalEntries: 4 },
      auditTrail: [{ id: "audit" }],
      customerSuccessHandoff: { recommendedActions: ["handoff"] },
      evidenceItems: [{ id: "evidence" }, { id: "evidence_2" }],
      policyRemediationEvidence: { items: [{ id: "policy" }] },
      recommendedActions: ["launch action"]
    } as unknown as LaunchEvidencePacket;
    const renewalPacket = {
      auditIntegrity: { totalEntries: 5 },
      executiveSummary: ["summary"],
      policyRemediationEvidence: { items: [{ id: "policy" }] },
      proofPoints: ["proof"],
      requiredActions: ["required"],
      riskRegister: { items: [{ id: "risk" }] },
      riskRemediationPlan: { actions: [{ riskId: "risk" }] },
      risks: [{ id: "risk" }],
      sections: [{ items: ["one", "two"] }]
    } as unknown as EnterpriseRenewalEvidencePacket;

    expect(recordCountForTrustEvidence(trustPacket)).toBe(12);
    expect(recordCountForProcurementReadiness(procurementPacket)).toBe(17);
    expect(recordCountForLaunchEvidence(launchPacket)).toBe(11);
    expect(recordCountForRenewalEvidence(renewalPacket)).toBe(14);
    expect(
      recordCountForEnterpriseEvidenceBundle({
        launchEvidence: launchPacket,
        procurementReadiness: procurementPacket,
        renewalEvidence: renewalPacket,
        trustEvidence: trustPacket
      })
    ).toBe(55);
  });
});
