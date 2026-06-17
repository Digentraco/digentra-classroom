import {
  buildPolicyReadinessWorkOrderCompletionInput,
  buildPolicyViolationResolutionInput,
  countOpenPolicyViolations,
  defaultEnterprisePolicyReadinessNote,
  policyReadinessCreatedWorkOrderIds,
  resolvedPolicyReadinessViolationIds,
  selectActivePolicyWorkOrders,
  selectUnresolvedPolicyViolations
} from "./enterprisePolicyReadiness";
import type {
  CreatePolicyViolationWorkOrdersInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterprisePolicyReadinessResult,
  PolicyViolationWorkOrderResult,
  UpdateLaunchWorkOrderInput,
  UpdatePolicyViolationStatusInput
} from "./types";

export interface RunLocalPolicyReadinessHardeningInput {
  actorName: string;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  createPolicyViolationWorkOrders: (
    input: CreatePolicyViolationWorkOrdersInput
  ) => Promise<PolicyViolationWorkOrderResult>;
  input?: HardenEnterprisePolicyReadinessInput;
  updateLaunchWorkOrder: (input: UpdateLaunchWorkOrderInput) => Promise<EnterpriseSnapshot>;
  updatePolicyViolationStatus: (
    violationId: string,
    input: UpdatePolicyViolationStatusInput
  ) => Promise<EnterpriseSnapshot>;
}

export async function runLocalPolicyReadinessHardening({
  actorName,
  buildProcurementReadiness,
  buildTrustEvidence,
  createPolicyViolationWorkOrders,
  input = {},
  updateLaunchWorkOrder,
  updatePolicyViolationStatus
}: RunLocalPolicyReadinessHardeningInput): Promise<HardenEnterprisePolicyReadinessResult> {
  const note = input.note?.trim() || defaultEnterprisePolicyReadinessNote(actorName);
  const created = await createPolicyViolationWorkOrders({ note });
  let currentSnapshot = created.snapshot;
  const activePolicyWorkOrders = selectActivePolicyWorkOrders(currentSnapshot.launchWorkOrders);
  const completedWorkOrderIds: string[] = [];

  for (const workOrder of activePolicyWorkOrders) {
    currentSnapshot = await updateLaunchWorkOrder(
      buildPolicyReadinessWorkOrderCompletionInput(workOrder, note)
    );
    completedWorkOrderIds.push(workOrder.id);
  }

  const remainingViolations = selectUnresolvedPolicyViolations(currentSnapshot.policyViolations);
  const directlyResolvedViolationIds: string[] = [];

  for (const violation of remainingViolations) {
    currentSnapshot = await updatePolicyViolationStatus(
      violation.id,
      buildPolicyViolationResolutionInput(note)
    );
    directlyResolvedViolationIds.push(violation.id);
  }

  return {
    snapshot: currentSnapshot,
    createdWorkOrderIds: policyReadinessCreatedWorkOrderIds(created),
    completedWorkOrderIds,
    resolvedViolationIds: resolvedPolicyReadinessViolationIds({
      directlyResolvedViolationIds,
      snapshot: currentSnapshot,
      workOrders: activePolicyWorkOrders
    }),
    openPolicyViolations: countOpenPolicyViolations(currentSnapshot.policyViolations),
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
