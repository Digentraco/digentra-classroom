import { create } from "zustand";
import { createEnterpriseStoreLearningActions } from "./enterpriseStoreLearningActions";
import { createEnterpriseStoreLoadActions } from "./enterpriseStoreLoadActions";
import { createEnterpriseStoreOperationsActions } from "./enterpriseStoreOperationsActions";
import { createEnterpriseStoreReadinessActions } from "./enterpriseStoreReadinessActions";
import { createEnterpriseStoreTenantActions } from "./enterpriseStoreTenantActions";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  getRuntimeEnterpriseTenantAccountSelection,
  type EnterpriseTenantAccountSelection
} from "./enterpriseTenantAccountPersistence";
import type { EnterpriseSnapshotAuthority } from "./enterpriseRouteGuard";
import type { EnterpriseInvitationCreationResponse } from "./enterpriseInvitationCredentialRecoveryContract";
import {
  AiSafetyEvaluationSummary,
  ApprovalStatus,
  AcceptEnterpriseInvitationInput,
  ActivateTenantLaunchInput,
  Assignment,
  AuditIntegrityReport,
  AuditLogEntry,
  CreateAssignmentInput,
  CreateApprovalRequestInput,
  CreateClassroomInput,
  CreateCurriculumStandardInput,
  CreateDataExportRequestInput,
  CreateDataSubjectRequestInput,
  HardenEnterpriseDataGovernanceInput,
  CreateAccessReviewInput,
  CompleteAccessReviewInput,
  AccessReviewResult,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseAccessReviewInput,
  DeprovisionEnterpriseUserInput,
  DeprovisionEnterpriseUserResult,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseIncidentInput,
  CreateEnterpriseInvitationInput,
  CreateEnterpriseReportExportInput,
  CreateSessionPolicyExceptionApprovalInput,
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  CreateRiskRemediationPlanInput,
  CreateRiskRemediationPlanResult,
  DistrictLaunchConsole,
  CreateOrganizationUnitInput,
  CreateStudentInput,
  CreateStudentSubmissionInput,
  CreateTeacherSeatInput,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSupportSlaSummary,
  EnterpriseProgressAnalytics,
  EnterpriseIncidentMutationResult,
  EnterpriseIncidentQueueSummary,
  EnterpriseIdpDirectoryReadinessSummary,
  CurriculumCoverageReport,
  IdentityProviderDirectoryEventRetryResult,
  IdentityProviderDirectorySyncJobRunResult,
  IdentityProviderDirectorySyncResult,
  LaunchEvidencePacket,
  EnterpriseRiskRegister,
  EnterpriseServiceHealthSummary,
  EnterpriseSsoReadinessSummary,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseUsageReport,
  DistrictLaunchUnitActionInput,
  EvaluateSsoClaimsInput,
  LaunchWorkOrderQueueSummary,
  LmsSyncQueueSummary,
  PublishTemplateInput,
  RunDataRetentionInput,
  RunIdentityProviderDirectorySyncInput,
  RunIdentityProviderDirectorySyncJobInput,
  RunRosterImportInput,
  RunRosterSyncJobInput,
  RetryIdentityProviderDirectoryEventInput,
  RetryLmsSyncRunInput,
  RunLaunchSlaMonitorInput,
  ReviewLaunchWorkOrderSlaInput,
  ReviewStudentSubmissionInput,
  SignOffTenantLaunchInput,
  ReviewTaskQueueSummary,
  SsoClaimsEvaluation,
  HardenEnterpriseAiSafetyInput,
  SyncAssignmentToLmsInput,
  TemplateAssignmentPipelineInput,
  TemplateAssignmentPipelineResult,
  CreateTemplateVersionInput,
  RollbackTemplateVersionInput,
  TemplateLineageReport,
  TemplateVersionMutationResult,
  UpdateAdminNotificationInput,
  UpdateAssignmentDeliveryInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateDataSubjectRequestInput,
  UpdateEnterpriseIncidentInput,
  UpdateCompliancePolicyRuleInput,
  UpdateCurriculumStandardInput,
  UpdateImplementationChecklistItemInput,
  UpdateLaunchWorkOrderInput,
  UpdateLaunchOperationsPolicyInput,
  UpdateOrganizationUnitInput,
  UpdatePolicyViolationStatusInput,
  UpdateRosterImportIssueInput,
  UpdateRolePermissionsInput,
  UpdateSchoolBrandingInput,
  UpdateSessionPolicyExceptionApprovalInput,
  UpdateSsoInput,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterpriseRenewalReadinessInput,
  HardenEnterpriseSsoInput,
  UpdateTenantExportPolicyInput,
  UpdateTenantPlanInput,
  UpdateTenantSecurityInput,
  UpdateTemplateGovernanceInput,
  UpdateUserRolesInput,
  UseTemplateInput,
  UpsertAssignmentRubricInput,
  UpsertIdentityProviderDirectorySyncJobInput,
  UpsertSsoClaimMappingInput,
  UpsertRosterSyncJobInput,
  WorkspaceMode
} from "./types";

export interface EnterpriseState {
  snapshot: EnterpriseSnapshot;
  snapshotAuthority: EnterpriseSnapshotAuthority;
  auditLog: AuditLogEntry[];
  auditIntegrity?: AuditIntegrityReport;
  studentAssignments: Assignment[];
  usageReport?: EnterpriseUsageReport;
  progressAnalytics?: EnterpriseProgressAnalytics;
  curriculumCoverageReport?: CurriculumCoverageReport;
  riskRegister?: EnterpriseRiskRegister;
  serviceHealthSummary?: EnterpriseServiceHealthSummary;
  continuitySummary?: EnterpriseContinuitySummary;
  legalPrivacySummary?: EnterpriseLegalPrivacySummary;
  supportSlaSummary?: EnterpriseSupportSlaSummary;
  accessibilitySummary?: EnterpriseAccessibilitySummary;
  procurementReadinessPacket?: EnterpriseProcurementReadinessPacket;
  ssoReadinessSummary?: EnterpriseSsoReadinessSummary;
  idpDirectoryReadinessSummary?: EnterpriseIdpDirectoryReadinessSummary;
  renewalEvidencePacket?: EnterpriseRenewalEvidencePacket;
  launchEvidencePacket?: LaunchEvidencePacket;
  trustEvidencePacket?: EnterpriseTrustEvidencePacket;
  districtLaunchConsole?: DistrictLaunchConsole;
  incidentQueue?: EnterpriseIncidentQueueSummary;
  launchWorkOrderQueue?: LaunchWorkOrderQueueSummary;
  reviewTaskQueue?: ReviewTaskQueueSummary;
  lmsSyncQueue?: LmsSyncQueueSummary;
  aiSafetySummary?: AiSafetyEvaluationSummary;
  lastSsoClaimsEvaluation?: SsoClaimsEvaluation;
  lastRiskRemediationPlan?: CreateRiskRemediationPlanResult["plan"];
  lastTemplateAssignmentResult?: TemplateAssignmentPipelineResult;
  templateLineageReport?: TemplateLineageReport;
  lastTemplateVersionResult?: TemplateVersionMutationResult;
  tenantAccountSelection?: EnterpriseTenantAccountSelection;
  mode: WorkspaceMode;
  hasHydrated: boolean;
  isHydrating: boolean;
  isSaving: boolean;
  error?: string;
  hydrate: () => Promise<void>;
  loadAuditLog: () => Promise<void>;
  loadAuditIntegrity: () => Promise<void>;
  loadAnalytics: () => Promise<void>;
  loadUsageReport: () => Promise<void>;
  loadImplementationReadiness: () => Promise<void>;
  loadProgressAnalytics: () => Promise<void>;
  loadCurriculumCoverageReport: () => Promise<void>;
  loadRiskRegister: () => Promise<void>;
  loadServiceHealth: () => Promise<void>;
  loadContinuity: () => Promise<void>;
  loadLegalPrivacy: () => Promise<void>;
  loadSupportSla: () => Promise<void>;
  loadAccessibility: () => Promise<void>;
  loadProcurementReadiness: () => Promise<void>;
  loadSsoReadiness: () => Promise<void>;
  loadIdpDirectoryReadiness: () => Promise<void>;
  hardenSsoReadiness: (input?: HardenEnterpriseSsoInput) => Promise<void>;
  hardenIdpDirectoryReadiness: (input?: HardenEnterpriseIdpDirectoryInput) => Promise<void>;
  hardenAccessReviewReadiness: (input?: HardenEnterpriseAccessReviewInput) => Promise<void>;
  createRiskRemediationPlan: (input?: CreateRiskRemediationPlanInput) => Promise<void>;
  loadRenewalEvidencePacket: () => Promise<void>;
  loadLaunchEvidencePacket: () => Promise<void>;
  loadTrustEvidencePacket: () => Promise<void>;
  loadDistrictLaunchConsole: () => Promise<void>;
  loadIncidentQueue: () => Promise<void>;
  loadLaunchWorkOrderQueue: () => Promise<void>;
  loadReviewTaskQueue: () => Promise<void>;
  loadLmsSyncQueue: () => Promise<void>;
  hardenLmsReadiness: (input?: HardenEnterpriseLmsReadinessInput) => Promise<void>;
  loadAiSafetySummary: () => Promise<void>;
  hardenAiSafetyReadiness: (input?: HardenEnterpriseAiSafetyInput) => Promise<void>;
  loadStudentAssignments: (studentId: string) => Promise<void>;
  loadTemplateLineage: (templateId: string) => Promise<void>;
  createReportExport: (input: CreateEnterpriseReportExportInput) => Promise<void>;
  createAssignment: (input: CreateAssignmentInput) => Promise<void>;
  createAssignmentFromTemplate: (
    input: TemplateAssignmentPipelineInput
  ) => Promise<TemplateAssignmentPipelineResult>;
  syncAssignmentToLms: (input: SyncAssignmentToLmsInput) => Promise<void>;
  retryLmsSyncRun: (input: RetryLmsSyncRunInput) => Promise<void>;
  updateAssignmentDelivery: (input: UpdateAssignmentDeliveryInput) => Promise<void>;
  upsertAssignmentRubric: (input: UpsertAssignmentRubricInput) => Promise<void>;
  createStudentSubmission: (input: CreateStudentSubmissionInput) => Promise<void>;
  reviewStudentSubmission: (input: ReviewStudentSubmissionInput) => Promise<void>;
  submitApprovalRequest: (input: CreateApprovalRequestInput) => Promise<void>;
  createTeacherSeat: (input: CreateTeacherSeatInput) => Promise<void>;
  createClassroom: (input: CreateClassroomInput) => Promise<void>;
  createStudent: (input: CreateStudentInput) => Promise<void>;
  deprovisionUser: (input: DeprovisionEnterpriseUserInput) => Promise<DeprovisionEnterpriseUserResult>;
  createAccessReview: (input?: CreateAccessReviewInput) => Promise<AccessReviewResult>;
  completeAccessReview: (input: CompleteAccessReviewInput) => Promise<AccessReviewResult>;
  createCurriculumStandard: (input: CreateCurriculumStandardInput) => Promise<void>;
  updateCurriculumStandard: (input: UpdateCurriculumStandardInput) => Promise<void>;
  runRosterImport: (input: RunRosterImportInput) => Promise<void>;
  upsertRosterSyncJob: (input: UpsertRosterSyncJobInput) => Promise<void>;
  runRosterSyncJob: (input: RunRosterSyncJobInput) => Promise<void>;
  updateRosterImportIssue: (input: UpdateRosterImportIssueInput) => Promise<void>;
  updateAdminNotification: (input: UpdateAdminNotificationInput) => Promise<void>;
  reviewTenantHealth: () => Promise<void>;
  updateCustomerSuccessMilestone: (input: UpdateCustomerSuccessMilestoneInput) => Promise<void>;
  recordTemplateUse: (input: UseTemplateInput) => Promise<void>;
  createTemplateVersion: (input: CreateTemplateVersionInput) => Promise<TemplateVersionMutationResult>;
  rollbackTemplateVersion: (input: RollbackTemplateVersionInput) => Promise<TemplateVersionMutationResult>;
  updateTemplateGovernance: (input: UpdateTemplateGovernanceInput) => Promise<void>;
  publishTemplate: (input: PublishTemplateInput) => Promise<void>;
  updateSso: (input: UpdateSsoInput) => Promise<void>;
  upsertSsoClaimMapping: (input: UpsertSsoClaimMappingInput) => Promise<void>;
  evaluateSsoClaims: (input: EvaluateSsoClaimsInput) => Promise<SsoClaimsEvaluation>;
  updateSecurityPolicy: (input: UpdateTenantSecurityInput) => Promise<void>;
  updateBranding: (input: UpdateSchoolBrandingInput) => Promise<void>;
  updateExportPolicy: (input: UpdateTenantExportPolicyInput) => Promise<void>;
  updateTenantPlan: (input: UpdateTenantPlanInput) => Promise<void>;
  createDataExport: (input: CreateDataExportRequestInput) => Promise<void>;
  runDataRetention: (input: RunDataRetentionInput) => Promise<void>;
  upsertIdentityProviderDirectorySyncJob: (
    input: UpsertIdentityProviderDirectorySyncJobInput
  ) => Promise<void>;
  runIdentityProviderDirectorySyncJob: (
    input: RunIdentityProviderDirectorySyncJobInput
  ) => Promise<IdentityProviderDirectorySyncJobRunResult>;
  retryIdentityProviderDirectoryEvent: (
    input: RetryIdentityProviderDirectoryEventInput
  ) => Promise<IdentityProviderDirectoryEventRetryResult>;
  runIdentityProviderDirectorySync: (
    input: RunIdentityProviderDirectorySyncInput
  ) => Promise<IdentityProviderDirectorySyncResult>;
  createDataSubjectRequest: (input: CreateDataSubjectRequestInput) => Promise<void>;
  updateDataSubjectRequest: (input: UpdateDataSubjectRequestInput) => Promise<void>;
  hardenDataGovernanceReadiness: (input: HardenEnterpriseDataGovernanceInput) => Promise<void>;
  updateImplementationStep: (input: UpdateImplementationChecklistItemInput) => Promise<void>;
  activateTenantLaunch: (input?: ActivateTenantLaunchInput) => Promise<void>;
  signOffTenantLaunch: (input: SignOffTenantLaunchInput) => Promise<void>;
  createLaunchApprovalWorkOrders: (input?: CreateLaunchApprovalWorkOrdersInput) => Promise<void>;
  createPolicyViolationWorkOrders: (input?: CreatePolicyViolationWorkOrdersInput) => Promise<void>;
  hardenPolicyReadiness: (input?: HardenEnterprisePolicyReadinessInput) => Promise<void>;
  hardenLaunchReadiness: (input?: HardenEnterpriseLaunchReadinessInput) => Promise<void>;
  hardenLaunchApproval: (input?: HardenEnterpriseLaunchApprovalInput) => Promise<void>;
  hardenAdoptionReadiness: (input?: HardenEnterpriseAdoptionReadinessInput) => Promise<void>;
  hardenRenewalReadiness: (input?: HardenEnterpriseRenewalReadinessInput) => Promise<void>;
  runDistrictLaunchUnitAction: (input: DistrictLaunchUnitActionInput) => Promise<void>;
  updateLaunchWorkOrder: (input: UpdateLaunchWorkOrderInput) => Promise<void>;
  createIncident: (input: CreateEnterpriseIncidentInput) => Promise<EnterpriseIncidentMutationResult>;
  updateIncident: (input: UpdateEnterpriseIncidentInput) => Promise<EnterpriseIncidentMutationResult>;
  updateLaunchOperationsPolicy: (input: UpdateLaunchOperationsPolicyInput) => Promise<void>;
  reviewLaunchWorkOrderSla: (input?: ReviewLaunchWorkOrderSlaInput) => Promise<void>;
  runLaunchSlaMonitor: (
    input?: RunLaunchSlaMonitorInput,
    options?: { signal?: AbortSignal }
  ) => Promise<void>;
  createOrganizationUnit: (input: CreateOrganizationUnitInput) => Promise<void>;
  updateOrganizationUnit: (input: UpdateOrganizationUnitInput) => Promise<void>;
  updateCompliancePolicyRule: (input: UpdateCompliancePolicyRuleInput) => Promise<void>;
  updatePolicyViolationStatus: (
    violationId: string,
    input: UpdatePolicyViolationStatusInput
  ) => Promise<void>;
  acknowledgePolicyViolation: (violationId: string) => Promise<void>;
  createInvitation: (
    input: CreateEnterpriseInvitationInput
  ) => Promise<EnterpriseInvitationCreationResponse["result"]>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  acceptInvitation: (input: AcceptEnterpriseInvitationInput) => Promise<void>;
  createDemoSession: (input: CreateEnterpriseDemoSessionInput) => Promise<void>;
  updateRolePermissions: (input: UpdateRolePermissionsInput) => Promise<void>;
  updateUserRoles: (input: UpdateUserRolesInput) => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  requestSessionPolicyExceptionApproval: (input: CreateSessionPolicyExceptionApprovalInput) => Promise<void>;
  reviewSessionPolicyExceptionApproval: (input: UpdateSessionPolicyExceptionApprovalInput) => Promise<void>;
  selectTenantAccount: (
    selection: EnterpriseTenantAccountSelection,
    options?: { hydrateAfterSelect?: boolean }
  ) => Promise<void>;
  clearTenantAccountSelection: () => Promise<void>;
  setMode: (mode: WorkspaceMode) => Promise<void>;
  setApprovalStatus: (id: string, status: ApprovalStatus) => Promise<void>;
  clearError: () => void;
}

export const useEnterpriseStore = create<EnterpriseState>((set, get) => ({
  snapshot: enterpriseSnapshot,
  snapshotAuthority: "unverified",
  auditLog: [],
  auditIntegrity: undefined,
  studentAssignments: [],
  usageReport: undefined,
  progressAnalytics: undefined,
  curriculumCoverageReport: undefined,
  riskRegister: undefined,
  serviceHealthSummary: undefined,
  continuitySummary: undefined,
  legalPrivacySummary: undefined,
  supportSlaSummary: undefined,
  accessibilitySummary: undefined,
  procurementReadinessPacket: undefined,
  ssoReadinessSummary: undefined,
  idpDirectoryReadinessSummary: undefined,
  incidentQueue: undefined,
  lastTemplateAssignmentResult: undefined,
  reviewTaskQueue: undefined,
  lmsSyncQueue: undefined,
  aiSafetySummary: undefined,
  lastSsoClaimsEvaluation: undefined,
  lastRiskRemediationPlan: undefined,
  templateLineageReport: undefined,
  lastTemplateVersionResult: undefined,
  tenantAccountSelection: getRuntimeEnterpriseTenantAccountSelection(),
  mode: enterpriseSnapshot.user.mode,
  hasHydrated: false,
  isHydrating: false,
  isSaving: false,
  ...createEnterpriseStoreLoadActions(set, get),
  ...createEnterpriseStoreReadinessActions(set, get),
  ...createEnterpriseStoreTenantActions(set, get),
  ...createEnterpriseStoreLearningActions(set, get),
  ...createEnterpriseStoreOperationsActions(set, get),
  clearError: () => set({ error: undefined })
}));
