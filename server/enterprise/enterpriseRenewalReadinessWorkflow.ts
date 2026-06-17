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
  const currentState = await input.dependencies.loadState();
  let workflowSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const completedWorkOrderIds: string[] = [];

  if (input.request.completeOpenWorkOrders !== false) {
    const activeWorkOrders = workflowSnapshot.launchWorkOrders.filter(
      (workOrder) => workOrder.status !== "completed"
    );

    for (const workOrder of activeWorkOrders) {
      workflowSnapshot = mergeLaunchWorkOrderSnapshot(
        workflowSnapshot,
        snapshotFromWorkflowResult(
          await input.dependencies.updateLaunchWorkOrder(
            {
              id: workOrder.id,
              status: "completed",
              note: input.note
            },
            input.actor,
            workflowSnapshot
          ),
          workflowSnapshot
        )
      );
      completedWorkOrderIds.push(workOrder.id);
    }
  }

  const completedMilestoneIds: string[] = [];
  const renewalMilestone = workflowSnapshot.customerSuccessPlan.milestones.find(
    (milestone) => milestone.id === "success_renewal_packet"
  );

  if (renewalMilestone && renewalMilestone.status !== "completed") {
    workflowSnapshot = mergeCustomerSuccessSnapshot(
      workflowSnapshot,
      snapshotFromWorkflowResult(
        await input.dependencies.updateCustomerSuccessMilestone(
          {
            id: renewalMilestone.id,
            status: "completed",
            note: input.note
          },
          input.actor,
          workflowSnapshot
        ),
        workflowSnapshot
      )
    );
    completedMilestoneIds.push(renewalMilestone.id);
  }

  workflowSnapshot = mergeTenantHealthSnapshot(
    workflowSnapshot,
    snapshotFromWorkflowResult(
      await input.dependencies.reviewTenantHealth(input.actor, workflowSnapshot),
      workflowSnapshot
    )
  );

  const exportFormat = input.request.exportFormat ?? "json";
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
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseRenewalReadinessHardeningDependencies;
  request: HardenEnterpriseRenewalReadinessInput;
}): Promise<HardenEnterpriseRenewalReadinessResult> {
  const note = renewalReadinessNote({
    actorName: input.actor.name,
    note: input.request.note
  });
  const adoptionReadiness = await input.dependencies.hardenEnterpriseAdoptionReadiness(
    {
      ...input.request,
      note,
      publishAssignments: input.request.publishAssignments ?? true,
      completeTeacherEnablement: input.request.completeTeacherEnablement ?? true
    },
    input.actor,
    input.baseSnapshot
  );
  const workflow = await runRenewalReadinessWorkflow({
    actor: input.actor,
    baseSnapshot: adoptionReadiness.snapshot,
    dependencies: input.dependencies,
    note,
    request: input.request
  });
  const finalState = {
    ...await input.dependencies.loadState(),
    snapshot: workflow.snapshot
  };

  return {
    snapshot: finalState.snapshot,
    completedMilestoneIds: workflow.completedMilestoneIds,
    completedWorkOrderIds: workflow.completedWorkOrderIds,
    reportExportIds: workflow.reportExportIds,
    adoptionReadiness,
    renewalEvidence: input.dependencies.buildEnterpriseRenewalEvidencePacket(
      finalState.snapshot,
      finalState.auditLog,
      undefined,
      input.dependencies.buildEnterpriseRiskRegister
    ),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      finalState.snapshot,
      finalState.auditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      finalState.snapshot,
      finalState.auditLog
    )
  };
}
