import type { StateCreator } from "zustand";
import {
  activateEnterpriseTenantLaunch,
  acknowledgeEnterprisePolicyViolation,
  createEnterpriseIncident,
  createEnterpriseLaunchApprovalWorkOrders,
  createEnterpriseOrganizationUnit,
  createEnterprisePolicyViolationWorkOrders,
  fetchEnterpriseSnapshot,
  hardenEnterpriseAdoptionReadiness,
  hardenEnterpriseLaunchApproval,
  hardenEnterpriseLaunchReadiness,
  hardenEnterprisePolicyReadiness,
  hardenEnterpriseRenewalReadiness,
  reviewEnterpriseLaunchWorkOrderSla,
  runEnterpriseDistrictLaunchUnitAction,
  runEnterpriseLaunchSlaMonitor,
  signOffEnterpriseTenantLaunch,
  updateEnterpriseCompliancePolicyRule,
  updateEnterpriseImplementationChecklistItem,
  updateEnterpriseIncident,
  updateEnterpriseLaunchOperationsPolicy,
  updateEnterpriseLaunchWorkOrder,
  updateEnterpriseOrganizationUnit,
  updateEnterprisePolicyViolationStatus
} from "./enterpriseApi";
import { hydrateEnterpriseIncidentMutationResult } from "./enterpriseIncidentMutationResult";
import { hydrateEnterpriseOrganizationUnitMutationResult } from "./enterpriseOrganizationUnitMutationResult";
import type { EnterpriseState } from "./enterpriseStore";
import { errorMessage } from "./enterpriseStoreActionUtils";

type EnterpriseStoreSet = Parameters<StateCreator<EnterpriseState>>[0];
type EnterpriseStoreGet = Parameters<StateCreator<EnterpriseState>>[1];

type EnterpriseStoreOperationsActions = Pick<
  EnterpriseState,
  | "updateImplementationStep"
  | "activateTenantLaunch"
  | "signOffTenantLaunch"
  | "createLaunchApprovalWorkOrders"
  | "createPolicyViolationWorkOrders"
  | "hardenPolicyReadiness"
  | "hardenLaunchReadiness"
  | "hardenLaunchApproval"
  | "hardenAdoptionReadiness"
  | "hardenRenewalReadiness"
  | "runDistrictLaunchUnitAction"
  | "updateLaunchWorkOrder"
  | "createIncident"
  | "updateIncident"
  | "updateLaunchOperationsPolicy"
  | "reviewLaunchWorkOrderSla"
  | "runLaunchSlaMonitor"
  | "createOrganizationUnit"
  | "updateOrganizationUnit"
  | "updateCompliancePolicyRule"
  | "acknowledgePolicyViolation"
  | "updatePolicyViolationStatus"
>;

export function createEnterpriseStoreOperationsActions(
  set: EnterpriseStoreSet,
  get: EnterpriseStoreGet
): EnterpriseStoreOperationsActions {
  return {
    updateImplementationStep: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseImplementationChecklistItem(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    activateTenantLaunch: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await activateEnterpriseTenantLaunch(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    signOffTenantLaunch: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const launchEvidencePacket = await signOffEnterpriseTenantLaunch(input);
        const snapshot = await fetchEnterpriseSnapshot();
        set({
          snapshot,
          launchEvidencePacket,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    createLaunchApprovalWorkOrders: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseLaunchApprovalWorkOrders(input);
        set({
          snapshot: result.snapshot,
          launchEvidencePacket: result.packet,
          launchWorkOrderQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    createPolicyViolationWorkOrders: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterprisePolicyViolationWorkOrders(input);
        set({
          snapshot: result.snapshot,
          launchWorkOrderQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    hardenPolicyReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterprisePolicyReadiness(input);
        set({
          snapshot: result.snapshot,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadLaunchEvidencePacket();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    hardenLaunchReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseLaunchReadiness(input);
        set({
          snapshot: result.snapshot,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadLaunchEvidencePacket();
        await get().loadReviewTaskQueue();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    hardenLaunchApproval: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseLaunchApproval(input);
        set({
          snapshot: result.snapshot,
          launchEvidencePacket: result.launchEvidence,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadLaunchWorkOrderQueue();
        await get().loadReviewTaskQueue();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    hardenAdoptionReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseAdoptionReadiness(input);
        set({
          snapshot: result.snapshot,
          lmsSyncQueue: result.lmsReadiness?.lmsSyncQueue ?? get().lmsSyncQueue,
          launchEvidencePacket: result.launchEvidence,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadProgressAnalytics();
        await get().loadLmsSyncQueue();
        await get().loadLaunchWorkOrderQueue();
        await get().loadReviewTaskQueue();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    hardenRenewalReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseRenewalReadiness(input);
        set({
          snapshot: result.snapshot,
          lmsSyncQueue: result.adoptionReadiness.lmsReadiness?.lmsSyncQueue ?? get().lmsSyncQueue,
          renewalEvidencePacket: result.renewalEvidence,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadProgressAnalytics();
        await get().loadLmsSyncQueue();
        await get().loadRenewalEvidencePacket();
        await get().loadLaunchWorkOrderQueue();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    runDistrictLaunchUnitAction: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseDistrictLaunchUnitAction(input);
        set({
          snapshot: result.snapshot,
          districtLaunchConsole: result.console,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadLaunchWorkOrderQueue();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    updateLaunchWorkOrder: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseLaunchWorkOrder(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadDistrictLaunchConsole();
        await get().loadLaunchWorkOrderQueue();
        await get().loadRiskRegister();
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    createIncident: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = hydrateEnterpriseIncidentMutationResult(
          previousSnapshot,
          await createEnterpriseIncident(input)
        );
        set({
          snapshot: result.snapshot,
          incidentQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadLaunchWorkOrderQueue();
        await get().loadRiskRegister();
        await get().loadTrustEvidencePacket();
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    updateIncident: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = hydrateEnterpriseIncidentMutationResult(
          previousSnapshot,
          await updateEnterpriseIncident(input)
        );
        set({
          snapshot: result.snapshot,
          incidentQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadLaunchWorkOrderQueue();
        await get().loadRiskRegister();
        await get().loadTrustEvidencePacket();
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    updateLaunchOperationsPolicy: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseLaunchOperationsPolicy(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadLaunchWorkOrderQueue();
        await get().loadRiskRegister();
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadRiskRegister();
        await get().loadAuditLog();
        throw error;
      }
    },
    reviewLaunchWorkOrderSla: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await reviewEnterpriseLaunchWorkOrderSla(input);
        set({
          snapshot: result.snapshot,
          launchWorkOrderQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadRiskRegister();
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    runLaunchSlaMonitor: async (input = {}, options = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseLaunchSlaMonitor(input, options);
        set({
          snapshot: result.snapshot,
          launchWorkOrderQueue: result.queue,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        await get().loadAuditLog();
        throw error;
      }
    },
    createOrganizationUnit: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseOrganizationUnit(input);
        const { snapshot } = "organizationUnit" in result
          ? hydrateEnterpriseOrganizationUnitMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    updateOrganizationUnit: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await updateEnterpriseOrganizationUnit(input);
        const { snapshot } = "organizationUnit" in result
          ? hydrateEnterpriseOrganizationUnitMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    updateCompliancePolicyRule: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseCompliancePolicyRule(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    acknowledgePolicyViolation: async (violationId) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await acknowledgeEnterprisePolicyViolation(violationId);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    updatePolicyViolationStatus: async (violationId, input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterprisePolicyViolationStatus(violationId, input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    }
  };
}
