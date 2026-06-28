import type { StateCreator } from "zustand";
import {
  createEnterpriseAssignment,
  createEnterpriseAssignmentFromTemplate,
  createEnterpriseApprovalRequest,
  createEnterpriseCurriculumStandard,
  createEnterpriseStudentSubmission,
  createEnterpriseTemplateVersion,
  publishEnterpriseTemplate,
  recordEnterpriseTemplateUse,
  retryEnterpriseLmsSyncRun,
  reviewEnterpriseStudentSubmission,
  rollbackEnterpriseTemplateVersion,
  syncEnterpriseAssignmentToLms,
  updateEnterpriseApprovalStatus,
  updateEnterpriseAssignmentDelivery,
  updateEnterpriseCurriculumStandard,
  updateEnterpriseTemplateGovernance,
  upsertEnterpriseAssignmentRubric
} from "./enterpriseApi";
import type { EnterpriseState } from "./enterpriseStore";
import { hydrateEnterpriseAssignmentCreationMutationResult } from "./enterpriseAssignmentCreationMutationResult";
import { hydrateEnterpriseAssignmentDeliveryMutationResult } from "./enterpriseAssignmentDeliveryMutationResult";
import { hydrateEnterpriseAssignmentLmsSyncMutationResult } from "./enterpriseAssignmentLmsSyncMutationResult";
import { hydrateEnterpriseAssignmentRubricMutationResult } from "./enterpriseAssignmentRubricMutationResult";
import { hydrateEnterpriseCurriculumStandardMutationResult } from "./enterpriseCurriculumStandardMutationResult";
import { hydrateEnterpriseStudentSubmissionMutationResult } from "./enterpriseStudentSubmissionMutationResult";
import { errorMessage } from "./enterpriseStoreActionUtils";
import type { ApprovalStatus, EnterpriseSnapshot } from "./types";

type EnterpriseStoreSet = Parameters<StateCreator<EnterpriseState>>[0];
type EnterpriseStoreGet = Parameters<StateCreator<EnterpriseState>>[1];

type EnterpriseStoreLearningActions = Pick<
  EnterpriseState,
  | "createAssignment"
  | "createAssignmentFromTemplate"
  | "syncAssignmentToLms"
  | "retryLmsSyncRun"
  | "updateAssignmentDelivery"
  | "upsertAssignmentRubric"
  | "createStudentSubmission"
  | "reviewStudentSubmission"
  | "submitApprovalRequest"
  | "createCurriculumStandard"
  | "updateCurriculumStandard"
  | "recordTemplateUse"
  | "createTemplateVersion"
  | "rollbackTemplateVersion"
  | "updateTemplateGovernance"
  | "publishTemplate"
  | "setApprovalStatus"
>;

function applyApprovalStatus(
  snapshot: EnterpriseSnapshot,
  id: string,
  status: ApprovalStatus
): EnterpriseSnapshot {
  const existingApproval = snapshot.approvals.find((approval) => approval.id === id);
  const approvals = snapshot.approvals.map((approval) =>
    approval.id === id ? { ...approval, status } : approval
  );
  const shouldSyncTemplate =
    existingApproval?.requestType === "template_version" &&
    Boolean(existingApproval.templateId && existingApproval.templateVersionId);
  const templates = shouldSyncTemplate
    ? snapshot.templates.map((template) => {
        if (
          template.id !== existingApproval?.templateId ||
          (template.currentVersionId !== existingApproval.templateVersionId &&
            template.currentVersionApprovalId !== existingApproval.id)
        ) {
          return template;
        }

        const approved = status === "approved";
        const rejected = status === "rejected";

        return {
          ...template,
          currentVersionApprovalId: existingApproval.id,
          currentVersionApprovalStatus: status,
          lifecycleStatus: approved ? "published" as const : "needs_review" as const,
          governanceStatus: approved
            ? "school_safe" as const
            : rejected
              ? "blocked" as const
              : "needs_review" as const,
          approved,
          approvedVersionId: approved ? template.currentVersionId : template.approvedVersionId,
          approvedVersion: approved ? template.version : template.approvedVersion
        };
      })
    : snapshot.templates;

  return {
    ...snapshot,
    approvals,
    templates,
    analytics: {
      ...snapshot.analytics,
      approvalQueueCount: approvals.filter((approval) => approval.status === "pending").length
    }
  };
}

export function createEnterpriseStoreLearningActions(
  set: EnterpriseStoreSet,
  get: EnterpriseStoreGet
): EnterpriseStoreLearningActions {
  return {
    createAssignment: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseAssignment(input);
        const { snapshot } = "assignment" in result
          ? hydrateEnterpriseAssignmentCreationMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadLmsSyncQueue();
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
    createAssignmentFromTemplate: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseAssignmentFromTemplate(input);
        set({
          snapshot: result.snapshot,
          lastTemplateAssignmentResult: result,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadProgressAnalytics();
        await get().loadCurriculumCoverageReport();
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
    syncAssignmentToLms: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await syncEnterpriseAssignmentToLms(input);
        const { snapshot } = "lmsSyncRun" in result
          ? hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadLmsSyncQueue();
        await get().loadAuditLog();
        await get().loadLaunchWorkOrderQueue();
        await get().loadRiskRegister();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
        throw error;
      }
    },
    retryLmsSyncRun: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await retryEnterpriseLmsSyncRun(input);
        const { snapshot } = "lmsSyncRun" in result
          ? hydrateEnterpriseAssignmentLmsSyncMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadLmsSyncQueue();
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
    updateAssignmentDelivery: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await updateEnterpriseAssignmentDelivery(input);
        const { snapshot } = "assignment" in result
          ? hydrateEnterpriseAssignmentDeliveryMutationResult(previousSnapshot, result)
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
    upsertAssignmentRubric: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await upsertEnterpriseAssignmentRubric(input);
        const { snapshot } = "rubric" in result
          ? hydrateEnterpriseAssignmentRubricMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadProgressAnalytics();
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
    createStudentSubmission: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseStudentSubmission(input);
        const { snapshot } = "submission" in result
          ? hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadProgressAnalytics();
        await get().loadStudentAssignments(input.studentId);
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
    reviewStudentSubmission: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await reviewEnterpriseStudentSubmission(input);
        const { snapshot } = "submission" in result
          ? hydrateEnterpriseStudentSubmissionMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadProgressAnalytics();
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
    submitApprovalRequest: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await createEnterpriseApprovalRequest(input);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadReviewTaskQueue();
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
    createCurriculumStandard: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseCurriculumStandard(input);
        const { snapshot } = "standard" in result
          ? hydrateEnterpriseCurriculumStandardMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadCurriculumCoverageReport();
        await get().loadProgressAnalytics();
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
    updateCurriculumStandard: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await updateEnterpriseCurriculumStandard(input);
        const { snapshot } = "standard" in result
          ? hydrateEnterpriseCurriculumStandardMutationResult(previousSnapshot, result)
          : { snapshot: result };
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadCurriculumCoverageReport();
        await get().loadProgressAnalytics();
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
    recordTemplateUse: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await recordEnterpriseTemplateUse(input);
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
    createTemplateVersion: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await createEnterpriseTemplateVersion(input);
        set({
          snapshot: result.snapshot,
          templateLineageReport: result.lineage,
          lastTemplateVersionResult: result,
          mode: result.snapshot.user.mode,
          isSaving: false
        });
        await get().loadReviewTaskQueue();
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
    rollbackTemplateVersion: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const result = await rollbackEnterpriseTemplateVersion(input);
        set({
          snapshot: result.snapshot,
          templateLineageReport: result.lineage,
          lastTemplateVersionResult: result,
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
    updateTemplateGovernance: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await updateEnterpriseTemplateGovernance(input);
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
    publishTemplate: async (input) => {
      const previousSnapshot = get().snapshot;

      set({ isSaving: true, error: undefined });

      try {
        const snapshot = await publishEnterpriseTemplate(input);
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
    setApprovalStatus: async (id, status) => {
      const previousSnapshot = get().snapshot;

      set((state) => ({
        snapshot: applyApprovalStatus(state.snapshot, id, status),
        isSaving: true,
        error: undefined
      }));

      try {
        const snapshot = await updateEnterpriseApprovalStatus(id, status);
        set({
          snapshot,
          mode: snapshot.user.mode,
          isSaving: false
        });
        await get().loadReviewTaskQueue();
        await get().loadAuditLog();
      } catch (error) {
        set({
          snapshot: previousSnapshot,
          error: errorMessage(error),
          isSaving: false
        });
      }
    }
  };
}
