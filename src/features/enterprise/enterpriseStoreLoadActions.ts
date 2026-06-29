import type { StateCreator } from "zustand";
import {
  fetchCurriculumCoverageReport,
  fetchDistrictLaunchConsole,
  fetchEnterpriseAccessibility,
  fetchEnterpriseAnalytics,
  fetchEnterpriseAiSafetyEvaluations,
  fetchEnterpriseAuditIntegrity,
  fetchEnterpriseAuditLog,
  fetchEnterpriseContinuity,
  fetchEnterpriseIdpDirectoryReadiness,
  fetchEnterpriseImplementationReadiness,
  fetchEnterpriseIncidentQueue,
  fetchEnterpriseLaunchEvidencePacket,
  fetchEnterpriseLaunchWorkOrderQueue,
  fetchEnterpriseLegalPrivacy,
  fetchEnterpriseLmsSyncQueue,
  fetchEnterpriseProcurementReadiness,
  fetchEnterpriseProgressAnalytics,
  fetchEnterpriseRenewalEvidencePacket,
  fetchEnterpriseReviewTaskQueue,
  fetchEnterpriseRiskRegister,
  fetchEnterpriseServiceHealth,
  fetchEnterpriseSnapshot,
  fetchEnterpriseSsoReadiness,
  fetchEnterpriseStudentAssignments,
  fetchEnterpriseSupportSla,
  fetchEnterpriseTemplateLineage,
  fetchEnterpriseTrustEvidencePacket,
  fetchEnterpriseUsageReport
} from "./enterpriseApi";
import type { EnterpriseState } from "./enterpriseStore";
import { errorMessage } from "./enterpriseStoreActionUtils";
import { restoreRuntimeEnterpriseSecureSessionStorage } from "./enterpriseApiRuntime";
import {
  persistRuntimeEnterpriseTenantAccountSelection,
  restoreRuntimeEnterpriseTenantAccountSelection,
  tenantAccountSelectionFromSnapshot
} from "./enterpriseTenantAccountPersistence";

type EnterpriseStoreSet = Parameters<StateCreator<EnterpriseState>>[0];
type EnterpriseStoreGet = Parameters<StateCreator<EnterpriseState>>[1];

type EnterpriseStoreLoadActions = Pick<
  EnterpriseState,
  | "hydrate"
  | "loadAuditLog"
  | "loadAuditIntegrity"
  | "loadAnalytics"
  | "loadUsageReport"
  | "loadImplementationReadiness"
  | "loadProgressAnalytics"
  | "loadCurriculumCoverageReport"
  | "loadRiskRegister"
  | "loadServiceHealth"
  | "loadContinuity"
  | "loadLegalPrivacy"
  | "loadSupportSla"
  | "loadAccessibility"
  | "loadProcurementReadiness"
  | "loadSsoReadiness"
  | "loadIdpDirectoryReadiness"
  | "loadRenewalEvidencePacket"
  | "loadLaunchEvidencePacket"
  | "loadTrustEvidencePacket"
  | "loadDistrictLaunchConsole"
  | "loadIncidentQueue"
  | "loadLaunchWorkOrderQueue"
  | "loadReviewTaskQueue"
  | "loadLmsSyncQueue"
  | "loadAiSafetySummary"
  | "loadStudentAssignments"
  | "loadTemplateLineage"
>;

export function createEnterpriseStoreLoadActions(
  set: EnterpriseStoreSet,
  get: EnterpriseStoreGet
): EnterpriseStoreLoadActions {
  return {
    hydrate: async () => {
      if (get().isHydrating) {
        return;
      }

      set({ isHydrating: true, error: undefined });

      try {
        await restoreRuntimeEnterpriseSecureSessionStorage();
        const restoredTenantAccountSelection =
          await restoreRuntimeEnterpriseTenantAccountSelection();
        const snapshot = await fetchEnterpriseSnapshot();
        const tenantAccountSelection =
          await persistRuntimeEnterpriseTenantAccountSelection(
            tenantAccountSelectionFromSnapshot(snapshot, "snapshot")
          );
        set({
          snapshot,
          snapshotAuthority: "verified",
          tenantAccountSelection: tenantAccountSelection ?? restoredTenantAccountSelection,
          mode: snapshot.user.mode,
          hasHydrated: true,
          isHydrating: false
        });
      } catch (error) {
        set({
          error: errorMessage(error),
          snapshotAuthority: "unverified",
          tenantAccountSelection: get().tenantAccountSelection,
          hasHydrated: true,
          isHydrating: false
        });
      }
    },
    loadAuditLog: async () => {
      try {
        const auditLog = await fetchEnterpriseAuditLog();
        set({ auditLog });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadAuditIntegrity: async () => {
      try {
        const auditIntegrity = await fetchEnterpriseAuditIntegrity();
        set({ auditIntegrity });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadAnalytics: async () => {
      try {
        const analytics = await fetchEnterpriseAnalytics();
        const snapshot = get().snapshot;
        set({
          snapshot: {
            ...snapshot,
            analytics
          }
        });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadUsageReport: async () => {
      try {
        const usageReport = await fetchEnterpriseUsageReport();
        set({ usageReport });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadImplementationReadiness: async () => {
      try {
        const launchReadiness = await fetchEnterpriseImplementationReadiness();
        const snapshot = get().snapshot;
        set({
          snapshot: {
            ...snapshot,
            launchReadiness
          }
        });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadProgressAnalytics: async () => {
      try {
        const progressAnalytics = await fetchEnterpriseProgressAnalytics();
        set({ progressAnalytics });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadCurriculumCoverageReport: async () => {
      try {
        const curriculumCoverageReport = await fetchCurriculumCoverageReport();
        set({ curriculumCoverageReport });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadRiskRegister: async () => {
      try {
        const riskRegister = await fetchEnterpriseRiskRegister();
        set({ riskRegister });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadServiceHealth: async () => {
      try {
        const serviceHealthSummary = await fetchEnterpriseServiceHealth();
        set({ serviceHealthSummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadContinuity: async () => {
      try {
        const continuitySummary = await fetchEnterpriseContinuity();
        set({ continuitySummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadLegalPrivacy: async () => {
      try {
        const legalPrivacySummary = await fetchEnterpriseLegalPrivacy();
        set({ legalPrivacySummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadSupportSla: async () => {
      try {
        const supportSlaSummary = await fetchEnterpriseSupportSla();
        set({ supportSlaSummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadAccessibility: async () => {
      try {
        const accessibilitySummary = await fetchEnterpriseAccessibility();
        set({ accessibilitySummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadProcurementReadiness: async () => {
      try {
        const procurementReadinessPacket = await fetchEnterpriseProcurementReadiness();
        set({ procurementReadinessPacket });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadSsoReadiness: async () => {
      try {
        const ssoReadinessSummary = await fetchEnterpriseSsoReadiness();
        set({ ssoReadinessSummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadIdpDirectoryReadiness: async () => {
      try {
        const idpDirectoryReadinessSummary = await fetchEnterpriseIdpDirectoryReadiness();
        set({ idpDirectoryReadinessSummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadRenewalEvidencePacket: async () => {
      try {
        const renewalEvidencePacket = await fetchEnterpriseRenewalEvidencePacket();
        set({ renewalEvidencePacket });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadLaunchEvidencePacket: async () => {
      try {
        const launchEvidencePacket = await fetchEnterpriseLaunchEvidencePacket();
        set({ launchEvidencePacket });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadTrustEvidencePacket: async () => {
      try {
        const trustEvidencePacket = await fetchEnterpriseTrustEvidencePacket();
        set({ trustEvidencePacket });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadDistrictLaunchConsole: async () => {
      try {
        const districtLaunchConsole = await fetchDistrictLaunchConsole();
        set({ districtLaunchConsole });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadIncidentQueue: async () => {
      try {
        const incidentQueue = await fetchEnterpriseIncidentQueue();
        set({ incidentQueue });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadLaunchWorkOrderQueue: async () => {
      try {
        const launchWorkOrderQueue = await fetchEnterpriseLaunchWorkOrderQueue();
        set({ launchWorkOrderQueue });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadReviewTaskQueue: async () => {
      try {
        const reviewTaskQueue = await fetchEnterpriseReviewTaskQueue();
        set({ reviewTaskQueue });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadLmsSyncQueue: async () => {
      try {
        const lmsSyncQueue = await fetchEnterpriseLmsSyncQueue();
        set({ lmsSyncQueue });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadAiSafetySummary: async () => {
      try {
        const aiSafetySummary = await fetchEnterpriseAiSafetyEvaluations();
        set({ aiSafetySummary });
      } catch (error) {
        set({ error: errorMessage(error) });
      }
    },
    loadStudentAssignments: async (studentId) => {
      set({ isHydrating: true, error: undefined });

      try {
        const studentAssignments = await fetchEnterpriseStudentAssignments(studentId);
        set({ studentAssignments, isHydrating: false });
      } catch (error) {
        set({
          studentAssignments: [],
          error: errorMessage(error),
          isHydrating: false
        });
        throw error;
      }
    },
    loadTemplateLineage: async (templateId) => {
      try {
        const templateLineageReport = await fetchEnterpriseTemplateLineage(templateId);
        set({ templateLineageReport });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    }
  };
}
