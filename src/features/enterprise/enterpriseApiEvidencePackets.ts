import { ENTERPRISE_ACTOR_ID } from "@/config/appConfig";
import {
  buildLocalAiSafetyEvaluationSummary,
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseLegalPrivacySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary
} from "./enterpriseLocalReadModels";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { localEnterpriseState } from "./enterpriseApiLocalState";
import { buildLocalPolicyRemediationEvidence } from "./enterpriseLocalPolicyRemediation";
import {
  buildLocalAuditIntegrityReport,
  buildLocalReviewTaskQueueSummary,
  buildLocalUsageReport
} from "./enterpriseLocalReports";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { buildLocalRiskRemediationPlanFromAudit } from "./enterpriseLocalRiskRemediationPlan";
import { buildLocalLaunchApprovalGate as buildLocalLaunchApprovalGateFromInputs } from "./enterpriseLocalLaunchApprovalGate";
import {
  buildLocalLaunchEvidencePacket as buildLocalLaunchEvidencePacketFromInputs
} from "./enterpriseLocalLaunchEvidence";
import {
  buildLocalRenewalEvidencePacket as buildLocalRenewalEvidencePacketFromInputs
} from "./enterpriseLocalRenewalEvidence";
import {
  buildLocalTrustEvidencePacket as buildLocalTrustEvidencePacketFromInputs
} from "./enterpriseLocalTrustEvidence";
import {
  buildLocalProcurementReadinessPacket as buildLocalProcurementReadinessPacketFromInputs
} from "./enterpriseLocalProcurementReadiness";
import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseReportPeriodInput,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  LaunchEvidencePacket
} from "./types";

export function buildLocalRenewalEvidencePacket(
  input?: EnterpriseReportPeriodInput
): EnterpriseRenewalEvidencePacket {
  const normalizedSnapshot = recomputeApprovalQueue(localEnterpriseState.snapshot);
  const report = buildLocalUsageReport(
    localEnterpriseState.snapshot,
    localEnterpriseState.auditLog,
    input
  );
  const riskRegister = buildLocalEnterpriseRiskRegister(normalizedSnapshot);
  const riskRemediationPlan = buildLocalRiskRemediationPlanFromAudit({
    snapshot: normalizedSnapshot,
    register: riskRegister,
    auditLog: localEnterpriseState.auditLog,
    actorId: ENTERPRISE_ACTOR_ID
  });
  const policyRemediationEvidence = buildLocalPolicyRemediationEvidence(
    normalizedSnapshot,
    localEnterpriseState.auditLog
  );

  return buildLocalRenewalEvidencePacketFromInputs({
    snapshot: normalizedSnapshot,
    usageReport: report,
    riskRegister,
    riskRemediationPlan,
    policyRemediationEvidence,
    auditIntegrity: buildLocalAuditIntegrityReport(localEnterpriseState.auditLog)
  });
}

export function buildLocalLaunchEvidencePacketForState(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): LaunchEvidencePacket {
  const normalizedSnapshot = recomputeApprovalQueue(snapshot);
  const riskRegister = buildLocalEnterpriseRiskRegister(normalizedSnapshot);
  const riskRemediationPlan = buildLocalRiskRemediationPlanFromAudit({
    snapshot: normalizedSnapshot,
    register: riskRegister,
    auditLog,
    actorId: ENTERPRISE_ACTOR_ID
  });
  const policyRemediationEvidence = buildLocalPolicyRemediationEvidence(
    normalizedSnapshot,
    auditLog
  );
  const auditIntegrity = buildLocalAuditIntegrityReport(auditLog);
  const approvalGate = buildLocalLaunchApprovalGateFromInputs({
    snapshot: normalizedSnapshot,
    auditLog,
    riskRegister,
    riskRemediationPlan,
    policyRemediationEvidence,
    auditIntegrity
  });

  return buildLocalLaunchEvidencePacketFromInputs({
    snapshot: normalizedSnapshot,
    auditLog,
    approvalGate,
    policyRemediationEvidence,
    auditIntegrity,
    reviewQueue: buildLocalReviewTaskQueueSummary(normalizedSnapshot),
    aiSafety: buildLocalAiSafetyEvaluationSummary(normalizedSnapshot)
  });
}

export function buildLocalLaunchEvidencePacket(): LaunchEvidencePacket {
  return buildLocalLaunchEvidencePacketForState(
    localEnterpriseState.snapshot,
    localEnterpriseState.auditLog
  );
}

export function buildLocalTrustEvidencePacket(): EnterpriseTrustEvidencePacket {
  const normalizedSnapshot = recomputeApprovalQueue(localEnterpriseState.snapshot);
  const auditIntegrity = buildLocalAuditIntegrityReport(localEnterpriseState.auditLog);
  const policyRemediationEvidence = buildLocalPolicyRemediationEvidence(
    normalizedSnapshot,
    localEnterpriseState.auditLog
  );

  return buildLocalTrustEvidencePacketFromInputs({
    snapshot: normalizedSnapshot,
    auditIntegrity,
    policyRemediationEvidence,
    serviceHealthSummary: buildLocalEnterpriseServiceHealthSummary(normalizedSnapshot),
    continuitySummary: buildLocalEnterpriseContinuitySummary(normalizedSnapshot),
    legalPrivacySummary: buildLocalEnterpriseLegalPrivacySummary(normalizedSnapshot),
    supportSlaSummary: buildLocalEnterpriseSupportSlaSummary(normalizedSnapshot),
    accessibilitySummary: buildLocalEnterpriseAccessibilitySummary(normalizedSnapshot)
  });
}

export function buildLocalEnterpriseProcurementReadinessPacket(): EnterpriseProcurementReadinessPacket {
  const normalizedSnapshot = recomputeApprovalQueue(localEnterpriseState.snapshot);
  const auditIntegrity = buildLocalAuditIntegrityReport(localEnterpriseState.auditLog);
  const trustEvidence = buildLocalTrustEvidencePacket();

  return buildLocalProcurementReadinessPacketFromInputs({
    snapshot: normalizedSnapshot,
    auditIntegrity,
    trustEvidence,
    legalPrivacy: buildLocalEnterpriseLegalPrivacySummary(normalizedSnapshot),
    accessibility: buildLocalEnterpriseAccessibilitySummary(normalizedSnapshot),
    supportSla: buildLocalEnterpriseSupportSlaSummary(normalizedSnapshot),
    serviceHealth: buildLocalEnterpriseServiceHealthSummary(normalizedSnapshot),
    continuity: buildLocalEnterpriseContinuitySummary(normalizedSnapshot)
  });
}
