import type {
  CreateDataExportRequestInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import { buildEnterpriseDeviceRevocationQueue } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";

export interface EnterpriseEvidenceBundleRecordCountPacket {
  launchEvidence: LaunchEvidencePacket;
  procurementReadiness: EnterpriseProcurementReadinessPacket;
  renewalEvidence: EnterpriseRenewalEvidencePacket;
  trustEvidence: EnterpriseTrustEvidencePacket;
}

export function recordCountForDataExport(
  snapshot: EnterpriseSnapshot,
  input: CreateDataExportRequestInput
): number {
  if (input.scope === "audit") {
    return snapshot.policyDecisions.length + snapshot.policyViolations.length;
  }

  if (input.scope === "students") {
    if (input.studentId) {
      return snapshot.students.some((student) => student.id === input.studentId) ? 1 : 0;
    }

    if (input.organizationUnitId) {
      return snapshot.students.filter(
        (student) => student.organizationUnitId === input.organizationUnitId
      ).length;
    }

    return snapshot.students.length;
  }

  if (input.scope === "resources") {
    return snapshot.assignments.filter((assignment) => assignment.resource).length + snapshot.templates.length;
  }

  return (
    snapshot.teachers.length +
    snapshot.students.length +
    snapshot.classrooms.length +
    snapshot.assignments.length +
    snapshot.approvals.length +
    snapshot.templates.length
  );
}

export function recordCountForRenewalEvidence(packet: EnterpriseRenewalEvidencePacket): number {
  return (
    packet.executiveSummary.length +
    packet.proofPoints.length +
    packet.risks.length +
    packet.requiredActions.length +
    packet.sections.reduce((total, section) => total + section.items.length, 0) +
    packet.riskRegister.items.length +
    packet.policyRemediationEvidence.items.length +
    packet.auditIntegrity.totalEntries +
    (packet.riskRemediationPlan?.actions.length ?? 0)
  );
}

export function recordCountForLaunchEvidence(packet: LaunchEvidencePacket): number {
  return (
    packet.evidenceItems.length +
    packet.auditTrail.length +
    packet.recommendedActions.length +
    packet.approvalGate.requirements.length +
    packet.policyRemediationEvidence.items.length +
    packet.auditIntegrity.totalEntries +
    packet.customerSuccessHandoff.recommendedActions.length
  );
}

export function recordCountForTrustEvidence(packet: EnterpriseTrustEvidencePacket): number {
  return (
    packet.executiveSummary.length +
    packet.controls.length +
    packet.recommendedActions.length +
    packet.sections.reduce(
      (total, section) => total + 1 + section.evidence.length + (section.risks?.length ?? 0),
      0
    ) +
    packet.auditIntegrity.totalEntries
  );
}

export function recordCountForProcurementReadiness(
  packet: EnterpriseProcurementReadinessPacket
): number {
  return (
    packet.buyerSummary.length +
    packet.evidenceItems.reduce((total, item) => total + 1 + item.evidence.length + (item.action ? 1 : 0), 0) +
    packet.requiredActions.length +
    packet.legalPrivacy.documents.length +
    packet.accessibility.artifacts.length +
    packet.supportSla.cases.length +
    packet.serviceHealth.checks.length +
    packet.continuity.backups.length +
    packet.continuity.restoreDrills.length +
    packet.auditIntegrity.totalEntries
  );
}

export function recordCountForEnterpriseEvidenceBundle(
  packet: EnterpriseEvidenceBundleRecordCountPacket
): number {
  return (
    1 +
    recordCountForLaunchEvidence(packet.launchEvidence) +
    recordCountForRenewalEvidence(packet.renewalEvidence) +
    recordCountForTrustEvidence(packet.trustEvidence) +
    recordCountForProcurementReadiness(packet.procurementReadiness)
  );
}

export function recordCountForLaunchOperations(snapshot: EnterpriseSnapshot): number {
  return (
    1 +
    snapshot.launchSlaDigests.length +
    snapshot.launchWorkOrders.reduce(
      (total, workOrder) =>
        total +
        1 +
        (workOrder.assignmentHistory?.length ?? 0) +
        (workOrder.escalationHistory?.length ?? 0) +
        (workOrder.slaEvents?.length ?? 0),
      0
    )
  );
}

export function recordCountForAccessReviewEvidence(
  snapshot: EnterpriseSnapshot,
  deviceRevocationQueueLength = buildEnterpriseDeviceRevocationQueue(snapshot.sessions).length
): number {
  return (
    1 +
    snapshot.accessReviews.reduce(
      (total, review) => total + 1 + review.findings.length,
      0
    ) +
    deviceRevocationQueueLength +
    snapshot.reportExports.filter((reportExport) =>
      ["access_review_evidence", "trust_evidence", "renewal_evidence", "enterprise_evidence_bundle"].includes(
        reportExport.reportType
      )
    ).length
  );
}
