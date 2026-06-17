import type { StateCreator } from "zustand";
import {
  createEnterpriseRiskRemediationPlan,
  hardenEnterpriseAccessReviewReadiness,
  hardenEnterpriseAiSafetyReadiness,
  hardenEnterpriseIdpDirectoryReadiness,
  hardenEnterpriseLmsReadiness,
  hardenEnterpriseSsoReadiness
} from "./enterpriseApi";
import type { EnterpriseState } from "./enterpriseStore";
import { errorMessage } from "./enterpriseStoreActionUtils";

type EnterpriseStoreSet = Parameters<StateCreator<EnterpriseState>>[0];
type EnterpriseStoreGet = Parameters<StateCreator<EnterpriseState>>[1];

type EnterpriseStoreReadinessActions = Pick<
  EnterpriseState,
  | "hardenSsoReadiness"
  | "hardenIdpDirectoryReadiness"
  | "hardenAccessReviewReadiness"
  | "createRiskRemediationPlan"
  | "hardenLmsReadiness"
  | "hardenAiSafetyReadiness"
>;

export function createEnterpriseStoreReadinessActions(
  set: EnterpriseStoreSet,
  get: EnterpriseStoreGet
): EnterpriseStoreReadinessActions {
  return {
    hardenSsoReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseSsoReadiness(input);
        set({
          snapshot: result.snapshot,
          ssoReadinessSummary: result.ssoReadiness,
          procurementReadinessPacket: result.procurementReadiness,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadTrustEvidencePacket();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    hardenIdpDirectoryReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseIdpDirectoryReadiness(input);
        set({
          snapshot: result.snapshot,
          idpDirectoryReadinessSummary: result.idpDirectoryReadiness,
          procurementReadinessPacket: result.procurementReadiness,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadTrustEvidencePacket();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    hardenAccessReviewReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseAccessReviewReadiness(input);
        set({
          snapshot: result.snapshot,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    createRiskRemediationPlan: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseRiskRemediationPlan(input);
        set({
          snapshot: result.snapshot,
          riskRegister: result.register,
          lastRiskRemediationPlan: result.plan,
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
    hardenLmsReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseLmsReadiness(input);
        set({
          snapshot: result.snapshot,
          lmsSyncQueue: result.lmsSyncQueue,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadLaunchEvidencePacket();
        await get().loadTrustEvidencePacket();
        await get().loadRiskRegister();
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
    hardenAiSafetyReadiness: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseAiSafetyReadiness(input);
        set({
          snapshot: result.snapshot,
          aiSafetySummary: result.aiSafetySummary,
          procurementReadinessPacket: result.procurementReadiness,
          trustEvidencePacket: result.trustEvidence,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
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
