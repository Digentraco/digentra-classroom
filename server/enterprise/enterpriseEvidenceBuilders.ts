import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import { buildEnterpriseAccessibilitySummary } from "./enterpriseAccessibility";
import { buildEnterpriseContinuitySummary } from "./enterpriseContinuity";
import { enterpriseIncidentSlaStatus } from "./enterpriseIncidentReadModel";
import { buildEnterpriseLaunchEvidencePacket as buildEnterpriseLaunchEvidencePacketModel } from "./enterpriseLaunchEvidence";
import { buildEnterpriseLegalPrivacySummary } from "./enterpriseLegalPrivacy";
import { buildEnterpriseProcurementReadinessPacket as buildEnterpriseProcurementReadinessPacketModel } from "./enterpriseProcurementReadiness";
import { buildEnterpriseRiskRegister as buildEnterpriseRiskRegisterModel } from "./enterpriseRiskRegister";
import { buildEnterpriseServiceHealthSummary } from "./enterpriseServiceHealth";
import { buildEnterpriseSupportSlaSummary } from "./enterpriseSupportSla";
import { buildEnterpriseTrustEvidencePacket as buildEnterpriseTrustEvidencePacketModel } from "./enterpriseTrustEvidence";

export function buildEnterpriseRiskRegister(
  snapshot: EnterpriseSnapshot
): EnterpriseRiskRegister {
  return buildEnterpriseRiskRegisterModel(snapshot, {
    buildAccessibilitySummary: buildEnterpriseAccessibilitySummary,
    buildContinuitySummary: buildEnterpriseContinuitySummary,
    buildLegalPrivacySummary: buildEnterpriseLegalPrivacySummary,
    buildSupportSlaSummary: buildEnterpriseSupportSlaSummary,
    incidentSlaStatus: enterpriseIncidentSlaStatus
  });
}

export function buildEnterpriseLaunchEvidencePacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): LaunchEvidencePacket {
  return buildEnterpriseLaunchEvidencePacketModel(
    snapshot,
    auditLog,
    buildEnterpriseRiskRegister
  );
}

export function buildEnterpriseTrustEvidencePacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): EnterpriseTrustEvidencePacket {
  return buildEnterpriseTrustEvidencePacketModel(snapshot, auditLog, {
    buildAccessibilitySummary: buildEnterpriseAccessibilitySummary,
    buildContinuitySummary: buildEnterpriseContinuitySummary,
    buildLegalPrivacySummary: buildEnterpriseLegalPrivacySummary,
    buildServiceHealthSummary: buildEnterpriseServiceHealthSummary,
    buildSupportSlaSummary: buildEnterpriseSupportSlaSummary,
    getIncidentSlaStatus: enterpriseIncidentSlaStatus
  });
}

export function buildEnterpriseProcurementReadinessPacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): EnterpriseProcurementReadinessPacket {
  return buildEnterpriseProcurementReadinessPacketModel(snapshot, auditLog, {
    buildAccessibilitySummary: buildEnterpriseAccessibilitySummary,
    buildContinuitySummary: buildEnterpriseContinuitySummary,
    buildLegalPrivacySummary: buildEnterpriseLegalPrivacySummary,
    buildServiceHealthSummary: buildEnterpriseServiceHealthSummary,
    buildSupportSlaSummary: buildEnterpriseSupportSlaSummary,
    buildTrustEvidencePacket: buildEnterpriseTrustEvidencePacket
  });
}
