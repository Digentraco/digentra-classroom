import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseReportFormat,
  EnterpriseReportType,
  EnterpriseRenewalEvidencePacket,
  EnterpriseRole,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseRenewalReadinessInput,
  HardenEnterpriseRenewalReadinessResult,
  UpdateCustomerSuccessMilestoneInput,
  UpdateLaunchWorkOrderInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateHardenEnterpriseRenewalReadinessInput,
  validateRenewalReadinessWorkflowNote
} from "./enterpriseLaunchReadinessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface RenewalReadinessActor {
  id: string;
  tenantId: string;
  name: string;
  email?: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
  roleOverride?: EnterpriseRole;
  sessionId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface RenewalReadinessWorkflowDependencies {
  assertTenantScoped: (actor: RenewalReadinessActor, tenantId?: string) => void;
  createEnterpriseReportExport: (
    input: { reportType: EnterpriseReportType; format: EnterpriseReportFormat },
    actor: RenewalReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<EnterpriseSnapshot>;
  loadState: () => Promise<EnterpriseStateFile>;
  reviewTenantHealth: (
    actor: RenewalReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput,
    actor: RenewalReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
  updateLaunchWorkOrder: (
    input: UpdateLaunchWorkOrderInput,
    actor: RenewalReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<unknown>;
}

export interface RenewalReadinessWorkflowResult {
  completedMilestoneIds: string[];
  completedWorkOrderIds: string[];
  reportExportIds: string[];
  snapshot: EnterpriseSnapshot;
}

export interface EnterpriseRenewalReadinessHardeningDependencies
  extends RenewalReadinessWorkflowDependencies {
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseRenewalEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[],
    input: undefined,
    buildEnterpriseRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister
  ) => EnterpriseRenewalEvidencePacket;
  buildEnterpriseRiskRegister: (snapshot: EnterpriseSnapshot) => EnterpriseRiskRegister;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  hardenEnterpriseAdoptionReadiness: (
    input: HardenEnterpriseAdoptionReadinessInput,
    actor: RenewalReadinessActor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<HardenEnterpriseAdoptionReadinessResult>;
}

export function renewalReadinessNote(input: {
  actorName: string;
  note?: string;
}): string {
  return input.note?.trim() || `Renewal evidence readiness hardened by ${input.actorName}.`;
}

export function renewalReportExportTypes(): EnterpriseReportType[] {
  return [
    "renewal_evidence",
    "procurement_readiness",
    "trust_evidence"
  ];
}

export function findNewReportExportId(input: {
  beforeIds: Set<string>;
  reportType: EnterpriseReportType;
  snapshot: EnterpriseSnapshot;
}): string | undefined {
  return input.snapshot.reportExports.find(
    (report) => report.reportType === input.reportType && !input.beforeIds.has(report.id)
  )?.id;
}

function snapshotFromWorkflowResult(
  result: unknown,
  fallbackSnapshot: EnterpriseSnapshot
): EnterpriseSnapshot {
  if (!result || typeof result !== "object") {
    return fallbackSnapshot;
  }

  if ("snapshot" in result && typeof (result as { snapshot?: unknown }).snapshot === "object") {
    return (result as { snapshot: EnterpriseSnapshot }).snapshot;
  }

  return "tenant" in result ? result as EnterpriseSnapshot : fallbackSnapshot;
}

function assertRenewalSnapshotTenantScoped(
  dependencies: Pick<RenewalReadinessWorkflowDependencies, "assertTenantScoped">,
  actor: RenewalReadinessActor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function shouldUsePostgresAuthoritativeRenewalReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertPostgresRenewalReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
}): input is {
  baseSnapshot: EnterpriseSnapshot;
} {
  if (!shouldUsePostgresAuthoritativeRenewalReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative renewal readiness hardening requires a PostgreSQL-backed base snapshot."
    );
  }

  return true;
}

function mergeLaunchWorkOrderSnapshot(
  current: EnterpriseSnapshot,
  updated: EnterpriseSnapshot
): EnterpriseSnapshot {
  return {
    ...current,
    adminNotifications: updated.adminNotifications,
    launchWorkOrders: updated.launchWorkOrders,
    policyViolations: updated.policyViolations,
    teachers: updated.teachers
  };
}

function mergeCustomerSuccessSnapshot(
  current: EnterpriseSnapshot,
  updated: EnterpriseSnapshot
): EnterpriseSnapshot {
  return {
    ...current,
    customerSuccessPlan: updated.customerSuccessPlan
  };
}

function mergeTenantHealthSnapshot(
  current: EnterpriseSnapshot,
  updated: EnterpriseSnapshot
): EnterpriseSnapshot {
  return {
    ...current,
    adminNotifications: updated.adminNotifications,
    tenantHealth: updated.tenantHealth
  };
}

function mergeReportExportSnapshot(
  current: EnterpriseSnapshot,
  updated: EnterpriseSnapshot
): EnterpriseSnapshot {
  return {
    ...current,
    reportExports: updated.reportExports
  };
}

export async function runRenewalReadinessWorkflow(input: {
  actor: RenewalReadinessActor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RenewalReadinessWorkflowDependencies;
  note: string;
  request: HardenEnterpriseRenewalReadinessInput;
}): Promise<RenewalReadinessWorkflowResult> {
  const request = validateHardenEnterpriseRenewalReadinessInput(input.request);
  const note = validateRenewalReadinessWorkflowNote(input.note);
  let workflowSnapshot =
    input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;
  assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, workflowSnapshot);
  const completedWorkOrderIds: string[] = [];

  if (request.completeOpenWorkOrders !== false) {
    const activeWorkOrders = workflowSnapshot.launchWorkOrders.filter(
      (workOrder) => workOrder.status !== "completed"
    );

    for (const workOrder of activeWorkOrders) {
      const updatedSnapshot = snapshotFromWorkflowResult(
        await input.dependencies.updateLaunchWorkOrder(
          {
            id: workOrder.id,
            status: "completed",
            note
          },
          input.actor,
          workflowSnapshot
        ),
        workflowSnapshot
      );
      assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, updatedSnapshot);
      workflowSnapshot = mergeLaunchWorkOrderSnapshot(
        workflowSnapshot,
        updatedSnapshot
      );
      completedWorkOrderIds.push(workOrder.id);
    }
  }

  const completedMilestoneIds: string[] = [];
  const renewalMilestone = workflowSnapshot.customerSuccessPlan.milestones.find(
    (milestone) => milestone.id === "success_renewal_packet"
  );

  if (renewalMilestone && renewalMilestone.status !== "completed") {
    const updatedSnapshot = snapshotFromWorkflowResult(
      await input.dependencies.updateCustomerSuccessMilestone(
          {
            id: renewalMilestone.id,
            status: "completed",
            note
          },
        input.actor,
        workflowSnapshot
      ),
      workflowSnapshot
    );
    assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, updatedSnapshot);
    workflowSnapshot = mergeCustomerSuccessSnapshot(
      workflowSnapshot,
      updatedSnapshot
    );
    completedMilestoneIds.push(renewalMilestone.id);
  }

  const healthSnapshot = snapshotFromWorkflowResult(
    await input.dependencies.reviewTenantHealth(input.actor, workflowSnapshot),
    workflowSnapshot
  );
  assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, healthSnapshot);
  workflowSnapshot = mergeTenantHealthSnapshot(
    workflowSnapshot,
    healthSnapshot
  );

  const exportFormat = request.exportFormat ?? "json";
  const reportExportIds: string[] = [];

  for (const reportType of renewalReportExportTypes()) {
    const beforeExportIds = new Set(workflowSnapshot.reportExports.map((report) => report.id));
    const nextSnapshot = await input.dependencies.createEnterpriseReportExport(
      {
        reportType,
        format: exportFormat
      },
      input.actor,
      workflowSnapshot
    );
    assertRenewalSnapshotTenantScoped(input.dependencies, input.actor, nextSnapshot);
    const reportExportId = findNewReportExportId({
      beforeIds: beforeExportIds,
      reportType,
      snapshot: nextSnapshot
    });

    if (reportExportId) {
      reportExportIds.push(reportExportId);
    }

    workflowSnapshot = mergeReportExportSnapshot(workflowSnapshot, nextSnapshot);
  }

  return {
    completedMilestoneIds,
    completedWorkOrderIds,
    reportExportIds,
    snapshot: workflowSnapshot
  };
}

export async function runEnterpriseRenewalReadinessHardeningWorkflow(input: {
  actor: RenewalReadinessActor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseRenewalReadinessHardeningDependencies;
  request: HardenEnterpriseRenewalReadinessInput;
}): Promise<HardenEnterpriseRenewalReadinessResult> {
  const request = validateHardenEnterpriseRenewalReadinessInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertPostgresRenewalReadinessHardeningAuthority(input);
  const note = renewalReadinessNote({
    actorName: input.actor.name,
    note: request.note
  });
  const authorizationSnapshot = usePostgresAuthoritativePersistence
    ? input.baseSnapshot
    : input.baseSnapshot ?? (await input.dependencies.loadState()).snapshot;
  input.dependencies.assertTenantScoped(input.actor, authorizationSnapshot.tenant.id);
  const adoptionRequest: HardenEnterpriseAdoptionReadinessInput = {
    acknowledgeCriticalRisks: request.acknowledgeCriticalRisks,
    acknowledgeWarnings: request.acknowledgeWarnings,
    activateBilling: request.activateBilling,
    completeTeacherEnablement: request.completeTeacherEnablement ?? true,
    lmsIntegrationId: request.lmsIntegrationId,
    note,
    publishAssignments: request.publishAssignments ?? true,
    syncAssignmentsToLms: request.syncAssignmentsToLms
  };
  const adoptionReadiness = await input.dependencies.hardenEnterpriseAdoptionReadiness(
    adoptionRequest,
    input.actor,
    authorizationSnapshot
  );
  input.dependencies.assertTenantScoped(input.actor, adoptionReadiness.snapshot.tenant.id);
  const workflow = await runRenewalReadinessWorkflow({
    actor: input.actor,
    baseSnapshot: adoptionReadiness.snapshot,
    dependencies: input.dependencies,
    note,
    request
  });
  input.dependencies.assertTenantScoped(input.actor, workflow.snapshot.tenant.id);
  let finalAuditLog: AuditLogEntry[];
  if (usePostgresAuthoritativePersistence) {
    finalAuditLog = input.baseAuditLog ?? [];
  } else {
    const latestState = await input.dependencies.loadState();
    input.dependencies.assertTenantScoped(input.actor, latestState.snapshot.tenant.id);
    finalAuditLog = latestState.auditLog;
  }

  return {
    snapshot: workflow.snapshot,
    completedMilestoneIds: workflow.completedMilestoneIds,
    completedWorkOrderIds: workflow.completedWorkOrderIds,
    reportExportIds: workflow.reportExportIds,
    adoptionReadiness,
    renewalEvidence: input.dependencies.buildEnterpriseRenewalEvidencePacket(
      workflow.snapshot,
      finalAuditLog,
      undefined,
      input.dependencies.buildEnterpriseRiskRegister
    ),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      workflow.snapshot,
      finalAuditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      workflow.snapshot,
      finalAuditLog
    )
  };
}
