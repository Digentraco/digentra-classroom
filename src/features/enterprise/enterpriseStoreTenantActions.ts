import type { StateCreator } from "zustand";
import {
  acceptEnterpriseInvitation,
  completeEnterpriseAccessReview,
  createEnterpriseAccessReview,
  createEnterpriseClassroom,
  createEnterpriseDataExport,
  createEnterpriseDataSubjectRequest,
  createEnterpriseDemoSession,
  createEnterpriseInvitation,
  createEnterpriseReportExport,
  createEnterpriseSessionPolicyExceptionApproval,
  createEnterpriseStudent,
  createEnterpriseTeacherSeat,
  deprovisionEnterpriseUser,
  evaluateEnterpriseSsoClaims,
  fetchEnterpriseLaunchEvidencePacket,
  fetchEnterpriseSnapshot,
  fetchEnterpriseRenewalEvidencePacket,
  fetchEnterpriseTrustEvidencePacket,
  fetchEnterpriseUsageReport,
  hardenEnterpriseDataGovernanceReadiness,
  retryEnterpriseIdentityProviderDirectoryEvent,
  reviewEnterpriseTenantHealth,
  revokeEnterpriseInvitation,
  revokeEnterpriseSession,
  runEnterpriseDataRetention,
  runEnterpriseIdentityProviderDirectorySync,
  runEnterpriseIdentityProviderDirectorySyncJob,
  runEnterpriseRosterImport,
  runEnterpriseRosterSyncJob,
  updateEnterpriseAdminNotification,
  updateEnterpriseCustomerSuccessMilestone,
  updateEnterpriseDataSubjectRequest,
  updateEnterpriseExportPolicy,
  updateEnterpriseRolePermissions,
  updateEnterpriseRosterImportIssue,
  updateEnterpriseSchoolBranding,
  updateEnterpriseSecurityPolicy,
  updateEnterpriseSessionPolicyExceptionApproval,
  updateEnterpriseSso,
  updateEnterpriseTenantPlan,
  updateEnterpriseUserRoles,
  updateEnterpriseWorkspaceMode,
  upsertEnterpriseIdentityProviderDirectorySyncJob,
  upsertEnterpriseRosterSyncJob,
  upsertEnterpriseSsoClaimMapping
} from "./enterpriseApi";
import { hydrateEnterpriseClassroomMutationResult } from "./enterpriseClassroomMutationResult";
import { hydrateEnterpriseDataSubjectRequestMutationResult } from "./enterpriseDataSubjectRequestMutationResult";
import { hydrateEnterpriseStudentMutationResult } from "./enterpriseStudentMutationResult";
import { hydrateEnterpriseTeacherSeatMutationResult } from "./enterpriseTeacherSeatMutationResult";
import type { EnterpriseState } from "./enterpriseStore";
import { errorMessage } from "./enterpriseStoreActionUtils";
import {
  clearRuntimeEnterpriseTenantAccountSelection,
  persistRuntimeEnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";

type EnterpriseStoreSet = Parameters<StateCreator<EnterpriseState>>[0];
type EnterpriseStoreGet = Parameters<StateCreator<EnterpriseState>>[1];

type EnterpriseStoreTenantActions = Pick<
  EnterpriseState,
  | "createReportExport"
  | "createTeacherSeat"
  | "createClassroom"
  | "createStudent"
  | "deprovisionUser"
  | "createAccessReview"
  | "completeAccessReview"
  | "runRosterImport"
  | "upsertRosterSyncJob"
  | "runRosterSyncJob"
  | "updateRosterImportIssue"
  | "updateAdminNotification"
  | "reviewTenantHealth"
  | "updateCustomerSuccessMilestone"
  | "updateSso"
  | "upsertSsoClaimMapping"
  | "evaluateSsoClaims"
  | "updateSecurityPolicy"
  | "updateBranding"
  | "updateExportPolicy"
  | "updateTenantPlan"
  | "createDataExport"
  | "runDataRetention"
  | "upsertIdentityProviderDirectorySyncJob"
  | "runIdentityProviderDirectorySyncJob"
  | "retryIdentityProviderDirectoryEvent"
  | "runIdentityProviderDirectorySync"
  | "createDataSubjectRequest"
  | "updateDataSubjectRequest"
  | "hardenDataGovernanceReadiness"
  | "createInvitation"
  | "revokeInvitation"
  | "acceptInvitation"
  | "createDemoSession"
  | "updateRolePermissions"
  | "updateUserRoles"
  | "revokeSession"
  | "requestSessionPolicyExceptionApproval"
  | "reviewSessionPolicyExceptionApproval"
  | "selectTenantAccount"
  | "clearTenantAccountSelection"
  | "setMode"
>;

function refreshReportExportReadModels(set: EnterpriseStoreSet, get: EnterpriseStoreGet) {
  void (async () => {
    try {
      const [
        usageReport,
        renewalEvidencePacket,
        launchEvidencePacket,
        trustEvidencePacket
      ] = await Promise.all([
        fetchEnterpriseUsageReport(),
        fetchEnterpriseRenewalEvidencePacket(),
        fetchEnterpriseLaunchEvidencePacket(),
        fetchEnterpriseTrustEvidencePacket()
      ]);

      set({
        usageReport,
        renewalEvidencePacket,
        launchEvidencePacket,
        trustEvidencePacket
      });
      await get().loadAuditLog();
    } catch (error) {
      set({ error: errorMessage(error) });
    }
  })();
}

export function createEnterpriseStoreTenantActions(
  set: EnterpriseStoreSet,
  get: EnterpriseStoreGet
): EnterpriseStoreTenantActions {
  return {
    createReportExport: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await createEnterpriseReportExport(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        refreshReportExportReadModels(set, get);
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    createTeacherSeat: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseTeacherSeat(input);
        const { snapshot } = "teacher" in result
          ? hydrateEnterpriseTeacherSeatMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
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
        throw error;
      }
    },
    createClassroom: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseClassroom(input);
        const { snapshot } = "classroom" in result
          ? hydrateEnterpriseClassroomMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadLaunchEvidencePacket();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    createStudent: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseStudent(input);
        const { snapshot } = "student" in result
          ? hydrateEnterpriseStudentMutationResult(previousSnapshot, result)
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
    deprovisionUser: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await deprovisionEnterpriseUser(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          studentAssignments: input.userType === "student" ? [] : get().studentAssignments,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        await get().loadProgressAnalytics();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    createAccessReview: async (input = {}) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseAccessReview(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    completeAccessReview: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await completeEnterpriseAccessReview(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        await get().loadAuditIntegrity();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    runRosterImport: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseRosterImport(input);
        set({
          snapshot: result.snapshot,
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
        throw error;
      }
    },
    upsertRosterSyncJob: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await upsertEnterpriseRosterSyncJob(input);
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
    runRosterSyncJob: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseRosterSyncJob(input);
        set({
          snapshot: result.snapshot,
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
        throw error;
      }
    },
    updateRosterImportIssue: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseRosterImportIssue(input);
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
    updateAdminNotification: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseAdminNotification(input);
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
    reviewTenantHealth: async () => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await reviewEnterpriseTenantHealth();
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
    updateCustomerSuccessMilestone: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseCustomerSuccessMilestone(input);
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
    updateSso: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseSso(input);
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
    upsertSsoClaimMapping: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await upsertEnterpriseSsoClaimMapping(input);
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
    evaluateSsoClaims: async (input) => {
      set({ isSaving: true, error: undefined });

      try {
        const evaluation = await evaluateEnterpriseSsoClaims(input);
        set({
          lastSsoClaimsEvaluation: evaluation,
          isSaving: false
        });
        await get().loadAuditLog();
        return evaluation;
      } catch (error) {
        set({
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    updateSecurityPolicy: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseSecurityPolicy(input);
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
    updateBranding: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseSchoolBranding(input);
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
    updateExportPolicy: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseExportPolicy(input);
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
    updateTenantPlan: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseTenantPlan(input);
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
    createDataExport: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await createEnterpriseDataExport(input);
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
    runDataRetention: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await runEnterpriseDataRetention(input);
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
    upsertIdentityProviderDirectorySyncJob: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await upsertEnterpriseIdentityProviderDirectorySyncJob(input);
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
    runIdentityProviderDirectorySyncJob: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseIdentityProviderDirectorySyncJob(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    retryIdentityProviderDirectoryEvent: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await retryEnterpriseIdentityProviderDirectoryEvent(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    runIdentityProviderDirectorySync: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await runEnterpriseIdentityProviderDirectorySync(input);
        set({
          snapshot: result.snapshot,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
        return result;
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    createDataSubjectRequest: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseDataSubjectRequest(input);
        const { snapshot } = "request" in result
          ? hydrateEnterpriseDataSubjectRequestMutationResult(previousSnapshot, result)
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
    updateDataSubjectRequest: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await updateEnterpriseDataSubjectRequest(input);
        const { snapshot } = "request" in result
          ? hydrateEnterpriseDataSubjectRequestMutationResult(previousSnapshot, result)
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
    hardenDataGovernanceReadiness: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await hardenEnterpriseDataGovernanceReadiness(input);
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
    createInvitation: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      let credential;

      try {
        credential = await createEnterpriseInvitation(input);
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }

      let nextSnapshot = previousSnapshot;
      let refreshError: string | undefined;

      try {
        nextSnapshot = await fetchEnterpriseSnapshot();
      } catch (error) {
        refreshError = `Invitation was created, but the latest invitation list could not be refreshed: ${errorMessage(error)}`;
      }

      try {
        await get().loadAuditLog();
      } catch (error) {
        const auditError = `Invitation was created, but its audit view could not be refreshed: ${errorMessage(error)}`;
        refreshError = refreshError ? `${refreshError} ${auditError}` : auditError;
      }

      set({
        snapshot: nextSnapshot,
        mode: nextSnapshot.user.mode,
        error: refreshError,
        isSaving: false
      });

      return credential;
    },
    revokeInvitation: async (invitationId) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await revokeEnterpriseInvitation(invitationId);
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
    acceptInvitation: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const auth = await acceptEnterpriseInvitation(input);
        set({
          snapshot: auth.snapshot,
          mode: auth.snapshot.user.mode,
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
    createDemoSession: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const auth = await createEnterpriseDemoSession(input);
        set({
          snapshot: auth.snapshot,
          mode: auth.snapshot.user.mode,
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
    updateRolePermissions: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseRolePermissions(input);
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
    updateUserRoles: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseUserRoles(input);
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
    revokeSession: async (sessionId) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await revokeEnterpriseSession(sessionId);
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
    requestSessionPolicyExceptionApproval: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseSessionPolicyExceptionApproval(input);
        set({
          snapshot: result.snapshot,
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
        throw error;
      }
    },
    reviewSessionPolicyExceptionApproval: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await updateEnterpriseSessionPolicyExceptionApproval(input);
        set({
          snapshot: result.snapshot,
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
        throw error;
      }
    },
    selectTenantAccount: async (selection, options = {}) => {
      const persistedSelection = await persistRuntimeEnterpriseTenantAccountSelection(selection);

      set({
        tenantAccountSelection: persistedSelection,
        error: undefined
      });

      if (options.hydrateAfterSelect !== false) {
        await get().hydrate();
        await get().loadAuditLog();
      }
    },
    clearTenantAccountSelection: async () => {
      await clearRuntimeEnterpriseTenantAccountSelection();
      set({
        tenantAccountSelection: undefined,
        error: undefined
      });
      await get().hydrate();
    },
    setMode: async (mode) => {
      const previousSnapshot = get().snapshot;

      set((state) => ({
        mode,
        snapshot: {
          ...state.snapshot,
          user: {
            ...state.snapshot.user,
            mode
          }
        },
        isSaving: true,
        error: undefined
      }));

      try {
        const snapshot = await updateEnterpriseWorkspaceMode(mode, previousSnapshot);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          mode: previousSnapshot.user.mode,
          error: errorMessage(error),
          isSaving: false
        });
      }
    }
  };
}
