import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchEvidencePacket,
  SignOffTenantLaunchInput
} from "./types";

export interface RunLocalTenantLaunchSignOffInput {
  input: SignOffTenantLaunchInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  buildLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => LaunchEvidencePacket;
}

export interface RunLocalTenantLaunchSignOffResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  packet: LaunchEvidencePacket;
}

export class LocalTenantLaunchSignOffError extends EnterpriseApiError {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];

  constructor(message: string, snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) {
    super(message);
    this.name = "LocalTenantLaunchSignOffError";
    this.snapshot = snapshot;
    this.auditLog = auditLog;
  }
}

function rejectSignOff(
  message: string,
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): never {
  throw new LocalTenantLaunchSignOffError(message, snapshot, auditLog);
}

export function runLocalTenantLaunchSignOff({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry,
  buildLaunchEvidencePacket
}: RunLocalTenantLaunchSignOffInput): RunLocalTenantLaunchSignOffResult {
  const normalizedSnapshot = recomputeApprovalQueue(snapshot);
  const existingPacket = buildLaunchEvidencePacket(normalizedSnapshot, auditLog);

  if (existingPacket.ownerSignOff.status === "signed_off") {
    return {
      snapshot: normalizedSnapshot,
      auditLog,
      packet: existingPacket
    };
  }

  if (existingPacket.approvalGate.status === "blocked") {
    rejectSignOff(
      `Launch approval gate is blocked: ${existingPacket.approvalGate.recommendedActions.slice(0, 2).join(" ")}`,
      normalizedSnapshot,
      auditLog
    );
  }

  if (existingPacket.approvalGate.warnings > 0 && !input.acknowledgeWarnings) {
    rejectSignOff("Acknowledge launch warnings before sign-off.", normalizedSnapshot, auditLog);
  }

  if (existingPacket.approvalGate.criticalRisks > 0 && !input.acknowledgeCriticalRisks) {
    rejectSignOff(
      "Acknowledge critical enterprise risks and remediation evidence before sign-off.",
      normalizedSnapshot,
      auditLog
    );
  }

  const nextSnapshot = recomputeApprovalQueue({
    ...normalizedSnapshot,
    customerSuccessPlan: {
      ...normalizedSnapshot.customerSuccessPlan,
      lifecycleStage: "adoption",
      updatedAt: now
    }
  });
  const nextAuditLog = [
    createAuditLogEntry("tenant.launch.signed_off", "enterprise", nextSnapshot.tenant.id, {
      note: input.note?.trim() || null,
      warningsAcknowledged: Boolean(input.acknowledgeWarnings),
      criticalRisksAcknowledged: Boolean(input.acknowledgeCriticalRisks),
      approvalGateStatus: existingPacket.approvalGate.status,
      criticalRisks: existingPacket.approvalGate.criticalRisks,
      remediationActions: existingPacket.approvalGate.remediationActions,
      blockers: nextSnapshot.launchReadiness.blockers,
      warnings: nextSnapshot.launchReadiness.warnings,
      lifecycleStage: "adoption"
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    packet: buildLaunchEvidencePacket(nextSnapshot, nextAuditLog)
  };
}
