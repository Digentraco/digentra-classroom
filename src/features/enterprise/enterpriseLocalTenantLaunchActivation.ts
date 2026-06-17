import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { buildLocalRiskRemediationPlanFromAudit } from "./enterpriseLocalRiskRemediationPlan";
import type {
  ActivateTenantLaunchInput,
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalTenantLaunchActivationInput {
  input?: ActivateTenantLaunchInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  actorId: string;
  recomputeSnapshot?: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
  buildRiskRegister?: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;
  buildRiskRemediationPlanFromAudit?: (input: {
    snapshot: EnterpriseSnapshot;
    register: EnterpriseRiskRegister;
    auditLog: AuditLogEntry[];
    actorId: string;
  }) => EnterpriseRiskRemediationPlan | undefined;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalTenantLaunchActivationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export class LocalTenantLaunchActivationError extends EnterpriseApiError {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];

  constructor(message: string, snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) {
    super(message);
    this.name = "LocalTenantLaunchActivationError";
    this.snapshot = snapshot;
    this.auditLog = auditLog;
  }
}

function rejectActivation(
  message: string,
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): never {
  throw new LocalTenantLaunchActivationError(message, snapshot, auditLog);
}

export function runLocalTenantLaunchActivation({
  input = {},
  snapshot,
  auditLog,
  actorId,
  recomputeSnapshot = recomputeApprovalQueue,
  buildRiskRegister = buildLocalEnterpriseRiskRegister,
  buildRiskRemediationPlanFromAudit: buildRiskRemediationPlan = buildLocalRiskRemediationPlanFromAudit,
  createAuditLogEntry
}: RunLocalTenantLaunchActivationInput): RunLocalTenantLaunchActivationResult {
  const normalizedSnapshot = recomputeSnapshot(snapshot);

  if (normalizedSnapshot.tenant.status === "active") {
    return {
      snapshot: normalizedSnapshot,
      auditLog
    };
  }

  if (!normalizedSnapshot.launchReadiness.ready) {
    const blockedChecks = normalizedSnapshot.launchReadiness.checks
      .filter((check) => check.blocking && check.status === "blocked")
      .map((check) => check.title);
    const nextAuditLog = [
      createAuditLogEntry("tenant.launch.blocked", "enterprise", normalizedSnapshot.tenant.id, {
        blockers: normalizedSnapshot.launchReadiness.blockers,
        warnings: normalizedSnapshot.launchReadiness.warnings,
        blockedChecks: blockedChecks.slice(0, 5).join("; ")
      }),
      ...auditLog
    ];

    rejectActivation(
      `Tenant launch is blocked: ${blockedChecks.slice(0, 3).join(", ") || "readiness checks failed"}.`,
      normalizedSnapshot,
      nextAuditLog
    );
  }

  const warningChecks = normalizedSnapshot.launchReadiness.checks
    .filter((check) => check.status === "warning")
    .map((check) => check.title);

  if (normalizedSnapshot.launchReadiness.warnings > 0 && !input.acknowledgeWarnings) {
    const nextAuditLog = [
      createAuditLogEntry(
        "tenant.launch.warning_acknowledgement_required",
        "enterprise",
        normalizedSnapshot.tenant.id,
        {
          warnings: normalizedSnapshot.launchReadiness.warnings,
          warningChecks: warningChecks.slice(0, 5).join("; ")
        }
      ),
      ...auditLog
    ];

    rejectActivation(
      `Tenant launch has ${normalizedSnapshot.launchReadiness.warnings} warning gate(s). Acknowledge warnings before activation.`,
      normalizedSnapshot,
      nextAuditLog
    );
  }

  const riskRegister = buildRiskRegister(normalizedSnapshot);
  const riskRemediationPlan = buildRiskRemediationPlan({
    snapshot: normalizedSnapshot,
    register: riskRegister,
    auditLog,
    actorId
  });

  if (riskRegister.critical > 0 && !riskRemediationPlan?.actions.length) {
    const nextAuditLog = [
      createAuditLogEntry("tenant.launch.blocked", "enterprise", normalizedSnapshot.tenant.id, {
        blockers: normalizedSnapshot.launchReadiness.blockers,
        warnings: normalizedSnapshot.launchReadiness.warnings,
        criticalRisks: riskRegister.critical,
        remediationActions: 0,
        approvalGateStatus: "blocked",
        blockedChecks: "Critical enterprise risks require remediation evidence."
      }),
      ...auditLog
    ];

    rejectActivation(
      "Tenant launch is blocked: create a critical risk remediation plan before activation.",
      normalizedSnapshot,
      nextAuditLog
    );
  }

  const nextSnapshot = recomputeSnapshot({
    ...normalizedSnapshot,
    tenant: {
      ...normalizedSnapshot.tenant,
      status: "active"
    }
  });
  const nextAuditLog = [
    createAuditLogEntry("tenant.launch.activated", "enterprise", nextSnapshot.tenant.id, {
      warnings: nextSnapshot.launchReadiness.warnings,
      warningsAcknowledged: Boolean(input.acknowledgeWarnings),
      criticalRisks: riskRegister.critical,
      remediationActions: riskRemediationPlan?.actions.length ?? 0,
      warningChecks: warningChecks.slice(0, 5).join("; "),
      requiredSteps: nextSnapshot.launchReadiness.requiredSteps,
      completedRequiredSteps: nextSnapshot.launchReadiness.completedRequiredSteps
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
