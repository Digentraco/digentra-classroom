import type {
  CreateEnterpriseReportExportInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseReportType,
  EnterpriseRenewalEvidencePacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseRenewalReadinessInput,
  HardenEnterpriseRenewalReadinessResult,
  UpdateCustomerSuccessMilestoneInput,
  UpdateLaunchWorkOrderInput,
  LaunchWorkOrder
} from "./types";

export interface RunLocalRenewalReadinessHardeningInput {
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildRenewalEvidence: () => EnterpriseRenewalEvidencePacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  createReportExport: (input: CreateEnterpriseReportExportInput) => Promise<EnterpriseSnapshot>;
  getSnapshot: () => EnterpriseSnapshot;
  hardenAdoptionReadiness: (
    input: HardenEnterpriseAdoptionReadinessInput
  ) => Promise<HardenEnterpriseAdoptionReadinessResult>;
  input?: HardenEnterpriseRenewalReadinessInput;
  reviewTenantHealth: () => Promise<unknown>;
  updateCustomerSuccessMilestone: (
    input: UpdateCustomerSuccessMilestoneInput
  ) => Promise<EnterpriseSnapshot>;
  updateLaunchWorkOrder: (input: UpdateLaunchWorkOrderInput) => Promise<EnterpriseSnapshot>;
}

export function defaultLocalRenewalReadinessNote(snapshot: EnterpriseSnapshot): string {
  return `Renewal evidence readiness hardened by ${snapshot.user.name}.`;
}

export function buildLocalRenewalAdoptionReadinessInput(
  input: HardenEnterpriseRenewalReadinessInput,
  note: string
): HardenEnterpriseAdoptionReadinessInput {
  const {
    completeOpenWorkOrders: _completeOpenWorkOrders,
    exportFormat: _exportFormat,
    ...adoptionInput
  } = input;

  return {
    ...adoptionInput,
    note,
    publishAssignments: input.publishAssignments ?? true,
    completeTeacherEnablement: input.completeTeacherEnablement ?? true
  };
}

export function selectLocalRenewalOpenWorkOrders(
  workOrders: LaunchWorkOrder[]
): LaunchWorkOrder[] {
  return workOrders.filter((workOrder) => workOrder.status !== "completed");
}

export function selectLocalRenewalMilestone(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot["customerSuccessPlan"]["milestones"][number] | undefined {
  return snapshot.customerSuccessPlan.milestones.find(
    (milestone) => milestone.id === "success_renewal_packet"
  );
}

export function localRenewalReportExportTypes(): EnterpriseReportType[] {
  return [
    "renewal_evidence",
    "procurement_readiness",
    "trust_evidence"
  ];
}

export function findNewLocalRenewalReportExportId(input: {
  beforeIds: Set<string>;
  reportType: EnterpriseReportType;
  snapshot: EnterpriseSnapshot;
}): string | undefined {
  return input.snapshot.reportExports.find(
    (report) => report.reportType === input.reportType && !input.beforeIds.has(report.id)
  )?.id;
}

export async function runLocalRenewalReadinessHardening({
  buildProcurementReadiness,
  buildRenewalEvidence,
  buildTrustEvidence,
  createReportExport,
  getSnapshot,
  hardenAdoptionReadiness,
  input = {},
  reviewTenantHealth,
  updateCustomerSuccessMilestone,
  updateLaunchWorkOrder
}: RunLocalRenewalReadinessHardeningInput): Promise<HardenEnterpriseRenewalReadinessResult> {
  const note = input.note?.trim() || defaultLocalRenewalReadinessNote(getSnapshot());
  const adoptionReadiness = await hardenAdoptionReadiness(
    buildLocalRenewalAdoptionReadinessInput(input, note)
  );
  const completedWorkOrderIds: string[] = [];

  if (input.completeOpenWorkOrders !== false) {
    for (const workOrder of selectLocalRenewalOpenWorkOrders(getSnapshot().launchWorkOrders)) {
      await updateLaunchWorkOrder({
        id: workOrder.id,
        status: "completed",
        note
      });
      completedWorkOrderIds.push(workOrder.id);
    }
  }

  const completedMilestoneIds: string[] = [];
  const renewalMilestone = selectLocalRenewalMilestone(getSnapshot());

  if (renewalMilestone && renewalMilestone.status !== "completed") {
    await updateCustomerSuccessMilestone({
      id: renewalMilestone.id,
      status: "completed",
      note
    });
    completedMilestoneIds.push(renewalMilestone.id);
  }

  await reviewTenantHealth();

  const exportFormat = input.exportFormat ?? "json";
  const reportExportIds: string[] = [];

  for (const reportType of localRenewalReportExportTypes()) {
    const beforeExportIds = new Set(getSnapshot().reportExports.map((report) => report.id));
    const snapshot = await createReportExport({
      reportType,
      format: exportFormat
    });
    const reportExportId = findNewLocalRenewalReportExportId({
      beforeIds: beforeExportIds,
      reportType,
      snapshot
    });

    if (reportExportId) {
      reportExportIds.push(reportExportId);
    }
  }

  return {
    snapshot: getSnapshot(),
    completedMilestoneIds,
    completedWorkOrderIds,
    reportExportIds,
    adoptionReadiness,
    renewalEvidence: buildRenewalEvidence(),
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
