import { buildAuditIntegrityReport } from "./auditIntegrity";
import {
  enterpriseStorageServiceAction,
  enterpriseStorageServiceEvidence
} from "./enterpriseServiceHealth";
import type {
  AuditLogEntry,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket
} from "../../src/features/enterprise/types";

export interface EnterpriseProcurementReadinessDependencies {
  buildAccessibilitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseAccessibilitySummary;
  buildContinuitySummary: (snapshot: EnterpriseSnapshot) => EnterpriseContinuitySummary;
  buildLegalPrivacySummary: (snapshot: EnterpriseSnapshot) => EnterpriseLegalPrivacySummary;
  buildServiceHealthSummary: (snapshot: EnterpriseSnapshot) => EnterpriseServiceHealthSummary;
  buildSupportSlaSummary: (snapshot: EnterpriseSnapshot) => EnterpriseSupportSlaSummary;
  buildTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
}

export function procurementStatusFromItems(
  items: EnterpriseProcurementReadinessPacket["evidenceItems"]
): EnterpriseProcurementReadinessPacket["status"] {
  if (items.some((item) => item.status === "blocked")) {
    return "blocked";
  }

  return items.some((item) => item.status === "needs_attention") ? "needs_attention" : "ready";
}

export function procurementEvidenceStatus(
  blocked: boolean,
  needsAttention: boolean
): EnterpriseProcurementReadinessPacket["status"] {
  if (blocked) {
    return "blocked";
  }

  return needsAttention ? "needs_attention" : "ready";
}

export function buildEnterpriseProcurementReadinessPacket(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  dependencies: EnterpriseProcurementReadinessDependencies
): EnterpriseProcurementReadinessPacket {
  const auditIntegrity = buildAuditIntegrityReport(auditLog);
  const trustEvidence = dependencies.buildTrustEvidencePacket(snapshot, auditLog);
  const legalPrivacy = dependencies.buildLegalPrivacySummary(snapshot);
  const accessibility = dependencies.buildAccessibilitySummary(snapshot);
  const supportSla = dependencies.buildSupportSlaSummary(snapshot);
  const serviceHealth = dependencies.buildServiceHealthSummary(snapshot);
  const storageServiceEvidence = enterpriseStorageServiceEvidence(serviceHealth);
  const storageServiceAction = enterpriseStorageServiceAction(serviceHealth);
  const continuity = dependencies.buildContinuitySummary(snapshot);
  const ssoReady = snapshot.sso.status === "connected" && snapshot.sso.enforcedForStaff;
  const dataReady =
    snapshot.securityPolicy.dataRetentionDays > 0 &&
    snapshot.securityPolicy.allowedEmailDomains.length > 0;
  const evidenceItems: EnterpriseProcurementReadinessPacket["evidenceItems"] = [
    {
      id: "procurement_trust_evidence",
      label: "Trust evidence bundle",
      status: trustEvidence.status,
      ownerRole: "owner",
      evidence: [
        `${trustEvidence.score} trust score`,
        `${trustEvidence.controls.filter((control) => control.status === "met").length}/${trustEvidence.controls.length} control(s) met`
      ],
      action: trustEvidence.recommendedActions[0]
    },
    {
      id: "procurement_legal_privacy",
      label: "Legal and privacy documents",
      status: legalPrivacy.status,
      ownerRole: "owner",
      evidence: [
        `${legalPrivacy.accepted}/${legalPrivacy.documentsTotal} legal document(s) accepted`,
        `${legalPrivacy.pending} pending, ${legalPrivacy.expired} expired`
      ],
      action: legalPrivacy.recommendedActions[0]
    },
    {
      id: "procurement_accessibility",
      label: "Accessibility and inclusion evidence",
      status: accessibility.status,
      ownerRole: "school_admin",
      evidence: [
        `${accessibility.ready}/${accessibility.artifactsTotal} accessibility artifact(s) ready`,
        `${accessibility.blocked} blocker(s), ${accessibility.needsReview} review item(s)`
      ],
      action: accessibility.recommendedActions[0]
    },
    {
      id: "procurement_support_sla",
      label: "Support SLA evidence",
      status: supportSla.status,
      ownerRole: "school_admin",
      evidence: [
        `${supportSla.active} active support case(s)`,
        `${supportSla.breached} breached, ${supportSla.dueSoon} due soon`
      ],
      action: supportSla.recommendedActions[0]
    },
    {
      id: "procurement_service_health",
      label: "Platform service health",
      status: procurementEvidenceStatus(serviceHealth.down > 0, serviceHealth.degraded > 0),
      ownerRole: "owner",
      evidence: [
        `${serviceHealth.operational}/${serviceHealth.servicesTotal} service(s) operational`,
        `${serviceHealth.degraded} degraded, ${serviceHealth.down} down`,
        `${serviceHealth.averageUptimePercent}% average uptime`,
        ...storageServiceEvidence
      ],
      action: storageServiceAction ?? serviceHealth.recommendedActions[0]
    },
    {
      id: "procurement_continuity",
      label: "Backup and restore continuity",
      status: continuity.status,
      ownerRole: "owner",
      evidence: [
        `${continuity.completedBackups}/${continuity.backupRuns} backup run(s) completed`,
        `Latest restore drill ${continuity.latestRestoreDrillStatus ?? "missing"}`
      ],
      action: continuity.recommendedActions[0]
    },
    {
      id: "procurement_identity",
      label: "Staff identity controls",
      status: procurementEvidenceStatus(!ssoReady, false),
      ownerRole: "owner",
      evidence: [
        `${snapshot.sso.provider} ${snapshot.sso.status}`,
        snapshot.sso.enforcedForStaff ? "Staff SSO enforced" : "Staff SSO not enforced"
      ],
      action: ssoReady ? undefined : "Connect and enforce staff SSO before procurement sign-off."
    },
    {
      id: "procurement_data_controls",
      label: "Data retention and domain controls",
      status: procurementEvidenceStatus(!dataReady, false),
      ownerRole: "school_admin",
      evidence: [
        `${snapshot.securityPolicy.dataRetentionDays} day retention policy`,
        `${snapshot.securityPolicy.allowedEmailDomains.length} allowed email domain(s)`
      ],
      action: dataReady ? undefined : "Set explicit retention and allowed-domain controls."
    },
    {
      id: "procurement_audit_integrity",
      label: "Audit integrity",
      status: procurementEvidenceStatus(!auditIntegrity.valid, false),
      ownerRole: "owner",
      evidence: [
        `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} audit event(s) sealed`,
        auditIntegrity.latestHash ? `latest hash ${auditIntegrity.latestHash.slice(0, 16)}` : "no audit hash"
      ],
      action: auditIntegrity.valid ? undefined : auditIntegrity.firstInvalidReason ?? "Review audit integrity."
    }
  ];
  const status = procurementStatusFromItems(evidenceItems);
  const blocked = evidenceItems.filter((item) => item.status === "blocked").length;
  const needsAttention = evidenceItems.filter((item) => item.status === "needs_attention").length;
  const score = Math.max(0, Math.min(100, trustEvidence.score - blocked * 8 - needsAttention * 3));
  const requiredActions = evidenceItems
    .map((item) => item.action)
    .filter((action): action is string => Boolean(action))
    .slice(0, 8);

  return {
    tenantId: snapshot.tenant.id,
    tenantName: snapshot.tenant.name,
    generatedAt: new Date().toISOString(),
    status,
    score,
    buyerSummary: [
      `${snapshot.tenant.name} procurement posture is ${status.replace(/_/g, " ")} with a score of ${score}.`,
      `${evidenceItems.length - blocked - needsAttention}/${evidenceItems.length} procurement evidence item(s) are ready.`,
      `${legalPrivacy.accepted}/${legalPrivacy.documentsTotal} legal/privacy document(s), ${accessibility.ready}/${accessibility.artifactsTotal} accessibility artifact(s), and ${supportSla.breached} breached support SLA(s).`
    ],
    evidenceItems,
    requiredActions,
    legalPrivacy,
    accessibility,
    supportSla,
    serviceHealth,
    continuity,
    auditIntegrity,
    trustEvidenceScore: trustEvidence.score
  };
}
