import {
  API_BASE_URL,
  ENTERPRISE_ACTOR_ID
} from "@/config/appConfig";
import {
  runLocalLaunchApprovalHardening,
  runLocalLaunchReadinessHardening
} from "./enterpriseLocalLaunchReadiness";
import { runLocalAdoptionReadinessHardening } from "./enterpriseLocalAdoptionReadiness";
import { runLocalRenewalReadinessHardening } from "./enterpriseLocalRenewalReadiness";
import { runLocalAdoptionAssignmentPreparation } from "./enterpriseLocalAdoptionAssignmentPreparation";
import {
  LocalTenantLaunchSignOffError,
  runLocalTenantLaunchSignOff
} from "./enterpriseLocalTenantLaunchSignOff";
import {
  LocalTenantLaunchActivationError,
  runLocalTenantLaunchActivation
} from "./enterpriseLocalTenantLaunchActivation";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  buildLocalDistrictLaunchConsole as buildLocalDistrictLaunchConsoleFromSnapshot
} from "./enterpriseLocalDistrictLaunchConsole";
import {
  runLocalDistrictLaunchUnitAction as runLocalDistrictLaunchUnitActionFromSnapshot
} from "./enterpriseLocalDistrictLaunchActions";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { runLocalLaunchApprovalWorkOrderCreation } from "./enterpriseLocalLaunchWorkOrders";
import {
  parseEnterpriseResponse,
  parseEnterpriseResultWithSnapshot,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { hydrateEnterpriseAssignmentDeliveryMutationResult } from "./enterpriseAssignmentDeliveryMutationResult";
import { updateEnterpriseAssignmentDelivery } from "./enterpriseApiLearning";
import { hardenEnterpriseLmsReadiness } from "./enterpriseApiLearningReadiness";
import {
  hardenEnterpriseIdpDirectoryReadiness,
  hardenEnterpriseSsoReadiness
} from "./enterpriseApiIdentityReadiness";
import {
  createEnterpriseReportExport,
  reviewEnterpriseTenantHealth,
  updateEnterpriseApprovalStatus,
  updateEnterpriseCustomerSuccessMilestone
} from "./enterpriseApiOperations";
import { buildActivateTenantLaunchRequestBody } from "./enterpriseImplementationRequest";
import { updateEnterpriseImplementationChecklistItem } from "./enterpriseApiImplementation";
import {
  buildLocalEnterpriseProcurementReadinessPacket,
  buildLocalLaunchEvidencePacket,
  buildLocalLaunchEvidencePacketForState,
  buildLocalRenewalEvidencePacket,
  buildLocalTrustEvidencePacket
} from "./enterpriseApiEvidencePackets";
import { updateEnterpriseLaunchWorkOrder } from "./enterpriseApiLaunchWorkOrders";
import { updateEnterpriseTenantPlan } from "./enterpriseApiTenantAdmin";
import {
  hardenEnterpriseAccessReviewReadiness,
  hardenEnterpriseAiSafetyReadiness,
  hardenEnterpriseDataGovernanceReadiness,
  hardenEnterprisePolicyReadiness,
  updateEnterpriseSecurityPolicy
} from "./enterpriseApiSecurityGovernance";
import type {
  ActivateTenantLaunchInput,
  CreateLaunchApprovalWorkOrdersInput,
  DistrictLaunchConsole,
  DistrictLaunchUnitActionInput,
  DistrictLaunchUnitActionResult,
  EnterpriseSnapshot,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAdoptionReadinessResult,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseLaunchReadinessResult,
  HardenEnterpriseRenewalReadinessInput,
  HardenEnterpriseRenewalReadinessResult,
  LaunchApprovalWorkOrderResult,
  LaunchEvidencePacket,
  SignOffTenantLaunchInput,
  UpdateAssignmentDeliveryInput
} from "./types";

async function updateEnterpriseAssignmentDeliverySnapshot(
  input: UpdateAssignmentDeliveryInput
): Promise<EnterpriseSnapshot> {
  const previousSnapshot = localEnterpriseState.snapshot;
  const result = await updateEnterpriseAssignmentDelivery(input);

  return "assignment" in result
    ? hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, result).snapshot
    : result;
}

export async function hardenEnterpriseLaunchReadiness(
  input: HardenEnterpriseLaunchReadinessInput = {}
): Promise<HardenEnterpriseLaunchReadinessResult> {
  if (!API_BASE_URL) {
    return runLocalLaunchReadinessHardening({
      actorEmail: localEnterpriseState.snapshot.user.email,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      getSnapshot: () => localEnterpriseState.snapshot,
      hardenAccessReviewReadiness: hardenEnterpriseAccessReviewReadiness,
      hardenAiSafetyReadiness: hardenEnterpriseAiSafetyReadiness,
      hardenDataGovernanceReadiness: hardenEnterpriseDataGovernanceReadiness,
      hardenIdpDirectoryReadiness: hardenEnterpriseIdpDirectoryReadiness,
      hardenPolicyReadiness: hardenEnterprisePolicyReadiness,
      hardenSsoReadiness: hardenEnterpriseSsoReadiness,
      input,
      updateApprovalStatus: updateEnterpriseApprovalStatus,
      updateImplementationChecklistItem: updateEnterpriseImplementationChecklistItem,
      updateTenantPlan: updateEnterpriseTenantPlan
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/launch-readiness-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseLaunchReadinessResult>(response, {
    failureMessagePrefix: "Launch readiness hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function hardenEnterpriseLaunchApproval(
  input: HardenEnterpriseLaunchApprovalInput = {}
): Promise<HardenEnterpriseLaunchApprovalResult> {
  if (!API_BASE_URL) {
    return runLocalLaunchApprovalHardening({
      activateTenantLaunch: activateEnterpriseTenantLaunch,
      buildLaunchEvidence: buildLocalLaunchEvidencePacket,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      getSnapshot: () => localEnterpriseState.snapshot,
      hardenLaunchReadiness: hardenEnterpriseLaunchReadiness,
      input,
      signOffTenantLaunch: signOffEnterpriseTenantLaunch
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/launch-approval-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseLaunchApprovalResult>(response, {
    failureMessagePrefix: "Launch approval hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function hardenEnterpriseAdoptionReadiness(
  input: HardenEnterpriseAdoptionReadinessInput = {}
): Promise<HardenEnterpriseAdoptionReadinessResult> {
  if (!API_BASE_URL) {
    return runLocalAdoptionReadinessHardening({
      buildLaunchEvidence: buildLocalLaunchEvidencePacket,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      getSnapshot: () => localEnterpriseState.snapshot,
      hardenLaunchApproval: hardenEnterpriseLaunchApproval,
      hardenLmsReadiness: hardenEnterpriseLmsReadiness,
      input,
      isConflictError: (error) => error instanceof EnterpriseApiError,
      prepareAssignments: ({ assignmentsToPrepare, note }) => {
        const result = runLocalAdoptionAssignmentPreparation({
          assignmentsToPrepare,
          snapshot: localEnterpriseState.snapshot,
          auditLog: localEnterpriseState.auditLog,
          note,
          createAuditLogEntry: createLocalAuditLogEntry
        });
    commitLocalEnterpriseState(result);

        return result.snapshot;
      },
      updateAssignmentDelivery: updateEnterpriseAssignmentDeliverySnapshot,
      updateCustomerSuccessMilestone: updateEnterpriseCustomerSuccessMilestone,
      updateTenantSecurityPolicy: updateEnterpriseSecurityPolicy
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/adoption/readiness-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseAdoptionReadinessResult>(response, {
    failureMessagePrefix: "Adoption readiness hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function hardenEnterpriseRenewalReadiness(
  input: HardenEnterpriseRenewalReadinessInput = {}
): Promise<HardenEnterpriseRenewalReadinessResult> {
  if (!API_BASE_URL) {
    return runLocalRenewalReadinessHardening({
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildRenewalEvidence: buildLocalRenewalEvidencePacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      createReportExport: createEnterpriseReportExport,
      getSnapshot: () => localEnterpriseState.snapshot,
      hardenAdoptionReadiness: hardenEnterpriseAdoptionReadiness,
      input,
      reviewTenantHealth: reviewEnterpriseTenantHealth,
      updateCustomerSuccessMilestone: updateEnterpriseCustomerSuccessMilestone,
      updateLaunchWorkOrder: updateEnterpriseLaunchWorkOrder
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/renewal/readiness-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseRenewalReadinessResult>(response, {
    failureMessagePrefix: "Renewal readiness hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function fetchDistrictLaunchConsole(): Promise<DistrictLaunchConsole> {
  if (!API_BASE_URL) {
    return buildLocalDistrictLaunchConsoleFromSnapshot(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/district-launch-console`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<DistrictLaunchConsole>(response, "console");
}

export async function createEnterpriseLaunchApprovalWorkOrders(
  input: CreateLaunchApprovalWorkOrdersInput = {}
): Promise<LaunchApprovalWorkOrderResult> {
  if (!API_BASE_URL) {
    const packet = buildLocalLaunchEvidencePacket();
    const result = runLocalLaunchApprovalWorkOrderCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      packet,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      packet: buildLocalLaunchEvidencePacket(),
      queue: result.queue,
      workOrders: result.workOrders,
      skippedRequirementIds: result.skippedRequirementIds
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/launch-approval/work-orders`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<LaunchApprovalWorkOrderResult>(response, "result");
}

export async function runEnterpriseDistrictLaunchUnitAction(
  input: DistrictLaunchUnitActionInput
): Promise<DistrictLaunchUnitActionResult> {
  if (!API_BASE_URL) {
    const result = runLocalDistrictLaunchUnitActionFromSnapshot({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      console: result.console,
      workOrder: result.workOrder
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/district-launch-console/actions`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<DistrictLaunchUnitActionResult>(response, "result");
}

export async function signOffEnterpriseTenantLaunch(
  input: SignOffTenantLaunchInput
): Promise<LaunchEvidencePacket> {
  if (!API_BASE_URL) {
    try {
      const result = runLocalTenantLaunchSignOff({
        input,
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog,
        createAuditLogEntry: createLocalAuditLogEntry,
        buildLaunchEvidencePacket: buildLocalLaunchEvidencePacketForState
      });
      commitLocalEnterpriseState(result);

      return result.packet;
    } catch (error) {
      if (error instanceof LocalTenantLaunchSignOffError) {
        commitLocalEnterpriseState({
          snapshot: error.snapshot,
          auditLog: error.auditLog
        });
      }

      throw error;
    }
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/sign-off`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<LaunchEvidencePacket>(response, "packet");
}

export async function activateEnterpriseTenantLaunch(
  input: ActivateTenantLaunchInput = {}
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    try {
      const result = runLocalTenantLaunchActivation({
        input,
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog,
        actorId: ENTERPRISE_ACTOR_ID,
        createAuditLogEntry: createLocalAuditLogEntry
      });
      commitLocalEnterpriseState(result);

      return localEnterpriseState.snapshot;
    } catch (error) {
      if (error instanceof LocalTenantLaunchActivationError) {
        commitLocalEnterpriseState({
          snapshot: error.snapshot,
          auditLog: error.auditLog
        });
      }

      throw error;
    }
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/activate`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildActivateTenantLaunchRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}
