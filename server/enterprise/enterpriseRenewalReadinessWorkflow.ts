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
    actor: RenewalReadinessActor
  ) => Promise<EnterpriseSnapshot>;
  loadState: () => Promise<EnterpriseStateFile>;
  reviewTenantHealth: (actor: RenewalReadinessActor) => Promise<unknown>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput,
    actor: RenewalReadinessActor
  ) => Promise<unknown>;
  updateLaunchWorkOrder: (
    input: UpdateLaunchWorkOrderInput,
    actor: RenewalReadinessActor
  ) => Promise<unknown>;
}

export interface RenewalReadinessWorkflowResult {
  completedMilestoneIds: string[];
  completedWorkOrderIds: string[];
  reportExportIds: string[];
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
    actor: RenewalReadinessActor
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

export async function runRenewalReadinessWorkflow(input: {
  actor: RenewalReadinessActor;
  dependencies: RenewalReadinessWorkflowDependencies;
  note: string;
  request: HardenEnterpriseRenewalReadinessInput;
}): Promise<RenewalReadinessWorkflowResult> {
  let currentState = await input.dependencies.loadState();
  const completedWorkOrderIds: string[] = [];

  if (input.request.completeOpenWorkOrders !== false) {
    const activeWorkOrders = currentState.snapshot.launchWorkOrders.filter(
      (workOrder) => workOrder.status !== "completed"
    );

    for (const workOrder of activeWorkOrders) {
      await input.dependencies.updateLaunchWorkOrder(
        {
          id: workOrder.id,
          status: "completed",
          note: input.note
        },
        input.actor
      );
      completedWorkOrderIds.push(workOrder.id);
    }
  }

  currentState = await input.dependencies.loadState();
  const completedMilestoneIds: string[] = [];
  const renewalMilestone = currentState.snapshot.customerSuccessPlan.milestones.find(
    (milestone) => milestone.id === "success_renewal_packet"
  );

  if (renewalMilestone && renewalMilestone.status !== "completed") {
    await input.dependencies.updateCustomerSuccessMilestone(
      {
        id: renewalMilestone.id,
        status: "completed",
        note: input.note
      },
      input.actor
    );
    completedMilestoneIds.push(renewalMilestone.id);
  }

  await input.dependencies.reviewTenantHealth(input.actor);

  const exportFormat = input.request.exportFormat ?? "json";
  const reportExportIds: string[] = [];

  for (const reportType of renewalReportExportTypes()) {
    const beforeExportIds = new Set(
      (await input.dependencies.loadState()).snapshot.reportExports.map((report) => report.id)
    );
    const nextSnapshot = await input.dependencies.createEnterpriseReportExport(
      {
        reportType,
        format: exportFormat
      },
      input.actor
    );
    const reportExportId = findNewReportExportId({
      beforeIds: beforeExportIds,
      reportType,
      snapshot: nextSnapshot
    });

    if (reportExportId) {
      reportExportIds.push(reportExportId);
    }
  }

  return {
    completedMilestoneIds,
    completedWorkOrderIds,
    reportExportIds
  };
}

export async function runEnterpriseRenewalReadinessHardeningWorkflow(input: {
  actor: RenewalReadinessActor;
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
    input.actor
  );
  const workflow = await runRenewalReadinessWorkflow({
    actor: input.actor,
    dependencies: input.dependencies,
    note,
    request: input.request
  });
  const finalState = await input.dependencies.loadState();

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
