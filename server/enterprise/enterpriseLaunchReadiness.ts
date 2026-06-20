import type {
  ActivateTenantLaunchInput,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  LaunchEvidencePacket,
  LaunchReadinessCheck,
  LaunchReadinessReport,
  OrganizationUnit,
  SignOffTenantLaunchInput,
  SsoClaimMapping
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { normalizeAiSafetyEvaluations } from "./enterpriseAiSafety";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateActivateTenantLaunchInput,
  validateSignOffTenantLaunchInput
} from "./enterpriseLaunchReadinessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { normalizeReviewTasks } from "./enterpriseReviewTasks";

export interface EnterpriseLaunchReadinessDependencies {
  normalizeSsoClaimMappings: (
    mappings: SsoClaimMapping[] | undefined,
    tenantId: string,
    organizationUnits: OrganizationUnit[]
  ) => SsoClaimMapping[];
}

export interface TenantLaunchActivationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface TenantLaunchActivationWorkflowDependencies<
  Actor extends TenantLaunchActivationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;
  buildRiskRemediationPlanFromAudit: (
    snapshot: EnterpriseSnapshot,
    riskRegister: EnterpriseRiskRegister,
    auditLog: AuditLogEntry[]
  ) => EnterpriseRiskRemediationPlan | undefined;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTenantLaunchActivationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface TenantLaunchSignOffWorkflowDependencies<
  Actor extends TenantLaunchActivationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => LaunchEvidencePacket;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistTenantLaunchSignOffToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export type LaunchEvidencePacketWithSnapshot = LaunchEvidencePacket & {
  snapshot?: EnterpriseSnapshot;
};

function launchEvidencePacketWithSnapshot(
  packet: LaunchEvidencePacket,
  snapshot: EnterpriseSnapshot
): LaunchEvidencePacketWithSnapshot {
  return {
    ...packet,
    snapshot
  };
}

function shouldUsePostgresAuthoritativeTenantLaunchLifecyclePersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTenantLaunchLifecyclePersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "activation" | "sign-off";
  persistTenantLaunchLifecycleToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTenantLaunchLifecyclePersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative tenant launch ${input.operation} requires a PostgreSQL-backed base snapshot.`
    );
  }

  if (!input.persistTenantLaunchLifecycleToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative tenant launch ${input.operation} persistence is required in production.`
    );
  }

  return true;
}

function isActiveStudentAccount(student: { status: string }): boolean {
  return student.status === "active";
}

export function computeLaunchReadiness(
  snapshot: EnterpriseSnapshot,
  dependencies: EnterpriseLaunchReadinessDependencies
): LaunchReadinessReport {
  const requiredSteps = snapshot.implementationChecklist.filter((item) => item.required);
  const completedRequiredSteps = requiredSteps.filter((item) => item.status === "completed");
  const remainingRequiredSteps = requiredSteps.filter((item) => item.status !== "completed");
  const blockedRequiredSteps = requiredSteps.filter((item) => item.status === "blocked");
  const activeSchools = snapshot.organizationUnits.filter(
    (unit) => unit.type === "school" && unit.status === "active"
  );
  const activeTeachers = snapshot.teachers.filter((teacher) => teacher.status === "active");
  const activeStudents = snapshot.students.filter(isActiveStudentAccount);
  const enabledPolicies = snapshot.compliancePolicies.filter((policy) => policy.status === "enabled");
  const openCriticalViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open" && violation.severity === "critical"
  );
  const openNonCriticalViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open" && violation.severity !== "critical"
  );
  const blockedPlanEvents = snapshot.planLimitEvents.filter((event) => event.status === "blocked");
  const connectedLms = snapshot.integrations.filter(
    (integration) => integration.status === "connected"
  );
  const aiEvaluations = normalizeAiSafetyEvaluations(
    snapshot.aiSafetyEvaluations,
    snapshot.tenant.id
  );
  const blockedAiEvaluations = aiEvaluations.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  );
  const reviewNeededAiEvaluations = aiEvaluations.filter(
    (evaluation) => evaluation.status === "needs_review"
  );
  const enabledSsoClaimMappings = dependencies.normalizeSsoClaimMappings(
    snapshot.ssoClaimMappings,
    snapshot.tenant.id,
    snapshot.organizationUnits
  ).filter((mapping) => mapping.status === "enabled");
  const reviewTasks = normalizeReviewTasks(
    snapshot.reviewTasks,
    snapshot.approvals,
    snapshot.tenant.id
  );
  const activeReviewTasks = reviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const overdueReviewTasks = activeReviewTasks.filter((task) => task.status === "overdue");
  const hasCapacity =
    snapshot.planUsage.teacherSeatsUsed <= snapshot.planUsage.teacherSeatLimit &&
    snapshot.planUsage.studentsUsed <= snapshot.planUsage.studentLimit &&
    !blockedPlanEvents.length;

  const checks: LaunchReadinessCheck[] = [
    {
      id: "required_checklist",
      category: "tenant_setup",
      title: "Required rollout checklist",
      status: remainingRequiredSteps.length ? "blocked" : "passed",
      blocking: true,
      message: remainingRequiredSteps.length
        ? `${remainingRequiredSteps.length} required implementation step(s) still need completion.`
        : "All required implementation steps are complete.",
      evidence: remainingRequiredSteps.map((item) => item.title).slice(0, 4).join(", ") || undefined
    },
    {
      id: "blocked_steps",
      category: "tenant_setup",
      title: "No blocked required steps",
      status: blockedRequiredSteps.length ? "blocked" : "passed",
      blocking: true,
      message: blockedRequiredSteps.length
        ? `${blockedRequiredSteps.length} required step(s) are blocked.`
        : "No required implementation steps are blocked.",
      evidence: blockedRequiredSteps.map((item) => item.title).slice(0, 4).join(", ") || undefined
    },
    {
      id: "identity_security",
      category: "identity_security",
      title: "Staff identity security",
      status:
        snapshot.sso.status === "connected" &&
        snapshot.sso.enforcedForStaff &&
        enabledSsoClaimMappings.length
          ? "passed"
          : "blocked",
      blocking: true,
      message:
        snapshot.sso.status === "connected" &&
        snapshot.sso.enforcedForStaff &&
        enabledSsoClaimMappings.length
          ? "Staff SSO is connected, enforced, and claim mappings are active."
          : "Connect staff SSO, enforce it, and add at least one active claim mapping before enterprise launch.",
      evidence: `${snapshot.sso.provider} - ${snapshot.sso.status}; ${enabledSsoClaimMappings.length} mapping(s)`
    },
    {
      id: "organization_structure",
      category: "organization",
      title: "Active organization structure",
      status: activeSchools.length && snapshot.classrooms.length ? "passed" : "blocked",
      blocking: true,
      message:
        activeSchools.length && snapshot.classrooms.length
          ? `${activeSchools.length} active school unit(s) and ${snapshot.classrooms.length} classroom(s) are configured.`
          : "Add at least one active school unit and classroom before launch.",
      evidence: activeSchools.map((unit) => unit.name).slice(0, 3).join(", ") || undefined
    },
    {
      id: "roster_ready",
      category: "roster",
      title: "Roster and student access base",
      status: activeTeachers.length && activeStudents.length ? "passed" : "blocked",
      blocking: true,
      message:
        activeTeachers.length && activeStudents.length
          ? `${activeTeachers.length} active teacher(s) and ${activeStudents.length} active student account(s) are present.`
          : "Add at least one active teacher and one student account before launch.",
      evidence: `${activeStudents.length} active students, ${activeTeachers.length} active teachers`
    },
    {
      id: "billing_capacity",
      category: "capacity",
      title: "Billing and capacity limits",
      status:
        snapshot.tenant.billingStatus === "past_due" ||
        snapshot.tenant.billingStatus === "paused" ||
        !hasCapacity
          ? "blocked"
          : snapshot.tenant.billingStatus === "trialing"
            ? "warning"
            : "passed",
      blocking:
        snapshot.tenant.billingStatus === "past_due" ||
        snapshot.tenant.billingStatus === "paused" ||
        !hasCapacity,
      message: hasCapacity
        ? `Capacity is within limits; billing is ${snapshot.tenant.billingStatus}.`
        : "Resolve blocked capacity events or increase plan limits before launch.",
      evidence: `${snapshot.planUsage.teacherSeatsUsed}/${snapshot.planUsage.teacherSeatLimit} seats, ${snapshot.planUsage.studentsUsed}/${snapshot.planUsage.studentLimit} students`
    },
    {
      id: "data_governance",
      category: "data_governance",
      title: "Data governance defaults",
      status:
        snapshot.securityPolicy.dataRetentionDays > 0 &&
        snapshot.securityPolicy.allowedEmailDomains.length
          ? snapshot.dataSubjectRequests.some((request) => request.status === "open")
            ? "warning"
            : "passed"
          : "blocked",
      blocking:
        !snapshot.securityPolicy.dataRetentionDays ||
        !snapshot.securityPolicy.allowedEmailDomains.length,
      message:
        snapshot.securityPolicy.dataRetentionDays > 0 &&
        snapshot.securityPolicy.allowedEmailDomains.length
          ? "Retention and allowed-domain controls are configured."
          : "Configure retention days and allowed email domains before launch.",
      evidence: `${snapshot.securityPolicy.dataRetentionDays} retention days, ${snapshot.securityPolicy.allowedEmailDomains.join(", ")}`
    },
    {
      id: "compliance_guardrails",
      category: "compliance",
      title: "Compliance guardrails",
      status: openCriticalViolations.length
        ? "blocked"
        : openNonCriticalViolations.length
          ? "warning"
          : enabledPolicies.length
            ? "passed"
            : "blocked",
      blocking: Boolean(openCriticalViolations.length || !enabledPolicies.length),
      message: openCriticalViolations.length
        ? `${openCriticalViolations.length} open critical policy violation(s) must be resolved.`
        : enabledPolicies.length
          ? `${enabledPolicies.length} enabled policy rule(s) are active.`
          : "Enable at least one compliance policy before launch.",
      evidence:
        openCriticalViolations
          .map((violation) => violation.reasons[0] || violation.action)
          .slice(0, 3)
          .join(", ") ||
        `${openNonCriticalViolations.length} open warning/info violation(s)`
    },
    {
      id: "ai_safety_governance",
      category: "ai_governance",
      title: "AI safety governance",
      status: blockedAiEvaluations.length
        ? "blocked"
        : reviewNeededAiEvaluations.length
          ? "warning"
          : "passed",
      blocking: Boolean(blockedAiEvaluations.length),
      message: blockedAiEvaluations.length
        ? `${blockedAiEvaluations.length} blocked or high-risk AI safety evaluation(s) must be resolved before launch.`
        : reviewNeededAiEvaluations.length
          ? `${reviewNeededAiEvaluations.length} AI safety evaluation(s) still need curriculum review.`
          : "AI safety evaluations are clear for launch.",
      evidence:
        blockedAiEvaluations
          .map((evaluation) => evaluation.resourceTitle)
          .slice(0, 3)
          .join(", ") ||
        reviewNeededAiEvaluations
          .map((evaluation) => evaluation.resourceTitle)
          .slice(0, 3)
          .join(", ") ||
        `${aiEvaluations.length} evaluation(s) recorded`
    },
    {
      id: "review_queue_sla",
      category: "review_queue",
      title: "Review queue SLA",
      status: overdueReviewTasks.length
        ? "blocked"
        : activeReviewTasks.length
          ? "warning"
          : "passed",
      blocking: Boolean(overdueReviewTasks.length),
      message: overdueReviewTasks.length
        ? `${overdueReviewTasks.length} review task(s) are overdue and must be cleared before launch.`
        : activeReviewTasks.length
          ? `${activeReviewTasks.length} review task(s) are open but inside SLA.`
          : "No open curriculum review tasks are waiting.",
      evidence:
        overdueReviewTasks
          .map((task) => task.title)
          .slice(0, 3)
          .join(", ") ||
        activeReviewTasks
          .map((task) => task.title)
          .slice(0, 3)
          .join(", ") ||
        undefined
    },
    {
      id: "branding_export_policy",
      category: "branding",
      title: "School branding and PDF export policy",
      status:
        snapshot.branding.displayName &&
        snapshot.exportPolicy.defaultPaperSize &&
        snapshot.exportPolicy.defaultPdfTheme
          ? "passed"
          : "blocked",
      blocking: true,
      message:
        snapshot.branding.displayName &&
        snapshot.exportPolicy.defaultPaperSize &&
        snapshot.exportPolicy.defaultPdfTheme
          ? "Branding and default PDF export policy are configured."
          : "Set school branding, paper size, and PDF theme before launch.",
      evidence: `${snapshot.branding.displayName || "No display name"} - ${snapshot.exportPolicy.defaultPaperSize}`
    },
    {
      id: "lms_handoff",
      category: "lms",
      title: "LMS handoff",
      status: connectedLms.length ? "passed" : "warning",
      blocking: false,
      message: connectedLms.length
        ? `${connectedLms.length} LMS integration(s) are connected.`
        : "No LMS integration is connected yet; launch can proceed with manual assignment export.",
      evidence: connectedLms.map((integration) => integration.name).join(", ") || undefined
    }
  ];

  const blockers = checks.filter((check) => check.blocking && check.status === "blocked").length;
  const warnings = checks.filter((check) => check.status === "warning").length;

  return {
    ready: blockers === 0,
    generatedAt: new Date().toISOString(),
    blockers,
    warnings,
    requiredSteps: requiredSteps.length,
    completedRequiredSteps: completedRequiredSteps.length,
    checks
  };
}

export function launchReadinessBlockedCheckTitles(
  readiness: LaunchReadinessReport
): string[] {
  return readiness.checks
    .filter((check) => check.blocking && check.status === "blocked")
    .map((check) => check.title);
}

export function launchReadinessWarningCheckTitles(
  readiness: LaunchReadinessReport
): string[] {
  return readiness.checks
    .filter((check) => check.status === "warning")
    .map((check) => check.title);
}

export function tenantLaunchBlockedAuditMetadata(input: {
  blockedChecks: string[];
  readiness: LaunchReadinessReport;
}): Record<string, number | string> {
  return {
    blockers: input.readiness.blockers,
    warnings: input.readiness.warnings,
    blockedChecks: input.blockedChecks.slice(0, 5).join("; ")
  };
}

export function tenantLaunchWarningAcknowledgementAuditMetadata(input: {
  readiness: LaunchReadinessReport;
  warningChecks: string[];
}): Record<string, number | string> {
  return {
    warnings: input.readiness.warnings,
    warningChecks: input.warningChecks.slice(0, 5).join("; ")
  };
}

export function tenantLaunchCriticalRiskBlockedAuditMetadata(input: {
  blockedChecks: string;
  criticalRisks: number;
  readiness: LaunchReadinessReport;
  remediationActions: number;
}): Record<string, number | string> {
  return {
    blockers: input.readiness.blockers,
    warnings: input.readiness.warnings,
    criticalRisks: input.criticalRisks,
    remediationActions: input.remediationActions,
    approvalGateStatus: "blocked",
    blockedChecks: input.blockedChecks
  };
}

export interface TenantLaunchReadinessBlockedGate {
  auditAction: Extract<AuditAction, "tenant.launch.blocked">;
  auditMetadata: Record<string, number | string>;
  blockedChecks: string[];
  message: string;
  status: "blocked";
}

export interface TenantLaunchWarningAcknowledgementGate {
  auditAction: Extract<AuditAction, "tenant.launch.warning_acknowledgement_required">;
  auditMetadata: Record<string, number | string>;
  message: string;
  status: "warning_acknowledgement_required";
  warningChecks: string[];
}

export interface TenantLaunchReadinessPassedGate {
  status: "passed";
  warningChecks: string[];
}

export type TenantLaunchReadinessGate =
  | TenantLaunchReadinessBlockedGate
  | TenantLaunchWarningAcknowledgementGate
  | TenantLaunchReadinessPassedGate;

export interface TenantLaunchCriticalRiskBlockedGate {
  auditAction: Extract<AuditAction, "tenant.launch.blocked">;
  auditMetadata: Record<string, number | string>;
  message: string;
  status: "blocked";
}

export interface TenantLaunchRiskPassedGate {
  remediationActions: number;
  status: "passed";
}

export type TenantLaunchRiskGate =
  | TenantLaunchCriticalRiskBlockedGate
  | TenantLaunchRiskPassedGate;

export function evaluateTenantLaunchReadinessGate(input: {
  acknowledgeWarnings?: boolean;
  readiness: LaunchReadinessReport;
}): TenantLaunchReadinessGate {
  if (!input.readiness.ready) {
    const blockedChecks = launchReadinessBlockedCheckTitles(input.readiness);

    return {
      auditAction: "tenant.launch.blocked",
      auditMetadata: tenantLaunchBlockedAuditMetadata({
        blockedChecks,
        readiness: input.readiness
      }),
      blockedChecks,
      message: `Tenant launch is blocked: ${
        blockedChecks.slice(0, 3).join(", ") || "readiness checks failed"
      }.`,
      status: "blocked"
    };
  }

  const warningChecks = launchReadinessWarningCheckTitles(input.readiness);

  if (input.readiness.warnings > 0 && !input.acknowledgeWarnings) {
    return {
      auditAction: "tenant.launch.warning_acknowledgement_required",
      auditMetadata: tenantLaunchWarningAcknowledgementAuditMetadata({
        readiness: input.readiness,
        warningChecks
      }),
      message: `Tenant launch has ${input.readiness.warnings} warning gate(s). Acknowledge warnings before activation.`,
      status: "warning_acknowledgement_required",
      warningChecks
    };
  }

  return {
    status: "passed",
    warningChecks
  };
}

export function evaluateTenantLaunchRiskGate(input: {
  criticalRisks: number;
  readiness: LaunchReadinessReport;
  remediationActions: number;
}): TenantLaunchRiskGate {
  if (input.criticalRisks > 0 && input.remediationActions <= 0) {
    return {
      auditAction: "tenant.launch.blocked",
      auditMetadata: tenantLaunchCriticalRiskBlockedAuditMetadata({
        readiness: input.readiness,
        criticalRisks: input.criticalRisks,
        remediationActions: input.remediationActions,
        blockedChecks: "Critical enterprise risks require remediation evidence."
      }),
      message: "Tenant launch is blocked: create a critical risk remediation plan before activation.",
      status: "blocked"
    };
  }

  return {
    remediationActions: input.remediationActions,
    status: "passed"
  };
}

export function applyTenantLaunchActivation(snapshot: EnterpriseSnapshot): EnterpriseSnapshot {
  return {
    ...snapshot,
    tenant: {
      ...snapshot.tenant,
      status: "active"
    }
  };
}

export function tenantLaunchActivatedAuditMetadata(input: {
  acknowledgeWarnings?: boolean;
  criticalRisks: number;
  readiness: LaunchReadinessReport;
  remediationActions: number;
  warningChecks: string[];
}): Record<string, boolean | number | string> {
  return {
    warnings: input.readiness.warnings,
    warningsAcknowledged: Boolean(input.acknowledgeWarnings),
    criticalRisks: input.criticalRisks,
    remediationActions: input.remediationActions,
    warningChecks: input.warningChecks.slice(0, 5).join("; "),
    requiredSteps: input.readiness.requiredSteps,
    completedRequiredSteps: input.readiness.completedRequiredSteps
  };
}

export function tenantLaunchSignOffAuditMetadata(input: {
  input: SignOffTenantLaunchInput;
  lifecycleStage: "adoption";
  packet: LaunchEvidencePacket;
}): Record<string, boolean | null | number | string> {
  return {
    note: input.input.note?.trim() || null,
    warningsAcknowledged: Boolean(input.input.acknowledgeWarnings),
    criticalRisksAcknowledged: Boolean(input.input.acknowledgeCriticalRisks),
    approvalGateStatus: input.packet.approvalGate.status,
    criticalRisks: input.packet.approvalGate.criticalRisks,
    remediationActions: input.packet.approvalGate.remediationActions,
    blockers: input.packet.launchReadiness.blockers,
    warnings: input.packet.launchReadiness.warnings,
    lifecycleStage: input.lifecycleStage
  };
}

export async function runTenantLaunchSignOffWorkflow<
  Actor extends TenantLaunchActivationActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantLaunchSignOffWorkflowDependencies<Actor>;
  request: SignOffTenantLaunchInput;
}): Promise<LaunchEvidencePacket> {
  const request = validateSignOffTenantLaunchInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertTenantLaunchLifecyclePersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "sign-off",
      persistTenantLaunchLifecycleToPostgres:
        input.dependencies.persistTenantLaunchSignOffToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const baselineAuditLog = usePostgresAuthoritativePersistence
    ? input.baseAuditLog ?? []
    : currentState!.auditLog;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  const existingPacket = input.dependencies.buildEnterpriseLaunchEvidencePacket(
    baselineSnapshot,
    baselineAuditLog
  );

  if (existingPacket.ownerSignOff.status === "signed_off") {
    return launchEvidencePacketWithSnapshot(existingPacket, baselineSnapshot);
  }

  assertTenantLaunchSignOffAllowed(existingPacket, request);

  const updatedAt = input.dependencies.now?.() ?? new Date().toISOString();

  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      customerSuccessPlan: {
        ...baselineSnapshot.customerSuccessPlan,
        lifecycleStage: "adoption" as const,
        updatedAt
      }
    };
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "tenant.launch.signed_off",
        "enterprise",
        baselineSnapshot.tenant.id,
        tenantLaunchSignOffAuditMetadata({
          input: request,
          lifecycleStage: "adoption",
          packet: existingPacket
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistTenantLaunchSignOffToPostgres!({
        auditLog,
        snapshot
      });

    return launchEvidencePacketWithSnapshot(
      input.dependencies.buildEnterpriseLaunchEvidencePacket(
        persistedSnapshot,
        [...auditLog, ...baselineAuditLog]
      ),
      persistedSnapshot
    );
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          customerSuccessPlan: input.baseSnapshot.customerSuccessPlan,
          launchReadiness: input.baseSnapshot.launchReadiness,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    const livePacket = input.dependencies.buildEnterpriseLaunchEvidencePacket(
      liveSnapshot,
      stateToUpdate.auditLog
    );

    if (livePacket.ownerSignOff.status === "signed_off") {
      return input.baseSnapshot
        ? {
            ...stateToUpdate,
            snapshot: liveSnapshot
          }
        : stateToUpdate;
    }

    assertTenantLaunchSignOffAllowed(livePacket, request);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        customerSuccessPlan: {
          ...liveSnapshot.customerSuccessPlan,
          lifecycleStage: "adoption",
          updatedAt
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "tenant.launch.signed_off",
          "enterprise",
          liveSnapshot.tenant.id,
          tenantLaunchSignOffAuditMetadata({
            input: request,
            lifecycleStage: "adoption",
            packet: livePacket
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return launchEvidencePacketWithSnapshot(
    input.dependencies.buildEnterpriseLaunchEvidencePacket(
      state.snapshot,
      state.auditLog
    ),
    state.snapshot
  );
}

export async function runTenantLaunchActivationWorkflow<
  Actor extends TenantLaunchActivationActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantLaunchActivationWorkflowDependencies<Actor>;
  request?: ActivateTenantLaunchInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateActivateTenantLaunchInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertTenantLaunchLifecyclePersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "activation",
      persistTenantLaunchLifecycleToPostgres:
        input.dependencies.persistTenantLaunchActivationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const baselineAuditLog = usePostgresAuthoritativePersistence
    ? input.baseAuditLog ?? []
    : currentState!.auditLog;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (baselineSnapshot.tenant.status === "active") {
    return baselineSnapshot;
  }

  const readiness = baselineSnapshot.launchReadiness;
  const readinessGate = evaluateTenantLaunchReadinessGate({
    acknowledgeWarnings: request.acknowledgeWarnings,
    readiness
  });

  if (readinessGate.status !== "passed") {
    if (usePostgresAuthoritativePersistence) {
      await input.dependencies.persistTenantLaunchActivationToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            readinessGate.auditAction,
            "enterprise",
            baselineSnapshot.tenant.id,
            readinessGate.auditMetadata
          )
        ],
        snapshot: baselineSnapshot
      });

      throw new EnterpriseRepositoryError(409, readinessGate.message);
    }

    await input.dependencies.updateState((stateToUpdate) => ({
      ...stateToUpdate,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          readinessGate.auditAction,
          "enterprise",
          stateToUpdate.snapshot.tenant.id,
          readinessGate.auditMetadata
        ),
        ...stateToUpdate.auditLog
      ]
    }));

    throw new EnterpriseRepositoryError(409, readinessGate.message);
  }

  const riskRegister = input.dependencies.buildEnterpriseRiskRegister(
    baselineSnapshot
  );
  const riskRemediationPlan = input.dependencies.buildRiskRemediationPlanFromAudit(
    baselineSnapshot,
    riskRegister,
    baselineAuditLog
  );
  const riskGate = evaluateTenantLaunchRiskGate({
    criticalRisks: riskRegister.critical,
    readiness,
    remediationActions: riskRemediationPlan?.actions.length ?? 0
  });

  if (riskGate.status !== "passed") {
    if (usePostgresAuthoritativePersistence) {
      await input.dependencies.persistTenantLaunchActivationToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            riskGate.auditAction,
            "enterprise",
            baselineSnapshot.tenant.id,
            riskGate.auditMetadata
          )
        ],
        snapshot: baselineSnapshot
      });

      throw new EnterpriseRepositoryError(409, riskGate.message);
    }

    await input.dependencies.updateState((stateToUpdate) => ({
      ...stateToUpdate,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          riskGate.auditAction,
          "enterprise",
          stateToUpdate.snapshot.tenant.id,
          riskGate.auditMetadata
        ),
        ...stateToUpdate.auditLog
      ]
    }));

    throw new EnterpriseRepositoryError(409, riskGate.message);
  }

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyTenantLaunchActivation(baselineSnapshot);
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "tenant.launch.activated",
        "enterprise",
        baselineSnapshot.tenant.id,
        tenantLaunchActivatedAuditMetadata({
          readiness,
          acknowledgeWarnings: request.acknowledgeWarnings,
          criticalRisks: riskRegister.critical,
          remediationActions: riskGate.remediationActions,
          warningChecks: readinessGate.warningChecks
        })
      )
    ];

    return input.dependencies.persistTenantLaunchActivationToPostgres!({
      auditLog,
      snapshot
    });
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          launchReadiness: input.baseSnapshot.launchReadiness,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    return {
      ...stateToUpdate,
      snapshot: applyTenantLaunchActivation(liveSnapshot),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "tenant.launch.activated",
          "enterprise",
          liveSnapshot.tenant.id,
          tenantLaunchActivatedAuditMetadata({
            readiness,
            acknowledgeWarnings: request.acknowledgeWarnings,
            criticalRisks: riskRegister.critical,
            remediationActions: riskGate.remediationActions,
            warningChecks: readinessGate.warningChecks
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function assertTenantLaunchSignOffAllowed(
  packet: LaunchEvidencePacket,
  input: SignOffTenantLaunchInput
): void {
  if (packet.approvalGate.status === "blocked") {
    throw new EnterpriseRepositoryError(
      409,
      `Launch approval gate is blocked: ${
        packet.approvalGate.recommendedActions.slice(0, 2).join(" ")
      }`
    );
  }

  if (packet.approvalGate.warnings > 0 && !input.acknowledgeWarnings) {
    throw new EnterpriseRepositoryError(409, "Acknowledge launch warnings before sign-off.");
  }

  if (packet.approvalGate.criticalRisks > 0 && !input.acknowledgeCriticalRisks) {
    throw new EnterpriseRepositoryError(
      409,
      "Acknowledge critical enterprise risks and remediation evidence before sign-off."
    );
  }
}
