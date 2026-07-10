import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-api-worker-contract-report.json");
const behaviorReportPath = path.join(
  rootDir,
  "work",
  "cloudflare-api-worker-vitest-report.json"
);
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const apiWorkerPath = path.join(rootDir, "cloudflare", "api-worker.ts");
// Line-count ratchet gate (docs/enterprise-worker-monolith-split-plan.md section 11).
// Lower after every wave-closing slice; raising this constant is forbidden and
// must be treated as a broken gate, not a config tweak.
// Revalidated at Slice S44as (2026-07-10): verifier count 27,387 lines.
const apiWorkerMaxLines = 27400;
const enterpriseApiContractPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiContract.ts"
);
const apiWorkerQueuePath = path.join(rootDir, "cloudflare", "api-worker", "aiOutboxQueue.ts");
const apiWorkerAiConfigReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiConfigReadRoutes.ts"
);
const apiWorkerAiConfigWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiConfigWriteRoutes.ts"
);
const apiWorkerAiGovernanceReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiGovernanceReadRoutes.ts"
);
const apiWorkerAiJobSubmissionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobSubmissionWriteRoutes.ts"
);
const apiWorkerAiSafetyHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiSafetyHardeningWriteRoutes.ts"
);
const apiWorkerAiJobsReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobsReadRoutes.ts"
);
const apiWorkerAiMediaReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiMediaReadRoutes.ts"
);
const apiWorkerAiMediaWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiMediaWriteRoutes.ts"
);
const apiWorkerAiOperationsReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOperationsReadRoutes.ts"
);
const apiWorkerAiOutboxReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxReadRoutes.ts"
);
const apiWorkerAiOutboxClaimWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxClaimWriteRoutes.ts"
);
const apiWorkerAiOutboxDispatchResultWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxDispatchResultWriteRoutes.ts"
);
const apiWorkerAiOutboxDispatchWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxDispatchWriteRoutes.ts"
);
const apiWorkerAiOutboxRetryWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxRetryWriteRoutes.ts"
);
const apiWorkerFalWebhookWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "falWebhookWriteRoutes.ts"
);
const apiWorkerClerkWebhookWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "clerkWebhookWriteRoutes.ts"
);
const apiWorkerClerkWebhookWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "clerkWebhookWriteModel.ts"
);
const apiWorkerAiOutboxWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxWriteModel.ts"
);
const apiWorkerAiJobSubmissionWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobSubmissionWriteModel.ts"
);
const apiWorkerFalWebhookWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "falWebhookWriteModel.ts"
);
const apiWorkerGenerateResourceWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "generateResourceWriteModel.ts"
);
const apiWorkerAiMediaLifecycleWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiMediaLifecycleWriteModel.ts"
);
const apiWorkerAiMediaLifecyclePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiMediaLifecyclePrimitives.ts"
);
const apiWorkerAiMediaLifecyclePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiMediaLifecyclePrimitives.test.ts"
);
const apiWorkerAiSafetyHardeningPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiSafetyHardeningPrimitives.ts"
);
const apiWorkerAiSafetyHardeningPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiSafetyHardeningPrimitives.test.ts"
);
const apiWorkerAiProviderConfigWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiProviderConfigWriteModel.ts"
);
const apiWorkerAiSafetyHardeningWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiSafetyHardeningWriteModel.ts"
);
const apiWorkerSsoSessionWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoSessionWriteModel.ts"
);
const apiWorkerInvitationWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationWriteModel.ts"
);
const apiWorkerRosterIdentityWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterIdentityWriteModel.ts"
);
const apiWorkerAccessReviewWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewWriteModel.ts"
);
const apiWorkerUserAccessControlWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userAccessControlWriteModel.ts"
);
const apiWorkerSessionPolicyExceptionWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPolicyExceptionWriteModel.ts"
);
const apiWorkerSessionPolicyExceptionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPolicyExceptionPrimitives.ts"
);
const apiWorkerSessionPolicyExceptionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPolicyExceptionPrimitives.test.ts"
);
const apiWorkerSsoGovernanceWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoGovernanceWriteModel.ts"
);
const apiWorkerTemplateWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateWriteModel.ts"
);
const apiWorkerAssignmentWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentWriteModel.ts"
);
const apiWorkerSubmissionWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "submissionWriteModel.ts"
);
const apiWorkerLmsSyncWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsSyncWriteModel.ts"
);
const apiWorkerLmsSyncRetryPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsSyncRetryPrimitives.ts"
);
const apiWorkerLmsSyncRetryPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsSyncRetryPrimitives.test.ts"
);
const apiWorkerApprovalsWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalsWriteModel.ts"
);
const apiWorkerCurriculumWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "curriculumWriteModel.ts"
);
const apiWorkerRosterOperationsWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterOperationsWriteModel.ts"
);
const apiWorkerRosterImportIssuePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterImportIssuePrimitives.ts"
);
const apiWorkerRosterImportIssuePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterImportIssuePrimitives.test.ts"
);
const apiWorkerImplementationChecklistPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "implementationChecklistPrimitives.ts"
);
const apiWorkerImplementationChecklistPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "implementationChecklistPrimitives.test.ts"
);
const apiWorkerAdminNotificationPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "adminNotificationPrimitives.ts"
);
const apiWorkerAdminNotificationPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "adminNotificationPrimitives.test.ts"
);
const apiWorkerDataSubjectRequestPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataSubjectRequestPrimitives.ts"
);
const apiWorkerDataSubjectRequestPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataSubjectRequestPrimitives.test.ts"
);
const apiWorkerDataGovernanceHardeningPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataGovernanceHardeningPrimitives.ts"
);
const apiWorkerDataGovernanceHardeningPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataGovernanceHardeningPrimitives.test.ts"
);
const apiWorkerDataRetentionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataRetentionPrimitives.ts"
);
const apiWorkerDataRetentionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataRetentionPrimitives.test.ts"
);
const apiWorkerIdpDirectoryEventPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryEventPrimitives.ts"
);
const apiWorkerIdpDirectoryEventPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryEventPrimitives.test.ts"
);
const apiWorkerWorkspaceModePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workspaceModePrimitives.ts"
);
const apiWorkerWorkspaceModePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workspaceModePrimitives.test.ts"
);
const apiWorkerLaunchInputPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchInputPrimitives.ts"
);
const apiWorkerLaunchInputPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchInputPrimitives.test.ts"
);
const apiWorkerLaunchApprovalWorkOrdersPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchApprovalWorkOrdersPrimitives.ts"
);
const apiWorkerLaunchApprovalWorkOrdersPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchApprovalWorkOrdersPrimitives.test.ts"
);
const apiWorkerTenantLaunchActivationPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchActivationPrimitives.ts"
);
const apiWorkerTenantLaunchActivationPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchActivationPrimitives.test.ts"
);
const apiWorkerTenantLaunchSignOffPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchSignOffPrimitives.ts"
);
const apiWorkerTenantLaunchSignOffPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchSignOffPrimitives.test.ts"
);
const apiWorkerIdpDirectoryWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryWriteModel.ts"
);
const apiWorkerDataGovernanceWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataGovernanceWriteModel.ts"
);
const apiWorkerTenantSettingsWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantSettingsWriteModel.ts"
);
const apiWorkerLaunchWorkOrderWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchWorkOrderWriteModel.ts"
);
const apiWorkerCustomerComplianceWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "customerComplianceWriteModel.ts"
);
const apiWorkerCustomerComplianceWriteModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "customerComplianceWriteModel.test.ts"
);
const apiWorkerIncidentWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "incidentWriteModel.ts"
);
const apiWorkerIncidentWriteModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "incidentWriteModel.test.ts"
);
const apiWorkerRiskRemediationWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "riskRemediationWriteModel.ts"
);
const apiWorkerRiskRemediationWriteModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "riskRemediationWriteModel.test.ts"
);
const apiWorkerLaunchReadinessWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchReadinessWriteModel.ts"
);
const apiWorkerLaunchReadinessWriteModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchReadinessWriteModel.test.ts"
);
const apiWorkerInvitationAcceptWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationAcceptWriteRoutes.ts"
);
const apiWorkerInvitationCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationCreateWriteRoutes.ts"
);
const apiWorkerInvitationRevokeWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationRevokeWriteRoutes.ts"
);
const apiWorkerLmsReadinessHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsReadinessHardeningWriteRoutes.ts"
);
const apiWorkerLmsSyncRetryWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsSyncRetryWriteRoutes.ts"
);
const apiWorkerTeacherSeatWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "teacherSeatWriteRoutes.ts"
);
const apiWorkerClassroomCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "classroomCreateWriteRoutes.ts"
);
const apiWorkerStudentCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "studentCreateWriteRoutes.ts"
);
const apiWorkerAssignmentCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentCreateWriteRoutes.ts"
);
const apiWorkerAssignmentDeliveryWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentDeliveryWriteRoutes.ts"
);
const apiWorkerAssignmentLmsSyncWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentLmsSyncWriteRoutes.ts"
);
const apiWorkerAssignmentSubmissionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionWriteRoutes.ts"
);
const apiWorkerAssignmentSubmissionReviewWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionReviewWriteRoutes.ts"
);
const apiWorkerAnalyticsRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "analyticsRoutes.ts"
);
const apiWorkerAccessControlWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessControlWriteRoutes.ts"
);
const apiWorkerAccessReviewCreationWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCreationWriteRoutes.ts"
);
const apiWorkerAccessReviewCompletionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCompletionWriteRoutes.ts"
);
const apiWorkerAccessReviewHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewHardeningWriteRoutes.ts"
);
const apiWorkerBrandingWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "brandingWriteRoutes.ts"
);
const apiWorkerAdminNotificationWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "adminNotificationWriteRoutes.ts"
);
const apiWorkerRosterImportWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterImportWriteRoutes.ts"
);
const apiWorkerRosterImportIssueWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterImportIssueWriteRoutes.ts"
);
const apiWorkerRosterSyncJobRunWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterSyncJobRunWriteRoutes.ts"
);
const apiWorkerRosterSyncJobWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "rosterSyncJobWriteRoutes.ts"
);
const apiWorkerPolicyViolationStatusWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationStatusWriteRoutes.ts"
);
const apiWorkerPolicyViolationAcknowledgeWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationAcknowledgeWriteRoutes.ts"
);
const apiWorkerPolicyViolationWorkOrderWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationWorkOrderWriteRoutes.ts"
);
const apiWorkerPolicyReadinessHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyReadinessHardeningWriteRoutes.ts"
);
const apiWorkerCompliancePolicyWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "compliancePolicyWriteRoutes.ts"
);
const apiWorkerTenantHealthReviewWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantHealthReviewWriteRoutes.ts"
);
const apiWorkerCustomerSuccessMilestoneWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "customerSuccessMilestoneWriteRoutes.ts"
);
const apiWorkerDataExportCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataExportCreateWriteRoutes.ts"
);
const apiWorkerDataGovernanceHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataGovernanceHardeningWriteRoutes.ts"
);
const apiWorkerDataRetentionRunWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataRetentionRunWriteRoutes.ts"
);
const apiWorkerDataSubjectRequestCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataSubjectRequestCreateWriteRoutes.ts"
);
const apiWorkerDataSubjectRequestStatusWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "dataSubjectRequestStatusWriteRoutes.ts"
);
const apiWorkerDemoSessionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "demoSessionWriteRoutes.ts"
);
const apiWorkerDemoSessionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "demoSessionPrimitives.ts"
);
const apiWorkerDemoSessionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "demoSessionPrimitives.test.ts"
);
const apiWorkerTemplateAssignmentWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateAssignmentWriteRoutes.ts"
);
const apiWorkerTemplateGovernanceWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateGovernanceWriteRoutes.ts"
);
const apiWorkerTemplatePublishWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templatePublishWriteRoutes.ts"
);
const apiWorkerTemplateRollbackWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateRollbackWriteRoutes.ts"
);
const apiWorkerTemplateUseWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateUseWriteRoutes.ts"
);
const apiWorkerTemplateVersionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateVersionWriteRoutes.ts"
);
const apiWorkerUserDeprovisionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userDeprovisionWriteRoutes.ts"
);
const apiWorkerWorkspaceModeWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workspaceModeWriteRoutes.ts"
);
const apiWorkerApprovalsWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalsWriteRoutes.ts"
);
const apiWorkerAssignmentRubricWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentRubricWriteRoutes.ts"
);
const apiWorkerCurriculumStandardWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "curriculumStandardWriteRoutes.ts"
);
const apiWorkerDistrictLaunchReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "districtLaunchReadRoutes.ts"
);
const apiWorkerDistrictLaunchUnitActionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "districtLaunchUnitActionWriteRoutes.ts"
);
const apiWorkerDistrictLaunchUnitActionWriteModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "districtLaunchUnitActionWriteModel.ts"
);
const apiWorkerAuditReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "auditReadRoutes.ts"
);
const apiWorkerOperationalReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "operationalReadRoutes.ts"
);
const apiWorkerOrganizationUnitCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "organizationUnitCreateWriteRoutes.ts"
);
const apiWorkerOrganizationUnitUpdateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "organizationUnitUpdateWriteRoutes.ts"
);
const apiWorkerQueueReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "queueReadRoutes.ts"
);
const apiWorkerImplementationReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "implementationReadRoutes.ts"
);
const apiWorkerInstructionalReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "instructionalReadRoutes.ts"
);
const apiWorkerGenerateResourceWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "generateResourceWriteRoutes.ts"
);
const apiWorkerIdpDirectorySyncWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectorySyncWriteRoutes.ts"
);
const apiWorkerIdpDirectorySyncJobWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectorySyncJobWriteRoutes.ts"
);
const apiWorkerIdpDirectoryWebhookWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryWebhookWriteRoutes.ts"
);
const apiWorkerIdpDirectorySyncJobRunWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectorySyncJobRunWriteRoutes.ts"
);
const apiWorkerIdpDirectoryEventRetryWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryEventRetryWriteRoutes.ts"
);
const apiWorkerIdpDirectoryHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idpDirectoryHardeningWriteRoutes.ts"
);
const apiWorkerLaunchWorkOrderUpdateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchWorkOrderUpdateWriteRoutes.ts"
);
const apiWorkerLaunchWorkOrderSlaMonitorWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchWorkOrderSlaMonitorWriteRoutes.ts"
);
const apiWorkerLaunchWorkOrderSlaReviewWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchWorkOrderSlaReviewWriteRoutes.ts"
);
const apiWorkerIncidentReviewReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "incidentReviewReadRoutes.ts"
);
const apiWorkerIncidentCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "incidentCreateWriteRoutes.ts"
);
const apiWorkerIncidentUpdateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "incidentUpdateWriteRoutes.ts"
);
const apiWorkerHealthRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "healthRoutes.ts"
);
const apiWorkerImplementationChecklistWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "implementationChecklistWriteRoutes.ts"
);
const apiWorkerAdoptionReadinessHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "adoptionReadinessHardeningWriteRoutes.ts"
);
const apiWorkerRenewalReadinessHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "renewalReadinessHardeningWriteRoutes.ts"
);
const apiWorkerLaunchReadinessHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchReadinessHardeningWriteRoutes.ts"
);
const apiWorkerLaunchApprovalHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchApprovalHardeningWriteRoutes.ts"
);
const apiWorkerLaunchApprovalWorkOrderWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchApprovalWorkOrderWriteRoutes.ts"
);
const apiWorkerTenantLaunchActivationWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchActivationWriteRoutes.ts"
);
const apiWorkerTenantLaunchSignOffWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantLaunchSignOffWriteRoutes.ts"
);
const apiWorkerLaunchOperationsPolicyWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchOperationsPolicyWriteRoutes.ts"
);
const apiWorkerReportReadRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "reportReadRoutes.ts"
);
const apiWorkerReportExportCreateWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "reportExportCreateWriteRoutes.ts"
);
const apiWorkerRiskRegisterRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "riskRegisterRoutes.ts"
);
const apiWorkerRiskRemediationPlanWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "riskRemediationPlanWriteRoutes.ts"
);
const apiWorkerSecurityReadinessRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "securityReadinessRoutes.ts"
);
const apiWorkerSessionPolicyExceptionApprovalWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPolicyExceptionApprovalWriteRoutes.ts"
);
const apiWorkerSessionPolicyExceptionStatusWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPolicyExceptionStatusWriteRoutes.ts"
);
const apiWorkerSessionRevokeWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionRevokeWriteRoutes.ts"
);
const apiWorkerSsoClaimMappingWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoClaimMappingWriteRoutes.ts"
);
const apiWorkerSsoClaimsEvaluationWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoClaimsEvaluationWriteRoutes.ts"
);
const apiWorkerSsoConfigurationWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoConfigurationWriteRoutes.ts"
);
const apiWorkerSsoHardeningWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoHardeningWriteRoutes.ts"
);
const apiWorkerSsoSessionWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoSessionWriteRoutes.ts"
);
const apiWorkerTenantExportPolicyWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantExportPolicyWriteRoutes.ts"
);
const apiWorkerTenantPlanWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantPlanWriteRoutes.ts"
);
const apiWorkerTenantSecurityPolicyWriteRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "tenantSecurityPolicyWriteRoutes.ts"
);
const apiWorkerSnapshotRoutesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "snapshotRoutes.ts"
);
const apiWorkerPostgresTransactionPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "postgresTransaction.ts"
);
const apiWorkerPostgresTransactionTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "postgresTransaction.test.ts"
);
const apiWorkerRequestPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "requestPrimitives.ts"
);
const apiWorkerRequestPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "requestPrimitives.test.ts"
);
const apiWorkerEmptyJsonObjectPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "emptyJsonObjectPrimitives.ts"
);
const apiWorkerEmptyJsonObjectPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "emptyJsonObjectPrimitives.test.ts"
);
const apiWorkerConfigPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "configPrimitives.ts"
);
const apiWorkerConfigPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "configPrimitives.test.ts"
);
const apiWorkerRuntimeGuardsPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "runtimeGuards.ts"
);
const apiWorkerRuntimeGuardsTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "runtimeGuards.test.ts"
);
const apiWorkerWorkerErrorsPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workerErrors.ts"
);
const apiWorkerWorkerErrorsTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workerErrors.test.ts"
);
const apiWorkerQueryPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "queryPrimitives.ts"
);
const apiWorkerQueryPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "queryPrimitives.test.ts"
);
const apiWorkerUsageReportQueryPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "usageReportQueryPrimitives.ts"
);
const apiWorkerUsageReportQueryPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "usageReportQueryPrimitives.test.ts"
);
const apiWorkerAppRateLimitPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "appRateLimit.ts"
);
const apiWorkerAppRateLimitTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "appRateLimit.test.ts"
);
const apiWorkerWorkerConfigPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workerConfig.ts"
);
const apiWorkerWorkerConfigTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workerConfig.test.ts"
);
const apiWorkerResponsePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "responsePrimitives.ts"
);
const apiWorkerResponsePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "responsePrimitives.test.ts"
);
const apiWorkerCryptoPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "cryptoPrimitives.ts"
);
const apiWorkerCryptoPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "cryptoPrimitives.test.ts"
);
const apiWorkerSecretPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "secretPrimitives.ts"
);
const apiWorkerSecretPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "secretPrimitives.test.ts"
);
const apiWorkerSessionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPrimitives.ts"
);
const apiWorkerSessionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionPrimitives.test.ts"
);
const apiWorkerSsoJwtPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoJwtPrimitives.ts"
);
const apiWorkerSsoJwtPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "ssoJwtPrimitives.test.ts"
);
const apiWorkerWebhookPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "webhookPrimitives.ts"
);
const apiWorkerWebhookPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "webhookPrimitives.test.ts"
);
const apiWorkerWebhookEventPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "webhookEventPrimitives.ts"
);
const apiWorkerWebhookEventPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "webhookEventPrimitives.test.ts"
);
const apiWorkerMediaAssetAccessPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "mediaAssetAccess.ts"
);
const apiWorkerMediaAssetAccessTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "mediaAssetAccess.test.ts"
);
const apiWorkerMediaAssetPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "mediaAssetPrimitives.ts"
);
const apiWorkerMediaAssetPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "mediaAssetPrimitives.test.ts"
);
const apiWorkerAiOutboxEventPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxEventPrimitives.ts"
);
const apiWorkerAiOutboxEventPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxEventPrimitives.test.ts"
);
const apiWorkerInvitationAcceptPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationAcceptPrimitives.ts"
);
const apiWorkerInvitationAcceptPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "invitationAcceptPrimitives.test.ts"
);
const apiWorkerAiProviderCredentialPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiProviderCredentialPrimitives.ts"
);
const apiWorkerAiProviderCredentialPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiProviderCredentialPrimitives.test.ts"
);
const apiWorkerAiBudgetPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiBudgetPrimitives.ts"
);
const apiWorkerAiBudgetPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiBudgetPrimitives.test.ts"
);
const apiWorkerAiModelConfigPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiModelConfigPrimitives.ts"
);
const apiWorkerAiModelConfigPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiModelConfigPrimitives.test.ts"
);
const apiWorkerAiJobPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobPrimitives.ts"
);
const apiWorkerAiJobPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobPrimitives.test.ts"
);
const apiWorkerAiOperationsEvidencePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOperationsEvidencePrimitives.ts"
);
const apiWorkerAiOperationsEvidencePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOperationsEvidencePrimitives.test.ts"
);
const apiWorkerAiProviderObservabilityPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiProviderObservabilityPrimitives.ts"
);
const apiWorkerAiProviderObservabilityPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiProviderObservabilityPrimitives.test.ts"
);
const apiWorkerApprovalSubmissionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalSubmissionPrimitives.ts"
);
const apiWorkerApprovalSubmissionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalSubmissionPrimitives.test.ts"
);
const apiWorkerApprovalStatusPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalStatusPrimitives.ts"
);
const apiWorkerApprovalStatusPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "approvalStatusPrimitives.test.ts"
);
const apiWorkerAssignmentRubricPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentRubricPrimitives.ts"
);
const apiWorkerAssignmentRubricPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentRubricPrimitives.test.ts"
);
const apiWorkerAssignmentDeliveryPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentDeliveryPrimitives.ts"
);
const apiWorkerAssignmentDeliveryPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentDeliveryPrimitives.test.ts"
);
const apiWorkerAssignmentLmsSyncPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentLmsSyncPrimitives.ts"
);
const apiWorkerAssignmentLmsSyncPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentLmsSyncPrimitives.test.ts"
);
const apiWorkerLmsReadinessPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsReadinessPrimitives.ts"
);
const apiWorkerLmsReadinessPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "lmsReadinessPrimitives.test.ts"
);
const apiWorkerPolicyViolationStatusPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationStatusPrimitives.ts"
);
const apiWorkerPolicyViolationStatusPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationStatusPrimitives.test.ts"
);
const apiWorkerPolicyViolationWorkOrderPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationWorkOrderPrimitives.ts"
);
const apiWorkerPolicyViolationWorkOrderPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "policyViolationWorkOrderPrimitives.test.ts"
);
const apiWorkerUserDeprovisionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userDeprovisionPrimitives.ts"
);
const apiWorkerUserDeprovisionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userDeprovisionPrimitives.test.ts"
);
const apiWorkerLaunchSlaMonitorPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchSlaMonitorPrimitives.ts"
);
const apiWorkerLaunchSlaMonitorPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchSlaMonitorPrimitives.test.ts"
);
const apiWorkerLaunchReadinessHardeningPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchReadinessHardeningPrimitives.ts"
);
const apiWorkerLaunchReadinessHardeningPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchReadinessHardeningPrimitives.test.ts"
);
const apiWorkerAccessReviewCreationPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCreationPrimitives.ts"
);
const apiWorkerAccessReviewCreationPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCreationPrimitives.test.ts"
);
const apiWorkerAccessReviewHardeningPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewHardeningPrimitives.ts"
);
const apiWorkerAccessReviewHardeningPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewHardeningPrimitives.test.ts"
);
const apiWorkerAccessReviewCompletionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCompletionPrimitives.ts"
);
const apiWorkerAccessReviewCompletionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "accessReviewCompletionPrimitives.test.ts"
);
const apiWorkerUserRolesPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userRolesPrimitives.ts"
);
const apiWorkerUserRolesPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "userRolesPrimitives.test.ts"
);
const apiWorkerAssignmentSubmissionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionPrimitives.ts"
);
const apiWorkerAssignmentSubmissionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionPrimitives.test.ts"
);
const apiWorkerAssignmentSubmissionReviewPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionReviewPrimitives.ts"
);
const apiWorkerAssignmentSubmissionReviewPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "assignmentSubmissionReviewPrimitives.test.ts"
);
const apiWorkerTemplateUsePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateUsePrimitives.ts"
);
const apiWorkerTemplateUsePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateUsePrimitives.test.ts"
);
const apiWorkerTemplateAssignmentPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateAssignmentPrimitives.ts"
);
const apiWorkerTemplateAssignmentPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateAssignmentPrimitives.test.ts"
);
const apiWorkerTemplateVersionPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateVersionPrimitives.ts"
);
const apiWorkerTemplateVersionPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "templateVersionPrimitives.test.ts"
);
const apiWorkerFalWebhookPayloadPrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "falWebhookPayloadPrimitives.ts"
);
const apiWorkerFalWebhookPayloadPrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "falWebhookPayloadPrimitives.test.ts"
);
const apiWorkerGenerateResourcePrimitivesPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "generateResourcePrimitives.ts"
);
const apiWorkerGenerateResourcePrimitivesTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "generateResourcePrimitives.test.ts"
);
const apiWorkerSnapshotReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "snapshotReadModel.ts"
);
const apiWorkerOperationalSummaryReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "operationalSummaryReadModel.ts"
);
const apiWorkerOperationalSummaryReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "operationalSummaryReadModel.test.ts"
);
const apiWorkerAuditReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "auditReadModel.ts"
);
const apiWorkerAuditReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "auditReadModel.test.ts"
);
const apiWorkerTrustReadinessReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "trustReadinessReadModel.ts"
);
const apiWorkerTrustReadinessReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "trustReadinessReadModel.test.ts"
);
const apiWorkerQueueReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "queueReadModel.ts"
);
const apiWorkerQueueReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "queueReadModel.test.ts"
);
const apiWorkerAiGovernanceReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiGovernanceReadModel.ts"
);
const apiWorkerAiGovernanceReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiGovernanceReadModel.test.ts"
);
const apiWorkerAiJobsMediaReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobsMediaReadModel.ts"
);
const apiWorkerAiJobsMediaReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiJobsMediaReadModel.test.ts"
);
const apiWorkerLaunchAnalyticsReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchAnalyticsReadModel.ts"
);
const apiWorkerLaunchAnalyticsReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "launchAnalyticsReadModel.test.ts"
);
const apiWorkerInstructionalReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "instructionalReadModel.ts"
);
const apiWorkerInstructionalReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "instructionalReadModel.test.ts"
);
const apiWorkerReportReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "reportReadModel.ts"
);
const apiWorkerReportReadModelTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "reportReadModel.test.ts"
);
const apiWorkerSessionAuthorityPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionAuthority.ts"
);
const apiWorkerSessionAuthorityTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "sessionAuthority.test.ts"
);
const apiWorkerIdempotencyPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idempotency.ts"
);
const apiWorkerIdempotencyTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "idempotency.test.ts"
);
const apiWorkerOutboxEnqueuePath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "outboxEnqueue.ts"
);
const apiWorkerOutboxEnqueueTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "outboxEnqueue.test.ts"
);
const apiWorkerTestPath = path.join(rootDir, "cloudflare", "api-worker.test.ts");
const apiWorkerQueueTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxQueue.test.ts"
);
const apiWorkerBehaviorTestCommandPaths = [
  path.join("cloudflare", "api-worker.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxQueue.test.ts"),
  path.join("cloudflare", "api-worker", "aiConfigReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiConfigWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiGovernanceReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiGovernanceReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "aiJobsMediaReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "launchAnalyticsReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "instructionalReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "reportReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "sessionAuthority.test.ts"),
  path.join("cloudflare", "api-worker", "idempotency.test.ts"),
  path.join("cloudflare", "api-worker", "outboxEnqueue.test.ts"),
  path.join("cloudflare", "api-worker", "aiJobSubmissionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiSafetyHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiSafetyHardeningPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiJobsReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiMediaReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiMediaWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOperationsReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxClaimWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxDispatchResultWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxDispatchWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxRetryWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "aiJobSubmissionWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "falWebhookWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "falWebhookWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "clerkWebhookWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "clerkWebhookWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "invitationAcceptWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "invitationCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "invitationRevokeWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "lmsReadinessHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "lmsSyncRetryWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "lmsSyncRetryPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "teacherSeatWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "classroomCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "studentCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentDeliveryWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentLmsSyncWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentSubmissionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentSubmissionReviewWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "invitationAcceptPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "accessControlWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "userRolesPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewCreationWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewCreationPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewCompletionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewHardeningPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewCompletionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "analyticsRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "brandingWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "adminNotificationWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "adminNotificationPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "rosterImportWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "rosterImportIssueWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "rosterImportIssuePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "rosterSyncJobRunWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "rosterSyncJobWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "policyViolationStatusWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "policyViolationAcknowledgeWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "policyViolationWorkOrderWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "compliancePolicyWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "tenantHealthReviewWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "customerSuccessMilestoneWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataExportCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataGovernanceHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataGovernanceHardeningPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "dataRetentionRunWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataRetentionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "dataSubjectRequestCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataSubjectRequestStatusWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "dataSubjectRequestPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "demoSessionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "demoSessionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "templateAssignmentWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "templateGovernanceWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "templatePublishWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "templateRollbackWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "templateUseWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "templateVersionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "userDeprovisionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "approvalsWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentRubricWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "curriculumStandardWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "districtLaunchReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "districtLaunchUnitActionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "districtLaunchUnitActionWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "auditReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "healthRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "implementationChecklistWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "implementationChecklistPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "implementationReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "incidentReviewReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "incidentCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "incidentUpdateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "instructionalReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "generateResourceWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectorySyncWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectorySyncJobWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectoryWebhookWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectorySyncJobRunWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectoryEventRetryWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectoryEventPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectoryHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "adoptionReadinessHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "policyReadinessHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchInputPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "renewalReadinessHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchReadinessHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchApprovalHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchApprovalWorkOrderWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchApprovalWorkOrdersPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "tenantLaunchActivationPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "tenantLaunchActivationWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "tenantLaunchSignOffPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "tenantLaunchSignOffWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchWorkOrderWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "customerComplianceWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "incidentWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "riskRemediationWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "launchReadinessWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "launchWorkOrderUpdateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchWorkOrderSlaMonitorWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchWorkOrderSlaReviewWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "launchOperationsPolicyWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "operationalReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "operationalSummaryReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "auditReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "trustReadinessReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "queueReadModel.test.ts"),
  path.join("cloudflare", "api-worker", "organizationUnitCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "organizationUnitUpdateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "queueReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "reportReadRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "reportExportCreateWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "riskRegisterRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "riskRemediationPlanWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "securityReadinessRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "sessionPolicyExceptionApprovalWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "sessionPolicyExceptionStatusWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "sessionPolicyExceptionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "sessionRevokeWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "ssoClaimMappingWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "ssoClaimsEvaluationWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "ssoConfigurationWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "ssoHardeningWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "ssoSessionWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "tenantExportPolicyWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "tenantPlanWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "tenantSecurityPolicyWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "workspaceModeWriteRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "workspaceModePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "snapshotRoutes.test.ts"),
  path.join("cloudflare", "api-worker", "postgresTransaction.test.ts"),
  path.join("cloudflare", "api-worker", "requestPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "emptyJsonObjectPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "configPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "runtimeGuards.test.ts"),
  path.join("cloudflare", "api-worker", "workerErrors.test.ts"),
  path.join("cloudflare", "api-worker", "queryPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "usageReportQueryPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "appRateLimit.test.ts"),
  path.join("cloudflare", "api-worker", "workerConfig.test.ts"),
  path.join("cloudflare", "api-worker", "aiMediaLifecyclePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "responsePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "cryptoPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "secretPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "sessionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "ssoJwtPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "webhookPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "webhookEventPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "mediaAssetAccess.test.ts"),
  path.join("cloudflare", "api-worker", "mediaAssetPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiOutboxEventPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiProviderCredentialPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiBudgetPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiModelConfigPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiJobPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiOperationsEvidencePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "aiProviderObservabilityPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "approvalSubmissionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "approvalStatusPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentRubricPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentDeliveryPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentLmsSyncPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "lmsReadinessPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "policyViolationStatusPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "policyViolationWorkOrderPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "userDeprovisionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "launchSlaMonitorPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "launchReadinessHardeningPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentSubmissionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentSubmissionReviewPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "templateAssignmentPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "templateUsePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "templateVersionPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "falWebhookPayloadPrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "generateResourcePrimitives.test.ts"),
  path.join("cloudflare", "api-worker", "generateResourceWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "aiMediaLifecycleWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "aiProviderConfigWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "aiSafetyHardeningWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "ssoSessionWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "invitationWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "rosterIdentityWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "accessReviewWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "userAccessControlWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "sessionPolicyExceptionWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "ssoGovernanceWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "templateWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "assignmentWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "submissionWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "lmsSyncWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "approvalsWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "curriculumWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "rosterOperationsWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "idpDirectoryWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "dataGovernanceWriteModel.test.ts"),
  path.join("cloudflare", "api-worker", "tenantSettingsWriteModel.test.ts")
];
const packageJsonPath = path.join(rootDir, "package.json");
const serverApiDir = path.join(rootDir, "server", "api");
const legacyExpressApiPath = path.join(rootDir, "server", "legacy", "legacyExpressApi.ts");

const forbiddenWorkerSecrets = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const expectedEnterpriseApiRouteCounts = {
  byMethod: {
    DELETE: 1,
    GET: 41,
    PATCH: 20,
    POST: 73,
    PUT: 3
  },
  missingWriteRoutes: 0,
  movedRoutes: 138,
  total: 138,
  workerDeclarations: 146,
  workerEffectiveRoutes: 149,
  workerOnlyRoutes: 11,
  workerByMethod: {
    DELETE: 1,
    GET: 41,
    PATCH: 20,
    POST: 73,
    PUT: 3
  }
};

const expectedWorkerApiRoutes = [
  "DELETE /api/enterprise/ai/media-assets/:id",
  "POST /api/generate-resource",
  "GET /api/enterprise/accessibility",
  "GET /api/enterprise/ai-safety/evaluations",
  "GET /api/enterprise/ai/budget",
  "GET /api/enterprise/ai/evaluation-regressions",
  "GET /api/enterprise/ai/jobs",
  "GET /api/enterprise/ai/jobs/:id",
  "GET /api/enterprise/ai/media-assets",
  "GET /api/enterprise/ai/media-assets/:id/access",
  "GET /api/enterprise/ai/model-configs",
  "GET /api/enterprise/ai/operations-evidence",
  "GET /api/enterprise/ai/outbox-events",
  "GET /api/enterprise/ai/policy-decisions",
  "GET /api/enterprise/ai/provider-credentials",
  "GET /api/enterprise/ai/provider-observability",
  "GET /api/enterprise/analytics",
  "GET /api/enterprise/audit-log",
  "GET /api/enterprise/audit-log/integrity",
  "GET /api/enterprise/continuity",
  "GET /api/enterprise/curriculum/coverage",
  "GET /api/enterprise/district-launch-console",
  "GET /api/enterprise/implementation-readiness",
  "GET /api/enterprise/implementation/launch-evidence",
  "GET /api/enterprise/incidents",
  "GET /api/enterprise/launch-work-orders",
  "GET /api/enterprise/legal-privacy",
  "GET /api/enterprise/lms-sync-queue",
  "GET /api/enterprise/procurement-readiness",
  "GET /api/enterprise/progress-analytics",
  "GET /api/enterprise/reports/renewal-evidence",
  "GET /api/enterprise/reports/trust-evidence",
  "GET /api/enterprise/reports/usage",
  "GET /api/enterprise/resources/generated",
  "GET /api/enterprise/review-tasks",
  "GET /api/enterprise/risk-register",
  "GET /api/enterprise/security/idp-directory-readiness",
  "GET /api/enterprise/security/sso-readiness",
  "GET /api/enterprise/service-health",
  "GET /api/enterprise/snapshot",
  "GET /api/enterprise/students/:studentId/assignments",
  "GET /api/enterprise/support-sla",
  "GET /api/enterprise/templates/:id/lineage",
  "PATCH /api/enterprise/access-control/roles/:role",
  "PATCH /api/enterprise/access-control/users/:userId/roles",
  "PATCH /api/enterprise/roster/import-issues/:id",
  "PATCH /api/enterprise/admin-notifications/:id",
  "PATCH /api/enterprise/branding",
  "PATCH /api/enterprise/billing/plan",
  "PATCH /api/enterprise/compliance/policies/:id",
  "PATCH /api/enterprise/customer-success/milestones/:id",
  "PATCH /api/enterprise/export-policy",
  "PATCH /api/enterprise/incidents/:incidentId",
  "PATCH /api/enterprise/organization-units/:id",
  "PATCH /api/enterprise/security-policy",
  "PATCH /api/enterprise/sso",
  "PATCH /api/enterprise/templates/:id/governance",
  "PATCH /api/enterprise/implementation-checklist/:id",
  "PATCH /api/enterprise/data-governance/subject-requests/:id",
  "PATCH /api/enterprise/curriculum/standards/:id",
  "PATCH /api/enterprise/compliance/violations/:id/status",
  "PATCH /api/enterprise/launch-operations-policy",
  "PATCH /api/enterprise/launch-work-orders/:id",
  "POST /api/enterprise/compliance/violations/work-orders",
  "POST /api/enterprise/compliance/violations/:id/acknowledge",
  "POST /api/enterprise/data-governance/exports",
  "POST /api/enterprise/data-governance/retention-runs",
  "POST /api/enterprise/data-governance/subject-requests",
  "POST /api/enterprise/district-launch-console/actions",
  "POST /api/enterprise/implementation/activate",
  "POST /api/enterprise/implementation/sign-off",
  "POST /api/enterprise/implementation/launch-readiness-hardening",
  "POST /api/enterprise/implementation/launch-approval-hardening",
  "POST /api/enterprise/adoption/readiness-hardening",
  "POST /api/enterprise/renewal/readiness-hardening",
  "POST /api/enterprise/implementation/launch-approval/work-orders",
  "POST /api/enterprise/reports/exports",
  "POST /api/enterprise/customer-success/health-review",
  "POST /api/enterprise/classrooms",
  "POST /api/enterprise/curriculum/standards",
  "POST /api/enterprise/organization-units",
  "POST /api/enterprise/roster/imports",
  "POST /api/enterprise/roster/sync-jobs",
  "POST /api/enterprise/roster/sync-jobs/:id/run",
  "POST /api/enterprise/students",
  "POST /api/enterprise/teacher-seats",
  "POST /api/enterprise/templates",
  "POST /api/enterprise/templates/:id/assign",
  "POST /api/enterprise/templates/:id/use",
  "POST /api/enterprise/templates/:id/rollback",
  "POST /api/enterprise/templates/:id/versions",
  "POST /api/enterprise/workspace-mode",
  "POST /api/enterprise/incidents",
  "POST /api/enterprise/launch-work-orders/sla-monitor",
  "POST /api/enterprise/launch-work-orders/sla-review",
  "POST /api/enterprise/access-control/reviews/:id/complete",
  "POST /api/enterprise/access-control/reviews",
  "POST /api/enterprise/auth/accept-invitation",
  "POST /api/enterprise/auth/demo-session",
  "POST /api/enterprise/auth/sso-session",
  "POST /api/enterprise/users/:userId/deprovision",
  "POST /api/enterprise/invitations",
  "POST /api/enterprise/invitations/:id/revoke",
  "POST /api/enterprise/approvals",
  "POST /api/enterprise/approvals/:id/status",
  "POST /api/enterprise/ai/model-configs/:id/rollback",
  "POST /api/enterprise/ai/webhooks/fal",
  "PUT /api/enterprise/ai/provider-credentials",
  "PUT /api/enterprise/ai/model-configs",
  "POST /api/enterprise/ai/jobs",
  "POST /api/enterprise/ai/media-assets/:id/quarantine",
  "POST /api/enterprise/ai/outbox-events/dispatch",
  "POST /api/enterprise/ai/outbox-events/:id/retry",
  "POST /api/enterprise/assignments",
  "POST /api/enterprise/assignments/:id/delivery",
  "POST /api/enterprise/assignments/:id/lms-sync",
  "POST /api/enterprise/lms-sync-runs/:id/retry",
  "POST /api/enterprise/lms/readiness-hardening",
  "POST /api/enterprise/assignments/:id/submissions",
  "POST /api/enterprise/submissions/:id/review",
  "POST /api/enterprise/session-policy-exceptions/:id/status",
  "POST /api/enterprise/sessions/:id/policy-exception-approvals",
  "POST /api/enterprise/sessions/:id/revoke",
  "POST /api/enterprise/risk-register/remediation-plan",
  "POST /api/enterprise/security/access-review-hardening",
  "POST /api/enterprise/security/ai-safety-hardening",
  "POST /api/enterprise/security/data-governance-hardening",
  "POST /api/enterprise/security/idp-directory-hardening",
  "POST /api/enterprise/security/idp-directory-sync/events/:eventId/retry",
  "POST /api/enterprise/security/idp-directory-sync/webhook/:jobId",
  "POST /api/enterprise/security/idp-directory-sync",
  "POST /api/enterprise/security/idp-directory-sync/jobs",
  "POST /api/enterprise/security/idp-directory-sync/jobs/:jobId/run",
  "POST /api/enterprise/security/policy-readiness-hardening",
  "POST /api/enterprise/security/sso-hardening",
  "POST /api/enterprise/security/sso-claim-mappings",
  "POST /api/enterprise/security/sso-claims/evaluate",
  "PUT /api/enterprise/assignments/:id/rubric"
];

const expectedWorkerOnlyRoutes = [
  "GET /api/enterprise/health",
  "GET /api/healthz",
  "GET /api/readyz",
  "GET /health",
  "GET /healthz",
  "GET /metrics",
  "GET /ready",
  "GET /readyz",
  "POST /api/enterprise/clerk/webhook",
  "POST /api/enterprise/ai/outbox-events/:id/dispatch-result",
  "POST /api/enterprise/ai/outbox-events/claim"
];

const expectedLegacyServerOnlyRoutes = [
  "GET /health",
  "GET /metrics",
  "GET /ready"
];

const expectedWorkerMissingWriteRoutes = [];

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function routeKey(route) {
  return `${route.method} ${route.path}`;
}

function sortUnique(values) {
  return [...new Set(values)].sort();
}

function routeMethodCounts(routes) {
  return routes.reduce((counts, route) => {
    counts[route.method] = (counts[route.method] ?? 0) + 1;
    return counts;
  }, {});
}

function countsMatch(actual, expected) {
  const methods = sortUnique([...Object.keys(actual), ...Object.keys(expected)]);

  return methods.every((method) => (actual[method] ?? 0) === (expected[method] ?? 0));
}

function listDiff(actual, expected) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);

  return {
    added: actual.filter((item) => !expectedSet.has(item)),
    removed: expected.filter((item) => !actualSet.has(item))
  };
}

function duplicateValues(values) {
  const counts = new Map();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([value, count]) => ({ count, value }));
}

function parseEnterpriseApiContractRoutes(source) {
  return [...source.matchAll(/"method":\s*"(GET|POST|PATCH|PUT|DELETE)",[\s\S]*?"path":\s*"([^"]+)"/g)].map(
    (match) => ({
      method: match[1],
      path: match[2]
    })
  );
}

function collectExpressRoutes(sources) {
  return sources.flatMap(({ relativePath, source }) =>
    [...source.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g)].map((match) => ({
      file: relativePath,
      method: match[1].toUpperCase(),
      path: match[2]
    }))
  );
}

function collectHonoRoutes(source) {
  const constants = new Map(
    [...source.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*"([^"]+)";/g)].map((match) => [
      match[1],
      match[2]
    ])
  );
  const loopVariables = new Set();
  const loopRoutes = [];

  for (const match of source.matchAll(
    /for\s*\(\s*const\s+([A-Za-z_$][\w$]*)\s+of\s+\[([\s\S]*?)\]\s*\)\s*\{\s*app\.(get|post|put|patch|delete)\(\s*\1\b/g
  )) {
    const [, variableName, rawPaths, method] = match;
    loopVariables.add(variableName);

    for (const pathMatch of rawPaths.matchAll(/"([^"]+)"/g)) {
      loopRoutes.push({
        method: method.toUpperCase(),
        path: pathMatch[1]
      });
    }
  }

  const declarations = [...source.matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,\n]+)/g)].map(
    (match) => ({
      argument: match[2].trim(),
      method: match[1].toUpperCase()
    })
  );
  const directRoutes = [];
  const unresolvedArguments = [];

  for (const declaration of declarations) {
    const literal = declaration.argument.match(/^"([^"]+)"$/);

    if (literal) {
      directRoutes.push({
        method: declaration.method,
        path: literal[1]
      });
      continue;
    }

    if (constants.has(declaration.argument)) {
      directRoutes.push({
        method: declaration.method,
        path: constants.get(declaration.argument)
      });
      continue;
    }

    if (loopVariables.has(declaration.argument)) {
      continue;
    }

    unresolvedArguments.push(declaration);
  }

  return {
    declarations,
    routes: [...directRoutes, ...loopRoutes],
    unresolvedArguments
  };
}

async function readServerApiSources() {
  const entries = await fs.readdir(serverApiDir, { withFileTypes: true });
  const routeFiles = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith(".d.ts"))
    .sort();

  const apiSources = await Promise.all(
    routeFiles.map(async (name) => {
      const absolutePath = path.join(serverApiDir, name);

      return {
        absolutePath,
        relativePath: path.relative(rootDir, absolutePath),
        source: await fs.readFile(absolutePath, "utf8")
      };
    })
  );

  const legacyExpressSource = {
    absolutePath: legacyExpressApiPath,
    relativePath: path.relative(rootDir, legacyExpressApiPath),
    source: await fs.readFile(legacyExpressApiPath, "utf8")
  };

  return [...apiSources, legacyExpressSource];
}

function hasOnlyHttpsOrigins(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .every((item) => {
      try {
        return new URL(item).protocol === "https:";
      } catch {
        return false;
      }
    });
}

function splitConfigList(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeHostname(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[/u, "")
    .replace(/\]$/u, "")
    .replace(/\.$/u, "");
}

function hostnameFromOrigin(value) {
  try {
    return normalizeHostname(new URL(value).hostname);
  } catch {
    return "";
  }
}

function hostnameFromAllowlistHost(value) {
  const trimmed = String(value ?? "").trim();

  if (!trimmed || trimmed.includes("/") || trimmed.includes("@")) {
    return "";
  }

  const withoutWildcard = trimmed.startsWith("*.") ? trimmed.slice(2) : trimmed;
  const portSeparator = withoutWildcard.lastIndexOf(":");
  const hasPort =
    portSeparator > -1 &&
    withoutWildcard.indexOf(":") === portSeparator &&
    /^\d{1,5}$/u.test(withoutWildcard.slice(portSeparator + 1));

  return normalizeHostname(hasPort ? withoutWildcard.slice(0, portSeparator) : withoutWildcard);
}

function isReservedProductionHostname(hostname) {
  const normalized = normalizeHostname(hostname);

  return (
    !normalized ||
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".example") ||
    normalized.endsWith(".invalid") ||
    normalized.endsWith(".test") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(normalized) ||
    normalized.includes(":") ||
    /(^|[.-])(dev|demo|local|localhost|preview|sandbox|stage|staging)([.-]|$)/u.test(normalized)
  );
}

function productionOriginsHaveNoReservedHosts(value) {
  const hostnames = splitConfigList(value).map(hostnameFromOrigin);

  return hostnames.length > 0 && hostnames.every((hostname) => !isReservedProductionHostname(hostname));
}

function productionAllowedHostsHaveNoReservedHosts(value) {
  const hostnames = splitConfigList(value).map(hostnameFromAllowlistHost);

  return hostnames.length > 0 && hostnames.every((hostname) => !isReservedProductionHostname(hostname));
}

function checkProductionHostnameGuard() {
  const validOrigins = [
    "https://app.classroom.digentra.co",
    "https://app.classroom.digentra.co,https://admin.classroom.digentra.co"
  ];
  const invalidOrigins = [
    "https://app.digentra.example",
    "https://admin.digentra.test",
    "https://staging.classroom.digentra.co",
    "http://app.classroom.digentra.co",
    "https://127.0.0.1"
  ];
  const validHosts = [
    "api.classroom.digentra.co",
    "api.classroom.digentra.co:443"
  ];
  const invalidHosts = [
    "api.digentra.example",
    "staging-api.classroom.digentra.co",
    "localhost:8788",
    "127.0.0.1"
  ];
  const rejectedOrigins = invalidOrigins.filter(
    (origin) => !hasOnlyHttpsOrigins(origin) || !productionOriginsHaveNoReservedHosts(origin)
  );
  const rejectedHosts = invalidHosts.filter(
    (host) => !productionAllowedHostsHaveNoReservedHosts(host)
  );
  const acceptedOrigins = validOrigins.filter(
    (origin) => hasOnlyHttpsOrigins(origin) && productionOriginsHaveNoReservedHosts(origin)
  );
  const acceptedHosts = validHosts.filter(
    (host) => productionAllowedHostsHaveNoReservedHosts(host)
  );

  if (
    rejectedOrigins.length !== invalidOrigins.length ||
    rejectedHosts.length !== invalidHosts.length ||
    acceptedOrigins.length !== validOrigins.length ||
    acceptedHosts.length !== validHosts.length
  ) {
    return failed("cloudflare-api-production-hostname-guard", {
      acceptedHosts,
      acceptedOrigins,
      invalidHosts,
      invalidOrigins,
      rejectedHosts,
      rejectedOrigins,
      validHosts,
      validOrigins
    });
  }

  return passed("cloudflare-api-production-hostname-guard", {
    acceptedHosts,
    acceptedOrigins,
    rejectedHosts,
    rejectedOrigins
  });
}

function collectEnvVars(config, envName) {
  return config.env?.[envName]?.vars ?? {};
}

function collectHyperdriveBindings(config, envName) {
  return config.env?.[envName]?.hyperdrive ?? config.hyperdrive ?? [];
}

function collectQueueBindings(config, envName) {
  return config.env?.[envName]?.queues ?? config.queues ?? {
    consumers: [],
    producers: []
  };
}

function checkWranglerApiConfig(config) {
  const productionVars = collectEnvVars(config, "production");
  const stagingVars = collectEnvVars(config, "staging");
  const localVars = collectEnvVars(config, "local");
  const productionHyperdrive = collectHyperdriveBindings(config, "production");
  const productionQueues = collectQueueBindings(config, "production");
  const compatibilityDate = String(config.compatibility_date ?? "");
  const compatibilityDateOk = /^\d{4}-\d{2}-\d{2}$/.test(compatibilityDate)
    && compatibilityDate >= "2026-06-25";
  const flags = new Set(config.compatibility_flags ?? []);
  const allVars = [
    config.vars ?? {},
    productionVars,
    stagingVars,
    localVars
  ].flatMap((vars) => Object.keys(vars));
  const forbiddenVars = allVars.filter((key) => forbiddenWorkerSecrets.includes(key));
  const requiredProductionVars = [
    "ALLOWED_ORIGINS",
    "API_WORKER_ALLOWED_HOSTS",
    "API_WORKER_DEPLOYMENT_ID",
    "API_WORKER_FRAME_ANCESTORS",
    "API_WORKER_HSTS_MAX_AGE",
    "API_WORKER_RELEASE_CHANNEL",
    "API_WORKER_SECURITY_POLICY_ID",
    "APP_ENV",
    "DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA",
    "ENABLE_WORKER_AUDIT_LOG_READ_MODEL",
    "ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL",
    "ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL",
    "ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL",
    "ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL",
    "ENABLE_WORKER_ACCESSIBILITY_READ_MODEL",
    "ENABLE_WORKER_ANALYTICS_READ_MODEL",
    "ENABLE_WORKER_BRANDING_WRITE_MODEL",
    "ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL",
    "ENABLE_WORKER_AI_BUDGET_READ_MODEL",
    "ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL",
    "ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL",
    "ENABLE_WORKER_AI_JOBS_READ_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL",
    "ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL",
    "ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION",
    "ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL",
    "ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL",
    "ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_CONTINUITY_READ_MODEL",
    "ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL",
    "ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL",
    "ENABLE_WORKER_GENERATE_RESOURCE_WRITE_MODEL",
    "ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL",
    "ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL",
    "ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL",
    "ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL",
    "ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_ADOPTION_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_RENEWAL_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL",
    "ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL",
    "ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL",
    "ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL",
    "ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL",
    "ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL",
    "ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL",
    "ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL",
    "ENABLE_WORKER_RISK_REGISTER_READ_MODEL",
    "ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL",
    "ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL",
    "ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL",
    "ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL",
    "ENABLE_WORKER_USER_ROLES_WRITE_MODEL",
    "ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL",
    "ENABLE_WORKER_SNAPSHOT_READ_MODEL",
    "ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_READINESS_READ_MODEL",
    "ENABLE_WORKER_SSO_WRITE_MODEL",
    "ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL",
    "ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL",
    "ENABLE_WORKER_SUPPORT_SLA_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "ENABLE_WORKER_USAGE_REPORT_READ_MODEL",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "REQUIRE_HYPERDRIVE",
    "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS",
    "WORKER_GENERATE_RESOURCE_TEXT_MODEL",
    "WORKER_GENERATE_RESOURCE_TEXT_PROVIDER"
  ];
  const missingProductionVars = requiredProductionVars.filter((key) => !productionVars[key]);
  const productionHasHyperdrive = productionHyperdrive.some(
    (binding) => binding?.binding === "HYPERDRIVE" && typeof binding.id === "string" && binding.id.trim()
  );
  const productionHasAiOutboxDispatchProducer = productionQueues.producers?.some(
    (binding) =>
      binding?.binding === "AI_OUTBOX_DISPATCH_QUEUE" &&
      binding.queue === "digentra-classroom-ai-outbox-dispatch"
  );
  const productionHasAiOutboxDispatchConsumer = productionQueues.consumers?.some(
    (consumer) =>
      consumer?.queue === "digentra-classroom-ai-outbox-dispatch" &&
      consumer.dead_letter_queue === "digentra-classroom-ai-outbox-dispatch-dlq" &&
      Number(consumer.max_batch_size) === 10 &&
      Number(consumer.max_batch_timeout) === 5 &&
      Number(consumer.max_retries) === 5 &&
      Number(consumer.retry_delay) === 300
  );
  const productionOriginsOk =
    hasOnlyHttpsOrigins(productionVars.ALLOWED_ORIGINS) &&
    productionOriginsHaveNoReservedHosts(productionVars.ALLOWED_ORIGINS);
  const productionAllowedHostsOk =
    productionAllowedHostsHaveNoReservedHosts(productionVars.API_WORKER_ALLOWED_HOSTS);
  if (
    config.main !== "cloudflare/api-worker.ts"
    || !compatibilityDateOk
    || !flags.has("nodejs_compat")
    || config.observability?.enabled !== true
    || Number(config.observability?.head_sampling_rate) <= 0
    || Number(config.observability?.head_sampling_rate) > 1
    || missingProductionVars.length
    || forbiddenVars.length
    || productionVars.APP_ENV !== "production"
    || productionVars.REQUIRE_HYPERDRIVE !== "true"
    || productionVars.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA !== "true"
    || productionVars.ENABLE_WORKER_AUDIT_LOG_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_BRANDING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_BUDGET_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_JOBS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RISK_REGISTER_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SNAPSHOT_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_USAGE_REPORT_READ_MODEL !== "false"
    || productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE !== "digentra-classroom-api"
    || productionVars.ENTERPRISE_METRICS_ACCESS_TOKEN !== undefined
    || productionVars.WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS !== "300"
    || !productionOriginsOk
    || !productionAllowedHostsOk
    || !productionHasHyperdrive
    || !productionHasAiOutboxDispatchProducer
    || !productionHasAiOutboxDispatchConsumer
  ) {
    return failed("cloudflare-api-wrangler-config", {
      compatibilityDate,
      forbiddenVars,
      flags: [...flags],
      main: config.main,
      missingProductionVars,
      productionAllowedHostsOk,
      productionHasHyperdrive,
      productionHasAiOutboxDispatchConsumer,
      productionHasAiOutboxDispatchProducer,
      productionOriginsOk,
      auditLogReadModelEnabled:
        productionVars.ENABLE_WORKER_AUDIT_LOG_READ_MODEL,
      auditLogIntegrityReadModelEnabled:
        productionVars.ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL,
      demoSessionWriteModelEnabled:
        productionVars.ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL,
      accessibilityReadModelEnabled: productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL,
      analyticsReadModelEnabled: productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL,
      brandingWriteModelEnabled: productionVars.ENABLE_WORKER_BRANDING_WRITE_MODEL,
      compliancePolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL,
      customerSuccessMilestoneWriteModelEnabled:
        productionVars.ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL,
      tenantHealthReviewWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL,
      aiBudgetReadModelEnabled: productionVars.ENABLE_WORKER_AI_BUDGET_READ_MODEL,
      aiEvaluationRegressionsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL,
      aiJobSubmissionWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL,
      aiJobsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_JOBS_READ_MODEL,
      aiMediaAssetAccessReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL,
      aiMediaAssetLifecycleWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL,
      aiMediaAssetsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL,
      aiModelConfigsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL,
      aiOperationsEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL,
      aiOutboxClaimQueueEnqueueEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE,
      aiOutboxClaimWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL,
      aiOutboxDispatchQueueConsumerEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER,
      aiOutboxDispatchResultWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL,
      aiOutboxEventsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL,
      aiPolicyDecisionsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL,
      aiProviderDispatchExecutionEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION,
      aiProviderCredentialsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL,
      aiProviderObservabilityReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL,
      aiSafetyEvaluationsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL,
      aiSafetyHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL,
      continuityReadModelEnabled: productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL,
      generatedResourcesReadModelEnabled:
        productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL,
      incidentCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL,
      incidentQueueReadModelEnabled: productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL,
      incidentUpdateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL,
      implementationReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL,
      districtLaunchConsoleReadModelEnabled:
        productionVars.ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL,
      launchEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL,
      launchReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL,
      launchApprovalHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL,
      launchApprovalWorkOrderWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL,
      launchWorkOrderSlaMonitorWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL,
      launchWorkOrderSlaReviewWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL,
      launchWorkOrderQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      legalPrivacyReadModelEnabled: productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL,
      lmsSyncRetryWriteModelEnabled:
        productionVars.ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL,
      lmsReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL,
      lmsSyncQueueReadModelEnabled: productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL,
      curriculumCoverageReadModelEnabled:
        productionVars.ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL,
      progressAnalyticsReadModelEnabled:
        productionVars.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL,
      dataGovernanceHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL,
      policyReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL,
      procurementReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL,
      riskRegisterReadModelEnabled:
        productionVars.ENABLE_WORKER_RISK_REGISTER_READ_MODEL,
      riskRemediationPlanWriteModelEnabled:
        productionVars.ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL,
      reviewTaskQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      renewalEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL,
      securityPolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL,
      tenantExportPolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL,
      tenantPlanWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL,
      workspaceModeWriteModelEnabled:
        productionVars.ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL,
      organizationUnitCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL,
      organizationUnitUpdateWriteModelEnabled:
        productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL,
      classroomCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL,
      studentCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL,
      teacherSeatCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL,
      snapshotReadModelEnabled: productionVars.ENABLE_WORKER_SNAPSHOT_READ_MODEL,
      sessionTokenAudience: productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE,
      metricsTokenInPlainVars: productionVars.ENTERPRISE_METRICS_ACCESS_TOKEN !== undefined,
      serviceHealthReadModelEnabled: productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      idpDirectoryHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL,
      idpDirectoryEventRetryWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL,
      idpDirectoryWebhookWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL,
      idpDirectorySyncJobRunWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL,
      idpDirectorySyncJobWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL,
      idpDirectorySyncWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL,
      idpDirectoryReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL,
      invitationAcceptWriteModelEnabled:
        productionVars.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL,
      invitationCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL,
      ssoClaimMappingWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL,
      ssoHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL,
      ssoReadinessReadModelEnabled: productionVars.ENABLE_WORKER_SSO_READINESS_READ_MODEL,
      ssoWriteModelEnabled: productionVars.ENABLE_WORKER_SSO_WRITE_MODEL,
      ssoClaimsEvaluationWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL,
      userDeprovisionWriteModelEnabled:
        productionVars.ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL,
      studentAssignmentsReadModelEnabled:
        productionVars.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL,
      supportSlaReadModelEnabled: productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL,
      templateAssignmentWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL,
      templateGovernanceWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL,
      templateLineageReadModelEnabled: productionVars.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL,
      templatePublishWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL,
      templateRollbackWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL,
      templateUseWriteModelEnabled: productionVars.ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL,
      templateVersionWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL,
      tenantDataCacheDisabled: productionVars.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA,
      usageReportReadModelEnabled: productionVars.ENABLE_WORKER_USAGE_REPORT_READ_MODEL,
      workerAiOutboxDispatchQueueRetryDelaySeconds:
        productionVars.WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS
    });
  }

  return passed("cloudflare-api-wrangler-config", {
    compatibilityDate,
    productionHosts: productionVars.API_WORKER_ALLOWED_HOSTS,
    productionHyperdriveBindings: productionHyperdrive.map((binding) => binding.binding),
    productionQueueConsumers: productionQueues.consumers?.map((consumer) => consumer.queue) ?? [],
    productionQueueProducers: productionQueues.producers?.map((producer) => producer.binding) ?? []
  });
}

function checkApiWorkerSource(source) {
  const requiredFragments = [
    "new Hono",
    "hono/cors",
    "hono/secure-headers",
    "HYPERDRIVE",
    "connectionString",
    "forbidden_worker_secret_binding",
    "DATABASE_URL",
    "tenant_data_hyperdrive_cache_must_be_disabled",
    "DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA",
    "c.executionCtx",
    "waitUntil",
    "/health",
    "/ready",
    "/metrics",
    "/api/enterprise/health",
    "/api/enterprise/audit-log",
    "/api/enterprise/audit-log/integrity",
    "/api/enterprise/analytics",
    "/api/enterprise/snapshot",
    "/api/enterprise/risk-register",
    "/api/enterprise/implementation-readiness",
    "/api/enterprise/district-launch-console",
    "/api/enterprise/implementation/launch-evidence",
    "/api/enterprise/curriculum/coverage",
    "/api/enterprise/progress-analytics",
    "/api/enterprise/templates/:id/lineage",
    "/api/enterprise/students/:studentId/assignments",
    "/api/enterprise/reports/usage",
    "/api/enterprise/reports/renewal-evidence",
    "/api/enterprise/reports/trust-evidence",
    "/api/enterprise/security/idp-directory-readiness",
    "/api/enterprise/security/sso-readiness",
    "/api/enterprise/ai/budget",
    "/api/enterprise/ai/jobs",
    "/api/enterprise/ai/jobs/:id",
    "/api/enterprise/clerk/webhook",
    "/api/enterprise/ai/webhooks/fal",
    "/api/enterprise/ai/media-assets",
    "/api/enterprise/ai/media-assets/:id",
    "/api/enterprise/ai/media-assets/:id/access",
    "/api/enterprise/ai/media-assets/:id/quarantine",
    "/api/enterprise/ai/model-configs",
    "/api/enterprise/ai/model-configs/:id/rollback",
    "/api/enterprise/ai/operations-evidence",
    "/api/enterprise/ai/outbox-events/dispatch",
    "/api/enterprise/ai/outbox-events/:id/retry",
    "/api/enterprise/ai/outbox-events/:id/dispatch-result",
    "createApiWorkerEntrypoint",
    "AI_OUTBOX_DISPATCH_QUEUE",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL",
    "ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION",
    "ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL",
    "CLERK_WEBHOOK_SECRET",
    "verifyWorkerClerkWebhookSignature",
    "clerkWebhookTenantExternalKey",
    "processClerkWebhookInPostgres",
    "FAL_WEBHOOK_SECRET",
    "verifyWorkerAiWebhookSignature",
    "sanitizeFalWebhookPayloadForPersistence",
    "processFalAiWebhookInPostgres",
    "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS",
    "ai_outbox_dispatch_queue_consumer_disabled",
    "ai_outbox_dispatch_queue_message_rejected",
    "ai_outbox_dispatch_queue_consumer_failed",
    "ai_outbox_claim_queue_enqueue_failed",
    "worker_ai_outbox_claim_queue_enqueue_binding_required",
    "queuedDispatchMessages",
    "enqueueAiOutboxDispatchQueueMessages",
    "recordAiOutboxDispatchResultFromQueueInPostgres",
    "aiOutboxDispatchQueueProviderNotConfigured",
    "message.ack",
    "message.retry",
    "/api/enterprise/ai/outbox-events",
    "/api/enterprise/ai/policy-decisions",
    "/api/enterprise/ai/provider-credentials",
    "/api/enterprise/ai/provider-observability",
    "/api/enterprise/ai/evaluation-regressions",
    "/api/enterprise/ai-safety/evaluations",
    "/api/enterprise/incidents",
    "/api/enterprise/launch-work-orders",
    "/api/enterprise/lms-sync-queue",
    "/api/enterprise/procurement-readiness",
    "/api/enterprise/review-tasks",
    "/api/enterprise/service-health",
    "/api/enterprise/continuity",
    "/api/enterprise/support-sla",
    "/api/enterprise/accessibility",
    "/api/enterprise/legal-privacy",
    "/api/enterprise/branding",
    "/api/enterprise/export-policy",
    "ENABLE_WORKER_BRANDING_WRITE_MODEL",
    "schoolBrandingInputFromRequest",
    "schoolBrandingUpdateSql",
    "updateSchoolBrandingInPostgres",
    "worker_branding_write_model_route_disabled",
    "branding.updated",
    "branding_unavailable",
    "branding.manage",
    "ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL",
    "tenantExportPolicyInputFromRequest",
    "tenantExportPolicyUpdateSql",
    "tenantExportPolicyFromRow",
    "updateTenantExportPolicyInPostgres",
    "worker_tenant_export_policy_write_model_route_disabled",
    "export.policy.updated",
    "tenant_export_policy_unavailable",
    "/api/enterprise/workspace-mode",
    "ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL",
    "workspaceModeInputFromRequest",
    "workspaceModeUserForUpdateSql",
    "workspaceModeUserUpdateSql",
    "updateWorkspaceModeInPostgres",
    "worker_workspace_mode_write_model_route_disabled",
    "workspace.mode.updated",
    "workspace_mode_unavailable",
    "workspace.manage",
    "ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL",
    "tenantSecurityPolicyInputFromRequest",
    "tenantSecurityPolicyForUpdateSql",
    "tenantSecurityPolicyUpdateSql",
    "updateTenantSecurityPolicyInPostgres",
    "worker_tenant_security_policy_write_model_route_disabled",
    "tenant.security.updated",
    "tenant_security_policy_unavailable",
    "security.manage",
    "ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL",
    "tenantPlanInputFromRequest",
    "tenantPlanForUpdateSql",
    "tenantPlanUsageSql",
    "tenantPlanUpdateSql",
    "updateTenantPlanInPostgres",
    "worker_tenant_plan_write_model_route_disabled",
    "billing.plan.updated",
    "tenant_plan_unavailable",
    "billing.manage",
    "ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL",
    "organizationUnitDuplicateExternalKeySql",
    "organizationUnitInsertSql",
    "createOrganizationUnitInPostgres",
    "worker_organization_unit_create_write_model_route_disabled",
    "organization_unit.created",
    "organization_unit_create_unavailable",
    "ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL",
    "organizationUnitUpdateInputFromRequest",
    "organizationUnitForUpdateSql",
    "organizationUnitParentSql",
    "organizationUnitUsageSql",
    "organizationUnitUpdateSql",
    "updateOrganizationUnitInPostgres",
    "worker_organization_unit_update_write_model_route_disabled",
    "organization_unit.updated",
    "organization_unit_update_unavailable",
    "workspace.manage",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "classroomCreateTeacherForUpdateSql",
    "classroomCreateInsertSql",
    "createClassroomInputFromRequest",
    "createClassroomInPostgres",
    "worker_classroom_create_write_model_route_disabled",
    "classroom.created",
    "classroom_create_unavailable",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "studentCreateClassroomForUpdateSql",
    "studentCreateActiveAssignmentsSql",
    "studentUserInsertSql",
    "studentClassroomCountUpdateSql",
    "createStudentInputFromRequest",
    "createStudentInPostgres",
    "student_classroom_organization_mismatch",
    "worker_student_create_write_model_route_disabled",
    "student.created",
    "student_create_unavailable",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "teacherSeatExistingUserForUpdateSql",
    "teacherSeatUserInsertSql",
    "createTeacherSeatInputFromRequest",
    "createTeacherSeatInPostgres",
    "worker_teacher_seat_create_write_model_route_disabled",
    "teacher.invited",
    "teacher_seat_create_unavailable",
    "roster.manage",
    "ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL",
    "compliancePolicyRuleInputFromRequest",
    "compliancePolicyRuleForUpdateSql",
    "compliancePolicyOrganizationUnitCountSql",
    "updateCompliancePolicyRuleInPostgres",
    "worker_compliance_policy_write_model_route_disabled",
    "policy.rule.updated",
    "compliance_policy_unavailable",
    "ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL",
    "customerSuccessMilestoneInputFromRequest",
    "validatedCustomerSuccessMilestoneId",
    "customerSuccessPlanForUpdateSql",
    "customerSuccessPlanFromRowForUpdate",
    "updateCustomerSuccessMilestoneInPostgres",
    "worker_customer_success_milestone_write_model_route_disabled",
    "success.milestone.updated",
    "customer_success_milestone_unavailable",
    "ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL",
    "tenantHealthForUpdateSql",
    "tenantHealthFromRowForUpdate",
    "reviewTenantHealthInPostgres",
    "worker_tenant_health_review_write_model_route_disabled",
    "tenant.health.reviewed",
    "tenant_health_review_unavailable",
    "/api/enterprise/sessions/:id/revoke",
    "/api/enterprise/sessions/:id/policy-exception-approvals",
    "/api/enterprise/session-policy-exceptions/:id/status",
    "/api/enterprise/approvals",
    "ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL",
    "approvalSubmissionTenantPolicySql",
    "workerPolicyDecisionInsertSql",
    "createApprovalSubmissionInPostgres",
    "ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL",
    "ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL",
    "ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL",
    "revokeEnterpriseSessionInPostgres",
    "createSessionPolicyExceptionApprovalInPostgres",
    "updateSessionPolicyExceptionStatusInPostgres",
    "enterpriseSessionRevokeSql",
    "sessionPolicyExceptionActiveApprovalForUpdateSql",
    "sessionPolicyExceptionApprovalForStatusForUpdateSql",
    "workerOperationalRecordUpsertSql",
    "session.revoked",
    "session.policy_exception.requested",
    "session.policy_exception.reviewed",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "enterprise_session_required",
    "enterprise_session_invalid",
    "enterprise_permission_denied",
    "workerSessionTokenHash",
    "FROM enterprise_sessions",
    "record_type = 'role_permission'",
    "analytics.read",
    "approval.review",
    "approval.submit",
    "assignment.lms_sync",
    "audit.read",
    "implementation.manage",
    "resource.generate",
    "security.manage",
    "worker_template_assignment_write_model_route_disabled",
    "worker_template_rollback_write_model_route_disabled",
    "template_rollback_unavailable",
    "template.version.rollback",
    "worker_template_version_write_model_route_disabled",
    "SELECT set_config('app.tenant_id', $1, true)",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_ai_budget_ledger",
    "enterprise_ai_model_configs",
    "aiModelProviderUpsertSql",
    "aiModelConfigUpsertSql",
    "aiModelConfigReadbackSql",
    "aiModelConfigByIdForUpdateSql",
    "aiModelConfigPolicyRollbackUpdateSql",
    "aiModelConfigByIdReadbackSql",
    "worker_ai_model_config_policy_rollback_write_model_route_disabled",
    "ai_model_config_policy_rollback_unavailable",
    "modelPolicyRollback",
    "jobs.created_at >= now() - ($2::int * interval '1 hour')",
    "configs.provider_key",
    "configs.modality",
    "enterprise_ai_generation_jobs",
    "INSERT INTO enterprise_ai_generation_jobs",
    "enterprise_api_idempotency_keys",
    "ai.generation.queued",
    "aiJobSubmissionOperationKey",
    "AND jobs.id::text = $2",
    "enterprise_media_assets",
    "AND assets.id::text = $2",
    "UPDATE enterprise_media_assets assets",
    "ai.media_asset.quarantined",
    "ai.media_asset.deleted",
    "enterprise_outbox_events",
    "aiOutboxRetrySql",
    "aiOutboxEventsClaimSql",
    "aiOutboxDispatchSuccessSql",
    "aiOutboxDispatchFailureSql",
    "FOR UPDATE SKIP LOCKED",
    "events.status = 'processing'",
    "worker_ai_outbox_claim_write_model_route_disabled",
    "worker_ai_outbox_dispatch_write_model_route_disabled",
    "worker_ai_outbox_dispatch_queue_binding_required",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "worker_ai_outbox_retry_write_model_route_disabled",
    "ai_outbox_event_not_claimable",
    "ai_outbox_event_not_retryable",
    "enterprise_policy_decisions",
    "enterprise_ai_provider_credentials",
    "aiProviderCredentialUpsertSql",
    "aiProviderCredentialPreviousForUpdateSql",
    "aiProviderCredentialDisablePreviousSql",
    "worker_ai_provider_credentials_write_model_route_disabled",
    "ai_provider_credentials_write_unavailable",
    "INSERT INTO enterprise_ai_provider_credentials",
    "metadata ? 'aiSafetyEvaluationId'",
    "record_type = 'analytics_snapshot'",
    "ENABLE_WORKER_RISK_REGISTER_READ_MODEL",
    "ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL",
    "riskRegisterTenantProfileSql",
    "riskRemediationTenantProfileForUpdateSql",
    "riskRegisterOperationalReadModelSql",
    "riskRegisterOperationalRecordTypes",
    "riskRemediationActiveAdminNotificationsForUpdateSql",
    "buildWorkerRiskRegister",
    "createRiskRemediationPlanInPostgres",
    "worker_risk_register_read_model_route_disabled",
    "worker_risk_remediation_plan_write_model_route_disabled",
    "risk_register_unavailable",
    "risk_remediation_plan_unavailable",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ssoClaimMappingInputFromRequest",
    "upsertSsoClaimMappingInPostgres",
    "worker_sso_claim_mapping_write_model_route_disabled",
    "sso.claim_mapping.upserted",
    "sso_claim_mapping_unavailable",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "hardenSsoReadinessInputFromRequest",
    "hardenSsoReadinessInPostgres",
    "worker_sso_hardening_write_model_route_disabled",
    "sso_hardening_write_model_rollback_failed",
    "sso_hardening_unavailable",
    "ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL",
    "ssoClaimsTenantSettingsForUpdateSql",
    "ssoClaimsMappingsForUpdateSql",
    "evaluateSsoClaimsInputFromRequest",
    "evaluateSsoClaimsInPostgres",
    "worker_sso_claims_evaluation_write_model_route_disabled",
    "sso.claims.evaluated",
    "sso_claims_evaluation_unavailable",
    "ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL",
    "implementationReadinessReadModelSql",
    "implementationReadinessFromRow",
    "worker_implementation_readiness_read_model_route_disabled",
    "implementation_readiness_unavailable",
    "record_type = 'launch_readiness'",
    "ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL",
    "implementationChecklistItemForStatusForUpdateSql",
    "implementationChecklistItemFromOperationalRow",
    "worker_implementation_checklist_write_model_route_disabled",
    "implementation.step.updated",
    "implementation_checklist_unavailable",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL",
    "dataSubjectRequestCreateStudentForUpdateSql",
    "dataSubjectRequestCreateInputFromRequest",
    "createDataSubjectRequestInPostgres",
    "worker_data_subject_request_create_write_model_route_disabled",
    "data.subject_request.created",
    "data_subject_request_create_unavailable",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL",
    "dataSubjectRequestForStatusForUpdateSql",
    "dataSubjectRequestFromOperationalRow",
    "worker_data_subject_request_status_write_model_route_disabled",
    "data.subject_request.updated",
    "data_subject_request_status_unavailable",
    "ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL",
    "aiSafetyEvaluationsForHardeningForUpdateSql",
    "aiSafetyHardeningInputFromRequest",
    "hardenAiSafetyReadinessInPostgres",
    "worker_ai_safety_hardening_write_model_route_disabled",
    "ai_safety_hardening_write_model_rollback_failed",
    "ai_safety_hardening_unavailable",
    "ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL",
    "dataSubjectRequestsForHardeningForUpdateSql",
    "dataGovernanceHardeningInputFromRequest",
    "hardenDataGovernanceReadinessInPostgres",
    "worker_data_governance_hardening_write_model_route_disabled",
    "data_governance_hardening_write_model_rollback_failed",
    "data_governance_hardening_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "hardenIdpDirectoryReadinessInputFromRequest",
    "hardenIdpDirectoryReadinessInPostgres",
    "worker_idp_directory_hardening_write_model_route_disabled",
    "idp_directory_hardening_write_model_rollback_failed",
    "idp_directory_hardening_unavailable",
    "idp.directory_sync.run",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "idpDirectorySyncJobInputFromRequest",
    "upsertIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_write_model_route_disabled",
    "idp_directory_sync_job_write_model_rollback_failed",
    "idp_directory_sync_job_unavailable",
    "idp.directory_sync.scheduled",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "runIdpDirectorySyncJobInputFromRequest",
    "runIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_run_write_model_route_disabled",
    "idp_directory_sync_job_run_write_model_rollback_failed",
    "idp_directory_sync_job_run_unavailable",
    "idp.directory_event.queued",
    "/api/enterprise/security/idp-directory-sync/webhook/:jobId",
    "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY",
    "enterprise_idp_directory_webhook_secrets",
    "runIdpDirectoryWebhookInputFromRequest",
    "runIdpDirectoryWebhookInPostgres",
    "worker_idp_directory_webhook_write_model_route_disabled",
    "idp_directory_webhook_write_model_rollback_failed",
    "idp_directory_webhook_unavailable",
    "idp.directory_event.replay_ignored",
    "idp.directory_sync.webhook_received",
    "payload->>'webhookReplayKey' = $3",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "retryIdpDirectoryEventInputFromEventIdParam",
    "runIdpDirectoryEventRetryInPostgres",
    "worker_idp_directory_event_retry_write_model_route_disabled",
    "idp_directory_event_retry_write_model_rollback_failed",
    "idp_directory_event_retry_unavailable",
    "idp.directory_event.retried",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "runIdpDirectorySyncInputFromRequest",
    "runIdpDirectorySyncInPostgres",
    "worker_idp_directory_sync_write_model_route_disabled",
    "idp_directory_sync_write_model_rollback_failed",
    "idp_directory_sync_unavailable",
    "ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL",
    "rolePermissionForUpdateSql",
    "rolePermissionsInputFromRequest",
    "worker_role_permissions_write_model_route_disabled",
    "rbac.role_permissions.updated",
    "role_permissions_unavailable",
    "ENABLE_WORKER_USER_ROLES_WRITE_MODEL",
    "userRoleAccountForUpdateSql",
    "userRolesInputFromRequest",
    "worker_user_roles_write_model_route_disabled",
    "rbac.user_roles.updated",
    "user_roles_unavailable",
    "ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL",
    "userDeprovisionTargetForUpdateSql",
    "userDeprovisionInputFromRequest",
    "worker_user_deprovision_write_model_route_disabled",
    "teacher.deprovisioned",
    "user_deprovision_unavailable",
    "ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL",
    "accessReviewCountsSql",
    "accessReviewCreationInputFromRequest",
    "worker_access_review_creation_write_model_route_disabled",
    "access.review.created",
    "access_review_creation_unavailable",
    "ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL",
    "accessReviewForCompletionForUpdateSql",
    "accessReviewCompletionInputFromRequest",
    "worker_access_review_completion_write_model_route_disabled",
    "access.review.completed",
    "access_review_completion_unavailable",
    "ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL",
    "enterpriseInvitationForAcceptForUpdateSql",
    "acceptEnterpriseInvitationInputFromRequest",
    "worker_invitation_accept_write_model_route_disabled",
    "enterprise_invitation_accept_session_insert",
    "invitation.accepted",
    "session.created",
    "invitation_accept_unavailable",
    "ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL",
    "enterpriseInvitationCreateEmailLockSql",
    "createEnterpriseInvitationInputFromRequest",
    "worker_invitation_create_write_model_route_disabled",
    "invitation.created",
    "invitation_create_unavailable",
    "ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL",
    "enterpriseInvitationForRevokeForUpdateSql",
    "emptyJsonObjectInputFromRequest",
    "worker_invitation_revoke_write_model_route_disabled",
    "invitation.revoked",
    "invitation_revoke_unavailable",
    "ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL",
    "runRosterImportInPostgres",
    "rosterImportRunForIdempotencyForUpdateSql",
    "worker_roster_import_write_model_route_disabled",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL",
    "rosterSyncJobRunOrganizationUnitsSql",
    "rosterSyncJobRunStaffSql",
    "rosterSyncJobRunClassroomsSql",
    "rosterSyncJobRunStudentsSql",
    "runRosterSyncJobInPostgres",
    "worker_roster_sync_job_run_write_model_route_disabled",
    "roster_sync_job_run_write_model_rollback_failed",
    "roster_sync_job_run_unavailable",
    "roster.import.applied",
    "roster.sync.run",
    "ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL",
    "curriculumStandardForUpdateSql",
    "curriculumStandardDuplicateCodeForUpdateSql",
    "curriculumStandardInputFromRequest",
    "worker_curriculum_standard_write_model_route_disabled",
    "curriculum.standard.updated",
    "curriculum_standard_unavailable",
    "ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL",
    "policyViolationForStatusForUpdateSql",
    "policyViolationStatusInputFromRequest",
    "worker_policy_violation_status_write_model_route_disabled",
    "worker_policy_violation_acknowledge_write_model_route_disabled",
    "ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL",
    "policyViolationsForWorkOrdersForUpdateSql",
    "policyViolationWorkOrdersInputFromRequest",
    "worker_policy_violation_work_order_write_model_route_disabled",
    "policy.violation.work_orders.created",
    "policy_violation_work_order_unavailable",
    "ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL",
    "policyReadinessHardeningInputFromRequest",
    "hardenPolicyReadinessInPostgres",
    "worker_policy_readiness_hardening_write_model_route_disabled",
    "policy_readiness_hardening_write_model_rollback_failed",
    "policy_readiness_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL",
    "launchReadinessHardeningInputFromRequest",
    "hardenLaunchReadinessInPostgres",
    "worker_launch_readiness_hardening_write_model_route_disabled",
    "launch.readiness.hardened",
    "launch_readiness_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL",
    "launchApprovalHardeningInputFromRequest",
    "hardenLaunchApprovalInPostgres",
    "worker_launch_approval_hardening_write_model_route_disabled",
    "launch.approval.hardened",
    "launch_approval_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL",
    "launchApprovalWorkOrdersInputFromRequest",
    "worker_launch_approval_work_order_write_model_route_disabled",
    "launch.approval_work_orders.created",
    "launch_approval_work_order_unavailable",
    "ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL",
    "tenantLaunchActivationTenantProfileForUpdateSql",
    "tenantLaunchActivationInputFromRequest",
    "activateTenantLaunchInPostgres",
    "worker_tenant_launch_activation_write_model_route_disabled",
    "tenant.launch.activated",
    "tenant_launch_activation_unavailable",
    "ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL",
    "tenantLaunchSignOffInputFromRequest",
    "signOffTenantLaunchInPostgres",
    "worker_tenant_launch_sign_off_write_model_route_disabled",
    "tenant.launch.signed_off",
    "tenant_launch_sign_off_unavailable",
    "ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL",
    "districtLaunchUnitStatusUpdateSql",
    "districtLaunchUnitActionInputFromRequest",
    "worker_district_launch_unit_action_write_model_route_disabled",
    "district_launch.unit_action",
    "district_launch_unit_action_unavailable",
    "emptyJsonObjectInputFromRequest",
    "policy.violation.resolved",
    "policy.violation.acknowledged",
    "policy_violation_status_unavailable",
    "policy_violation_acknowledge_unavailable",
    "ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL",
    "districtLaunchOrganizationUnitsSql",
    "districtLaunchClassroomsSql",
    "buildWorkerDistrictLaunchConsole",
    "readDistrictLaunchConsoleFromPostgres",
    "worker_district_launch_console_read_model_route_disabled",
    "district_launch_console_unavailable",
    "ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL",
    "launchEvidenceTenantProfileSql",
    "launchEvidenceOperationalRecordTypes",
    "buildWorkerLaunchEvidencePacket",
    "readLaunchEvidenceFromPostgres",
    "worker_launch_evidence_read_model_route_disabled",
    "launch_evidence_unavailable",
    "report_export",
    "ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_SNAPSHOT_READ_MODEL",
    "./api-worker/snapshotReadModel",
    "enterpriseSnapshotFromCoreAuthority",
    "readEnterpriseSnapshotCoreAuthorityFromPostgres",
    "worker_snapshot_read_model_failed",
    "worker_snapshot_read_model_unavailable",
    "worker_snapshot_read_model_route_disabled",
    "renewalEvidenceOperationalRecordTypes",
    "renewalEvidenceCustomerSuccessPlanSql",
    "buildWorkerRenewalEvidencePacket",
    "readRenewalEvidenceFromPostgres",
    "worker_renewal_evidence_read_model_route_disabled",
    "renewal_evidence_unavailable",
    "customer_success_plan",
    "ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL",
    "curriculumCoverageAssignmentsReadModelSql",
    "curriculumCoverageSubmissionRubricScoresReadModelSql",
    "curriculumCoverageCurriculumStandardsReadModelSql",
    "progressAnalyticsClassroomsReadModelSql",
    "progressAnalyticsStudentsReadModelSql",
    "progressAnalyticsAssignmentsReadModelSql",
    "progressAnalyticsSubmissionsReadModelSql",
    "progressAnalyticsCurriculumStandardsReadModelSql",
    "record_type = 'curriculum_standard'",
    "worker_progress_analytics_read_model_route_disabled",
    "progress_analytics_unavailable",
    "worker_curriculum_coverage_read_model_route_disabled",
    "curriculum_coverage_unavailable",
    "FROM enterprise_resources resources",
    "content->>'source' = 'runtime:generation'",
    "FROM enterprise_resource_templates templates",
    "FROM enterprise_assignments assignments",
    "template.assignment.created",
    "studentAssignmentsStudentReadModelSql",
    "studentAssignmentsReadModelSql",
    "FROM enterprise_users students",
    "assignments.settings->>'classroomId' = $2",
    "INSERT INTO enterprise_audit_log",
    "student.assignments.read",
    "record_type = 'plan_usage_snapshot'",
    "record_type = 'plan_limit_event'",
    "record_type = 'policy_violation'",
    "usageReportOpenPolicyViolationsCountSql",
    "COUNT(*)::int AS open_policy_violations",
    "occurred_at >= $2::timestamptz",
    "record_type = 'enterprise_incident'",
    "record_type = 'launch_work_order'",
    "record_type = 'review_task'",
    "FROM enterprise_organization_units unit",
    "settings.launchOperationsPolicy",
    "user_organization_unit_external_key",
    "record_type = 'lms_sync_run'",
    "record_type = 'service_health_check'",
    "record_type = 'sso_claim_mapping'",
    "ssoReadinessActiveStaffSessionsSql",
    "ssoReadinessAuditSignalsSql",
    "record_type = ANY($2::text[])",
    "record_type = 'support_case'",
    "record_type = 'accessibility_artifact'",
    "record_type = 'legal_document'",
    "FROM enterprise_audit_log audit",
    "FROM enterprise_users users",
    "auditLogEntriesFromRows",
    "auditLogReadModelSql",
    "procurementTenantProfileSql",
    "continuity_backup",
    "restore_drill",
    "worker_audit_log_read_model_route_disabled",
    "worker_audit_log_integrity_read_model_route_disabled",
    "worker_analytics_read_model_route_disabled",
    "worker_generated_resources_read_model_route_disabled",
    "worker_generate_resource_write_model_route_disabled",
    "generateResourceInputFromRequest",
    "generateResourceInPostgres",
    "generatedResourceRuntimeInsertSql",
    "resource.generated",
    "worker_usage_report_read_model_route_disabled",
    "worker_student_assignments_read_model_route_disabled",
    "worker_template_lineage_read_model_route_disabled",
    "student_assignments_unavailable",
    "template_lineage_unavailable",
    "generated_resources_unavailable",
    "usage_report_unavailable",
    "worker_ai_budget_read_model_route_disabled",
    "worker_ai_evaluation_regressions_read_model_route_disabled",
    "worker_ai_job_submission_write_model_route_disabled",
    "worker_ai_jobs_read_model_route_disabled",
    "worker_ai_media_asset_access_read_model_route_disabled",
    "worker_ai_media_asset_lifecycle_write_model_route_disabled",
    "worker_ai_media_assets_read_model_route_disabled",
    "worker_ai_model_configs_write_model_route_disabled",
    "invalid_path_parameter",
    "worker_ai_model_configs_read_model_route_disabled",
    "worker_ai_outbox_claim_write_model_route_disabled",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "worker_ai_outbox_events_read_model_route_disabled",
    "worker_ai_policy_decisions_read_model_route_disabled",
    "worker_ai_provider_credentials_read_model_route_disabled",
    "worker_ai_provider_observability_read_model_route_disabled",
    "worker_ai_safety_evaluations_read_model_route_disabled",
    "worker_continuity_read_model_route_disabled",
    "ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL",
    "worker_incident_create_write_model_route_disabled",
    "enterpriseIncidentCreateInputFromRequest",
    "createEnterpriseIncidentInPostgres",
    "incident.work_order.created",
    "incident.created",
    "worker_incident_queue_read_model_route_disabled",
    "ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL",
    "worker_incident_update_write_model_route_disabled",
    "incidentForUpdateSql",
    "updateEnterpriseIncidentInPostgres",
    "incident.runbook_step.updated",
    "incident.updated",
    "worker_launch_work_order_queue_read_model_route_disabled",
    "worker_launch_work_order_sla_monitor_write_model_route_disabled",
    "runLaunchSlaMonitorInPostgres",
    "launch_sla_digest",
    "launch.sla_monitor.run",
    "worker_launch_work_order_sla_review_write_model_route_disabled",
    "launchWorkOrderSlaReviewForUpdateSql",
    "reviewLaunchWorkOrderSlaInPostgres",
    "launch.work_order.sla_reviewed",
    "worker_support_sla_read_model_route_disabled",
    "worker_accessibility_read_model_route_disabled",
    "worker_ai_operations_evidence_read_model_route_disabled",
    "worker_legal_privacy_read_model_route_disabled",
    "worker_lms_sync_queue_read_model_route_disabled",
    "worker_policy_readiness_hardening_write_model_route_disabled",
    "worker_procurement_readiness_read_model_route_disabled",
    "worker_risk_register_read_model_route_disabled",
    "worker_implementation_readiness_read_model_route_disabled",
    "worker_review_task_queue_read_model_route_disabled",
    "ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL",
    "worker_approval_status_write_model_route_disabled",
    "approvalRequestForStatusForUpdateSql",
    "approvalReviewTasksForUpdateSql",
    "approvalTemplateStatusUpdateSql",
    "updateApprovalStatusInPostgres",
    "permission: \"approval.review\"",
    "approval_resource_governance_blocked",
    "approval.status.updated",
    "worker_idp_directory_readiness_read_model_route_disabled",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "hardenIdpDirectoryReadinessInputFromRequest",
    "hardenIdpDirectoryReadinessInPostgres",
    "worker_idp_directory_hardening_write_model_route_disabled",
    "idp_directory_hardening_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "idpDirectorySyncJobInputFromRequest",
    "upsertIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_write_model_route_disabled",
    "idp_directory_sync_job_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "runIdpDirectorySyncJobInputFromRequest",
    "runIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_run_write_model_route_disabled",
    "idp_directory_sync_job_run_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "retryIdpDirectoryEventInputFromEventIdParam",
    "runIdpDirectoryEventRetryInPostgres",
    "worker_idp_directory_event_retry_write_model_route_disabled",
    "idp_directory_event_retry_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "runIdpDirectorySyncInputFromRequest",
    "runIdpDirectorySyncInPostgres",
    "worker_idp_directory_sync_write_model_route_disabled",
    "idp_directory_sync_unavailable",
    "worker_sso_readiness_read_model_route_disabled",
    "ENABLE_WORKER_SSO_WRITE_MODEL",
    "worker_sso_write_model_route_disabled",
    "sso_configuration_write_model_failed",
    "sso_configuration_unavailable",
    "sso.updated",
    "ENABLE_WORKER_SSO_SESSION_WRITE_MODEL",
    "worker_sso_session_write_model_route_disabled",
    "createSsoSessionInputFromRequest",
    "resolveWorkerSsoSessionInput",
    "verifyWorkerSsoJwt",
    "ENTERPRISE_SSO_JWKS_JSON",
    "ssoSessionTenantProfileForUpdateSql",
    "createEnterpriseSsoSessionInPostgres",
    "enterpriseSsoSessionUserUpsertSql",
    "enterpriseSsoSessionInsertSql",
    "sso_session_write_model_rollback_failed",
    "session.blocked",
    "session.created",
    "sso.claims.evaluated",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ssoClaimMappingInputFromRequest",
    "upsertSsoClaimMappingInPostgres",
    "worker_sso_claim_mapping_write_model_route_disabled",
    "sso_claim_mapping_write_model_rollback_failed",
    "sso_claim_mapping_unavailable",
    "sso.claim_mapping.upserted",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "hardenSsoReadinessInputFromRequest",
    "hardenSsoReadinessInPostgres",
    "worker_sso_hardening_write_model_route_disabled",
    "sso_hardening_write_model_rollback_failed",
    "sso_hardening_unavailable",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "worker_template_governance_write_model_route_disabled",
    "templateGovernanceTemplateForUpdateSql",
    "templateGovernanceTemplateUpdateSql",
    "updateTemplateGovernanceInPostgres",
    "permission: \"template.publish\"",
    "template.governance.updated",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "worker_template_publish_write_model_route_disabled",
    "templatePublishInsertSql",
    "publishTemplateFromApprovalInPostgres",
    "template.published",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "worker_template_use_write_model_route_disabled",
    "templateUseTemplateUpdateSql",
    "recordTemplateUseInPostgres",
    "permission: \"resource.generate\"",
    "template.used",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "worker_template_assignment_write_model_route_disabled",
    "createTemplateAssignmentInPostgres",
    "templateAssignmentResourceInsertSql",
    "templateAssignmentInsertSql",
    "permission: \"assignment.create\"",
    "template.assignment.created",
    "assignment.created",
    "ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL",
    "worker_assignment_create_write_model_route_disabled",
    "createAssignmentInPostgres",
    "assignmentCreationInputFromRequest",
    "templateAssignmentClassroomForUpdateSql",
    "templateAssignmentResourceInsertSql",
    "templateAssignmentInsertSql",
    "permission: \"assignment.create\"",
    "assignment.created",
    "ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL",
    "worker_assignment_delivery_write_model_route_disabled",
    "assignmentDeliveryAssignmentForUpdateSql",
    "assignmentDeliveryUpdateSql",
    "updateAssignmentDeliveryInPostgres",
    "permission: \"assignment.create\"",
    "assignment.delivery.updated",
    "ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL",
    "worker_assignment_lms_sync_write_model_route_disabled",
    "assignmentLmsSyncAssignmentForUpdateSql",
    "assignmentLmsSyncUpdateSql",
    "syncAssignmentToLmsInPostgres",
    "permission: \"assignment.lms_sync\"",
    "assignment.lms_synced",
    "lms_sync_run",
    "ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL",
    "worker_lms_sync_retry_write_model_route_disabled",
    "lmsSyncRunForRetryForUpdateSql",
    "retryLmsSyncRunInPostgres",
    "assignment.lms_sync.retry",
    "lms_sync_run_retry_limit_reached",
    "ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL",
    "worker_lms_readiness_hardening_write_model_route_disabled",
    "lmsReadinessRetryableRunsForUpdateSql",
    "hardenLmsReadinessInPostgres",
    "lms.readiness_hardened",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "worker_assignment_rubric_write_model_route_disabled",
    "assignmentRubricAssignmentForUpdateSql",
    "assignmentRubricUpdateSql",
    "upsertAssignmentRubricInPostgres",
    "permission: \"assignment.review\"",
    "assignment.rubric.updated",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL",
    "worker_assignment_submission_write_model_route_disabled",
    "assignmentSubmissionStudentForUpdateSql",
    "assignmentSubmissionInsertSql",
    "assignmentSubmissionAssignmentUpdateSql",
    "createAssignmentSubmissionInPostgres",
    "permission: \"student.access\"",
    "assignment.submission.created",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL",
    "worker_assignment_submission_review_write_model_route_disabled",
    "assignmentSubmissionReviewForUpdateSql",
    "assignmentSubmissionReviewUpdateSql",
    "reviewAssignmentSubmissionInPostgres",
    "permission: \"assignment.review\"",
    "assignment.submission.reviewed",
    "enterprise_assignments",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "worker_template_rollback_write_model_route_disabled",
    "rollbackTemplateVersionInPostgres",
    "template_rollback_unavailable",
    "template.version.rollback",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "worker_template_version_write_model_route_disabled",
    "templateVersionTemplateUpdateSql",
    "createTemplateVersionInPostgres",
    "template.version.created",
    "worker_trust_evidence_read_model_route_disabled",
    "ENTERPRISE_METRICS_ACCESS_TOKEN",
    "metrics_access_token_not_configured",
    "WWW-Authenticate",
    "SELECT 1::int AS ok",
    "worker_database_readiness_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_READINESS_READ_MODEL",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL",
    "FROM enterprise_operational_records",
    "idp_directory_sync_job",
    "enterprise.read",
    "student.access",
    "assignment.review",
    "reports.export",
    "idp_directory_readiness_unavailable",
    "trust_evidence_unavailable",
    "sso_readiness_unavailable",
    "audit_log_unavailable",
    "host_not_allowed",
    "./api-worker/responsePrimitives"
  ];
  const missingFragments = requiredFragments.filter((fragment) => !source.includes(fragment));
  const unsafeFragments = [
    "process.env.DATABASE_URL",
    "passThroughOnException",
    "ctx.passThroughOnException"
  ].filter((fragment) => source.includes(fragment));

  if (missingFragments.length || unsafeFragments.length) {
    return failed("cloudflare-api-worker-source", {
      missingFragments,
      unsafeFragments
    });
  }

  return passed("cloudflare-api-worker-source", {
    readOnlyEndpoint: "/api/enterprise/health"
  });
}

function checkApiWorkerEntrypointLineBudget(apiWorkerSource) {
  const lineCount = apiWorkerSource.split("\n").length;

  if (lineCount > apiWorkerMaxLines) {
    return failed("cloudflare-api-worker-entrypoint-line-budget", {
      apiWorkerMaxLines,
      lineCount,
      overBy: lineCount - apiWorkerMaxLines
    });
  }

  return passed("cloudflare-api-worker-entrypoint-line-budget", {
    apiWorkerMaxLines,
    headroom: apiWorkerMaxLines - lineCount,
    lineCount
  });
}

function checkApiWorkerRouteInventory(apiWorkerSource, enterpriseApiContractSource, serverApiSources) {
  const canonicalRoutes = parseEnterpriseApiContractRoutes(enterpriseApiContractSource);
  const serverRoutes = collectExpressRoutes(serverApiSources);
  const workerInventory = collectHonoRoutes(apiWorkerSource);
  const workerRoutes = workerInventory.routes;
  const serverKeys = sortUnique(serverRoutes.map(routeKey));
  const canonicalKeys = sortUnique(canonicalRoutes.map(routeKey));
  const workerKeys = sortUnique(workerRoutes.map(routeKey));
  const serverRouteDiff = listDiff(serverKeys, canonicalKeys);
  const expectedLegacyServerOnlyRouteSet = new Set(expectedLegacyServerOnlyRoutes);
  const unexpectedServerRoutesAdded = serverRouteDiff.added.filter(
    (key) => !expectedLegacyServerOnlyRouteSet.has(key)
  );
  const missingLegacyServerOnlyRoutes = expectedLegacyServerOnlyRoutes.filter(
    (key) => !serverKeys.includes(key)
  );
  const canonicalSet = new Set(canonicalKeys);
  const workerSet = new Set(workerKeys);
  const movedRoutes = canonicalKeys.filter((key) => workerSet.has(key));
  const missingRoutes = canonicalKeys.filter((key) => !workerSet.has(key));
  const missingReadRoutes = missingRoutes.filter((key) => key.startsWith("GET "));
  const missingWriteRoutes = missingRoutes.filter((key) => !key.startsWith("GET "));
  const workerOnlyRoutes = workerKeys.filter((key) => !canonicalSet.has(key));
  const workerRouteDiff = listDiff(movedRoutes, expectedWorkerApiRoutes);
  const workerOnlyRouteDiff = listDiff(workerOnlyRoutes, expectedWorkerOnlyRoutes);
  const missingWriteDiff = listDiff(missingWriteRoutes, expectedWorkerMissingWriteRoutes);
  const canonicalByMethod = routeMethodCounts(canonicalRoutes);
  const movedByMethod = routeMethodCounts(
    movedRoutes.map((key) => {
      const [method, ...routeParts] = key.split(" ");

      return {
        method,
        path: routeParts.join(" ")
      };
    })
  );
  const duplicateCanonicalRoutes = duplicateValues(canonicalRoutes.map(routeKey));
  const duplicateServerRoutes = duplicateValues(serverRoutes.map(routeKey));
  const duplicateWorkerRoutes = duplicateValues(workerRoutes.map(routeKey));
  const serverByMethod = routeMethodCounts(
    serverKeys.map((key) => {
      const [method, ...routeParts] = key.split(" ");

      return {
        method,
        path: routeParts.join(" ")
      };
    })
  );
  const failures = {
    canonicalCountDrift: canonicalRoutes.length !== expectedEnterpriseApiRouteCounts.total,
    canonicalMethodDrift: !countsMatch(canonicalByMethod, expectedEnterpriseApiRouteCounts.byMethod),
    duplicateCanonicalRoutes,
    duplicateServerRoutes,
    duplicateWorkerRoutes,
    missingLegacyServerOnlyRoutes,
    serverRoutesAdded: unexpectedServerRoutesAdded,
    serverRoutesRemoved: serverRouteDiff.removed,
    missingReadRoutes,
    missingWriteCountDrift:
      missingWriteRoutes.length !== expectedEnterpriseApiRouteCounts.missingWriteRoutes,
    missingWriteRoutesAdded: missingWriteDiff.added,
    missingWriteRoutesRemoved: missingWriteDiff.removed,
    movedCountDrift: movedRoutes.length !== expectedEnterpriseApiRouteCounts.movedRoutes,
    movedMethodDrift: !countsMatch(movedByMethod, expectedEnterpriseApiRouteCounts.workerByMethod),
    unresolvedWorkerRouteArguments: workerInventory.unresolvedArguments,
    workerDeclarationCountDrift:
      workerInventory.declarations.length !== expectedEnterpriseApiRouteCounts.workerDeclarations,
    workerEffectiveRouteCountDrift:
      workerRoutes.length !== expectedEnterpriseApiRouteCounts.workerEffectiveRoutes,
    workerOnlyCountDrift: workerOnlyRoutes.length !== expectedEnterpriseApiRouteCounts.workerOnlyRoutes,
    workerOnlyRoutesAdded: workerOnlyRouteDiff.added,
    workerOnlyRoutesRemoved: workerOnlyRouteDiff.removed,
    workerRoutesAdded: workerRouteDiff.added,
    workerRoutesRemoved: workerRouteDiff.removed
  };
  const hasFailure =
    failures.canonicalCountDrift ||
    failures.canonicalMethodDrift ||
    failures.duplicateCanonicalRoutes.length > 0 ||
    failures.duplicateServerRoutes.length > 0 ||
    failures.duplicateWorkerRoutes.length > 0 ||
    failures.missingLegacyServerOnlyRoutes.length > 0 ||
    failures.serverRoutesAdded.length > 0 ||
    failures.serverRoutesRemoved.length > 0 ||
    failures.missingReadRoutes.length > 0 ||
    failures.missingWriteCountDrift ||
    failures.missingWriteRoutesAdded.length > 0 ||
    failures.missingWriteRoutesRemoved.length > 0 ||
    failures.movedCountDrift ||
    failures.movedMethodDrift ||
    failures.unresolvedWorkerRouteArguments.length > 0 ||
    failures.workerDeclarationCountDrift ||
    failures.workerEffectiveRouteCountDrift ||
    failures.workerOnlyCountDrift ||
    failures.workerOnlyRoutesAdded.length > 0 ||
    failures.workerOnlyRoutesRemoved.length > 0 ||
    failures.workerRoutesAdded.length > 0 ||
    failures.workerRoutesRemoved.length > 0;
  const details = {
    canonicalByMethod,
    canonicalRoutes: canonicalRoutes.length,
    missingReadRoutes,
    missingWriteRoutes,
    missingWrites: missingWriteRoutes.length,
    movedByMethod,
    movedRoutes: movedRoutes.length,
    serverByMethod,
    expectedLegacyServerOnlyRoutes,
    missingLegacyServerOnlyRoutes,
    serverContractRoutesAdded: serverRouteDiff.added,
    serverContractRoutesRemoved: serverRouteDiff.removed,
    serverSourceFiles: serverApiSources.length,
    serverSourceRoutes: serverKeys.length,
    workerDeclarations: workerInventory.declarations.length,
    workerEffectiveRoutes: workerRoutes.length,
    workerOnlyRouteList: workerOnlyRoutes,
    workerOnlyRoutes: workerOnlyRoutes.length
  };

  if (hasFailure) {
    return failed("cloudflare-api-worker-route-inventory", {
      ...details,
      failures
    });
  }

  return passed("cloudflare-api-worker-route-inventory", details);
}

function checkApiWorkerQueueBoundary(apiWorkerSource, queueSource, queueTestSource) {
  const requiredWorkerFragments = [
    "./api-worker/aiOutboxQueue",
    "aiOutboxDispatchQueueMessageFromBody",
    "type QueueBatchLike",
    "type QueueMessageLike"
  ];
  const requiredQueueFragments = [
    "export type QueueBindingLike",
    "sendBatch(",
    "export type AiOutboxDispatchQueueMessage",
    "export const aiOutboxDispatchQueueName",
    "aiOutboxDispatchQueueMessageFromEvent",
    "enqueueAiOutboxDispatchQueueMessages",
    "digentra-classroom-ai-outbox-dispatch",
    "digentra-classroom-ai-outbox-dispatch-dlq",
    "worker_ai_provider_dispatch_executor_not_configured",
    "AiOutboxDispatchQueueValidationError",
    "assertNoQueueSecretFields",
    "aiOutboxDispatchQueueMessageFromBody"
  ];
  const requiredQueueTestFragments = [
    "AI outbox dispatch Queue contract",
    "accepts only the Cloudflare Queue message fields needed by the consumer",
    "rejects secret-shaped fields anywhere in the Queue payload",
    "rejects future claim timestamps and invalid attempts",
    "converts claimed outbox events into minimal Queue messages",
    "sends claimed outbox events through Cloudflare Queue sendBatch"
  ];
  const forbiddenWorkerFragments = [
    "function aiOutboxDispatchQueueValidationError",
    "const aiOutboxDispatchQueueEventTypePattern",
    "const aiOutboxDispatchQueueName = \"digentra-classroom-ai-outbox-dispatch\""
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingQueueFragments = requiredQueueFragments.filter(
    (fragment) => !queueSource.includes(fragment)
  );
  const missingQueueTestFragments = requiredQueueTestFragments.filter(
    (fragment) => !queueTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingQueueFragments.length ||
    missingQueueTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-queue-boundary", {
      missingQueueFragments,
      missingQueueTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-queue-boundary", {
    boundary: path.relative(rootDir, apiWorkerQueuePath),
    tests: path.relative(rootDir, apiWorkerQueueTestPath)
  });
}

function checkApiWorkerClerkWebhookWriteModelBoundary(
  apiWorkerSource,
  clerkWebhookWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/clerkWebhookWriteModel",
    "createClerkWebhookPostgresWriteModel",
    "processWebhook: processClerkWebhookInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createClerkWebhookPostgresWriteModel",
    "clerkWebhookEventInsertSql",
    "clerkWebhookEventReplaySelectSql",
    "clerkWebhookEventReplayResetSql",
    "clerkWebhookEventStatusUpdateSql",
    "clerk_webhook_replay_cross_tenant",
    "clerk_webhook_replay_unavailable",
    "clerk_webhook_replay_reset_failed",
    "clerk_webhook_event_not_found"
  ];
  const forbiddenWorkerFragments = [
    "const clerkWebhookEventInsertSql =",
    "const clerkWebhookEventReplaySelectSql =",
    "const clerkWebhookEventReplayResetSql =",
    "const clerkWebhookEventStatusUpdateSql =",
    "async function insertClerkWebhookEvent(",
    "async function updateClerkWebhookEventStatus(",
    "async function processClerkWebhookInPostgres(",
    "type WorkerClerkWebhookRegistration ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !clerkWebhookWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-clerk-webhook-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-clerk-webhook-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerClerkWebhookWriteModelPath)
  });
}

function checkApiWorkerAiOutboxWriteModelBoundary(
  apiWorkerSource,
  aiOutboxWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiOutboxWriteModel",
    "createAiOutboxPostgresWriteModel",
    "claimAiOutboxEventsInPostgres,",
    "recordAiOutboxDispatchResultFromQueueInPostgres,",
    "recordAiOutboxDispatchResultInPostgres,",
    "retryAiOutboxEventInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAiOutboxPostgresWriteModel",
    "aiOutboxEventsClaimSql",
    "aiOutboxDispatchSuccessSql",
    "aiOutboxDispatchFailureSql",
    "aiOutboxRetrySql",
    "ai_outbox_event_not_claimable",
    "ai_outbox_event_not_retryable",
    "FOR UPDATE SKIP LOCKED"
  ];
  const forbiddenWorkerFragments = [
    "const aiOutboxEventsClaimSql =",
    "const aiOutboxDispatchSuccessSql =",
    "const aiOutboxDispatchFailureSql =",
    "const aiOutboxRetrySql =",
    "async function claimAiOutboxEventsInPostgres(",
    "async function recordAiOutboxDispatchResultInPostgres(",
    "async function retryAiOutboxEventInPostgres(",
    "async function recordAiOutboxDispatchResultFromQueueInPostgres("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !aiOutboxWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-outbox-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-outbox-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiOutboxWriteModelPath)
  });
}

function checkApiWorkerAiJobSubmissionWriteModelBoundary(
  apiWorkerSource,
  aiJobSubmissionWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiJobSubmissionWriteModel",
    "createAiJobSubmissionPostgresWriteModel",
    "submitAiGenerationJobToPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAiJobSubmissionPostgresWriteModel",
    "jobSubmissionInsertSql",
    "jobBudgetReservationInsertSql",
    "jobCredentialLastUsedUpdateSql",
    "jobReadModelSql",
    "aiJobSubmissionOutboxInsertSql",
    "ai_provider_credential_missing",
    "ai_job_submission_insert_failed",
    "ai_job_submission_outbox_insert_failed",
    "ai_job_submission_readback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function submitAiGenerationJobToPostgres(",
    "const aiJobSubmissionOutboxInsertSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !aiJobSubmissionWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-job-submission-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-job-submission-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiJobSubmissionWriteModelPath)
  });
}

function checkApiWorkerFalWebhookWriteModelBoundary(
  apiWorkerSource,
  falWebhookWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/falWebhookWriteModel",
    "createFalWebhookPostgresWriteModel",
    "enqueueFalAiOutboxEvent",
    "processFalAiWebhookInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createFalWebhookPostgresWriteModel",
    "falWebhookEventInsertSql",
    "falWebhookEventReplaySelectSql",
    "falWebhookEventReplayResetSql",
    "falWebhookEventStatusUpdateSql",
    "falAiGenerationJobByExternalRequestSql",
    "falAiGenerationJobUpdateSql",
    "falAiBudgetCommitSql",
    "falAiBudgetReleaseSql",
    "falMediaAssetUpsertSql",
    "enqueueOutboxEvent(input:",
    "dependencies.enqueueOutboxEvent({",
    "jobReadModelSql",
    "fal_webhook_replay_unavailable",
    "fal_webhook_replay_cross_tenant",
    "fal_webhook_replay_reset_failed",
    "fal_webhook_event_not_found",
    "fal_webhook_job_not_found",
    "fal_webhook_media_asset_upsert_failed",
    "fal_webhook_request_id_required"
  ];
  const forbiddenWorkerFragments = [
    "async function processFalAiWebhookInPostgres(",
    "async function insertFalWebhookEvent(",
    "async function updateFalWebhookEventStatus(",
    "async function readFalAiJobByExternalRequestId(",
    "async function readFalAiJobById(",
    "async function enqueueFalAiOutboxEvent(",
    "async function upsertFalWebhookMediaAssets(",
    "const falWebhookEventInsertSql =",
    "const falOutboxEventInsertSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !falWebhookWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-fal-webhook-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-fal-webhook-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerFalWebhookWriteModelPath)
  });
}

function checkApiWorkerGenerateResourcePrimitivesBoundary(
  apiWorkerSource,
  generateResourcePrimitivesSource,
  generateResourcePrimitivesTestSource,
  generateResourceWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/generateResourcePrimitives",
    "generateResourceInputFromRequest"
  ];
  const requiredGenerateResourceWriteModelFragments = [
    "workerGenerateResourceGovernance",
    "workerGenerateResourcePolicyDecision",
    "workerGeneratedResourceFromModel",
    "workerAiSafetyOutputForResource",
    "workerGeneratedResourceContent"
  ];
  const forbiddenWorkerFragments = [
    "function generateResourceInputFromRequest(",
    "function workerGenerateResourceFlags(",
    "function workerGenerateResourceInputFingerprint(",
    "function workerGenerateResourceGovernance(",
    "function workerGenerateResourcePolicyEffect(",
    "function workerGenerateResourcePolicyDecision(",
    "function stripWorkerJsonFence(",
    "function workerGeneratedResourceObject(",
    "function workerGeneratedResourceText(",
    "function workerGeneratedResourceFromModel(",
    "function workerAiSafetyOutputForResource(",
    "function workerGeneratedResourceContent(",
    "const generateResourceRoutePath =",
    "const generateResourceOperationKey ="
  ];
  const requiredGenerateResourcePrimitivesFragments = [
    "export type WorkerSessionAuthority",
    "export type PolicyDecision",
    "export type PolicyRuleEffect",
    "export type GenerateResourceErrorFactory",
    "export function generateResourceInputError",
    "export async function generateResourceInputFromRequest",
    "export function workerGenerateResourceFlags",
    "export async function workerGenerateResourceInputFingerprint",
    "export async function workerGenerateResourceGovernance",
    "export function workerGenerateResourcePolicyEffect",
    "export function workerGenerateResourcePolicyDecision",
    "export async function workerGeneratedResourceFromModel",
    "export function workerAiSafetyOutputForResource",
    "export function workerGeneratedResourceContent",
    "generate_resource_model_invalid_json",
    "generated_resource_contains_secret_field"
  ];
  const requiredGenerateResourcePrimitivesTestFragments = [
    "generateResourceInputFromRequest",
    "workerGenerateResourceFlags",
    "workerGenerateResourceGovernance",
    "workerGenerateResourcePolicyDecision",
    "workerGeneratedResourceFromModel",
    "workerAiSafetyOutputForResource",
    "workerGeneratedResourceContent",
    "invalid_request_body",
    "generate_resource_model_invalid_json"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingGenerateResourceWriteModelFragments = requiredGenerateResourceWriteModelFragments.filter(
    (fragment) => !generateResourceWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingGenerateResourcePrimitivesFragments = requiredGenerateResourcePrimitivesFragments.filter(
    (fragment) => !generateResourcePrimitivesSource.includes(fragment)
  );
  const missingGenerateResourcePrimitivesTestFragments = requiredGenerateResourcePrimitivesTestFragments.filter(
    (fragment) => !generateResourcePrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingGenerateResourceWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingGenerateResourcePrimitivesFragments.length ||
    missingGenerateResourcePrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-generate-resource-primitives-boundary", {
      missingGenerateResourcePrimitivesFragments,
      missingGenerateResourcePrimitivesTestFragments,
      missingGenerateResourceWriteModelFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-generate-resource-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerGenerateResourcePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerGenerateResourcePrimitivesTestPath)
  });
}

function checkApiWorkerGenerateResourceWriteModelBoundary(
  apiWorkerSource,
  generateResourceWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/generateResourceWriteModel",
    "createGenerateResourceWriteModel",
    "generateResourceInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createGenerateResourceWriteModel",
    "aiJobSyncCompletionUpdateSql",
    "aiJobSyncFailureUpdateSql",
    "aiJobBudgetCommitSql",
    "aiJobBudgetReleaseSql",
    "generatedResourceRuntimeInsertSql",
    "jobBudgetReservationInsertSql",
    "jobCredentialLastUsedUpdateSql",
    "jobSubmissionInsertSql",
    "ai_provider_credential_missing",
    "generate_resource_ai_job_insert_failed",
    "generate_resource_provider_metadata_invalid",
    "generate_resource_model_executor_not_configured",
    "generate_resource_model_failed",
    "ai_generation_policy_preflight_blocked"
  ];
  const forbiddenWorkerFragments = [
    "async function initializeGenerateResourceInPostgres(",
    "async function markGenerateResourceJobFailed(",
    "async function completeGenerateResourceInPostgres(",
    "async function generateResourceInPostgres(",
    "const aiJobSyncCompletionUpdateSql =",
    "const generatedResourceRuntimeInsertSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !generateResourceWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-generate-resource-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-generate-resource-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerGenerateResourceWriteModelPath)
  });
}

function checkApiWorkerAiMediaLifecycleWriteModelBoundary(
  apiWorkerSource,
  aiMediaLifecycleWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiMediaLifecycleWriteModel",
    "createAiMediaLifecycleWriteModel",
    "mutateAiMediaAssetLifecycleInPostgres"
  ];
  const requiredModuleFragments = [
    "./aiMediaLifecyclePrimitives",
    "export function createAiMediaLifecycleWriteModel",
    "aiMediaAssetQuarantineMutationSql",
    "aiMediaAssetDeleteMutationSql",
    "aiMediaAssetLifecycleOutboxInsertSql",
    "aiMediaAssetReadModelSql",
    "ai_media_asset_not_found",
    "ai_media_asset_already_deleted",
    "ai_media_asset_lifecycle_outbox_insert_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function mutateAiMediaAssetLifecycleInPostgres(",
    "const aiMediaAssetQuarantineMutationSql =",
    "const aiMediaAssetDeleteMutationSql =",
    "const aiMediaAssetLifecycleOutboxInsertSql =",
    "type EnterpriseMediaAssetLifecycleAction ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !aiMediaLifecycleWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-media-lifecycle-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-media-lifecycle-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiMediaLifecycleWriteModelPath)
  });
}

function checkApiWorkerAiMediaLifecyclePrimitivesBoundary(
  apiWorkerSource,
  aiMediaLifecycleWriteModelSource,
  aiMediaLifecyclePrimitivesSource,
  aiMediaLifecyclePrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiMediaLifecyclePrimitives",
    "lifecycleFromRequest: aiMediaAssetLifecycleInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type EnterpriseMediaAssetLifecycleInput =",
    "async function aiMediaAssetLifecycleInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { EnterpriseMediaAssetLifecycleInput } from \"./aiMediaLifecyclePrimitives\"",
    "lifecycle: EnterpriseMediaAssetLifecycleInput"
  ];
  const forbiddenWriteModelFragments = [
    "export type EnterpriseMediaAssetLifecycleInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type EnterpriseMediaAssetLifecycleInput =",
    "export async function aiMediaAssetLifecycleInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "JSON.parse(rawBody)",
    "keys.some((key) => key !== \"reason\")",
    "reason.length > 500",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker AI media lifecycle primitives",
    "accepts absent or blank bodies as an empty lifecycle input",
    "normalizes a bounded lifecycle reason",
    "rejects oversized or non-JSON request envelopes",
    "rejects malformed JSON, non-object payloads, and unknown keys",
    "rejects non-string, blank, and oversized reasons"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !aiMediaLifecycleWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    aiMediaLifecycleWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !aiMediaLifecyclePrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !aiMediaLifecyclePrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-media-lifecycle-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-ai-media-lifecycle-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiMediaLifecyclePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiMediaLifecyclePrimitivesTestPath)
  });
}

function checkApiWorkerAiProviderConfigWriteModelBoundary(
  apiWorkerSource,
  aiProviderConfigWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiProviderConfigWriteModel",
    "createAiProviderConfigWriteModel",
    "rollbackAiModelConfigPolicyInPostgres",
    "upsertAiModelConfigInPostgres",
    "upsertAiProviderCredentialInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAiProviderConfigWriteModel",
    "export function aiModelProviderDefaults",
    "const aiModelProviderUpsertSql",
    "const aiModelConfigUpsertSql",
    "const aiModelConfigReadbackSql",
    "const aiModelConfigByIdForUpdateSql",
    "const aiModelConfigPolicyRollbackUpdateSql",
    "const aiModelConfigByIdReadbackSql",
    "const aiProviderCredentialPreviousForUpdateSql",
    "const aiProviderCredentialUpsertSql",
    "const aiProviderCredentialDisablePreviousSql",
    "ai_model_config_not_found",
    "rotated_provider_credential_must_be_active",
    "rotated_provider_credential_requires_external_key",
    "provider_credential_to_rotate_not_found",
    "disabled_provider_credential_cannot_be_rotated",
    "rotated_provider_credential_requires_new_external_key",
    "ai_provider_credential_not_found"
  ];
  const forbiddenWorkerFragments = [
    "async function upsertAiModelConfigInPostgres(",
    "async function rollbackAiModelConfigPolicyInPostgres(",
    "async function upsertAiProviderCredentialInPostgres(",
    "function aiModelProviderDefaults(",
    "const aiModelProviderUpsertSql =",
    "const aiModelConfigUpsertSql =",
    "const aiProviderCredentialUpsertSql =",
    "type EnterpriseAiModelPolicyRollbackResult ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !aiProviderConfigWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-provider-config-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-provider-config-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiProviderConfigWriteModelPath)
  });
}

function checkApiWorkerAiSafetyHardeningWriteModelBoundary(
  apiWorkerSource,
  aiSafetyHardeningWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiSafetyHardeningWriteModel",
    "createAiSafetyHardeningWriteModel",
    "hardenAiSafetyReadinessInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAiSafetyHardeningWriteModel",
    "const aiSafetyEvaluationsForHardeningForUpdateSql",
    "const aiSafetyEvaluationHardeningUpdateSql",
    "ai_safety_hardening_write_model_client_end_failed",
    "ai_safety_hardening_write_model_rollback_failed",
    "ai_safety_review_note_required",
    "ai_safety_evaluation_authority_missing",
    "BEGIN ISOLATION LEVEL SERIALIZABLE"
  ];
  const forbiddenWorkerFragments = [
    "async function hardenAiSafetyReadinessInPostgres(",
    "const aiSafetyEvaluationsForHardeningForUpdateSql =",
    "const aiSafetyEvaluationHardeningUpdateSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !aiSafetyHardeningWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-safety-hardening-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-safety-hardening-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiSafetyHardeningWriteModelPath)
  });
}

function checkApiWorkerAiSafetyHardeningPrimitivesBoundary(
  apiWorkerSource,
  aiSafetyHardeningWriteModelSource,
  aiSafetyHardeningPrimitivesSource,
  aiSafetyHardeningPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiSafetyHardeningPrimitives",
    "inputFromRequest: aiSafetyHardeningInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerAiSafetyHardeningInput =",
    "function aiSafetyHardeningReviewNote(",
    "async function aiSafetyHardeningInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerAiSafetyHardeningInput } from \"./aiSafetyHardeningPrimitives\";",
    "export type { WorkerAiSafetyHardeningInput } from \"./aiSafetyHardeningPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerAiSafetyHardeningInput =",
    "`WorkerAiSafetyHardeningInput` is shared with the route-level request"
  ];
  const requiredPrimitivesFragments = [
    "./aiOutboxEventPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAiSafetyHardeningInput =",
    "export function aiSafetyHardeningReviewNote(",
    "value.trim().length > 800",
    "/[\\u0000-\\u001F\\u007F]/.test(value)",
    "export async function aiSafetyHardeningInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"reviewNote\"",
    `assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );`,
    "aiSafetyHardeningReviewNote(parsed.reviewNote)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker AI safety hardening primitives",
    "normalizes optional review notes",
    "enforces review-note type, length, and control-character safety",
    "accepts absent, blank, and normalized request notes",
    "delegates parsed payloads to the shared secret-field guard",
    "toHaveBeenCalledWith(",
    "rejects malformed structures, unknown keys, and secret-bearing payloads",
    "reviewNote: { webhookSecret: \"raw-secret\" }",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 2048 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !aiSafetyHardeningWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    aiSafetyHardeningWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !aiSafetyHardeningPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !aiSafetyHardeningPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-safety-hardening-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-ai-safety-hardening-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiSafetyHardeningPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiSafetyHardeningPrimitivesTestPath)
  });
}

function checkApiWorkerSsoSessionWriteModelBoundary(
  apiWorkerSource,
  ssoSessionWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/ssoSessionWriteModel",
    "createSsoSessionWriteModel",
    "createEnterpriseSsoSessionInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createSsoSessionWriteModel",
    "const ssoSessionTenantProfileForUpdateSql",
    "const enterpriseSsoSessionUserUpsertSql",
    "const enterpriseSsoSessionInsertSql",
    "function ssoSessionCreatedAuditMetadata",
    "function ssoSessionBlockedAuditMetadata",
    "function generatedWorkerSsoTeacherExternalKey",
    "sso_provider_not_connected",
    "sso_claim_mapping_denied",
    "sso_staff_deprovisioned",
    "sso_session_staff_not_persisted",
    "sso_session_roles_not_persisted",
    "sso_session_not_persisted"
  ];
  const forbiddenWorkerFragments = [
    "async function createEnterpriseSsoSessionInPostgres(",
    "function ssoSessionCreatedAuditMetadata(",
    "function ssoSessionBlockedAuditMetadata(",
    "function assertWorkerSsoSessionStaffPersisted(",
    "function assertWorkerSsoSessionPersisted(",
    "function ssoSessionRolesForPersistence(",
    "function generatedWorkerSsoTeacherExternalKey(",
    "const ssoSessionTenantProfileForUpdateSql =",
    "const enterpriseSsoSessionUserUpsertSql =",
    "const enterpriseSsoSessionInsertSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !ssoSessionWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-sso-session-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-sso-session-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerSsoSessionWriteModelPath)
  });
}

function checkApiWorkerInvitationWriteModelBoundary(
  apiWorkerSource,
  invitationWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/invitationWriteModel",
    "createInvitationWriteModel",
    "createEnterpriseInvitationInPostgres",
    "acceptEnterpriseInvitationInPostgres",
    "revokeEnterpriseInvitationInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createInvitationWriteModel",
    "const enterpriseInvitationCreateSql",
    "const enterpriseInvitationRevokeSql",
    "const enterpriseInvitationAcceptSql",
    "const enterpriseInvitationExpireSql",
    "const enterpriseInvitationAcceptSessionInsertSql",
    "const enterpriseInvitationUserUpsertSql",
    "const enterpriseInvitationAcceptUserUpsertSql",
    "const enterpriseInvitationExistingPendingForUpdateSql",
    "const enterpriseInvitationForAcceptForUpdateSql",
    "const enterpriseInvitationForRevokeForUpdateSql",
    "function workerEnterpriseInvitationFromRow",
    "function assertInvitationLifecycleIntegrity",
    "function assertInvitationRevocable",
    "function assertInvitationRevokePersisted",
    "function invitationRevokedAuditMetadata",
    "invitation_pending_duplicate",
    "invitation_lifecycle_integrity_violation",
    "invitation_temporal_integrity_violation",
    "invitation_not_revocable",
    "invitation_expired"
  ];
  const forbiddenWorkerFragments = [
    "async function createEnterpriseInvitationInPostgres(",
    "async function acceptEnterpriseInvitationInPostgres(",
    "async function revokeEnterpriseInvitationInPostgres(",
    "function workerEnterpriseInvitationFromRow(",
    "function assertInvitationLifecycleIntegrity(",
    "function assertInvitationRevocable(",
    "function assertInvitationRevokePersisted(",
    "function invitationRevokedAuditMetadata(",
    "function assertWorkerInvitationCreationAllowed(",
    "function invitationAdditionalSeatCount(",
    "function invitationCreatedAuditMetadata(",
    "function assertWorkerInvitationStaffPersisted(",
    "function assertWorkerInvitationPersisted(",
    "function invitationAcceptPersistenceError(",
    "function invitationStatus(",
    "function generatedWorkerInvitationExternalKey(",
    "function generatedWorkerInvitationCode(",
    "const enterpriseInvitationCreateSql =",
    "const enterpriseInvitationRevokeSql =",
    "const enterpriseInvitationAcceptSql =",
    "const enterpriseInvitationExpireSql =",
    "const enterpriseInvitationAcceptSessionInsertSql =",
    "const enterpriseInvitationUserUpsertSql =",
    "const enterpriseInvitationAcceptUserUpsertSql =",
    "const enterpriseInvitationExistingPendingForUpdateSql =",
    "const enterpriseInvitationForAcceptForUpdateSql =",
    "const enterpriseInvitationForRevokeForUpdateSql =",
    "const enterpriseInvitationAuthoritySelectColumns =",
    "const enterpriseInvitationAuthorityJoins =",
    "const workerEnterpriseInvitationStatuses ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !invitationWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-invitation-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-invitation-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerInvitationWriteModelPath)
  });
}

function checkApiWorkerRosterIdentityWriteModelBoundary(
  apiWorkerSource,
  rosterIdentityWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/rosterIdentityWriteModel",
    "createRosterIdentityWriteModel",
    "createTeacherSeatInPostgres",
    "createClassroomInPostgres",
    "createStudentInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createRosterIdentityWriteModel",
    "const teacherSeatExistingUserForUpdateSql",
    "const classroomCreateTeacherForUpdateSql",
    "const studentCreateClassroomForUpdateSql",
    "const studentCreateActiveAssignmentsSql",
    "function workerTeacherSeatFromPersistedRow",
    "function workerClassroomFromPersistedRow",
    "function workerStudentFromPersistedRow",
    "function assertWorkerStudentCapacity",
    "function resolvedWorkerStudentOrganizationUnitId",
    "teacher_seat_email_exists",
    "classroom_teacher_not_assignable",
    "student_limit_reached",
    "student_classroom_organization_mismatch"
  ];
  const forbiddenWorkerFragments = [
    "async function createTeacherSeatInPostgres(",
    "async function createClassroomInPostgres(",
    "async function createStudentInPostgres(",
    "function workerTeacherSeatFromPersistedRow(",
    "function workerClassroomFromPersistedRow(",
    "function workerStudentFromPersistedRow(",
    "function assertWorkerStudentCapacity(",
    "function resolvedWorkerStudentOrganizationUnitId(",
    "function generatedWorkerClassroomExternalKey(",
    "function generatedWorkerStudentExternalKey(",
    "const teacherSeatExistingUserForUpdateSql =",
    "const classroomCreateTeacherForUpdateSql =",
    "const studentCreateClassroomForUpdateSql =",
    "const studentCreateActiveAssignmentsSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !rosterIdentityWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-roster-identity-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-roster-identity-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerRosterIdentityWriteModelPath)
  });
}

function checkApiWorkerAccessReviewWriteModelBoundary(
  apiWorkerSource,
  accessReviewWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/accessReviewWriteModel",
    "createAccessReviewWriteModel",
    "createAccessReviewInPostgres",
    "completeAccessReviewInPostgres",
    "hardenAccessReviewReadinessInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAccessReviewWriteModel",
    "const accessReviewCountsSql",
    "const accessReviewSessionsSql",
    "const accessReviewUsersSql",
    "const accessReviewExpiredInvitationsSql",
    "const accessReviewPrivilegedRolePermissionsSql",
    "const accessReviewInsertSql",
    "const accessReviewForCompletionForUpdateSql",
    "const accessReviewCompleteSql",
    "const accessReviewReadinessCandidateForUpdateSql",
    "async function buildWorkerAccessReview",
    "function workerAccessReviewFromRow",
    "async function createAccessReviewInTransaction",
    "async function completeAccessReviewInTransaction",
    "access_review_not_persisted",
    "access_review_already_completed",
    "access_review_critical_findings_open",
    "access_review_completion_not_persisted"
  ];
  const forbiddenWorkerFragments = [
    "async function createAccessReviewInTransaction(",
    "async function completeAccessReviewInTransaction(",
    "async function createAccessReviewInPostgres(",
    "async function completeAccessReviewInPostgres(",
    "async function hardenAccessReviewReadinessInPostgres(",
    "async function buildWorkerAccessReview(",
    "function workerAccessReviewFromRow(",
    "function accessReviewCountsFromRow(",
    "function accessReviewAuthorityText(",
    "function accessReviewFindingsFromRow(",
    "function assertAccessReviewPersisted(",
    "function assertWorkerAccessReviewCompletionAllowed(",
    "function assertAccessReviewCompletionPersisted(",
    "const accessReviewCountsSql =",
    "const accessReviewSessionsSql =",
    "const accessReviewUsersSql =",
    "const accessReviewExpiredInvitationsSql =",
    "const accessReviewPrivilegedRolePermissionsSql =",
    "const accessReviewInsertSql =",
    "const accessReviewForCompletionForUpdateSql =",
    "const accessReviewCompleteSql =",
    "const accessReviewReadinessCandidateForUpdateSql =",
    "const workerPrivilegedReviewPermissionSet =",
    "const workerAccessReviewFindingSeverities =",
    "const workerAccessReviewFindingUserTypes ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !accessReviewWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-access-review-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-access-review-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAccessReviewWriteModelPath)
  });
}

function checkApiWorkerUserAccessControlWriteModelBoundary(
  apiWorkerSource,
  userAccessControlWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/userAccessControlWriteModel",
    "createUserAccessControlWriteModel",
    "updateUserRolesInPostgres",
    "deprovisionEnterpriseUserInPostgres",
    "updateRolePermissionsInPostgres",
    "revokeEnterpriseSessionInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createUserAccessControlWriteModel",
    "const rolePermissionForUpdateSql",
    "const userRoleAccountForUpdateSql",
    "const userRolesForUpdateSql",
    "const userDeprovisionTargetForUpdateSql",
    "const userDeprovisionTeacherAffectedAssignmentsSql",
    "const userDeprovisionStudentAffectedAssignmentsSql",
    "const userDeprovisionActiveSessionsForUpdateSql",
    "const enterpriseSessionRevokeSql",
    "function userRoleAccountText",
    "function workerUserRoleAccountFromRow",
    "user_deprovision_self_blocked",
    "user_already_deprovisioned",
    "role_permissions_locked",
    "session_not_revocable"
  ];
  const forbiddenWorkerFragments = [
    "async function updateUserRolesInPostgres(",
    "async function deprovisionEnterpriseUserInPostgres(",
    "async function updateRolePermissionsInPostgres(",
    "async function revokeEnterpriseSessionInPostgres(",
    "function rolePermissionPayloadError(",
    "function requiredRolePermissionText(",
    "function rolePermissionRole(",
    "function rolePermissionPermissions(",
    "async function rolePermissionFromOperationalRow(",
    "function applyWorkerRolePermissionsUpdate(",
    "function workerRolePermissionRecordWrite(",
    "function rolePermissionsAuditMetadata(",
    "function userRoleAccountText(",
    "function userRoleAccountType(",
    "function workerUserRoleAccountFromRow(",
    "function workerUserRoleAccountResponse(",
    "function userRolesAuditMetadata(",
    "function userDeprovisionError(",
    "function userDeprovisionTargetFromRow(",
    "function assertUserDeprovisionTargetAllowed(",
    "function assignmentIdsFromRows(",
    "async function deprovisionNotificationRecord(",
    "function userDeprovisionMetadataPatch(",
    "function assertUserDeprovisionPersisted(",
    "function deprovisionedAuditMetadata(",
    "function deprovisionedSessionAuditMetadata(",
    "const rolePermissionForUpdateSql =",
    "const userRoleAccountForUpdateSql =",
    "const userRolesForUpdateSql =",
    "const userDeprovisionTargetForUpdateSql =",
    "const userDeprovisionTeacherAffectedAssignmentsSql =",
    "const userDeprovisionStudentAffectedAssignmentsSql =",
    "const userDeprovisionActiveSessionsForUpdateSql =",
    "const enterpriseSessionRevokeSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !userAccessControlWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-user-access-control-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-user-access-control-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerUserAccessControlWriteModelPath)
  });
}

function checkApiWorkerSessionPolicyExceptionWriteModelBoundary(
  apiWorkerSource,
  sessionPolicyExceptionWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/sessionPolicyExceptionWriteModel",
    "createSessionPolicyExceptionWriteModel",
    "createSessionPolicyExceptionApprovalInPostgres",
    "updateSessionPolicyExceptionStatusInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createSessionPolicyExceptionWriteModel",
    "const sessionPolicyExceptionActiveApprovalForUpdateSql",
    "const sessionPolicyExceptionApprovalForStatusForUpdateSql",
    "function sessionPolicyExceptionDueHours",
    "function sessionPolicyExceptionTtlHours",
    "function sessionPolicyExceptionApprovalPayloadError",
    "async function sessionPolicyExceptionApprovalFromOperationalRow",
    "async function buildWorkerSessionPolicyExceptionApprovalArtifacts",
    "function buildWorkerSessionPolicyExceptionStatusArtifacts",
    "session_policy_exception_session_not_active",
    "session_policy_exception_approval_exists",
    "session_policy_exception_approval_already_reviewed",
    "session_policy_exception_approval_not_found"
  ];
  const forbiddenWorkerFragments = [
    "async function createSessionPolicyExceptionApprovalInPostgres(",
    "async function updateSessionPolicyExceptionStatusInPostgres(",
    "function sessionPolicyExceptionDueHours(",
    "function sessionPolicyExceptionTtlHours(",
    "function sessionPolicyExceptionPriority(",
    "function sessionPolicyExceptionSeverity(",
    "function sessionPolicyExceptionApprovalPayloadError(",
    "function sessionPolicyExceptionApprovalString(",
    "function sessionPolicyExceptionApprovalBoolean(",
    "function sessionPolicyExceptionApprovalRiskLevel(",
    "function sessionPolicyExceptionApprovalStatusValue(",
    "function sessionPolicyExceptionApprovalBoundedInteger(",
    "async function sessionPolicyExceptionApprovalFromOperationalRow(",
    "async function buildWorkerSessionPolicyExceptionApprovalArtifacts(",
    "function buildWorkerSessionPolicyExceptionStatusArtifacts(",
    "const sessionPolicyExceptionActiveApprovalForUpdateSql =",
    "const sessionPolicyExceptionApprovalForStatusForUpdateSql =",
    "const sessionPolicyExceptionApprovalStatuses ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !sessionPolicyExceptionWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-session-policy-exception-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-session-policy-exception-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerSessionPolicyExceptionWriteModelPath)
  });
}

function checkApiWorkerSessionPolicyExceptionPrimitivesBoundary(
  apiWorkerSource,
  sessionPolicyExceptionWriteModelSource,
  sessionPolicyExceptionPrimitivesSource,
  sessionPolicyExceptionPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/sessionPolicyExceptionPrimitives",
    "sessionPolicyExceptionApprovalInputFromRequest",
    "sessionPolicyExceptionStatusInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type SessionPolicyExceptionApprovalStatus =",
    "type SessionPolicyExceptionStatusInput =",
    "async function sessionPolicyExceptionApprovalInputFromRequest(",
    "async function sessionPolicyExceptionStatusInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { SessionPolicyExceptionApprovalStatus } from \"./sessionPolicyExceptionPrimitives\"",
    "export type { SessionPolicyExceptionApprovalStatus } from \"./sessionPolicyExceptionPrimitives\""
  ];
  const forbiddenWriteModelFragments = [
    "export type SessionPolicyExceptionApprovalStatus ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type SessionPolicyExceptionApprovalStatus =",
    "export type SessionPolicyExceptionApprovalInput =",
    "export type SessionPolicyExceptionStatusInput =",
    "export async function sessionPolicyExceptionApprovalInputFromRequest(",
    "export async function sessionPolicyExceptionStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "keys.some((key) => key !== \"reviewerNote\")",
    "parsed.status !== \"approved\" && parsed.status !== \"rejected\"",
    "reviewerNote.length > 500",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker session policy exception primitives",
    "accepts absent or blank approval bodies and normalizes reviewer notes",
    "rejects invalid approval fields and reviewer notes",
    "requires an approved or rejected status and normalizes its reviewer note",
    "rejects missing, pending, or structurally invalid status input",
    "enforces the shared request envelope and JSON parsing limits"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !sessionPolicyExceptionWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    sessionPolicyExceptionWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !sessionPolicyExceptionPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !sessionPolicyExceptionPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-session-policy-exception-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-session-policy-exception-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerSessionPolicyExceptionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerSessionPolicyExceptionPrimitivesTestPath)
  });
}

function checkApiWorkerDemoSessionPrimitivesBoundary(
  apiWorkerSource,
  demoSessionPrimitivesSource,
  demoSessionPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/demoSessionPrimitives",
    "inputFromRequest: createDemoSessionInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerDemoSessionInput =",
    "const workerDemoSessionSafeTextPattern =",
    "async function createDemoSessionInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerDemoSessionInput =",
    "const workerDemoSessionSafeTextPattern =",
    "export async function createDemoSessionInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"deviceName\" && key !== \"userId\"",
    "userId.length > 160",
    "workerPathParamPattern.test(userId)",
    "deviceName.length > 120",
    "workerDemoSessionSafeTextPattern.test(deviceName)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker demo-session primitives",
    "normalizes a valid user and managed device name",
    "rejects missing fields, unknown keys, and non-object bodies",
    "enforces the user identifier format and length",
    "enforces bounded control-character-free device names",
    "rejects malformed, oversized, or non-JSON request envelopes"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !demoSessionPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !demoSessionPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-demo-session-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-demo-session-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerDemoSessionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerDemoSessionPrimitivesTestPath)
  });
}

function checkApiWorkerSsoGovernanceWriteModelBoundary(apiWorkerSource, ssoGovernanceWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/ssoGovernanceWriteModel",
    "createSsoGovernanceWriteModel",
    "upsertSsoClaimMappingInPostgres",
    "hardenSsoReadinessInPostgres",
    "evaluateSsoClaimsInPostgres",
    "updateSsoConfigurationInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createSsoGovernanceWriteModel",
    "const ssoConfigurationUpdateSql",
    "const ssoClaimsTenantSettingsForUpdateSql",
    "function buildWorkerSsoClaimMapping",
    "function workerSsoReadinessMappingFromSeed",
    "function workerSsoHardeningMappingId",
    "sso_claim_mapping_write_model_rollback_failed",
    "sso_hardening_write_model_rollback_failed",
    "sso_claims_evaluation_write_model_rollback_failed",
    "sso_configuration_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function upsertSsoClaimMappingInPostgres(",
    "async function hardenSsoReadinessInPostgres(",
    "async function evaluateSsoClaimsInPostgres(",
    "async function updateSsoConfigurationInPostgres(",
    "function buildWorkerSsoClaimMapping(",
    "function workerSsoClaimMappingRecordWrite(",
    "function ssoClaimMappingUpsertedAuditMetadata(",
    "function workerSsoHardeningMappingId(",
    "function workerSsoReadinessMappingFromSeed(",
    "function workerSsoReadinessRowsFromMappings(",
    "function ssoHardeningUpdatedAuditMetadata(",
    "function ssoClaimMappingHardeningAuditMetadata(",
    "function ssoConfigurationUpdatedAuditMetadata(",
    "function workerSsoClaimMappingExternalKey(",
    "const ssoConfigurationUpdateSql =",
    "const ssoClaimsTenantSettingsForUpdateSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !ssoGovernanceWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-sso-governance-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-sso-governance-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerSsoGovernanceWriteModelPath)
  });
}

function checkApiWorkerTemplateWriteModelBoundary(apiWorkerSource, templateWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/templateWriteModel",
    "createTemplateWriteModel",
    "publishTemplateFromApprovalInPostgres",
    "updateTemplateGovernanceInPostgres",
    "recordTemplateUseInPostgres",
    "createTemplateVersionInPostgres",
    "rollbackTemplateVersionInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createTemplateWriteModel",
    "const templatePublishDuplicateApprovalForUpdateSql",
    "const templatePublishOpenPolicyViolationsSql",
    "const templatePublishOrganizationUnitSql",
    "const templatePublishDefaultDistrictOrganizationUnitSql",
    "const templatePublishInsertSql",
    "const templateGovernanceTemplateUpdateSql",
    "const templateGovernanceOrganizationUnitSql",
    "const templateGovernanceDefaultOrganizationUnitSql",
    "const templateVersionTemplateUpdateSql",
    "function templatePublishPayloadError",
    "function templateGovernancePayloadError",
    "function templateVersionPayloadError",
    "template_publish_write_model_rollback_failed",
    "template_governance_write_model_rollback_failed",
    "template_use_write_model_rollback_failed",
    "template_version_write_model_rollback_failed",
    "template_rollback_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function publishTemplateFromApprovalInPostgres(",
    "async function updateTemplateGovernanceInPostgres(",
    "async function recordTemplateUseInPostgres(",
    "async function createTemplateVersionInPostgres(",
    "async function rollbackTemplateVersionInPostgres(",
    "function templatePublishPayloadError(",
    "function approvedTemplatePublishResource(",
    "async function readTemplatePublishOrganizationUnit(",
    "function workerPublishedTemplateFromApproval(",
    "function buildWorkerTemplatePublishPolicyDecision(",
    "function templatePublishGovernance(",
    "function templatePublishAuditMetadata(",
    "function templateGovernancePayloadError(",
    "function templateGovernanceStoredTemplate(",
    "async function readTemplateGovernanceOrganizationUnit(",
    "async function resolveTemplateGovernanceOrganizationUnit(",
    "function templateGovernanceAuditMetadata(",
    "function templateUsePayloadError(",
    "function assertTemplateUsableByAuthority(",
    "function templateUseStoredTemplate(",
    "function templateUseAuditMetadata(",
    "function templateVersionPayloadError(",
    "function assertTemplateVersionCreatableByAuthority(",
    "function templateVersionPreviousSnapshot(",
    "function workerTemplateVersionApproval(",
    "function workerTemplateVersionReviewArtifacts(",
    "function workerTemplateVersionCreationArtifacts(",
    "function templateVersionAuditPayloads(",
    "function workerTemplateVersionRollbackTarget(",
    "function workerTemplateVersionRollbackArtifacts(",
    "function templateVersionRollbackAuditMetadata(",
    "const templatePublishDuplicateApprovalForUpdateSql =",
    "const templatePublishOpenPolicyViolationsSql =",
    "const templatePublishOrganizationUnitSql =",
    "const templatePublishDefaultDistrictOrganizationUnitSql =",
    "const templatePublishInsertSql =",
    "const templateGovernanceTemplateUpdateSql =",
    "const templateGovernanceOrganizationUnitSql =",
    "const templateGovernanceDefaultOrganizationUnitSql =",
    "const templateVersionTemplateUpdateSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !templateWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-template-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-template-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerTemplateWriteModelPath)
  });
}

function checkApiWorkerAssignmentWriteModelBoundary(apiWorkerSource, assignmentWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/assignmentWriteModel",
    "createAssignmentWriteModel",
    "createAssignmentInPostgres",
    "createTemplateAssignmentInPostgres",
    "upsertAssignmentRubricInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createAssignmentWriteModel",
    "const templateAssignmentCurriculumStandardsSql",
    "const assignmentRubricAssignmentForUpdateSql",
    "const assignmentRubricUpdateSql",
    "const templateAssignmentInsertSql",
    "async function createAssignmentInPostgres(",
    "async function createTemplateAssignmentInPostgres(",
    "async function upsertAssignmentRubricInPostgres(",
    "function templateAssignmentPayloadError",
    "function assignmentCreationPayloadError",
    "function assignmentRubricPayloadError",
    "function templateAssignmentApprovalStatus(",
    "function templateAssignmentStandardIds(",
    "function assertTemplateAssignableByAuthority(",
    "function assertTemplateAssignmentClassroomScope(",
    "function templateAssignmentPipelineWarnings(",
    "function copyWorkerTemplateResourceToAssignment(",
    "function copyWorkerTemplateRubricToAssignment(",
    "function workerHasTenantWideAssignmentRubricRole(",
    "function assignmentRubricFromInput(",
    "function assignmentRubricUpdatedSettings(",
    "function assertAssignmentRubricActorScope(",
    "function assignmentRubricAuditMetadata(",
    "function buildWorkerTemplateAssignmentPolicyDecision(",
    "function assertAssignmentCreationClassroomScope(",
    "function assertAssignmentCreationApprovalMatches(",
    "function buildWorkerAssignmentCreationPolicyDecision(",
    "function buildWorkerAssignmentCreation(",
    "function buildWorkerTemplateAssignment(",
    "function workerTemplateAssignmentStoredTemplate(",
    "function templateAssignmentAuditPayloads(",
    "assignment_creation_write_model_rollback_failed",
    "template_assignment_write_model_rollback_failed",
    "assignment_rubric_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function createAssignmentInPostgres(",
    "async function createTemplateAssignmentInPostgres(",
    "async function upsertAssignmentRubricInPostgres(",
    "function templateAssignmentApprovalStatus(",
    "function templateAssignmentStandardIds(",
    "function assertTemplateAssignableByAuthority(",
    "function assertTemplateAssignmentClassroomScope(",
    "function templateAssignmentPipelineWarnings(",
    "function copyWorkerTemplateResourceToAssignment(",
    "function copyWorkerTemplateRubricToAssignment(",
    "function workerHasTenantWideAssignmentRubricRole(",
    "function assignmentRubricFromInput(",
    "function assignmentRubricUpdatedSettings(",
    "function assertAssignmentRubricActorScope(",
    "function assignmentRubricAuditMetadata(",
    "function buildWorkerTemplateAssignmentPolicyDecision(",
    "function assertAssignmentCreationClassroomScope(",
    "function assertAssignmentCreationApprovalMatches(",
    "function buildWorkerAssignmentCreationPolicyDecision(",
    "function buildWorkerAssignmentCreation(",
    "function buildWorkerTemplateAssignment(",
    "function workerTemplateAssignmentStoredTemplate(",
    "function templateAssignmentAuditPayloads(",
    "const templateAssignmentCurriculumStandardsSql =",
    "const assignmentRubricAssignmentForUpdateSql =",
    "const assignmentRubricUpdateSql =",
    "const templateAssignmentInsertSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !assignmentWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAssignmentWriteModelPath)
  });
}

function checkApiWorkerSubmissionWriteModelBoundary(apiWorkerSource, submissionWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/submissionWriteModel",
    "createSubmissionWriteModel",
    "createAssignmentSubmissionInPostgres",
    "reviewAssignmentSubmissionInPostgres",
    "updateAssignmentDeliveryInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createSubmissionWriteModel",
    "const studentSubmissionStatuses",
    "const assignmentSubmissionStudentForUpdateSql",
    "const assignmentSubmissionInsertSql",
    "const assignmentSubmissionSummarySql",
    "const assignmentSubmissionAssignmentUpdateSql",
    "const assignmentSubmissionReviewForUpdateSql",
    "const assignmentSubmissionReviewUpdateSql",
    "async function createAssignmentSubmissionInPostgres(",
    "async function reviewAssignmentSubmissionInPostgres(",
    "async function updateAssignmentDeliveryInPostgres(",
    "function assignmentSubmissionPayloadError",
    "function assignmentDeliveryPayloadError",
    "function assignmentSubmissionHasTenantWideRole(",
    "function assignmentSubmissionStudentFromRow(",
    "function assertAssignmentSubmissionScope(",
    "function assertAssignmentOpenForSubmission(",
    "function buildAssignmentSubmissionPolicyDecision(",
    "function assignmentSubmissionMaxScore(",
    "function assignmentSubmissionFromRow(",
    "function assignmentSubmissionSummaryFromRow(",
    "function assignmentSubmissionUpdatedSettings(",
    "function assignmentSubmissionReviewSubmissionRow(",
    "function assertAssignmentSubmissionReviewScope(",
    "function assignmentSubmissionReviewRubricCriteria(",
    "function assignmentSubmissionReviewScoreFromRequest(",
    "function assignmentSubmissionReviewFeedback(",
    "assignment_submission_write_model_rollback_failed",
    "assignment_submission_review_write_model_rollback_failed",
    "assignment_delivery_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function createAssignmentSubmissionInPostgres(",
    "async function reviewAssignmentSubmissionInPostgres(",
    "async function updateAssignmentDeliveryInPostgres(",
    "function assignmentSubmissionHasTenantWideRole(",
    "function assignmentSubmissionStudentFromRow(",
    "function assertAssignmentSubmissionScope(",
    "function assertAssignmentOpenForSubmission(",
    "function buildAssignmentSubmissionPolicyDecision(",
    "function assignmentSubmissionMaxScore(",
    "function assignmentSubmissionFromRow(",
    "function assignmentSubmissionSummaryFromRow(",
    "function assignmentSubmissionUpdatedSettings(",
    "function assignmentSubmissionReviewSubmissionRow(",
    "function assertAssignmentSubmissionReviewScope(",
    "function assignmentSubmissionReviewRubricCriteria(",
    "function assignmentSubmissionReviewScoreFromRequest(",
    "function assignmentSubmissionReviewFeedback(",
    "const studentSubmissionStatuses =",
    "const assignmentSubmissionStudentForUpdateSql =",
    "const assignmentSubmissionInsertSql =",
    "const assignmentSubmissionSummarySql =",
    "const assignmentSubmissionAssignmentUpdateSql =",
    "const assignmentSubmissionReviewForUpdateSql =",
    "const assignmentSubmissionReviewUpdateSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !submissionWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-submission-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-submission-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerSubmissionWriteModelPath)
  });
}

function checkApiWorkerLmsSyncWriteModelBoundary(apiWorkerSource, lmsSyncWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/lmsSyncWriteModel",
    "createLmsSyncWriteModel",
    "syncAssignmentToLmsInPostgres",
    "retryLmsSyncRunInPostgres",
    "hardenLmsReadinessInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createLmsSyncWriteModel",
    "const lmsSyncRunForRetryForUpdateSql",
    "async function syncAssignmentToLmsInPostgres(",
    "async function retryLmsSyncRunInPostgres(",
    "async function hardenLmsReadinessInPostgres(",
    "function assignmentLmsSyncPayloadError",
    "assignment_lms_sync_write_model_rollback_failed",
    "lms_sync_retry_write_model_rollback_failed",
    "lms_readiness_hardening_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function syncAssignmentToLmsInPostgres(",
    "async function retryLmsSyncRunInPostgres(",
    "async function hardenLmsReadinessInPostgres(",
    "const lmsSyncRunForRetryForUpdateSql =",
    "const assignmentLmsSyncRequestedIntegrationSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !lmsSyncWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-lms-sync-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-lms-sync-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerLmsSyncWriteModelPath)
  });
}

function checkApiWorkerLmsSyncRetryPrimitivesBoundary(
  apiWorkerSource,
  lmsSyncWriteModelSource,
  lmsSyncRetryPrimitivesSource,
  lmsSyncRetryPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/lmsSyncRetryPrimitives",
    "inputFromRequest: lmsSyncRetryInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerLmsSyncRetryInput =",
    "async function lmsSyncRetryInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerLmsSyncRetryInput } from \"./lmsSyncRetryPrimitives\"",
    "export type { WorkerLmsSyncRetryInput } from \"./lmsSyncRetryPrimitives\""
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerLmsSyncRetryInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerLmsSyncRetryInput =",
    "export async function lmsSyncRetryInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"integrationId\"",
    "nonEmptyString(parsed.integrationId)",
    "workerPathParamPattern.test(integrationId)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker LMS sync retry primitives",
    "accepts omitted integration selection",
    "normalizes a path-safe integration identifier",
    "rejects explicitly blank, null, or path-unsafe integration identifiers",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and request body bounds"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !lmsSyncWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    lmsSyncWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !lmsSyncRetryPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !lmsSyncRetryPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-lms-sync-retry-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-lms-sync-retry-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerLmsSyncRetryPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLmsSyncRetryPrimitivesTestPath)
  });
}

function checkApiWorkerApprovalsWriteModelBoundary(apiWorkerSource, approvalsWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/approvalsWriteModel",
    "createApprovalsWriteModel",
    "createApprovalSubmissionInPostgres",
    "updateApprovalStatusInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createApprovalsWriteModel",
    "const approvalReviewTasksForUpdateSql",
    "async function createApprovalSubmissionInPostgres(",
    "async function updateApprovalStatusInPostgres(",
    "async function approvalSubmissionRequiresApprovalBeforeSharing(",
    "function buildWorkerApprovalSubmissionPolicyDecision(",
    "function approvalSubmissionOrganizationScope(",
    "function approvalSubmissionReviewTaskAuditMetadata(",
    "function approvalSubmissionSubmittedAuditMetadata(",
    "function approvalSubmissionPolicyAuditMetadata(",
    "function approvalSubmissionGovernance(",
    "function approvalSubmissionSafetyReviewFlags(",
    "function buildWorkerApprovalSubmissionArtifacts(",
    "function approvalSubmissionError",
    "function approvalStatusError",
    "approval_submission_write_model_rollback_failed",
    "approval_status_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function createApprovalSubmissionInPostgres(",
    "async function updateApprovalStatusInPostgres(",
    "async function approvalSubmissionRequiresApprovalBeforeSharing(",
    "function buildWorkerApprovalSubmissionPolicyDecision(",
    "function approvalSubmissionOrganizationScope(",
    "function approvalSubmissionReviewTaskAuditMetadata(",
    "function approvalSubmissionSubmittedAuditMetadata(",
    "function approvalSubmissionPolicyAuditMetadata(",
    "function approvalSubmissionGovernance(",
    "function approvalSubmissionSafetyReviewFlags(",
    "function buildWorkerApprovalSubmissionArtifacts(",
    "const approvalReviewTasksForUpdateSql =",
    "function approvalSubmissionError("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !approvalsWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-approvals-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-approvals-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerApprovalsWriteModelPath)
  });
}

function checkApiWorkerCurriculumWriteModelBoundary(apiWorkerSource, curriculumWriteModelSource) {
  const requiredWorkerFragments = [
    "./api-worker/curriculumWriteModel",
    "createCurriculumWriteModel",
    "createCurriculumStandardInPostgres",
    "updateCurriculumStandardInPostgres"
  ];
  const requiredModuleFragments = [
    "export function createCurriculumWriteModel",
    "const curriculumStandardForUpdateSql",
    "const curriculumStandardDuplicateCodeForUpdateSql",
    "async function createCurriculumStandardInPostgres(",
    "async function updateCurriculumStandardInPostgres(",
    "function applyWorkerCurriculumStandardUpdate(",
    "async function createWorkerCurriculumStandard(",
    "function workerCurriculumStandardRecordWrite(",
    "function curriculumStandardAuditMetadata(",
    "curriculum_standard_create_write_model_rollback_failed",
    "curriculum_standard_write_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function createCurriculumStandardInPostgres(",
    "async function updateCurriculumStandardInPostgres(",
    "function applyWorkerCurriculumStandardUpdate(",
    "async function createWorkerCurriculumStandard(",
    "function workerCurriculumStandardRecordWrite(",
    "function curriculumStandardAuditMetadata(",
    "const curriculumStandardForUpdateSql =",
    "const curriculumStandardDuplicateCodeForUpdateSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !curriculumWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-curriculum-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-curriculum-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerCurriculumWriteModelPath)
  });
}

function checkApiWorkerRosterOperationsWriteModelBoundary(
  apiWorkerSource,
  rosterOperationsWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/rosterOperationsWriteModel",
    "createRosterOperationsWriteModel",
    "runRosterImportInPostgres",
    "runRosterSyncJobInPostgres",
    "updateAdminNotificationStatusInPostgres",
    "updateImplementationChecklistItemInPostgres",
    "updateRosterImportIssueStatusInPostgres",
    "upsertRosterSyncJobInPostgres"
  ];
  const requiredModuleFragments = [
    "const rosterImportIssueForStatusForUpdateSql =",
    "const rosterImportRunForIdempotencyForUpdateSql =",
    "const rosterSyncJobForUpdateSql =",
    "const rosterSyncJobRunOrganizationUnitsSql =",
    "const rosterSyncJobRunStaffSql =",
    "const rosterSyncJobRunClassroomsSql =",
    "const rosterSyncJobRunStudentsSql =",
    "const rosterSyncJobRunActiveAssignmentsSql =",
    "const adminNotificationForStatusForUpdateSql =",
    "const implementationChecklistItemForStatusForUpdateSql =",
    "function rosterImportIssueInvalidPayload(",
    "function rosterImportIssueStatus(",
    "function rosterImportIssueRowType(",
    "function rosterImportIssueLevel(",
    "function requiredRosterImportIssueText(",
    "function optionalRosterImportIssueText(",
    "function rosterImportIssueTimestamp(",
    "function rosterImportIssueRowIndex(",
    "function rosterImportIssueDetailFromPayload(",
    "async function rosterImportIssueFromOperationalRow(",
    "function applyWorkerRosterImportIssueStatusUpdate(",
    "function workerRosterImportIssueRecordWrite(",
    "function rosterImportIssueAuditMetadata(",
    "function rosterImportRunInvalidPayload(",
    "function storedRosterImportSource(",
    "function storedRosterImportMode(",
    "function storedRosterImportStatus(",
    "function storedRosterImportSummary(",
    "function storedRosterImportIssues(",
    "function assertStoredRosterImportRunLifecycle(",
    "async function rosterImportRunFromOperationalRow(",
    "function rosterSyncJobInvalidPayload(",
    "function requiredRosterSyncJobText(",
    "function optionalRosterSyncJobTimestamp(",
    "function storedRosterSyncSource(",
    "function storedRosterSyncMode(",
    "function storedRosterSyncFrequency(",
    "function storedRosterSyncJobStatus(",
    "function storedRosterSyncRunStatus(",
    "function storedRosterSyncPayload(",
    "async function rosterSyncJobFromOperationalRow(",
    "async function generatedWorkerRosterSyncJobExternalKey(",
    "async function buildWorkerRosterSyncJob(",
    "function workerRosterSyncJobRecordWrite(",
    "function rosterSyncJobAuditMetadata(",
    "function workerRosterAuthorityText(",
    "function workerRosterOptionalAuthorityText(",
    "function workerRosterOrganizationUnitFromRow(",
    "function workerRosterCurrentTeacherFromRow(",
    "function workerRosterCurrentClassroomFromRow(",
    "function workerRosterCurrentStudentFromRow(",
    "function workerRosterImportIssue(",
    "function workerRosterNormalizeStaffRoles(",
    "function workerRosterNameKey(",
    "function workerRosterDefaultOrganizationUnit(",
    "function resolveWorkerRosterOrganizationUnit(",
    "async function workerRosterImportPayloadHash(",
    "async function workerRosterDirectImportPayloadHash(",
    "function workerRosterPayloadHashMatches(",
    "async function generatedWorkerRosterImportRunExternalKey(",
    "async function generatedWorkerRosterSyncRunExternalKey(",
    "async function generatedWorkerRosterIssueExternalKey(",
    "async function generatedWorkerRosterEntityExternalKey(",
    "function workerRosterSyncJobAfterRun(",
    "function workerRosterImportRunRecordWrite(",
    "function workerRosterSyncRunRecordWrite(",
    "function workerRosterImportAuditMetadata(",
    "function workerRosterSyncRunAuditMetadata(",
    "function workerRosterNotificationForImportRun(",
    "async function workerRosterIssueQueueItems(",
    "function assertWorkerRosterCapacity(",
    "async function workerRosterDirectImportJob(",
    "async function prepareWorkerRosterSyncJobRun(",
    "function applyWorkerAdminNotificationStatusUpdate(",
    "function adminNotificationAuditMetadata(",
    "async function updateRosterImportIssueStatusInPostgres(",
    "async function upsertRosterSyncJobInPostgres(",
    "async function runRosterSyncJobInPostgres(",
    "async function writeWorkerRosterImportedEntities(",
    "async function runRosterImportInPostgres(",
    "async function updateAdminNotificationStatusInPostgres(",
    "async function updateImplementationChecklistItemInPostgres("
  ];
  const forbiddenWorkerFragments = [
    "const rosterImportIssueForStatusForUpdateSql =",
    "const rosterImportRunForIdempotencyForUpdateSql =",
    "const rosterSyncJobForUpdateSql =",
    "const rosterSyncJobRunOrganizationUnitsSql =",
    "const rosterSyncJobRunStaffSql =",
    "const rosterSyncJobRunClassroomsSql =",
    "const rosterSyncJobRunStudentsSql =",
    "const rosterSyncJobRunActiveAssignmentsSql =",
    "const adminNotificationForStatusForUpdateSql =",
    "const implementationChecklistItemForStatusForUpdateSql =",
    "function rosterImportIssueInvalidPayload(",
    "function rosterImportIssueStatus(",
    "function rosterImportIssueRowType(",
    "function rosterImportIssueLevel(",
    "function requiredRosterImportIssueText(",
    "function optionalRosterImportIssueText(",
    "function rosterImportIssueTimestamp(",
    "function rosterImportIssueRowIndex(",
    "function rosterImportIssueDetailFromPayload(",
    "async function rosterImportIssueFromOperationalRow(",
    "function applyWorkerRosterImportIssueStatusUpdate(",
    "function workerRosterImportIssueRecordWrite(",
    "function rosterImportIssueAuditMetadata(",
    "function rosterImportRunInvalidPayload(",
    "function storedRosterImportSource(",
    "function storedRosterImportMode(",
    "function storedRosterImportStatus(",
    "function storedRosterImportSummary(",
    "function storedRosterImportIssues(",
    "function assertStoredRosterImportRunLifecycle(",
    "async function rosterImportRunFromOperationalRow(",
    "function rosterSyncJobInvalidPayload(",
    "function requiredRosterSyncJobText(",
    "function optionalRosterSyncJobTimestamp(",
    "function storedRosterSyncSource(",
    "function storedRosterSyncMode(",
    "function storedRosterSyncFrequency(",
    "function storedRosterSyncJobStatus(",
    "function storedRosterSyncRunStatus(",
    "function storedRosterSyncPayload(",
    "async function rosterSyncJobFromOperationalRow(",
    "async function generatedWorkerRosterSyncJobExternalKey(",
    "async function buildWorkerRosterSyncJob(",
    "function workerRosterSyncJobRecordWrite(",
    "function rosterSyncJobAuditMetadata(",
    "function workerRosterAuthorityText(",
    "function workerRosterOptionalAuthorityText(",
    "function workerRosterOrganizationUnitFromRow(",
    "function workerRosterCurrentTeacherFromRow(",
    "function workerRosterCurrentClassroomFromRow(",
    "function workerRosterCurrentStudentFromRow(",
    "function workerRosterImportIssue(",
    "function workerRosterNormalizeStaffRoles(",
    "function workerRosterNameKey(",
    "function workerRosterDefaultOrganizationUnit(",
    "function resolveWorkerRosterOrganizationUnit(",
    "async function workerRosterImportPayloadHash(",
    "async function workerRosterDirectImportPayloadHash(",
    "function workerRosterPayloadHashMatches(",
    "async function generatedWorkerRosterImportRunExternalKey(",
    "async function generatedWorkerRosterSyncRunExternalKey(",
    "async function generatedWorkerRosterIssueExternalKey(",
    "async function generatedWorkerRosterEntityExternalKey(",
    "function workerRosterSyncJobAfterRun(",
    "function workerRosterImportRunRecordWrite(",
    "function workerRosterSyncRunRecordWrite(",
    "function workerRosterImportAuditMetadata(",
    "function workerRosterSyncRunAuditMetadata(",
    "function workerRosterNotificationForImportRun(",
    "async function workerRosterIssueQueueItems(",
    "function assertWorkerRosterCapacity(",
    "async function workerRosterDirectImportJob(",
    "async function prepareWorkerRosterSyncJobRun(",
    "function applyWorkerAdminNotificationStatusUpdate(",
    "function adminNotificationAuditMetadata(",
    "async function updateRosterImportIssueStatusInPostgres(",
    "async function upsertRosterSyncJobInPostgres(",
    "async function runRosterSyncJobInPostgres(",
    "async function writeWorkerRosterImportedEntities(",
    "async function runRosterImportInPostgres(",
    "async function updateAdminNotificationStatusInPostgres(",
    "async function updateImplementationChecklistItemInPostgres("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !rosterOperationsWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-roster-operations-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-roster-operations-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerRosterOperationsWriteModelPath)
  });
}

function checkApiWorkerRosterImportIssuePrimitivesBoundary(
  apiWorkerSource,
  rosterOperationsWriteModelSource,
  rosterImportIssuePrimitivesSource,
  rosterImportIssuePrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/rosterImportIssuePrimitives",
    "statusInputFromRequest: rosterImportIssueStatusInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerRosterImportIssueStatus =",
    "type WorkerRosterImportIssueStatusInput =",
    "const rosterImportIssueWritableStatuses =",
    "async function rosterImportIssueStatusInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "from \"./rosterImportIssuePrimitives\"",
    "export type {",
    "WorkerRosterImportIssueStatus,",
    "WorkerRosterImportIssueStatusInput"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerRosterImportIssueStatus =",
    "export type WorkerRosterImportIssueStatusInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerRosterImportIssueStatus =",
    "export type WorkerRosterImportIssueStatusInput =",
    "const rosterImportIssueWritableStatuses =",
    "\"resolved\"",
    "\"ignored\"",
    "export async function rosterImportIssueStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\" && key !== \"resolutionNote\"",
    "resolutionNote.trim().length > 500",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker roster import issue primitives",
    "accepts writable statuses and normalizes resolution notes",
    "rejects open, missing, and unsupported statuses",
    "rejects invalid resolution notes",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and request body bounds"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !rosterOperationsWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    rosterOperationsWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !rosterImportIssuePrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !rosterImportIssuePrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-roster-import-issue-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-roster-import-issue-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerRosterImportIssuePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerRosterImportIssuePrimitivesTestPath)
  });
}

function checkApiWorkerImplementationChecklistPrimitivesBoundary(
  apiWorkerSource,
  rosterOperationsWriteModelSource,
  launchReadinessWriteModelSource,
  implementationChecklistPrimitivesSource,
  implementationChecklistPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/implementationChecklistPrimitives",
    "implementationStepStatuses,",
    "statusInputFromRequest: implementationChecklistStatusInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerImplementationStepStatus =",
    "type WorkerImplementationChecklistStatusInput =",
    "const implementationStepStatuses =",
    "async function implementationChecklistStatusInputFromRequest("
  ];
  const requiredRosterWriteModelFragments = [
    "import type {\n  WorkerImplementationChecklistStatusInput,\n  WorkerImplementationStepStatus\n} from \"./implementationChecklistPrimitives\";",
    "export type {\n  WorkerImplementationChecklistStatusInput,\n  WorkerImplementationStepStatus\n} from \"./implementationChecklistPrimitives\";"
  ];
  const forbiddenRosterWriteModelFragments = [
    "export type WorkerImplementationStepStatus =",
    "export type WorkerImplementationChecklistStatusInput ="
  ];
  const requiredLaunchWriteModelFragments = [
    "import type { WorkerImplementationStepStatus } from \"./implementationChecklistPrimitives\";"
  ];
  const forbiddenLaunchWriteModelFragments = [
    "type WorkerImplementationStepStatus ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerImplementationStepStatus =",
    "export type WorkerImplementationChecklistStatusInput =",
    "export const implementationStepStatuses: ReadonlySet<WorkerImplementationStepStatus>",
    "export async function implementationChecklistStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\" && key !== \"blockerNote\"",
    "blockerNote.trim().length > 500",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker implementation checklist primitives",
    "owns the complete implementation step status vocabulary",
    "accepts the %s status",
    "normalizes blocker notes and omits blank notes",
    "accepts blocker notes at the 500-character boundary",
    "rejects missing and unsupported statuses",
    "rejects invalid blocker notes",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingRosterWriteModelFragments = requiredRosterWriteModelFragments.filter(
    (fragment) => !rosterOperationsWriteModelSource.includes(fragment)
  );
  const unsafeRosterWriteModelFragments = forbiddenRosterWriteModelFragments.filter((fragment) =>
    rosterOperationsWriteModelSource.includes(fragment)
  );
  const missingLaunchWriteModelFragments = requiredLaunchWriteModelFragments.filter(
    (fragment) => !launchReadinessWriteModelSource.includes(fragment)
  );
  const unsafeLaunchWriteModelFragments = forbiddenLaunchWriteModelFragments.filter((fragment) =>
    launchReadinessWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !implementationChecklistPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !implementationChecklistPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingRosterWriteModelFragments.length ||
    unsafeRosterWriteModelFragments.length ||
    missingLaunchWriteModelFragments.length ||
    unsafeLaunchWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-implementation-checklist-primitives-boundary", {
      missingLaunchWriteModelFragments,
      missingPrimitivesFragments,
      missingRosterWriteModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeLaunchWriteModelFragments,
      unsafeRosterWriteModelFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-implementation-checklist-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerImplementationChecklistPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerImplementationChecklistPrimitivesTestPath)
  });
}

function checkApiWorkerAdminNotificationPrimitivesBoundary(
  apiWorkerSource,
  rosterOperationsWriteModelSource,
  customerComplianceWriteModelSource,
  incidentWriteModelSource,
  templateWriteModelSource,
  riskRemediationWriteModelSource,
  adminNotificationPrimitivesSource,
  adminNotificationPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/adminNotificationPrimitives",
    "adminNotificationStatuses,",
    "statusInputFromRequest: adminNotificationStatusInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerAdminNotificationStatus =",
    "type WorkerAdminNotificationStatusInput =",
    "const adminNotificationStatuses =",
    "const adminNotificationWritableStatuses =",
    "async function adminNotificationStatusInputFromRequest("
  ];
  const requiredRosterWriteModelFragments = [
    "import type {\n  WorkerAdminNotificationStatus,\n  WorkerAdminNotificationStatusInput\n} from \"./adminNotificationPrimitives\";",
    "export type {\n  WorkerAdminNotificationStatus,\n  WorkerAdminNotificationStatusInput\n} from \"./adminNotificationPrimitives\";"
  ];
  const forbiddenRosterWriteModelFragments = [
    "export type WorkerAdminNotificationStatus =",
    "export type WorkerAdminNotificationStatusInput ="
  ];
  const requiredLocalTypeImport =
    "import type { WorkerAdminNotificationStatus } from \"./adminNotificationPrimitives\";";
  const localTypeModelSources = [
    ["customerComplianceWriteModel", customerComplianceWriteModelSource],
    ["incidentWriteModel", incidentWriteModelSource],
    ["riskRemediationWriteModel", riskRemediationWriteModelSource]
  ];
  const missingLocalTypeImports = localTypeModelSources
    .filter(([, source]) => !source.includes(requiredLocalTypeImport))
    .map(([name]) => name);
  const unsafeLocalTypeDefinitions = localTypeModelSources
    .filter(([, source]) => source.includes("type WorkerAdminNotificationStatus ="))
    .map(([name]) => name);
  const requiredTemplateWriteModelFragments = [
    requiredLocalTypeImport,
    "export type { WorkerAdminNotificationStatus } from \"./adminNotificationPrimitives\";"
  ];
  const forbiddenTemplateWriteModelFragments = [
    "export type WorkerAdminNotificationStatus ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAdminNotificationStatus =",
    "export type WorkerAdminNotificationStatusInput =",
    "export const adminNotificationStatuses: ReadonlySet<WorkerAdminNotificationStatus>",
    "export const adminNotificationWritableStatuses: ReadonlySet<",
    "export async function adminNotificationStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\"",
    "adminNotificationWritableStatuses.has(",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker admin notification primitives",
    "owns the complete and writable notification status vocabularies",
    "accepts the writable %s status",
    "rejects unread, missing, unsupported, and null statuses",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingRosterWriteModelFragments = requiredRosterWriteModelFragments.filter(
    (fragment) => !rosterOperationsWriteModelSource.includes(fragment)
  );
  const unsafeRosterWriteModelFragments = forbiddenRosterWriteModelFragments.filter((fragment) =>
    rosterOperationsWriteModelSource.includes(fragment)
  );
  const missingTemplateWriteModelFragments = requiredTemplateWriteModelFragments.filter(
    (fragment) => !templateWriteModelSource.includes(fragment)
  );
  const unsafeTemplateWriteModelFragments = forbiddenTemplateWriteModelFragments.filter(
    (fragment) => templateWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !adminNotificationPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !adminNotificationPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingRosterWriteModelFragments.length ||
    unsafeRosterWriteModelFragments.length ||
    missingLocalTypeImports.length ||
    unsafeLocalTypeDefinitions.length ||
    missingTemplateWriteModelFragments.length ||
    unsafeTemplateWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-admin-notification-primitives-boundary", {
      missingLocalTypeImports,
      missingPrimitivesFragments,
      missingRosterWriteModelFragments,
      missingTemplateWriteModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeLocalTypeDefinitions,
      unsafeRosterWriteModelFragments,
      unsafeTemplateWriteModelFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-admin-notification-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAdminNotificationPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAdminNotificationPrimitivesTestPath)
  });
}

function checkApiWorkerDataSubjectRequestPrimitivesBoundary(
  apiWorkerSource,
  dataGovernanceWriteModelSource,
  dataSubjectRequestPrimitivesSource,
  dataSubjectRequestPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/dataSubjectRequestPrimitives",
    "dataSubjectRequestStatuses,",
    "inputFromRequest: dataSubjectRequestStatusInputFromRequest",
    "allowed: ReadonlySet<T>"
  ];
  const forbiddenWorkerFragments = [
    "type DataSubjectRequestStatus =",
    "type WorkerDataSubjectRequestStatusInput =",
    "const dataSubjectRequestStatuses =",
    "async function dataSubjectRequestStatusInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import {\n  dataSubjectRequestStatuses,\n  type DataSubjectRequestStatus,\n  type WorkerDataSubjectRequestStatusInput\n} from \"./dataSubjectRequestPrimitives\";",
    "export type {\n  DataSubjectRequestStatus,\n  WorkerDataSubjectRequestStatusInput\n} from \"./dataSubjectRequestPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type DataSubjectRequestStatus =",
    "export type WorkerDataSubjectRequestStatusInput =",
    "const dataSubjectRequestStatuses ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type DataSubjectRequestStatus =",
    "export type WorkerDataSubjectRequestStatusInput =",
    "export const dataSubjectRequestStatuses: ReadonlySet<DataSubjectRequestStatus>",
    "export async function dataSubjectRequestStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\"",
    "dataSubjectRequestStatuses.has(parsed.status as DataSubjectRequestStatus)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker data subject request primitives",
    "owns the complete data subject request status vocabulary",
    "accepts the %s status",
    "rejects missing, unsupported, and null statuses",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !dataGovernanceWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    dataGovernanceWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !dataSubjectRequestPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !dataSubjectRequestPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-data-subject-request-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-data-subject-request-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerDataSubjectRequestPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerDataSubjectRequestPrimitivesTestPath)
  });
}

function checkApiWorkerDataGovernanceHardeningPrimitivesBoundary(
  apiWorkerSource,
  dataGovernanceWriteModelSource,
  dataGovernanceHardeningPrimitivesSource,
  dataGovernanceHardeningPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/dataGovernanceHardeningPrimitives",
    "inputFromRequest: dataGovernanceHardeningInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerDataGovernanceHardeningInput =",
    "async function dataGovernanceHardeningInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerDataGovernanceHardeningInput } from \"./dataGovernanceHardeningPrimitives\";",
    "export type { WorkerDataGovernanceHardeningInput } from \"./dataGovernanceHardeningPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerDataGovernanceHardeningInput ="
  ];
  const requiredPrimitivesFragments = [
    "./aiOutboxEventPrimitives",
    "./dataSubjectRequestPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerDataGovernanceHardeningInput =",
    "export async function dataGovernanceHardeningInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"subjectRequestStatus\"",
    "assertNoOutboxSecretFields(",
    "parsed.subjectRequestStatus !== \"fulfilled\"",
    "parsed.subjectRequestStatus !== \"rejected\"",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker data governance hardening primitives",
    "accepts fulfilled and rejected subject request statuses",
    "rejects missing, null, and unsupported statuses",
    "rejects malformed structures, unknown keys, and secret-bearing payloads",
    "webhookSecret: \"raw-secret\"",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 2048 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !dataGovernanceWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    dataGovernanceWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !dataGovernanceHardeningPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !dataGovernanceHardeningPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-data-governance-hardening-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-data-governance-hardening-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerDataGovernanceHardeningPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerDataGovernanceHardeningPrimitivesTestPath)
  });
}

function checkApiWorkerDataRetentionPrimitivesBoundary(
  apiWorkerSource,
  dataGovernanceWriteModelSource,
  dataRetentionPrimitivesSource,
  dataRetentionPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/dataRetentionPrimitives",
    "inputFromRequest: dataRetentionRunInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type DataRetentionMode =",
    "type WorkerDataRetentionRunInput =",
    "const dataRetentionModes =",
    "async function dataRetentionRunInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type {\n  DataRetentionMode,\n  WorkerDataRetentionRunInput\n} from \"./dataRetentionPrimitives\";",
    "export type {\n  DataRetentionMode,\n  WorkerDataRetentionRunInput\n} from \"./dataRetentionPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type DataRetentionMode =",
    "export type WorkerDataRetentionRunInput ="
  ];
  const requiredPrimitivesFragments = [
    "./aiOutboxEventPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type DataRetentionMode = \"dry_run\" | \"apply\";",
    "export type WorkerDataRetentionRunInput =",
    "export const dataRetentionModes: ReadonlySet<DataRetentionMode>",
    "export async function dataRetentionRunInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"mode\"",
    "assertNoOutboxSecretFields(",
    "dataRetentionModes.has(parsed.mode as DataRetentionMode)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker data retention primitives",
    "owns the complete data retention mode vocabulary",
    "accepts dry-run and apply modes",
    "rejects missing, null, and unsupported modes",
    "rejects malformed structures, unknown keys, and secret-bearing payloads",
    "webhookSecret: \"raw-secret\"",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 2048 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !dataGovernanceWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    dataGovernanceWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !dataRetentionPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !dataRetentionPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-data-retention-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-data-retention-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerDataRetentionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerDataRetentionPrimitivesTestPath)
  });
}

function checkApiWorkerIdpDirectoryEventPrimitivesBoundary(
  apiWorkerSource,
  idpDirectoryWriteModelSource,
  idpDirectoryEventPrimitivesSource,
  idpDirectoryEventPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/idpDirectoryEventPrimitives",
    "inputFromEventIdParam: retryIdpDirectoryEventInputFromEventIdParam"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerRetryIdpDirectoryEventInput =",
    "function retryIdpDirectoryEventInputFromRequest(",
    "function retryIdpDirectoryEventInputFromEventIdParam("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerRetryIdpDirectoryEventInput } from \"./idpDirectoryEventPrimitives\";",
    "export type { WorkerRetryIdpDirectoryEventInput } from \"./idpDirectoryEventPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerRetryIdpDirectoryEventInput ="
  ];
  const requiredPrimitivesFragments = [
    "workerPathParamPattern",
    "./workerErrors",
    "export type WorkerRetryIdpDirectoryEventInput =",
    "export function retryIdpDirectoryEventInputFromEventIdParam(",
    "const eventId = eventIdParam.trim()",
    "!workerPathParamPattern.test(eventId)",
    "!eventId.startsWith(\"idp_event_\")",
    "new WorkerAuthorizationError(400, \"invalid_path_parameter\")"
  ];
  const requiredTestFragments = [
    "Worker IdP directory event primitives",
    "normalizes a valid retry event identifier",
    "accepts identifiers at the 160-character path boundary",
    "rejects identifiers outside the IdP event namespace",
    "rejects empty, malformed, and oversized path parameters"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !idpDirectoryWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    idpDirectoryWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !idpDirectoryEventPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !idpDirectoryEventPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-idp-directory-event-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-idp-directory-event-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerIdpDirectoryEventPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerIdpDirectoryEventPrimitivesTestPath)
  });
}

function checkApiWorkerWorkspaceModePrimitivesBoundary(
  apiWorkerSource,
  tenantSettingsWriteModelSource,
  workspaceModePrimitivesSource,
  workspaceModePrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/workspaceModePrimitives",
    "inputFromRequest: workspaceModeInputFromRequest",
    "optionalWorkspaceModeFromValue: optionalWorkerWorkspaceModeFromValue",
    "workspaceModeFromValue: workerWorkspaceModeFromValue"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerWorkspaceMode =",
    "type WorkerWorkspaceModeInput =",
    "const workerWorkspaceModes =",
    "function workerWorkspaceModeFromValue(",
    "function optionalWorkerWorkspaceModeFromValue(",
    "async function workspaceModeInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type {\n  WorkerWorkspaceMode,\n  WorkerWorkspaceModeInput\n} from \"./workspaceModePrimitives\";",
    "export type {\n  WorkerWorkspaceMode,\n  WorkerWorkspaceModeInput\n} from \"./workspaceModePrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerWorkspaceMode =",
    "export type WorkerWorkspaceModeInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerWorkspaceMode =",
    "export type WorkerWorkspaceModeInput =",
    "export const workerWorkspaceModes: ReadonlySet<WorkerWorkspaceMode>",
    "export function workerWorkspaceModeFromValue(",
    "export function optionalWorkerWorkspaceModeFromValue(",
    "export async function workspaceModeInputFromRequest(",
    "Number(contentLength) > 1024",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 1024",
    "keys.length !== 1 || !keys.includes(\"mode\")",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker workspace mode primitives",
    "owns the complete workspace mode vocabulary",
    "normalizes the %s workspace mode",
    "rejects non-string, blank, and unsupported workspace modes",
    "preserves optional nullish mode semantics",
    "parses and normalizes a workspace mode body",
    "rejects malformed structures and non-exact keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 1024 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !tenantSettingsWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    tenantSettingsWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !workspaceModePrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !workspaceModePrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-workspace-mode-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-workspace-mode-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerWorkspaceModePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerWorkspaceModePrimitivesTestPath)
  });
}

function checkApiWorkerLaunchInputPrimitivesBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  launchInputPrimitivesSource,
  launchInputPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/launchInputPrimitives",
    "inputFromRequest: policyReadinessHardeningInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerPolicyReadinessHardeningInput =",
    "function launchWorkOrderUpdateSafeText(",
    "function launchInputSafeText(",
    "async function policyReadinessHardeningInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerPolicyReadinessHardeningInput } from \"./launchInputPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "type WorkerPolicyReadinessHardeningInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerPolicyReadinessHardeningInput =",
    "export function launchInputSafeText(",
    "/[\\u0000-\\u001F\\u007F]/.test(trimmed)",
    "export async function policyReadinessHardeningInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "Object.keys(parsed).some((key) => key !== \"note\")",
    "launchInputSafeText(parsed.note, 500)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker launch input primitives",
    "normalizes optional launch text",
    "rejects non-string, oversized, and control-character text",
    "accepts text at the configured maximum",
    "accepts absent, blank, and normalized policy notes",
    "rejects malformed structures, unknown keys, and invalid notes",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const launchInputSafeTextReferenceCount =
    apiWorkerSource.match(/launchInputSafeText/g)?.length ?? 0;
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !launchReadinessWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    launchReadinessWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !launchInputPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !launchInputPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length ||
    launchInputSafeTextReferenceCount !== 9
  ) {
    return failed("cloudflare-api-worker-launch-input-primitives-boundary", {
      launchInputSafeTextReferenceCount,
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-launch-input-primitives-boundary", {
    helperConsumers: launchInputSafeTextReferenceCount - 1,
    module: path.relative(rootDir, apiWorkerLaunchInputPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLaunchInputPrimitivesTestPath)
  });
}

function checkApiWorkerLaunchApprovalWorkOrdersPrimitivesBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  launchApprovalWorkOrdersPrimitivesSource,
  launchApprovalWorkOrdersPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/launchApprovalWorkOrdersPrimitives",
    "inputFromRequest: launchApprovalWorkOrdersInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerLaunchApprovalWorkOrdersInput =",
    "async function launchApprovalWorkOrdersInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerLaunchApprovalWorkOrdersInput } from \"./launchApprovalWorkOrdersPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "type WorkerLaunchApprovalWorkOrdersInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./launchInputPrimitives",
    "./workerErrors",
    "export type WorkerLaunchApprovalWorkOrdersInput =",
    "export async function launchApprovalWorkOrdersInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "Object.keys(parsed).some((key) => key !== \"note\")",
    "launchInputSafeText(parsed.note, 500)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker launch approval work-order primitives",
    "accepts absent, null, blank, and normalized notes",
    "accepts a note at the 500-character boundary",
    "rejects non-string, oversized, and control-character notes",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !launchReadinessWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    launchReadinessWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !launchApprovalWorkOrdersPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !launchApprovalWorkOrdersPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-approval-work-orders-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-launch-approval-work-orders-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerLaunchApprovalWorkOrdersPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLaunchApprovalWorkOrdersPrimitivesTestPath)
  });
}

function checkApiWorkerTenantLaunchActivationPrimitivesBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  tenantLaunchActivationPrimitivesSource,
  tenantLaunchActivationPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/tenantLaunchActivationPrimitives",
    "inputFromRequest: tenantLaunchActivationInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerTenantLaunchActivationInput =",
    "async function tenantLaunchActivationInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerTenantLaunchActivationInput } from \"./tenantLaunchActivationPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "type WorkerTenantLaunchActivationInput ="
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerTenantLaunchActivationInput =",
    "export async function tenantLaunchActivationInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "Object.keys(parsed).some((key) => key !== \"acknowledgeWarnings\")",
    "typeof parsed.acknowledgeWarnings !== \"boolean\"",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker tenant launch activation primitives",
    "accepts absent and explicit warning acknowledgement values",
    "rejects non-boolean warning acknowledgement values",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 2048 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !launchReadinessWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    launchReadinessWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !tenantLaunchActivationPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !tenantLaunchActivationPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-tenant-launch-activation-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-tenant-launch-activation-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerTenantLaunchActivationPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerTenantLaunchActivationPrimitivesTestPath)
  });
}

function checkApiWorkerTenantLaunchSignOffPrimitivesBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  tenantLaunchSignOffPrimitivesSource,
  tenantLaunchSignOffPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/tenantLaunchSignOffPrimitives",
    "type WorkerTenantLaunchSignOffInput",
    "inputFromRequest: tenantLaunchSignOffInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerTenantLaunchSignOffInput =",
    "async function tenantLaunchSignOffInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "import type { WorkerTenantLaunchSignOffInput } from \"./tenantLaunchSignOffPrimitives\";"
  ];
  const forbiddenWriteModelFragments = [
    "type WorkerTenantLaunchSignOffInput ="
  ];
  const requiredPrimitivesFragments = [
    "./launchInputPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerTenantLaunchSignOffInput =",
    "export async function tenantLaunchSignOffInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"acknowledgeWarnings\"",
    "key !== \"acknowledgeCriticalRisks\"",
    "key !== \"note\"",
    "typeof parsed.acknowledgeWarnings !== \"boolean\"",
    "typeof parsed.acknowledgeCriticalRisks !== \"boolean\"",
    "launchInputSafeText(parsed.note, 800)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker tenant launch sign-off primitives",
    "accepts required warning acknowledgement values",
    "normalizes optional critical-risk acknowledgement and notes",
    "rejects missing or invalid acknowledgement values",
    "enforces note length and control-character safety",
    "rejects malformed structures and unknown keys",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 2048 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !launchReadinessWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    launchReadinessWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !tenantLaunchSignOffPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !tenantLaunchSignOffPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-tenant-launch-sign-off-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-tenant-launch-sign-off-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerTenantLaunchSignOffPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerTenantLaunchSignOffPrimitivesTestPath)
  });
}

function checkApiWorkerIdpDirectoryWriteModelBoundary(
  apiWorkerSource,
  idpDirectoryWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/idpDirectoryWriteModel",
    "createIdpDirectoryWriteModel",
    "hardenIdpDirectoryReadinessInPostgres",
    "runIdpDirectoryEventRetryInPostgres",
    "runIdpDirectorySyncInPostgres",
    "runIdpDirectorySyncJobInPostgres",
    "runIdpDirectoryWebhookInPostgres",
    "upsertIdpDirectorySyncJobInPostgres"
  ];
  const requiredModuleFragments = [
    "const idpDirectorySyncJobForUpdateSql =",
    "const idpDirectoryEventForUpdateSql =",
    "const idpDirectorySyncRunForUpdateSql =",
    "const idpDirectoryWebhookEventByReplayKeyForUpdateSql =",
    "const idpDirectoryWebhookSecretForUpdateSql =",
    "const idpDirectoryWebhookSecretUpsertSql =",
    "const idpDirectoryHardeningStaffForUpdateSql =",
    "const idpDirectorySyncStaffForUpdateSql =",
    "const idpDirectorySyncActiveSessionsForUpdateSql =",
    "const idpDirectorySyncStaffUpsertSql =",
    "function workerIdpDirectoryAdapterFromProviderName(",
    "function workerIdpDirectorySyncJobStatus(",
    "function assertNoIdpDirectoryJobSecretPayloadFields(",
    "async function workerIdpDirectorySyncJobFromOperationalRow(",
    "function workerIdpDirectoryEventStatus(",
    "function workerIdpDirectoryEventTrigger(",
    "function workerIdpDirectoryEventInteger(",
    "function assertWorkerIdpDirectoryTimestampOrder(",
    "async function workerIdpDirectoryEventFromOperationalRow(",
    "function workerIdpDirectorySyncRunPayloadError(",
    "function workerIdpDirectorySyncRunStatus(",
    "function workerIdpDirectorySyncRunSummary(",
    "async function workerIdpDirectorySyncRunFromOperationalRow(",
    "function workerIdpDirectoryWebhookPayload(",
    "async function upsertWorkerIdpDirectoryWebhookSecret(",
    "async function readWorkerIdpDirectoryWebhookSecret(",
    "function snapshotLikeIdpDirectoryUsers(",
    "async function workerIdpDirectorySyncJobIdForCreate(",
    "function ensureWorkerIdpDirectorySyncJobInput(",
    "async function buildWorkerIdpDirectorySyncJob(",
    "function workerIdpDirectorySyncJobRecordWrite(",
    "function workerIdpDirectorySyncJobAuditMetadata(",
    "async function workerIdpDirectoryEventPayloadHash(",
    "function workerIdpDirectoryEventId(",
    "function normalizeWorkerIdpDirectoryEventUsers(",
    "async function buildWorkerIdpDirectoryEvent(",
    "function workerIdpDirectoryEventRecordWrite(",
    "function workerIdpDirectoryEventQueuedAuditMetadata(",
    "function workerIdpDirectoryEventRetriedAuditMetadata(",
    "function markWorkerIdpDirectoryEventProcessing(",
    "function nextWorkerIdpDirectoryRetryAt(",
    "function finalizeWorkerIdpDirectoryEvent(",
    "function workerIdpDirectorySyncJobStatusAfterRun(",
    "function workerIdpDirectorySyncJobAfterRun(",
    "function workerIdpDirectoryStaffRowEmail(",
    "function workerIdpDirectoryHardeningUsers(",
    "function workerIdpDirectorySyncRunId(",
    "function buildWorkerIdpDirectorySyncRun(",
    "function workerIdpDirectorySyncRunRecordWrite(",
    "function workerIdpDirectorySyncRunAuditMetadata(",
    "function workerIdpDirectoryStaffStatus(",
    "function workerIdpDirectoryStaffAccountFromRow(",
    "function workerIdpDirectoryClaimsFromUser(",
    "function sameWorkerRoleSet(",
    "function workerIdpDirectoryIssue(",
    "async function resolveWorkerIdpDirectoryOrganizationUnit(",
    "async function prepareWorkerIdpDirectorySync(",
    "function buildWorkerPreparedIdpDirectorySyncRun(",
    "async function idpDirectorySyncGeneratedExternalKey(",
    "function idpDirectorySyncUserMetadata(",
    "function idpDirectorySyncRunAuditMetadata(",
    "async function applyWorkerPreparedIdpDirectorySync(",
    "async function runWorkerIdpDirectorySyncInTransaction(",
    "async function runIdpDirectorySyncInPostgres(",
    "async function upsertIdpDirectorySyncJobInPostgres(",
    "async function runIdpDirectorySyncJobInPostgres(",
    "function workerIdpDirectoryWebhookAuthority(",
    "async function runIdpDirectoryWebhookInPostgres(",
    "async function runIdpDirectoryEventRetryInPostgres(",
    "async function hardenIdpDirectoryReadinessInPostgres("
  ];
  const forbiddenWorkerFragments = requiredModuleFragments;
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !idpDirectoryWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-idp-directory-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-idp-directory-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerIdpDirectoryWriteModelPath)
  });
}

function checkApiWorkerDataGovernanceWriteModelBoundary(
  apiWorkerSource,
  dataGovernanceWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/dataGovernanceWriteModel",
    "createDataGovernanceWriteModel",
    "createDataExportInPostgres",
    "createDataRetentionRunInPostgres",
    "createDataSubjectRequestInPostgres",
    "createReportExportInPostgres",
    "hardenDataGovernanceReadinessInPostgres",
    "updateDataSubjectRequestStatusInPostgres"
  ];
  const requiredModuleFragments = [
    "const dataSubjectRequestForStatusForUpdateSql =",
    "const dataSubjectRequestsForHardeningForUpdateSql =",
    "const dataSubjectRequestCreateStudentForUpdateSql =",
    "const dataExportStudentForScopeSql =",
    "const dataExportOrganizationUnitForScopeSql =",
    "const dataExportStudentsRecordCountSql =",
    "const dataExportResourcesRecordCountSql =",
    "const dataExportAuditRecordCountSql =",
    "const dataExportTenantRecordCountSql =",
    "const dataRetentionTenantPolicyForUpdateSql =",
    "const dataRetentionSummarySql =",
    "const dataRetentionPolicyViolationSoftDeleteSql =",
    "const dataRetentionExpiredSessionDeleteSql =",
    "const dataRetentionExpiredInvitationSoftDeleteSql =",
    "function generatedWorkerDataExportExternalKey(",
    "function workerDataExportRecordCount(",
    "function emptyWorkerDataRetentionSummary(",
    "function generatedWorkerDataRetentionRunExternalKey(",
    "function workerDataRetentionSummaryFromRow(",
    "async function readWorkerDataRetentionSummary(",
    "async function workerDataRetentionRemovedCount(",
    "async function applyWorkerDataRetentionCleanup(",
    "function buildWorkerDataRetentionRun(",
    "function workerDataRetentionRunRecordWrite(",
    "function dataRetentionRunAuditMetadata(",
    "async function assertWorkerDataExportScopeReferences(",
    "async function readWorkerDataExportRecordCount(",
    "function buildWorkerDataExport(",
    "function workerDataExportRecordWrite(",
    "function dataExportCompletedAuditMetadata(",
    "function dataExportRequestedAuditMetadata(",
    "function dataSubjectRequestInvalidPayload(",
    "function isTerminalDataSubjectRequestStatus(",
    "function dataSubjectRequestStatus(",
    "function dataSubjectRequestType(",
    "function requiredDataSubjectRequestText(",
    "function optionalDataSubjectRequestText(",
    "function requiredDataSubjectRequestTimestamp(",
    "function optionalDataSubjectRequestTimestamp(",
    "async function dataSubjectRequestFromOperationalRow(",
    "function applyWorkerDataSubjectRequestStatusUpdate(",
    "function workerDataSubjectRequestRecordWrite(",
    "function dataSubjectRequestAuditMetadata(",
    "function generatedWorkerDataSubjectRequestExternalKey(",
    "function dataSubjectRequestStudentFromRow(",
    "function buildWorkerDataSubjectRequest(",
    "function dataSubjectRequestCreatedAuditMetadata(",
    "async function createDataRetentionRunInPostgres(",
    "async function createDataExportInPostgres(",
    "async function createReportExportInPostgres(",
    "async function createDataSubjectRequestInPostgres(",
    "async function updateDataSubjectRequestStatusInPostgres(",
    "async function hardenDataGovernanceReadinessInPostgres(",
    "readReportExportMetrics",
    "reportExportPeriod",
    "generatedReportExportExternalKey"
  ];
  const forbiddenWorkerFragments = requiredModuleFragments.filter(
    (fragment) =>
      ![
        "readReportExportMetrics",
        "reportExportPeriod",
        "generatedReportExportExternalKey"
      ].includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !dataGovernanceWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-data-governance-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-data-governance-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerDataGovernanceWriteModelPath)
  });
}

function checkApiWorkerTenantSettingsWriteModelBoundary(
  apiWorkerSource,
  tenantSettingsWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/tenantSettingsWriteModel",
    "createTenantSettingsWriteModel",
    "createOrganizationUnitInPostgres",
    "updateLaunchOperationsPolicyInPostgres",
    "updateOrganizationUnitInPostgres",
    "updateSchoolBrandingInPostgres",
    "updateTenantExportPolicyInPostgres",
    "updateTenantPlanInPostgres",
    "updateTenantSecurityPolicyInPostgres",
    "updateWorkspaceModeInPostgres"
  ];
  const exclusiveModuleFragments = [
    "const launchOperationsPolicyUpdateSql =",
    "const schoolBrandingUpdateSql =",
    "const workspaceModeUserForUpdateSql =",
    "const workspaceModeUserUpdateSql =",
    "const tenantExportPolicyUpdateSql =",
    "const organizationUnitParentSql =",
    "const organizationUnitDefaultParentSql =",
    "const organizationUnitAdminUserCountSql =",
    "const organizationUnitUsageSql =",
    "const organizationUnitUpdateSql =",
    "const organizationUnitDuplicateExternalKeySql =",
    "const organizationUnitInsertSql =",
    "function organizationUnitSettingsInteger(",
    "function organizationUnitRowStringList(",
    "function organizationUnitRowDomain(",
    "function organizationUnitParentFromRow(",
    "function organizationUnitUsageFromRow(",
    "function assertOrganizationUnitCapacity(",
    "function organizationUnitMutationFromRow(",
    "function launchOperationsPolicyUpdatedAuditMetadata(",
    "function schoolBrandingUpdatedAuditMetadata(",
    "function tenantExportPolicyUpdatedAuditMetadata(",
    "function tenantSecurityPolicyLegalHoldChanged(",
    "function buildTenantSecurityPolicyForUpdate(",
    "function workspaceModeUpdatedAuditMetadata(",
    "function organizationUnitUpdatedAuditMetadata(",
    "function organizationUnitCreatedAuditMetadata(",
    "function workerOrganizationUnitExternalKey(",
    "async function resolveOrganizationUnitParent(",
    "async function assertOrganizationUnitAdminUsers(",
    "async function updateTenantPlanInPostgres(",
    "async function createOrganizationUnitInPostgres(",
    "async function updateOrganizationUnitInPostgres(",
    "async function updateTenantSecurityPolicyInPostgres(",
    "async function updateSchoolBrandingInPostgres(",
    "async function updateWorkspaceModeInPostgres(",
    "async function updateTenantExportPolicyInPostgres(",
    "async function updateLaunchOperationsPolicyInPostgres("
  ];
  const sharedDependencyFragments = [
    "tenantPlanForUpdateSql",
    "tenantPlanUsageSql",
    "tenantPlanUpdateSql",
    "tenantPlanFromRow",
    "tenantPlanUsageFromRow",
    "tenantPlanUpdatedAuditMetadata",
    "tenantSecurityPolicyForUpdateSql",
    "tenantSecurityPolicyUpdateSql",
    "tenantSecurityPolicyFromRow",
    "tenantSecurityPolicyUpdatedAuditMetadata",
    "workerOrganizationUnitForUpdateSql",
    "launchOperationsPolicyFromRow",
    "schoolBrandingFromRow",
    "tenantExportPolicyFromRow",
    "workspaceModeFromValue",
    "optionalWorkspaceModeFromValue"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !tenantSettingsWriteModelSource.includes(fragment));
  const unsafeWorkerFragments = exclusiveModuleFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-tenant-settings-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-tenant-settings-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerTenantSettingsWriteModelPath)
  });
}

function checkApiWorkerLaunchWorkOrderWriteModelBoundary(
  apiWorkerSource,
  launchWorkOrderWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/launchWorkOrderWriteModel",
    "createLaunchWorkOrderWriteModel",
    "reviewLaunchWorkOrderSlaInPostgres",
    "runLaunchSlaMonitorInPostgres",
    "updateLaunchWorkOrderInPostgres"
  ];
  const exclusiveModuleFragments = [
    "export function createLaunchWorkOrderWriteModel",
    "function launchWorkOrderSlaStateForReview(",
    "function hasLaunchWorkOrderSlaEventForDueAt(",
    "function launchWorkOrderSlaReviewId(",
    "function launchWorkOrderSlaNotificationForReview(",
    "function applyWorkerLaunchWorkOrderSlaReview(",
    "function launchWorkOrderSlaReviewChanged(",
    "function launchWorkOrderSlaReviewAuditMetadata(",
    "function launchSlaMonitorRecommendedActions(",
    "function launchSlaMonitorWorkOrderIds(",
    "function buildWorkerLaunchSlaMonitorDigest(",
    "function workerLaunchSlaMonitorDigestRecordWrite(",
    "function launchSlaMonitorRunAuditMetadata(",
    "function launchWorkOrderScopeIdsForUnit(",
    "function launchWorkOrderEscalationNotificationForUpdate(",
    "async function resolveLaunchWorkOrderTargetOwner(",
    "async function updateLaunchWorkOrderInPostgres(",
    "async function reviewLaunchWorkOrderSlaInPostgres(",
    "async function runLaunchSlaMonitorInPostgres(",
    "launch_work_order_update_write_model_rollback_failed",
    "launch_work_order_sla_review_write_model_rollback_failed",
    "launch_sla_monitor_write_model_rollback_failed"
  ];
  const sharedDependencyFragments = [
    "tenantExternalKeyToUuid",
    "launchWorkOrderForUpdateSql",
    "launchWorkOrderSlaReviewForUpdateSql",
    "launchWorkOrderOrganizationUnitsSql",
    "launchOperationsPolicyReadModelSql",
    "launchWorkOrderTargetOwnerForUpdateSql",
    "policyViolationForStatusForUpdateSql",
    "launchWorkOrderFromRow",
    "launchWorkOrderRowFromQueryRow",
    "launchOperationsPolicyFromRow",
    "buildLaunchWorkOrderQueueSummary",
    "applyLaunchWorkOrderUpdate",
    "isLaunchWorkOrderVisibleToAuthority",
    "canManageAllLaunchWorkOrdersForAuthority",
    "appendAuditLogEntry",
    "upsertOperationalRecord"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !launchWorkOrderWriteModelSource.includes(fragment));
  const unsafeWorkerFragments = exclusiveModuleFragments
    .filter((fragment) => fragment !== "export function createLaunchWorkOrderWriteModel")
    .filter((fragment) => apiWorkerSource.includes(fragment));

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-work-order-write-model-boundary", {
      missingModuleFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-launch-work-order-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerLaunchWorkOrderWriteModelPath)
  });
}

function checkApiWorkerCustomerComplianceWriteModelBoundary(
  apiWorkerSource,
  customerComplianceWriteModelSource,
  customerComplianceWriteModelTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/customerComplianceWriteModel",
    "createCustomerComplianceWriteModel",
    "reviewTenantHealthInPostgres",
    "updateCustomerSuccessMilestoneInPostgres",
    "updateCompliancePolicyRuleInPostgres",
    "updatePolicyViolationStatusInPostgres",
    "createPolicyViolationWorkOrdersInPostgres"
  ];
  const exclusiveModuleFragments = [
    "export function createCustomerComplianceWriteModel",
    "function compliancePolicyRuleRecordWrite(",
    "function compliancePolicyRuleUpdatedAuditMetadata(",
    "async function assertCompliancePolicyOrganizationUnitScope(",
    "async function reviewTenantHealthInPostgres(",
    "async function updateCustomerSuccessMilestoneInPostgres(",
    "async function updateCompliancePolicyRuleInPostgres(",
    "async function updatePolicyViolationStatusInPostgres(",
    "async function createPolicyViolationWorkOrdersInPostgres(",
    "tenant_health_review_write_model_rollback_failed",
    "customer_success_milestone_write_model_rollback_failed",
    "compliance_policy_write_model_rollback_failed",
    "policy_violation_status_write_model_rollback_failed",
    "policy_violation_work_order_write_model_rollback_failed"
  ];
  const sharedDependencyFragments = [
    "tenantExternalKeyToUuid",
    "requiredSessionProof",
    "authorizeWorkerSessionForRoute",
    "tenantHealthForUpdateSql",
    "tenantHealthFromRowForUpdate",
    "tenantHealthRecordWrite",
    "workerTenantHealthReviewNotification",
    "customerSuccessPlanForUpdateSql",
    "customerSuccessPlanFromRowForUpdate",
    "customerSuccessMilestoneRecordWrite",
    "customerSuccessMilestoneUpdatedAuditMetadata",
    "compliancePolicyRuleForUpdateSql",
    "compliancePolicyOrganizationUnitCountSql",
    "compliancePolicyRuleFromRow",
    "findCompliancePolicyRollbackVersion",
    "applyCompliancePolicyRuleLifecycleUpdate",
    "policyViolationForStatusForUpdateSql",
    "policyViolationFromRow",
    "policyViolationRecordWrite",
    "policyViolationStatusAuditAction",
    "policyViolationStatusAuditMetadata",
    "policyViolationsForWorkOrdersForUpdateSql",
    "selectWorkerPolicyViolationsForWorkOrders",
    "buildWorkerPolicyViolationWorkOrder",
    "workerPolicyViolationWorkOrderNotification",
    "buildLaunchWorkOrderQueueSummary",
    "appendAuditLogEntry",
    "upsertOperationalRecord"
  ];
  const requiredTestFragments = [
    "createCustomerComplianceWriteModel",
    "tenant_health_not_found",
    "customer_success_plan_not_found",
    "compliance_policy_rule_not_found",
    "policy_violation_not_found",
    "policy_violation_work_order_scope_denied",
    "SELECT set_config('app.tenant_id', $1, true)",
    "BEGIN",
    "ROLLBACK",
    "COMMIT"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !customerComplianceWriteModelSource.includes(fragment));
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !customerComplianceWriteModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = exclusiveModuleFragments
    .filter((fragment) => fragment !== "export function createCustomerComplianceWriteModel")
    .filter((fragment) => apiWorkerSource.includes(fragment));

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-customer-compliance-write-model-boundary", {
      missingModuleFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-customer-compliance-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerCustomerComplianceWriteModelPath),
    test: path.relative(rootDir, apiWorkerCustomerComplianceWriteModelTestPath)
  });
}

function checkApiWorkerIncidentWriteModelBoundary(
  apiWorkerSource,
  incidentWriteModelSource,
  incidentWriteModelTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/incidentWriteModel",
    "createIncidentWriteModel",
    "createEnterpriseIncidentInPostgres",
    "updateEnterpriseIncidentInPostgres"
  ];
  const exclusiveModuleFragments = [
    "export function createIncidentWriteModel",
    "async function createEnterpriseIncidentInPostgres(",
    "async function updateEnterpriseIncidentInPostgres(",
    "incident_create_write_model_rollback_failed",
    "incident_update_write_model_rollback_failed",
    "enterprise_incident_not_found",
    "enterprise_incident_scope_denied"
  ];
  const sharedDependencyFragments = [
    "requiredSessionProof",
    "tenantExternalKeyToUuid",
    "authorizeWorkerSessionForRoute",
    "resolveWorkerEnterpriseIncidentTargetOwner",
    "buildWorkerIncidentCreateArtifacts",
    "workerAdminNotificationRecordWrite",
    "workerIncidentWorkOrderOrganizationUnit",
    "workerOrganizationUnitFromRow",
    "workerIncidentWorkOrder",
    "resolveLaunchWorkOrderOrganizationUnitUuid",
    "workerLaunchWorkOrderRecordWrite",
    "workerEnterpriseIncidentRecordWrite",
    "incidentQueueReadModelSql",
    "incidentForUpdateSql",
    "launchWorkOrderForUpdateSql",
    "appendAuditLogEntry",
    "upsertOperationalRecord",
    "assertOperationalRecordPayloadDigest",
    "applyWorkerEnterpriseIncidentUpdate",
    "buildEnterpriseIncidentQueueSummary"
  ];
  const requiredTestFragments = [
    "createIncidentWriteModel",
    "enterprise_incident_not_found",
    "enterprise_incident_scope_denied",
    "incident.work_order.created",
    "SELECT set_config('app.tenant_id', $1, true)",
    "BEGIN",
    "ROLLBACK",
    "COMMIT"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !incidentWriteModelSource.includes(fragment));
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !incidentWriteModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = exclusiveModuleFragments
    .filter((fragment) => fragment !== "export function createIncidentWriteModel")
    .filter((fragment) => apiWorkerSource.includes(fragment));

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-incident-write-model-boundary", {
      missingModuleFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-incident-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerIncidentWriteModelPath),
    test: path.relative(rootDir, apiWorkerIncidentWriteModelTestPath)
  });
}

function checkApiWorkerRiskRemediationWriteModelBoundary(
  apiWorkerSource,
  riskRemediationWriteModelSource,
  riskRemediationWriteModelTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/riskRemediationWriteModel",
    "createRiskRemediationWriteModel",
    "createRiskRemediationPlanInPostgres"
  ];
  const exclusiveModuleFragments = [
    "export function createRiskRemediationWriteModel",
    "async function createRiskRemediationPlanInPostgres(",
    "const riskRemediationTenantProfileForUpdateSql",
    "const riskRemediationActiveAdminNotificationsForUpdateSql",
    "function workerRiskNotificationCategory(",
    "function workerRiskNotificationEntityType(",
    "function workerRiskNotificationKey(",
    "function selectWorkerRiskRemediationItems(",
    "async function workerRiskNotificationId(",
    "async function buildWorkerRiskRemediationNotifications(",
    "function uniqueWorkerRiskStrings(",
    "function buildWorkerRiskRemediationPlanForRequest(",
    "function workerRiskRemediationAuditMetadata(",
    "risk_remediation_plan_write_model_rollback_failed",
    "tenant_not_found",
    "risk.remediation_plan.created"
  ];
  const sharedDependencyFragments = [
    "requiredSessionProof",
    "tenantExternalKeyToUuid",
    "authorizeWorkerSessionForRoute",
    "riskRegisterTenantProfileFromRow",
    "launchOperationsPolicyFromRow",
    "riskRegisterVerifiedOperationalRows",
    "adminNotificationFromOperationalRow",
    "buildRiskRegister",
    "workerAdminNotificationRecordWrite",
    "appendAuditLogEntry",
    "upsertOperationalRecord",
    "sha256Hex",
    "riskRegisterOperationalRecordTypes"
  ];
  const requiredTestFragments = [
    "createRiskRemediationWriteModel",
    "tenant_not_found",
    "risk.remediation_plan.created",
    "SELECT set_config('app.tenant_id', $1, true)",
    "BEGIN",
    "ROLLBACK",
    "COMMIT",
    "notifyOwners: false",
    "riskIds: [\"risk_backup_rpo\"]"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !riskRemediationWriteModelSource.includes(fragment));
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !riskRemediationWriteModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = exclusiveModuleFragments
    .filter((fragment) => fragment !== "export function createRiskRemediationWriteModel")
    .filter((fragment) => fragment !== "risk.remediation_plan.created")
    .filter((fragment) => apiWorkerSource.includes(fragment));

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-risk-remediation-write-model-boundary", {
      missingModuleFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-risk-remediation-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerRiskRemediationWriteModelPath),
    test: path.relative(rootDir, apiWorkerRiskRemediationWriteModelTestPath)
  });
}

function checkApiWorkerLaunchReadinessWriteModelBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  launchReadinessWriteModelTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/launchReadinessWriteModel",
    "createLaunchReadinessWriteModel",
    "hardenAdoptionReadinessInPostgres",
    "hardenLaunchApprovalInPostgres",
    "hardenLaunchReadinessInPostgres",
    "hardenRenewalReadinessInPostgres",
    "hardenPolicyReadinessInPostgres",
    "createLaunchApprovalWorkOrdersInPostgres",
    "activateTenantLaunchInPostgres",
    "signOffTenantLaunchInPostgres"
  ];
  const exclusiveModuleFragments = [
    "export function createLaunchReadinessWriteModel",
    "function defaultWorkerLaunchReadinessNote(",
    "function launchReadinessHardeningAuditMetadata(",
    "function buildWorkerLaunchReadinessFromChecklistItems(",
    "async function readWorkerLaunchEvidencePacketInTransaction(",
    "function launchApprovalHardeningAuditMetadata(",
    "async function hardenLaunchReadinessInPostgres(",
    "async function hardenLaunchApprovalInTransaction(",
    "async function hardenLaunchApprovalInPostgres(",
    "async function hardenAdoptionReadinessInTransaction(",
    "async function hardenAdoptionReadinessInPostgres(",
    "function defaultWorkerRenewalReadinessNote(",
    "function workerRenewalReportExportTypes(",
    "async function createReportExportInTransaction(",
    "async function reviewTenantHealthInTransaction(",
    "async function completeRenewalMilestoneInTransaction(",
    "async function completeRenewalOpenWorkOrdersInTransaction(",
    "async function readRenewalEvidenceInTransaction(",
    "function renewalReadinessHardenedAuditMetadata(",
    "async function hardenRenewalReadinessInPostgres(",
    "async function hardenPolicyReadinessInPostgres(",
    "async function createLaunchApprovalWorkOrdersInPostgres(",
    "async function activateTenantLaunchInPostgres(",
    "async function signOffTenantLaunchInPostgres(",
    "launch_readiness_hardening_write_model_rollback_failed",
    "launch_approval_hardening_write_model_rollback_failed",
    "adoption_readiness_hardening_write_model_rollback_failed",
    "renewal_readiness_hardening_write_model_rollback_failed",
    "policy_readiness_hardening_write_model_rollback_failed",
    "launch_approval_work_order_write_model_rollback_failed",
    "tenant_launch_activation_write_model_rollback_failed",
    "tenant_launch_sign_off_write_model_rollback_failed"
  ];
  const sharedDependencyFragments = [
    "tenantExternalKeyToUuid",
    "requiredSessionProof",
    "authorizeWorkerSessionForRoute",
    "readPolicyReadinessEvidencePacketsInTransaction",
    "canManageAllLaunchWorkOrdersForAuthority",
    "appendAuditLogEntry",
    "upsertOperationalRecord",
    "hardenLmsReadinessInTransaction",
    "completeAdoptionReadinessMilestonesInTransaction",
    "publishAdoptionReadinessAssignmentsInTransaction",
    "workerLaunchReadinessWarningCheckTitles",
    "commitTenantLaunchGateAuditAndReject",
    "launchWorkOrderOrganizationUnitsSql",
    "launchWorkOrderSlaReviewForUpdateSql",
    "policyViolationsForWorkOrdersForUpdateSql",
    "workerLaunchWorkOrderRecordWrite",
    "workerPolicyViolationRecordWrite",
    "workerReportExportRecordWrite",
    "readWorkerReportExportMetrics",
    "workerTenantHealthReviewNotification",
    "buildWorkerRenewalEvidencePacket",
    "buildWorkerPolicyRemediationEvidence",
    "buildLaunchWorkOrderQueueSummary",
    "buildWorkerLaunchApprovalRequirementWorkOrder",
    "workerLaunchApprovalWorkOrderNotification"
  ];
  const requiredTestFragments = [
    "createLaunchReadinessWriteModel",
    "launch_readiness_hardening_scope_denied",
    "renewal_adoption_dependency_failed",
    "policy_readiness_hardening_scope_denied",
    "launch_approval_work_order_scope_denied",
    "tenant_launch_activation_status_blocked",
    "tenant_launch_sign_off_gate_blocked",
    "SELECT set_config('app.tenant_id', $1, true)",
    "BEGIN ISOLATION LEVEL SERIALIZABLE",
    "ROLLBACK"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = [
    ...exclusiveModuleFragments,
    ...sharedDependencyFragments
  ].filter((fragment) => !launchReadinessWriteModelSource.includes(fragment));
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !launchReadinessWriteModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = exclusiveModuleFragments
    .filter((fragment) => fragment !== "export function createLaunchReadinessWriteModel")
    .filter((fragment) => apiWorkerSource.includes(fragment));

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-readiness-write-model-boundary", {
      missingModuleFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-launch-readiness-write-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerLaunchReadinessWriteModelPath),
    test: path.relative(rootDir, apiWorkerLaunchReadinessWriteModelTestPath)
  });
}

function checkApiWorkerRequestPrimitivesBoundary(
  apiWorkerSource,
  requestPrimitivesSource,
  requestPrimitivesTestSource,
  behaviorReport
) {
  const requiredWorkerFragments = [
    "./api-worker/requestPrimitives",
    "timestampMs",
    "workerLegacyIdToUuid",
    "workerPathParamPattern"
  ];
  const forbiddenWorkerFragments = [
    "const tenantExternalKeyPattern =",
    "function requestIdFor(request: Request): string",
    "function hyperdriveConfigured(env:",
    "function uuidFromHex(hex: string)",
    "async function workerLegacyIdToUuid(",
    "function isRecord(value: unknown): value is Record<string, unknown>",
    "function nonEmptyString(value: unknown): string | undefined",
    "function timestampMs(value: unknown): number | undefined",
    "function boundedNumber(value: unknown, fallback: number, min: number, max: number): number",
    "function nonNegativeInteger(value: unknown, fallback: number): number",
    "function isoTimestamp(value: unknown): string | undefined",
    "function stringArray(value: unknown): string[]",
    "function validatedTenantExternalKey(request: Request): string | undefined"
  ];
  const requiredRequestPrimitivesFragments = [
    "export const tenantExternalKeyPattern",
    "export const workerPathParamPattern",
    "export function requestIdFor(request: Request): string",
    "export function hyperdriveConfigured(env: WorkerHyperdriveEnv): boolean",
    "export function uuidFromHex(hex: string): string",
    "export async function workerLegacyIdToUuid(",
    "export function isRecord(value: unknown): value is Record<string, unknown>",
    "export function nonEmptyString(value: unknown): string | undefined",
    "export function timestampMs(value: unknown): number | undefined",
    "export function boundedNumber(value: unknown, fallback: number, min: number, max: number): number",
    "export function nonNegativeInteger(value: unknown, fallback: number): number",
    "export function isoTimestamp(value: unknown): string | undefined",
    "export function stringArray(value: unknown): string[]",
    "export function validatedTenantExternalKey(request: Request): string | undefined"
  ];
  const requiredRequestPrimitivesTestFragments = [
    "Worker request primitives",
    "validates tenant headers without accepting invalid tenant keys",
    "keeps request-id and Hyperdrive binding checks deterministic",
    "derives deterministic UUIDs from legacy identifiers",
    "normalizes common request primitive values",
    "parses finite string and Date timestamps without accepting other values"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingRequestPrimitivesFragments = requiredRequestPrimitivesFragments.filter(
    (fragment) => !requestPrimitivesSource.includes(fragment)
  );
  const missingRequestPrimitivesTestFragments = requiredRequestPrimitivesTestFragments.filter(
    (fragment) => !requestPrimitivesTestSource.includes(fragment)
  );
  const requestPrimitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/requestPrimitives.ts",
    requestPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const workerHasTimestampMsImport = workerAst.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === "./api-worker/requestPrimitives" &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some(
        (element) => !element.propertyName && element.name.text === "timestampMs"
      )
  );
  const timestampMsBindingWriteReferences = bindingWriteReferences(
    requestPrimitivesAst,
    "timestampMs"
  );
  const timestampMsDeclaration = requestPrimitivesAst.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === "timestampMs"
  );
  const declarationPrinter = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });
  const timestampMsDeclarationDigest = timestampMsDeclaration
    ? createHash("sha256").update(
        declarationPrinter
          .printNode(ts.EmitHint.Unspecified, timestampMsDeclaration, requestPrimitivesAst)
          .replace(/^export /, "")
      ).digest("hex")
    : undefined;
  const timestampTestTitle =
    "parses finite string and Date timestamps without accepting other values";
  const timestampTestFilePath = path.join(
    "cloudflare",
    "api-worker",
    "requestPrimitives.test.ts"
  );
  const timestampTestDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "7dcbf8286f9ce0e1de1c627468ef728291365c112ee25e3b54f01ff1b73bb180",
    parserModulePath: "./requestPrimitives",
    parserName: "timestampMs",
    suiteTitle: "Worker request primitives",
    testFilePath: timestampTestFilePath,
    testSource: requestPrimitivesTestSource,
    testTitles: [timestampTestTitle]
  });
  const timestampTestExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: "Worker request primitives",
    testFilePath: timestampTestFilePath,
    testTitles: [timestampTestTitle]
  });
  const astFailures = [];

  if (requestPrimitivesAst.parseDiagnostics.length) {
    astFailures.push("request_primitives_parse_diagnostics");
  }
  if (workerAst.parseDiagnostics.length) {
    astFailures.push("worker_parse_diagnostics");
  }
  if (!workerHasTimestampMsImport) {
    astFailures.push("worker_timestamp_ms_import_missing");
  }
  if (
    timestampMsDeclarationDigest !==
    "5f9ce36d50aedd6a025479391c5d6d5c2aaf9241ad3b7eeb62f0d0b6401ff298"
  ) {
    astFailures.push("timestamp_ms_declaration_digest_mismatch");
  }
  if (timestampMsBindingWriteReferences.length) {
    astFailures.push("timestamp_ms_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingRequestPrimitivesFragments.length ||
    missingRequestPrimitivesTestFragments.length ||
    !timestampTestDeclarationEvidence.valid ||
    !timestampTestExecutionEvidence.valid
  ) {
    return failed("cloudflare-api-worker-request-primitives-boundary", {
      astFailures,
      missingRequestPrimitivesFragments,
      missingRequestPrimitivesTestFragments,
      missingWorkerFragments,
      timestampMsBindingWriteReferences,
      timestampMsDeclarationDigest,
      timestampTestDeclarationEvidence,
      timestampTestExecutionEvidence,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-request-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    timestampMsBindingWriteValidated: true,
    timestampMsDeclarationDigest,
    timestampTestCasesValidated: timestampTestExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    workerTimestampMsImportValidated: true,
    module: path.relative(rootDir, apiWorkerRequestPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerRequestPrimitivesTestPath)
  });
}

function checkApiWorkerEmptyJsonObjectBodyLimit(
  emptyJsonObjectPrimitivesSource,
  apiWorkerTestSource
) {
  const parserSource = emptyJsonObjectPrimitivesSource;
  const oversizedGuard = [
    "if (rawBody.length > 1024) {",
    "throw new WorkerAuthorizationError(400, \"invalid_request_body\");"
  ];
  const blankBodyGuard = "if (!rawBody.trim()) {";
  const missingParserFragments = [
    "Number(contentLength) > 1024",
    "contentType.includes(\"application/json\")",
    ...oversizedGuard,
    blankBodyGuard,
    "!isRecord(parsed) || Object.keys(parsed).length > 0"
  ].filter((fragment) => !parserSource.includes(fragment));
  const oversizedIndex = parserSource.indexOf(oversizedGuard[0]);
  const blankBodyIndex = parserSource.indexOf(blankBodyGuard);
  const unsafeGuardOrder =
    oversizedIndex < 0 || blankBodyIndex < 0 || oversizedIndex >= blankBodyIndex;
  const missingTestFragments = [
    "rejects oversized Worker acknowledgement bodies when Content-Length is absent",
    "JSON.stringify({}).padEnd(1025, \" \")",
    "expect(createPostgresClient).not.toHaveBeenCalled()"
  ].filter((fragment) => !apiWorkerTestSource.includes(fragment));

  if (missingParserFragments.length || missingTestFragments.length || unsafeGuardOrder) {
    return failed("cloudflare-api-worker-empty-json-object-body-limit", {
      missingParserFragments,
      missingTestFragments,
      unsafeGuardOrder
    });
  }

  return passed("cloudflare-api-worker-empty-json-object-body-limit", {
    maxActualBodyCharacters: 1024,
    oversizedBodyFailsBeforeBlankBodyReturn: true
  });
}

function checkApiWorkerEmptyJsonObjectPrimitivesBoundary(
  apiWorkerSource,
  emptyJsonObjectPrimitivesSource,
  emptyJsonObjectPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/emptyJsonObjectPrimitives",
    "emptyInputFromRequest: emptyJsonObjectInputFromRequest",
    "inputFromRequest: emptyJsonObjectInputFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "async function emptyJsonObjectInputFromRequest("
  ];
  const parserReferenceCount =
    apiWorkerSource.match(/emptyJsonObjectInputFromRequest/g)?.length ?? 0;
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export async function emptyJsonObjectInputFromRequest(",
    "Number(contentLength) > 1024",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 1024",
    "if (!rawBody.trim()) {",
    "!isRecord(parsed) || Object.keys(parsed).length > 0",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker empty JSON object primitives",
    "accepts absent and blank command bodies",
    "accepts an empty JSON object",
    "rejects non-empty objects and non-object payloads",
    "rejects malformed JSON and non-JSON content",
    "rejects declared and actual bodies over 1,024 characters"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !emptyJsonObjectPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !emptyJsonObjectPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length ||
    parserReferenceCount !== 5
  ) {
    return failed("cloudflare-api-worker-empty-json-object-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      parserReferenceCount,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-empty-json-object-primitives-boundary", {
    adapters: parserReferenceCount - 1,
    module: path.relative(rootDir, apiWorkerEmptyJsonObjectPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerEmptyJsonObjectPrimitivesTestPath)
  });
}

function checkApiWorkerConfigPrimitivesBoundary(
  apiWorkerSource,
  workerConfigSource,
  configPrimitivesSource,
  configPrimitivesTestSource
) {
  const configUsageSource = [apiWorkerSource, workerConfigSource].join("\n");
  const requiredWorkerFragments = [
    "./api-worker/configPrimitives",
    "generateResourceTextModelFromEnv(env)",
    "sessionTokenAudienceFor(env, isProduction)",
    "workerAppRateLimitStoreFor(env, isProduction)"
  ];
  const forbiddenWorkerFragments = [
    "const enterpriseSessionTokenAudiencePattern =",
    "function generateResourceTextProviderFromEnv(",
    "function generateResourceTextModelFromEnv(",
    "function boolEnabled(value:",
    "function boundedIntegerEnv(",
    "function parseList(value:",
    "function headerValue(value:",
    "function sessionTokenAudienceFor(",
    "function workerAppRateLimitStoreFor("
  ];
  const requiredConfigPrimitivesFragments = [
    "export const enterpriseSessionTokenAudiencePattern",
    "export function generateResourceTextProviderFromEnv",
    "export function generateResourceTextModelFromEnv",
    "export function boolEnabled",
    "export function boundedIntegerEnv",
    "export function parseList",
    "export function headerValue",
    "export function sessionTokenAudienceFor",
    "export function workerAppRateLimitStoreFor",
    "gemini-3.5-flash",
    "gpt-5.4",
    "WORKER_APP_RATE_LIMIT_STORE must be postgres in production.",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE is required for production API Workers."
  ];
  const requiredConfigPrimitivesTestFragments = [
    "Worker config primitives",
    "normalizes boolean, list, and header values deterministically",
    "bounds numeric env values instead of accepting malformed runtime config",
    "requires explicit session token audiences in production",
    "fails closed for production Worker app rate limiting",
    "selects safe text-generation provider defaults and rejects invalid model ids"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !configUsageSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    configUsageSource.includes(fragment)
  );
  const missingConfigPrimitivesFragments = requiredConfigPrimitivesFragments.filter(
    (fragment) => !configPrimitivesSource.includes(fragment)
  );
  const missingConfigPrimitivesTestFragments = requiredConfigPrimitivesTestFragments.filter(
    (fragment) => !configPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingConfigPrimitivesFragments.length ||
    missingConfigPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-config-primitives-boundary", {
      missingConfigPrimitivesFragments,
      missingConfigPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-config-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerConfigPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerConfigPrimitivesTestPath)
  });
}

function checkApiWorkerRuntimeGuardsBoundary(
  apiWorkerSource,
  runtimeGuardsSource,
  runtimeGuardsTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/runtimeGuards",
    "isAllowedHost(c.req.raw, config)",
    "hasForbiddenRuntimeBinding(input.env)"
  ];
  const forbiddenWorkerFragments = [
    "const forbiddenRuntimeBindings = [",
    "function isAllowedHost(",
    "function hasForbiddenRuntimeBinding("
  ];
  const requiredRuntimeGuardsFragments = [
    "const forbiddenRuntimeBindings = [",
    "CLERK_SECRET_KEY",
    "DATABASE_URL",
    "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "FAL_KEY",
    "ENTERPRISE_SESSION_TOKEN_SECRET",
    "export function isAllowedHost(",
    "return !config.isProduction;",
    "new URL(request.url).host",
    "export function hasForbiddenRuntimeBinding(",
    "runtimeEnv[key] !== undefined"
  ];
  const requiredRuntimeGuardsTestFragments = [
    "Worker runtime guards",
    "fails closed for production requests when no host allowlist is configured",
    "matches the complete request host including an explicit port",
    "rejects every secret that is forbidden from the Worker runtime",
    "does not confuse scoped Worker secrets with forbidden server custody"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingRuntimeGuardsFragments = requiredRuntimeGuardsFragments.filter(
    (fragment) => !runtimeGuardsSource.includes(fragment)
  );
  const missingRuntimeGuardsTestFragments = requiredRuntimeGuardsTestFragments.filter(
    (fragment) => !runtimeGuardsTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingRuntimeGuardsFragments.length ||
    missingRuntimeGuardsTestFragments.length
  ) {
    return failed("cloudflare-api-worker-runtime-guards-boundary", {
      missingRuntimeGuardsFragments,
      missingRuntimeGuardsTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-runtime-guards-boundary", {
    module: path.relative(rootDir, apiWorkerRuntimeGuardsPath),
    tests: path.relative(rootDir, apiWorkerRuntimeGuardsTestPath)
  });
}

function checkApiWorkerErrorsBoundary(
  apiWorkerSource,
  workerErrorsSource,
  workerErrorsTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/workerErrors",
    "new WorkerAuthorizationError(status, code)",
    "new WorkerIdempotencyAuthorizationError(code)",
    "error instanceof WorkerAuthorizationError",
    "error instanceof WorkerIdempotencyAuthorizationError"
  ];
  const forbiddenWorkerFragments = [
    "class WorkerAuthorizationError extends Error",
    "class WorkerIdempotencyAuthorizationError extends Error"
  ];
  const requiredWorkerErrorsFragments = [
    "export type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503",
    "export class WorkerAuthorizationError extends Error",
    "this.name = \"WorkerAuthorizationError\"",
    "export class WorkerIdempotencyAuthorizationError extends Error",
    "public readonly status = 423 as const",
    "this.name = \"WorkerIdempotencyAuthorizationError\""
  ];
  const requiredWorkerErrorsTestFragments = [
    "Worker response errors",
    "preserves the bounded HTTP status and public error code contract",
    "keeps in-flight idempotency locked responses distinct at HTTP 423",
    "expect(error).not.toBeInstanceOf(WorkerAuthorizationError)"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerErrorsFragments = requiredWorkerErrorsFragments.filter(
    (fragment) => !workerErrorsSource.includes(fragment)
  );
  const missingWorkerErrorsTestFragments = requiredWorkerErrorsTestFragments.filter(
    (fragment) => !workerErrorsTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWorkerErrorsFragments.length ||
    missingWorkerErrorsTestFragments.length
  ) {
    return failed("cloudflare-api-worker-errors-boundary", {
      missingWorkerErrorsFragments,
      missingWorkerErrorsTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-errors-boundary", {
    module: path.relative(rootDir, apiWorkerWorkerErrorsPath),
    tests: path.relative(rootDir, apiWorkerWorkerErrorsTestPath)
  });
}

function checkApiWorkerQueryPrimitivesBoundary(
  apiWorkerSource,
  queryPrimitivesSource,
  queryPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/queryPrimitives",
    "filtersFromRequest: aiOperationsEvidenceFiltersFromRequest",
    "jobsLimitFromRequest: aiGenerationJobsLimitFromRequest",
    "expiresFromRequest: aiMediaAssetAccessExpiresFromRequest",
    "mediaAssetsLimitFromRequest: aiMediaAssetsLimitFromRequest",
    "boundedIntegerQueryParam(params, \"limit\", 1, 100)",
    "boundedIntegerQueryParam(params, \"windowHours\", 1, 720)"
  ];
  const forbiddenWorkerFragments = [
    "function boundedTextQueryParam(",
    "function boundedIntegerQueryParam(",
    "function aiOperationsEvidenceCategoryQueryParam(",
    "function aiOperationsEvidenceStatusQueryParam(",
    "function aiOperationsEvidenceExportProfileQueryParam(",
    "function aiOperationsEvidenceFiltersFromRequest(",
    "function aiGenerationJobsLimitFromRequest(",
    "function aiMediaAssetsLimitFromRequest(",
    "function aiMediaAssetAccessExpiresFromRequest("
  ];
  const requiredQueryPrimitivesFragments = [
    "./aiOperationsEvidencePrimitives",
    "./workerErrors",
    "export function boundedTextQueryParam(",
    "params.getAll(key).length > 1",
    "trimmed.length > maxLength",
    "export function boundedIntegerQueryParam(",
    "Number.isSafeInteger(parsed)",
    "function aiOperationsEvidenceCategoryQueryParam(",
    "workerAiOperationsEvidenceCategorySet.has(",
    "function aiOperationsEvidenceStatusQueryParam(",
    "workerAiOperationsEvidenceStatuses.has(",
    "function aiOperationsEvidenceExportProfileQueryParam(",
    "workerAiOperationsEvidenceExportProfiles.has(",
    "export function aiOperationsEvidenceFiltersFromRequest(",
    "export function aiGenerationJobsLimitFromRequest(",
    "export function aiMediaAssetsLimitFromRequest(",
    "export function aiMediaAssetAccessExpiresFromRequest(",
    "boundedIntegerQueryParam(params, \"expiresInSeconds\", 60, 3600)",
    "new WorkerAuthorizationError(400, \"invalid_query_parameter\")"
  ];
  const requiredQueryPrimitivesTestFragments = [
    "Worker query primitives",
    "normalizes bounded text and integer query parameters",
    "rejects duplicate, blank, malformed, unsafe, and out-of-range parameters",
    "builds bounded AI operations evidence filters",
    "rejects unsupported AI operations evidence enum filters",
    "applies job/media defaults and bounds signed-access expiry",
    "expected invalid query rejection"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingQueryPrimitivesFragments = requiredQueryPrimitivesFragments.filter(
    (fragment) => !queryPrimitivesSource.includes(fragment)
  );
  const missingQueryPrimitivesTestFragments = requiredQueryPrimitivesTestFragments.filter(
    (fragment) => !queryPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingQueryPrimitivesFragments.length ||
    missingQueryPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-query-primitives-boundary", {
      missingQueryPrimitivesFragments,
      missingQueryPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-query-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerQueryPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerQueryPrimitivesTestPath)
  });
}

function checkApiWorkerUsageReportQueryPrimitivesBoundary(
  apiWorkerSource,
  usageReportQueryPrimitivesSource,
  usageReportQueryPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/usageReportQueryPrimitives",
    "periodFromRequest: usageReportPeriodFromRequest"
  ];
  const forbiddenWorkerFragments = [
    "function usageReportDateQueryParam(",
    "function usageReportPeriodFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type UsageReportPeriod =",
    "function usageReportDateQueryParam(",
    "key: \"periodEnd\" | \"periodStart\"",
    "params.getAll(key).length > 1",
    "isoTimestamp(value)",
    "export function usageReportPeriodFromRequest(",
    "new URL(request.url).searchParams",
    "new Date().toISOString()",
    "30 * 24 * 60 * 60 * 1000",
    "Date.parse(periodStart) > Date.parse(periodEnd)",
    "new WorkerAuthorizationError(400, \"invalid_query_parameter\")"
  ];
  const requiredTestFragments = [
    "Worker usage report query primitives",
    "normalizes explicit report period timestamps",
    "derives a 30-day start when only periodEnd is supplied",
    "uses current time as periodEnd when only periodStart is supplied",
    "rejects a future periodStart when periodEnd defaults to current time",
    "defaults to a 30-day window ending at the current time",
    "rejects duplicate period parameters",
    "rejects blank and invalid timestamps",
    "rejects periods whose start is after their end"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !usageReportQueryPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !usageReportQueryPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-usage-report-query-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-usage-report-query-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerUsageReportQueryPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerUsageReportQueryPrimitivesTestPath)
  });
}

function checkApiWorkerAppRateLimitBoundary(
  apiWorkerSource,
  appRateLimitSource,
  appRateLimitTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/appRateLimit",
    "enforceAppRateLimit: enforceWorkerAppRateLimit",
    "return enforceWorkerAppRateLimit({"
  ];
  const forbiddenWorkerFragments = [
    "const workerRateLimitRequestIdPattern =",
    "const workerRateLimitIdentityRefPattern =",
    "const workerAppRateLimitCounterSql =",
    "function safeWorkerRateLimitRef(",
    "function safeWorkerRateLimitRequestId(",
    "async function enforceWorkerAppRateLimit("
  ];
  const requiredAppRateLimitFragments = [
    "./cryptoPrimitives",
    "./workerErrors",
    "type WorkerAppRateLimitClient =",
    "export const workerAppRateLimitCounterSql =",
    "INSERT INTO enterprise_rate_limit_counters",
    "ON CONFLICT (scope_key_hash, window_start_at)",
    "RETURNING request_count AS \"requestCount\"",
    "const workerRateLimitRequestIdPattern =",
    "const workerRateLimitIdentityRefPattern =",
    "function safeWorkerRateLimitRef(",
    "function safeWorkerRateLimitRequestId(",
    "export async function enforceWorkerAppRateLimit(",
    "workerAppRateLimitStore === \"disabled\"",
    "sha256:${await sha256Hex(scopeKeyPreview)}",
    "Number.isFinite(requestCount)",
    "new WorkerAuthorizationError(503, \"worker_rate_limit_unavailable\")",
    "new WorkerAuthorizationError(429, \"worker_rate_limit_exceeded\")"
  ];
  const forbiddenAppRateLimitFragments = [
    ".connect(",
    ".end(",
    'client.query("BEGIN")',
    'client.query("COMMIT")',
    'client.query("ROLLBACK")'
  ];
  const requiredAppRateLimitTestFragments = [
    "Worker app rate limit",
    "does not touch PostgreSQL when the configured store is disabled",
    "increments a deterministic tenant/actor/window scope",
    "redacts malformed identity references and request ids before persistence",
    "returns the bounded 429 response error after the limit is exceeded",
    "fails closed when PostgreSQL does not return a finite request count"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingAppRateLimitFragments = requiredAppRateLimitFragments.filter(
    (fragment) => !appRateLimitSource.includes(fragment)
  );
  const unsafeAppRateLimitFragments = forbiddenAppRateLimitFragments.filter((fragment) =>
    appRateLimitSource.includes(fragment)
  );
  const missingAppRateLimitTestFragments = requiredAppRateLimitTestFragments.filter(
    (fragment) => !appRateLimitTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAppRateLimitFragments.length ||
    unsafeAppRateLimitFragments.length ||
    missingAppRateLimitTestFragments.length
  ) {
    return failed("cloudflare-api-worker-app-rate-limit-boundary", {
      missingAppRateLimitFragments,
      missingAppRateLimitTestFragments,
      missingWorkerFragments,
      unsafeAppRateLimitFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-app-rate-limit-boundary", {
    module: path.relative(rootDir, apiWorkerAppRateLimitPath),
    tests: path.relative(rootDir, apiWorkerAppRateLimitTestPath)
  });
}

function checkApiWorkerConfigBoundary(
  apiWorkerSource,
  workerConfigSource,
  workerConfigTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/workerConfig",
    "loadConfig(input.env)",
    "loadConfig(c.env)",
    "Bindings: ApiWorkerBindings",
    "Variables: ApiWorkerVariables",
    "config: ApiWorkerConfig"
  ];
  const forbiddenWorkerFragments = [
    "type HyperdriveBinding =",
    "type ApiWorkerBindings =",
    "type ApiWorkerVariables =",
    "type ApiWorkerConfig =",
    "const securityPolicyFallback =",
    "function loadConfig("
  ];
  const requiredWorkerConfigFragments = [
    "./aiOutboxQueue",
    "./aiModelConfigPrimitives",
    "./configPrimitives",
    "./requestPrimitives",
    "export type HyperdriveBinding =",
    "export type ApiWorkerBindings =",
    "export type ApiWorkerVariables =",
    "export type ApiWorkerConfig =",
    "AI_OUTBOX_DISPATCH_QUEUE?: QueueBindingLike<AiOutboxDispatchQueueMessage>",
    "CLERK_SECRET_KEY?: string",
    "HYPERDRIVE?: HyperdriveBinding",
    "const securityPolicyFallback = \"digentra-cloudflare-enterprise-security-2026-06-19\"",
    "export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig",
    "API_WORKER_SECURITY_POLICY_ID is required for production API Workers.",
    "sessionTokenAudienceFor(env, isProduction)",
    "workerAppRateLimitStoreFor(env, isProduction)",
    "ENABLE_WORKER_AUDIT_LOG_READ_MODEL",
    "ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL",
    "ENABLE_WORKER_SSO_SESSION_WRITE_MODEL",
    "ENABLE_WORKER_USAGE_REPORT_READ_MODEL",
    "tenantDataHyperdriveCacheDisabled: boolEnabled("
  ];
  const forbiddenWorkerConfigFragments = ["process.env"];
  const requiredWorkerConfigTestFragments = [
    "Worker config",
    "keeps local defaults explicit and every feature disabled",
    "maps bounded runtime settings and representative feature flags",
    "fails closed through every production configuration requirement",
    "rejects malformed bounded numeric configuration"
  ];
  const featureFlagConfigCount = (
    workerConfigSource.match(/\w+Enabled: boolEnabled\(/g) ?? []
  ).length;
  const featureFlagBindingCount = new Set(
    workerConfigSource.match(/env\.ENABLE_WORKER_[A-Z0-9_]+/g) ?? []
  ).size;
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerConfigFragments = requiredWorkerConfigFragments.filter(
    (fragment) => !workerConfigSource.includes(fragment)
  );
  const unsafeWorkerConfigFragments = forbiddenWorkerConfigFragments.filter((fragment) =>
    workerConfigSource.includes(fragment)
  );
  const missingWorkerConfigTestFragments = requiredWorkerConfigTestFragments.filter(
    (fragment) => !workerConfigTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWorkerConfigFragments.length ||
    unsafeWorkerConfigFragments.length ||
    missingWorkerConfigTestFragments.length ||
    featureFlagConfigCount !== 139 ||
    featureFlagBindingCount !== 139
  ) {
    return failed("cloudflare-api-worker-config-boundary", {
      featureFlagBindingCount,
      featureFlagConfigCount,
      missingWorkerConfigFragments,
      missingWorkerConfigTestFragments,
      missingWorkerFragments,
      unsafeWorkerConfigFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-config-boundary", {
    featureFlagBindingCount,
    featureFlagConfigCount,
    module: path.relative(rootDir, apiWorkerWorkerConfigPath),
    tests: path.relative(rootDir, apiWorkerWorkerConfigTestPath)
  });
}

function checkApiWorkerResponsePrimitivesBoundary(
  apiWorkerSource,
  responsePrimitivesSource,
  responsePrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/responsePrimitives",
    "applyEnterpriseHeaders(c.res, config, requestId)",
    "allowHeaders: defaultCorsHeaders",
    "safeJson("
  ];
  const forbiddenWorkerFragments = [
    "const defaultCorsHeaders = [",
    "function applyEnterpriseHeaders(",
    "function safeJson("
  ];
  const requiredResponsePrimitivesFragments = [
    "export const defaultCorsHeaders",
    "export function applyEnterpriseHeaders",
    "export function safeJson",
    "Strict-Transport-Security",
    "frame-ancestors",
    "application/json; charset=utf-8",
    "X-Digentra-Request-Id"
  ];
  const requiredResponsePrimitivesTestFragments = [
    "Worker response primitives",
    "keeps the CORS allow-header contract explicit and bounded",
    "applies enterprise security and trace headers without enabling HSTS outside production",
    "adds preload HSTS only for production Worker responses",
    "serializes safe JSON responses with status and content type"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingResponsePrimitivesFragments = requiredResponsePrimitivesFragments.filter(
    (fragment) => !responsePrimitivesSource.includes(fragment)
  );
  const missingResponsePrimitivesTestFragments = requiredResponsePrimitivesTestFragments.filter(
    (fragment) => !responsePrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingResponsePrimitivesFragments.length ||
    missingResponsePrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-response-primitives-boundary", {
      missingResponsePrimitivesFragments,
      missingResponsePrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-response-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerResponsePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerResponsePrimitivesTestPath)
  });
}

function checkApiWorkerCryptoPrimitivesBoundary(
  apiWorkerSource,
  cryptoPrimitivesSource,
  cryptoPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/cryptoPrimitives",
    "sha256Hex(",
    "timingSafeTokenMatch(",
    "canonicalOperationalRecordPayload("
  ];
  const forbiddenWorkerFragments = [
    "function canonicalOperationalRecordPayload(",
    "async function operationalRecordPayloadDigest(",
    "async function timingSafeTokenMatch(",
    "function bytesToBase64Url(",
    "function base64UrlToBytes(",
    "function base64UrlJsonPayload(",
    "async function sha256Hex("
  ];
  const requiredCryptoPrimitivesFragments = [
    "export function canonicalOperationalRecordPayload",
    "export async function sha256Hex",
    "export async function operationalRecordPayloadDigest",
    "export async function timingSafeTokenMatch",
    "export function bytesToBase64Url",
    "export function base64UrlToBytes",
    "export function base64UrlJsonPayload",
    "crypto.subtle.digest(\"SHA-256\"",
    "timingSafeEqual"
  ];
  const requiredCryptoPrimitivesTestFragments = [
    "Worker crypto primitives",
    "creates deterministic SHA-256 hex digests",
    "canonicalizes operational record payloads with stable key ordering",
    "compares tokens through digest-based constant-work equality",
    "round-trips base64url byte encodings without padding",
    "decodes base64url JSON payloads for JWT and session envelopes"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingCryptoPrimitivesFragments = requiredCryptoPrimitivesFragments.filter(
    (fragment) => !cryptoPrimitivesSource.includes(fragment)
  );
  const missingCryptoPrimitivesTestFragments = requiredCryptoPrimitivesTestFragments.filter(
    (fragment) => !cryptoPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingCryptoPrimitivesFragments.length ||
    missingCryptoPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-crypto-primitives-boundary", {
      missingCryptoPrimitivesFragments,
      missingCryptoPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-crypto-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerCryptoPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerCryptoPrimitivesTestPath)
  });
}

function checkApiWorkerSecretPrimitivesBoundary(
  apiWorkerSource,
  secretPrimitivesSource,
  secretPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./secretPrimitives",
    "requiredWorkerSecretEnv(",
    "encryptWorkerSecret({",
    "decryptWorkerSecret({",
    "dependencies.createAuthorizationError(503, code)",
    "dependencies.createAuthorizationError(409, \"idp_directory_webhook_secret_invalid\")"
  ];
  const forbiddenWorkerFragments = [
    "function requiredWorkerSecretEnv(",
    "async function workerAesGcmKey(",
    "async function encryptWorkerSecret(",
    "async function decryptWorkerSecret("
  ];
  const requiredSecretPrimitivesFragments = [
    "export function requiredWorkerSecretEnv",
    "export async function encryptWorkerSecret",
    "export async function decryptWorkerSecret",
    "crypto.subtle.importKey(\"raw\", digest, \"AES-GCM\"",
    "crypto.subtle.encrypt",
    "crypto.subtle.decrypt",
    "createInvalidSecretError",
    "`v1:${bytesToBase64Url(iv)}:${bytesToBase64Url(ciphertext)}`"
  ];
  const requiredSecretPrimitivesTestFragments = [
    "Worker secret primitives",
    "requires bounded secret env values with caller-owned error semantics",
    "encrypts and decrypts Worker secrets with AES-GCM envelopes",
    "rejects malformed or tampered Worker secret envelopes through caller errors"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingSecretPrimitivesFragments = requiredSecretPrimitivesFragments.filter(
    (fragment) => !secretPrimitivesSource.includes(fragment)
  );
  const missingSecretPrimitivesTestFragments = requiredSecretPrimitivesTestFragments.filter(
    (fragment) => !secretPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingSecretPrimitivesFragments.length ||
    missingSecretPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-secret-primitives-boundary", {
      missingSecretPrimitivesFragments,
      missingSecretPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-secret-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerSecretPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerSecretPrimitivesTestPath)
  });
}

function checkApiWorkerSessionPrimitivesBoundary(
  apiWorkerSource,
  ssoSessionWriteModelSource,
  invitationWriteModelSource,
  sessionPrimitivesSource,
  sessionPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/sessionPrimitives",
    "requestSessionProof(",
    "workerSessionTokenPayload(",
    "workerSessionTokenHash(",
    "sessionCookieHeader: enterpriseSessionTokenCookieHeader",
    "requestWithSessionProof: requestWithEnterpriseSessionProof",
    "dependencies.createAuthorizationError(401, \"enterprise_session_invalid\")"
  ];
  const requiredWriteModelFragments = ["issueWorkerDatabaseSessionProof("];
  const forbiddenWorkerFragments = [
    "const enterpriseSessionTokenCookieName",
    "const enterpriseSessionTokenIdPattern",
    "const enterpriseSessionProofPattern",
    "function decodeCookieValue(",
    "function enterpriseSessionTokenFromCookie(",
    "function sanitizedEnterpriseSessionProof(",
    "function requestSessionProof(",
    "function base64UrlJsonPayload(",
    "function workerSessionTokenPayload(",
    "async function workerSessionTokenHash(",
    "function workerJsonBase64Url(",
    "function randomBase64Url(",
    "async function issueWorkerDatabaseSessionProof(",
    "function enterpriseSessionTokenCookieHeader(",
    "function requestWithEnterpriseSessionProof("
  ];
  const requiredSessionPrimitivesFragments = [
    "export type WorkerSessionTokenPayload",
    "export const enterpriseSessionTokenCookieName",
    "export function decodeCookieValue",
    "export function enterpriseSessionTokenFromCookie",
    "export function sanitizedEnterpriseSessionProof",
    "export function requestSessionProof",
    "export function workerSessionTokenPayload",
    "export async function workerSessionTokenHash",
    "export async function issueWorkerDatabaseSessionProof",
    "export function enterpriseSessionTokenCookieHeader",
    "export function requestWithEnterpriseSessionProof",
    "createInvalidSessionError",
    "__Host-digentra-enterprise-session-token",
    "SameSite=Strict"
  ];
  const requiredSessionPrimitivesTestFragments = [
    "Worker session primitives",
    "extracts session proofs from native header, web cookie, and bearer fallback",
    "fails closed for malformed session proofs using caller-owned errors",
    "issues parseable database session proofs and hashes the exact token",
    "builds host-only strict web session cookies and internal proof requests"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const writeModelSource = `${ssoSessionWriteModelSource}\n${invitationWriteModelSource}`;
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !writeModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingSessionPrimitivesFragments = requiredSessionPrimitivesFragments.filter(
    (fragment) => !sessionPrimitivesSource.includes(fragment)
  );
  const missingSessionPrimitivesTestFragments = requiredSessionPrimitivesTestFragments.filter(
    (fragment) => !sessionPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingSessionPrimitivesFragments.length ||
    missingSessionPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-session-primitives-boundary", {
      missingSessionPrimitivesFragments,
      missingSessionPrimitivesTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-session-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerSessionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerSessionPrimitivesTestPath)
  });
}

function checkApiWorkerSsoJwtPrimitivesBoundary(
  apiWorkerSource,
  ssoJwtPrimitivesSource,
  ssoJwtPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/ssoJwtPrimitives",
    "workerSsoJwtBearerToken(input.request, createSsoJwtError)",
    "workerSsoJwtProof(input.request.headers.get(\"X-Digentra-SSO-JWT\") ?? undefined, createSsoJwtError)",
    "verifyWorkerSsoJwt({",
    "workerSsoEmailFromPayload({",
    "workerSsoNameFromPayload({",
    "workerSsoJwtClaimsFromPayload(payload)",
    "new WorkerAuthorizationError(status, code)"
  ];
  const forbiddenWorkerFragments = [
    "const workerSsoJwtMaxLength",
    "const workerSsoJwtAllowedDefaultAlgorithms",
    "const workerSsoJwtProofPattern",
    "function workerSsoJwtProof(",
    "function workerSsoJwtBearerToken(",
    "function workerSsoJwtHeaderPayload(",
    "function workerSsoJwtAlgorithms(",
    "function workerSsoJwtCryptoAlgorithm(",
    "function workerSsoJwks(",
    "async function verifyWorkerSsoJwtSignature(",
    "function assertWorkerSsoJwtStandardClaims(",
    "async function verifyWorkerSsoJwt(",
    "function workerSsoEmailFromPayload(",
    "function workerSsoNameFromPayload("
  ];
  const requiredSsoJwtPrimitivesFragments = [
    "export type WorkerSsoJwtEnv",
    "export const workerSsoJwtAllowedDefaultAlgorithms",
    "export function workerSsoJwtProof",
    "export function workerSsoJwtBearerToken",
    "export function workerSsoJwtClaimsFromPayload",
    "export async function verifyWorkerSsoJwt",
    "export function workerSsoEmailFromPayload",
    "export function workerSsoNameFromPayload",
    "crypto.subtle.importKey",
    "crypto.subtle.verify",
    "base64UrlJsonPayload",
    "createError(401, \"sso_jwt_signature_invalid\")",
    "createError(503, \"sso_jwks_required\")"
  ];
  const requiredSsoJwtPrimitivesTestFragments = [
    "Worker SSO JWT primitives",
    "extracts bounded SSO JWT proofs from Bearer authorization",
    "verifies RS256 JWT signatures and extracts normalized claims",
    "rejects tampered signatures and cross-tenant claims",
    "fails closed on missing JWKS, issuer/audience config, and invalid email/name claims",
    "crypto.subtle.generateKey",
    "crypto.subtle.sign"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingSsoJwtPrimitivesFragments = requiredSsoJwtPrimitivesFragments.filter(
    (fragment) => !ssoJwtPrimitivesSource.includes(fragment)
  );
  const missingSsoJwtPrimitivesTestFragments = requiredSsoJwtPrimitivesTestFragments.filter(
    (fragment) => !ssoJwtPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingSsoJwtPrimitivesFragments.length ||
    missingSsoJwtPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-sso-jwt-primitives-boundary", {
      missingSsoJwtPrimitivesFragments,
      missingSsoJwtPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-sso-jwt-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerSsoJwtPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerSsoJwtPrimitivesTestPath)
  });
}

function checkApiWorkerWebhookPrimitivesBoundary(
  apiWorkerSource,
  webhookPrimitivesSource,
  webhookPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/webhookPrimitives",
    "requiredWorkerSignedWebhookHeader(",
    "verifyWorkerIdpDirectoryWebhookSignature({",
    "workerIdpDirectoryWebhookReplayKey({",
    "verifyWorkerAiWebhookSignature({",
    "new WorkerAuthorizationError(status, code)"
  ];
  const forbiddenWorkerFragments = [
    "function normalizedWorkerWebhookSignature(",
    "async function workerIdpDirectoryWebhookReplayKey(",
    "async function verifyWorkerIdpDirectoryWebhookSignature(",
    "function requiredWorkerSignedWebhookHeader(",
    "function canonicalAiWebhookJson(",
    "async function verifyWorkerAiWebhookSignature(",
    "function arrayBufferFromBytes(",
    "async function hmacSha256(",
    "function hexBytes("
  ];
  const requiredWebhookPrimitivesFragments = [
    "export async function hmacSha256",
    "export function hexBytes",
    "export function normalizedWorkerWebhookSignature",
    "export function requiredWorkerSignedWebhookHeader",
    "export function canonicalWebhookJson",
    "export async function workerIdpDirectoryWebhookReplayKey",
    "export async function verifyWorkerIdpDirectoryWebhookSignature",
    "export async function verifyWorkerAiWebhookSignature",
    "crypto.subtle.importKey",
    "crypto.subtle.sign",
    "timingSafeTokenMatch",
    "createError(409, \"ai_provider_webhook_secret_not_configured\")"
  ];
  const requiredWebhookPrimitivesTestFragments = [
    "Worker webhook primitives",
    "creates HMAC-SHA256 signatures with deterministic hex encoding",
    "canonicalizes webhook JSON with stable key ordering and undefined filtering",
    "requires signed webhook headers with caller-owned error semantics",
    "verifies IdP directory webhook signatures and replay keys",
    "verifies AI provider webhook signatures with canonical payloads",
    "idp_directory_webhook_timestamp_outside_replay_window",
    "ai_provider_webhook_secret_not_configured"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWebhookPrimitivesFragments = requiredWebhookPrimitivesFragments.filter(
    (fragment) => !webhookPrimitivesSource.includes(fragment)
  );
  const missingWebhookPrimitivesTestFragments = requiredWebhookPrimitivesTestFragments.filter(
    (fragment) => !webhookPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWebhookPrimitivesFragments.length ||
    missingWebhookPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-webhook-primitives-boundary", {
      missingWebhookPrimitivesFragments,
      missingWebhookPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-webhook-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerWebhookPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerWebhookPrimitivesTestPath)
  });
}

function checkApiWorkerWebhookEventPrimitivesBoundary(
  apiWorkerSource,
  webhookEventPrimitivesSource,
  webhookEventPrimitivesTestSource,
  falWebhookWriteModelSource
) {
  const requiredFalWebhookWriteModelFragments = [
    "./webhookEventPrimitives",
    "webhookEventFromRow(insertedRow as WebhookEventRow, input.tenantExternalKey)",
    "webhookEventFromRow(resetRow as WebhookEventRow, input.tenantExternalKey)",
    "webhookEventFromRow(row as WebhookEventRow, input.tenantExternalKey)",
    "type WorkerWebhookEvent as EnterpriseWebhookEvent",
    "type WorkerWebhookEventRow as WebhookEventRow",
    "type WorkerWebhookEventStatus as EnterpriseWebhookEventStatus"
  ];
  const requiredWorkerFragments = [];
  const forbiddenWorkerFragments = [
    "type EnterpriseWebhookEventStatus =",
    "type EnterpriseWebhookEvent =",
    "type WebhookEventRow = QueryResultRow",
    "function webhookEventPayloadError(",
    "function webhookEventStatus(",
    "function webhookJsonObject(",
    "function webhookEventFromRow("
  ];
  const requiredWebhookEventPrimitivesFragments = [
    "export type WorkerWebhookEventStatus",
    "export type WorkerWebhookEvent",
    "export type WorkerWebhookEventRow",
    "export function webhookEventStatus",
    "export function webhookJsonObject",
    "export function webhookEventFromRow",
    "invalid_ai_webhook_event_payload",
    "tenantId !== tenantExternalKey",
    "providerKey !== allowedProviderKey",
    "receivedAtMs > now.getTime() + 300_000",
    "processedAtMs !== undefined && processedAtMs < receivedAtMs",
    "status === \"received\" && processedAt !== undefined",
    "status !== \"received\" && processedAt === undefined",
    "status === \"failed\" && !errorMessage",
    "assertNoOutboxSecretFields(value, webhookEventPayloadError)"
  ];
  const requiredWebhookEventPrimitivesTestFragments = [
    "Worker webhook event primitives",
    "projects tenant-scoped FAL webhook event rows without leaking secrets",
    "projects tenant-scoped Clerk webhook event rows only when explicitly allowed",
    "fails closed for tenant, provider, temporal, status, and secret corruption",
    "validates webhook object payloads and statuses directly",
    "authorization",
    "webhookSecret",
    "tenant_other",
    "invalid_ai_webhook_event_payload"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingFalWebhookWriteModelFragments = requiredFalWebhookWriteModelFragments.filter(
    (fragment) => !falWebhookWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWebhookEventPrimitivesFragments = requiredWebhookEventPrimitivesFragments.filter(
    (fragment) => !webhookEventPrimitivesSource.includes(fragment)
  );
  const missingWebhookEventPrimitivesTestFragments = requiredWebhookEventPrimitivesTestFragments.filter(
    (fragment) => !webhookEventPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingFalWebhookWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingWebhookEventPrimitivesFragments.length ||
    missingWebhookEventPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-webhook-event-primitives-boundary", {
      missingFalWebhookWriteModelFragments,
      missingWebhookEventPrimitivesFragments,
      missingWebhookEventPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-webhook-event-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerWebhookEventPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerWebhookEventPrimitivesTestPath)
  });
}

function checkApiWorkerMediaAssetAccessBoundary(
  apiWorkerSource,
  aiMediaReadRoutesSource,
  mediaAssetAccessSource,
  mediaAssetAccessTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/mediaAssetAccess",
    "createSignedMediaAssetAccess: createWorkerSignedMediaAssetAccess",
    "createMediaStorageError(status, code)",
    "return new WorkerAuthorizationError(status, code);",
    "createError: input.createMediaStorageError",
    "ai_media_asset_access_unavailable"
  ];
  const forbiddenWorkerFragments = [
    "type RemoteMediaStorageConfig",
    "function mediaStorageEnvValue(",
    "function mediaAssetAccessExpiresAt(",
    "function encodeRfc3986(",
    "function encodedPathSegments(",
    "function canonicalQueryString(",
    "async function mediaAssetSigningKey(",
    "function amzTimestamp(",
    "function mediaStorageEndpoint(",
    "function remoteMediaStorageConfig(",
    "function assertHttpsUrl(",
    "async function createRemoteSignedMediaAssetAccess(",
    "function createLocalMediaAssetAccess(",
    "async function createWorkerSignedMediaAssetAccess("
  ];
  const requiredMediaAssetAccessFragments = [
    "export type WorkerMediaAssetStorageProvider",
    "export type WorkerMediaAssetForAccess",
    "export type WorkerMediaAssetAccess",
    "export type WorkerMediaStorageEnv",
    "export function mediaAssetAccessExpiresAt",
    "export function encodeRfc3986",
    "export function encodedPathSegments",
    "export function canonicalQueryString",
    "export function amzTimestamp",
    "export async function createWorkerSignedMediaAssetAccess",
    "AWS4-HMAC-SHA256",
    "UNSIGNED-PAYLOAD",
    "hmacSha256",
    "sha256Hex(canonicalRequest)",
    "createError(409, \"ai_media_asset_storage_not_configured\")",
    "ai_media_asset_storage_endpoint_invalid",
    "ai_media_asset_local_base_url_invalid"
  ];
  const requiredMediaAssetAccessTestFragments = [
    "Worker media asset access primitives",
    "builds deterministic expiry timestamps and canonical path/query encodings",
    "creates R2-compatible SigV4 signed media access without leaking secrets",
    "creates local media access while enforcing HTTPS in production",
    "fails closed when remote media storage is incomplete or non-HTTPS",
    "super-secret-r2-key",
    "ai_media_asset_storage_not_configured",
    "ai_media_asset_storage_endpoint_invalid"
  ];
  const workerRouteBoundarySource = `${apiWorkerSource}\n${aiMediaReadRoutesSource}`;
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !workerRouteBoundarySource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingMediaAssetAccessFragments = requiredMediaAssetAccessFragments.filter(
    (fragment) => !mediaAssetAccessSource.includes(fragment)
  );
  const missingMediaAssetAccessTestFragments = requiredMediaAssetAccessTestFragments.filter(
    (fragment) => !mediaAssetAccessTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingMediaAssetAccessFragments.length ||
    missingMediaAssetAccessTestFragments.length
  ) {
    return failed("cloudflare-api-worker-media-asset-access-boundary", {
      missingMediaAssetAccessFragments,
      missingMediaAssetAccessTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-media-asset-access-boundary", {
    module: path.relative(rootDir, apiWorkerMediaAssetAccessPath),
    tests: path.relative(rootDir, apiWorkerMediaAssetAccessTestPath)
  });
}

function checkApiWorkerMediaAssetPrimitivesBoundary(
  apiWorkerSource,
  mediaAssetPrimitivesSource,
  mediaAssetPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/mediaAssetPrimitives",
    "mediaAssetFromRow(row as MediaAssetRow, input.tenantExternalKey)",
    "result.rows[0] as MediaAssetRow"
  ];
  const forbiddenWorkerFragments = [
    "type EnterpriseMediaAssetStorageProvider",
    "type EnterpriseMediaAssetStatus",
    "type EnterpriseMediaAsset =",
    "type MediaAssetRow = QueryResultRow",
    "function mediaAssetStorageProvider(",
    "function mediaAssetStatus(",
    "function mediaAssetOptionalByteSize(",
    "function mediaAssetFromRow("
  ];
  const requiredMediaAssetPrimitivesFragments = [
    "export type WorkerMediaAssetStorageProvider",
    "export type WorkerMediaAssetStatus",
    "export type WorkerMediaAsset",
    "export type WorkerMediaAssetRow",
    "export function mediaAssetStorageProvider",
    "export function mediaAssetStatus",
    "export function mediaAssetOptionalByteSize",
    "export function mediaAssetFromRow",
    "invalid_ai_media_asset_payload",
    "tenantId !== tenantExternalKey",
    "createdAtMs > now.getTime() + 300_000",
    "status === \"deleted\" && !deletedAt",
    "status !== \"deleted\" && deletedAt",
    "assertNoOutboxSecretFields(metadata, mediaAssetPayloadError)"
  ];
  const requiredMediaAssetPrimitivesTestFragments = [
    "Worker media asset primitives",
    "projects tenant-scoped PostgreSQL media asset rows without leaking secrets",
    "fails closed for tenant, temporal, lifecycle, checksum, secret, and enum corruption",
    "normalizes byte sizes while rejecting unsafe or negative values",
    "providerApiKey",
    "tenant_other",
    "invalid_ai_media_asset_payload"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingMediaAssetPrimitivesFragments = requiredMediaAssetPrimitivesFragments.filter(
    (fragment) => !mediaAssetPrimitivesSource.includes(fragment)
  );
  const missingMediaAssetPrimitivesTestFragments = requiredMediaAssetPrimitivesTestFragments.filter(
    (fragment) => !mediaAssetPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingMediaAssetPrimitivesFragments.length ||
    missingMediaAssetPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-media-asset-primitives-boundary", {
      missingMediaAssetPrimitivesFragments,
      missingMediaAssetPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-media-asset-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerMediaAssetPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerMediaAssetPrimitivesTestPath)
  });
}

function checkApiWorkerAiOutboxEventPrimitivesBoundary(
  apiWorkerSource,
  aiOutboxEventPrimitivesSource,
  aiOutboxEventPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiOutboxEventPrimitives",
    "assertNoOutboxSecretFields(",
    "aiOutboxEventFromRow("
  ];
  const forbiddenWorkerFragments = [
    "function aiOutboxEventPayloadError(",
    "function aiOutboxEventStatus(",
    "function requiredOutboxAttempts(",
    "function aiOutboxPayloadObject(",
    "const outboxSecretFieldPattern",
    "const outboxPayloadMaxDepth",
    "const outboxPayloadMaxEntries",
    "function assertNoOutboxSecretFields(",
    "function aiOutboxEventFromRow("
  ];
  const requiredAiOutboxEventPrimitivesFragments = [
    "export type WorkerOutboxEventStatus",
    "export type WorkerEnterpriseOutboxEvent",
    "export type WorkerAiOutboxEventRow",
    "export function isOutboxSecretFieldName",
    "export function assertNoOutboxSecretFields",
    "export function aiOutboxEventFromRow",
    "outboxSecretFieldPattern",
    "outboxPayloadMaxDepth = 8",
    "outboxPayloadMaxEntries = 500",
    "createdAtMs > now.getTime() + 300_000",
    "status === \"sent\" && !processedAt",
    "tenantId !== tenantExternalKey"
  ];
  const requiredAiOutboxEventPrimitivesTestFragments = [
    "Worker AI outbox event primitives",
    "allows bounded payloads without secret-shaped fields",
    "rejects secret-shaped fields across casing, depth, breadth, and cycles",
    "maps valid PostgreSQL outbox rows without exposing secrets",
    "fails closed for cross-tenant, temporal, sent, and malformed rows",
    "webhookSecret",
    "accessToken",
    "processed_at: null",
    "tenant_other"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingAiOutboxEventPrimitivesFragments = requiredAiOutboxEventPrimitivesFragments.filter(
    (fragment) => !aiOutboxEventPrimitivesSource.includes(fragment)
  );
  const missingAiOutboxEventPrimitivesTestFragments = requiredAiOutboxEventPrimitivesTestFragments.filter(
    (fragment) => !aiOutboxEventPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiOutboxEventPrimitivesFragments.length ||
    missingAiOutboxEventPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-outbox-event-primitives-boundary", {
      missingAiOutboxEventPrimitivesFragments,
      missingAiOutboxEventPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-outbox-event-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiOutboxEventPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiOutboxEventPrimitivesTestPath)
  });
}

function checkApiWorkerInvitationAcceptPrimitivesBoundary(
  apiWorkerSource,
  invitationWriteModelSource,
  invitationAcceptPrimitivesSource,
  invitationAcceptPrimitivesTestSource
) {
  const requiredWriteModelFragments = [
    "./invitationAcceptPrimitives",
    "invitationAcceptPersistenceError(",
    "staff: dependencies.existingStaffFromRow(",
    "session: sessionResult.rows[0]",
    "assertWorkerInvitationAcceptedPersisted({",
    "invitationSessionCreatedAuditMetadata({",
    "invitationAcceptedAuditMetadata({"
  ];
  const forbiddenWorkerFragments = [
    "function assertWorkerInvitationAcceptedStaffPersisted(",
    "function assertWorkerInvitationAcceptedPersisted(",
    "function assertWorkerInvitationSessionPersisted(",
    "function invitationAcceptedAuditMetadata(",
    "function invitationSessionCreatedAuditMetadata("
  ];
  const requiredInvitationAcceptPrimitivesFragments = [
    "export type InvitationAcceptPersistenceErrorCode",
    "export type WorkerInvitationAcceptStaff",
    "export type WorkerInvitationAcceptInvitation",
    "export type WorkerInvitationAcceptSession",
    "export function assertWorkerInvitationAcceptedStaffPersisted",
    "export function assertWorkerInvitationAcceptedPersisted",
    "export function assertWorkerInvitationSessionPersisted",
    "export function invitationAcceptedAuditMetadata",
    "export function invitationSessionCreatedAuditMetadata",
    "worker.invitation_acceptance",
    "invitation_accept_staff_not_persisted",
    "invitation_accept_session_not_persisted"
  ];
  const requiredInvitationAcceptPrimitivesTestFragments = [
    "Worker invitation accept primitives",
    "accepts persisted active staff with invitation acceptance metadata",
    "fails closed for staff rows that do not prove active invitation acceptance",
    "accepts persisted invitation acceptance and rejects mismatched lifecycle fields",
    "accepts active persisted sessions and rejects wrong session authority",
    "builds sealed audit metadata without invitation tokens or raw session proof"
  ];
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !invitationWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingInvitationAcceptPrimitivesFragments =
    requiredInvitationAcceptPrimitivesFragments.filter(
      (fragment) => !invitationAcceptPrimitivesSource.includes(fragment)
    );
  const missingInvitationAcceptPrimitivesTestFragments =
    requiredInvitationAcceptPrimitivesTestFragments.filter(
      (fragment) => !invitationAcceptPrimitivesTestSource.includes(fragment)
    );

  if (
    missingWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingInvitationAcceptPrimitivesFragments.length ||
    missingInvitationAcceptPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-invitation-accept-primitives-boundary", {
      missingInvitationAcceptPrimitivesFragments,
      missingInvitationAcceptPrimitivesTestFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-invitation-accept-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerInvitationAcceptPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerInvitationAcceptPrimitivesTestPath)
  });
}

function checkApiWorkerAiProviderCredentialPrimitivesBoundary(
  apiWorkerSource,
  aiProviderConfigWriteModelSource,
  aiGovernanceReadModelSource,
  aiProviderCredentialPrimitivesSource,
  aiProviderCredentialPrimitivesTestSource
) {
  const workerPrimitiveUsageSource = [
    apiWorkerSource,
    aiGovernanceReadModelSource
  ].join("\n");
  const requiredWorkerFragments = [
    "./api-worker/aiProviderCredentialPrimitives",
    "aiProviderCredentialFromRow(",
    "row as ProviderCredentialRow"
  ];
  const requiredWriteModelFragments = [
    "previousResult.rows[0] as WorkerAiProviderCredentialRow"
  ];
  const forbiddenWorkerFragments = [
    "function aiProviderCredentialPayloadError(",
    "function aiProviderCredentialStatus(",
    "function aiProviderCredentialType(",
    "function aiProviderCredentialModalities(",
    "function safeAiProviderCredentialMetadata(",
    "async function aiProviderCredentialSecretPreview(",
    "async function aiProviderCredentialFromRow("
  ];
  const requiredAiProviderCredentialPrimitivesFragments = [
    "export type WorkerAiProviderCredentialResponse",
    "export type WorkerAiProviderCredentialRow",
    "export function aiProviderCredentialProviderKey",
    "export function aiProviderCredentialStatus",
    "export function aiProviderCredentialType",
    "export function aiProviderCredentialModalities",
    "export function safeAiProviderCredentialMetadata",
    "export async function aiProviderCredentialSecretPreview",
    "export async function aiProviderCredentialFromRow",
    "sha256Hex(secretRef)",
    "tenantId !== tenantExternalKey",
    "status === \"disabled\" && !disabledAt",
    "status !== \"disabled\" && disabledAt",
    "rotatedFromCredentialId && (!rotatedAt || !rotationReason)"
  ];
  const requiredAiProviderCredentialPrimitivesTestFragments = [
    "Worker AI provider credential primitives",
    "projects PostgreSQL credential rows without exposing raw secret refs",
    "normalizes secret preview schemes without leaking configured locations",
    "fails closed for tenant, lifecycle, rotation, timestamp, and field corruption",
    "validates provider keys, statuses, types, modalities, and safe metadata directly",
    "must-not-leak",
    "tenant_other",
    "plaintext",
    "anthropic",
    "AWS-KMS://alias/digentra-ai"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !workerPrimitiveUsageSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !aiProviderConfigWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    workerPrimitiveUsageSource.includes(fragment)
  );
  const missingAiProviderCredentialPrimitivesFragments = requiredAiProviderCredentialPrimitivesFragments.filter(
    (fragment) => !aiProviderCredentialPrimitivesSource.includes(fragment)
  );
  const missingAiProviderCredentialPrimitivesTestFragments = requiredAiProviderCredentialPrimitivesTestFragments.filter(
    (fragment) => !aiProviderCredentialPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiProviderCredentialPrimitivesFragments.length ||
    missingAiProviderCredentialPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-provider-credential-primitives-boundary", {
      missingAiProviderCredentialPrimitivesFragments,
      missingAiProviderCredentialPrimitivesTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-provider-credential-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiProviderCredentialPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiProviderCredentialPrimitivesTestPath)
  });
}

function checkApiWorkerAiBudgetPrimitivesBoundary(
  apiWorkerSource,
  aiBudgetPrimitivesSource,
  aiBudgetPrimitivesTestSource,
  generateResourceWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiBudgetPrimitives",
    "decimalCents(",
    "aiBudgetPolicyNumber(",
    "buildAiBudgetSummary("
  ];
  const requiredGenerateResourceWriteModelFragments = [
    "assertAiBudgetCommitRecorded(",
    "dependencies.createAuthorizationError(status, code)"
  ];
  const forbiddenWorkerFragments = [
    "function decimalCents(",
    "const aiCostPolicyDecimalStoragePattern",
    "const aiCostPolicyMaxCents",
    "function aiBudgetPolicyNumber(",
    "function aiBudgetLimitFromRows(",
    "function buildAiBudgetSummary(",
    "function assertAiBudgetCommitRecorded("
  ];
  const requiredAiBudgetPrimitivesFragments = [
    "export type WorkerAiBudgetSummary",
    "export function decimalCents",
    "export function aiBudgetPolicyNumber",
    "export function aiBudgetLimitFromRows",
    "export function buildAiBudgetSummary",
    "export function assertAiBudgetCommitRecorded",
    "aiCostPolicyDecimalStoragePattern",
    "aiCostPolicyMaxCents",
    "tenantMonthlyBudgetCents",
    "monthlyBudgetCents",
    "ai_budget_commit_exceeds_reserved_amount"
  ];
  const requiredAiBudgetPrimitivesTestFragments = [
    "Worker AI budget primitives",
    "normalizes decimal cents without accepting non-finite values",
    "enforces PostgreSQL NUMERIC(12,4) budget cost policy storage",
    "uses the strongest approved-model tenant budget limit across policy rows",
    "builds bounded budget summaries from committed and reserved usage",
    "fails closed when a budget commit update returns no guarded row",
    "1e5",
    "12.12345",
    "409:ai_budget_commit_exceeds_reserved_amount"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingGenerateResourceWriteModelFragments = requiredGenerateResourceWriteModelFragments.filter(
    (fragment) => !generateResourceWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingAiBudgetPrimitivesFragments = requiredAiBudgetPrimitivesFragments.filter(
    (fragment) => !aiBudgetPrimitivesSource.includes(fragment)
  );
  const missingAiBudgetPrimitivesTestFragments = requiredAiBudgetPrimitivesTestFragments.filter(
    (fragment) => !aiBudgetPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingGenerateResourceWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiBudgetPrimitivesFragments.length ||
    missingAiBudgetPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-budget-primitives-boundary", {
      missingAiBudgetPrimitivesFragments,
      missingAiBudgetPrimitivesTestFragments,
      missingGenerateResourceWriteModelFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-budget-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiBudgetPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiBudgetPrimitivesTestPath)
  });
}

function checkApiWorkerAiModelConfigPrimitivesBoundary(
  apiWorkerSource,
  aiModelConfigPrimitivesSource,
  aiModelConfigPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiModelConfigPrimitives",
    "aiModelConfigFromRow(",
    "row as ModelConfigRow",
    "workerAiModelConfigStatuses.has"
  ];
  const forbiddenWorkerFragments = [
    "function aiModelConfigPayloadError(",
    "function aiModelConfigProviderKey(",
    "function aiModelConfigModality(",
    "function aiModelConfigStatus(",
    "function aiModelConfigPolicyObject(",
    "function aiModelConfigFromRow(",
    "const enterpriseAiModelConfigStatuses"
  ];
  const requiredAiModelConfigPrimitivesFragments = [
    "export type WorkerAiModelConfig",
    "export type WorkerAiModelConfigRow",
    "export const workerAiModelConfigStatuses",
    "export function aiModelConfigProviderKey",
    "export function aiModelConfigModality",
    "export function aiModelConfigStatus",
    "export function aiModelConfigPolicyObject",
    "export function aiModelConfigFromRow",
    "tenantId !== tenantExternalKey",
    "capabilities: aiModelConfigPolicyObject(row.capabilities)",
    "costPolicy: aiModelConfigPolicyObject(row.cost_policy)",
    "safetyPolicy: aiModelConfigPolicyObject(row.safety_policy)"
  ];
  const requiredAiModelConfigPrimitivesTestFragments = [
    "Worker AI model config primitives",
    "projects tenant-scoped PostgreSQL model config rows",
    "allows global fallback rows without inventing tenant authority",
    "fails closed for cross-tenant, missing, malformed, and corrupt row fields",
    "validates provider, modality, status, and policy objects directly",
    "tenant_other",
    "anthropic",
    "model3d",
    "deleted",
    "invalid_ai_model_config_payload"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingAiModelConfigPrimitivesFragments = requiredAiModelConfigPrimitivesFragments.filter(
    (fragment) => !aiModelConfigPrimitivesSource.includes(fragment)
  );
  const missingAiModelConfigPrimitivesTestFragments = requiredAiModelConfigPrimitivesTestFragments.filter(
    (fragment) => !aiModelConfigPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiModelConfigPrimitivesFragments.length ||
    missingAiModelConfigPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-model-config-primitives-boundary", {
      missingAiModelConfigPrimitivesFragments,
      missingAiModelConfigPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-model-config-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiModelConfigPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiModelConfigPrimitivesTestPath)
  });
}

function checkApiWorkerAiJobPrimitivesBoundary(
  apiWorkerSource,
  aiJobPrimitivesSource,
  aiJobPrimitivesTestSource,
  aiJobSubmissionWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/aiJobPrimitives",
    "submitAiJobInputFromRequestPrimitive(request, aiJobSubmissionInputError)",
    "aiJobFromRow(row as AiJobRow, input.tenantExternalKey)"
  ];
  const requiredAiJobSubmissionWriteModelFragments = [
    "workerDefaultProviderForModality(input.jobInput.modality)"
  ];
  const forbiddenWorkerFragments = [
    "function aiJobStatus(",
    "function aiJobOptionalPositiveNumber(",
    "function aiJobOptionalNonNegativeInteger(",
    "const aiJobSubmissionAllowedKeys = new Set(",
    "const aiJobPayloadBinaryFieldPattern",
    "const aiJobPayloadInlineDataUrlPattern",
    "const aiJobPayloadMaxDepth",
    "const aiJobPayloadMaxEntries",
    "function normalizedFieldName(",
    "function assertAiJobSubmissionPayloadValue(",
    "function aiJobSubmissionPayloadObject(",
    "function aiJobSubmissionProviderKey(",
    "function aiJobSubmissionModality(",
    "function workerDefaultProviderForModality(",
    "function optionalAiJobPriority(",
    "function optionalAiJobStartTimeoutSeconds(",
    "function optionalHttpsWebhookUrl(",
    "function aiJobFromRow("
  ];
  const requiredAiJobPrimitivesFragments = [
    "export type WorkerAiJob",
    "export type WorkerSubmitAiJobInput",
    "export type WorkerAiJobRow",
    "export const workerAiJobStatuses",
    "export const workerAiJobSubmissionAllowedKeys",
    "export function aiJobStatus",
    "export function aiJobOptionalPositiveNumber",
    "export function aiJobOptionalNonNegativeInteger",
    "export function normalizedAiJobFieldName",
    "export function assertAiJobSubmissionPayloadValue",
    "export function aiJobSubmissionPayloadObject",
    "export function aiJobSubmissionProviderKey",
    "export function aiJobSubmissionModality",
    "export function workerDefaultProviderForModality",
    "export function optionalAiJobPriority",
    "export function optionalAiJobStartTimeoutSeconds",
    "export function optionalHttpsWebhookUrl",
    "export async function submitAiJobInputFromRequest",
    "export function aiJobFromRow",
    "invalid_ai_job_payload",
    "invalid_request_body",
    "isOutboxSecretFieldName(normalized)",
    "aiJobPayloadInlineDataUrlPattern.test(value.trim())",
    "createdAtMs > now.getTime() + 300_000",
    "tenantId !== tenantExternalKey"
  ];
  const requiredAiJobPrimitivesTestFragments = [
    "Worker AI job primitives",
    "projects tenant-scoped PostgreSQL AI job rows without leaking secrets",
    "fails closed for tenant, temporal, terminal-state, secret, and numeric corruption",
    "parses bounded AI job submissions and preserves caller-owned errors",
    "rejects malformed request bodies before route, idempotency, budget, or provider work",
    "bounds recursive payload inspection for cycles and breadth",
    "tenant_other",
    "imageBase64",
    "data:image/png;base64",
    "invalid_request_body"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingAiJobPrimitivesFragments = requiredAiJobPrimitivesFragments.filter(
    (fragment) => !aiJobPrimitivesSource.includes(fragment)
  );
  const missingAiJobPrimitivesTestFragments = requiredAiJobPrimitivesTestFragments.filter(
    (fragment) => !aiJobPrimitivesTestSource.includes(fragment)
  );
  const missingAiJobSubmissionWriteModelFragments =
    requiredAiJobSubmissionWriteModelFragments.filter(
      (fragment) => !aiJobSubmissionWriteModelSource.includes(fragment)
    );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiJobPrimitivesFragments.length ||
    missingAiJobPrimitivesTestFragments.length ||
    missingAiJobSubmissionWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-job-primitives-boundary", {
      missingAiJobPrimitivesFragments,
      missingAiJobPrimitivesTestFragments,
      missingAiJobSubmissionWriteModelFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-job-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiJobPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiJobPrimitivesTestPath)
  });
}

function checkApiWorkerAiOperationsEvidencePrimitivesBoundary(
  apiWorkerSource,
  aiGovernanceReadModelSource,
  aiOperationsEvidencePrimitivesSource,
  aiOperationsEvidencePrimitivesTestSource
) {
  const workerPrimitiveUsageSource = [
    apiWorkerSource,
    aiGovernanceReadModelSource
  ].join("\n");
  const requiredWorkerFragments = [
    "./api-worker/aiOperationsEvidencePrimitives",
    "aiOperationsEvidenceRowFromQueryRow(row)",
    "aiOperationsEvidenceFromRow(",
    "buildAiOperationsEvidenceExport({",
    "aiOperationsEvidenceRecordTypeByCategory[input.filters.category]",
    "...dependencies.aiOperationsEvidenceRecordTypes"
  ];
  const forbiddenWorkerFragments = [
    "function aiOperationsEvidenceCategory(",
    "function aiOperationsEvidenceRecordType(",
    "function aiOperationsEvidenceStatus(",
    "function aiOperationsEvidenceSeverity(",
    "function aiOperationsEvidenceChecks(",
    "function aiOperationsEvidenceSourceReport(",
    "async function aiOperationsEvidenceFromRow(",
    "function emptyAiOperationsEvidenceCategorySummary(",
    "function aiOperationsEvidenceChecklistForProfile(",
    "function buildAiOperationsEvidenceExport(",
    "const aiOperationsEvidenceRecordTypes = [",
    "const aiOperationsEvidenceRecordTypeByCategory = {"
  ];
  const requiredAiOperationsEvidencePrimitivesFragments = [
    "export type WorkerAiOperationsEvidenceRecord",
    "export type WorkerAiOperationsEvidenceRow",
    "export const workerAiOperationsEvidenceRecordTypes",
    "ai_provider_failover_evidence",
    "export const workerAiOperationsEvidenceRecordTypeByCategory",
    "export const workerAiOperationsEvidenceCategoryByRecordType",
    "export const workerAiOperationsEvidenceStatuses",
    "export const workerAiOperationsEvidenceExportProfiles",
    "export function aiOperationsEvidenceRowFromQueryRow",
    "export function aiOperationsEvidenceCategory",
    "export function aiOperationsEvidenceChecks",
    "export function aiOperationsEvidenceSourceReport",
    "export async function aiOperationsEvidenceFromRow",
    "export function buildAiOperationsEvidenceExport",
    "operational_record_payload_digest_mismatch",
    "tenantId !== tenantExternalKey",
    "payload.sourceAction !== \"ai_operations_evidence_archive\"",
    "payload.sourceEntityType !== \"enterprise_readiness_report\""
  ];
  const requiredAiOperationsEvidencePrimitivesTestFragments = [
    "Worker AI operations evidence primitives",
    "projects digest-sealed tenant evidence rows",
    "fails closed for digest, tenant, category, source, and temporal corruption",
    "normalizes query rows and validates enum-like evidence fields",
    "builds incident and procurement export summaries without mutating evidence",
    "operational_record_payload_digest_mismatch",
    "tenant_other",
    "manual_upload",
    "incident commander",
    "procurement"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !workerPrimitiveUsageSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    workerPrimitiveUsageSource.includes(fragment)
  );
  const missingAiOperationsEvidencePrimitivesFragments =
    requiredAiOperationsEvidencePrimitivesFragments.filter(
      (fragment) => !aiOperationsEvidencePrimitivesSource.includes(fragment)
    );
  const missingAiOperationsEvidencePrimitivesTestFragments =
    requiredAiOperationsEvidencePrimitivesTestFragments.filter(
      (fragment) => !aiOperationsEvidencePrimitivesTestSource.includes(fragment)
    );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiOperationsEvidencePrimitivesFragments.length ||
    missingAiOperationsEvidencePrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-operations-evidence-primitives-boundary", {
      missingAiOperationsEvidencePrimitivesFragments,
      missingAiOperationsEvidencePrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-operations-evidence-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiOperationsEvidencePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiOperationsEvidencePrimitivesTestPath)
  });
}

function checkApiWorkerAiProviderObservabilityPrimitivesBoundary(
  apiWorkerSource,
  aiGovernanceReadModelSource,
  aiProviderObservabilityPrimitivesSource,
  aiProviderObservabilityPrimitivesTestSource
) {
  const workerPrimitiveUsageSource = [
    apiWorkerSource,
    aiGovernanceReadModelSource
  ].join("\n");
  const requiredWorkerFragments = [
    "./api-worker/aiProviderObservabilityPrimitives",
    "buildAiProviderObservabilityReport({",
    "jobs: jobsResult.rows.map((row) =>",
    "modelConfigs: configsResult.rows.map((row) =>"
  ];
  const forbiddenWorkerFragments = [
    "function modelObservabilityKey(",
    "function modelObservabilityKeyParts(",
    "function numericPolicyValue(",
    "function policyForObservedModel(",
    "function observedQuantile(",
    "function observedAverage(",
    "function roundedRatio(",
    "function providerSlaStatus(",
    "function expectedCostCentsForObservedJob(",
    "function costAnomalyForObservedJob(",
    "function buildAiProviderObservabilityReport(",
    "const defaultProviderObservabilityPolicy",
    "const enterpriseAiProviderSlaStatuses"
  ];
  const requiredAiProviderObservabilityPrimitivesFragments = [
    "export type WorkerAiProviderObservabilityReport",
    "export type WorkerAiObservedJob",
    "export const workerAiProviderSlaStatuses",
    "export const defaultProviderObservabilityPolicy",
    "export function modelObservabilityKey",
    "export function modelObservabilityKeyParts",
    "export function numericPolicyValue",
    "export function policyForObservedModel",
    "export function observedQuantile",
    "export function observedAverage",
    "export function roundedRatio",
    "export function providerSlaStatus",
    "export function expectedCostCentsForObservedJob",
    "export function costAnomalyForObservedJob",
    "export function buildAiProviderObservabilityReport",
    "invalid_ai_provider_observability_payload",
    "Review model cost policy, provider billing evidence",
    "SLA breach before approving additional production traffic"
  ];
  const requiredAiProviderObservabilityPrimitivesTestFragments = [
    "Worker AI provider observability primitives",
    "builds deterministic SLA metrics and critical cost anomalies",
    "classifies insufficient, degraded, breached, and on-track SLA states",
    "normalizes policies, ratios, quantiles, averages, keys, and expected costs",
    "orders model metrics and anomalies deterministically",
    "costAnomalyForObservedJob({",
    "job_openai_critical",
    "job_google_warning"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !workerPrimitiveUsageSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    workerPrimitiveUsageSource.includes(fragment)
  );
  const missingAiProviderObservabilityPrimitivesFragments =
    requiredAiProviderObservabilityPrimitivesFragments.filter(
      (fragment) => !aiProviderObservabilityPrimitivesSource.includes(fragment)
    );
  const missingAiProviderObservabilityPrimitivesTestFragments =
    requiredAiProviderObservabilityPrimitivesTestFragments.filter(
      (fragment) => !aiProviderObservabilityPrimitivesTestSource.includes(fragment)
    );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingAiProviderObservabilityPrimitivesFragments.length ||
    missingAiProviderObservabilityPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-provider-observability-primitives-boundary", {
      missingAiProviderObservabilityPrimitivesFragments,
      missingAiProviderObservabilityPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-provider-observability-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerAiProviderObservabilityPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAiProviderObservabilityPrimitivesTestPath)
  });
}

function checkApiWorkerApprovalSubmissionPrimitivesBoundary(
  apiWorkerSource,
  approvalSubmissionPrimitivesSource,
  approvalSubmissionPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/approvalSubmissionPrimitives",
    "approvalSubmissionInputFromRequestPrimitive(request, approvalSubmissionInvalidRequest)",
    "assertApprovalSubmissionKeysPrimitive(value, allowedKeys, approvalSubmissionInvalidRequest)",
    "approvalSubmissionTextPrimitive(input, approvalSubmissionInvalidRequest)",
    "approvalSubmissionIdPrimitive(value, approvalSubmissionInvalidRequest)",
    "approvalSubmissionOptionalIdPrimitive(value, approvalSubmissionInvalidRequest)"
  ];
  const forbiddenWorkerFragments = [
    "const approvalSubmissionBodyKeys = new Set(",
    "const approvalSubmissionResourceKeys = new Set(",
    "const approvalSubmissionResourceInputKeys = new Set(",
    "function approvalSubmissionSetValue",
    "function approvalSubmissionRecordArray",
    "function approvalSubmissionStringList",
    "function approvalSubmissionResourceInput",
    "function approvalSubmissionGeneratedResource"
  ];
  const requiredApprovalSubmissionPrimitivesFragments = [
    "export type GeneratedResource",
    "export type WorkerApprovalSubmissionInput",
    "export const approvalSubmissionResourceTypes",
    "export const approvalSubmissionSubjects",
    "export const approvalSubmissionSafeTextPattern",
    "export function assertApprovalSubmissionKeys",
    "export function approvalSubmissionText",
    "export function approvalSubmissionId",
    "export function approvalSubmissionOptionalId",
    "export function approvalSubmissionGeneratedResource",
    "export async function approvalSubmissionInputFromRequest",
    "createdAtMs > Date.now() + 300_000",
    "input.resourceType !== resourceType || input.subject !== subject",
    "input.requestType === \"template_version\""
  ];
  const requiredApprovalSubmissionPrimitivesTestFragments = [
    "Worker approval submission primitives",
    "parses bounded approval submission request bodies",
    "fails closed for invalid keys, content type, timestamps, and resource mismatches",
    "enforces template-version submission invariants",
    "keeps approval validators reusable without admitting unsafe text or ids",
    "preserves caller-owned Worker error factories",
    "worker_style_invalid_request_body",
    "bad\\u0000text",
    "template_version"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingApprovalSubmissionPrimitivesFragments = requiredApprovalSubmissionPrimitivesFragments.filter(
    (fragment) => !approvalSubmissionPrimitivesSource.includes(fragment)
  );
  const missingApprovalSubmissionPrimitivesTestFragments = requiredApprovalSubmissionPrimitivesTestFragments.filter(
    (fragment) => !approvalSubmissionPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingApprovalSubmissionPrimitivesFragments.length ||
    missingApprovalSubmissionPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-approval-submission-primitives-boundary", {
      missingApprovalSubmissionPrimitivesFragments,
      missingApprovalSubmissionPrimitivesTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-approval-submission-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerApprovalSubmissionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerApprovalSubmissionPrimitivesTestPath)
  });
}

function checkApiWorkerApprovalStatusPrimitivesBoundary(
  apiWorkerSource,
  approvalStatusPrimitivesSource,
  approvalStatusPrimitivesTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/approvalStatusPrimitives",
    "approvalStatusFromRequest: approvalStatusInputFromRequest",
    "approvalStatuses.has(candidate as ApprovalStatus)",
    "approvalStatuses.has(status as ApprovalStatus)"
  ];
  const forbiddenWorkerFragments = [
    "type ApprovalStatus =",
    "type ApprovalStatusInput =",
    "const approvalStatuses =",
    "async function approvalStatusInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type ApprovalStatus =",
    "export type ApprovalStatusInput =",
    "export const approvalStatuses: ReadonlySet<ApprovalStatus>",
    "\"pending\"",
    "\"approved\"",
    "\"changes_requested\"",
    "\"rejected\"",
    "export async function approvalStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\"",
    "approvalStatuses.has(parsed.status as ApprovalStatus)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker approval status primitives",
    "owns the complete read-only approval status vocabulary",
    "accepts every supported approval status",
    "rejects missing, null, non-string, unsupported, and unknown fields",
    "tenantId: \"spoofed\"",
    "rejects malformed and non-object JSON bodies",
    "enforces JSON content type and declared request bounds",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !approvalStatusPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !approvalStatusPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-approval-status-primitives-boundary", {
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-approval-status-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerApprovalStatusPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerApprovalStatusPrimitivesTestPath)
  });
}

function checkApiWorkerAssignmentDeliveryPrimitivesBoundary(
  apiWorkerSource,
  submissionWriteModelSource,
  assignmentDeliveryPrimitivesSource,
  assignmentDeliveryPrimitivesTestSource,
  lmsReadinessPrimitivesSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerAssignmentDeliveryInput =",
    "function assignmentDeliveryPayloadError(",
    "function assignmentLmsSyncPayloadError(",
    "function optionalAssignmentDeliveryNote(",
    "async function assignmentDeliveryInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./approvalSubmissionPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAssignmentDeliveryInput =",
    "export function assignmentDeliveryPayloadError(",
    "export function assignmentLmsSyncPayloadError(",
    "export function optionalAssignmentDeliveryNote(",
    "export async function assignmentDeliveryInputFromRequest("
  ];
  const requiredTestFragments = [
    "Worker assignment delivery primitives",
    "preserves both delivery and LMS error identities",
    "normalizes optional delivery notes at exact safe-text boundaries",
    "accepts every supported delivery action and normalizes notes",
    "omits absent and blank optional notes",
    "rejects unsupported actions, unknown keys, and missing fields",
    "rejects malformed, non-object, and non-JSON bodies",
    "accepts Content-Length 4096 and rejects larger declarations",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const unsafeWriteModelFragments = ["export type WorkerAssignmentDeliveryInput ="]
    .filter((fragment) => submissionWriteModelSource.includes(fragment));
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !assignmentDeliveryPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !assignmentDeliveryPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/submissionWriteModel.ts",
    submissionWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentDeliveryPrimitives.ts",
    assignmentDeliveryPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const lmsReadinessPrimitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/lmsReadinessPrimitives.ts",
    lmsReadinessPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeFixtureAst = ts.createSourceFile(
    "assignment-delivery-type-only-runtime-fixture.ts",
    'import { type assignmentDeliveryInputFromRequest } from "./api-worker/assignmentDeliveryPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongRouteFixtureAst = ts.createSourceFile(
    "assignment-delivery-wrong-route-fixture.ts",
    `registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentLmsSyncInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const duplicateRouteFixtureAst = ts.createSourceFile(
    "assignment-delivery-duplicate-route-fixture.ts",
    `registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentDeliveryInputFromRequest
});
registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentLmsSyncInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const spreadOverrideRouteFixtureAst = ts.createSourceFile(
    "assignment-delivery-spread-override-route-fixture.ts",
    `registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentDeliveryInputFromRequest,
  ...{ inputFromRequest: assignmentLmsSyncInputFromRequest }
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const computedOverrideRouteFixtureAst = ts.createSourceFile(
    "assignment-delivery-computed-override-route-fixture.ts",
    `registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentDeliveryInputFromRequest,
  ["inputFrom" + "Request"]: assignmentLmsSyncInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const duplicatePropertyRouteFixtureAst = ts.createSourceFile(
    "assignment-delivery-duplicate-property-route-fixture.ts",
    `registerWorkerAssignmentDeliveryWriteRoutes(app, {
  inputFromRequest: assignmentDeliveryInputFromRequest,
  "inputFromRequest": assignmentLmsSyncInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const aliasedReExportFixtureAst = ts.createSourceFile(
    "assignment-delivery-aliased-reexport-fixture.ts",
    'export type { OtherInput as WorkerAssignmentDeliveryInput } from "./assignmentDeliveryPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const mutatedDeclarationFixtureAst = ts.createSourceFile(
    "assignment-delivery-mutated-declaration-fixture.ts",
    `export async function assignmentDeliveryInputFromRequest(request: Request) {
  return { action: "publish", note: await request.text() };
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some((statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) =>
        (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
        element.name.text === binding &&
        (element.propertyName?.text ?? element.name.text) === binding
      )
    );
  }

  function hasTypeReExport(ast, modulePath, name) {
    return ast.statements.some((statement) =>
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.exportClause.elements.some((element) =>
        (statement.isTypeOnly || element.isTypeOnly) &&
        element.name.text === name &&
        (element.propertyName?.text ?? element.name.text) === name
      )
    );
  }

  function hasExactRouteWiring(ast, parserName) {
    let registrationCount = 0;
    let canonicalParserCount = 0;
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "registerWorkerAssignmentDeliveryWriteRoutes"
      ) {
        registrationCount += 1;
        if (node.arguments.length >= 2 && ts.isObjectLiteralExpression(node.arguments[1])) {
          const properties = node.arguments[1].properties;
          const hasSpread = properties.some(ts.isSpreadAssignment);
          const hasComputedProperty = properties.some((property) =>
            "name" in property &&
            property.name !== undefined &&
            ts.isComputedPropertyName(property.name)
          );
          const inputProperties = properties.filter((property) =>
            "name" in property &&
            property.name !== undefined &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest"))
          );
          const inputProperty = inputProperties[0];
          const canonical =
            !hasSpread &&
            !hasComputedProperty &&
            inputProperties.length === 1 &&
            inputProperty !== undefined &&
            ts.isPropertyAssignment(inputProperty) &&
            ts.isIdentifier(inputProperty.initializer) &&
            inputProperty.initializer.text === parserName;
          if (canonical) canonicalParserCount += 1;
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    return registrationCount === 1 && canonicalParserCount === 1;
  }

  const expectedDeclarationDigests = {
    WorkerAssignmentDeliveryInput:
      "e453f56f970c9aa5fccdee21dac8299a352273f4d1d847f154374b9f52de12e9",
    assignmentDeliveryPayloadError:
      "3cb4732cbd66595ed67e616eec66f19ba9189d9ce4859213331ada5328093c93",
    assignmentLmsSyncPayloadError:
      "a0aa96d1c9539f6b5dc751063c3d494a45431dd57dcbdbcf4f6ba5be3a1e3bad",
    optionalAssignmentDeliveryNote:
      "65c18780be9dde53d6006ff7703138117b9716c1c6ee3d406cd1a5ff1a056bcd",
    assignmentDeliveryInputFromRequest:
      "05a4a74286f36ec910ecf6426e4b63806f8d283d479e25e931590c05c8e21731"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(ast, name) {
    const declaration = ast.statements.find((statement) =>
      (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
      statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, ast)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (lmsReadinessPrimitivesAst.parseDiagnostics.length) {
    astFailures.push("lms_readiness_primitives_parse_diagnostics");
  }

  for (const [modulePath, binding] of [
    ["./approvalSubmissionPrimitives", "approvalSubmissionSafeTextPattern"],
    ["./requestPrimitives", "isRecord"],
    ["./workerErrors", "WorkerAuthorizationError"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }

  for (const binding of [
    "assignmentDeliveryInputFromRequest",
    "assignmentDeliveryPayloadError",
    "assignmentLmsSyncPayloadError"
  ]) {
    if (!hasNamedImport(
      workerAst,
      "./api-worker/assignmentDeliveryPrimitives",
      binding,
      false
    )) astFailures.push(`worker_runtime_import_missing:${binding}`);
  }
  if (!hasNamedImport(
    lmsReadinessPrimitivesAst,
    "./assignmentDeliveryPrimitives",
    "optionalAssignmentDeliveryNote",
    false
  )) astFailures.push("lms_readiness_optional_note_import_missing");
  if (!hasNamedImport(
    workerAst,
    "./api-worker/assignmentDeliveryPrimitives",
    "WorkerAssignmentDeliveryInput",
    true
  )) astFailures.push("worker_type_import_missing");
  if (hasNamedImport(
    typeOnlyRuntimeFixtureAst,
    "./api-worker/assignmentDeliveryPrimitives",
    "assignmentDeliveryInputFromRequest",
    false
  )) astFailures.push("runtime_import_type_only_false_positive");
  if (!hasNamedImport(
    writeModelAst,
    "./assignmentDeliveryPrimitives",
    "WorkerAssignmentDeliveryInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./assignmentDeliveryPrimitives",
    "WorkerAssignmentDeliveryInput"
  )) astFailures.push("write_model_type_reexport_missing");
  if (hasTypeReExport(
    aliasedReExportFixtureAst,
    "./assignmentDeliveryPrimitives",
    "WorkerAssignmentDeliveryInput"
  )) astFailures.push("type_reexport_alias_false_positive");
  if (!hasExactRouteWiring(workerAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_missing");
  }
  if (hasExactRouteWiring(wrongRouteFixtureAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_wrong_parser_false_positive");
  }
  if (hasExactRouteWiring(duplicateRouteFixtureAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_duplicate_false_positive");
  }
  if (hasExactRouteWiring(spreadOverrideRouteFixtureAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_spread_override_false_positive");
  }
  if (hasExactRouteWiring(computedOverrideRouteFixtureAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_computed_override_false_positive");
  }
  if (hasExactRouteWiring(duplicatePropertyRouteFixtureAst, "assignmentDeliveryInputFromRequest")) {
    astFailures.push("route_wiring_duplicate_property_false_positive");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(primitivesAst, name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }
  if (
    declarationDigest(mutatedDeclarationFixtureAst, "assignmentDeliveryInputFromRequest") ===
    expectedDeclarationDigests.assignmentDeliveryInputFromRequest
  ) astFailures.push("declaration_digest_mutation_false_positive");

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-delivery-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-delivery-primitives-boundary", {
    astValidated: true,
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    module: path.relative(rootDir, apiWorkerAssignmentDeliveryPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAssignmentDeliveryPrimitivesTestPath)
  });
}

function staticStringExpressionValue(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isParenthesizedExpression(node)) {
    return staticStringExpressionValue(node.expression);
  }
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) return staticStringExpressionValue(node.expression);
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = staticStringExpressionValue(node.left);
    const right = staticStringExpressionValue(node.right);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const expression = staticStringExpressionValue(span.expression);
      if (expression === undefined) return undefined;
      value += expression + span.literal.text;
    }
    return value;
  }
  return undefined;
}

function staticPropertyNamesForExpression(checker, node) {
  const syntaxValue = staticStringExpressionValue(node);
  if (syntaxValue !== undefined) return [syntaxValue];

  const type = checker.getTypeAtLocation(node);
  const candidates = type.isUnion() ? type.types : [type];
  return [
    ...new Set(
      candidates
        .filter((candidate) => candidate.isStringLiteral())
        .map((candidate) => candidate.value)
    )
  ];
}

let cloudflareTypeOwnershipProgramContextCache;

function exactTypeUseSiteMapEvidence(expectedUseSitesByFile = {}, references = []) {
  const expectedUseSites = new Map();
  const malformedExpectations = [];
  for (const [file, useSites] of Object.entries(expectedUseSitesByFile)) {
    if (
      !file ||
      !Array.isArray(useSites) ||
      useSites.some((useSite) => typeof useSite !== "string" || !useSite)
    ) {
      malformedExpectations.push({ file, useSites });
      continue;
    }
    expectedUseSites.set(file, useSites);
  }
  const actualUseSites = new Map();
  const malformedReferences = [];

  for (const reference of references) {
    if (
      typeof reference?.file !== "string" ||
      !reference.file ||
      typeof reference?.useSite !== "string" ||
      !reference.useSite
    ) {
      malformedReferences.push(reference);
      continue;
    }
    const entries = actualUseSites.get(reference.file) ?? [];
    entries.push(reference.useSite);
    actualUseSites.set(reference.file, entries);
  }

  const useSiteMismatches = [];
  for (const [file, expectedEntries] of expectedUseSites) {
    const actualEntries = actualUseSites.get(file) ?? [];
    const expectedCounts = new Map();
    const actualCounts = new Map();
    for (const useSite of expectedEntries) {
      expectedCounts.set(useSite, (expectedCounts.get(useSite) ?? 0) + 1);
    }
    for (const useSite of actualEntries) {
      actualCounts.set(useSite, (actualCounts.get(useSite) ?? 0) + 1);
    }
    const missingUseSites = [...expectedCounts].flatMap(([useSite, count]) =>
      Array.from(
        { length: Math.max(0, count - (actualCounts.get(useSite) ?? 0)) },
        () => useSite
      )
    );
    const unexpectedUseSites = [...actualCounts].flatMap(([useSite, count]) =>
      Array.from(
        { length: Math.max(0, count - (expectedCounts.get(useSite) ?? 0)) },
        () => useSite
      )
    );
    if (missingUseSites.length || unexpectedUseSites.length) {
      useSiteMismatches.push({ file, missingUseSites, unexpectedUseSites });
    }
  }
  const unexpectedUsageFiles = [...actualUseSites.keys()].filter(
    (file) => !expectedUseSites.has(file)
  );

  return {
    actualUseSites: Object.fromEntries(actualUseSites),
    malformedExpectations,
    malformedReferences,
    unexpectedUsageFiles,
    useSiteMismatches,
    valid:
      malformedExpectations.length === 0 &&
      malformedReferences.length === 0 &&
      unexpectedUsageFiles.length === 0 &&
      useSiteMismatches.length === 0
  };
}

function exactTypeUseSiteMapEvidenceSelfTest() {
  const expected = {
    "consumer-a.ts": ["site-a", "site-b", "site-b"],
    "consumer-b.ts": ["site-c"]
  };
  const valid = exactTypeUseSiteMapEvidence(expected, [
    { file: "consumer-b.ts", useSite: "site-c" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-a.ts", useSite: "site-a" },
    { file: "consumer-a.ts", useSite: "site-b" }
  ]);
  const missingDuplicate = exactTypeUseSiteMapEvidence(expected, [
    { file: "consumer-a.ts", useSite: "site-a" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-b.ts", useSite: "site-c" }
  ]);
  const unexpectedDuplicate = exactTypeUseSiteMapEvidence(expected, [
    { file: "consumer-a.ts", useSite: "site-a" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-b.ts", useSite: "site-c" }
  ]);
  const unexpectedFile = exactTypeUseSiteMapEvidence(expected, [
    { file: "consumer-a.ts", useSite: "site-a" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-a.ts", useSite: "site-b" },
    { file: "consumer-b.ts", useSite: "site-c" },
    { file: "consumer-c.ts", useSite: "site-d" }
  ]);
  const malformed = exactTypeUseSiteMapEvidence(expected, [
    { file: "consumer-a.ts" }
  ]);
  const malformedExpectation = exactTypeUseSiteMapEvidence(
    { "consumer-a.ts": "site-a" },
    []
  );
  const emptyDefault = exactTypeUseSiteMapEvidence(undefined, []);
  const defaultRejectsWrappedUse = exactTypeUseSiteMapEvidence(undefined, [
    { file: "consumer-a.ts", useSite: "site-a" }
  ]);

  return (
    valid.valid &&
    valid.useSiteMismatches.length === 0 &&
    valid.unexpectedUsageFiles.length === 0 &&
    !missingDuplicate.valid &&
    missingDuplicate.useSiteMismatches[0]?.missingUseSites.length === 1 &&
    !unexpectedDuplicate.valid &&
    unexpectedDuplicate.useSiteMismatches[0]?.unexpectedUseSites.length === 1 &&
    !unexpectedFile.valid &&
    unexpectedFile.unexpectedUsageFiles[0] === "consumer-c.ts" &&
    !malformed.valid &&
    malformed.malformedReferences.length === 1 &&
    !malformedExpectation.valid &&
    malformedExpectation.malformedExpectations.length === 1 &&
    emptyDefault.valid &&
    !defaultRejectsWrappedUse.valid
  );
}

function canonicalTypeUseSiteNodeSegment(node) {
  if (ts.isSourceFile(node)) return undefined;
  if (ts.isBlock(node)) return "Block";
  if (ts.isTypeLiteralNode(node)) return "TypeLiteral";
  if (ts.isFunctionTypeNode(node)) return "FunctionType";
  if (ts.isCallSignatureDeclaration(node)) return "CallSignature";
  if (ts.isConstructSignatureDeclaration(node)) return "ConstructSignature";
  if (ts.isArrowFunction(node)) return "ArrowFunction";
  const supported =
    ts.isTypeAliasDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isMethodSignature(node) ||
    ts.isPropertySignature(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isVariableDeclaration(node) ||
    ts.isParameter(node);
  if (
    !supported ||
    !node.name ||
    (!ts.isIdentifier(node.name) &&
      !ts.isStringLiteral(node.name) &&
      !ts.isNumericLiteral(node.name))
  ) return ts.SyntaxKind[node.kind];
  const declarationIdentity = ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isMethodDeclaration(node)
    ? node.body
      ? "#implementation"
      : "#overload"
    : ts.isMethodSignature(node)
      ? "#signature"
      : "";
  return `${ts.SyntaxKind[node.kind]}:${node.name.text}${declarationIdentity}`;
}

function canonicalTypeUseSiteIdentitySelfTest() {
  const ast = ts.createSourceFile(
    "canonical-type-use-site-fixture.ts",
    `type Canonical = {};
type Shadow = {};
function overloaded(input: Canonical): void;
function overloaded(input: Shadow): void {}
function createModel(): void {
  {
    function mutate(input: Canonical): void {}
  }
  switch (1) {
    case 1:
      function mutate(input: Canonical): void {}
  }
  function mutate(input: Shadow): void {}
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const ancestry = [];
  const useSites = [];
  function visit(node) {
    ancestry.push(node);
    if (ts.isTypeReferenceNode(node)) {
      useSites.push(
        ancestry
          .slice(0, -1)
          .map(canonicalTypeUseSiteNodeSegment)
          .filter(Boolean)
          .join("/")
      );
    }
    ts.forEachChild(node, visit);
    ancestry.pop();
  }
  visit(ast);
  return (
    useSites.length === 5 &&
    useSites[0] ===
      "FunctionDeclaration:overloaded#overload/Parameter:input" &&
    useSites[1] ===
      "FunctionDeclaration:overloaded#implementation/Parameter:input" &&
    useSites[2] ===
      "FunctionDeclaration:createModel#implementation/Block/Block/FunctionDeclaration:mutate#implementation/Parameter:input" &&
    useSites[3] ===
      "FunctionDeclaration:createModel#implementation/Block/SwitchStatement/CaseBlock/CaseClause/FunctionDeclaration:mutate#implementation/Parameter:input" &&
    useSites[4] ===
      "FunctionDeclaration:createModel#implementation/Block/FunctionDeclaration:mutate#implementation/Parameter:input"
  );
}

function cloudflareTypeOwnershipProgramContext() {
  if (cloudflareTypeOwnershipProgramContextCache) {
    return cloudflareTypeOwnershipProgramContextCache;
  }

  const tsConfigPath = path.join(rootDir, "tsconfig.json");
  const configFile = ts.readConfigFile(tsConfigPath, ts.sys.readFile);
  if (configFile.error) {
    cloudflareTypeOwnershipProgramContextCache = { error: "tsconfig_read_failed" };
    return cloudflareTypeOwnershipProgramContextCache;
  }
  const parsedConfig = ts.parseJsonConfigFileContent(configFile.config, ts.sys, rootDir);
  const cloudflareRoot = path.join(rootDir, "cloudflare");
  const rootNames = ts.sys
    .readDirectory(cloudflareRoot, [".ts"], undefined, ["**/*.ts"])
    .filter((filePath) => !filePath.endsWith(".test.ts"));
  const program = ts.createProgram(rootNames, {
    ...parsedConfig.options,
    noEmit: true,
    skipLibCheck: true
  });
  cloudflareTypeOwnershipProgramContextCache = {
    checker: program.getTypeChecker(),
    cloudflareRoot,
    program
  };
  return cloudflareTypeOwnershipProgramContextCache;
}

function canonicalCloudflareTypeOwnershipEvidence(input) {
  try {
    const context = cloudflareTypeOwnershipProgramContext();
    if (context.error || !context.program || !context.checker || !context.cloudflareRoot) {
      return {
        error: context.error ?? "program_context_missing",
        valid: false
      };
    }
    const { checker, cloudflareRoot, program } = context;
    const canonicalModulePath = path.join(rootDir, input.canonicalModulePath);
    const canonicalModule = program.getSourceFile(canonicalModulePath);
    const canonicalModuleSymbol = canonicalModule
      ? checker.getSymbolAtLocation(canonicalModule)
      : undefined;
    const canonicalExport = canonicalModuleSymbol
      ? checker
          .getExportsOfModule(canonicalModuleSymbol)
          .find((symbol) => symbol.name === input.typeName)
      : undefined;
    if (!canonicalModule || !canonicalExport) {
      return {
        canonicalModuleFound: Boolean(canonicalModule),
        canonicalTypeExportFound: Boolean(canonicalExport),
        valid: false
      };
    }

    function unaliasedSymbol(symbol) {
      let current = symbol;
      const seen = new Set();
      while (current && (current.flags & ts.SymbolFlags.Alias) !== 0) {
        if (seen.has(current)) return undefined;
        seen.add(current);
        const next = checker.getAliasedSymbol(current);
        if (!next || next === current) break;
        current = next;
      }
      return current;
    }

    const canonicalDeclarations = (canonicalExport.declarations ?? [])
      .filter(
        (declaration) =>
          ts.isTypeAliasDeclaration(declaration) &&
          path.resolve(declaration.getSourceFile().fileName) === path.resolve(canonicalModulePath)
      )
      .map((declaration) => {
        const position = declaration
          .getSourceFile()
          .getLineAndCharacterOfPosition(declaration.getStart());
        return {
          file: path.relative(rootDir, declaration.getSourceFile().fileName),
          line: position.line + 1
        };
      });
    const canonicalReferences = [];
    const canonicalTypeUseSites = [];
    const wrappedCanonicalTypeUseSites = [];
    const unexpectedCanonicalReferences = [];
    const unexpectedReferences = [];
    const cloudflarePrefix = path.resolve(cloudflareRoot) + path.sep;
    const expectedConsumerTypeUseSites = new Map(
      Object.entries(input.consumerTypeUseSites)
    );
    const allowedCanonicalReferenceFiles = new Set([
      input.canonicalModulePath,
      ...expectedConsumerTypeUseSites.keys()
    ]);

    for (const sourceFile of program.getSourceFiles()) {
      const resolvedSourcePath = path.resolve(sourceFile.fileName);
      if (
        !resolvedSourcePath.startsWith(cloudflarePrefix) ||
        sourceFile.fileName.endsWith(".test.ts")
      ) continue;
      const relativeFile = path.relative(rootDir, sourceFile.fileName);
      const ancestry = [];

      function recordCanonicalReference(node, kind, useSite) {
        const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        const reference = {
          file: relativeFile,
          kind,
          line: position.line + 1,
          ...(useSite ? { useSite } : {})
        };
        canonicalReferences.push(reference);
        if (!allowedCanonicalReferenceFiles.has(relativeFile)) {
          unexpectedCanonicalReferences.push(reference);
        }
        if (useSite) canonicalTypeUseSites.push(reference);
        return reference;
      }

      function visit(node) {
        ancestry.push(node);
        if (ts.isTypeReferenceNode(node)) {
          const symbol = checker.getSymbolAtLocation(node.typeName);
          if (unaliasedSymbol(symbol) === canonicalExport) {
            const useSite = ancestry
              .slice(0, -1)
              .map(canonicalTypeUseSiteNodeSegment)
              .filter(Boolean)
              .join("/");
            const reference = recordCanonicalReference(
              node.typeName,
              "TypeReference",
              useSite
            );
            if (relativeFile !== input.canonicalModulePath) {
              const annotationOwner = ancestry
                .slice(0, -1)
                .reverse()
                .find(
                  (ancestor) =>
                    (ts.isPropertySignature(ancestor) ||
                      ts.isParameter(ancestor) ||
                      ts.isVariableDeclaration(ancestor) ||
                      ts.isPropertyDeclaration(ancestor)) &&
                    ancestor.type
                );
              if (!annotationOwner || annotationOwner.type !== node) {
                wrappedCanonicalTypeUseSites.push(reference);
              }
            }
          } else if (
            ts.isIdentifier(node.typeName) &&
            node.typeName.text === input.typeName
          ) {
            const position = sourceFile.getLineAndCharacterOfPosition(
              node.typeName.getStart(sourceFile)
            );
            unexpectedReferences.push({
              file: relativeFile,
              kind: "TypeReference",
              line: position.line + 1
            });
          }
        } else if (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) {
          const symbol = checker.getSymbolAtLocation(node.name);
          if (unaliasedSymbol(symbol) === canonicalExport) {
            recordCanonicalReference(
              node.name,
              ts.isImportSpecifier(node) ? "ImportSpecifier" : "ExportSpecifier"
            );
          }
        } else if (
          ts.isIdentifier(node) &&
          node.text === input.typeName &&
          (ts.isTypeAliasDeclaration(node.parent) ||
            ts.isInterfaceDeclaration(node.parent) ||
            ts.isClassDeclaration(node.parent))
        ) {
          const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          const symbol = checker.getSymbolAtLocation(node);
          if (unaliasedSymbol(symbol) === canonicalExport) {
            recordCanonicalReference(node, ts.SyntaxKind[node.parent.kind]);
          } else {
            unexpectedReferences.push({
              file: relativeFile,
              kind: ts.SyntaxKind[node.parent.kind],
              line: position.line + 1
            });
          }
        }
        ts.forEachChild(node, visit);
        ancestry.pop();
      }
      visit(sourceFile);
    }

    const actualConsumerTypeUseSites = new Map();
    for (const reference of canonicalTypeUseSites) {
      if (reference.file === input.canonicalModulePath) continue;
      const entries = actualConsumerTypeUseSites.get(reference.file) ?? [];
      entries.push(reference.useSite);
      actualConsumerTypeUseSites.set(reference.file, entries);
    }
    const consumerUseSiteMismatches = [];
    for (const [file, expectedUseSites] of expectedConsumerTypeUseSites) {
      const actualUseSites = actualConsumerTypeUseSites.get(file) ?? [];
      const expectedCounts = new Map();
      const actualCounts = new Map();
      for (const useSite of expectedUseSites) {
        expectedCounts.set(useSite, (expectedCounts.get(useSite) ?? 0) + 1);
      }
      for (const useSite of actualUseSites) {
        actualCounts.set(useSite, (actualCounts.get(useSite) ?? 0) + 1);
      }
      const missingUseSites = [...expectedCounts].flatMap(([useSite, count]) =>
        Array.from(
          { length: Math.max(0, count - (actualCounts.get(useSite) ?? 0)) },
          () => useSite
        )
      );
      const unexpectedUseSites = [...actualCounts].flatMap(([useSite, count]) =>
        Array.from(
          { length: Math.max(0, count - (expectedCounts.get(useSite) ?? 0)) },
          () => useSite
        )
      );
      if (missingUseSites.length || unexpectedUseSites.length) {
        consumerUseSiteMismatches.push({ file, missingUseSites, unexpectedUseSites });
      }
    }
    const unexpectedConsumerUsageFiles = [...actualConsumerTypeUseSites.keys()].filter(
      (file) => !expectedConsumerTypeUseSites.has(file)
    );
    const wrappedTypeUseSiteEvidence = exactTypeUseSiteMapEvidence(
      input.wrappedConsumerTypeUseSites,
      wrappedCanonicalTypeUseSites
    );
    return {
      actualConsumerTypeUseSites: Object.fromEntries(actualConsumerTypeUseSites),
      canonicalDeclarations,
      canonicalReferenceCount: canonicalReferences.length,
      consumerUseSiteMismatches,
      unexpectedCanonicalReferences,
      unexpectedConsumerUsageFiles,
      unexpectedReferences,
      useSiteIdentitySelfTestValidated: canonicalTypeUseSiteIdentitySelfTest(),
      wrappedCanonicalTypeUseSites,
      wrappedTypeUseSiteEvidence,
      wrappedTypeUseSiteEvidenceSelfTestValidated: exactTypeUseSiteMapEvidenceSelfTest(),
      valid:
        canonicalDeclarations.length === 1 &&
        canonicalReferences.length > 0 &&
        consumerUseSiteMismatches.length === 0 &&
        unexpectedCanonicalReferences.length === 0 &&
        unexpectedConsumerUsageFiles.length === 0 &&
        unexpectedReferences.length === 0 &&
        canonicalTypeUseSiteIdentitySelfTest() &&
        exactTypeUseSiteMapEvidenceSelfTest() &&
        wrappedTypeUseSiteEvidence.valid
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      valid: false
    };
  }
}

function assignmentLmsSyncStaticPropertyNameSelfTest() {
  const fileName = path.resolve(rootDir, "assignment-lms-sync-property-key-fixture.ts");
  const source = `declare const condition: boolean;
declare const routes: Record<string, unknown>;
const registrarKey = "registerWorkerAssignmentLmsSyncWriteRoutes" as const;
const conditionalKey = condition
  ? "registerWorkerAssignmentLmsSyncWriteRoutes" as const
  : "other" as const;
routes[registrarKey];
routes[conditionalKey];`;
  const options = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(options, true);
  host.fileExists = (candidate) => path.resolve(candidate) === fileName;
  host.readFile = (candidate) =>
    path.resolve(candidate) === fileName ? source : undefined;
  host.getSourceFile = (candidate, languageVersion) =>
    path.resolve(candidate) === fileName
      ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS)
      : undefined;
  host.writeFile = () => {};
  const program = ts.createProgram([fileName], options, host);
  const sourceFile = program.getSourceFile(fileName);
  if (!sourceFile || program.getSyntacticDiagnostics(sourceFile).length) return false;
  const checker = program.getTypeChecker();
  const propertyNameSets = [];
  function visit(node) {
    if (ts.isElementAccessExpression(node) && node.argumentExpression) {
      propertyNameSets.push(
        staticPropertyNamesForExpression(checker, node.argumentExpression)
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return (
    propertyNameSets.length === 2 &&
    propertyNameSets[0].length === 1 &&
    propertyNameSets[0][0] === "registerWorkerAssignmentLmsSyncWriteRoutes" &&
    propertyNameSets[1].includes("registerWorkerAssignmentLmsSyncWriteRoutes") &&
    propertyNameSets[1].includes("other")
  );
}

function dynamicRegistrarModuleAccessEvidence(
  call,
  containingFile,
  registrarModulePath,
  resolveModuleIdentity,
  candidateSpecifiers
) {
  const syntaxSpecifier = call.arguments[0]
    ? staticStringExpressionValue(call.arguments[0])
    : undefined;
  const specifiers = [
    ...new Set(
      candidateSpecifiers?.length
        ? candidateSpecifiers
        : syntaxSpecifier === undefined
          ? []
          : [syntaxSpecifier]
    )
  ];
  if (!specifiers.length) {
    return { reason: "unresolved" };
  }
  for (const specifier of specifiers) {
    if (
      resolveModuleIdentity(specifier, containingFile) ===
      path.normalize(registrarModulePath)
    ) {
      return { reason: "registrar_target", specifier };
    }
  }
  const unresolvedSpecifier = specifiers.find(
    (specifier) => resolveModuleIdentity(specifier, containingFile) === undefined
  );
  return unresolvedSpecifier === undefined
    ? undefined
    : { reason: "unresolved", specifier: unresolvedSpecifier };
}

function isRequireDerivedExpression(checker, expression, seenSymbols = new Set()) {
  let current = expression;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  if (isCommonJsRequireReference(checker, current)) return true;
  if (ts.isIdentifier(current)) {
    const symbol = checker.getSymbolAtLocation(current);
    if (!symbol || seenSymbols.has(symbol)) return false;
    seenSymbols.add(symbol);
    return (symbol.declarations ?? []).some(
      (declaration) =>
        ts.isVariableDeclaration(declaration) &&
        declaration.initializer &&
        isRequireDerivedExpression(checker, declaration.initializer, seenSymbols)
    );
  }
  if (
    ts.isCallExpression(current) &&
    isNodeCreateRequireFactoryDerivedExpression(checker, current.expression)
  ) return true;
  if (
    ts.isPropertyAccessExpression(current) &&
    ["apply", "bind", "call"].includes(current.name.text)
  ) {
    return isRequireDerivedExpression(checker, current.expression, seenSymbols);
  }
  if (
    ts.isElementAccessExpression(current) &&
    current.argumentExpression &&
    staticStringExpressionValue(current.argumentExpression) &&
    ["apply", "bind", "call"].includes(
      staticStringExpressionValue(current.argumentExpression)
    )
  ) {
    return isRequireDerivedExpression(checker, current.expression, seenSymbols);
  }
  if (
    ts.isCallExpression(current) &&
    ts.isPropertyAccessExpression(current.expression) &&
    current.expression.name.text === "bind"
  ) {
    return isRequireDerivedExpression(
      checker,
      current.expression.expression,
      seenSymbols
    );
  }
  return false;
}

function unaliasedCheckerSymbol(checker, symbol) {
  let current = symbol;
  const seen = new Set();
  while (current && (current.flags & ts.SymbolFlags.Alias) !== 0) {
    if (seen.has(current)) return undefined;
    seen.add(current);
    const next = checker.getAliasedSymbol(current);
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

function isNodeLoaderSymbol(checker, symbol, expectedName) {
  const resolved = unaliasedCheckerSymbol(checker, symbol);
  return (resolved?.declarations ?? []).some((declaration) => {
    const sourcePath = declaration.getSourceFile().fileName.replaceAll("\\", "/");
    return declaration.getSourceFile().isDeclarationFile &&
      sourcePath.includes("/@types/node/") &&
      declaration.name &&
      ts.isIdentifier(declaration.name) &&
      declaration.name.text === expectedName;
  });
}

function isNodeCommonJsLoaderSymbol(checker, symbol) {
  return isNodeLoaderSymbol(checker, symbol, "require");
}

function isNodeCreateRequireFactorySymbol(checker, symbol) {
  return isNodeLoaderSymbol(checker, symbol, "createRequire");
}

function isNodeCreateRequireFactoryReference(checker, node) {
  if (ts.isIdentifier(node)) {
    const symbol = checker.getSymbolAtLocation(node);
    return Boolean(symbol && isNodeCreateRequireFactorySymbol(checker, symbol));
  }
  if (
    ts.isPropertyAccessExpression(node) &&
    node.name.text === "createRequire"
  ) {
    const symbol = checker.getSymbolAtLocation(node.name);
    return Boolean(symbol && isNodeCreateRequireFactorySymbol(checker, symbol));
  }
  if (ts.isElementAccessExpression(node) && node.argumentExpression) {
    const propertyNames = staticPropertyNamesForExpression(
      checker,
      node.argumentExpression
    );
    if (!propertyNames.includes("createRequire")) return false;
    const symbol = checker.getTypeAtLocation(node.expression).getProperty("createRequire");
    return Boolean(symbol && isNodeCreateRequireFactorySymbol(checker, symbol));
  }
  return false;
}

function isNodeCreateRequireFactoryDerivedExpression(
  checker,
  expression,
  seenSymbols = new Set()
) {
  let current = expression;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current)
  ) {
    current = current.expression;
  }
  if (isNodeCreateRequireFactoryReference(checker, current)) return true;
  if (!ts.isIdentifier(current)) return false;
  const symbol = checker.getSymbolAtLocation(current);
  if (!symbol || seenSymbols.has(symbol)) return false;
  seenSymbols.add(symbol);
  return (symbol.declarations ?? []).some(
    (declaration) =>
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer &&
      isNodeCreateRequireFactoryDerivedExpression(
        checker,
        declaration.initializer,
        seenSymbols
      )
  );
}

function isCommonJsRequireReference(checker, node) {
  if (ts.isIdentifier(node) && node.text === "require") {
    const symbol = checker.getSymbolAtLocation(node);
    return symbol === undefined || isNodeCommonJsLoaderSymbol(checker, symbol);
  }
  if (isNodeCreateRequireFactoryReference(checker, node)) return true;
  if (
    ts.isPropertyAccessExpression(node) &&
    node.name.text === "require"
  ) {
    const symbol = checker.getSymbolAtLocation(node.name);
    return Boolean(symbol && isNodeCommonJsLoaderSymbol(checker, symbol));
  }
  if (
    ts.isElementAccessExpression(node) &&
    node.argumentExpression &&
    staticPropertyNamesForExpression(checker, node.argumentExpression).includes("require")
  ) {
    const receiverType = checker.getTypeAtLocation(node.expression);
    const symbol = receiverType.getProperty("require");
    return Boolean(symbol && isNodeCommonJsLoaderSymbol(checker, symbol));
  }
  return false;
}

function isForbiddenRequireReference(checker, node) {
  if (ts.isIdentifier(node)) {
    return !(
      ts.isPropertyAccessExpression(node.parent) &&
      node.parent.name === node
    ) && isCommonJsRequireReference(checker, node);
  }
  return isCommonJsRequireReference(checker, node);
}

function forbiddenRequireReferenceSelfTest() {
  const sourceFileName = path.resolve(rootDir, "forbidden-require-reference-fixture.ts");
  const nodeDeclarationsFileName = path.resolve(
    rootDir,
    "node_modules",
    "@types",
    "node",
    "module.d.ts"
  );
  const source = `declare const policy: { require(value: string): unknown };
declare const schema: { require(value: string): unknown };
const holder = { load: require };
globalThis.require;
globalThis["require"];
module.require;
module["require"];
const key = "require" as const;
const moduleLoader = module[key];
const factoryLoader = createRequire("fixture");
const makeRequire = createRequire;
const renamedFactoryLoader = makeRequire("fixture");
moduleLoader("./target");
factoryLoader("./target");
renamedFactoryLoader("./target");
policy.require("scope");
schema["require"]("field");
function localRequireIsNotCommonJs() {
  const require = (value: string) => value;
  return require("local");
}
function localReceiversAreNotCommonJs(
  module: any,
  globalThis: any,
  createRequire: (value: string) => (specifier: string) => string
) {
  module.require("scope");
  module["require"]("scope");
  globalThis.require("scope");
  globalThis["require"]("scope");
  const localFactoryLoader = createRequire("local");
  return localFactoryLoader("scope");
}
const text = "require";`;
  const nodeDeclarations = `declare function require(id: string): unknown;
declare function createRequire(filename: string): (id: string) => unknown;
declare const globalThis: { require(id: string): unknown };
declare const module: { require(id: string): unknown };`;
  const options = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(options, true);
  const sources = new Map([
    [sourceFileName, source],
    [nodeDeclarationsFileName, nodeDeclarations]
  ]);
  host.fileExists = (candidate) => sources.has(path.resolve(candidate));
  host.readFile = (candidate) => sources.get(path.resolve(candidate));
  host.getSourceFile = (candidate, languageVersion) => {
    const content = sources.get(path.resolve(candidate));
    return content === undefined
      ? undefined
      : ts.createSourceFile(candidate, content, languageVersion, true, ts.ScriptKind.TS);
  };
  host.writeFile = () => {};
  const program = ts.createProgram(
    [sourceFileName, nodeDeclarationsFileName],
    options,
    host
  );
  const sourceFile = program.getSourceFile(sourceFileName);
  if (!sourceFile || program.getSyntacticDiagnostics(sourceFile).length) return false;
  const checker = program.getTypeChecker();
  const references = [];
  const derivedLoaderCalls = [];
  function visit(node) {
    if (isForbiddenRequireReference(checker, node)) references.push(node);
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      [
        "moduleLoader",
        "factoryLoader",
        "renamedFactoryLoader",
        "localFactoryLoader"
      ].includes(
        node.expression.text
      ) &&
      isRequireDerivedExpression(checker, node.expression)
    ) derivedLoaderCalls.push(node.expression.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return JSON.stringify(references.map((node) => node.getText(sourceFile))) ===
      JSON.stringify([
        "require",
        "globalThis.require",
        'globalThis["require"]',
        "module.require",
        'module["require"]',
        "module[key]",
        "createRequire",
        "createRequire"
      ]) &&
    JSON.stringify(derivedLoaderCalls) ===
      JSON.stringify(["moduleLoader", "factoryLoader", "renamedFactoryLoader"]);
}

let dynamicRegistrarModuleAccessSelfTestCache;

function dynamicRegistrarModuleAccessSelfTest() {
  if (dynamicRegistrarModuleAccessSelfTestCache !== undefined) {
    return dynamicRegistrarModuleAccessSelfTestCache;
  }
  const fileName = path.resolve(rootDir, "dynamic-registrar-access-fixture.ts");
  const source = `declare const runtimePath: string;
const loader = require;
const chainedLoader = loader;
import("./unrelated");
import("./registrar");
import(runtimePath);
import("./missing");
loader("./registrar");
(require)("./registrar");
chainedLoader("./registrar");`;
  const options = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(options, true);
  host.fileExists = (candidate) => path.resolve(candidate) === fileName;
  host.readFile = (candidate) =>
    path.resolve(candidate) === fileName ? source : undefined;
  host.getSourceFile = (candidate, languageVersion) =>
    path.resolve(candidate) === fileName
      ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS)
      : undefined;
  host.writeFile = () => {};
  const program = ts.createProgram([fileName], options, host);
  const sourceFile = program.getSourceFile(fileName);
  if (!sourceFile || program.getSyntacticDiagnostics(sourceFile).length) {
    dynamicRegistrarModuleAccessSelfTestCache = false;
    return false;
  }
  const checker = program.getTypeChecker();
  const calls = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        isRequireDerivedExpression(checker, node.expression))
    ) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  const registrarModulePath = path.normalize("/virtual/registrar.ts");
  const resolveModuleIdentity = (specifier) =>
    specifier === "./registrar"
      ? registrarModulePath
      : specifier === "./unrelated"
        ? path.normalize("/virtual/unrelated.ts")
        : undefined;
  const evidence = calls.map((call) =>
    dynamicRegistrarModuleAccessEvidence(
      call,
      sourceFile.fileName,
      registrarModulePath,
      resolveModuleIdentity,
      call.arguments[0]
        ? staticPropertyNamesForExpression(checker, call.arguments[0])
        : []
    )
  );
  dynamicRegistrarModuleAccessSelfTestCache =
    evidence.length === 7 &&
    evidence[0] === undefined &&
    evidence[1]?.reason === "registrar_target" &&
    evidence[2]?.reason === "unresolved" &&
    evidence[3]?.reason === "unresolved" &&
    evidence.slice(4).every((entry) => entry?.reason === "registrar_target");
  return dynamicRegistrarModuleAccessSelfTestCache;
}

function routeRegistrarCallGraphEvidence(input) {
  try {
    const tsConfigPath = path.join(rootDir, "tsconfig.json");
    const configFile = ts.readConfigFile(tsConfigPath, ts.sys.readFile);
    if (configFile.error) return { callSites: [], valid: false };
    const parsedConfig = ts.parseJsonConfigFileContent(
      configFile.config,
      ts.sys,
      rootDir
    );
    const cloudflareRoot = path.join(rootDir, "cloudflare");
    const rootNames = ts.sys
      .readDirectory(cloudflareRoot, [".ts"], undefined, ["**/*.ts"])
      .filter((filePath) => !filePath.endsWith(".test.ts"));
    const program = ts.createProgram(rootNames, {
      ...parsedConfig.options,
      noEmit: true,
      skipLibCheck: true
    });
    const checker = program.getTypeChecker();
    const registrarModulePath = path.join(
      cloudflareRoot,
      "api-worker",
      input.registrarModuleFileName
    );
    const registrarModule = program.getSourceFile(registrarModulePath);
    const registrarModuleSymbol = registrarModule
      ? checker.getSymbolAtLocation(registrarModule)
      : undefined;
    const registrarExport = registrarModuleSymbol
      ? checker
          .getExportsOfModule(registrarModuleSymbol)
          .find((symbol) => symbol.name === input.registrarExportName)
      : undefined;
    if (!registrarExport) {
      return {
        callSites: [],
        dynamicModuleAccesses: [],
        moduleReferences: [],
        unexpectedModuleReferences: [],
        unexpectedReferences: [],
        valid: false,
        valueReferences: []
      };
    }

    function unaliasedSymbol(symbol) {
      let current = symbol;
      const seen = new Set();
      while (current && (current.flags & ts.SymbolFlags.Alias) !== 0) {
        if (seen.has(current)) return undefined;
        seen.add(current);
        const next = checker.getAliasedSymbol(current);
        if (!next || next === current) break;
        current = next;
      }
      return current;
    }

    const callSites = [];
    const dynamicModuleAccesses = [];
    const forbiddenRequireReferences = [];
    const moduleReferences = [];
    const unexpectedModuleReferences = [];
    const unexpectedReferences = [];
    const valueReferences = [];
    const cloudflarePrefix = path.resolve(cloudflareRoot) + path.sep;
    const apiWorkerPath = path.resolve(cloudflareRoot, "api-worker.ts");
    const resolvedRegistrarModulePath = path.resolve(registrarModulePath);

    function resolvedModuleIdentity(specifier, containingFile) {
      const resolved = ts.resolveModuleName(
        specifier,
        containingFile,
        parsedConfig.options,
        ts.sys
      ).resolvedModule?.resolvedFileName;
      return resolved ? path.normalize(resolved) : undefined;
    }

    for (const sourceFile of program.getSourceFiles()) {
      const resolvedSourcePath = path.resolve(sourceFile.fileName);
      if (
        !resolvedSourcePath.startsWith(cloudflarePrefix) ||
        sourceFile.fileName.endsWith(".test.ts")
      ) continue;

      function referenceAt(node) {
        const position = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile)
        );
        return {
          file: path.relative(rootDir, sourceFile.fileName),
          line: position.line + 1
        };
      }

      function recordModuleReference(node, moduleSpecifier) {
        if (
          !ts.isStringLiteral(moduleSpecifier) ||
          resolvedModuleIdentity(moduleSpecifier.text, sourceFile.fileName) !==
            path.normalize(registrarModulePath)
        ) return;
        const reference = referenceAt(node);
        moduleReferences.push(reference);

        const importClause = ts.isImportDeclaration(node)
          ? node.importClause
          : undefined;
        const isCanonicalWorkerImport =
          resolvedSourcePath === apiWorkerPath &&
          ts.isImportDeclaration(node) &&
          moduleSpecifier.text === `./api-worker/${input.registrarModuleFileName.replace(/\.ts$/, "")}` &&
          importClause &&
          !importClause.isTypeOnly &&
          !importClause.name &&
          importClause.namedBindings &&
          ts.isNamedImports(importClause.namedBindings) &&
          importClause.namedBindings.elements.length === 1 &&
          !importClause.namedBindings.elements[0].isTypeOnly &&
          !importClause.namedBindings.elements[0].propertyName &&
          importClause.namedBindings.elements[0].name.text ===
            input.registrarExportName;
        if (!isCanonicalWorkerImport) unexpectedModuleReferences.push(reference);
      }

      function recordValueReference(node, symbol) {
        if (unaliasedSymbol(symbol) !== registrarExport) return;
        const position = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile)
        );
        const reference = {
          file: path.relative(rootDir, sourceFile.fileName),
          line: position.line + 1
        };
        valueReferences.push(reference);

        const isCanonicalDefinition =
          resolvedSourcePath === resolvedRegistrarModulePath &&
          ts.isIdentifier(node) &&
          ts.isFunctionDeclaration(node.parent) &&
          node.parent.name === node &&
          node.text === input.registrarExportName;
        const isCanonicalWorkerImport =
          resolvedSourcePath === apiWorkerPath &&
          ts.isIdentifier(node) &&
          ts.isImportSpecifier(node.parent) &&
          node.parent.name === node &&
          !node.parent.propertyName &&
          node.text === input.registrarExportName;
        const isCanonicalWorkerCall =
          resolvedSourcePath === apiWorkerPath &&
          ts.isIdentifier(node) &&
          ts.isCallExpression(node.parent) &&
          node.parent.expression === node &&
          node.text === input.registrarExportName;

        if (
          !isCanonicalDefinition &&
          !isCanonicalWorkerImport &&
          !isCanonicalWorkerCall
        ) unexpectedReferences.push(reference);
      }

      function visit(node) {
        if (isForbiddenRequireReference(checker, node)) {
          forbiddenRequireReferences.push(referenceAt(node));
        }
        if (ts.isImportDeclaration(node)) {
          recordModuleReference(node, node.moduleSpecifier);
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
          recordModuleReference(node, node.moduleSpecifier);
        }
        if (ts.isCallExpression(node)) {
          const isDynamicModuleCall =
            node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            isRequireDerivedExpression(checker, node.expression);
          const dynamicAccess = isDynamicModuleCall
            ? dynamicRegistrarModuleAccessEvidence(
                node,
                sourceFile.fileName,
                registrarModulePath,
                resolvedModuleIdentity,
                node.arguments[0]
                  ? staticPropertyNamesForExpression(checker, node.arguments[0])
                  : []
              )
            : undefined;
          if (dynamicAccess) {
            dynamicModuleAccesses.push({
              ...referenceAt(node),
              ...dynamicAccess
            });
          } else if (!isDynamicModuleCall) {
            const registrarSpecifier = node.arguments
              .flatMap((argument) => staticPropertyNamesForExpression(checker, argument))
              .find(
                (specifier) =>
                  resolvedModuleIdentity(specifier, sourceFile.fileName) ===
                  path.normalize(registrarModulePath)
              );
            if (registrarSpecifier) {
              dynamicModuleAccesses.push({
                ...referenceAt(node),
                reason: "registrar_target_noncanonical_callee",
                specifier: registrarSpecifier
              });
            }
          }
        }
        if (ts.isCallExpression(node)) {
          let symbol = checker.getSymbolAtLocation(node.expression);
          if (!symbol && ts.isPropertyAccessExpression(node.expression)) {
            symbol = checker.getSymbolAtLocation(node.expression.name);
          }
          if (
            !symbol &&
            ts.isElementAccessExpression(node.expression) &&
            node.expression.argumentExpression
          ) {
            const namespaceType = checker.getTypeAtLocation(node.expression.expression);
            for (const propertyName of staticPropertyNamesForExpression(
              checker,
              node.expression.argumentExpression
            )) {
              symbol = namespaceType.getProperty(propertyName);
              if (symbol) break;
            }
          }
          if (unaliasedSymbol(symbol) === registrarExport) {
            const position = sourceFile.getLineAndCharacterOfPosition(
              node.getStart(sourceFile)
            );
            callSites.push({
              file: path.relative(rootDir, sourceFile.fileName),
              line: position.line + 1
            });
          }
        } else if (ts.isIdentifier(node)) {
          recordValueReference(node, checker.getSymbolAtLocation(node));
        } else if (
          ts.isElementAccessExpression(node) &&
          node.argumentExpression
        ) {
          const namespaceType = checker.getTypeAtLocation(node.expression);
          for (const propertyName of staticPropertyNamesForExpression(
            checker,
            node.argumentExpression
          )) {
            recordValueReference(
              node.argumentExpression,
              namespaceType.getProperty(propertyName)
            );
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }

    return {
      callSites,
      dynamicModuleAccesses,
      dynamicModuleClassifierValidated: dynamicRegistrarModuleAccessSelfTest(),
      esmOnlyRequirePolicyValidated: forbiddenRequireReferenceSelfTest(),
      forbiddenRequireReferences,
      moduleReferences,
      unexpectedModuleReferences,
      unexpectedReferences,
      valid:
        dynamicRegistrarModuleAccessSelfTest() &&
        forbiddenRequireReferenceSelfTest() &&
        callSites.length === 1 &&
        callSites[0].file === path.join("cloudflare", "api-worker.ts") &&
        dynamicModuleAccesses.length === 0 &&
        forbiddenRequireReferences.length === 0 &&
        moduleReferences.length === 1 &&
        unexpectedModuleReferences.length === 0 &&
        unexpectedReferences.length === 0,
      valueReferences
    };
  } catch {
      return {
        callSites: [],
        dynamicModuleAccesses: [],
        esmOnlyRequirePolicyValidated: false,
        forbiddenRequireReferences: [],
        moduleReferences: [],
        unexpectedModuleReferences: [],
        unexpectedReferences: [],
        valid: false,
        valueReferences: []
    };
  }
}

function assignmentLmsSyncRegistrarCallGraphEvidence() {
  return routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerAssignmentLmsSyncWriteRoutes",
    registrarModuleFileName: "assignmentLmsSyncWriteRoutes.ts"
  });
}

function checkApiWorkerAssignmentLmsSyncPrimitivesBoundary(
  apiWorkerSource,
  lmsSyncWriteModelSource,
  assignmentLmsSyncPrimitivesSource,
  assignmentLmsSyncPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerAssignmentLmsSyncInput =",
    "async function assignmentLmsSyncInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./assignmentDeliveryPrimitives",
    "./requestPrimitives",
    "export type WorkerAssignmentLmsSyncInput =",
    "export async function assignmentLmsSyncInputFromRequest("
  ];
  const requiredTestFragments = [
    "Worker assignment LMS sync primitives",
    "normalizes a valid integration identifier",
    "accepts the exact 160-character identifier boundary",
    "rejects missing, blank, and non-string identifiers",
    "rejects malformed and oversized identifiers",
    "rejects unknown keys, malformed JSON, non-object bodies, and non-JSON content",
    "accepts Content-Length 4096 and rejects larger declarations",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const unsafeWriteModelFragments = ["export type WorkerAssignmentLmsSyncInput ="]
    .filter((fragment) => lmsSyncWriteModelSource.includes(fragment));
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !assignmentLmsSyncPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !assignmentLmsSyncPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/lmsSyncWriteModel.ts",
    lmsSyncWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentLmsSyncPrimitives.ts",
    assignmentLmsSyncPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-type-only-runtime-fixture.ts",
    'import { type assignmentLmsSyncInputFromRequest } from "./api-worker/assignmentLmsSyncPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const routeFixtureImports = `import { registerWorkerAssignmentLmsSyncWriteRoutes } from "./api-worker/assignmentLmsSyncWriteRoutes";
import { assignmentLmsSyncInputFromRequest } from "./api-worker/assignmentLmsSyncPrimitives";`;
  const wrongRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-wrong-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentDeliveryInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const duplicateRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-duplicate-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentDeliveryInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const spreadOverrideRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-spread-override-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest,
    ...{ inputFromRequest: assignmentDeliveryInputFromRequest }
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const computedOverrideRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-computed-override-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest,
    ["inputFrom" + "Request"]: assignmentDeliveryInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const duplicatePropertyRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-duplicate-property-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest,
    "inputFromRequest": assignmentDeliveryInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const shorthandRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-shorthand-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const methodRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-method-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest(request) { return assignmentLmsSyncInputFromRequest(request); }
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const shadowedParserRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-shadowed-parser-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  const assignmentLmsSyncInputFromRequest = assignmentDeliveryInputFromRequest;
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const deadBlockAliasRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-dead-block-alias-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  if (false) {
    registerWorkerAssignmentLmsSyncWriteRoutes(app, {
      inputFromRequest: assignmentLmsSyncInputFromRequest
    });
  }
  const registerAlias = registerWorkerAssignmentLmsSyncWriteRoutes;
  registerAlias(app, { inputFromRequest: assignmentDeliveryInputFromRequest });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const unreachableRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-unreachable-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  return app;
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const namespaceRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-namespace-route-fixture.ts",
    `${routeFixtureImports}
import * as lmsSyncRoutes from "./api-worker/assignmentLmsSyncWriteRoutes";
function createApiWorkerApp() {
  const app = {};
  lmsSyncRoutes["registerWorkerAssignmentLmsSyncWriteRoutes"](app, {
    inputFromRequest: assignmentDeliveryInputFromRequest
  });
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const defaultImportRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-default-import-route-fixture.ts",
    `${routeFixtureImports}
import lmsSyncRoutesDefault from "./api-worker/assignmentLmsSyncWriteRoutes";
function createApiWorkerApp() {
  const app = {};
  lmsSyncRoutesDefault["registerWorkerAssignmentLmsSyncWriteRoutes"](app, {
    inputFromRequest: assignmentDeliveryInputFromRequest
  });
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const dynamicImportRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-dynamic-import-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  void import("./api-worker/assignmentLmsSyncWriteRoutes").then((routes) =>
    routes.registerWorkerAssignmentLmsSyncWriteRoutes(app, {
      inputFromRequest: assignmentDeliveryInputFromRequest
    })
  );
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const erasureWrappedDynamicImportFixtures = [
    ["as_const", '("./api-worker/assignmentLmsSyncWriteRoutes" as const)'],
    ["as_string", '("./api-worker/assignmentLmsSyncWriteRoutes" as string)'],
    ["satisfies", '("./api-worker/assignmentLmsSyncWriteRoutes" satisfies string)'],
    ["non_null", '("./api-worker/assignmentLmsSyncWriteRoutes"!)'],
    ["type_assertion", '(<string>"./api-worker/assignmentLmsSyncWriteRoutes")']
  ].map(([name, importExpression]) => ({
    ast: ts.createSourceFile(
      `assignment-lms-sync-${name}-dynamic-import-fixture.ts`,
      `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  void import(${importExpression}).then((routes) =>
    routes.registerWorkerAssignmentLmsSyncWriteRoutes(app, {
      inputFromRequest: assignmentDeliveryInputFromRequest
    })
  );
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    ),
    name
  }));
  const staticElementAccessFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-static-element-access-fixture.ts",
    `const asConstAlias = routes[("registerWorkerAssignmentLmsSyncWriteRoutes" as const)];
const satisfiesAlias = routes[("registerWorkerAssignmentLmsSyncWriteRoutes" satisfies string)];
const templateAlias = routes[\`registerWorker${"AssignmentLmsSync"}WriteRoutes\`];`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const alternatePathRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-alternate-path-route-fixture.ts",
    `${routeFixtureImports}
import * as hiddenRoutes from "./api-worker/./assignmentLmsSyncWriteRoutes";
function createApiWorkerApp() {
  const app = {};
  hiddenRoutes["registerWorkerAssignmentLmsSyncWriteRoutes"](app, {
    inputFromRequest: assignmentDeliveryInputFromRequest
  });
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const templateImportRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-template-import-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  void import(\`./api-worker/assignmentLmsSyncWriteRoutes\`).then((routes) =>
    routes.registerWorkerAssignmentLmsSyncWriteRoutes(app, {
      inputFromRequest: assignmentDeliveryInputFromRequest
    })
  );
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const concatenatedImportRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-concatenated-import-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  void import("./api-worker/" + "assignmentLmsSyncWriteRoutes").then((routes) =>
    routes.registerWorkerAssignmentLmsSyncWriteRoutes(app, {
      inputFromRequest: assignmentDeliveryInputFromRequest
    })
  );
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const conditionalReturnRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-conditional-return-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  if (true) return app;
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const nestedThrowRouteFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-nested-throw-route-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  { throw new Error("blocked"); }
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const postRouteThrowFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-post-route-throw-fixture.ts",
    `${routeFixtureImports}
function createApiWorkerApp() {
  const app = {};
  registerWorkerAssignmentLmsSyncWriteRoutes(app, {
    inputFromRequest: assignmentLmsSyncInputFromRequest
  });
  throw new Error("blocked");
  return app;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const aliasedReExportFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-aliased-reexport-fixture.ts",
    'export type { OtherInput as WorkerAssignmentLmsSyncInput } from "./assignmentLmsSyncPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const mutatedDeclarationFixtureAst = ts.createSourceFile(
    "assignment-lms-sync-mutated-declaration-fixture.ts",
    `export async function assignmentLmsSyncInputFromRequest(request: Request) {
  return { integrationId: await request.text() };
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some((statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) =>
        (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
        element.name.text === binding &&
        (element.propertyName?.text ?? element.name.text) === binding
      )
    );
  }

  function hasTypeReExport(ast, modulePath, name) {
    return ast.statements.some((statement) =>
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.exportClause.elements.some((element) =>
        (statement.isTypeOnly || element.isTypeOnly) &&
        element.name.text === name &&
        (element.propertyName?.text ?? element.name.text) === name
      )
    );
  }

  function hasExactRouteWiring(ast, parserName) {
    const registrarName = "registerWorkerAssignmentLmsSyncWriteRoutes";
    const sourceText = ast.getFullText();
    const fileName = path.resolve(rootDir, "cloudflare", "api-worker.ts");
    const compilerOptions = {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      noLib: true,
      noResolve: true,
      target: ts.ScriptTarget.Latest
    };
    const compilerHost = ts.createCompilerHost(compilerOptions, true);
    compilerHost.fileExists = (candidate) => path.resolve(candidate) === fileName;
    compilerHost.readFile = (candidate) =>
      path.resolve(candidate) === fileName ? sourceText : undefined;
    compilerHost.getSourceFile = (candidate, languageVersion) =>
      path.resolve(candidate) === fileName
        ? ts.createSourceFile(candidate, sourceText, languageVersion, true, ts.ScriptKind.TS)
        : undefined;
    compilerHost.writeFile = () => {};
    const program = ts.createProgram([fileName], compilerOptions, compilerHost);
    const boundSource = program.getSourceFile(fileName);
    if (!boundSource || program.getSyntacticDiagnostics(boundSource).length) return false;
    const checker = program.getTypeChecker();

    function resolvedModuleIdentity(specifier) {
      const resolved = ts.resolveModuleName(
        specifier,
        fileName,
        compilerOptions,
        ts.sys
      ).resolvedModule?.resolvedFileName;
      if (resolved) return path.normalize(resolved);
      if (!specifier.startsWith(".")) return undefined;
      return path.normalize(
        path.resolve(
          path.dirname(fileName),
          specifier.replace(/\.(?:[cm]?[jt]s)$/, "")
        )
      );
    }

    let hasDynamicModuleAccess = false;

    function collectModuleReferences() {
      const references = [];
      function addReference(kind, node, expression) {
        const specifier = staticStringExpressionValue(expression);
        if (specifier === undefined) return;
        references.push({
          identity: resolvedModuleIdentity(specifier),
          kind,
          node,
          specifier
        });
      }
      function visit(node) {
        if (
          ts.isImportDeclaration(node) ||
          (ts.isExportDeclaration(node) && node.moduleSpecifier)
        ) {
          addReference("declaration", node, node.moduleSpecifier);
        } else if (
          ts.isCallExpression(node) &&
          node.arguments.length >= 1 &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) && node.expression.text === "require"))
        ) {
          hasDynamicModuleAccess = true;
          addReference("dynamic", node, node.arguments[0]);
        } else if (
          ts.isImportTypeNode(node) &&
          ts.isLiteralTypeNode(node.argument)
        ) {
          addReference("import_type", node, node.argument.literal);
        }
        ts.forEachChild(node, visit);
      }
      visit(boundSource);
      return references;
    }

    const moduleReferences = collectModuleReferences();
    if (hasDynamicModuleAccess) return false;

    function exactRuntimeImport(modulePath, binding) {
      const expectedIdentity = resolvedModuleIdentity(modulePath);
      const references = moduleReferences.filter(
        (reference) => reference.identity === expectedIdentity
      );
      if (
        !expectedIdentity ||
        references.length !== 1 ||
        references[0].kind !== "declaration" ||
        !ts.isImportDeclaration(references[0].node) ||
        references[0].specifier !== modulePath
      ) return undefined;
      const importClause = references[0].node.importClause;
      if (
        !importClause ||
        importClause.isTypeOnly ||
        importClause.name ||
        !importClause.namedBindings ||
        !ts.isNamedImports(importClause.namedBindings) ||
        importClause.namedBindings.elements.length !== 1
      ) return undefined;
      const specifier = importClause.namedBindings.elements[0];
      if (
        specifier.isTypeOnly ||
        specifier.propertyName ||
        specifier.name.text !== binding
      ) return undefined;
      return specifier;
    }

    const registrarImport = exactRuntimeImport(
      "./api-worker/assignmentLmsSyncWriteRoutes",
      registrarName
    );
    const parserImport = exactRuntimeImport(
      "./api-worker/assignmentLmsSyncPrimitives",
      parserName
    );
    if (!registrarImport || !parserImport) return false;

    const factories = boundSource.statements.filter((statement) =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "createApiWorkerApp" &&
      statement.body
    );
    if (factories.length !== 1) return false;

    const factory = factories[0];
    const appSetup = factory.body.statements[0];
    if (
      factory.body.statements.length < 3 ||
      !ts.isVariableStatement(appSetup) ||
      (appSetup.declarationList.flags & ts.NodeFlags.Const) === 0 ||
      appSetup.declarationList.declarations.length !== 1 ||
      !ts.isIdentifier(appSetup.declarationList.declarations[0].name) ||
      appSetup.declarationList.declarations[0].name.text !== "app" ||
      !appSetup.declarationList.declarations[0].initializer ||
      factory.body.statements
        .slice(1, -1)
        .some((statement) => !ts.isExpressionStatement(statement)) ||
      !ts.isReturnStatement(factory.body.statements.at(-1))
    ) return false;
    const routeStatements = factory.body.statements.filter((statement) =>
      ts.isExpressionStatement(statement) &&
      ts.isCallExpression(statement.expression) &&
      ts.isIdentifier(statement.expression.expression) &&
      statement.expression.expression.text === registrarName
    );
    if (routeStatements.length !== 1) return false;

    const routeCall = routeStatements[0].expression;
    const routeStatementIndex = factory.body.statements.indexOf(routeStatements[0]);
    const finalReturn = factory.body.statements.at(-1);
    if (
      !ts.isReturnStatement(finalReturn) ||
      !finalReturn.expression ||
      !ts.isIdentifier(finalReturn.expression) ||
      finalReturn.expression.text !== "app" ||
      routeStatementIndex <= 0 ||
      routeStatementIndex >= factory.body.statements.length - 1
    ) return false;
    if (
      routeCall.arguments.length !== 2 ||
      !ts.isIdentifier(routeCall.arguments[0]) ||
      routeCall.arguments[0].text !== "app" ||
      !ts.isObjectLiteralExpression(routeCall.arguments[1])
    ) return false;

    const properties = routeCall.arguments[1].properties;
    const hasSpread = properties.some(ts.isSpreadAssignment);
    const hasComputedProperty = properties.some((property) =>
      "name" in property &&
      property.name !== undefined &&
      ts.isComputedPropertyName(property.name)
    );
    const inputProperties = properties.filter((property) =>
      "name" in property &&
      property.name !== undefined &&
      ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
        (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest"))
    );
    const inputProperty = inputProperties[0];
    if (
      hasSpread ||
      hasComputedProperty ||
      inputProperties.length !== 1 ||
      inputProperty === undefined ||
      !ts.isPropertyAssignment(inputProperty) ||
      !ts.isIdentifier(inputProperty.initializer) ||
      inputProperty.initializer.text !== parserName
    ) return false;

    const registrarImportSymbol = checker.getSymbolAtLocation(registrarImport.name);
    const registrarCallSymbol = checker.getSymbolAtLocation(routeCall.expression);
    const parserImportSymbol = checker.getSymbolAtLocation(parserImport.name);
    const parserUseSymbol = checker.getSymbolAtLocation(inputProperty.initializer);
    if (
      !registrarImportSymbol ||
      registrarCallSymbol !== registrarImportSymbol ||
      !parserImportSymbol ||
      parserUseSymbol !== parserImportSymbol
    ) return false;

    let identifierUsageValid = true;
    function validateIdentifierUsage(node) {
      if (ts.isIdentifier(node) && node.text === registrarName) {
        const allowed =
          node === routeCall.expression ||
          node === registrarImport.name;
        if (!allowed) identifierUsageValid = false;
      }
      if (ts.isIdentifier(node) && node.text === parserName) {
        const allowed =
          node === inputProperty.initializer ||
          node === parserImport.name;
        if (!allowed) identifierUsageValid = false;
      }
      ts.forEachChild(node, validateIdentifierUsage);
    }
    validateIdentifierUsage(boundSource);
    return identifierUsageValid;
  }

  const expectedDeclarationDigests = {
    WorkerAssignmentLmsSyncInput:
      "4c7f5932757e87cd8974a08ff110e6c1205adede73627faf1167d40d57903984",
    assignmentLmsSyncInputFromRequest:
      "4141ef2c7d316b29b174eb606e202a29777c8933411ca12ecad078bd1fb068d6"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(ast, name) {
    const declaration = ast.statements.find((statement) =>
      (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
      statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, ast)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");

  const staticElementAccessValues = [];
  function collectStaticElementAccessValues(node) {
    if (ts.isElementAccessExpression(node) && node.argumentExpression) {
      staticElementAccessValues.push(
        staticStringExpressionValue(node.argumentExpression)
      );
    }
    ts.forEachChild(node, collectStaticElementAccessValues);
  }
  collectStaticElementAccessValues(staticElementAccessFixtureAst);
  if (
    staticElementAccessValues.length !== 3 ||
    staticElementAccessValues.some(
      (value) => value !== "registerWorkerAssignmentLmsSyncWriteRoutes"
    )
  ) astFailures.push("static_element_access_evaluator_invalid");

  for (const [modulePath, binding] of [
    ["./assignmentDeliveryPrimitives", "assignmentDeliveryPayloadError"],
    ["./assignmentDeliveryPrimitives", "assignmentLmsSyncPayloadError"],
    ["./requestPrimitives", "isRecord"],
    ["./requestPrimitives", "nonEmptyString"],
    ["./requestPrimitives", "workerPathParamPattern"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }

  if (!hasNamedImport(
    workerAst,
    "./api-worker/assignmentLmsSyncPrimitives",
    "assignmentLmsSyncInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (!hasNamedImport(
    workerAst,
    "./api-worker/assignmentLmsSyncWriteRoutes",
    "registerWorkerAssignmentLmsSyncWriteRoutes",
    false
  )) astFailures.push("worker_route_registrar_import_missing");
  if (hasNamedImport(
    typeOnlyRuntimeFixtureAst,
    "./api-worker/assignmentLmsSyncPrimitives",
    "assignmentLmsSyncInputFromRequest",
    false
  )) astFailures.push("runtime_import_type_only_false_positive");
  if (!hasNamedImport(
    writeModelAst,
    "./assignmentLmsSyncPrimitives",
    "WorkerAssignmentLmsSyncInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./assignmentLmsSyncPrimitives",
    "WorkerAssignmentLmsSyncInput"
  )) astFailures.push("write_model_type_reexport_missing");
  if (hasTypeReExport(
    aliasedReExportFixtureAst,
    "./assignmentLmsSyncPrimitives",
    "WorkerAssignmentLmsSyncInput"
  )) astFailures.push("type_reexport_alias_false_positive");

  if (!assignmentLmsSyncStaticPropertyNameSelfTest()) {
    astFailures.push("static_property_name_type_evaluator_invalid");
  }

  const registrarCallGraph = assignmentLmsSyncRegistrarCallGraphEvidence();
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (!hasExactRouteWiring(workerAst, "assignmentLmsSyncInputFromRequest")) {
    astFailures.push("route_wiring_missing");
  }
  for (const [fixture, failure] of [
    [wrongRouteFixtureAst, "route_wiring_wrong_parser_false_positive"],
    [duplicateRouteFixtureAst, "route_wiring_duplicate_false_positive"],
    [spreadOverrideRouteFixtureAst, "route_wiring_spread_override_false_positive"],
    [computedOverrideRouteFixtureAst, "route_wiring_computed_override_false_positive"],
    [duplicatePropertyRouteFixtureAst, "route_wiring_duplicate_property_false_positive"],
    [shorthandRouteFixtureAst, "route_wiring_shorthand_false_positive"],
    [methodRouteFixtureAst, "route_wiring_method_false_positive"],
    [shadowedParserRouteFixtureAst, "route_wiring_shadowed_parser_false_positive"],
    [deadBlockAliasRouteFixtureAst, "route_wiring_dead_block_alias_false_positive"],
    [unreachableRouteFixtureAst, "route_wiring_unreachable_false_positive"],
    [namespaceRouteFixtureAst, "route_wiring_namespace_false_positive"],
    [defaultImportRouteFixtureAst, "route_wiring_default_import_false_positive"],
    [dynamicImportRouteFixtureAst, "route_wiring_dynamic_import_false_positive"],
    [alternatePathRouteFixtureAst, "route_wiring_alternate_path_false_positive"],
    [templateImportRouteFixtureAst, "route_wiring_template_import_false_positive"],
    [concatenatedImportRouteFixtureAst, "route_wiring_concatenated_import_false_positive"],
    [conditionalReturnRouteFixtureAst, "route_wiring_conditional_return_false_positive"],
    [nestedThrowRouteFixtureAst, "route_wiring_nested_throw_false_positive"],
    [postRouteThrowFixtureAst, "route_wiring_post_route_throw_false_positive"],
    ...erasureWrappedDynamicImportFixtures.map(({ ast, name }) => [
      ast,
      `route_wiring_${name}_dynamic_import_false_positive`
    ])
  ]) {
    if (hasExactRouteWiring(fixture, "assignmentLmsSyncInputFromRequest")) {
      astFailures.push(failure);
    }
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(primitivesAst, name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }
  if (
    declarationDigest(mutatedDeclarationFixtureAst, "assignmentLmsSyncInputFromRequest") ===
    expectedDeclarationDigests.assignmentLmsSyncInputFromRequest
  ) astFailures.push("declaration_digest_mutation_false_positive");

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-lms-sync-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-lms-sync-primitives-boundary", {
    astValidated: true,
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    registrarCallSites: registrarCallGraph.callSites.length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    module: path.relative(rootDir, apiWorkerAssignmentLmsSyncPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAssignmentLmsSyncPrimitivesTestPath)
  });
}

function hasExactWorkerRouteParserWiring(source, input) {
  const fileName = path.resolve(rootDir, "cloudflare", "api-worker.ts");
  const compilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const compilerHost = ts.createCompilerHost(compilerOptions, true);
  compilerHost.fileExists = (candidate) => path.resolve(candidate) === fileName;
  compilerHost.readFile = (candidate) =>
    path.resolve(candidate) === fileName ? source : undefined;
  compilerHost.getSourceFile = (candidate, languageVersion) =>
    path.resolve(candidate) === fileName
      ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS)
      : undefined;
  compilerHost.writeFile = () => {};
  const program = ts.createProgram([fileName], compilerOptions, compilerHost);
  const ast = program.getSourceFile(fileName);
  if (!ast || program.getSyntacticDiagnostics(ast).length) return false;
  const checker = program.getTypeChecker();

  function exactRuntimeImport(modulePath, binding, allowedBindings = [binding]) {
    if (
      !Array.isArray(allowedBindings) ||
      allowedBindings.length < 1 ||
      new Set(allowedBindings).size !== allowedBindings.length ||
      !allowedBindings.includes(binding) ||
      allowedBindings.some((candidate) => typeof candidate !== "string" || !candidate)
    ) return undefined;
    const candidates = [];
    for (const statement of ast.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== modulePath ||
        !statement.importClause ||
        statement.importClause.isTypeOnly ||
        statement.importClause.name ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) continue;
      for (const specifier of statement.importClause.namedBindings.elements) {
        if (
          !specifier.isTypeOnly &&
          !specifier.propertyName &&
          specifier.name.text === binding
        ) candidates.push({ specifier, statement });
      }
    }
    if (candidates.length !== 1) return undefined;
    const candidate = candidates[0];
    const importedBindings = candidate.statement.importClause.namedBindings.elements;
    if (
      importedBindings.length !== allowedBindings.length ||
      importedBindings.some((element) => element.isTypeOnly || element.propertyName) ||
      importedBindings.some((element) => !allowedBindings.includes(element.name.text))
    ) {
      return undefined;
    }
    return candidate.specifier;
  }

  const registrarImport = exactRuntimeImport(
    input.registrarModulePath,
    input.registrarName
  );
  const parserImport = exactRuntimeImport(
    input.parserModulePath,
    input.parserName,
    input.parserImportBindings
  );
  if (!registrarImport || !parserImport) return false;

  const factories = ast.statements.filter(
    (statement) =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "createApiWorkerApp" &&
      statement.body
  );
  if (factories.length !== 1) return false;
  const factory = factories[0];
  const firstStatement = factory.body.statements[0];
  const lastStatement = factory.body.statements.at(-1);
  if (
    factory.body.statements.length < 3 ||
    !ts.isVariableStatement(firstStatement) ||
    (firstStatement.declarationList.flags & ts.NodeFlags.Const) === 0 ||
    firstStatement.declarationList.declarations.length !== 1 ||
    !ts.isIdentifier(firstStatement.declarationList.declarations[0].name) ||
    firstStatement.declarationList.declarations[0].name.text !== "app" ||
    !firstStatement.declarationList.declarations[0].initializer ||
    factory.body.statements
      .slice(1, -1)
      .some((statement) => !ts.isExpressionStatement(statement)) ||
    !ts.isReturnStatement(lastStatement) ||
    !lastStatement.expression ||
    !ts.isIdentifier(lastStatement.expression) ||
    lastStatement.expression.text !== "app"
  ) return false;

  const routeStatements = factory.body.statements.filter(
    (statement) =>
      ts.isExpressionStatement(statement) &&
      ts.isCallExpression(statement.expression) &&
      ts.isIdentifier(statement.expression.expression) &&
      statement.expression.expression.text === input.registrarName
  );
  if (routeStatements.length !== 1) return false;
  const routeCall = routeStatements[0].expression;
  const routeIndex = factory.body.statements.indexOf(routeStatements[0]);
  if (
    routeIndex <= 0 ||
    routeIndex >= factory.body.statements.length - 1 ||
    routeCall.arguments.length !== 2 ||
    !ts.isIdentifier(routeCall.arguments[0]) ||
    routeCall.arguments[0].text !== "app" ||
    !ts.isObjectLiteralExpression(routeCall.arguments[1])
  ) return false;

  const properties = routeCall.arguments[1].properties;
  if (
    properties.some(ts.isSpreadAssignment) ||
    properties.some(
      (property) =>
        "name" in property &&
        property.name !== undefined &&
        ts.isComputedPropertyName(property.name)
    )
  ) return false;
  const parserProperties = properties.filter(
    (property) =>
      "name" in property &&
      property.name !== undefined &&
      ((ts.isIdentifier(property.name) && property.name.text === input.optionName) ||
        (ts.isStringLiteral(property.name) && property.name.text === input.optionName))
  );
  if (
    parserProperties.length !== 1 ||
    !ts.isPropertyAssignment(parserProperties[0]) ||
    !ts.isIdentifier(parserProperties[0].initializer) ||
    parserProperties[0].initializer.text !== input.parserName
  ) return false;

  const registrarImportSymbol = checker.getSymbolAtLocation(registrarImport.name);
  const registrarCallSymbol = checker.getSymbolAtLocation(routeCall.expression);
  const parserImportSymbol = checker.getSymbolAtLocation(parserImport.name);
  const parserUseSymbol = checker.getSymbolAtLocation(parserProperties[0].initializer);
  if (
    !registrarImportSymbol ||
    registrarCallSymbol !== registrarImportSymbol ||
    !parserImportSymbol ||
    parserUseSymbol !== parserImportSymbol
  ) return false;

  const parserPropertyName =
    input.optionName === input.parserName &&
    ts.isIdentifier(parserProperties[0].name)
      ? parserProperties[0].name
      : undefined;
  let identifiersValid = true;
  function validateIdentifier(node) {
    if (ts.isIdentifier(node) && node.text === input.registrarName) {
      if (node !== registrarImport.name && node !== routeCall.expression) {
        identifiersValid = false;
      }
    }
    if (ts.isIdentifier(node) && node.text === input.parserName) {
      if (
        node !== parserImport.name &&
        node !== parserProperties[0].initializer &&
        node !== parserPropertyName
      ) {
        identifiersValid = false;
      }
    }
    ts.forEachChild(node, validateIdentifier);
  }
  validateIdentifier(ast);
  return identifiersValid;
}

function checkApiWorkerLmsReadinessPrimitivesBoundary(
  apiWorkerSource,
  lmsSyncWriteModelSource,
  lmsReadinessPrimitivesSource,
  lmsReadinessPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerLmsReadinessHardeningInput =",
    "function optionalLmsReadinessBoolean(",
    "async function lmsReadinessHardeningInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./assignmentDeliveryPrimitives",
    "./requestPrimitives",
    "export type WorkerLmsReadinessHardeningInput =",
    "export function optionalLmsReadinessBoolean(",
    "export async function lmsReadinessHardeningInputFromRequest(",
    "Number(contentLength) > 4096",
    "rawBody.length > 4096",
    "optionalAssignmentDeliveryNote(parsed.note)",
    "completeChecklist !== true",
    "retryFailedRuns !== true",
    "syncDeliveredAssignments !== true"
  ];
  const requiredTestFragments = [
    "Worker LMS readiness primitives",
    "preserves optional boolean values and rejects every non-boolean value",
    "normalizes a complete readiness command without dropping explicit false values",
    "accepts each actionable true flag and a note-only command",
    "rejects empty, integration-only, blank-note, and all-false commands",
    "accepts exact integration identifier and note boundaries",
    "rejects malformed integration identifiers and unsafe or oversized notes",
    "rejects unknown keys and tenant identity injection",
    "rejects malformed JSON, non-object bodies, and non-JSON content",
    "accepts Content-Length 4096 and rejects larger declarations",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const unsafeWriteModelFragments = ["export type WorkerLmsReadinessHardeningInput ="]
    .filter((fragment) => lmsSyncWriteModelSource.includes(fragment));
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !lmsReadinessPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !lmsReadinessPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/lmsSyncWriteModel.ts",
    lmsSyncWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/lmsReadinessPrimitives.ts",
    lmsReadinessPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, name) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === name
        )
    );
  }

  function hasExactRejectedKeySet(ast, functionName, expectedKeys) {
    const declaration = ast.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );
    if (!declaration?.body) return false;
    const keys = new Set();
    function visit(node) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
      ) {
        if (ts.isIdentifier(node.left) && node.left.text === "key" && ts.isStringLiteral(node.right)) {
          keys.add(node.right.text);
        } else if (
          ts.isStringLiteral(node.left) &&
          ts.isIdentifier(node.right) &&
          node.right.text === "key"
        ) {
          keys.add(node.left.text);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(declaration.body);
    return keys.size === expectedKeys.length && expectedKeys.every((key) => keys.has(key));
  }

  const expectedDeclarationDigests = {
    WorkerLmsReadinessHardeningInput:
      "a034d78df1bef48a720d921ef0ed83a0548dd5d0296e89dc35ad2a262930fbc2",
    optionalLmsReadinessBoolean:
      "1adf48efe8ed8df30f4ca24e980c0796d3faa2dfbee1022cd76f683e3879cace",
    lmsReadinessHardeningInputFromRequest:
      "a2f4870f5730c5e86e55846f88a8035a7dbd63a8d3f0d026055f8de6301dc745"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });
  function declarationDigest(ast, name) {
    const declaration = ast.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, ast)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");

  for (const [modulePath, binding] of [
    ["./assignmentDeliveryPrimitives", "assignmentLmsSyncPayloadError"],
    ["./assignmentDeliveryPrimitives", "optionalAssignmentDeliveryNote"],
    ["./requestPrimitives", "isRecord"],
    ["./requestPrimitives", "nonEmptyString"],
    ["./requestPrimitives", "workerPathParamPattern"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/lmsReadinessPrimitives",
    "lmsReadinessHardeningInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (!hasNamedImport(
    workerAst,
    "./api-worker/lmsReadinessPrimitives",
    "WorkerLmsReadinessHardeningInput",
    true
  )) astFailures.push("worker_type_import_missing");
  if (!hasNamedImport(
    writeModelAst,
    "./lmsReadinessPrimitives",
    "WorkerLmsReadinessHardeningInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./lmsReadinessPrimitives",
    "WorkerLmsReadinessHardeningInput"
  )) astFailures.push("write_model_type_reexport_missing");
  if (!hasExactRejectedKeySet(
    primitivesAst,
    "lmsReadinessHardeningInputFromRequest",
    [
      "completeChecklist",
      "integrationId",
      "note",
      "retryFailedRuns",
      "syncDeliveredAssignments"
    ]
  )) astFailures.push("request_key_allowlist_invalid");

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/lmsReadinessPrimitives",
    parserName: "lmsReadinessHardeningInputFromRequest",
    registrarModulePath: "./api-worker/lmsReadinessHardeningWriteRoutes",
    registrarName: "registerWorkerLmsReadinessHardeningWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerLmsReadinessHardeningWriteRoutes } from "./api-worker/lmsReadinessHardeningWriteRoutes";
import { lmsReadinessHardeningInputFromRequest } from "./api-worker/lmsReadinessPrimitives";`;
  const invalidRouteFixtures = [
    [
      "wrong_parser",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`
    ],
    [
      "duplicate_registration",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "spread_override",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`
    ],
    [
      "computed_override",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`
    ],
    [
      "duplicate_property",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest, "inputFromRequest": wrongParser }); return app; }`
    ],
    [
      "shorthand_property",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = lmsReadinessHardeningInputFromRequest; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest }); return app; }`
    ],
    [
      "method_property",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest() { return lmsReadinessHardeningInputFromRequest(new Request("https://example.test")); } }); return app; }`
    ],
    [
      "dead_block",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (false) { registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); } return app; }`
    ],
    [
      "unreachable_after_return",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); }`
    ],
    [
      "namespace_import",
      `import * as routes from "./api-worker/lmsReadinessHardeningWriteRoutes";\nimport * as parsers from "./api-worker/lmsReadinessPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: parsers.lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "dynamic_import",
      `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/lmsReadinessHardeningWriteRoutes"); const parsers = await import("./api-worker/lmsReadinessPrimitives"); routes.registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: parsers.lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "alternate_path",
      `import { registerWorkerLmsReadinessHardeningWriteRoutes } from "./api-worker/../api-worker/lmsReadinessHardeningWriteRoutes";\nimport { lmsReadinessHardeningInputFromRequest } from "./api-worker/../api-worker/lmsReadinessPrimitives";\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "conditional_return",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "throw_before_route",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; throw new Error("blocked"); registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); return app; }`
    ],
    [
      "throw_after_route",
      `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLmsReadinessHardeningWriteRoutes(app, { inputFromRequest: lmsReadinessHardeningInputFromRequest }); throw new Error("blocked"); return app; }`
    ]
  ];
  for (const [name, source] of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push(`route_wiring_${name}_false_positive`);
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerLmsReadinessHardeningWriteRoutes",
    registrarModuleFileName: "lmsReadinessHardeningWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(primitivesAst, name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-lms-readiness-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-lms-readiness-primitives-boundary", {
    astValidated: true,
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    registrarCallSites: registrarCallGraph.callSites.length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    module: path.relative(rootDir, apiWorkerLmsReadinessPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLmsReadinessPrimitivesTestPath)
  });
}

function semanticTypescriptSourceDigest(source, filePath) {
  const ast = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });
  return createHash("sha256").update(printer.printFile(ast)).digest("hex");
}

function bindingWriteReferences(ast, bindingName) {
  const sourceFileName = path.resolve(rootDir, ast.fileName);
  const source = ast.getFullText();
  const options = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(options, true);
  host.fileExists = (candidate) => path.resolve(candidate) === sourceFileName;
  host.readFile = (candidate) =>
    path.resolve(candidate) === sourceFileName ? source : undefined;
  host.getSourceFile = (candidate, languageVersion) =>
    path.resolve(candidate) === sourceFileName
      ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS)
      : undefined;
  host.writeFile = () => {};
  const program = ts.createProgram([sourceFileName], options, host);
  const sourceFile = program.getSourceFile(sourceFileName);
  if (!sourceFile) return [{ line: 0, reason: "source_file_missing" }];
  const checker = program.getTypeChecker();
  const declaration = sourceFile.statements.find(
    (statement) =>
      (ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isVariableStatement(statement)) &&
      (ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.some(
            (item) => ts.isIdentifier(item.name) && item.name.text === bindingName
          )
        : statement.name?.text === bindingName)
  );
  const declarationName = declaration && ts.isVariableStatement(declaration)
    ? declaration.declarationList.declarations.find(
        (item) => ts.isIdentifier(item.name) && item.name.text === bindingName
      )?.name
    : declaration?.name;
  const bindingSymbol = declarationName && ts.isIdentifier(declarationName)
    ? checker.getSymbolAtLocation(declarationName)
    : undefined;
  if (!bindingSymbol) return [{ line: 0, reason: "binding_symbol_missing" }];
  const references = [];

  function unwrapTarget(node) {
    let current = node;
    while (
      ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isTypeAssertionExpression(current)
    ) {
      current = current.expression;
    }
    return current;
  }

  function record(node) {
    const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    references.push({ line: position.line + 1 });
  }

  function recordWriteTarget(node) {
    const target = unwrapTarget(node);
    if (ts.isIdentifier(target)) {
      if (checker.getSymbolAtLocation(target) === bindingSymbol) record(target);
      return;
    }
    if (ts.isArrayLiteralExpression(target)) {
      for (const element of target.elements) {
        if (ts.isOmittedExpression(element)) continue;
        recordWriteTarget(ts.isSpreadElement(element) ? element.expression : element);
      }
      return;
    }
    if (ts.isObjectLiteralExpression(target)) {
      for (const property of target.properties) {
        if (ts.isShorthandPropertyAssignment(property)) {
          if (checker.getShorthandAssignmentValueSymbol(property) === bindingSymbol) {
            record(property.name);
          }
        } else if (ts.isPropertyAssignment(property)) {
          recordWriteTarget(property.initializer);
        } else if (ts.isSpreadAssignment(property)) {
          recordWriteTarget(property.expression);
        }
      }
      return;
    }
    if (
      ts.isBinaryExpression(target) &&
      target.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      recordWriteTarget(target.left);
    }
  }

  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      recordWriteTarget(node.left);
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)
    ) {
      recordWriteTarget(node.operand);
    } else if (
      (ts.isForInStatement(node) || ts.isForOfStatement(node)) &&
      !ts.isVariableDeclarationList(node.initializer)
    ) {
      recordWriteTarget(node.initializer);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return references;
}

function bindingWriteReferencesSelfTest() {
  const source = `export function canonicalParser(): void {}
declare const replacement: { canonicalParser: typeof canonicalParser };
declare const replacements: Array<typeof canonicalParser>;
declare const replacementObjects: Array<{ canonicalParser: typeof canonicalParser }>;
({ canonicalParser } = replacement);
[canonicalParser] = replacements;
for (canonicalParser of replacements) {}
for ({ canonicalParser } of replacementObjects) {}
canonicalParser++;
function localShadowWritesAreIgnored(): void {
  let canonicalParser = 0;
  ({ canonicalParser } = { canonicalParser: 1 });
  for (canonicalParser of [1]) {}
}`;
  const ast = ts.createSourceFile(
    "binding-write-reference-fixture.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const references = bindingWriteReferences(ast, "canonicalParser");
  return references.length === 5 &&
    new Set(references.map((reference) => reference.line)).size === 5;
}

function executableVitestTestDeclarationEvidence(input) {
  const ast = ts.createSourceFile(
    input.testFilePath,
    input.testSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const declarations = [];

  function literalTitle(node) {
    return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      ? node.text
      : undefined;
  }

  function callbackBody(call) {
    const callback = call.arguments[1];
    return callback &&
      (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
      ts.isBlock(callback.body)
      ? callback.body
      : undefined;
  }

  function visit(node, ancestorTitles = []) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "describe"
    ) {
      const title = node.arguments[0] ? literalTitle(node.arguments[0]) : undefined;
      const body = callbackBody(node);
      if (title !== undefined && body) {
        visit(body, [...ancestorTitles, title]);
        return;
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "it" || node.expression.text === "test")
    ) {
      const title = node.arguments[0] ? literalTitle(node.arguments[0]) : undefined;
      const body = callbackBody(node);
      if (title !== undefined && body) {
        let parserCallCount = 0;
        let expectCallCount = 0;
        let expectInvalidBodyCallCount = 0;
        let matcherCallCount = 0;
        function inspectBody(child) {
          if (ts.isCallExpression(child)) {
            if (ts.isIdentifier(child.expression)) {
              if (child.expression.text === input.parserName) parserCallCount += 1;
              if (child.expression.text === "expect") expectCallCount += 1;
              if (child.expression.text === "expectInvalidBody") {
                expectInvalidBodyCallCount += 1;
              }
            } else if (
              ts.isPropertyAccessExpression(child.expression) &&
              [
                "toBe",
                "toBeInstanceOf",
                "toEqual",
                "toMatchObject",
                "toStrictEqual",
                "toThrow"
              ].includes(child.expression.name.text)
            ) {
              matcherCallCount += 1;
            }
          }
          ts.forEachChild(child, inspectBody);
        }
        inspectBody(body);
        declarations.push({
          ancestorTitles,
          observable:
            parserCallCount > 0 &&
            (expectInvalidBodyCallCount > 0 ||
              (expectCallCount > 0 && matcherCallCount > 0)),
          parserCallCount,
          title
        });
      }
    }
    ts.forEachChild(node, (child) => visit(child, ancestorTitles));
  }
  visit(ast);

  const matchingDeclarations = declarations.filter(
    (declaration) =>
      declaration.ancestorTitles.includes(input.suiteTitle) &&
      input.testTitles.includes(declaration.title)
  );
  const missingTestTitles = input.testTitles.filter(
    (title) => matchingDeclarations.filter((declaration) => declaration.title === title).length === 0
  );
  const duplicateTestTitles = input.testTitles.filter(
    (title) => matchingDeclarations.filter((declaration) => declaration.title === title).length !== 1
  );
  const missingObservableTestTitles = input.testTitles.filter(
    (title) =>
      !matchingDeclarations.some(
        (declaration) => declaration.title === title && declaration.observable
      )
  );
  const vitestImports = new Set();
  for (const statement of ast.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === "vitest" &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const element of statement.importClause.namedBindings.elements) {
        if (!element.propertyName) vitestImports.add(element.name.text);
      }
    }
  }
  const hasRequiredVitestImports = ["describe", "expect", "it"].every((binding) =>
    vitestImports.has(binding)
  );
  const hasCanonicalParserImport = ast.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === input.parserModulePath &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some(
        (element) => !element.propertyName && element.name.text === input.parserName
      )
  );
  const semanticDigest = semanticTypescriptSourceDigest(
    input.testSource,
    input.testFilePath
  );
  const semanticDigestMatches = semanticDigest === input.expectedSemanticDigest;
  return {
    declaredTestCount: matchingDeclarations.length,
    duplicateTestTitles,
    hasCanonicalParserImport,
    hasRequiredVitestImports,
    missingObservableTestTitles,
    missingTestTitles,
    parseDiagnostics: ast.parseDiagnostics.length,
    semanticDigest,
    semanticDigestMatches,
    valid:
      ast.parseDiagnostics.length === 0 &&
      hasCanonicalParserImport &&
      hasRequiredVitestImports &&
      missingTestTitles.length === 0 &&
      duplicateTestTitles.length === 0 &&
      missingObservableTestTitles.length === 0 &&
      semanticDigestMatches
  };
}

function executedVitestTestCaseEvidence(behaviorReport, input) {
  const matchingFiles = Array.isArray(behaviorReport?.testFileResults)
    ? behaviorReport.testFileResults.filter((testFile) => testFile.path === input.testFilePath)
    : [];
  const matchingAssertions = matchingFiles.length === 1
    ? matchingFiles[0].assertions.filter(
        (assertion) =>
          assertion.ancestorTitles.includes(input.suiteTitle) &&
          input.testTitles.includes(assertion.title)
      )
    : [];
  const missingTestTitles = input.testTitles.filter(
    (title) => matchingAssertions.filter((assertion) => assertion.title === title).length === 0
  );
  const duplicateTestTitles = input.testTitles.filter(
    (title) => matchingAssertions.filter((assertion) => assertion.title === title).length !== 1
  );
  const nonPassingTestTitles = matchingAssertions
    .filter((assertion) => assertion.status !== "passed")
    .map((assertion) => assertion.title);
  return {
    duplicateTestTitles,
    executedTestCount: matchingAssertions.length,
    matchingFileCount: matchingFiles.length,
    missingTestTitles,
    nonPassingTestTitles,
    valid:
      behaviorReport?.valid === true &&
      matchingFiles.length === 1 &&
      missingTestTitles.length === 0 &&
      duplicateTestTitles.length === 0 &&
      nonPassingTestTitles.length === 0
  };
}

let vitestTestCaseEvidenceSelfTestCache;

function vitestTestCaseEvidenceSelfTest() {
  if (vitestTestCaseEvidenceSelfTestCache !== undefined) {
    return vitestTestCaseEvidenceSelfTestCache;
  }
  const testFilePath = path.join("cloudflare", "api-worker", "fixture.test.ts");
  const suiteTitle = "Verifier fixture suite";
  const testTitles = ["case one", "case two"];
  const validSource = `import { describe, expect, it } from "vitest";
import { parser } from "./parser";
async function expectInvalidBody(promise) { await expect(promise).rejects.toThrow(); }
describe("${suiteTitle}", () => {
  it("case one", async () => { await expect(parser()).resolves.toEqual({}); });
  it("case two", async () => { await expectInvalidBody(parser()); });
});`;
  const validSemanticDigest = semanticTypescriptSourceDigest(validSource, testFilePath);
  const commentOnlySource = `import { describe, expect, it } from "vitest";
import { parser } from "./parser";
// ${suiteTitle}: case one, case two
describe("smoke", () => { it("smoke", () => {}); });`;
  const validReport = {
    testFileResults: [{
      assertions: testTitles.map((title) => ({
        ancestorTitles: [suiteTitle],
        status: "passed",
        title
      })),
      path: testFilePath,
      status: "passed"
    }],
    valid: true
  };
  const smokeOnlyReport = {
    testFileResults: [{
      assertions: [{ ancestorTitles: ["smoke"], status: "passed", title: "smoke" }],
      path: testFilePath,
      status: "passed"
    }],
    valid: true
  };
  vitestTestCaseEvidenceSelfTestCache =
    executableVitestTestDeclarationEvidence({
      expectedSemanticDigest: validSemanticDigest,
      parserModulePath: "./parser",
      parserName: "parser",
      suiteTitle,
      testFilePath,
      testSource: validSource,
      testTitles
    }).valid &&
    executedVitestTestCaseEvidence(validReport, {
      suiteTitle,
      testFilePath,
      testTitles
    }).valid &&
    !executableVitestTestDeclarationEvidence({
      expectedSemanticDigest: validSemanticDigest,
      parserModulePath: "./parser",
      parserName: "parser",
      suiteTitle,
      testFilePath,
      testSource: commentOnlySource,
      testTitles
    }).valid &&
    !executedVitestTestCaseEvidence(smokeOnlyReport, {
      suiteTitle,
      testFilePath,
      testTitles
    }).valid;
  return vitestTestCaseEvidenceSelfTestCache;
}

function checkApiWorkerPolicyViolationStatusPrimitivesBoundary(
  apiWorkerSource,
  customerComplianceWriteModelSource,
  launchReadinessWriteModelSource,
  policyViolationStatusPrimitivesSource,
  policyViolationStatusPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerPolicyViolationStatusInput =",
    "async function policyViolationStatusInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/policyViolationStatusPrimitives",
    "policyViolationStatusInputFromRequest",
    "statusInputFromRequest: policyViolationStatusInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerPolicyViolationStatusInput =",
    "status: \"acknowledged\" | \"resolved\"",
    "export async function policyViolationStatusInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"status\"",
    "key !== \"resolutionNote\"",
    "parsed.status !== \"acknowledged\"",
    "parsed.status !== \"resolved\"",
    "resolutionNote.trim().length > 500",
    "parsed.status === \"resolved\"",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker policy violation status primitives";
  const requiredTestTitles = [
    "normalizes acknowledged and resolved status bodies",
    "rejects resolved status without a non-empty resolution note",
    "allows an omitted note for acknowledged status",
    "trims notes and enforces the exact 500-character boundary",
    "rejects unknown keys, tenant identity injection, and unsupported statuses",
    "rejects non-string notes and malformed JSON structures",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts exactly 4096 body characters"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !policyViolationStatusPrimitivesSource.includes(fragment)
  );
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "policyViolationStatusPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "a5bac196a10a355e3dec16658c4f2ce1c3282a06d74f13fe17219b4fe81b4f38",
    parserModulePath: "./policyViolationStatusPrimitives",
    parserName: "policyViolationStatusInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: policyViolationStatusPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const unsafeCustomerComplianceWriteModelFragments = [
    "export type WorkerPolicyViolationStatusInput ="
  ].filter((fragment) => customerComplianceWriteModelSource.includes(fragment));
  const unsafeLaunchReadinessWriteModelFragments = [
    "type WorkerPolicyViolationStatusInput ="
  ].filter((fragment) => launchReadinessWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/policyViolationStatusPrimitives.ts",
    policyViolationStatusPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    policyViolationStatusPrimitivesSource,
    "cloudflare/api-worker/policyViolationStatusPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "policyViolationStatusInputFromRequest"
  );
  const customerComplianceWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/customerComplianceWriteModel.ts",
    customerComplianceWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const launchReadinessWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/launchReadinessWriteModel.ts",
    launchReadinessWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "policyViolationStatusPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker.ts")]: [
        "FunctionDeclaration:applyWorkerPolicyViolationStatusUpdate#implementation/Parameter:input/TypeLiteral/PropertySignature:request",
        "FunctionDeclaration:policyViolationStatusAuditAction#implementation/Parameter:request",
        "FunctionDeclaration:policyViolationStatusAuditMetadata#implementation/Parameter:input/TypeLiteral/PropertySignature:request"
      ],
      [path.join("cloudflare", "api-worker", "customerComplianceWriteModel.ts")]: [
        "TypeAliasDeclaration:CustomerComplianceWriteModelDependencies/TypeLiteral/MethodSignature:applyWorkerPolicyViolationStatusUpdate#signature/Parameter:input/TypeLiteral/PropertySignature:request",
        "TypeAliasDeclaration:CustomerComplianceWriteModelDependencies/TypeLiteral/MethodSignature:policyViolationStatusAuditAction#signature/Parameter:request",
        "TypeAliasDeclaration:CustomerComplianceWriteModelDependencies/TypeLiteral/MethodSignature:policyViolationStatusAuditMetadata#signature/Parameter:input/TypeLiteral/PropertySignature:request",
        "FunctionDeclaration:createCustomerComplianceWriteModel#implementation/TypeLiteral/MethodSignature:updatePolicyViolationStatusInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody",
        "FunctionDeclaration:createCustomerComplianceWriteModel#implementation/Block/FunctionDeclaration:updatePolicyViolationStatusInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody"
      ],
      [path.join("cloudflare", "api-worker", "launchReadinessWriteModel.ts")]: [
        "TypeAliasDeclaration:LaunchReadinessWriteModelDependencies/TypeLiteral/MethodSignature:applyWorkerPolicyViolationStatusUpdate#signature/Parameter:input/TypeLiteral/PropertySignature:request",
        "TypeAliasDeclaration:LaunchReadinessWriteModelDependencies/TypeLiteral/MethodSignature:policyViolationStatusAuditAction#signature/Parameter:request",
        "TypeAliasDeclaration:LaunchReadinessWriteModelDependencies/TypeLiteral/MethodSignature:policyViolationStatusAuditMetadata#signature/Parameter:input/TypeLiteral/PropertySignature:request",
        "FunctionDeclaration:createLaunchReadinessWriteModel#implementation/Block/FunctionDeclaration:hardenPolicyReadinessInPostgres#implementation/Block/ReturnStatement/CallExpression/ObjectLiteralExpression/PropertyAssignment/ArrowFunction/Block/ForOfStatement/Block/FirstStatement/VariableDeclarationList/VariableDeclaration:requestBody"
      ]
    },
    typeName: "WorkerPolicyViolationStatusInput"
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "16144e0e7ae5817074b3f9247e390f294f64f99568fc7df5c26de5d39e2f3dfb"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (customerComplianceWriteModelAst.parseDiagnostics.length) {
    astFailures.push("customer_compliance_write_model_parse_diagnostics");
  }
  if (launchReadinessWriteModelAst.parseDiagnostics.length) {
    astFailures.push("launch_readiness_write_model_parse_diagnostics");
  }
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/policyViolationStatusPrimitives",
    "policyViolationStatusInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (!hasNamedImport(
    workerAst,
    "./api-worker/policyViolationStatusPrimitives",
    "WorkerPolicyViolationStatusInput",
    true
  )) astFailures.push("worker_type_import_missing");
  if (!hasNamedImport(primitivesAst, "./requestPrimitives", "isRecord", false)) {
    astFailures.push("primitives_request_import_missing");
  }
  if (!hasNamedImport(primitivesAst, "./workerErrors", "WorkerAuthorizationError", false)) {
    astFailures.push("primitives_error_import_missing");
  }
  if (!hasNamedImport(
    customerComplianceWriteModelAst,
    "./policyViolationStatusPrimitives",
    "WorkerPolicyViolationStatusInput",
    true
  )) astFailures.push("customer_compliance_write_model_type_import_missing");
  if (!hasTypeReExport(
    customerComplianceWriteModelAst,
    "./policyViolationStatusPrimitives",
    "WorkerPolicyViolationStatusInput"
  )) astFailures.push("customer_compliance_write_model_type_reexport_missing");
  if (!hasNamedImport(
    launchReadinessWriteModelAst,
    "./policyViolationStatusPrimitives",
    "WorkerPolicyViolationStatusInput",
    true
  )) astFailures.push("launch_readiness_write_model_type_import_missing");
  const expectedDeclarationDigests = {
    WorkerPolicyViolationStatusInput:
      "283e256c89c84d96c5725a73da8d0af0c39ce45d72e72fcf9d70a113f1b8d671",
    policyViolationStatusInputFromRequest:
      "395664e922a270e2939b3c6dd55a5c1b32ef4d8648222573763315ca6befc654"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "statusInputFromRequest",
    parserModulePath: "./api-worker/policyViolationStatusPrimitives",
    parserName: "policyViolationStatusInputFromRequest",
    registrarModulePath: "./api-worker/policyViolationStatusWriteRoutes",
    registrarName: "registerWorkerPolicyViolationStatusWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerPolicyViolationStatusWriteRoutes } from "./api-worker/policyViolationStatusWriteRoutes";
import { policyViolationStatusInputFromRequest } from "./api-worker/policyViolationStatusPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest }); registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest, ...{ statusInputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest, ["statusInput" + "FromRequest"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const statusInputFromRequest = policyViolationStatusInputFromRequest; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest() { return policyViolationStatusInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/policyViolationStatusWriteRoutes";\nimport * as parsers from "./api-worker/policyViolationStatusPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: parsers.policyViolationStatusInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/policyViolationStatusWriteRoutes"); const parsers = await import("./api-worker/policyViolationStatusPrimitives"); routes.registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: parsers.policyViolationStatusInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerPolicyViolationStatusWriteRoutes(app, { statusInputFromRequest: policyViolationStatusInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerPolicyViolationStatusWriteRoutes",
    registrarModuleFileName: "policyViolationStatusWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeCustomerComplianceWriteModelFragments.length ||
    unsafeLaunchReadinessWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-policy-violation-status-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeCustomerComplianceWriteModelFragments,
      unsafeLaunchReadinessWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-policy-violation-status-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    module: path.relative(rootDir, apiWorkerPolicyViolationStatusPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerPolicyViolationStatusPrimitivesTestPath)
  });
}

function checkApiWorkerPolicyViolationWorkOrderPrimitivesBoundary(
  apiWorkerSource,
  customerComplianceWriteModelSource,
  policyViolationWorkOrderPrimitivesSource,
  policyViolationWorkOrderPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerPolicyViolationWorkOrdersInput =",
    "async function policyViolationWorkOrdersInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/policyViolationWorkOrderPrimitives",
    "inputFromRequest: policyViolationWorkOrdersInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./launchInputPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerPolicyViolationWorkOrdersInput =",
    "export async function policyViolationWorkOrdersInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"violationIds\"",
    "key !== \"note\"",
    "parsed.violationIds.length > 100",
    "workerPathParamPattern.test(trimmed)",
    "launchInputSafeText(parsed.note, 500)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker policy violation work-order primitives";
  const requiredTestTitles = [
    "accepts an empty command and normalizes a note-only command",
    "trims, deduplicates, and preserves the input order of violation ids",
    "accepts exactly 100 path-safe violation ids and rejects more",
    "rejects malformed or unsafe violation id arrays",
    "enforces safe note normalization and the exact 500-character boundary",
    "rejects unknown keys, identity injection, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts exactly 4096 body characters"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !policyViolationWorkOrderPrimitivesSource.includes(fragment)
  );
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "policyViolationWorkOrderPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "bec685e3bfa5f481a958faddb62830494a78cff208056599ca1eadee8c282cd3",
    parserModulePath: "./policyViolationWorkOrderPrimitives",
    parserName: "policyViolationWorkOrdersInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: policyViolationWorkOrderPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const unsafeWriteModelFragments = ["export type WorkerPolicyViolationWorkOrdersInput ="]
    .filter((fragment) => customerComplianceWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/policyViolationWorkOrderPrimitives.ts",
    policyViolationWorkOrderPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    policyViolationWorkOrderPrimitivesSource,
    "cloudflare/api-worker/policyViolationWorkOrderPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "policyViolationWorkOrdersInputFromRequest"
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/customerComplianceWriteModel.ts",
    customerComplianceWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "policyViolationWorkOrderPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "customerComplianceWriteModel.ts")]: [
        "FunctionDeclaration:createCustomerComplianceWriteModel#implementation/TypeLiteral/MethodSignature:createPolicyViolationWorkOrdersInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody",
        "FunctionDeclaration:createCustomerComplianceWriteModel#implementation/Block/FunctionDeclaration:createPolicyViolationWorkOrdersInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody"
      ]
    },
    typeName: "WorkerPolicyViolationWorkOrdersInput"
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "3043bbc27d05a43bcf5d1d6dbdb3c8b357d6c8cb29f426abc9afc1f959845c25"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/policyViolationWorkOrderPrimitives",
    "policyViolationWorkOrdersInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (hasNamedImport(
    workerAst,
    "./api-worker/policyViolationWorkOrderPrimitives",
    "WorkerPolicyViolationWorkOrdersInput",
    true
  )) astFailures.push("worker_unused_type_import_present");
  for (const [modulePath, binding] of [
    ["./launchInputPrimitives", "launchInputSafeText"],
    ["./requestPrimitives", "isRecord"],
    ["./requestPrimitives", "workerPathParamPattern"],
    ["./workerErrors", "WorkerAuthorizationError"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }
  if (!hasNamedImport(
    writeModelAst,
    "./policyViolationWorkOrderPrimitives",
    "WorkerPolicyViolationWorkOrdersInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./policyViolationWorkOrderPrimitives",
    "WorkerPolicyViolationWorkOrdersInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    WorkerPolicyViolationWorkOrdersInput:
      "dcdbf9bc7d7349624312d3198fb553567a896942dad92e2659992f7f284f399f",
    policyViolationWorkOrdersInputFromRequest:
      "970ffb26d2664a484c734b37f29eeaf98587396150c9d5c64343d2913b05825a"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/policyViolationWorkOrderPrimitives",
    parserName: "policyViolationWorkOrdersInputFromRequest",
    registrarModulePath: "./api-worker/policyViolationWorkOrderWriteRoutes",
    registrarName: "registerWorkerPolicyViolationWorkOrderWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerPolicyViolationWorkOrderWriteRoutes } from "./api-worker/policyViolationWorkOrderWriteRoutes";
import { policyViolationWorkOrdersInputFromRequest } from "./api-worker/policyViolationWorkOrderPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest }); registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = policyViolationWorkOrdersInputFromRequest; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest() { return policyViolationWorkOrdersInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/policyViolationWorkOrderWriteRoutes";\nimport * as parsers from "./api-worker/policyViolationWorkOrderPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: parsers.policyViolationWorkOrdersInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/policyViolationWorkOrderWriteRoutes"); const parsers = await import("./api-worker/policyViolationWorkOrderPrimitives"); routes.registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: parsers.policyViolationWorkOrdersInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerPolicyViolationWorkOrderWriteRoutes(app, { inputFromRequest: policyViolationWorkOrdersInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerPolicyViolationWorkOrderWriteRoutes",
    registrarModuleFileName: "policyViolationWorkOrderWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-policy-violation-work-order-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-policy-violation-work-order-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    module: path.relative(rootDir, apiWorkerPolicyViolationWorkOrderPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerPolicyViolationWorkOrderPrimitivesTestPath)
  });
}

function checkApiWorkerUserDeprovisionPrimitivesBoundary(
  apiWorkerSource,
  userAccessControlWriteModelSource,
  userDeprovisionPrimitivesSource,
  userDeprovisionPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerDeprovisionUserInput =",
    "async function userDeprovisionInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/userDeprovisionPrimitives",
    "inputFromRequest: userDeprovisionInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerDeprovisionUserInput =",
    "export async function userDeprovisionInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"reason\"",
    "key !== \"userType\"",
    "nonEmptyString(parsed.reason)",
    "reason.length < 3",
    "reason.length > 500",
    "parsed.userType !== \"teacher\"",
    "parsed.userType !== \"student\"",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker user deprovision primitives";
  const requiredTestTitles = [
    "normalizes teacher and student deprovision commands",
    "accepts reasons at the exact 3 and 500 character boundaries",
    "rejects missing, non-string, blank, short, and oversized reasons",
    "rejects missing or unsupported user types",
    "rejects unknown keys, identity injection, arrays, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 4096 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !userDeprovisionPrimitivesSource.includes(fragment)
  );
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "userDeprovisionPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "9cfea10b8868f104b9a1ca9f197a9f8a3997593310e1283d524e1c52e8e50b76",
    parserModulePath: "./userDeprovisionPrimitives",
    parserName: "userDeprovisionInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: userDeprovisionPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const unsafeWriteModelFragments = ["export type WorkerDeprovisionUserInput ="]
    .filter((fragment) => userAccessControlWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/userDeprovisionPrimitives.ts",
    userDeprovisionPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    userDeprovisionPrimitivesSource,
    "cloudflare/api-worker/userDeprovisionPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "userDeprovisionInputFromRequest"
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/userAccessControlWriteModel.ts",
    userAccessControlWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "userDeprovisionPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "userAccessControlWriteModel.ts")]: [
        "FunctionDeclaration:createUserAccessControlWriteModel#implementation/TypeLiteral/MethodSignature:deprovisionEnterpriseUserInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody",
        "FunctionDeclaration:createUserAccessControlWriteModel#implementation/Block/FunctionDeclaration:assertUserDeprovisionTargetAllowed#implementation/Parameter:input/TypeLiteral/PropertySignature:request",
        "FunctionDeclaration:createUserAccessControlWriteModel#implementation/Block/FunctionDeclaration:deprovisionEnterpriseUserInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody"
      ]
    },
    typeName: "WorkerDeprovisionUserInput"
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "db2715160e01340f8fe81d7e8daebaa3cca38b035aec32690b92481efcb26374"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/userDeprovisionPrimitives",
    "userDeprovisionInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (hasNamedImport(
    workerAst,
    "./api-worker/userDeprovisionPrimitives",
    "WorkerDeprovisionUserInput",
    true
  )) astFailures.push("worker_unused_type_import_present");
  for (const [modulePath, binding] of [
    ["./requestPrimitives", "isRecord"],
    ["./requestPrimitives", "nonEmptyString"],
    ["./workerErrors", "WorkerAuthorizationError"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }
  if (!hasNamedImport(
    writeModelAst,
    "./userDeprovisionPrimitives",
    "WorkerDeprovisionUserInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./userDeprovisionPrimitives",
    "WorkerDeprovisionUserInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    WorkerDeprovisionUserInput:
      "d02d75317e99dc4cc8f0daa586cbe70cedcaed40b86618e7347230202b86bb4f",
    userDeprovisionInputFromRequest:
      "fee9847b98c33e2c6f9049e11bbb1b54d95cb875e50626979f6ff04a6f8884d4"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/userDeprovisionPrimitives",
    parserName: "userDeprovisionInputFromRequest",
    registrarModulePath: "./api-worker/userDeprovisionWriteRoutes",
    registrarName: "registerWorkerUserDeprovisionWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerUserDeprovisionWriteRoutes } from "./api-worker/userDeprovisionWriteRoutes";
import { userDeprovisionInputFromRequest } from "./api-worker/userDeprovisionPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest }); registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = userDeprovisionInputFromRequest; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest() { return userDeprovisionInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/userDeprovisionWriteRoutes";\nimport * as parsers from "./api-worker/userDeprovisionPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: parsers.userDeprovisionInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/userDeprovisionWriteRoutes"); const parsers = await import("./api-worker/userDeprovisionPrimitives"); routes.registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: parsers.userDeprovisionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerUserDeprovisionWriteRoutes(app, { inputFromRequest: userDeprovisionInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerUserDeprovisionWriteRoutes",
    registrarModuleFileName: "userDeprovisionWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-user-deprovision-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-user-deprovision-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    module: path.relative(rootDir, apiWorkerUserDeprovisionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerUserDeprovisionPrimitivesTestPath)
  });
}

function checkApiWorkerLaunchSlaMonitorPrimitivesBoundary(
  apiWorkerSource,
  launchWorkOrderWriteModelSource,
  launchSlaMonitorPrimitivesSource,
  launchSlaMonitorPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type LaunchSlaMonitorTrigger =",
    "type WorkerLaunchSlaMonitorInput =",
    "async function launchSlaMonitorInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/launchSlaMonitorPrimitives",
    "inputFromRequest: launchSlaMonitorInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./launchInputPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type LaunchSlaMonitorTrigger = \"manual\" | \"scheduled\";",
    "export type WorkerLaunchSlaMonitorInput =",
    "export async function launchSlaMonitorInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"trigger\"",
    "key !== \"note\"",
    "launchInputSafeText(parsed.note, 500)",
    "trigger !== \"manual\"",
    "trigger !== \"scheduled\"",
    "typeof parsed.note !== \"string\"",
    "trigger as LaunchSlaMonitorTrigger",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker launch SLA monitor primitives";
  const requiredTestTitles = [
    "accepts empty, manual, and scheduled monitor commands",
    "accepts blank and exact 500-character notes",
    "rejects unsupported trigger values",
    "rejects non-string, oversized, and control-character notes",
    "rejects unknown keys, identity injection, arrays, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 4096 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !launchSlaMonitorPrimitivesSource.includes(fragment)
  );
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "launchSlaMonitorPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "d3b33bea943b62562aba66018e5fe21098c93dce6ec28175f809a2dd277fa57d",
    parserModulePath: "./launchSlaMonitorPrimitives",
    parserName: "launchSlaMonitorInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: launchSlaMonitorPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const unsafeWriteModelFragments = [
    "type LaunchSlaMonitorTrigger =",
    "type WorkerLaunchSlaMonitorInput ="
  ].filter((fragment) => launchWorkOrderWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/launchSlaMonitorPrimitives.ts",
    launchSlaMonitorPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    launchSlaMonitorPrimitivesSource,
    "cloudflare/api-worker/launchSlaMonitorPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "launchSlaMonitorInputFromRequest"
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/launchWorkOrderWriteModel.ts",
    launchWorkOrderWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "launchSlaMonitorPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "launchWorkOrderWriteModel.ts")]: [
        "FunctionDeclaration:createLaunchWorkOrderWriteModel#implementation/TypeLiteral/MethodSignature:runLaunchSlaMonitorInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody",
        "FunctionDeclaration:createLaunchWorkOrderWriteModel#implementation/Block/FunctionDeclaration:runLaunchSlaMonitorInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody"
      ]
    },
    typeName: "WorkerLaunchSlaMonitorInput"
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "6b79cdc6785a5d2a9e3dc832ac87a8572f895be3e96ed2f9803d47f89d5a924f"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/launchSlaMonitorPrimitives",
    "launchSlaMonitorInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  for (const typeName of ["LaunchSlaMonitorTrigger", "WorkerLaunchSlaMonitorInput"]) {
    if (hasNamedImport(
      workerAst,
      "./api-worker/launchSlaMonitorPrimitives",
      typeName,
      true
    )) astFailures.push(`worker_unused_type_import_present:${typeName}`);
  }
  for (const [modulePath, binding] of [
    ["./launchInputPrimitives", "launchInputSafeText"],
    ["./requestPrimitives", "isRecord"],
    ["./workerErrors", "WorkerAuthorizationError"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }
  for (const typeName of ["LaunchSlaMonitorTrigger", "WorkerLaunchSlaMonitorInput"]) {
    if (!hasNamedImport(
      writeModelAst,
      "./launchSlaMonitorPrimitives",
      typeName,
      true
    )) astFailures.push(`write_model_type_import_missing:${typeName}`);
    if (!hasTypeReExport(
      writeModelAst,
      "./launchSlaMonitorPrimitives",
      typeName
    )) astFailures.push(`write_model_type_reexport_missing:${typeName}`);
  }

  const expectedDeclarationDigests = {
    LaunchSlaMonitorTrigger:
      "45bb24d75085a58bea4a022ace898bd9886f010d5079f5021db6a120e918d1c2",
    WorkerLaunchSlaMonitorInput:
      "75a5070e92c4191409fc28705a18b4d0b659d68ed6c73ae9cd2796ec03e28a69",
    launchSlaMonitorInputFromRequest:
      "949a02e4ea3cd86bb6cdc6157daccbded8bbe36775fdc18b216b8a89c8664275"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/launchSlaMonitorPrimitives",
    parserName: "launchSlaMonitorInputFromRequest",
    registrarModulePath: "./api-worker/launchWorkOrderSlaMonitorWriteRoutes",
    registrarName: "registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes } from "./api-worker/launchWorkOrderSlaMonitorWriteRoutes";
import { launchSlaMonitorInputFromRequest } from "./api-worker/launchSlaMonitorPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest }); registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = launchSlaMonitorInputFromRequest; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest() { return launchSlaMonitorInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/launchWorkOrderSlaMonitorWriteRoutes";\nimport * as parsers from "./api-worker/launchSlaMonitorPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: parsers.launchSlaMonitorInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/launchWorkOrderSlaMonitorWriteRoutes"); const parsers = await import("./api-worker/launchSlaMonitorPrimitives"); routes.registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: parsers.launchSlaMonitorInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes(app, { inputFromRequest: launchSlaMonitorInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes",
    registrarModuleFileName: "launchWorkOrderSlaMonitorWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-sla-monitor-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-launch-sla-monitor-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    module: path.relative(rootDir, apiWorkerLaunchSlaMonitorPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLaunchSlaMonitorPrimitivesTestPath)
  });
}

function checkApiWorkerLaunchReadinessHardeningPrimitivesBoundary(
  apiWorkerSource,
  launchReadinessWriteModelSource,
  launchReadinessHardeningPrimitivesSource,
  launchReadinessHardeningPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerLaunchReadinessHardeningInput =",
    "async function launchReadinessHardeningInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/launchReadinessHardeningPrimitives",
    "inputFromRequest: launchReadinessHardeningInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./aiOutboxEventPrimitives",
    "./launchInputPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerLaunchReadinessHardeningInput =",
    "export async function launchReadinessHardeningInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"note\"",
    "key !== \"activateBilling\"",
    "assertNoOutboxSecretFields(",
    "typeof parsed.activateBilling !== \"boolean\"",
    "launchInputSafeText(parsed.note, 800)",
    "parsed.activateBilling === undefined",
    "{ activateBilling: parsed.activateBilling }",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker launch readiness hardening primitives";
  const requiredTestTitles = [
    "accepts empty, billing activation, and billing preservation commands",
    "accepts absent, null, blank, and exact 800-character notes",
    "rejects non-boolean billing activation values",
    "rejects invalid and secret-bearing notes",
    "rejects unknown keys, identity injection, arrays, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 4096 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !launchReadinessHardeningPrimitivesSource.includes(fragment)
  );
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "launchReadinessHardeningPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "f3730de47f61dd485af945000a759eaa287c42bd8645bb3588192d11bf332cf3",
    parserModulePath: "./launchReadinessHardeningPrimitives",
    parserName: "launchReadinessHardeningInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: launchReadinessHardeningPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const unsafeWriteModelFragments = [
    "type WorkerLaunchReadinessHardeningInput ="
  ].filter((fragment) => launchReadinessWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/launchReadinessHardeningPrimitives.ts",
    launchReadinessHardeningPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    launchReadinessHardeningPrimitivesSource,
    "cloudflare/api-worker/launchReadinessHardeningPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "launchReadinessHardeningInputFromRequest"
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/launchReadinessWriteModel.ts",
    launchReadinessWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const workerTypeUseSite =
    "TypeAliasDeclaration:WorkerLaunchApprovalHardeningInput/IntersectionType";
  const writeModelBaseTypeUseSite =
    "TypeAliasDeclaration:WorkerLaunchApprovalHardeningInput/IntersectionType";
  const writeModelWrappedSignatureUseSite =
    "FunctionDeclaration:createLaunchReadinessWriteModel#implementation/TypeLiteral/MethodSignature:hardenLaunchReadinessInPostgres#signature/Parameter:input/TypeReference";
  const writeModelRequestBodyUseSite =
    "FunctionDeclaration:createLaunchReadinessWriteModel#implementation/Block/FunctionDeclaration:hardenLaunchReadinessInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "launchReadinessHardeningPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker.ts")]: [workerTypeUseSite],
      [path.join("cloudflare", "api-worker", "launchReadinessWriteModel.ts")]: [
        writeModelBaseTypeUseSite,
        writeModelWrappedSignatureUseSite,
        writeModelRequestBodyUseSite
      ]
    },
    typeName: "WorkerLaunchReadinessHardeningInput",
    wrappedConsumerTypeUseSites: {
      [path.join("cloudflare", "api-worker.ts")]: [workerTypeUseSite],
      [path.join("cloudflare", "api-worker", "launchReadinessWriteModel.ts")]: [
        writeModelBaseTypeUseSite,
        writeModelWrappedSignatureUseSite
      ]
    }
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "03b9faab6c00de2248ed9484250e8d48facc08884b3f63bfcedc72c664929965"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/launchReadinessHardeningPrimitives",
    "launchReadinessHardeningInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (!hasNamedImport(
    workerAst,
    "./api-worker/launchReadinessHardeningPrimitives",
    "WorkerLaunchReadinessHardeningInput",
    true
  )) astFailures.push("worker_type_import_missing");
  for (const [modulePath, binding] of [
    ["./aiOutboxEventPrimitives", "assertNoOutboxSecretFields"],
    ["./launchInputPrimitives", "launchInputSafeText"],
    ["./requestPrimitives", "isRecord"],
    ["./workerErrors", "WorkerAuthorizationError"]
  ]) {
    if (!hasNamedImport(primitivesAst, modulePath, binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${modulePath}:${binding}`);
    }
  }
  if (!hasNamedImport(
    writeModelAst,
    "./launchReadinessHardeningPrimitives",
    "WorkerLaunchReadinessHardeningInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (hasTypeReExport(
    writeModelAst,
    "./launchReadinessHardeningPrimitives",
    "WorkerLaunchReadinessHardeningInput"
  )) astFailures.push("write_model_unexpected_public_type_reexport");

  const expectedDeclarationDigests = {
    WorkerLaunchReadinessHardeningInput:
      "5b4b13046594a30820d269c2599c1315d7ff2b439fe176f5cfca608eeb5370cc",
    launchReadinessHardeningInputFromRequest:
      "10aff37f77a2a97601cfeb32828d946c7b9c8bae527f785e08393140424078d0"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/launchReadinessHardeningPrimitives",
    parserName: "launchReadinessHardeningInputFromRequest",
    registrarModulePath: "./api-worker/launchReadinessHardeningWriteRoutes",
    registrarName: "registerWorkerLaunchReadinessHardeningWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerLaunchReadinessHardeningWriteRoutes } from "./api-worker/launchReadinessHardeningWriteRoutes";
import { launchReadinessHardeningInputFromRequest } from "./api-worker/launchReadinessHardeningPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest }); registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = launchReadinessHardeningInputFromRequest; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest() { return launchReadinessHardeningInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/launchReadinessHardeningWriteRoutes";\nimport * as parsers from "./api-worker/launchReadinessHardeningPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: parsers.launchReadinessHardeningInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/launchReadinessHardeningWriteRoutes"); const parsers = await import("./api-worker/launchReadinessHardeningPrimitives"); routes.registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: parsers.launchReadinessHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerLaunchReadinessHardeningWriteRoutes(app, { inputFromRequest: launchReadinessHardeningInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerLaunchReadinessHardeningWriteRoutes",
    registrarModuleFileName: "launchReadinessHardeningWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-readiness-hardening-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-launch-readiness-hardening-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    wrappedTypeReferencesValidated:
      typeOwnershipEvidence.wrappedCanonicalTypeUseSites.length,
    wrappedTypeUseSiteEvidenceSelfTestValidated:
      typeOwnershipEvidence.wrappedTypeUseSiteEvidenceSelfTestValidated,
    module: path.relative(rootDir, apiWorkerLaunchReadinessHardeningPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerLaunchReadinessHardeningPrimitivesTestPath)
  });
}

function checkApiWorkerAccessReviewCreationPrimitivesBoundary(
  apiWorkerSource,
  accessReviewWriteModelSource,
  accessReviewCreationPrimitivesSource,
  accessReviewCreationPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerAccessReviewCreationInput =",
    "function accessReviewIsoInput(",
    "async function accessReviewCreationInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/accessReviewCreationPrimitives",
    "inputFromRequest: accessReviewCreationInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAccessReviewCreationInput =",
    "export function accessReviewIsoInput(",
    "export async function accessReviewCreationInputFromRequest(",
    "Number(contentLength) > 2048",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 2048",
    "key !== \"periodStart\"",
    "key !== \"periodEnd\"",
    "timestampMs(candidate)",
    "new Date(timestamp).toISOString()",
    "new Date(periodStart).getTime() > new Date(periodEnd).getTime()",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker access review creation primitives";
  const requiredTestTitles = [
    "accepts empty and bounded period commands with canonical timestamps",
    "accepts equal period boundaries and independently omitted boundaries",
    "rejects reversed periods",
    "rejects null, blank, invalid, and non-string period values",
    "rejects unknown keys, identity injection, arrays, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 2048 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !accessReviewCreationPrimitivesSource.includes(fragment)
  );
  const unsafeWriteModelFragments = [
    "type WorkerAccessReviewCreationInput ="
  ].filter((fragment) => accessReviewWriteModelSource.includes(fragment));
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "accessReviewCreationPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "2fd723e8a09c831044149311f817091ef673e8a1758e9bf7c74fbcf31e1277f6",
    parserModulePath: "./accessReviewCreationPrimitives",
    parserName: "accessReviewCreationInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: accessReviewCreationPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewCreationPrimitives.ts",
    accessReviewCreationPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewWriteModel.ts",
    accessReviewWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    accessReviewCreationPrimitivesSource,
    "cloudflare/api-worker/accessReviewCreationPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "accessReviewCreationInputFromRequest"
  );
  const helperBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "accessReviewIsoInput"
  );
  const hardeningModuleBaseTypeUseSite =
    "TypeAliasDeclaration:WorkerAccessReviewHardeningInput/IntersectionType";
  const writeModelSignatureUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/TypeLiteral/MethodSignature:createAccessReviewInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelTransactionUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/Block/FunctionDeclaration:createAccessReviewInTransaction#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelImplementationUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/Block/FunctionDeclaration:createAccessReviewInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "accessReviewCreationPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "accessReviewHardeningPrimitives.ts")]: [
        hardeningModuleBaseTypeUseSite
      ],
      [path.join("cloudflare", "api-worker", "accessReviewWriteModel.ts")]: [
        writeModelSignatureUseSite,
        writeModelTransactionUseSite,
        writeModelImplementationUseSite
      ]
    },
    typeName: "WorkerAccessReviewCreationInput",
    wrappedConsumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "accessReviewHardeningPrimitives.ts")]: [
        hardeningModuleBaseTypeUseSite
      ]
    }
  });
  const helperCallSites = [];
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function collectHelperCallSites(node, functionName) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "accessReviewIsoInput"
    ) {
      helperCallSites.push(functionName);
    }
    const nextFunctionName =
      ts.isFunctionDeclaration(node) && node.name
        ? node.name.text
        : functionName;
    ts.forEachChild(node, (child) => collectHelperCallSites(child, nextFunctionName));
  }
  collectHelperCallSites(workerAst, undefined);

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "057eca160522ef9c3f9a31c962d937883f6cdc3ea6f403bde4e8bf4c414d8032"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (helperBindingWriteReferences.length) {
    astFailures.push("helper_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (helperCallSites.length !== 0) {
    astFailures.push(`worker_helper_call_sites_invalid:${helperCallSites.join(",")}`);
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/accessReviewCreationPrimitives",
    "accessReviewCreationInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing:accessReviewCreationInputFromRequest");
  if (hasNamedImport(
    workerAst,
    "./api-worker/accessReviewCreationPrimitives",
    "accessReviewIsoInput",
    false
  )) astFailures.push("worker_stale_helper_import_present:accessReviewIsoInput");
  for (const binding of ["isRecord", "nonEmptyString", "timestampMs"]) {
    if (!hasNamedImport(primitivesAst, "./requestPrimitives", binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${binding}`);
    }
  }
  if (!hasNamedImport(
    primitivesAst,
    "./workerErrors",
    "WorkerAuthorizationError",
    false
  )) astFailures.push("primitives_worker_error_import_missing");
  if (!hasNamedImport(
    writeModelAst,
    "./accessReviewCreationPrimitives",
    "WorkerAccessReviewCreationInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./accessReviewCreationPrimitives",
    "WorkerAccessReviewCreationInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    WorkerAccessReviewCreationInput:
      "5634f959d338787942750be4644989aa5d78e658992529505f094c65ecf2f0d8",
    accessReviewIsoInput:
      "389b36ac582b1683c7eeb461bfdf832adca77cd12d6afa7649d69549ec465654",
    accessReviewCreationInputFromRequest:
      "c691b7665bf77d64d28e68187bf53b0476835c7acb8857d0a7baff4dcccc884e"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/accessReviewCreationPrimitives",
    parserName: "accessReviewCreationInputFromRequest",
    registrarModulePath: "./api-worker/accessReviewCreationWriteRoutes",
    registrarName: "registerWorkerAccessReviewCreationWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerAccessReviewCreationWriteRoutes } from "./api-worker/accessReviewCreationWriteRoutes";
import { accessReviewCreationInputFromRequest } from "./api-worker/accessReviewCreationPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = accessReviewCreationInputFromRequest; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest() { return accessReviewCreationInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/accessReviewCreationWriteRoutes";\nimport * as parsers from "./api-worker/accessReviewCreationPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: parsers.accessReviewCreationInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/accessReviewCreationWriteRoutes"); const parsers = await import("./api-worker/accessReviewCreationPrimitives"); routes.registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: parsers.accessReviewCreationInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); }`
  ];
  invalidRouteFixtures.push(
    `import { registerWorkerAccessReviewCreationWriteRoutes } from "./api-worker/accessReviewCreationWriteRoutes";\nimport { accessReviewCreationInputFromRequest, accessReviewIsoInput as aliasedAccessReviewIsoInput } from "./api-worker/accessReviewCreationPrimitives";\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); return app; }`,
    `import { registerWorkerAccessReviewCreationWriteRoutes } from "./api-worker/accessReviewCreationWriteRoutes";\nimport { accessReviewCreationInputFromRequest, accessReviewIsoInput, unexpectedParserHelper } from "./api-worker/accessReviewCreationPrimitives";\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCreationWriteRoutes(app, { inputFromRequest: accessReviewCreationInputFromRequest }); return app; }`
  );
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerAccessReviewCreationWriteRoutes",
    registrarModuleFileName: "accessReviewCreationWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingPrimitivesFragments.length ||
    missingWorkerFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-access-review-creation-primitives-boundary", {
      astFailures,
      helperBindingWriteReferences,
      helperCallSites,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-access-review-creation-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    helperCallSitesValidated: helperCallSites.length,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    wrappedTypeReferencesValidated:
      typeOwnershipEvidence.wrappedCanonicalTypeUseSites.length,
    wrappedTypeUseSiteEvidenceSelfTestValidated:
      typeOwnershipEvidence.wrappedTypeUseSiteEvidenceSelfTestValidated,
    module: path.relative(rootDir, apiWorkerAccessReviewCreationPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAccessReviewCreationPrimitivesTestPath)
  });
}

function checkApiWorkerAccessReviewHardeningCompletionNoteTypeGuard(
  parserSource,
  apiWorkerTestSource,
  behaviorReport
) {
  const parserAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    parserSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const testFilePath = path.join("cloudflare", "api-worker.test.ts");
  const testAst = ts.createSourceFile(
    testFilePath,
    apiWorkerTestSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const testTitle =
    "rejects non-string Worker access review hardening completion notes before opening PostgreSQL";
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });
  const parserDeclarations = parserAst.statements.filter(
    (statement) =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "accessReviewHardeningInputFromRequest"
  );
  const parserDeclarationDigest = parserDeclarations.length === 1
    ? createHash("sha256").update(
        printer
          .printNode(ts.EmitHint.Unspecified, parserDeclarations[0], parserAst)
          .replace(/^export /, "")
      ).digest("hex")
    : undefined;
  const testDeclarations = [];

  function collectTestDeclarations(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "it" &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === testTitle
    ) {
      testDeclarations.push(node);
    }
    ts.forEachChild(node, collectTestDeclarations);
  }
  collectTestDeclarations(testAst);
  const testDeclarationDigest = testDeclarations.length === 1
    ? createHash("sha256").update(
        printer.printNode(ts.EmitHint.Unspecified, testDeclarations[0], testAst)
      ).digest("hex")
    : undefined;
  const parserBindingWriteReferences = bindingWriteReferences(
    parserAst,
    "accessReviewHardeningInputFromRequest"
  );
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: "Cloudflare API Worker",
    testFilePath,
    testTitles: [testTitle]
  });
  const failures = [];

  if (parserAst.parseDiagnostics.length) failures.push("parser_source_parse_diagnostics");
  if (testAst.parseDiagnostics.length) failures.push("test_source_parse_diagnostics");
  if (
    parserDeclarationDigest !==
    "f150c340644ab69ea15ed81f071a8a880798b8daeb85cd5c9208e569b74b28c8"
  ) failures.push("parser_declaration_digest_mismatch");
  if (
    testDeclarationDigest !==
    "5ead60633f1acfc51631b0d605c6df6ba00a406c902fc3ad206580fce403c7a9"
  ) failures.push("test_declaration_digest_mismatch");
  if (parserBindingWriteReferences.length) failures.push("parser_binding_write_detected");
  if (!bindingWriteReferencesSelfTest()) failures.push("binding_write_reference_self_test_failed");
  if (!vitestTestCaseEvidenceSelfTest()) failures.push("test_execution_evidence_self_test_failed");
  if (!testExecutionEvidence.valid) failures.push("test_execution_evidence_invalid");

  if (failures.length) {
    return failed("cloudflare-api-worker-access-review-hardening-completion-note-type-guard", {
      failures,
      parserBindingWriteReferences,
      parserDeclarationDigest,
      parserDeclarationCount: parserDeclarations.length,
      testDeclarationCount: testDeclarations.length,
      testDeclarationDigest,
      testExecutionEvidence
    });
  }

  return passed("cloudflare-api-worker-access-review-hardening-completion-note-type-guard", {
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    parserDeclarationDigest,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testDeclarationDigest,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest()
  });
}

function checkApiWorkerAccessReviewHardeningPrimitivesBoundary(
  apiWorkerSource,
  accessReviewWriteModelSource,
  accessReviewHardeningPrimitivesSource,
  accessReviewHardeningPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerAccessReviewHardeningInput =",
    "async function accessReviewHardeningInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/accessReviewHardeningPrimitives",
    "inputFromRequest: accessReviewHardeningInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./accessReviewCreationPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAccessReviewHardeningInput =",
    "export async function accessReviewHardeningInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "key !== \"completionNote\"",
    "key !== \"periodEnd\"",
    "key !== \"periodStart\"",
    "accessReviewIsoInput(parsed.periodStart)",
    "accessReviewIsoInput(parsed.periodEnd)",
    "typeof parsed.completionNote !== \"string\"",
    "completionNote.length < 3 || completionNote.length > 800",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker access review hardening primitives";
  const requiredTestTitles = [
    "accepts empty and complete hardening commands with canonical timestamps",
    "accepts omitted, blank, and exact completion-note boundaries",
    "rejects non-string, short, and oversized completion notes",
    "accepts equal or independently omitted period boundaries and rejects invalid periods",
    "rejects unknown keys, identity injection, arrays, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 4096 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !accessReviewHardeningPrimitivesSource.includes(fragment)
  );
  const unsafeWriteModelFragments = [
    "type WorkerAccessReviewHardeningInput ="
  ].filter((fragment) => accessReviewWriteModelSource.includes(fragment));
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "accessReviewHardeningPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "4870c0e1dc72f66b216d5ad54f27df61f2e4dc589e8fe8be7de94ba3bef4ee46",
    parserModulePath: "./accessReviewHardeningPrimitives",
    parserName: "accessReviewHardeningInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: accessReviewHardeningPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewHardeningPrimitives.ts",
    accessReviewHardeningPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewWriteModel.ts",
    accessReviewWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    accessReviewHardeningPrimitivesSource,
    "cloudflare/api-worker/accessReviewHardeningPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "accessReviewHardeningInputFromRequest"
  );
  const writeModelCompletionUseSite =
    "FunctionDeclaration:accessReviewReadinessCompletionInput#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelSignatureUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/TypeLiteral/MethodSignature:hardenAccessReviewReadinessInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelImplementationUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/Block/FunctionDeclaration:hardenAccessReviewReadinessInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "accessReviewHardeningPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "accessReviewWriteModel.ts")]: [
        writeModelCompletionUseSite,
        writeModelSignatureUseSite,
        writeModelImplementationUseSite
      ]
    },
    typeName: "WorkerAccessReviewHardeningInput"
  });
  const helperCallSites = [];
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function collectHelperCallSites(node, functionName) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "accessReviewIsoInput"
    ) {
      helperCallSites.push(functionName);
    }
    const nextFunctionName =
      ts.isFunctionDeclaration(node) && node.name
        ? node.name.text
        : functionName;
    ts.forEachChild(node, (child) => collectHelperCallSites(child, nextFunctionName));
  }
  collectHelperCallSites(primitivesAst, undefined);

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "163dd325aef3f394ced626abefacc0895a11bbb70a4fba896f2c3247d2877da5"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (
    helperCallSites.length !== 2 ||
    helperCallSites.some((functionName) => functionName !== "accessReviewHardeningInputFromRequest")
  ) {
    astFailures.push(`helper_call_sites_invalid:${helperCallSites.join(",")}`);
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/accessReviewHardeningPrimitives",
    "accessReviewHardeningInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (hasNamedImport(
    workerAst,
    "./api-worker/accessReviewHardeningPrimitives",
    "WorkerAccessReviewHardeningInput",
    true
  )) astFailures.push("worker_unused_type_import_present");
  if (!hasNamedImport(
    primitivesAst,
    "./accessReviewCreationPrimitives",
    "accessReviewIsoInput",
    false
  )) astFailures.push("primitives_shared_helper_import_missing");
  if (!hasNamedImport(
    primitivesAst,
    "./accessReviewCreationPrimitives",
    "WorkerAccessReviewCreationInput",
    true
  )) astFailures.push("primitives_base_type_import_missing");
  for (const binding of ["isRecord", "nonEmptyString"]) {
    if (!hasNamedImport(primitivesAst, "./requestPrimitives", binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${binding}`);
    }
  }
  if (!hasNamedImport(
    primitivesAst,
    "./workerErrors",
    "WorkerAuthorizationError",
    false
  )) astFailures.push("primitives_worker_error_import_missing");
  if (!hasNamedImport(
    writeModelAst,
    "./accessReviewHardeningPrimitives",
    "WorkerAccessReviewHardeningInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./accessReviewHardeningPrimitives",
    "WorkerAccessReviewHardeningInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    WorkerAccessReviewHardeningInput:
      "1c9ac3532e71694b6be2f41b0e43d62f5a98ee01641668f6e8258475603354ce",
    accessReviewHardeningInputFromRequest:
      "f150c340644ab69ea15ed81f071a8a880798b8daeb85cd5c9208e569b74b28c8"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/accessReviewHardeningPrimitives",
    parserName: "accessReviewHardeningInputFromRequest",
    registrarModulePath: "./api-worker/accessReviewHardeningWriteRoutes",
    registrarName: "registerWorkerAccessReviewHardeningWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerAccessReviewHardeningWriteRoutes } from "./api-worker/accessReviewHardeningWriteRoutes";
import { accessReviewHardeningInputFromRequest } from "./api-worker/accessReviewHardeningPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest }); registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = accessReviewHardeningInputFromRequest; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest() { return accessReviewHardeningInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/accessReviewHardeningWriteRoutes";\nimport * as parsers from "./api-worker/accessReviewHardeningPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: parsers.accessReviewHardeningInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/accessReviewHardeningWriteRoutes"); const parsers = await import("./api-worker/accessReviewHardeningPrimitives"); routes.registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: parsers.accessReviewHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerAccessReviewHardeningWriteRoutes(app, { inputFromRequest: accessReviewHardeningInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerAccessReviewHardeningWriteRoutes",
    registrarModuleFileName: "accessReviewHardeningWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingPrimitivesFragments.length ||
    missingWorkerFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-access-review-hardening-primitives-boundary", {
      astFailures,
      helperCallSites,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-access-review-hardening-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    helperCallSitesValidated: helperCallSites.length,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    wrappedTypeReferencesValidated:
      typeOwnershipEvidence.wrappedCanonicalTypeUseSites.length,
    wrappedTypeUseSiteEvidenceSelfTestValidated:
      typeOwnershipEvidence.wrappedTypeUseSiteEvidenceSelfTestValidated,
    module: path.relative(rootDir, apiWorkerAccessReviewHardeningPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAccessReviewHardeningPrimitivesTestPath)
  });
}

function checkApiWorkerAccessReviewCompletionPrimitivesBoundary(
  apiWorkerSource,
  accessReviewWriteModelSource,
  accessReviewCompletionPrimitivesSource,
  accessReviewCompletionPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerAccessReviewCompletionInput =",
    "async function accessReviewCompletionInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/accessReviewCompletionPrimitives",
    "inputFromRequest: accessReviewCompletionInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAccessReviewCompletionInput =",
    "export async function accessReviewCompletionInputFromRequest(",
    "Number(contentLength) > 65_536",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 65_536",
    "key !== \"completionNote\"",
    "key !== \"resolvedFindingIds\"",
    "typeof parsed.completionNote !== \"string\"",
    "completionNote.length < 3 || completionNote.length > 800",
    "parsed.resolvedFindingIds.length > 200",
    "candidate.length > 140",
    "workerPathParamPattern.test(candidate)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker access review completion primitives";
  const requiredTestTitles = [
    "accepts and trims a completion note while omitting unresolved finding ids",
    "accepts exact note and finding-id boundaries with stable deduplication",
    "rejects missing, blank, non-string, short, and oversized completion notes",
    "accepts empty and exact 200-item finding lists",
    "rejects invalid finding collections and identifiers",
    "rejects unknown keys, identity injection, array roots, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exact declared or actual body limits"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !accessReviewCompletionPrimitivesSource.includes(fragment)
  );
  const unsafeWriteModelFragments = [
    "type WorkerAccessReviewCompletionInput ="
  ].filter((fragment) => accessReviewWriteModelSource.includes(fragment));
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "accessReviewCompletionPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "2a605d87ba37b733ae41b004b5ca8f31052f71af50c79419aef1ebf5ef9362b1",
    parserModulePath: "./accessReviewCompletionPrimitives",
    parserName: "accessReviewCompletionInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: accessReviewCompletionPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewCompletionPrimitives.ts",
    accessReviewCompletionPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/accessReviewWriteModel.ts",
    accessReviewWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    accessReviewCompletionPrimitivesSource,
    "cloudflare/api-worker/accessReviewCompletionPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "accessReviewCompletionInputFromRequest"
  );
  const writeModelReadinessUseSite =
    "FunctionDeclaration:accessReviewReadinessCompletionInput#implementation";
  const writeModelSignatureUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/TypeLiteral/MethodSignature:completeAccessReviewInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelTransactionUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/Block/FunctionDeclaration:completeAccessReviewInTransaction#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelImplementationUseSite =
    "FunctionDeclaration:createAccessReviewWriteModel#implementation/Block/FunctionDeclaration:completeAccessReviewInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "accessReviewCompletionPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "accessReviewWriteModel.ts")]: [
        writeModelReadinessUseSite,
        writeModelSignatureUseSite,
        writeModelTransactionUseSite,
        writeModelImplementationUseSite
      ]
    },
    typeName: "WorkerAccessReviewCompletionInput",
    wrappedConsumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "accessReviewWriteModel.ts")]: [
        writeModelReadinessUseSite
      ]
    }
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "c442341f0270474142318a801e4515e7333f79c98731ecb80dd139d9c7870640"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/accessReviewCompletionPrimitives",
    "accessReviewCompletionInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  if (hasNamedImport(
    workerAst,
    "./api-worker/accessReviewCompletionPrimitives",
    "WorkerAccessReviewCompletionInput",
    true
  )) astFailures.push("worker_unused_type_import_present");
  for (const binding of ["isRecord", "nonEmptyString", "workerPathParamPattern"]) {
    if (!hasNamedImport(primitivesAst, "./requestPrimitives", binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${binding}`);
    }
  }
  if (!hasNamedImport(
    primitivesAst,
    "./workerErrors",
    "WorkerAuthorizationError",
    false
  )) astFailures.push("primitives_worker_error_import_missing");
  if (!hasNamedImport(
    writeModelAst,
    "./accessReviewCompletionPrimitives",
    "WorkerAccessReviewCompletionInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./accessReviewCompletionPrimitives",
    "WorkerAccessReviewCompletionInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    WorkerAccessReviewCompletionInput:
      "154e059a18eca15e68a57664dcabed8e838503aa4d4b502c60187e997d8975db",
    accessReviewCompletionInputFromRequest:
      "0b1fc0927877ab874ee12c378dc1a319bc1526206fde0882dc38b767f797ca80"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "inputFromRequest",
    parserModulePath: "./api-worker/accessReviewCompletionPrimitives",
    parserName: "accessReviewCompletionInputFromRequest",
    registrarModulePath: "./api-worker/accessReviewCompletionWriteRoutes",
    registrarName: "registerWorkerAccessReviewCompletionWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerAccessReviewCompletionWriteRoutes } from "./api-worker/accessReviewCompletionWriteRoutes";
import { accessReviewCompletionInputFromRequest } from "./api-worker/accessReviewCompletionPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest }); registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest, ...{ inputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest, ["inputFrom" + "Request"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; const inputFromRequest = accessReviewCompletionInputFromRequest; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest() { return accessReviewCompletionInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/accessReviewCompletionWriteRoutes";\nimport * as parsers from "./api-worker/accessReviewCompletionPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: parsers.accessReviewCompletionInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/accessReviewCompletionWriteRoutes"); const parsers = await import("./api-worker/accessReviewCompletionPrimitives"); routes.registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: parsers.accessReviewCompletionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerAccessReviewCompletionWriteRoutes(app, { inputFromRequest: accessReviewCompletionInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerAccessReviewCompletionWriteRoutes",
    registrarModuleFileName: "accessReviewCompletionWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingPrimitivesFragments.length ||
    missingWorkerFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-access-review-completion-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-access-review-completion-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    wrappedTypeReferencesValidated:
      typeOwnershipEvidence.wrappedCanonicalTypeUseSites.length,
    wrappedTypeUseSiteEvidenceSelfTestValidated:
      typeOwnershipEvidence.wrappedTypeUseSiteEvidenceSelfTestValidated,
    module: path.relative(rootDir, apiWorkerAccessReviewCompletionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAccessReviewCompletionPrimitivesTestPath)
  });
}

function checkApiWorkerUserRolesPrimitivesBoundary(
  apiWorkerSource,
  userAccessControlWriteModelSource,
  userRolesPrimitivesSource,
  userRolesPrimitivesTestSource,
  behaviorReport
) {
  const forbiddenWorkerFragments = [
    "type WorkerUserRolesInput =",
    "async function userRolesInputFromRequest("
  ];
  const requiredWorkerFragments = [
    "./api-worker/userRolesPrimitives",
    "userRolesInputFromRequest: userRolesInputFromRequest"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type EnterpriseRole =",
    "const enterpriseRoles = new Set<EnterpriseRole>([",
    "export type WorkerUserRolesInput =",
    "export async function userRolesInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    "Object.keys(parsed).some((key) => key !== \"roles\")",
    "parsed.roles.length < 1 || parsed.roles.length > 6",
    "enterpriseRoles.has(candidate as EnterpriseRole)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const testSuiteTitle = "Worker user roles primitives";
  const requiredTestTitles = [
    "accepts the exact six-role boundary in request order",
    "trims role values while preserving duplicate entries for write-model normalization",
    "rejects missing, non-array, empty, and oversized role collections",
    "rejects blank, unknown, and non-string role values",
    "rejects unknown keys, identity injection, array roots, and malformed JSON",
    "rejects non-JSON content and oversized declared or actual bodies",
    "accepts missing content type and exactly 4096 body characters",
    "accepts the exact declared content length boundary"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWorkerFragments = requiredWorkerFragments.filter((fragment) =>
    !apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !userRolesPrimitivesSource.includes(fragment)
  );
  const unsafeWriteModelFragments = [
    "type WorkerUserRolesInput ="
  ].filter((fragment) => userAccessControlWriteModelSource.includes(fragment));
  const testFilePath = path.join(
    "cloudflare",
    "api-worker",
    "userRolesPrimitives.test.ts"
  );
  const testDeclarationEvidence = executableVitestTestDeclarationEvidence({
    expectedSemanticDigest:
      "b97286589b40ca6f1b521329abdb9dd29f5d2a927f4474f4d756723152de5b18",
    parserModulePath: "./userRolesPrimitives",
    parserName: "userRolesInputFromRequest",
    suiteTitle: testSuiteTitle,
    testFilePath,
    testSource: userRolesPrimitivesTestSource,
    testTitles: requiredTestTitles
  });
  const testExecutionEvidence = executedVitestTestCaseEvidence(behaviorReport, {
    suiteTitle: testSuiteTitle,
    testFilePath,
    testTitles: requiredTestTitles
  });
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/userRolesPrimitives.ts",
    userRolesPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/userAccessControlWriteModel.ts",
    userAccessControlWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const moduleSemanticDigest = semanticTypescriptSourceDigest(
    userRolesPrimitivesSource,
    "cloudflare/api-worker/userRolesPrimitives.ts"
  );
  const parserBindingWriteReferences = bindingWriteReferences(
    primitivesAst,
    "userRolesInputFromRequest"
  );
  const writeModelSignatureUseSite =
    "FunctionDeclaration:createUserAccessControlWriteModel#implementation/TypeLiteral/MethodSignature:updateUserRolesInPostgres#signature/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const writeModelImplementationUseSite =
    "FunctionDeclaration:createUserAccessControlWriteModel#implementation/Block/FunctionDeclaration:updateUserRolesInPostgres#implementation/Parameter:input/TypeLiteral/PropertySignature:requestBody";
  const typeOwnershipEvidence = canonicalCloudflareTypeOwnershipEvidence({
    canonicalModulePath: path.join(
      "cloudflare",
      "api-worker",
      "userRolesPrimitives.ts"
    ),
    consumerTypeUseSites: {
      [path.join("cloudflare", "api-worker", "userAccessControlWriteModel.ts")]: [
        writeModelSignatureUseSite,
        writeModelImplementationUseSite
      ]
    },
    typeName: "WorkerUserRolesInput"
  });
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings) &&
        statement.importClause.namedBindings.elements.some(
          (element) =>
            (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  function hasTypeReExport(ast, modulePath, binding) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            !element.propertyName &&
            element.name.text === binding
        )
    );
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (
    moduleSemanticDigest !==
    "95caac9becfb531f3d3f2fa45d7f99588e41b2cdecd0921ab8a7312d678c1f55"
  ) astFailures.push("primitive_module_semantic_digest_mismatch");
  if (parserBindingWriteReferences.length) {
    astFailures.push("parser_binding_write_detected");
  }
  if (!bindingWriteReferencesSelfTest()) {
    astFailures.push("binding_write_reference_self_test_failed");
  }
  if (!typeOwnershipEvidence.valid) {
    astFailures.push("canonical_type_ownership_invalid");
  }
  if (!vitestTestCaseEvidenceSelfTest()) {
    astFailures.push("vitest_test_case_evidence_self_test_failed");
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/userRolesPrimitives",
    "userRolesInputFromRequest",
    false
  )) astFailures.push("worker_runtime_import_missing");
  for (const typeName of ["EnterpriseRole", "WorkerUserRolesInput"]) {
    if (hasNamedImport(
      workerAst,
      "./api-worker/userRolesPrimitives",
      typeName,
      true
    )) astFailures.push(`worker_unused_type_import_present:${typeName}`);
  }
  for (const binding of ["isRecord", "nonEmptyString"]) {
    if (!hasNamedImport(primitivesAst, "./requestPrimitives", binding, false)) {
      astFailures.push(`primitives_runtime_import_missing:${binding}`);
    }
  }
  if (!hasNamedImport(
    primitivesAst,
    "./workerErrors",
    "WorkerAuthorizationError",
    false
  )) astFailures.push("primitives_worker_error_import_missing");
  if (!hasNamedImport(
    writeModelAst,
    "./userRolesPrimitives",
    "WorkerUserRolesInput",
    true
  )) astFailures.push("write_model_type_import_missing");
  if (!hasTypeReExport(
    writeModelAst,
    "./userRolesPrimitives",
    "WorkerUserRolesInput"
  )) astFailures.push("write_model_type_reexport_missing");

  const expectedDeclarationDigests = {
    EnterpriseRole:
      "159ca80b712a3ac15e075e84df5176bbf8aa5f9899c3d747d30a8fbb9d9d43ef",
    WorkerUserRolesInput:
      "af2e1d79556c74c0eb8c6687cfcf24c57f33d92ccf9c6dc9c40851a445a89ea8",
    userRolesInputFromRequest:
      "15623915bd4be1babc4ea331b5b367be5d5b57c4609c1361bf517d0dbae119cb"
  };
  const printer = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(name) {
    const declaration = primitivesAst.statements.find(
      (statement) =>
        (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
        statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = printer
      .printNode(ts.EmitHint.Unspecified, declaration, primitivesAst)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }

  const routeWiringInput = {
    optionName: "userRolesInputFromRequest",
    parserModulePath: "./api-worker/userRolesPrimitives",
    parserName: "userRolesInputFromRequest",
    registrarModulePath: "./api-worker/accessControlWriteRoutes",
    registrarName: "registerWorkerAccessControlWriteRoutes"
  };
  if (!hasExactWorkerRouteParserWiring(apiWorkerSource, routeWiringInput)) {
    astFailures.push("route_wiring_missing");
  }

  const fixtureImports = `import { registerWorkerAccessControlWriteRoutes } from "./api-worker/accessControlWriteRoutes";
import { userRolesInputFromRequest } from "./api-worker/userRolesPrimitives";`;
  const invalidRouteFixtures = [
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest }); registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest, ...{ userRolesInputFromRequest: wrongParser } }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest, ["userRolesInput" + "FromRequest"]: wrongParser }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest() { return userRolesInputFromRequest(new Request("https://example.test")); } }); return app; }`,
    `import * as routes from "./api-worker/accessControlWriteRoutes";\nimport * as parsers from "./api-worker/userRolesPrimitives";\nfunction createApiWorkerApp() { const app = {}; routes.registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: parsers.userRolesInputFromRequest }); return app; }`,
    `async function createApiWorkerApp() { const app = {}; const routes = await import("./api-worker/accessControlWriteRoutes"); const parsers = await import("./api-worker/userRolesPrimitives"); routes.registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: parsers.userRolesInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; if (Math.random()) return app; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest }); return app; }`,
    `${fixtureImports}\nfunction createApiWorkerApp() { const app = {}; return app; registerWorkerAccessControlWriteRoutes(app, { userRolesInputFromRequest: userRolesInputFromRequest }); }`
  ];
  for (const source of invalidRouteFixtures) {
    if (hasExactWorkerRouteParserWiring(source, routeWiringInput)) {
      astFailures.push("route_wiring_negative_fixture_false_positive");
    }
  }

  const registrarCallGraph = routeRegistrarCallGraphEvidence({
    registrarExportName: "registerWorkerAccessControlWriteRoutes",
    registrarModuleFileName: "accessControlWriteRoutes.ts"
  });
  if (!registrarCallGraph.valid) {
    astFailures.push(
      `registrar_call_graph_invalid:${registrarCallGraph.callSites.length}:${registrarCallGraph.valueReferences.length}:${registrarCallGraph.moduleReferences.length}:${registrarCallGraph.unexpectedModuleReferences.length}:${registrarCallGraph.dynamicModuleAccesses.length}:${registrarCallGraph.forbiddenRequireReferences.length}`
    );
  }

  if (
    astFailures.length ||
    missingPrimitivesFragments.length ||
    missingWorkerFragments.length ||
    !testDeclarationEvidence.valid ||
    !testExecutionEvidence.valid ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-user-roles-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingWorkerFragments,
      moduleSemanticDigest,
      parserBindingWriteReferences,
      testDeclarationEvidence,
      testExecutionEvidence,
      typeOwnershipEvidence,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-user-roles-primitives-boundary", {
    astValidated: true,
    bindingWriteSelfTestValidated: bindingWriteReferencesSelfTest(),
    declarationDigests: Object.keys(expectedDeclarationDigests).length,
    dynamicModuleClassifierValidated: registrarCallGraph.dynamicModuleClassifierValidated,
    esmOnlyRequirePolicyValidated: registrarCallGraph.esmOnlyRequirePolicyValidated,
    moduleSemanticDigest,
    registrarCallSites: registrarCallGraph.callSites.length,
    registrarModuleReferences: registrarCallGraph.moduleReferences.length,
    registrarValueReferences: registrarCallGraph.valueReferences.length,
    testCasesValidated: testExecutionEvidence.executedTestCount,
    testEvidenceSelfTestValidated: vitestTestCaseEvidenceSelfTest(),
    typeReferencesValidated: typeOwnershipEvidence.canonicalReferenceCount,
    wrappedTypeReferencesValidated:
      typeOwnershipEvidence.wrappedCanonicalTypeUseSites.length,
    wrappedTypeUseSiteEvidenceSelfTestValidated:
      typeOwnershipEvidence.wrappedTypeUseSiteEvidenceSelfTestValidated,
    module: path.relative(rootDir, apiWorkerUserRolesPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerUserRolesPrimitivesTestPath)
  });
}


function checkApiWorkerAssignmentSubmissionPrimitivesBoundary(
  apiWorkerSource,
  submissionWriteModelSource,
  assignmentSubmissionPrimitivesSource,
  assignmentSubmissionPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerAssignmentSubmissionInput =",
    "function assignmentSubmissionPayloadError(",
    "function assignmentSubmissionText(",
    "function assignmentSubmissionIdentifier(",
    "async function assignmentSubmissionInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./approvalSubmissionPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAssignmentSubmissionInput =",
    "export function assignmentSubmissionPayloadError(",
    "export function assignmentSubmissionText(",
    "export function assignmentSubmissionIdentifier(",
    "export async function assignmentSubmissionInputFromRequest(",
    "approvalSubmissionSafeTextPattern.test(value)",
    "workerPathParamPattern.test(candidate)",
    "Number(contentLength) > 8192",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 8192",
    "assignmentSubmissionText(parsed.responseText, 4000)",
    "assignmentSubmissionIdentifier(parsed.studentId)",
    "new WorkerAuthorizationError(status, code)"
  ];
  const requiredTestFragments = [
    "Worker assignment submission primitives",
    "preserves the assignment submission error identity",
    "normalizes safe response text and identifiers at exact boundaries",
    "parses and normalizes the complete submission payload",
    "accepts every exact parser field maximum",
    "rejects malformed, non-object, unknown, missing, and invalid fields",
    "rejects non-JSON content types",
    "accepts Content-Length 8192 and rejects larger declarations",
    "accepts exactly 8192 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !assignmentSubmissionPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !assignmentSubmissionPrimitivesTestSource.includes(fragment)
  );
  const unsafeWriteModelFragments = ["export type WorkerAssignmentSubmissionInput ="]
    .filter((fragment) => submissionWriteModelSource.includes(fragment));
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const submissionWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/submissionWriteModel.ts",
    submissionWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentSubmissionPrimitives.ts",
    assignmentSubmissionPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeImportFixtureAst = ts.createSourceFile(
    "assignment-submission-type-only-import-fixture.ts",
    'import { type assignmentSubmissionInputFromRequest } from "./api-worker/assignmentSubmissionPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongRouteFixtureAst = ts.createSourceFile(
    "assignment-submission-wrong-route-fixture.ts",
    `registerWorkerAssignmentSubmissionWriteRoutes(app, {
  inputFromRequest: assignmentSubmissionReviewInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const aliasedReExportFixtureAst = ts.createSourceFile(
    "assignment-submission-aliased-reexport-fixture.ts",
    'export type { OtherInput as WorkerAssignmentSubmissionInput } from "./assignmentSubmissionPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const expandedAllowlistFixtureAst = ts.createSourceFile(
    "assignment-submission-expanded-allowlist-fixture.ts",
    `export async function assignmentSubmissionInputFromRequest(request: Request) {
  const parsed = await request.json();
  if (Object.keys(parsed).some((key) =>
    key !== "responseText" && key !== "studentId" && key !== "tenantId"
  )) throw new Error("invalid");
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const nonCallReferenceFixtureAst = ts.createSourceFile(
    "assignment-submission-non-call-reference-fixture.ts",
    `const one = assignmentSubmissionPayloadError;
const two = assignmentSubmissionText;
const three = assignmentSubmissionIdentifier;`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(input) {
    return input.ast.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== input.modulePath ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return false;
      }

      return statement.importClause.namedBindings.elements.some(
        (element) =>
          (statement.importClause.isTypeOnly || element.isTypeOnly) === input.typeOnly &&
          element.name.text === input.binding &&
          (element.propertyName?.text ?? element.name.text) === input.exported
      );
    });
  }

  function hasTypeReExport(ast, modulePath, name) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            element.name.text === name &&
            (element.propertyName?.text ?? element.name.text) === name
        )
    );
  }

  function hasRouteParserWiring(ast, parserName) {
    let wired = false;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "registerWorkerAssignmentSubmissionWriteRoutes" &&
        node.arguments.length >= 2 &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        wired = node.arguments[1].properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest")) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === parserName
        );
      }

      if (!wired) ts.forEachChild(node, visit);
    }

    visit(ast);
    return wired;
  }

  function exportedFunctionHas(ast, functionName, fragments) {
    const declaration = ast.statements.find(
      (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (
      !declaration ||
      !ts.isFunctionDeclaration(declaration) ||
      !declaration.body ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      return false;
    }

    const bodySource = declaration.body.getText(ast);
    return fragments.every((fragment) => bodySource.includes(fragment));
  }

  function hasExactRejectedKeySet(ast, functionName, expectedKeys) {
    const declaration = ast.statements.find(
      (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (!declaration || !ts.isFunctionDeclaration(declaration) || !declaration.body) {
      return false;
    }

    const keys = new Set();

    function visit(node) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
      ) {
        if (ts.isIdentifier(node.left) && node.left.text === "key" && ts.isStringLiteral(node.right)) {
          keys.add(node.right.text);
        } else if (
          ts.isStringLiteral(node.left) &&
          ts.isIdentifier(node.right) &&
          node.right.text === "key"
        ) {
          keys.add(node.left.text);
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(declaration.body);
    return keys.size === expectedKeys.length && expectedKeys.every((key) => keys.has(key));
  }

  function hasSubmissionInputType(ast) {
    const declaration = ast.statements.find(
      (statement) => ts.isTypeAliasDeclaration(statement) &&
        statement.name.text === "WorkerAssignmentSubmissionInput"
    );

    if (
      !declaration ||
      !ts.isTypeAliasDeclaration(declaration) ||
      !ts.isTypeLiteralNode(declaration.type) ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      return false;
    }

    const properties = declaration.type.members.filter(ts.isPropertySignature);
    const names = properties.map((property) =>
      ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
        ? property.name.text
        : ""
    );
    return properties.length === 2 &&
      names.includes("responseText") &&
      names.includes("studentId") &&
      properties.every(
        (property) => !property.questionToken && property.type?.kind === ts.SyntaxKind.StringKeyword
      );
  }

  function callExpressionCount(ast, name) {
    let count = 0;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === name
      ) {
        count += 1;
      }
      ts.forEachChild(node, visit);
    }

    visit(ast);
    return count;
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (submissionWriteModelAst.parseDiagnostics.length) {
    astFailures.push("submission_write_model_parse_diagnostics");
  }
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");

  if (!hasNamedImport({
    ast: workerAst,
    binding: "assignmentSubmissionInputFromRequest",
    exported: "assignmentSubmissionInputFromRequest",
    modulePath: "./api-worker/assignmentSubmissionPrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_missing:assignmentSubmissionInputFromRequest");
  }
  for (const binding of [
    "assignmentSubmissionIdentifier",
    "assignmentSubmissionPayloadError",
    "assignmentSubmissionText"
  ]) {
    if (hasNamedImport({
      ast: workerAst,
      binding,
      exported: binding,
      modulePath: "./api-worker/assignmentSubmissionPrimitives",
      typeOnly: false
    })) {
      astFailures.push(`stale_runtime_import:${binding}`);
    }
  }
  if (hasNamedImport({
    ast: typeOnlyRuntimeImportFixtureAst,
    binding: "assignmentSubmissionInputFromRequest",
    exported: "assignmentSubmissionInputFromRequest",
    modulePath: "./api-worker/assignmentSubmissionPrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_type_only_false_positive");
  }
  if (!hasNamedImport({
    ast: submissionWriteModelAst,
    binding: "WorkerAssignmentSubmissionInput",
    exported: "WorkerAssignmentSubmissionInput",
    modulePath: "./assignmentSubmissionPrimitives",
    typeOnly: true
  })) {
    astFailures.push("write_model_type_import_missing");
  }
  if (!hasTypeReExport(
    submissionWriteModelAst,
    "./assignmentSubmissionPrimitives",
    "WorkerAssignmentSubmissionInput"
  )) {
    astFailures.push("write_model_type_reexport_missing");
  }
  if (hasTypeReExport(
    aliasedReExportFixtureAst,
    "./assignmentSubmissionPrimitives",
    "WorkerAssignmentSubmissionInput"
  )) {
    astFailures.push("type_reexport_alias_false_positive");
  }
  if (!hasRouteParserWiring(workerAst, "assignmentSubmissionInputFromRequest")) {
    astFailures.push("route_wiring_missing");
  }
  if (hasRouteParserWiring(wrongRouteFixtureAst, "assignmentSubmissionInputFromRequest")) {
    astFailures.push("route_wiring_false_positive");
  }
  if (!hasSubmissionInputType(primitivesAst)) astFailures.push("input_type_shape_invalid");
  if (!exportedFunctionHas(
    primitivesAst,
    "assignmentSubmissionText",
    [
      'typeof value !== "string"',
      "!value.trim()",
      "value.trim().length > maxLength",
      "approvalSubmissionSafeTextPattern.test(value)",
      'assignmentSubmissionPayloadError(400, "invalid_request_body")',
      "return value.trim()"
    ]
  )) {
    astFailures.push("text_policy_missing");
  }
  if (!exportedFunctionHas(
    primitivesAst,
    "assignmentSubmissionIdentifier",
    [
      "assignmentSubmissionText(value, 160)",
      "workerPathParamPattern.test(candidate)",
      'assignmentSubmissionPayloadError(400, "invalid_request_body")'
    ]
  )) {
    astFailures.push("identifier_policy_missing");
  }
  if (!exportedFunctionHas(
    primitivesAst,
    "assignmentSubmissionInputFromRequest",
    [
      'request.headers.get("Content-Length")',
      "Number(contentLength) > 8192",
      'request.headers.get("Content-Type")',
      'contentType.includes("application/json")',
      "await request.text()",
      "rawBody.length > 8192",
      "JSON.parse(rawBody)",
      "isRecord(parsed)",
      "Object.keys(parsed).some",
      "assignmentSubmissionText(parsed.responseText, 4000)",
      "assignmentSubmissionIdentifier(parsed.studentId)"
    ]
  )) {
    astFailures.push("parser_envelope_or_policy_missing");
  }
  if (!hasExactRejectedKeySet(
    primitivesAst,
    "assignmentSubmissionInputFromRequest",
    ["responseText", "studentId"]
  )) {
    astFailures.push("parser_allowlist_invalid");
  }
  if (hasExactRejectedKeySet(
    expandedAllowlistFixtureAst,
    "assignmentSubmissionInputFromRequest",
    ["responseText", "studentId"]
  )) {
    astFailures.push("allowlist_expansion_false_positive");
  }
  const expectedShellCallCounts = {
    assignmentSubmissionIdentifier: 0,
    assignmentSubmissionPayloadError: 0,
    assignmentSubmissionText: 0
  };
  for (const [name, expectedCount] of Object.entries(expectedShellCallCounts)) {
    if (callExpressionCount(workerAst, name) !== expectedCount) {
      astFailures.push(`shell_call_count_invalid:${name}`);
    }
    if (callExpressionCount(nonCallReferenceFixtureAst, name) !== 0) {
      astFailures.push(`shell_call_count_non_call_false_positive:${name}`);
    }
  }

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length ||
    unsafeWriteModelFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-submission-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-submission-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerAssignmentSubmissionPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAssignmentSubmissionPrimitivesTestPath)
  });
}

function checkApiWorkerAssignmentSubmissionReviewPrimitivesBoundary(
  apiWorkerSource,
  submissionWriteModelSource,
  assignmentSubmissionReviewPrimitivesSource,
  assignmentSubmissionReviewPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerAssignmentSubmissionReviewRubricScoreInput =",
    "type WorkerAssignmentSubmissionReviewInput =",
    "function assignmentSubmissionReviewScore(",
    "function optionalAssignmentSubmissionReviewBoolean(",
    "function assignmentSubmissionReviewRubricScoreInput(",
    "async function assignmentSubmissionReviewInputFromRequest("
  ];
  const requiredPrimitivesFragments = [
    "./assignmentSubmissionPrimitives",
    "./requestPrimitives",
    "export type WorkerAssignmentSubmissionReviewRubricScoreInput =",
    "export type WorkerAssignmentSubmissionReviewInput =",
    "export function assignmentSubmissionReviewScore(",
    "export function optionalAssignmentSubmissionReviewBoolean(",
    "export function assignmentSubmissionReviewRubricScoreInput(",
    "export async function assignmentSubmissionReviewInputFromRequest(",
    "assignmentSubmissionText(value.feedback, 300)",
    "assignmentSubmissionIdentifier(value.criterionId)",
    "assignmentSubmissionReviewScore(value.score, 0, 100)",
    "Number(contentLength) > 8192",
    "rawBody.length > 8192",
    "parsed.rubricScores.length > 8",
    "assignmentSubmissionText(parsed.feedback, 1200)"
  ];
  const requiredTestFragments = [
    "Worker assignment submission review primitives",
    "accepts finite scores at exact inclusive bounds without coercion",
    "preserves optional review booleans without coercion",
    "normalizes rubric score input and omits blank optional feedback",
    "rejects invalid rubric score structure and field values",
    "parses and normalizes a complete review payload",
    "parses the required review fields without inventing optionals",
    "accepts exact field and rubric collection maxima",
    "rejects invalid score relationships and rubric collections",
    "rejects malformed, non-object, non-JSON, unknown, and missing fields",
    "enforces exact declared and actual 8192-character body limits"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const unsafeWriteModelFragments = [
    "export type WorkerAssignmentSubmissionReviewRubricScoreInput =",
    "export type WorkerAssignmentSubmissionReviewInput ="
  ].filter((fragment) => submissionWriteModelSource.includes(fragment));
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !assignmentSubmissionReviewPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !assignmentSubmissionReviewPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const writeModelAst = ts.createSourceFile(
    "cloudflare/api-worker/submissionWriteModel.ts",
    submissionWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const primitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentSubmissionReviewPrimitives.ts",
    assignmentSubmissionReviewPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyFixtureAst = ts.createSourceFile(
    "assignment-submission-review-type-only-fixture.ts",
    'import { type assignmentSubmissionReviewInputFromRequest } from "./api-worker/assignmentSubmissionReviewPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongRouteFixtureAst = ts.createSourceFile(
    "assignment-submission-review-wrong-route-fixture.ts",
    `registerWorkerAssignmentSubmissionReviewWriteRoutes(app, {
  inputFromRequest: assignmentSubmissionInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const duplicateRouteFixtureAst = ts.createSourceFile(
    "assignment-submission-review-duplicate-route-fixture.ts",
    `registerWorkerAssignmentSubmissionReviewWriteRoutes(app, {
  inputFromRequest: assignmentSubmissionReviewInputFromRequest
});
registerWorkerAssignmentSubmissionReviewWriteRoutes(app, {
  inputFromRequest: assignmentSubmissionInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const aliasedReExportFixtureAst = ts.createSourceFile(
    "assignment-submission-review-aliased-reexport-fixture.ts",
    `export type {
  OtherReviewInput as WorkerAssignmentSubmissionReviewInput,
  OtherRubricInput as WorkerAssignmentSubmissionReviewRubricScoreInput
} from "./assignmentSubmissionReviewPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const expandedAllowlistFixtureAst = ts.createSourceFile(
    "assignment-submission-review-expanded-allowlist-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  if (Object.keys(value).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score" && key !== "tenantId"
  )) throw new Error("invalid");
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  if (Object.keys(parsed).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score" && key !== "tenantId"
  )) throw new Error("invalid");
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const allowlistBypassFixtureAst = ts.createSourceFile(
    "assignment-submission-review-allowlist-bypass-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  Object.keys(value).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score"
  );
  if (Object.keys(value).some((key) => key === "tenantId")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  Object.keys(parsed).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score"
  );
  if (Object.keys(parsed).some((key) => key === "tenantId")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const conditionalThrowBypassFixtureAst = ts.createSourceFile(
    "assignment-submission-review-conditional-throw-bypass-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  if (Object.keys(value).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score"
  )) {
    if (false) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  }
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  if (Object.keys(parsed).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score"
  )) {
    if (false) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  }
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongObjectAllowlistFixtureAst = ts.createSourceFile(
    "assignment-submission-review-wrong-object-allowlist-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  Object.keys(value).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score"
  );
  if (Object.keys({}).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score"
  )) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  Object.keys(parsed).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score"
  );
  if (Object.keys({}).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score"
  )) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const swallowedThrowBypassFixtureAst = ts.createSourceFile(
    "assignment-submission-review-swallowed-throw-bypass-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  try {
    if (Object.keys(value).some((key) =>
      key !== "criterionId" && key !== "feedback" && key !== "score"
    )) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  } catch {}
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  try {
    if (Object.keys(parsed).some((key) =>
      key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
      key !== "rubricScores" && key !== "score"
    )) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  } catch {}
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const earlyReturnBypassFixtureAst = ts.createSourceFile(
    "assignment-submission-review-early-return-bypass-fixture.ts",
    `export function assignmentSubmissionReviewRubricScoreInput(value: unknown) {
  if ("extension" in value) return { criterionId: "criterion_001", score: 4 };
  if (Object.keys(value).some((key) =>
    key !== "criterionId" && key !== "feedback" && key !== "score"
  )) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
  return value;
}
export async function assignmentSubmissionReviewInputFromRequest(request: Request) {
  const parsed = await request.json();
  if ("extension" in parsed) return { feedback: "Reviewed", maxScore: 10, score: 8 };
  if (Object.keys(parsed).some((key) =>
    key !== "feedback" && key !== "maxScore" && key !== "returnToStudent" &&
    key !== "rubricScores" && key !== "score"
  )) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }
  return parsed;
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(ast, modulePath, binding, typeOnly) {
    return ast.statements.some((statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) =>
        (statement.importClause.isTypeOnly || element.isTypeOnly) === typeOnly &&
        element.name.text === binding &&
        (element.propertyName?.text ?? element.name.text) === binding
      )
    );
  }

  function hasTypeReExports(ast, modulePath, names) {
    return names.every((name) => ast.statements.some((statement) =>
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === modulePath &&
      statement.exportClause.elements.some((element) =>
        (statement.isTypeOnly || element.isTypeOnly) &&
        element.name.text === name &&
        (element.propertyName?.text ?? element.name.text) === name
      )
    ));
  }

  function hasExactRouteWiring(ast, parserName) {
    let registrationCount = 0;
    let canonicalParserCount = 0;
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "registerWorkerAssignmentSubmissionReviewWriteRoutes"
      ) {
        registrationCount += 1;
        if (node.arguments.length >= 2 && ts.isObjectLiteralExpression(node.arguments[1])) {
          const canonical = node.arguments[1].properties.some((property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest")) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === parserName
          );
          if (canonical) canonicalParserCount += 1;
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    return registrationCount === 1 && canonicalParserCount === 1;
  }

  function exportedFunctionHas(ast, name, fragments) {
    const declaration = ast.statements.find((statement) =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === name
    );
    if (
      !declaration ||
      !ts.isFunctionDeclaration(declaration) ||
      !declaration.body ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) return false;
    const source = declaration.body.getText(ast);
    return fragments.every((fragment) => source.includes(fragment));
  }

  function exactRejectedKeys(ast, functionName, expectedTargetName, expectedKeys) {
    const declaration = ast.statements.find((statement) =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );
    if (!declaration || !ts.isFunctionDeclaration(declaration) || !declaration.body) return false;
    const matchingPredicates = [];

    function hasCanonicalInvalidBodyThrow(statement) {
      const candidate = ts.isBlock(statement) && statement.statements.length === 1
        ? statement.statements[0]
        : statement;

      return ts.isThrowStatement(candidate) &&
        Boolean(candidate.expression) &&
        ts.isCallExpression(candidate.expression) &&
        ts.isIdentifier(candidate.expression.expression) &&
        candidate.expression.expression.text === "assignmentSubmissionPayloadError" &&
        candidate.expression.arguments.length === 2 &&
        ts.isNumericLiteral(candidate.expression.arguments[0]) &&
        candidate.expression.arguments[0].text === "400" &&
        ts.isStringLiteral(candidate.expression.arguments[1]) &&
        candidate.expression.arguments[1].text === "invalid_request_body";
    }

    function isBoundToRejectingIf(call) {
      let current = call;

      while (current.parent && current.parent !== declaration.body) {
        const parent = current.parent;

        if (ts.isParenthesizedExpression(parent)) {
          current = parent;
          continue;
        }

        if (
          ts.isBinaryExpression(parent) &&
          parent.operatorToken.kind === ts.SyntaxKind.BarBarToken &&
          (parent.left === current || parent.right === current)
        ) {
          current = parent;
          continue;
        }

        return ts.isIfStatement(parent) &&
          parent.expression === current &&
          parent.parent === declaration.body &&
          hasCanonicalInvalidBodyThrow(parent.thenStatement);
      }

      return false;
    }

    function collectConjunctionKeys(node, keyName, keys) {
      const candidate = ts.isParenthesizedExpression(node) ? node.expression : node;

      if (
        ts.isBinaryExpression(candidate) &&
        candidate.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ) {
        return collectConjunctionKeys(candidate.left, keyName, keys) &&
          collectConjunctionKeys(candidate.right, keyName, keys);
      }

      if (
        ts.isBinaryExpression(candidate) &&
        candidate.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
        ts.isIdentifier(candidate.left) &&
        candidate.left.text === keyName &&
        ts.isStringLiteral(candidate.right)
      ) {
        keys.add(candidate.right.text);
        return true;
      }

      return false;
    }

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "some" &&
        ts.isCallExpression(node.expression.expression) &&
        ts.isPropertyAccessExpression(node.expression.expression.expression) &&
        ts.isIdentifier(node.expression.expression.expression.expression) &&
        node.expression.expression.expression.expression.text === "Object" &&
        node.expression.expression.expression.name.text === "keys" &&
        node.expression.expression.arguments.length === 1 &&
        ts.isIdentifier(node.expression.expression.arguments[0]) &&
        node.expression.expression.arguments[0].text === expectedTargetName &&
        node.arguments.length === 1 &&
        (ts.isArrowFunction(node.arguments[0]) || ts.isFunctionExpression(node.arguments[0])) &&
        node.arguments[0].parameters.length === 1 &&
        ts.isIdentifier(node.arguments[0].parameters[0].name)
      ) {
        const callback = node.arguments[0];
        const expression = ts.isBlock(callback.body)
          ? callback.body.statements.length === 1 && ts.isReturnStatement(callback.body.statements[0])
            ? callback.body.statements[0].expression
            : undefined
          : callback.body;
        if (expression && isBoundToRejectingIf(node)) {
          const keys = new Set();
          matchingPredicates.push({
            keys,
            pureConjunction: collectConjunctionKeys(
              expression,
              node.arguments[0].parameters[0].name.text,
              keys
            )
          });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(declaration.body);
    return matchingPredicates.length === 1 &&
      matchingPredicates[0].pureConjunction &&
      matchingPredicates[0].keys.size === expectedKeys.length &&
      expectedKeys.every((key) => matchingPredicates[0].keys.has(key));
  }

  function typeShape(ast, name) {
    const declaration = ast.statements.find((statement) =>
      ts.isTypeAliasDeclaration(statement) && statement.name.text === name
    );
    if (
      !declaration ||
      !ts.isTypeAliasDeclaration(declaration) ||
      !ts.isTypeLiteralNode(declaration.type) ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) return undefined;
    return Object.fromEntries(declaration.type.members.filter(ts.isPropertySignature).map((property) => [
      ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) ? property.name.text : "",
      `${property.questionToken ? "optional" : "required"}:${property.type?.getText(ast) ?? "missing"}`
    ]));
  }

  const expectedDeclarationDigests = {
    WorkerAssignmentSubmissionReviewRubricScoreInput:
      "082fc819bc89c77a50cd9f3ae9c7d40a169aef29789c86cb27b6f7f34621e940",
    WorkerAssignmentSubmissionReviewInput:
      "b2b2b16bbc868f7bf52344328b43ff94203e83f681d888785849be52caaceaf6",
    assignmentSubmissionReviewScore:
      "eb4cecbb0b246bb7ff8d9c2b2cfeb53918b18e5c93cbe600e77070fe407b105b",
    optionalAssignmentSubmissionReviewBoolean:
      "d221936422adb6eceaf26eb6f79d1bdadad70a95c110ebad48ae8ee199ae5d5e",
    assignmentSubmissionReviewRubricScoreInput:
      "bfa7ced31a47b64f8a1b724fb767044adb8d5e1fd083775fc12df599e5e8a2c7",
    assignmentSubmissionReviewInputFromRequest:
      "749ab707ce8f7465631f27c789f0cffd375f12a07d87e7729478fb95f3eac57d"
  };
  const declarationPrinter = ts.createPrinter({
    newLine: ts.NewLineKind.LineFeed,
    removeComments: true
  });

  function declarationDigest(ast, name) {
    const declaration = ast.statements.find((statement) =>
      (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
      statement.name?.text === name
    );
    if (!declaration) return undefined;
    const normalized = declarationPrinter
      .printNode(ts.EmitHint.Unspecified, declaration, ast)
      .replace(/^export /, "");
    return createHash("sha256").update(normalized).digest("hex");
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (writeModelAst.parseDiagnostics.length) astFailures.push("write_model_parse_diagnostics");
  if (primitivesAst.parseDiagnostics.length) astFailures.push("primitives_parse_diagnostics");
  for (const [name, expectedDigest] of Object.entries(expectedDeclarationDigests)) {
    if (declarationDigest(primitivesAst, name) !== expectedDigest) {
      astFailures.push(`declaration_digest_mismatch:${name}`);
    }
  }
  for (const name of [
    "assignmentSubmissionReviewRubricScoreInput",
    "assignmentSubmissionReviewInputFromRequest"
  ]) {
    if (declarationDigest(earlyReturnBypassFixtureAst, name) === expectedDeclarationDigests[name]) {
      astFailures.push(`declaration_digest_early_return_false_positive:${name}`);
    }
  }
  if (!hasNamedImport(
    workerAst,
    "./api-worker/assignmentSubmissionReviewPrimitives",
    "assignmentSubmissionReviewInputFromRequest",
    false
  )) astFailures.push("runtime_import_missing");
  if (hasNamedImport(
    typeOnlyFixtureAst,
    "./api-worker/assignmentSubmissionReviewPrimitives",
    "assignmentSubmissionReviewInputFromRequest",
    false
  )) astFailures.push("runtime_import_type_only_false_positive");
  for (const binding of [
    "assignmentSubmissionIdentifier",
    "assignmentSubmissionPayloadError",
    "assignmentSubmissionText"
  ]) {
    if (!hasNamedImport(
      primitivesAst,
      "./assignmentSubmissionPrimitives",
      binding,
      false
    )) astFailures.push(`shared_helper_import_missing:${binding}`);
  }
  if (!hasNamedImport(primitivesAst, "./requestPrimitives", "isRecord", false)) {
    astFailures.push("is_record_import_missing");
  }
  const typeNames = [
    "WorkerAssignmentSubmissionReviewInput",
    "WorkerAssignmentSubmissionReviewRubricScoreInput"
  ];
  if (!hasNamedImport(
    writeModelAst,
    "./assignmentSubmissionReviewPrimitives",
    "WorkerAssignmentSubmissionReviewInput",
    true
  )) astFailures.push("write_model_type_import_missing:WorkerAssignmentSubmissionReviewInput");
  if (hasNamedImport(
    writeModelAst,
    "./assignmentSubmissionReviewPrimitives",
    "WorkerAssignmentSubmissionReviewRubricScoreInput",
    true
  )) astFailures.push("write_model_unused_rubric_score_type_import");
  if (!hasTypeReExports(writeModelAst, "./assignmentSubmissionReviewPrimitives", typeNames)) {
    astFailures.push("write_model_type_reexports_missing");
  }
  if (hasTypeReExports(
    aliasedReExportFixtureAst,
    "./assignmentSubmissionReviewPrimitives",
    typeNames
  )) astFailures.push("type_reexport_alias_false_positive");
  if (!hasExactRouteWiring(workerAst, "assignmentSubmissionReviewInputFromRequest")) {
    astFailures.push("route_wiring_missing");
  }
  if (hasExactRouteWiring(wrongRouteFixtureAst, "assignmentSubmissionReviewInputFromRequest")) {
    astFailures.push("route_wiring_false_positive");
  }
  if (hasExactRouteWiring(duplicateRouteFixtureAst, "assignmentSubmissionReviewInputFromRequest")) {
    astFailures.push("route_wiring_duplicate_false_positive");
  }
  if (JSON.stringify(typeShape(primitivesAst, "WorkerAssignmentSubmissionReviewRubricScoreInput")) !==
    JSON.stringify({ criterionId: "required:string", feedback: "optional:string", score: "required:number" })) {
    astFailures.push("rubric_score_type_shape_invalid");
  }
  if (JSON.stringify(typeShape(primitivesAst, "WorkerAssignmentSubmissionReviewInput")) !==
    JSON.stringify({
      feedback: "required:string",
      maxScore: "required:number",
      returnToStudent: "optional:boolean",
      rubricScores: "optional:WorkerAssignmentSubmissionReviewRubricScoreInput[]",
      score: "required:number"
    })) {
    astFailures.push("review_type_shape_invalid");
  }
  if (!exportedFunctionHas(primitivesAst, "assignmentSubmissionReviewScore", [
    'typeof value !== "number"',
    "Number.isFinite(value)",
    "value < min || value > max",
    'assignmentSubmissionPayloadError(400, "invalid_request_body")'
  ])) astFailures.push("score_policy_missing");
  if (!exportedFunctionHas(primitivesAst, "optionalAssignmentSubmissionReviewBoolean", [
    "value === undefined || value === null",
    'typeof value !== "boolean"',
    'assignmentSubmissionPayloadError(400, "invalid_request_body")'
  ])) astFailures.push("boolean_policy_missing");
  if (!exportedFunctionHas(primitivesAst, "assignmentSubmissionReviewRubricScoreInput", [
    "isRecord(value)",
    "Object.keys(value).some",
    "assignmentSubmissionText(value.feedback, 300)",
    "assignmentSubmissionIdentifier(value.criterionId)",
    "assignmentSubmissionReviewScore(value.score, 0, 100)"
  ])) astFailures.push("rubric_score_policy_missing");
  if (!exportedFunctionHas(primitivesAst, "assignmentSubmissionReviewInputFromRequest", [
    'request.headers.get("Content-Length")',
    "Number(contentLength) > 8192",
    'request.headers.get("Content-Type")',
    'contentType.includes("application/json")',
    "rawBody.length > 8192",
    "JSON.parse(rawBody)",
    "isRecord(parsed)",
    "Object.keys(parsed).some",
    "assignmentSubmissionReviewScore(parsed.score, 0, 100)",
    "assignmentSubmissionReviewScore(parsed.maxScore, 1, 100)",
    "score > maxScore",
    "parsed.rubricScores !== undefined",
    "!Array.isArray(parsed.rubricScores)",
    "parsed.rubricScores.length > 8",
    "Array.isArray(parsed.rubricScores)",
    "parsed.rubricScores.map(assignmentSubmissionReviewRubricScoreInput)",
    "optionalAssignmentSubmissionReviewBoolean(parsed.returnToStudent)",
    "assignmentSubmissionText(parsed.feedback, 1200)"
  ])) astFailures.push("parser_envelope_or_policy_missing");
  const rubricKeys = ["criterionId", "feedback", "score"];
  const reviewKeys = ["feedback", "maxScore", "returnToStudent", "rubricScores", "score"];
  if (!exactRejectedKeys(
    primitivesAst,
    "assignmentSubmissionReviewRubricScoreInput",
    "value",
    rubricKeys
  )) {
    astFailures.push("rubric_score_allowlist_invalid");
  }
  if (!exactRejectedKeys(
    primitivesAst,
    "assignmentSubmissionReviewInputFromRequest",
    "parsed",
    reviewKeys
  )) {
    astFailures.push("review_allowlist_invalid");
  }
  if (
    exactRejectedKeys(expandedAllowlistFixtureAst, "assignmentSubmissionReviewRubricScoreInput", "value", rubricKeys) ||
    exactRejectedKeys(expandedAllowlistFixtureAst, "assignmentSubmissionReviewInputFromRequest", "parsed", reviewKeys) ||
    exactRejectedKeys(allowlistBypassFixtureAst, "assignmentSubmissionReviewRubricScoreInput", "value", rubricKeys) ||
    exactRejectedKeys(allowlistBypassFixtureAst, "assignmentSubmissionReviewInputFromRequest", "parsed", reviewKeys) ||
    exactRejectedKeys(conditionalThrowBypassFixtureAst, "assignmentSubmissionReviewRubricScoreInput", "value", rubricKeys) ||
    exactRejectedKeys(conditionalThrowBypassFixtureAst, "assignmentSubmissionReviewInputFromRequest", "parsed", reviewKeys) ||
    exactRejectedKeys(wrongObjectAllowlistFixtureAst, "assignmentSubmissionReviewRubricScoreInput", "value", rubricKeys) ||
    exactRejectedKeys(wrongObjectAllowlistFixtureAst, "assignmentSubmissionReviewInputFromRequest", "parsed", reviewKeys) ||
    exactRejectedKeys(swallowedThrowBypassFixtureAst, "assignmentSubmissionReviewRubricScoreInput", "value", rubricKeys) ||
    exactRejectedKeys(swallowedThrowBypassFixtureAst, "assignmentSubmissionReviewInputFromRequest", "parsed", reviewKeys)
  ) astFailures.push("allowlist_expansion_false_positive");

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-submission-review-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-submission-review-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerAssignmentSubmissionReviewPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAssignmentSubmissionReviewPrimitivesTestPath)
  });
}

function checkApiWorkerAssignmentRubricPrimitivesBoundary(
  apiWorkerSource,
  assignmentWriteModelSource,
  assignmentRubricPrimitivesSource,
  assignmentRubricPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerAssignmentRubricCriterionInput =",
    "type WorkerAssignmentRubricInput =",
    "function assignmentRubricPayloadError(",
    "function requiredAssignmentRubricText(",
    "function optionalAssignmentRubricIdentifier(",
    "function assignmentRubricStandardIds(",
    "function assignmentRubricCriterionInput(",
    "async function assignmentRubricInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "export type WorkerAssignmentRubricCriterion = WorkerAssignmentRubricCriterionInput &",
    "requestBody: WorkerAssignmentRubricInput;"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerAssignmentRubricCriterionInput =",
    "export type WorkerAssignmentRubricInput ="
  ];
  const requiredPrimitivesFragments = [
    "./approvalSubmissionPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerAssignmentRubricCriterionInput =",
    "export type WorkerAssignmentRubricInput =",
    "export function assignmentRubricPayloadError(",
    "export function requiredAssignmentRubricText(",
    "export function optionalAssignmentRubricIdentifier(",
    "export function assignmentRubricStandardIds(",
    "export function assignmentRubricCriterionInput(",
    "export async function assignmentRubricInputFromRequest(",
    "approvalSubmissionSafeTextPattern.test(value)",
    "workerPathParamPattern.test(candidate)",
    "workerPathParamPattern.test(standardId)",
    'typeof value.maxScore === "number"',
    "assignmentRubricStandardIds(value.standardIds, 8).sort()",
    "...assignmentRubricStandardIds(parsed.standardIds, 12)",
    "parsed.criteria.length < 1 || parsed.criteria.length > 8",
    "Number(contentLength) > 8192",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 8192",
    "new WorkerAuthorizationError(status, code)"
  ];
  const requiredTestFragments = [
    "Worker assignment rubric primitives",
    "preserves the assignment rubric error identity",
    "normalizes safe text and optional identifiers at exact boundaries",
    "normalizes, deduplicates, and bounds standard identifiers",
    "parses and sorts a complete criterion",
    "rejects structurally invalid criteria and score violations",
    "parses a rubric and merges criterion and top-level standards",
    "accepts exact criterion, collection, and field maxima",
    "rejects invalid rubric structure and collection limits",
    "rejects malformed, non-object, non-JSON, and unknown fields",
    "accepts Content-Length 8192 and rejects larger declarations",
    "accepts exactly 8192 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !assignmentWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    assignmentWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !assignmentRubricPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !assignmentRubricPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const assignmentWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentWriteModel.ts",
    assignmentWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const assignmentRubricPrimitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentRubricPrimitives.ts",
    assignmentRubricPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeImportFixtureAst = ts.createSourceFile(
    "assignment-rubric-type-only-import-fixture.ts",
    'import { type assignmentRubricInputFromRequest } from "./api-worker/assignmentRubricPrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const swappedTypeReExportFixtureAst = ts.createSourceFile(
    "assignment-rubric-swapped-reexport-fixture.ts",
    `export type {
  WorkerAssignmentRubricInput as WorkerAssignmentRubricCriterionInput,
  WorkerAssignmentRubricCriterionInput as WorkerAssignmentRubricInput
} from "./assignmentRubricPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const splitTypeReExportFixtureAst = ts.createSourceFile(
    "assignment-rubric-split-reexport-fixture.ts",
    `export type { WorkerAssignmentRubricCriterionInput } from "./assignmentRubricPrimitives";
export type { WorkerAssignmentRubricInput } from "./assignmentRubricPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongRouteFixtureAst = ts.createSourceFile(
    "assignment-rubric-wrong-route-fixture.ts",
    `registerWorkerAssignmentRubricWriteRoutes(app, {
  rubricInputFromRequest: assignmentCreationInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const expandedAllowlistFixtureAst = ts.createSourceFile(
    "assignment-rubric-expanded-allowlist-fixture.ts",
    `export function assignmentRubricCriterionInput(value: unknown) {
  if (Object.keys(value).some((key) =>
    key !== "description" && key !== "id" && key !== "label" &&
    key !== "maxScore" && key !== "standardIds" && key !== "metadata"
  )) throw new Error("invalid");
}
export async function assignmentRubricInputFromRequest(request: Request) {
  const parsed = await request.json();
  if (Object.keys(parsed).some((key) =>
    key !== "criteria" && key !== "standardIds" && key !== "title" && key !== "metadata"
  )) throw new Error("invalid");
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(input) {
    return input.ast.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== input.modulePath ||
        !statement.importClause ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return false;
      }

      return statement.importClause.namedBindings.elements.some(
        (element) =>
          (statement.importClause.isTypeOnly || element.isTypeOnly) === input.typeOnly &&
          element.name.text === input.binding &&
          (element.propertyName?.text ?? element.name.text) === input.exported
      );
    });
  }

  function hasTypeReExports(ast, modulePath, names) {
    return names.every((name) =>
      ast.statements.some(
        (statement) =>
          ts.isExportDeclaration(statement) &&
          statement.exportClause &&
          ts.isNamedExports(statement.exportClause) &&
          statement.moduleSpecifier &&
          ts.isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text === modulePath &&
          statement.exportClause.elements.some(
            (element) =>
              (statement.isTypeOnly || element.isTypeOnly) &&
              element.name.text === name &&
              (element.propertyName?.text ?? element.name.text) === name
          )
      )
    );
  }

  function hasRouteParserWiring(ast, registerName, optionName, parserName) {
    let wired = false;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === registerName &&
        node.arguments.length >= 2 &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        wired = node.arguments[1].properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === optionName) ||
              (ts.isStringLiteral(property.name) && property.name.text === optionName)) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === parserName
        );
      }

      if (!wired) ts.forEachChild(node, visit);
    }

    visit(ast);
    return wired;
  }

  function hasExportedFunctionBodyFragments(ast, functionName, fragments) {
    const declaration = ast.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (
      !declaration ||
      !ts.isFunctionDeclaration(declaration) ||
      !declaration.body ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      return false;
    }

    const bodySource = declaration.body.getText(ast);
    return fragments.every((fragment) => bodySource.includes(fragment));
  }

  function hasExactRejectedKeySet(ast, functionName, expectedKeys) {
    const declaration = ast.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (!declaration || !ts.isFunctionDeclaration(declaration) || !declaration.body) {
      return false;
    }

    const keys = new Set();

    function visit(node) {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
      ) {
        if (ts.isIdentifier(node.left) && node.left.text === "key" && ts.isStringLiteral(node.right)) {
          keys.add(node.right.text);
        } else if (
          ts.isStringLiteral(node.left) &&
          ts.isIdentifier(node.right) &&
          node.right.text === "key"
        ) {
          keys.add(node.left.text);
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(declaration.body);
    return keys.size === expectedKeys.length && expectedKeys.every((key) => keys.has(key));
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (assignmentWriteModelAst.parseDiagnostics.length) {
    astFailures.push("assignment_write_model_parse_diagnostics");
  }
  if (assignmentRubricPrimitivesAst.parseDiagnostics.length) {
    astFailures.push("assignment_rubric_primitives_parse_diagnostics");
  }
  if (!hasNamedImport({
    ast: workerAst,
    binding: "assignmentRubricInputFromRequest",
    exported: "assignmentRubricInputFromRequest",
    modulePath: "./api-worker/assignmentRubricPrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_missing");
  }
  if (hasNamedImport({
    ast: typeOnlyRuntimeImportFixtureAst,
    binding: "assignmentRubricInputFromRequest",
    exported: "assignmentRubricInputFromRequest",
    modulePath: "./api-worker/assignmentRubricPrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_type_only_false_positive");
  }
  if (!hasRouteParserWiring(
    workerAst,
    "registerWorkerAssignmentRubricWriteRoutes",
    "rubricInputFromRequest",
    "assignmentRubricInputFromRequest"
  )) {
    astFailures.push("route_wiring_missing");
  }
  if (hasRouteParserWiring(
    wrongRouteFixtureAst,
    "registerWorkerAssignmentRubricWriteRoutes",
    "rubricInputFromRequest",
    "assignmentRubricInputFromRequest"
  )) {
    astFailures.push("route_wiring_false_positive");
  }
  for (const binding of [
    "WorkerAssignmentRubricCriterionInput",
    "WorkerAssignmentRubricInput"
  ]) {
    if (!hasNamedImport({
      ast: assignmentWriteModelAst,
      binding,
      exported: binding,
      modulePath: "./assignmentRubricPrimitives",
      typeOnly: true
    })) {
      astFailures.push(`write_model_type_import_missing:${binding}`);
    }
  }
  if (!hasTypeReExports(
    assignmentWriteModelAst,
    "./assignmentRubricPrimitives",
    ["WorkerAssignmentRubricCriterionInput", "WorkerAssignmentRubricInput"]
  )) {
    astFailures.push("write_model_type_reexport_missing");
  }
  if (hasTypeReExports(
    swappedTypeReExportFixtureAst,
    "./assignmentRubricPrimitives",
    ["WorkerAssignmentRubricCriterionInput", "WorkerAssignmentRubricInput"]
  )) {
    astFailures.push("type_reexport_alias_false_positive");
  }
  if (!hasTypeReExports(
    splitTypeReExportFixtureAst,
    "./assignmentRubricPrimitives",
    ["WorkerAssignmentRubricCriterionInput", "WorkerAssignmentRubricInput"]
  )) {
    astFailures.push("type_reexport_split_declaration_false_negative");
  }
  if (!hasExportedFunctionBodyFragments(
    assignmentRubricPrimitivesAst,
    "assignmentRubricStandardIds",
    ["Array.isArray(value)", "value.length > maxLength", "new Set(", "workerPathParamPattern.test(standardId)"]
  )) {
    astFailures.push("standard_ids_policy_missing");
  }
  if (!hasExportedFunctionBodyFragments(
    assignmentRubricPrimitivesAst,
    "assignmentRubricCriterionInput",
    [
      "Object.keys(value).some",
      'typeof value.maxScore === "number"',
      "maxScore < 1 || maxScore > 20",
      "requiredAssignmentRubricText(value.description, 300)",
      "requiredAssignmentRubricText(value.label, 80)",
      "assignmentRubricStandardIds(value.standardIds, 8).sort()"
    ]
  )) {
    astFailures.push("criterion_policy_missing");
  }
  if (!hasExactRejectedKeySet(
    assignmentRubricPrimitivesAst,
    "assignmentRubricCriterionInput",
    ["description", "id", "label", "maxScore", "standardIds"]
  )) {
    astFailures.push("criterion_allowlist_invalid");
  }
  if (!hasExportedFunctionBodyFragments(
    assignmentRubricPrimitivesAst,
    "assignmentRubricInputFromRequest",
    [
      'request.headers.get("Content-Length")',
      "Number(contentLength) > 8192",
      'request.headers.get("Content-Type")',
      'contentType.includes("application/json")',
      "await request.text()",
      "rawBody.length > 8192",
      "JSON.parse(rawBody)",
      "isRecord(parsed)",
      "Object.keys(parsed).some",
      "parsed.criteria.length < 1 || parsed.criteria.length > 8",
      "parsed.criteria.map(assignmentRubricCriterionInput)",
      "...assignmentRubricStandardIds(parsed.standardIds, 12)",
      "criteria.flatMap((criterion) => criterion.standardIds)",
      "requiredAssignmentRubricText(parsed.title, 120)"
    ]
  )) {
    astFailures.push("parser_envelope_or_policy_missing");
  }
  if (!hasExactRejectedKeySet(
    assignmentRubricPrimitivesAst,
    "assignmentRubricInputFromRequest",
    ["criteria", "standardIds", "title"]
  )) {
    astFailures.push("parser_allowlist_invalid");
  }
  if (
    hasExactRejectedKeySet(
      expandedAllowlistFixtureAst,
      "assignmentRubricCriterionInput",
      ["description", "id", "label", "maxScore", "standardIds"]
    ) ||
    hasExactRejectedKeySet(
      expandedAllowlistFixtureAst,
      "assignmentRubricInputFromRequest",
      ["criteria", "standardIds", "title"]
    )
  ) {
    astFailures.push("allowlist_expansion_false_positive");
  }

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-assignment-rubric-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-assignment-rubric-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerAssignmentRubricPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerAssignmentRubricPrimitivesTestPath)
  });
}

function checkApiWorkerTemplateAssignmentPrimitivesBoundary(
  apiWorkerSource,
  assignmentWriteModelSource,
  templateAssignmentPrimitivesSource,
  templateAssignmentPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerTemplateAssignmentInput =",
    "function templateAssignmentPayloadError(",
    "function requiredTemplateAssignmentText(",
    "function optionalTemplateAssignmentText(",
    "function optionalTemplateAssignmentBoolean(",
    "function requiredTemplateAssignmentBoolean(",
    "function templateAssignmentIdentifier(",
    "function optionalTemplateAssignmentIdentifier(",
    "function templateAssignmentDueAt(",
    "async function templateAssignmentInputFromRequest("
  ];
  const requiredWriteModelFragments = ["requestBody: WorkerTemplateAssignmentInput;"];
  const forbiddenWriteModelFragments = [
    "export type WorkerTemplateAssignmentInput =",
    "and the three request-body input types"
  ];
  const requiredPrimitivesFragments = [
    "./approvalSubmissionPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerTemplateAssignmentInput =",
    "export function templateAssignmentPayloadError(",
    "export function requiredTemplateAssignmentText(",
    "export function optionalTemplateAssignmentText(",
    "export function optionalTemplateAssignmentBoolean(",
    "export function requiredTemplateAssignmentBoolean(",
    "export function templateAssignmentIdentifier(",
    "export function optionalTemplateAssignmentIdentifier(",
    "export function templateAssignmentDueAt(",
    "export async function templateAssignmentInputFromRequest(",
    "approvalSubmissionSafeTextPattern.test(value)",
    "workerPathParamPattern.test(candidate)",
    "isoTimestamp(value.trim())",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    '"attachRubric"',
    '"classroomId"',
    '"dueAt"',
    '"lmsIntegrationId"',
    '"publishImmediately"',
    '"syncToLms"',
    '"title"',
    "lmsIntegrationId && syncToLms !== true",
    "optionalTemplateAssignmentBoolean(parsed.publishImmediately) !== undefined"
  ];
  const requiredTestFragments = [
    "Worker template assignment primitives",
    "preserves the shared template assignment error identity",
    "normalizes required and optional text with exact safe-text limits",
    "preserves required and optional boolean values without coercion",
    "normalizes identifiers and due timestamps at their exact boundaries",
    "parses the complete assignment payload and preserves explicit false values",
    "parses the minimal required payload without inventing optional fields",
    "enforces LMS integration and sync coupling",
    "accepts every exact parser field maximum",
    "rejects malformed, non-object, non-JSON, unknown, and missing fields",
    "accepts Content-Length 4096 and rejects larger declarations",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !assignmentWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    assignmentWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !templateAssignmentPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !templateAssignmentPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const assignmentWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/assignmentWriteModel.ts",
    assignmentWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const templateAssignmentPrimitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/templateAssignmentPrimitives.ts",
    templateAssignmentPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeImportFixtureAst = ts.createSourceFile(
    "template-assignment-type-only-import-fixture.ts",
    `import {
  type requiredTemplateAssignmentText,
  type templateAssignmentInputFromRequest,
  type templateAssignmentPayloadError
} from "./api-worker/templateAssignmentPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const aliasedTypeReExportFixtureAst = ts.createSourceFile(
    "template-assignment-aliased-reexport-fixture.ts",
    `export type {
  WorkerAssignmentCreationInput as WorkerTemplateAssignmentInput
} from "./templateAssignmentPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const wrongRouteFixtureAst = ts.createSourceFile(
    "template-assignment-wrong-route-fixture.ts",
    `registerWorkerTemplateAssignmentWriteRoutes(app, {
  inputFromRequest: templateVersionInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const nonCallReferenceFixtureAst = ts.createSourceFile(
    "template-assignment-non-call-reference-fixture.ts",
    `import {
  requiredTemplateAssignmentText,
  templateAssignmentPayloadError
} from "./api-worker/templateAssignmentPrimitives";
const references = {
  requiredTemplateAssignmentText,
  templateAssignmentPayloadError
};`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(input) {
    return input.ast.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== input.modulePath ||
        !statement.importClause ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return false;
      }

      return statement.importClause.namedBindings.elements.some(
        (element) =>
          (statement.importClause.isTypeOnly || element.isTypeOnly) === input.typeOnly &&
          element.name.text === input.binding &&
          (element.propertyName?.text ?? element.name.text) === input.exported
      );
    });
  }

  function hasTypeReExport(ast, modulePath, name) {
    return ast.statements.some(
      (statement) =>
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === modulePath &&
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            element.name.text === name &&
            (element.propertyName?.text ?? element.name.text) === name
        )
    );
  }

  function hasRouteParserWiring(ast, registerName, parserName) {
    let wired = false;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === registerName &&
        node.arguments.length >= 2 &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        wired = node.arguments[1].properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest")) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === parserName
        );
      }

      if (!wired) {
        ts.forEachChild(node, visit);
      }
    }

    visit(ast);
    return wired;
  }

  function hasExportedFunctionBodyFragments(ast, functionName, fragments) {
    const declaration = ast.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (
      !declaration ||
      !ts.isFunctionDeclaration(declaration) ||
      !declaration.body ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      return false;
    }

    const bodySource = declaration.body.getText(ast);
    return fragments.every((fragment) => bodySource.includes(fragment));
  }

  function callExpressionCount(ast, name) {
    let count = 0;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === name
      ) {
        count += 1;
      }
      ts.forEachChild(node, visit);
    }

    visit(ast);
    return count;
  }

  if (workerAst.parseDiagnostics.length) astFailures.push("worker_parse_diagnostics");
  if (assignmentWriteModelAst.parseDiagnostics.length) {
    astFailures.push("assignment_write_model_parse_diagnostics");
  }
  if (templateAssignmentPrimitivesAst.parseDiagnostics.length) {
    astFailures.push("template_assignment_primitives_parse_diagnostics");
  }
  for (const binding of [
    "requiredTemplateAssignmentText",
    "templateAssignmentInputFromRequest",
    "templateAssignmentPayloadError"
  ]) {
    if (!hasNamedImport({
      ast: workerAst,
      binding,
      exported: binding,
      modulePath: "./api-worker/templateAssignmentPrimitives",
      typeOnly: false
    })) {
      astFailures.push(`runtime_import_missing:${binding}`);
    }
    if (hasNamedImport({
      ast: typeOnlyRuntimeImportFixtureAst,
      binding,
      exported: binding,
      modulePath: "./api-worker/templateAssignmentPrimitives",
      typeOnly: false
    })) {
      astFailures.push(`runtime_import_type_only_false_positive:${binding}`);
    }
  }
  if (callExpressionCount(workerAst, "requiredTemplateAssignmentText") !== 3) {
    astFailures.push("shared_text_consumer_count_invalid");
  }
  if (callExpressionCount(workerAst, "templateAssignmentPayloadError") !== 2) {
    astFailures.push("shared_error_consumer_count_invalid");
  }
  if (
    callExpressionCount(nonCallReferenceFixtureAst, "requiredTemplateAssignmentText") !== 0 ||
    callExpressionCount(nonCallReferenceFixtureAst, "templateAssignmentPayloadError") !== 0
  ) {
    astFailures.push("shared_consumer_non_call_false_positive");
  }
  if (!hasRouteParserWiring(
    workerAst,
    "registerWorkerTemplateAssignmentWriteRoutes",
    "templateAssignmentInputFromRequest"
  )) {
    astFailures.push("route_wiring_missing");
  }
  if (hasRouteParserWiring(
    wrongRouteFixtureAst,
    "registerWorkerTemplateAssignmentWriteRoutes",
    "templateAssignmentInputFromRequest"
  )) {
    astFailures.push("route_wiring_false_positive");
  }
  if (!hasNamedImport({
    ast: assignmentWriteModelAst,
    binding: "WorkerTemplateAssignmentInput",
    exported: "WorkerTemplateAssignmentInput",
    modulePath: "./templateAssignmentPrimitives",
    typeOnly: true
  })) {
    astFailures.push("write_model_type_import_missing");
  }
  if (!hasTypeReExport(
    assignmentWriteModelAst,
    "./templateAssignmentPrimitives",
    "WorkerTemplateAssignmentInput"
  )) {
    astFailures.push("write_model_type_reexport_missing");
  }
  if (hasTypeReExport(
    aliasedTypeReExportFixtureAst,
    "./templateAssignmentPrimitives",
    "WorkerTemplateAssignmentInput"
  )) {
    astFailures.push("type_reexport_alias_false_positive");
  }
  if (!hasExportedFunctionBodyFragments(
    templateAssignmentPrimitivesAst,
    "templateAssignmentInputFromRequest",
    [
      'request.headers.get("Content-Length")',
      "Number(contentLength) > 4096",
      'request.headers.get("Content-Type")',
      'contentType.includes("application/json")',
      "await request.text()",
      "rawBody.length > 4096",
      "JSON.parse(rawBody)",
      "isRecord(parsed)",
      "Object.keys(parsed).some",
      "lmsIntegrationId && syncToLms !== true",
      "optionalTemplateAssignmentBoolean(parsed.publishImmediately) !== undefined"
    ]
  )) {
    astFailures.push("parser_envelope_or_policy_missing");
  }

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-template-assignment-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-template-assignment-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerTemplateAssignmentPrimitivesPath),
    sharedErrorConsumers: 2,
    sharedTextConsumers: 3,
    tests: path.relative(rootDir, apiWorkerTemplateAssignmentPrimitivesTestPath)
  });
}

function checkApiWorkerTemplateUsePrimitivesBoundary(
  apiWorkerSource,
  templateWriteModelSource,
  templateUsePrimitivesSource,
  templateUsePrimitivesTestSource
) {
  const requiredWorkerFragments = [];
  const forbiddenWorkerFragments = [
    "type TemplateUseContext =",
    "type WorkerTemplateUseInput =",
    "const templateUseContexts =",
    "async function templateUseInputFromRequest("
  ];
  const requiredWriteModelFragments = ["requestBody: WorkerTemplateUseInput;"];
  const forbiddenWriteModelFragments = [
    "export type TemplateUseContext =",
    "export type WorkerTemplateUseInput =",
    "the five request-body input types"
  ];
  const requiredPrimitivesFragments = [
    "./requestPrimitives",
    "./workerErrors",
    "export type TemplateUseContext =",
    "export type WorkerTemplateUseInput =",
    "export const templateUseContexts: ReadonlySet<TemplateUseContext>",
    "\"preview\"",
    "\"resource_creation\"",
    "\"assignment\"",
    "\"export\"",
    "export async function templateUseInputFromRequest(",
    "Number(contentLength) > 1024",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 1024",
    "key !== \"useContext\"",
    "parsed.useContext ?? \"preview\"",
    "templateUseContexts.has(useContext as TemplateUseContext)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker template use primitives",
    "owns the complete read-only template use context vocabulary",
    "defaults absent bodies, omitted fields, and null contexts to preview",
    "accepts every supported template use context",
    "rejects unsupported, non-string, non-object, and unknown fields",
    "tenantId: \"spoofed\"",
    "useContext: \"   \"",
    "rejects malformed and non-JSON requests",
    "accepts Content-Length 1024 and rejects larger declarations",
    "accepts exactly 1024 body characters and rejects larger bodies"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !templateWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    templateWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !templateUsePrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !templateUsePrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const templateWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/templateWriteModel.ts",
    templateWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeImportFixtureAst = ts.createSourceFile(
    "template-use-type-only-import-fixture.ts",
    'import { type templateUseInputFromRequest } from "./api-worker/templateUsePrimitives";',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const swappedTypeReExportFixtureAst = ts.createSourceFile(
    "template-use-swapped-reexport-fixture.ts",
    `export type {
  WorkerTemplateUseInput as TemplateUseContext,
  TemplateUseContext as WorkerTemplateUseInput
} from "./templateUsePrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(input) {
    return input.ast.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== input.modulePath ||
        !statement.importClause ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return false;
      }

      return statement.importClause.namedBindings.elements.some(
        (element) =>
          (statement.importClause.isTypeOnly || element.isTypeOnly) === input.typeOnly &&
          element.name.text === input.binding &&
          (element.propertyName?.text ?? element.name.text) === input.exported
      );
    });
  }

  function hasTypeReExports(ast, modulePath, names) {
    return ast.statements.some((statement) => {
      if (
        !ts.isExportDeclaration(statement) ||
        !statement.exportClause ||
        !ts.isNamedExports(statement.exportClause) ||
        !statement.moduleSpecifier ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== modulePath
      ) {
        return false;
      }

      return names.every((name) =>
        statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            element.name.text === name &&
            (element.propertyName?.text ?? element.name.text) === name
        )
      );
    });
  }

  function hasTemplateUseRouteWiring(ast) {
    let wired = false;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "registerWorkerTemplateUseWriteRoutes" &&
        node.arguments.length >= 2 &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        wired = node.arguments[1].properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest")) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === "templateUseInputFromRequest"
        );
      }

      if (!wired) {
        ts.forEachChild(node, visit);
      }
    }

    visit(ast);
    return wired;
  }

  if (workerAst.parseDiagnostics.length) {
    astFailures.push("worker_parse_diagnostics");
  }
  if (templateWriteModelAst.parseDiagnostics.length) {
    astFailures.push("template_write_model_parse_diagnostics");
  }
  if (!hasNamedImport({
    ast: workerAst,
    binding: "templateUseInputFromRequest",
    exported: "templateUseInputFromRequest",
    modulePath: "./api-worker/templateUsePrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_missing");
  }
  if (!hasTemplateUseRouteWiring(workerAst)) {
    astFailures.push("route_wiring_missing");
  }
  if (!hasNamedImport({
    ast: templateWriteModelAst,
    binding: "WorkerTemplateUseInput",
    exported: "WorkerTemplateUseInput",
    modulePath: "./templateUsePrimitives",
    typeOnly: true
  })) {
    astFailures.push("write_model_type_import_missing");
  }
  if (!hasTypeReExports(
    templateWriteModelAst,
    "./templateUsePrimitives",
    ["TemplateUseContext", "WorkerTemplateUseInput"]
  )) {
    astFailures.push("write_model_type_reexport_missing");
  }
  if (hasNamedImport({
    ast: typeOnlyRuntimeImportFixtureAst,
    binding: "templateUseInputFromRequest",
    exported: "templateUseInputFromRequest",
    modulePath: "./api-worker/templateUsePrimitives",
    typeOnly: false
  })) {
    astFailures.push("runtime_import_type_only_false_positive");
  }
  if (hasTypeReExports(
    swappedTypeReExportFixtureAst,
    "./templateUsePrimitives",
    ["TemplateUseContext", "WorkerTemplateUseInput"]
  )) {
    astFailures.push("type_reexport_alias_false_positive");
  }

  if (
    astFailures.length ||
    missingWorkerFragments.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-template-use-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      missingWorkerFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-template-use-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerTemplateUsePrimitivesPath),
    tests: path.relative(rootDir, apiWorkerTemplateUsePrimitivesTestPath)
  });
}

function checkApiWorkerTemplateVersionPrimitivesBoundary(
  apiWorkerSource,
  templateWriteModelSource,
  templateVersionPrimitivesSource,
  templateVersionPrimitivesTestSource
) {
  const forbiddenWorkerFragments = [
    "type WorkerTemplateVersionCreationInput =",
    "type WorkerTemplateRollbackInput =",
    "function requiredTemplateVersionText(",
    "function optionalTemplateVersionText(",
    "function optionalTemplateVersionTags(",
    "function optionalTemplateVersionReviewDueAt(",
    "async function templateVersionInputFromRequest(",
    "async function templateRollbackInputFromRequest("
  ];
  const requiredWriteModelFragments = [
    "requestBody: WorkerTemplateVersionCreationInput;",
    "requestBody: WorkerTemplateRollbackInput;"
  ];
  const forbiddenWriteModelFragments = [
    "export type WorkerTemplateVersionCreationInput =",
    "export type WorkerTemplateRollbackInput ="
  ];
  const requiredPrimitivesFragments = [
    "./approvalSubmissionPrimitives",
    "./requestPrimitives",
    "./workerErrors",
    "export type WorkerTemplateVersionCreationInput =",
    "export type WorkerTemplateRollbackInput =",
    "export function requiredTemplateVersionText(",
    "export function optionalTemplateVersionText(",
    "export function optionalTemplateVersionTags(",
    "export function optionalTemplateVersionReviewDueAt(",
    "export async function templateVersionInputFromRequest(",
    "export async function templateRollbackInputFromRequest(",
    "Number(contentLength) > 4096",
    "contentType.includes(\"application/json\")",
    "rawBody.length > 4096",
    '"changeSummary"',
    '"governanceNote"',
    '"reviewDueAt"',
    '"tags"',
    '"title"',
    'const allowedKeys = ["rollbackNote", "versionId"]',
    "approvalSubmissionSafeTextPattern.test(value)",
    "new WorkerAuthorizationError(400, \"invalid_request_body\")"
  ];
  const requiredTestFragments = [
    "Worker template version primitives",
    "normalizes required and optional text while rejecting unsafe or oversized values",
    "normalizes optional tags and enforces the tag collection limits",
    "normalizes optional review timestamps and rejects invalid values",
    "parses the complete version creation body and trims boundary text",
    "accepts every exact version and rollback field maximum",
    "rejects malformed, non-object, unknown, missing, and invalid version fields",
    "parses rollback bodies and rejects missing, oversized, or unknown fields",
    "rejects malformed, non-object, and non-JSON rollback bodies",
    "accepts Content-Length 4096 and rejects larger declarations for both parsers",
    "accepts exactly 4096 body characters and rejects larger bodies"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingWriteModelFragments = requiredWriteModelFragments.filter(
    (fragment) => !templateWriteModelSource.includes(fragment)
  );
  const unsafeWriteModelFragments = forbiddenWriteModelFragments.filter((fragment) =>
    templateWriteModelSource.includes(fragment)
  );
  const missingPrimitivesFragments = requiredPrimitivesFragments.filter(
    (fragment) => !templateVersionPrimitivesSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !templateVersionPrimitivesTestSource.includes(fragment)
  );
  const workerAst = ts.createSourceFile(
    "cloudflare/api-worker.ts",
    apiWorkerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const templateWriteModelAst = ts.createSourceFile(
    "cloudflare/api-worker/templateWriteModel.ts",
    templateWriteModelSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const templateVersionPrimitivesAst = ts.createSourceFile(
    "cloudflare/api-worker/templateVersionPrimitives.ts",
    templateVersionPrimitivesSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const typeOnlyRuntimeImportFixtureAst = ts.createSourceFile(
    "template-version-type-only-import-fixture.ts",
    `import {
  type templateRollbackInputFromRequest,
  type templateVersionInputFromRequest
} from "./api-worker/templateVersionPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const swappedTypeReExportFixtureAst = ts.createSourceFile(
    "template-version-swapped-reexport-fixture.ts",
    `export type {
  WorkerTemplateRollbackInput as WorkerTemplateVersionCreationInput,
  WorkerTemplateVersionCreationInput as WorkerTemplateRollbackInput
} from "./templateVersionPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const splitTypeReExportFixtureAst = ts.createSourceFile(
    "template-version-split-reexport-fixture.ts",
    `export type { WorkerTemplateRollbackInput } from "./templateVersionPrimitives";
export type { WorkerTemplateVersionCreationInput } from "./templateVersionPrimitives";`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const swappedRouteFixtureAst = ts.createSourceFile(
    "template-version-swapped-route-fixture.ts",
    `registerWorkerTemplateVersionWriteRoutes(app, {
  inputFromRequest: templateRollbackInputFromRequest
});
registerWorkerTemplateRollbackWriteRoutes(app, {
  inputFromRequest: templateVersionInputFromRequest
});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const parserEnvelopeIndependentFixtureAst = ts.createSourceFile(
    "template-version-parser-envelope-fixture.ts",
    `export async function templateVersionInputFromRequest(request: Request) {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength && Number(contentLength) > 4096) throw new WorkerAuthorizationError(400, "invalid_request_body");
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.includes("application/json")) throw new WorkerAuthorizationError(400, "invalid_request_body");
  const rawBody = await request.text();
  if (rawBody.length > 4096) throw new WorkerAuthorizationError(400, "invalid_request_body");
  const parsed = JSON.parse(rawBody);
  if (!isRecord(parsed)) throw new WorkerAuthorizationError(400, "invalid_request_body");
  const allowedKeys = ["changeSummary", "governanceNote", "reviewDueAt", "tags", "title"];
  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) throw new WorkerAuthorizationError(400, "invalid_request_body");
  return parsed;
}
export async function templateRollbackInputFromRequest(_request: Request) {
  return { versionId: "v_001" };
}`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const astFailures = [];

  function hasNamedImport(input) {
    return input.ast.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== input.modulePath ||
        !statement.importClause ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return false;
      }

      return statement.importClause.namedBindings.elements.some(
        (element) =>
          (statement.importClause.isTypeOnly || element.isTypeOnly) === input.typeOnly &&
          element.name.text === input.binding &&
          (element.propertyName?.text ?? element.name.text) === input.exported
      );
    });
  }

  function hasTypeReExports(ast, modulePath, names) {
    return names.every((name) =>
      ast.statements.some((statement) => {
        if (
          !ts.isExportDeclaration(statement) ||
          !statement.exportClause ||
          !ts.isNamedExports(statement.exportClause) ||
          !statement.moduleSpecifier ||
          !ts.isStringLiteral(statement.moduleSpecifier) ||
          statement.moduleSpecifier.text !== modulePath
        ) {
          return false;
        }

        return statement.exportClause.elements.some(
          (element) =>
            (statement.isTypeOnly || element.isTypeOnly) &&
            element.name.text === name &&
            (element.propertyName?.text ?? element.name.text) === name
        );
      })
    );
  }

  function hasRouteParserWiring(ast, registerName, parserName) {
    let wired = false;

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === registerName &&
        node.arguments.length >= 2 &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        wired = node.arguments[1].properties.some(
          (property) =>
            ts.isPropertyAssignment(property) &&
            ((ts.isIdentifier(property.name) && property.name.text === "inputFromRequest") ||
              (ts.isStringLiteral(property.name) && property.name.text === "inputFromRequest")) &&
            ts.isIdentifier(property.initializer) &&
            property.initializer.text === parserName
        );
      }

      if (!wired) {
        ts.forEachChild(node, visit);
      }
    }

    visit(ast);
    return wired;
  }

  function hasParserEnvelope(ast, functionName, allowedKeyFragments) {
    const declaration = ast.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === functionName
    );

    if (
      !declaration ||
      !ts.isFunctionDeclaration(declaration) ||
      !declaration.body ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ||
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)
    ) {
      return false;
    }

    const bodySource = declaration.body.getText(ast);
    const envelopeFragments = [
      'request.headers.get("Content-Length")',
      "Number(contentLength) > 4096",
      'request.headers.get("Content-Type")',
      'contentType.includes("application/json")',
      "await request.text()",
      "rawBody.length > 4096",
      "JSON.parse(rawBody)",
      "isRecord(parsed)",
      "Object.keys(parsed).some",
      'new WorkerAuthorizationError(400, "invalid_request_body")'
    ];

    return [...envelopeFragments, ...allowedKeyFragments].every((fragment) =>
      bodySource.includes(fragment)
    );
  }

  if (workerAst.parseDiagnostics.length) {
    astFailures.push("worker_parse_diagnostics");
  }
  if (templateWriteModelAst.parseDiagnostics.length) {
    astFailures.push("template_write_model_parse_diagnostics");
  }
  if (templateVersionPrimitivesAst.parseDiagnostics.length) {
    astFailures.push("template_version_primitives_parse_diagnostics");
  }
  for (const binding of [
    "templateRollbackInputFromRequest",
    "templateVersionInputFromRequest"
  ]) {
    if (!hasNamedImport({
      ast: workerAst,
      binding,
      exported: binding,
      modulePath: "./api-worker/templateVersionPrimitives",
      typeOnly: false
    })) {
      astFailures.push(`runtime_import_missing:${binding}`);
    }
    if (hasNamedImport({
      ast: typeOnlyRuntimeImportFixtureAst,
      binding,
      exported: binding,
      modulePath: "./api-worker/templateVersionPrimitives",
      typeOnly: false
    })) {
      astFailures.push(`runtime_import_type_only_false_positive:${binding}`);
    }
  }
  if (!hasRouteParserWiring(
    workerAst,
    "registerWorkerTemplateVersionWriteRoutes",
    "templateVersionInputFromRequest"
  )) {
    astFailures.push("version_route_wiring_missing");
  }
  if (!hasRouteParserWiring(
    workerAst,
    "registerWorkerTemplateRollbackWriteRoutes",
    "templateRollbackInputFromRequest"
  )) {
    astFailures.push("rollback_route_wiring_missing");
  }
  if (!hasParserEnvelope(
    templateVersionPrimitivesAst,
    "templateVersionInputFromRequest",
    [
      '"changeSummary"',
      '"governanceNote"',
      '"reviewDueAt"',
      '"tags"',
      '"title"'
    ]
  )) {
    astFailures.push("version_parser_envelope_missing");
  }
  if (!hasParserEnvelope(
    templateVersionPrimitivesAst,
    "templateRollbackInputFromRequest",
    ['const allowedKeys = ["rollbackNote", "versionId"]']
  )) {
    astFailures.push("rollback_parser_envelope_missing");
  }
  if (hasParserEnvelope(
    parserEnvelopeIndependentFixtureAst,
    "templateRollbackInputFromRequest",
    ['const allowedKeys = ["rollbackNote", "versionId"]']
  )) {
    astFailures.push("parser_envelope_cross_function_false_positive");
  }
  for (const binding of [
    "WorkerTemplateRollbackInput",
    "WorkerTemplateVersionCreationInput"
  ]) {
    if (!hasNamedImport({
      ast: templateWriteModelAst,
      binding,
      exported: binding,
      modulePath: "./templateVersionPrimitives",
      typeOnly: true
    })) {
      astFailures.push(`write_model_type_import_missing:${binding}`);
    }
  }
  if (!hasTypeReExports(
    templateWriteModelAst,
    "./templateVersionPrimitives",
    ["WorkerTemplateRollbackInput", "WorkerTemplateVersionCreationInput"]
  )) {
    astFailures.push("write_model_type_reexport_missing");
  }
  if (hasTypeReExports(
    swappedTypeReExportFixtureAst,
    "./templateVersionPrimitives",
    ["WorkerTemplateRollbackInput", "WorkerTemplateVersionCreationInput"]
  )) {
    astFailures.push("type_reexport_alias_false_positive");
  }
  if (!hasTypeReExports(
    splitTypeReExportFixtureAst,
    "./templateVersionPrimitives",
    ["WorkerTemplateRollbackInput", "WorkerTemplateVersionCreationInput"]
  )) {
    astFailures.push("type_reexport_split_declaration_false_negative");
  }
  if (
    hasRouteParserWiring(
      swappedRouteFixtureAst,
      "registerWorkerTemplateVersionWriteRoutes",
      "templateVersionInputFromRequest"
    ) ||
    hasRouteParserWiring(
      swappedRouteFixtureAst,
      "registerWorkerTemplateRollbackWriteRoutes",
      "templateRollbackInputFromRequest"
    )
  ) {
    astFailures.push("route_wiring_swap_false_positive");
  }

  if (
    astFailures.length ||
    unsafeWorkerFragments.length ||
    missingWriteModelFragments.length ||
    unsafeWriteModelFragments.length ||
    missingPrimitivesFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-template-version-primitives-boundary", {
      astFailures,
      missingPrimitivesFragments,
      missingTestFragments,
      missingWriteModelFragments,
      unsafeWorkerFragments,
      unsafeWriteModelFragments
    });
  }

  return passed("cloudflare-api-worker-template-version-primitives-boundary", {
    astValidated: true,
    module: path.relative(rootDir, apiWorkerTemplateVersionPrimitivesPath),
    parserBodiesAstValidated: true,
    tests: path.relative(rootDir, apiWorkerTemplateVersionPrimitivesTestPath)
  });
}

function checkApiWorkerFalWebhookPayloadPrimitivesBoundary(
  apiWorkerSource,
  falWebhookPayloadPrimitivesSource,
  falWebhookPayloadPrimitivesTestSource,
  falWebhookWriteModelSource
) {
  const requiredWorkerFragments = [
    "./api-worker/falWebhookPayloadPrimitives",
    "falWebhookPayloadFromRequest(",
    "workerSignedWebhookTimestampPattern",
    "workerSignedWebhookSignaturePattern"
  ];
  const requiredFalWebhookWriteModelFragments = [
    "sanitizeFalWebhookPayloadForPersistence(input.payload)",
    "sanitizeFalWebhookHeadersForPersistence(input.headers)",
    "falWebhookExternalRequestId(",
    "dependencies.createAuthorizationError(400, \"fal_webhook_request_id_required\")"
  ];
  const forbiddenWorkerFragments = [
    "function workerFalWebhookInputError(",
    "const workerFalWebhookPayloadMaxBytes",
    "const workerFalWebhookPayloadMaxDepth",
    "const workerFalWebhookPayloadMaxEntries",
    "function assertWorkerFalWebhookPayloadValue(",
    "function falWebhookPayloadFromRequest(",
    "function safeFalResultUrl(",
    "function sanitizeFalMediaAssetForPersistence(",
    "function sanitizeFalMediaAssetListForPersistence(",
    "function sanitizeFalResultDataForPersistence(",
    "function sanitizeFalWebhookPayloadForPersistence(",
    "function sanitizeFalWebhookHeadersForPersistence(",
    "function falWebhookExternalRequestId(",
    "function falWebhookStatus(",
    "function falWebhookData(",
    "function sanitizeAiProviderCostCentsForWebhook(",
    "function sanitizeAiProviderLatencyMsForWebhook(",
    "function redactWorkerAiProviderErrorMessage(",
    "function falWebhookMediaAssetInputRows(",
    "function falWebhookContentTypeForAsset(",
    "function falWebhookExtensionForContentType(",
    "function optionalWorkerNumber(",
    "async function falWebhookStorageKeyForAsset(",
    "async function falCanonicalSha256Checksum("
  ];
  const requiredFalWebhookPayloadPrimitivesFragments = [
    "export type WorkerFalWebhookAiJobStatus",
    "export const workerFalWebhookPayloadMaxBytes = 1_048_576",
    "export const workerSignedWebhookTimestampPattern",
    "export const workerSignedWebhookSignaturePattern",
    "export function optionalWorkerNumber",
    "export async function falWebhookPayloadFromRequest",
    "request.text()",
    "contentType.includes(\"application/json\")",
    "workerFalWebhookPayloadMaxEntries",
    "url.username = \"\"",
    "url.search = \"\"",
    "export function sanitizeFalWebhookPayloadForPersistence",
    "export function sanitizeFalWebhookHeadersForPersistence",
    "output.redacted = true",
    "export function falWebhookExternalRequestId",
    "export function redactWorkerAiProviderErrorMessage",
    "Bearer [redacted]",
    "sk-(?:proj-)?",
    "export function falWebhookMediaAssetInputRows",
    "export function falWebhookContentTypeForAsset",
    "falWebhookExtensionForContentType",
    "sha256Hex(JSON.stringify(input.asset ?? null))"
  ];
  const requiredFalWebhookPayloadPrimitivesTestFragments = [
    "Worker fal webhook payload primitives",
    "parses bounded JSON webhook payloads and fails closed for invalid bodies",
    "sanitizes fal payloads and headers before persistence",
    "derives media asset rows, content types, storage keys, and checksums deterministically",
    "normalizes status, request ids, cost, latency, and provider errors",
    "exports signed webhook header patterns used by the Worker route",
    "invalid_ai_webhook_payload",
    "Authorization",
    "sk-proj",
    "model/gltf-binary",
    "sha256=not-hex"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingFalWebhookWriteModelFragments = requiredFalWebhookWriteModelFragments.filter(
    (fragment) => !falWebhookWriteModelSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingFalWebhookPayloadPrimitivesFragments = requiredFalWebhookPayloadPrimitivesFragments.filter(
    (fragment) => !falWebhookPayloadPrimitivesSource.includes(fragment)
  );
  const missingFalWebhookPayloadPrimitivesTestFragments = requiredFalWebhookPayloadPrimitivesTestFragments.filter(
    (fragment) => !falWebhookPayloadPrimitivesTestSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingFalWebhookWriteModelFragments.length ||
    unsafeWorkerFragments.length ||
    missingFalWebhookPayloadPrimitivesFragments.length ||
    missingFalWebhookPayloadPrimitivesTestFragments.length
  ) {
    return failed("cloudflare-api-worker-fal-webhook-payload-primitives-boundary", {
      missingFalWebhookPayloadPrimitivesFragments,
      missingFalWebhookPayloadPrimitivesTestFragments,
      missingFalWebhookWriteModelFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-fal-webhook-payload-primitives-boundary", {
    module: path.relative(rootDir, apiWorkerFalWebhookPayloadPrimitivesPath),
    tests: path.relative(rootDir, apiWorkerFalWebhookPayloadPrimitivesTestPath)
  });
}

function checkApiWorkerSnapshotBoundary(apiWorkerSource, snapshotSource) {
  const requiredWorkerFragments = [
    "./api-worker/snapshotReadModel",
    "enterpriseSnapshotFromCoreAuthority",
    "readEnterpriseSnapshotCoreAuthorityFromPostgres",
    "readEnterpriseSnapshotForWorkerResponse",
    "readEnterpriseSnapshot: readEnterpriseSnapshotForWorkerResponse",
    "const snapshot = await input.readEnterpriseSnapshot",
    "afterSessionAuthorized(authorized)",
    "enforceWorkerAppRateLimit",
    "workerAppRateLimitCounterSql",
    "worker_rate_limit_exceeded",
    "workerAppRateLimitStoreFor(env, isProduction)",
    "createAuthorizationError",
    "sessionTokenHash: workerSessionTokenHash",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid"
  ];
  const requiredSnapshotFragments = [
    "afterSessionAuthorized?",
    "await input.dependencies.afterSessionAuthorized?.(",
    "export function enterpriseSnapshotFromCoreAuthority",
    "export const snapshotTenantCoreReadModelSql",
    "export const snapshotOrganizationUnitsCoreReadModelSql",
    "export const snapshotUsersCoreReadModelSql",
    "export const snapshotSessionsCoreReadModelSql",
    "export const snapshotClassroomsCoreReadModelSql",
    "export const snapshotInvitationsCoreReadModelSql",
    "export const snapshotAccessReviewsCoreReadModelSql",
    "export const snapshotResourcesCoreReadModelSql",
    "export const snapshotTemplatesCoreReadModelSql",
    "export const snapshotAssignmentsCoreReadModelSql",
    "export const snapshotStudentSubmissionsCoreReadModelSql",
    "export const snapshotApprovalsOperationalReadModelSql",
    "export const snapshotAnalyticsOperationalReadModelSql",
    "export const snapshotCurriculumStandardsOperationalReadModelSql",
    "export const snapshotLmsSyncRunsOperationalReadModelSql",
    "export const snapshotSsoClaimMappingsOperationalReadModelSql",
    "export const snapshotIdpDirectoryOperationalReadModelSql",
    "export const snapshotRosterOperationalReadModelSql",
    "export const snapshotOperationsEvidenceOperationalReadModelSql",
    "export const snapshotComplianceEvidenceOperationalReadModelSql",
    "export const snapshotDataGovernanceBillingOperationalReadModelSql",
    "export const snapshotRolePermissionsOperationalReadModelSql",
    "export const snapshotPolicyViolationsOperationalReadModelSql",
    "export const snapshotCompliancePoliciesOperationalReadModelSql",
    "export const snapshotIntegrationsCoreReadModelSql",
    "export const snapshotAiSafetyEvaluationsCoreReadModelSql",
    "export const snapshotPolicyDecisionsCoreReadModelSql",
    "FROM enterprise_tenants",
    "FROM enterprise_organization_units unit",
    "FROM enterprise_users users",
    "FROM enterprise_sessions sessions",
    "FROM enterprise_classrooms classrooms",
    "FROM enterprise_invitations invitations",
    "FROM enterprise_access_reviews reviews",
    "FROM enterprise_resources resources",
    "FROM enterprise_resource_templates templates",
    "FROM enterprise_assignments assignments",
    "FROM enterprise_student_submissions submissions",
    "FROM enterprise_operational_records",
    "FROM enterprise_integrations",
    "FROM enterprise_ai_generation_jobs jobs",
    "FROM enterprise_policy_decisions decisions",
    "snapshotCurrentUserFromUserRows",
    "snapshot_current_user_authority_missing",
    "snapshot_current_user_role_authority_mismatch",
    "userExternalKey",
    "record_type = 'approval_request'",
    "record_type = 'analytics_snapshot'",
    "record_type = 'curriculum_standard'",
    "record_type = 'lms_sync_run'",
    "record_type = 'sso_claim_mapping'",
    "record_type = ANY($2::text[])",
    "snapshotIdpDirectoryOperationalRecordTypes",
    "idp_directory_sync_run",
    "idp_directory_sync_job",
    "idp_directory_event",
    "snapshotRosterOperationalRecordTypes",
    "roster_import_run",
    "roster_sync_job",
    "roster_sync_run",
    "roster_import_issue",
    "snapshotOperationsEvidenceOperationalRecordTypes",
    "service_health_check",
    "continuity_backup",
    "restore_drill",
    "snapshotComplianceEvidenceOperationalRecordTypes",
    "legal_document",
    "support_case",
    "accessibility_artifact",
    "snapshotDataGovernanceBillingOperationalRecordTypes",
    "plan_usage_snapshot",
    "plan_limit_event",
    "data_export",
    "report_export",
    "data_retention_run",
    "data_subject_request",
    "record_type = 'role_permission'",
    "record_type = 'policy_violation'",
    "record_type = 'compliance_policy'",
    "metadata ? 'aiSafetyEvaluationId'",
    "integration_type = 'lms'",
    "owners.external_key AS owner_external_key",
    "requesters.external_key AS requested_by_external_key",
    "actors.external_key AS actor_external_key",
    "resources.external_key AS resource_external_key",
    "assignments.external_key AS assignment_external_key",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "has_created_by_reference",
    "has_reviewer_reference",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"enterprise.read\"",
    "snapshot_tenant_core_authority_invalid",
    "snapshotBrandingFromTenantRow",
    "snapshotExportPolicyFromTenantRow",
    "snapshotLaunchOperationsPolicyFromTenantRow",
    "snapshotSecurityPolicyFromTenantRow",
    "snapshotSsoFromTenantRow",
    "snapshot_tenant_branding",
    "snapshot_tenant_export_policy",
    "snapshot_tenant_launch_operations_policy",
    "snapshot_tenant_security_policy",
    "snapshot_tenant_sso",
    "snapshot_sso_provider",
    "snapshot_security_policy_data_retention_days",
    "snapshot_organization_unit_core_authority_missing",
    "snapshot_organization_unit_core_authority_invalid",
    "snapshot_root_user_authority_missing",
    "snapshotOrganizationUnitsFromRows",
    "snapshotRootUserFromUserRows",
    "snapshotTeacherSeatsFromUserRows",
    "snapshotStudentAccountsFromUserRows",
    "snapshotSessionsFromRows",
    "snapshotClassroomsFromRows",
    "snapshotInvitationsFromRows",
    "snapshotAccessReviewsFromRows",
    "snapshotResourcesFromRows",
    "snapshotTemplatesFromRows",
    "snapshotAssignmentsFromRows",
    "snapshotStudentSubmissionsFromRows",
    "snapshotApprovalsFromRows",
    "snapshotAnalyticsFromRows",
    "snapshotCurriculumStandardsFromRows",
    "snapshotLmsSyncRunsFromRows",
    "snapshotSsoClaimMappingsFromRows",
    "snapshotIdpDirectoryCollectionsFromRows",
    "snapshotRosterCollectionsFromRows",
    "snapshotOperationsEvidenceCollectionsFromRows",
    "snapshotComplianceEvidenceCollectionsFromRows",
    "snapshotDataGovernanceBillingCollectionsFromRows",
    "snapshotOperationalWorkflowCollectionsFromRows",
    "snapshotOperationalWorkflowReadModelSql",
    "admin_notification",
    "enterprise_incident",
    "launch_work_order",
    "review_task",
    "session_policy_exception_approval",
    "snapshotImplementationLifecycleCollectionsFromRows",
    "snapshotImplementationLifecycleReadModelSql",
    "implementation_checklist_item",
    "implementation_summary",
    "launch_readiness",
    "launch_sla_digest",
    "tenant_health",
    "customer_success_plan",
    "snapshotRolePermissionsFromRows",
    "snapshotPolicyViolationsFromRows",
    "snapshotCompliancePoliciesFromRows",
    "snapshotIntegrationsFromRows",
    "snapshotAiSafetyEvaluationsFromRows",
    "snapshotPolicyDecisionsFromRows",
    "snapshot_classroom_teacher_id",
    "snapshot_invitation_inviter_id",
    "snapshot_access_review_reviewer_id",
    "snapshot_resource_subject",
    "snapshot_template_owner_id",
    "snapshot_template_resource_type",
    "snapshot_assignment_resource_authority_missing",
    "snapshot_assignment_delivery_readiness",
    "snapshot_assignment_student_completion_rate",
    "snapshot_submission_assignment_authority_missing",
    "snapshot_submission_student_id",
    "snapshot_submission_score_authority_invalid",
    "snapshot_approval_external_key_authority_mismatch",
    "snapshot_approval_resource_type",
    "snapshot_analytics_singleton_authority_missing",
    "snapshot_analytics_tenant_authority_mismatch",
    "snapshot_analytics_resources_generated_this_month",
    "snapshot_analytics_resource_type",
    "snapshot_curriculum_standard_collection_authority_missing",
    "snapshot_curriculum_standard_external_key_authority_mismatch",
    "snapshot_curriculum_standard_tenant_authority_mismatch",
    "snapshot_curriculum_standard_subject",
    "snapshot_lms_sync_run_external_key_authority_mismatch",
    "snapshot_lms_sync_run_status_authority_mismatch",
    "snapshot_lms_sync_run_lifecycle_authority_invalid",
    "snapshot_lms_sync_run_attempt_authority_invalid",
    "snapshot_sso_claim_mapping_external_key_authority_mismatch",
    "snapshot_sso_claim_mapping_tenant_authority_mismatch",
    "snapshot_sso_claim_mapping_claim_key_authority_missing",
    "snapshot_sso_claim_mapping_temporal_authority_invalid",
    "snapshot_idp_directory_sync_job_secret_authority_invalid",
    "snapshot_idp_directory_sync_job_status_authority_mismatch",
    "snapshot_idp_directory_sync_run_lifecycle_authority_invalid",
    "snapshot_idp_directory_event_user_count_authority_mismatch",
    "snapshot_idp_directory_event_attempt_authority_invalid",
    "snapshot_idp_directory_event_lifecycle_authority_invalid",
    "snapshot_roster_payload_secret_authority_invalid",
    "snapshot_roster_import_run_lifecycle_authority_invalid",
    "snapshot_roster_import_run_summary_authority_mismatch",
    "snapshot_roster_sync_job_lifecycle_authority_invalid",
    "snapshot_roster_sync_run_lifecycle_authority_invalid",
    "snapshot_roster_import_issue_lifecycle_authority_invalid",
    "snapshot_service_health_check_lifecycle_authority_invalid",
    "snapshot_continuity_backup_lifecycle_authority_invalid",
    "snapshot_continuity_backup_temporal_authority_invalid",
    "snapshot_restore_drill_lifecycle_authority_invalid",
    "snapshot_restore_drill_temporal_authority_invalid",
    "snapshot_legal_document_lifecycle_authority_invalid",
    "snapshot_legal_document_temporal_authority_invalid",
    "snapshot_support_case_lifecycle_authority_invalid",
    "snapshot_support_case_temporal_authority_invalid",
    "snapshot_accessibility_artifact_lifecycle_authority_invalid",
    "snapshot_plan_usage_singleton_authority_missing",
    "snapshot_plan_usage_limit_authority_invalid",
    "snapshot_plan_limit_event_lifecycle_authority_invalid",
    "snapshot_data_export_lifecycle_authority_invalid",
    "snapshot_report_export_temporal_authority_invalid",
    "snapshot_retention_run_lifecycle_authority_invalid",
    "snapshot_data_subject_request_lifecycle_authority_invalid",
    "snapshot_admin_notification_lifecycle_authority_invalid",
    "snapshot_enterprise_incident_lifecycle_authority_invalid",
    "snapshot_launch_work_order_lifecycle_authority_invalid",
    "snapshot_review_task_lifecycle_authority_invalid",
    "snapshot_session_policy_exception_approval_lifecycle_authority_invalid",
    "snapshot_implementation_summary_collection_authority_invalid",
    "snapshot_launch_readiness_counter_authority_invalid",
    "snapshot_launch_sla_digest_lifecycle_authority_invalid",
    "snapshot_tenant_health_lifecycle_authority_invalid",
    "snapshot_customer_success_plan_lifecycle_authority_invalid",
    "snapshot_role_permission_external_key_authority_mismatch",
    "snapshot_role_permission_permissions_authority_invalid",
    "snapshot_role_permission_matrix_authority_invalid",
    "snapshot_policy_violation_external_key_authority_mismatch",
    "snapshot_policy_violation_decision_authority_mismatch",
    "snapshot_policy_violation_lifecycle_authority_invalid",
    "snapshot_compliance_policy_external_key_authority_mismatch",
    "snapshot_compliance_policy_version_authority_invalid",
    "snapshot_compliance_policy_collection_authority_missing",
    "snapshot_operational_record_payload_digest_authority_invalid",
    "snapshot_integration_status_authority_mismatch",
    "snapshot_integration_name",
    "snapshot_ai_safety_status",
    "snapshot_ai_safety_flag",
    "snapshot_ai_safety_requester_id",
    "snapshot_policy_decision_allowed_effect_authority_mismatch",
    "snapshot_policy_decision_approval_effect_authority_mismatch",
    "snapshot_policy_decision_actor_id",
    "snapshot_read_model_rollback_failed",
    "snapshot_read_model_client_end_failed",
    "createAuthorizationError(401, \"enterprise_session_required\")",
    "readSessionAuthority",
    "assertTokenMatchesSessionAuthority",
    "assertPermission"
  ];
  const forbiddenWorkerFragments = [
    "const snapshotTenantCoreReadModelSql",
    "function snapshotTenantCoreRowFromQueryRow",
    "function snapshotOrganizationUnitRowsFromQueryRows"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingSnapshotFragments = requiredSnapshotFragments.filter(
    (fragment) => !snapshotSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingSnapshotFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-snapshot-boundary", {
      missingSnapshotFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-snapshot-boundary", {
    boundary: path.relative(rootDir, apiWorkerSnapshotReadModelPath)
  });
}

function checkApiWorkerOperationalSummaryReadModelBoundary(
  apiWorkerSource,
  operationalSummaryReadModelSource,
  operationalSummaryReadModelTestSource
) {
  const operationalSummaryFunctions = [
    "readServiceHealthSummaryFromPostgres",
    "readContinuitySummaryFromPostgres",
    "readSupportSlaSummaryFromPostgres",
    "readAccessibilitySummaryFromPostgres",
    "readLegalPrivacySummaryFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/operationalSummaryReadModel",
    "createOperationalSummaryReadModel<ApiWorkerConfig>",
    "authorizeWorkerSessionForRoute",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    ...operationalSummaryFunctions
  ];
  const requiredReadModelFragments = [
    "export function createOperationalSummaryReadModel",
    "const serviceHealthReadModelSql",
    "const continuityReadModelSql",
    "const supportSlaReadModelSql",
    "const accessibilityReadModelSql",
    "const legalPrivacyReadModelSql",
    "const continuityRecordTypes",
    "service_health_check",
    "continuity_backup",
    "restore_drill",
    "support_case",
    "accessibility_artifact",
    "legal_document",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"enterprise.read\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "service_health_read_model_rollback_failed",
    "continuity_read_model_rollback_failed",
    "support_sla_read_model_rollback_failed",
    "accessibility_read_model_rollback_failed",
    "legal_privacy_read_model_rollback_failed",
    "invalid_${input.context}_tenant",
    "context: \"accessibility_artifact\""
  ];
  const requiredTestFragments = [
    "describe(\"operationalSummaryReadModel\"",
    "reads service health with tenant RLS before authorization and projection",
    "reads continuity backups and restore drills with bounded record types",
    "projects support, accessibility, and legal summaries with tenant authority",
    "fails closed when an operational record payload belongs to another tenant",
    "rolls back database failures without logging the connection string",
    "tenantExternalKeyToUuid",
    "SELECT set_config('app.tenant_id', $1, true)",
    "invalid_accessibility_artifact_tenant"
  ];
  const forbiddenWorkerFragments = [
    "const serviceHealthReadModelSql =",
    "const continuityReadModelSql =",
    "const supportSlaReadModelSql =",
    "const accessibilityReadModelSql =",
    "const legalPrivacyReadModelSql =",
    "async function readServiceHealthSummaryFromPostgres(input:",
    "async function readContinuitySummaryFromPostgres(input:",
    "async function readSupportSlaSummaryFromPostgres(input:",
    "async function readAccessibilitySummaryFromPostgres(input:",
    "async function readLegalPrivacySummaryFromPostgres(input:",
    "function serviceHealthStatus(",
    "function supportCaseCategory(",
    "function legalDocumentStatus("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !operationalSummaryReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !operationalSummaryReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-operational-summary-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-operational-summary-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerOperationalSummaryReadModelPath),
    tests: path.relative(rootDir, apiWorkerOperationalSummaryReadModelTestPath)
  });
}

function checkApiWorkerAuditReadModelBoundary(
  apiWorkerSource,
  auditReadModelSource,
  auditReadModelTestSource
) {
  const auditReadModelFunctions = [
    "readAuditLogFromPostgres",
    "readAuditLogIntegrityFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/auditReadModel",
    "createAuditReadModel<ApiWorkerConfig>",
    "authorizeWorkerSessionForRoute",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    ...auditReadModelFunctions
  ];
  const requiredReadModelFragments = [
    "export const auditLogIntegrityReadModelSql",
    "export const auditLogReadModelSql",
    "export const procurementAuditLogReadModelSql",
    "FROM enterprise_audit_log audit",
    "export function auditEntryFromRow",
    "export function auditLogEntriesFromRows",
    "export function auditHashPayload",
    "export async function buildAuditIntegrityReportFromRows",
    "export function createAuditReadModel",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"audit.read\"",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "withWorkerPostgresTransaction({",
    "audit_log_read_model_tenant_mismatch",
    "audit_log_read_model_unsealed_entry",
    "audit_log_read_model_rollback_failed",
    "audit_log_integrity_read_model_rollback_failed",
    "Audit entry previous hash does not match the chain.",
    "sha256Hex(JSON.stringify(auditHashPayload"
  ];
  const requiredTestFragments = [
    "describe(\"auditReadModel\"",
    "reads audit log with tenant RLS before authorization and projection",
    "returns a valid integrity report for a sealed hash chain",
    "fails closed when an audit row belongs to another tenant",
    "reports the first invalid audit hash chain entry",
    "rolls back database failures without logging the connection string",
    "query:set_config",
    "audit.read",
    "audit_log_read_model_tenant_mismatch",
    "Audit entry previous hash does not match the chain.",
    "audit_log_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "const auditLogIntegrityReadModelSql =",
    "const auditLogReadModelSql =",
    "const procurementAuditLogReadModelSql =",
    "async function readAuditLogFromPostgres(input:",
    "async function readAuditLogIntegrityFromPostgres(input:",
    "function sortAuditMetadata(",
    "function auditEntryFromRow(",
    "function auditLogEntriesFromRows(",
    "function auditHashPayload(",
    "async function auditEntryHash(",
    "async function buildAuditIntegrityReportFromRows("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !auditReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !auditReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-audit-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-audit-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAuditReadModelPath),
    tests: path.relative(rootDir, apiWorkerAuditReadModelTestPath)
  });
}

function checkApiWorkerTrustReadinessReadModelBoundary(
  apiWorkerSource,
  trustReadinessReadModelSource,
  trustReadinessReadModelTestSource
) {
  const trustReadinessFunctions = [
    "readProcurementReadinessFromPostgres",
    "readSsoReadinessFromPostgres",
    "readIdpDirectoryReadinessFromPostgres",
    "readTrustEvidenceFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/trustReadinessReadModel",
    "createTrustReadinessReadModel({",
    "authorizeWorkerSessionForRoute",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    ...trustReadinessFunctions
  ];
  const requiredReadModelFragments = [
    "export function createTrustReadinessReadModel",
    "export const procurementTenantProfileSql",
    "export const procurementOperationalReadModelSql",
    "export const procurementIdentityCountsSql",
    "export const ssoReadinessClaimMappingsSql",
    "export const ssoReadinessActiveStaffSessionsSql",
    "export const ssoReadinessAuditSignalsSql",
    "export const idpDirectoryReadinessSql",
    "export const procurementOperationalRecordTypes",
    "export const idpDirectoryReadinessRecordTypes",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"enterprise.read\"",
    "permission: \"reports.export\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "procurement_readiness_read_model_rollback_failed",
    "sso_readiness_read_model_rollback_failed",
    "idp_directory_readiness_read_model_rollback_failed",
    "trust_evidence_read_model_rollback_failed",
    "buildProcurementReadinessPacket",
    "buildSsoReadinessSummaryFromPostgres",
    "buildIdpDirectoryReadinessSummaryFromPostgres",
    "buildEnterpriseTrustEvidencePacketFromPostgres",
    "service_health_check",
    "sso_claim_mapping",
    "idp_directory_sync_job"
  ];
  const requiredTestFragments = [
    "describe(\"trustReadinessReadModel\"",
    "reads procurement readiness with tenant RLS before authorization and trust projections",
    "reads SSO readiness with enterprise.read and bounded SSO sources",
    "reads IdP directory readiness with bounded record types",
    "reads trust evidence with reports.export authority",
    "rolls back database failures without logging the connection string",
    "authorize:reports.export",
    "procurement_readiness_read_model_rollback_failed",
    "idp_directory_sync_job",
    "sso_claim_mapping"
  ];
  const forbiddenWorkerFragments = [
    "const procurementTenantProfileSql =",
    "const procurementOperationalReadModelSql =",
    "const procurementIdentityCountsSql =",
    "const ssoReadinessClaimMappingsSql =",
    "const ssoReadinessActiveStaffSessionsSql =",
    "const ssoReadinessAuditSignalsSql =",
    "const idpDirectoryReadinessSql =",
    "const procurementOperationalRecordTypes =",
    "const idpDirectoryReadinessRecordTypes =",
    "async function readProcurementReadinessFromPostgres(input:",
    "async function readSsoReadinessFromPostgres(input:",
    "async function readIdpDirectoryReadinessFromPostgres(input:",
    "async function readTrustEvidenceFromPostgres(input:"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !trustReadinessReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !trustReadinessReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-trust-readiness-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-trust-readiness-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerTrustReadinessReadModelPath),
    tests: path.relative(rootDir, apiWorkerTrustReadinessReadModelTestPath)
  });
}

function checkApiWorkerQueueReadModelBoundary(
  apiWorkerSource,
  queueReadModelSource,
  queueReadModelTestSource
) {
  const queueReadFunctions = [
    "readLmsSyncQueueFromPostgres",
    "readLaunchWorkOrderQueueFromPostgres",
    "readEnterpriseIncidentQueueFromPostgres",
    "readReviewTaskQueueFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/queueReadModel",
    "createQueueReadModel({",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    ...queueReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createQueueReadModel",
    "export const lmsSyncQueueReadModelSql",
    "export const launchWorkOrderQueueReadModelSql",
    "export const incidentQueueReadModelSql",
    "export const reviewTaskQueueReadModelSql",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"assignment.lms_sync\"",
    "permission: \"implementation.manage\"",
    "permission: \"approval.review\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "lms_sync_queue_read_model_rollback_failed",
    "launch_work_order_queue_read_model_rollback_failed",
    "incident_queue_read_model_rollback_failed",
    "review_task_queue_read_model_rollback_failed",
    "lms_sync_queue_read_model_client_end_failed",
    "launch_work_order_queue_read_model_client_end_failed",
    "incident_queue_read_model_client_end_failed",
    "review_task_queue_read_model_client_end_failed",
    "buildLmsSyncQueueSummary",
    "buildLaunchWorkOrderQueueSummary",
    "buildEnterpriseIncidentQueueSummary",
    "buildReviewTaskQueueSummary"
  ];
  const requiredTestFragments = [
    "describe(\"queueReadModel\"",
    "reads LMS sync queue with tenant RLS before assignment.lms_sync authorization",
    "reads launch work-order queue with implementation.manage authority and launch projections",
    "reads incident queue with implementation.manage and incident projections",
    "reads review task queue with approval.review and review projections",
    "rolls back database failures without logging the connection string",
    "authorize:assignment.lms_sync",
    "authorize:implementation.manage",
    "authorize:approval.review",
    "launch_work_order_queue_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "const lmsSyncQueueReadModelSql =",
    "const launchWorkOrderQueueReadModelSql =",
    "const incidentQueueReadModelSql =",
    "const reviewTaskQueueReadModelSql =",
    "async function readLmsSyncQueueFromPostgres(input:",
    "async function readLaunchWorkOrderQueueFromPostgres(input:",
    "async function readEnterpriseIncidentQueueFromPostgres(input:",
    "async function readReviewTaskQueueFromPostgres(input:"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !queueReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !queueReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-queue-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-queue-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerQueueReadModelPath),
    tests: path.relative(rootDir, apiWorkerQueueReadModelTestPath)
  });
}

function checkApiWorkerAiGovernanceReadModelBoundary(
  apiWorkerSource,
  aiGovernanceReadModelSource,
  aiGovernanceReadModelTestSource
) {
  const aiGovernanceReadFunctions = [
    "readAiSafetyEvaluationSummaryFromPostgres",
    "readAiEvaluationRegressionReportFromPostgres",
    "readAiPolicyDecisionsFromPostgres",
    "readAiProviderCredentialsFromPostgres",
    "readAiOperationsEvidenceFromPostgres",
    "readAiProviderObservabilityFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/aiGovernanceReadModel",
    "createAiGovernanceReadModel({",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    "aiModelConfigsReadModelSql",
    ...aiGovernanceReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createAiGovernanceReadModel",
    "export const aiSafetyEvaluationsReadModelSql",
    "export const aiPolicyDecisionsReadModelSql",
    "export const aiProviderCredentialsReadModelSql",
    "export const aiProviderObservabilityJobsSql",
    "export const aiOperationsEvidenceReadModelSql",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"approval.review\"",
    "permission: \"security.manage\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "ai_safety_evaluations_read_model_rollback_failed",
    "ai_evaluation_regressions_read_model_rollback_failed",
    "ai_policy_decisions_read_model_rollback_failed",
    "ai_provider_credentials_read_model_rollback_failed",
    "ai_operations_evidence_read_model_rollback_failed",
    "ai_provider_observability_read_model_rollback_failed",
    "ai_safety_evaluations_read_model_client_end_failed",
    "ai_evaluation_regressions_read_model_client_end_failed",
    "ai_policy_decisions_read_model_client_end_failed",
    "ai_provider_credentials_read_model_client_end_failed",
    "ai_operations_evidence_read_model_client_end_failed",
    "ai_provider_observability_read_model_client_end_failed",
    "buildAiSafetyEvaluationSummary",
    "buildAiEvaluationRegressionReport",
    "policyDecisionFromQueryRow",
    "aiProviderCredentialFromRow",
    "buildAiOperationsEvidenceExport",
    "buildAiProviderObservabilityReport"
  ];
  const requiredTestFragments = [
    "describe(\"aiGovernanceReadModel\"",
    "reads AI safety evaluation summary with tenant RLS before approval.review authorization",
    "reads AI regression report with security.manage and shared safety evaluation projection",
    "reads AI policy decisions with security.manage and bounded limit",
    "reads AI provider credentials with security.manage and redacted credential projection",
    "reads AI operations evidence with bounded filters and export profile",
    "reads AI provider observability with jobs/config projections and deterministic window",
    "rolls back database failures without logging the connection string",
    "authorize:approval.review",
    "authorize:security.manage",
    "ai_operations_evidence_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "const aiSafetyEvaluationsReadModelSql =",
    "const aiPolicyDecisionsReadModelSql =",
    "const aiProviderCredentialsReadModelSql =",
    "const aiProviderObservabilityJobsSql =",
    "const aiOperationsEvidenceReadModelSql =",
    "function aiOperationsEvidenceLimit(",
    "async function readAiSafetyEvaluationSummaryFromPostgres(input:",
    "async function readAiEvaluationRegressionReportFromPostgres(input:",
    "async function readAiPolicyDecisionsFromPostgres(input:",
    "async function readAiProviderCredentialsFromPostgres(input:",
    "async function readAiOperationsEvidenceFromPostgres(input:",
    "async function readAiProviderObservabilityFromPostgres(input:"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !aiGovernanceReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !aiGovernanceReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-governance-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-governance-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiGovernanceReadModelPath),
    tests: path.relative(rootDir, apiWorkerAiGovernanceReadModelTestPath)
  });
}

function checkApiWorkerAiJobsMediaReadModelBoundary(
  apiWorkerSource,
  aiJobsMediaReadModelSource,
  aiJobsMediaReadModelTestSource
) {
  const aiJobsMediaReadFunctions = [
    "readAiGenerationJobsFromPostgres",
    "readAiGenerationJobFromPostgres",
    "readAiMediaAssetsFromPostgres",
    "readAiMediaAssetForAccessFromPostgres",
    "readAiOutboxEventsFromPostgres",
    "readAiBudgetFromPostgres",
    "readAiModelConfigsFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/aiJobsMediaReadModel",
    "createAiJobsMediaReadModel({",
    "createAuthorizationError(status, code)",
    "currentAiBudgetPeriod",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    ...aiJobsMediaReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createAiJobsMediaReadModel",
    "export const aiGenerationJobsReadModelSql",
    "export const aiGenerationJobReadModelSql",
    "export const aiMediaAssetsReadModelSql",
    "export const aiMediaAssetReadModelSql",
    "export const aiBudgetUsageSql",
    "export const aiBudgetLimitSql",
    "export const aiModelConfigsReadModelSql",
    "export const aiOutboxEventsReadModelSql",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"resource.generate\"",
    "permission: \"security.manage\"",
    "permission: \"enterprise.read\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "dependencies.createAuthorizationError(404, \"not_found\")",
    "dependencies.createAuthorizationError(404, \"ai_media_asset_not_found\")",
    "dependencies.createAuthorizationError(409, \"ai_media_asset_not_available\")",
    "ai_jobs_read_model_rollback_failed",
    "ai_job_read_model_rollback_failed",
    "ai_media_assets_read_model_rollback_failed",
    "ai_media_asset_access_read_model_rollback_failed",
    "ai_outbox_events_read_model_rollback_failed",
    "ai_budget_read_model_rollback_failed",
    "ai_model_configs_read_model_rollback_failed",
    "ai_jobs_read_model_client_end_failed",
    "ai_job_read_model_client_end_failed",
    "ai_media_assets_read_model_client_end_failed",
    "ai_media_asset_access_read_model_client_end_failed",
    "ai_outbox_events_read_model_client_end_failed",
    "ai_budget_read_model_client_end_failed",
    "ai_model_configs_read_model_client_end_failed",
    "aiOutboxEventLimit(",
    "buildAiBudgetSummary",
    "currentAiBudgetPeriod"
  ];
  const requiredTestFragments = [
    "describe(\"aiJobsMediaReadModel\"",
    "reads AI generation jobs with tenant RLS before resource.generate authorization",
    "throws delegated not_found errors for missing AI generation jobs",
    "reads available media assets for access and blocks unavailable assets",
    "rejects unavailable media asset access with the delegated conflict error",
    "reads AI outbox events with security.manage and a bounded limit",
    "reads AI budget summaries with security.manage and delegated budget period",
    "reads AI model configs with enterprise.read and explicit provider/modality filters",
    "rolls back database failures without logging the connection string",
    "authorize:resource.generate",
    "authorize:security.manage",
    "authorize:enterprise.read",
    "ai_outbox_events_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "const aiGenerationJobsReadModelSql =",
    "const aiGenerationJobReadModelSql =",
    "const aiMediaAssetsReadModelSql =",
    "const aiMediaAssetReadModelSql =",
    "const aiBudgetUsageSql =",
    "const aiBudgetLimitSql =",
    "const aiModelConfigsReadModelSql =",
    "const aiOutboxEventsReadModelSql =",
    "function aiOutboxEventLimit(",
    "async function readAiGenerationJobsFromPostgres(input:",
    "async function readAiGenerationJobFromPostgres(input:",
    "async function readAiMediaAssetsFromPostgres(input:",
    "async function readAiMediaAssetForAccessFromPostgres(input:",
    "async function readAiOutboxEventsFromPostgres(input:",
    "async function readAiBudgetFromPostgres(input:",
    "async function readAiModelConfigsFromPostgres(input:"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !aiJobsMediaReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !aiJobsMediaReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-ai-jobs-media-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-ai-jobs-media-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerAiJobsMediaReadModelPath),
    tests: path.relative(rootDir, apiWorkerAiJobsMediaReadModelTestPath)
  });
}

function checkApiWorkerLaunchAnalyticsReadModelBoundary(
  apiWorkerSource,
  launchAnalyticsReadModelSource,
  launchAnalyticsReadModelTestSource
) {
  const launchAnalyticsReadFunctions = [
    "readAnalyticsFromPostgres",
    "readImplementationReadinessFromPostgres",
    "readLaunchEvidenceFromPostgres",
    "readDistrictLaunchConsoleFromPostgres",
    "readRenewalEvidenceFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/launchAnalyticsReadModel",
    "createLaunchAnalyticsReadModel({",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    "analyticsReadModelSql",
    "implementationReadinessReadModelSql",
    "launchEvidenceTenantProfileSql",
    "districtLaunchOrganizationUnitsSql",
    "districtLaunchClassroomsSql",
    "riskRegisterOperationalReadModelSql",
    "usageReportPlanUsageSql",
    ...launchAnalyticsReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createLaunchAnalyticsReadModel",
    "export type LaunchAnalyticsReadModelDependencies",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"analytics.read\"",
    "permission: \"implementation.manage\"",
    "permission: \"reports.export\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "dependencies.analyticsReadModelSql",
    "dependencies.implementationReadinessReadModelSql",
    "dependencies.launchEvidenceTenantProfileSql",
    "dependencies.districtLaunchOrganizationUnitsSql",
    "dependencies.districtLaunchClassroomsSql",
    "dependencies.riskRegisterOperationalReadModelSql",
    "dependencies.usageReportPlanUsageSql",
    "analytics_read_model_rollback_failed",
    "implementation_readiness_read_model_rollback_failed",
    "launch_evidence_read_model_rollback_failed",
    "district_launch_console_read_model_rollback_failed",
    "renewal_evidence_read_model_rollback_failed",
    "analytics_read_model_client_end_failed",
    "implementation_readiness_read_model_client_end_failed",
    "launch_evidence_read_model_client_end_failed",
    "district_launch_console_read_model_client_end_failed",
    "renewal_evidence_read_model_client_end_failed",
    "analytics_read_model_missing",
    "buildWorkerLaunchEvidencePacket",
    "buildWorkerDistrictLaunchConsole",
    "buildWorkerRenewalEvidencePacket",
    "usageReportFromRows"
  ];
  const requiredTestFragments = [
    "describe(\"launchAnalyticsReadModel\"",
    "reads analytics with tenant RLS before analytics.read authorization",
    "fails closed when the analytics snapshot is missing",
    "builds launch evidence after implementation.manage authorization",
    "maps district launch assignments through classroom organization-unit ownership",
    "builds renewal evidence with report-export authorization and period-bounded usage queries",
    "redacts rollback failures while preserving the underlying read error",
    "authorize:analytics.read",
    "authorize:implementation.manage",
    "permission: \"reports.export\"",
    "renewal_evidence_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function readAnalyticsFromPostgres(input:",
    "async function readImplementationReadinessFromPostgres(input:",
    "async function readLaunchEvidenceFromPostgres(input:",
    "async function readDistrictLaunchConsoleFromPostgres(input:",
    "async function readRenewalEvidenceFromPostgres(input:"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !launchAnalyticsReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !launchAnalyticsReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-launch-analytics-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-launch-analytics-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerLaunchAnalyticsReadModelPath),
    tests: path.relative(rootDir, apiWorkerLaunchAnalyticsReadModelTestPath)
  });
}

function checkApiWorkerInstructionalReadModelBoundary(
  apiWorkerSource,
  instructionalReadModelSource,
  instructionalReadModelTestSource
) {
  const instructionalReadFunctions = [
    "readCurriculumCoverageFromPostgres",
    "readRiskRegisterFromPostgres",
    "readProgressAnalyticsFromPostgres",
    "readStudentAssignmentsFromPostgres",
    "readTemplateLineageFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/instructionalReadModel",
    "createInstructionalReadModel({",
    "appendAuditLogEntry: appendWorkerAuditLogEntry",
    "assertStudentAssignmentScope: assertWorkerStudentAssignmentScope",
    "requiredSessionProof: requiredWorkerSessionProof",
    "templateVisibleToAuthority: workerTemplateVisibleToAuthority",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    "progressAnalyticsAssignmentsReadModelSql",
    "riskRegisterOperationalReadModelSql",
    "riskRegisterTenantProfileSql",
    ...instructionalReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createInstructionalReadModel",
    "export type InstructionalReadModelDependencies",
    "export const studentAssignmentsStudentReadModelSql",
    "export const studentAssignmentsReadModelSql",
    "export const progressAnalyticsClassroomsReadModelSql",
    "export const progressAnalyticsStudentsReadModelSql",
    "export const progressAnalyticsAssignmentsReadModelSql",
    "export const progressAnalyticsSubmissionsReadModelSql",
    "export const progressAnalyticsCurriculumStandardsReadModelSql",
    "export const curriculumCoverageAssignmentsReadModelSql",
    "export const curriculumCoverageSubmissionRubricScoresReadModelSql",
    "export const curriculumCoverageCurriculumStandardsReadModelSql",
    "export const templateLineageTemplateReadModelSql",
    "export const templateLineageAssignmentsReadModelSql",
    "export const templateLineageAuditReadModelSql",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"analytics.read\"",
    "permission: \"enterprise.read\"",
    "permissions: [\"student.access\", \"assignment.review\"]",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "dependencies.riskRegisterOperationalReadModelSql",
    "dependencies.riskRegisterTenantProfileSql",
    "dependencies.createAuthorizationError(404, \"student_not_found\")",
    "dependencies.createAuthorizationError(403, \"student_account_inactive\")",
    "dependencies.createAuthorizationError(503, \"student_classroom_reference_invalid\")",
    "dependencies.createAuthorizationError(404, \"template_not_found\")",
    "dependencies.createAuthorizationError(403, \"template_not_visible\")",
    "student.assignments.read",
    "curriculum_coverage_read_model_rollback_failed",
    "risk_register_read_model_rollback_failed",
    "progress_analytics_read_model_rollback_failed",
    "student_assignments_read_model_rollback_failed",
    "template_lineage_read_model_rollback_failed",
    "curriculum_coverage_read_model_client_end_failed",
    "risk_register_read_model_client_end_failed",
    "progress_analytics_read_model_client_end_failed",
    "student_assignments_read_model_client_end_failed",
    "template_lineage_read_model_client_end_failed"
  ];
  const requiredTestFragments = [
    "describe(\"instructionalReadModel\"",
    "reads curriculum coverage with tenant RLS before analytics authorization",
    "reads the risk register through the bounded operational record set",
    "reads progress analytics with all tenant-scoped projections in order",
    "enforces student object scope and appends the read audit entry",
    "fails closed when the requested student does not exist",
    "fails closed with $code",
    "student_account_inactive",
    "student_classroom_reference_invalid",
    "fails closed when the requested template does not exist",
    "reads visible template lineage after enterprise.read authorization",
    "rolls back when template visibility is denied",
    "redacts rollback failures while preserving the underlying read error",
    "authorize-any:student.access,assignment.review",
    "student.assignments.read",
    "progress_analytics_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function readCurriculumCoverageFromPostgres(input:",
    "async function readRiskRegisterFromPostgres(input:",
    "async function readProgressAnalyticsFromPostgres(input:",
    "async function readStudentAssignmentsFromPostgres(input:",
    "async function readTemplateLineageFromPostgres(input:",
    "const studentAssignmentsStudentReadModelSql =",
    "const studentAssignmentsReadModelSql =",
    "const progressAnalyticsClassroomsReadModelSql =",
    "const progressAnalyticsStudentsReadModelSql =",
    "const progressAnalyticsAssignmentsReadModelSql =",
    "const progressAnalyticsSubmissionsReadModelSql =",
    "const progressAnalyticsCurriculumStandardsReadModelSql =",
    "const curriculumCoverageAssignmentsReadModelSql =",
    "const curriculumCoverageSubmissionRubricScoresReadModelSql =",
    "const curriculumCoverageCurriculumStandardsReadModelSql =",
    "const templateLineageTemplateReadModelSql =",
    "const templateLineageAssignmentsReadModelSql =",
    "const templateLineageAuditReadModelSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !instructionalReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !instructionalReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-instructional-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-instructional-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerInstructionalReadModelPath),
    tests: path.relative(rootDir, apiWorkerInstructionalReadModelTestPath)
  });
}

function checkApiWorkerReportReadModelBoundary(
  apiWorkerSource,
  reportReadModelSource,
  reportReadModelTestSource
) {
  const reportReadFunctions = [
    "readGeneratedResourcesFromPostgres",
    "readUsageReportFromPostgres"
  ];
  const requiredWorkerFragments = [
    "./api-worker/reportReadModel",
    "createReportReadModel({",
    "requiredSessionProof: requiredWorkerSessionProof",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid",
    "analyticsReadModelSql",
    "usageReportPlanUsageSql",
    "usageReportAuditCountSql",
    "usageReportAuditActionActivitySql",
    "usageReportAuditRoleActivitySql",
    "usageReportRecentAuditSql",
    "usageReportBlockedPlanEventsCountSql",
    "usageReportRecentPlanLimitEventsSql",
    "usageReportOpenPolicyViolationsCountSql",
    "usageReportRecentPolicyViolationsSql",
    ...reportReadFunctions
  ];
  const requiredReadModelFragments = [
    "export function createReportReadModel",
    "export type ReportReadModelDependencies",
    "export const generatedResourcesReadModelSql",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"resource.generate\"",
    "permission: \"analytics.read\"",
    "withWorkerPostgresTransaction({",
    "dependencies.requiredSessionProof(input.request)",
    "dependencies.tenantExternalKeyToUuid(",
    "dependencies.analyticsReadModelSql",
    "dependencies.usageReportPlanUsageSql",
    "dependencies.usageReportAuditCountSql",
    "dependencies.usageReportAuditActionActivitySql",
    "dependencies.usageReportAuditRoleActivitySql",
    "dependencies.usageReportRecentAuditSql",
    "dependencies.usageReportBlockedPlanEventsCountSql",
    "dependencies.usageReportRecentPlanLimitEventsSql",
    "dependencies.usageReportOpenPolicyViolationsCountSql",
    "dependencies.usageReportRecentPolicyViolationsSql",
    "dependencies.generatedResourceFromRow",
    "dependencies.usageReportFromRows",
    "generated_resources_read_model_rollback_failed",
    "usage_report_read_model_rollback_failed",
    "generated_resources_read_model_client_end_failed",
    "usage_report_read_model_client_end_failed"
  ];
  const requiredTestFragments = [
    "describe(\"reportReadModel\"",
    "reads generated resources with tenant RLS before resource.generate authorization",
    "reads usage reports with period-bounded SQL after analytics.read authorization",
    "rolls back before report SQL when authorization fails",
    "redacts rollback failures while preserving the underlying usage error",
    "authorize:resource.generate",
    "authorize:analytics.read",
    "usage_report_read_model_rollback_failed"
  ];
  const forbiddenWorkerFragments = [
    "async function readGeneratedResourcesFromPostgres(input:",
    "async function readUsageReportFromPostgres(input:",
    "const generatedResourcesReadModelSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingReadModelFragments = requiredReadModelFragments.filter(
    (fragment) => !reportReadModelSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !reportReadModelTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingReadModelFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-report-read-model-boundary", {
      missingReadModelFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-report-read-model-boundary", {
    boundary: path.relative(rootDir, apiWorkerReportReadModelPath),
    tests: path.relative(rootDir, apiWorkerReportReadModelTestPath)
  });
}

function checkApiWorkerSessionAuthorityBoundary(
  apiWorkerSource,
  sessionAuthoritySource,
  sessionAuthorityTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/sessionAuthority",
    "createSessionAuthority<ApiWorkerConfig>({",
    "assertTokenMatchesSessionAuthority",
    "assertWorkerPermission",
    "authorizeWorkerSessionForAnyRoute",
    "authorizeWorkerSessionForRoute",
    "readWorkerSessionAuthority",
    "requiredWorkerSessionProof",
    "enforceAppRateLimit: enforceWorkerAppRateLimit",
    "timestampMs"
  ];
  const requiredAuthorityFragments = [
    "export function createSessionAuthority",
    "export type SessionAuthorityDependencies",
    "export type WorkerSessionAuthority",
    "export function stringArrayFromPg",
    "export const workerSessionAuthoritySql",
    "export const workerRolePermissionSql",
    "export const workerRoleAnyPermissionSql",
    "requestSessionProof",
    "workerSessionTokenHash",
    "workerSessionTokenPayload",
    "sessions.token_hash = $2",
    "sessions.status = 'active'",
    "sessions.revoked_at IS NULL",
    "sessions.expires_at > now()",
    "permissions.payload->'permissions' ? $3",
    "permissions.payload->'permissions' ?| $3::text[]",
    "enterprise_session_required",
    "enterprise_session_invalid",
    "enterprise_permission_denied",
    "dependencies.enforceAppRateLimit({",
    "await assertWorkerPermission({",
    "await assertWorkerAnyPermission({",
    "payload.audience",
    "payload.sessionId",
    "payload.userId",
    "payload.tenantId"
  ];
  const requiredTestFragments = [
    "describe(\"sessionAuthority\"",
    "requires a valid session proof from supported request custody",
    "authorizes one permission before applying the shared app rate limit",
    "authorizes any requested permission with the bounded permission array",
    "fails closed when PostgreSQL session authority is missing or malformed",
    "fails closed when the token payload does not match PostgreSQL authority",
    "denies missing RBAC permission before applying the rate limit",
    "query:session-authority",
    "query:role-permission",
    "query:role-any-permission",
    "rate-limit"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerSessionAuthorityRow =",
    "type WorkerSessionAuthority =",
    "function stringArrayFromPg(value: unknown): string[]",
    "function sessionAuthorityFromQueryRow(",
    "function assertTokenMatchesSessionAuthority(input:",
    "async function readWorkerSessionAuthority(input:",
    "function requiredWorkerSessionProof(request: Request): string",
    "async function authorizeWorkerSessionForRoute",
    "async function authorizeWorkerSessionForAnyRoute",
    "async function assertWorkerPermission(input:",
    "async function assertWorkerAnyPermission(input:",
    "const workerSessionAuthoritySql =",
    "const workerRolePermissionSql =",
    "const workerRoleAnyPermissionSql ="
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingAuthorityFragments = requiredAuthorityFragments.filter(
    (fragment) => !sessionAuthoritySource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !sessionAuthorityTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingAuthorityFragments.length ||
    missingTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-session-authority-boundary", {
      missingAuthorityFragments,
      missingTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-session-authority-boundary", {
    boundary: path.relative(rootDir, apiWorkerSessionAuthorityPath),
    tests: path.relative(rootDir, apiWorkerSessionAuthorityTestPath)
  });
}

function checkApiWorkerIdempotencyBoundary(
  apiWorkerSource,
  idempotencySource,
  idempotencyTestSource,
  apiWorkerTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/idempotency",
    "return new WorkerIdempotencyAuthorizationError(code)",
    "createIdempotency({",
    "claimWorkerIdempotencyKey",
    "completeWorkerIdempotencyKey",
    "workerEnterpriseRequestHash",
    "workerIdempotencyKeyFromRequest",
    "claimIdempotencyKey: claimWorkerIdempotencyKey",
    "completeIdempotencyKey: completeWorkerIdempotencyKey",
    "hashRequestForIdempotency: workerEnterpriseRequestHash",
    "idempotencyKeyFromRequest: workerIdempotencyKeyFromRequest",
    "nowMs()",
    "timestampMs"
  ];
  const requiredIdempotencyFragments = [
    "export function createIdempotency",
    "export type IdempotencyDependencies",
    "export type WorkerIdempotencyClaim",
    "export const apiIdempotencyInsertSql",
    "export const apiIdempotencySelectForUpdateSql",
    "export const apiIdempotencyRestartSql",
    "export const apiIdempotencyCompleteSql",
    "Idempotency-Key",
    "key.length < 8",
    "key.length > 160",
    "canonicalOperationalRecordPayload({",
    "requestMethod: input.requestMethod.toUpperCase()",
    "ON CONFLICT (tenant_id, operation_key, idempotency_key) DO NOTHING",
    "WHERE tenant_id = $1",
    "AND operation_key = $2",
    "AND idempotency_key = $3",
    "FOR UPDATE",
    "WHERE id = $1",
    "AND tenant_id = $6",
    "AND tenant_id = $4",
    "workerIdempotencyLockTtlSeconds = 15 * 60",
    "dependencies.nowMs()",
    "assertNoOutboxSecretFields",
    "idempotency_key_required",
    "invalid_idempotency_key",
    "idempotency_key_unavailable",
    "idempotency_key_conflict",
    "createAuthorizationError(423, \"idempotency_key_processing\")",
    "idempotency_replay_invalid",
    "idempotency_response_invalid"
  ];
  const requiredApiWorkerTestFragments = [
    "returns 423 for an in-flight Worker AI job idempotency key before side effects",
    "expect(response.status).toBe(423)",
    "error: \"idempotency_key_processing\"",
    "expect(sql).not.toContain(\"INSERT INTO enterprise_ai_generation_jobs\")",
    "expect(sql).not.toContain(\"INSERT INTO enterprise_outbox_events\")"
  ];
  const requiredTestFragments = [
    "describe(\"idempotency\"",
    "requires a bounded Idempotency-Key header",
    "binds the canonical request hash to body, operation, method, and path",
    "starts a new tenant-scoped claim with the bounded processing lease",
    "replays a completed matching claim without restarting it",
    "rejects a reused key when the canonical request hash differs",
    "rejects an in-flight claim before its processing lease expires",
    "restarts an expired matching claim for the same tenant and actor",
    "fails closed for malformed replay bodies and statuses",
    "completes only secret-free responses and requires a tenant-scoped update",
    "idempotency_key_conflict",
    "idempotency_key_processing",
    "idempotency_replay_invalid",
    "idempotency_response_invalid"
  ];
  const forbiddenWorkerFragments = [
    "type WorkerIdempotencyClaim =",
    "const workerIdempotencyKeyPattern =",
    "const apiIdempotencyInsertSql =",
    "const apiIdempotencySelectForUpdateSql =",
    "const apiIdempotencyRestartSql =",
    "const apiIdempotencyCompleteSql =",
    "function workerIdempotencyKeyFromRequest(",
    "async function workerEnterpriseRequestHash(",
    "function idempotencyLockedUntilExpired(",
    "function idempotencyResponseBody(",
    "async function claimWorkerIdempotencyKey(",
    "async function completeWorkerIdempotencyKey("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingIdempotencyFragments = requiredIdempotencyFragments.filter(
    (fragment) => !idempotencySource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !idempotencyTestSource.includes(fragment)
  );
  const missingApiWorkerTestFragments = requiredApiWorkerTestFragments.filter(
    (fragment) => !apiWorkerTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const idempotencyAuthorizationAdapterCount = apiWorkerSource.split(
    "error instanceof WorkerIdempotencyAuthorizationError"
  ).length - 1;

  if (
    missingWorkerFragments.length ||
    missingIdempotencyFragments.length ||
    missingTestFragments.length ||
    missingApiWorkerTestFragments.length ||
    idempotencyAuthorizationAdapterCount < 2 ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-idempotency-boundary", {
      missingIdempotencyFragments,
      missingApiWorkerTestFragments,
      missingTestFragments,
      missingWorkerFragments,
      idempotencyAuthorizationAdapterCount,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-idempotency-boundary", {
    boundary: path.relative(rootDir, apiWorkerIdempotencyPath),
    tests: path.relative(rootDir, apiWorkerIdempotencyTestPath)
  });
}

function checkApiWorkerOutboxEnqueueBoundary(
  apiWorkerSource,
  falWebhookWriteModelSource,
  outboxEnqueueSource,
  outboxEnqueueTestSource
) {
  const requiredWorkerFragments = [
    "./api-worker/outboxEnqueue",
    "createOutboxEnqueue({",
    "const { enqueueFalAiOutboxEvent }",
    "enqueueOutboxEvent: enqueueFalAiOutboxEvent",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid"
  ];
  const requiredModuleFragments = [
    "export function createOutboxEnqueue",
    "export type OutboxEnqueueDependencies",
    "export type OutboxEnqueueInput",
    "export const outboxEventInsertSql",
    "INSERT INTO enterprise_outbox_events",
    "VALUES ($1, $2, $3, $4, $5::jsonb, 'pending')",
    "$6::text AS tenant_external_key",
    "assertNoOutboxSecretFields(input.payload)",
    "input.aggregateId ?? null",
    "fal_webhook_outbox_insert_failed",
    "aiOutboxEventFromRow("
  ];
  const requiredTestFragments = [
    "describe(\"outboxEnqueue\"",
    "inserts and projects a tenant-scoped pending outbox event",
    "stores a null aggregate id for tenant-level outbox events",
    "rejects secret-shaped payloads before any outbox SQL",
    "fails closed when the tenant-scoped insert returns no row",
    "fails closed when the inserted row cannot be projected safely",
    "fal_webhook_outbox_insert_failed",
    "apiKey",
    "webhookSecret"
  ];
  const forbiddenFalFragments = [
    "const falOutboxEventInsertSql =",
    "async function enqueueFalAiOutboxEvent("
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingModuleFragments = requiredModuleFragments.filter(
    (fragment) => !outboxEnqueueSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !outboxEnqueueTestSource.includes(fragment)
  );
  const unsafeFalFragments = forbiddenFalFragments.filter((fragment) =>
    falWebhookWriteModelSource.includes(fragment)
  );
  const sharedEnqueueAdapterCount = apiWorkerSource.split(
    "enqueueOutboxEvent: enqueueFalAiOutboxEvent"
  ).length - 1;

  if (
    missingWorkerFragments.length ||
    missingModuleFragments.length ||
    missingTestFragments.length ||
    unsafeFalFragments.length ||
    sharedEnqueueAdapterCount !== 2
  ) {
    return failed("cloudflare-api-worker-outbox-enqueue-boundary", {
      missingModuleFragments,
      missingTestFragments,
      missingWorkerFragments,
      sharedEnqueueAdapterCount,
      unsafeFalFragments
    });
  }

  return passed("cloudflare-api-worker-outbox-enqueue-boundary", {
    boundary: path.relative(rootDir, apiWorkerOutboxEnqueuePath),
    tests: path.relative(rootDir, apiWorkerOutboxEnqueueTestPath)
  });
}

function checkApiWorkerShellDeadTypeBoundary(apiWorkerSource, canonicalTypeSource) {
  const forbiddenWorkerFragments = [
    "type EnterpriseAiProviderCredentialResponse =",
    "type EnterpriseOutboxEvent =",
    "type WorkerRenewalReadinessHardeningResult =",
    "type AiOutboxEventRow =",
    "type WorkerLaunchWorkOrderSlaState =",
    "type WorkerWorkspaceModeMutationResult =",
    "type WorkerOrganizationUnitMutationResult =",
    "type WorkerOrganizationUnitParent =",
    "type WorkerOrganizationUnitUsage =",
    "type LaunchSlaMonitorDigest =",
    "type DataSubjectRequestOperationalRow =",
    "type WorkerDataSubjectRequest =",
    "type WorkerDataSubjectRequestStudent =",
    "type WorkerDataExport =",
    "type WorkerDataRetentionRun =",
    "type DataExportStatus =",
    "type WorkerAdoptionReadinessHardeningResult =",
    "type LaunchSlaMonitorStatus =",
    "type WorkerLaunchWorkOrderSlaReviewEventType =",
    "type WorkerDataRetentionSummary =",
    "type WorkerLaunchApprovalHardeningResult =",
    "type WorkerLaunchReadinessHardeningResult ="
  ];
  const requiredCanonicalFragments = [
    "export type WorkerAiProviderCredentialResponse",
    "export type WorkerEnterpriseOutboxEvent",
    "export type WorkerAiOutboxEventRow",
    "type WorkerRenewalReadinessHardeningResult =",
    "export type WorkerLaunchWorkOrderSlaState",
    "export type LaunchSlaMonitorDigest",
    "export type WorkerWorkspaceModeMutationResult",
    "export type WorkerOrganizationUnitMutationResult",
    "export type WorkerOrganizationUnitParent",
    "export type WorkerOrganizationUnitUsage",
    "export type DataSubjectRequestOperationalRow",
    "export type WorkerDataSubjectRequest",
    "export type WorkerDataSubjectRequestStudent",
    "export type WorkerDataExport",
    "export type WorkerDataRetentionRun",
    "export type DataExportStatus",
    "type WorkerAdoptionReadinessHardeningResult<",
    "export type LaunchSlaMonitorStatus",
    "export type WorkerLaunchWorkOrderSlaReviewEventType",
    "export type WorkerDataRetentionSummary",
    "type WorkerLaunchApprovalHardeningResult<",
    "type WorkerLaunchReadinessHardeningResult<"
  ];
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );
  const missingCanonicalFragments = requiredCanonicalFragments.filter(
    (fragment) => !canonicalTypeSource.includes(fragment)
  );

  if (unsafeWorkerFragments.length || missingCanonicalFragments.length) {
    return failed("cloudflare-api-worker-shell-dead-type-boundary", {
      missingCanonicalFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-shell-dead-type-boundary", {
    removedDuplicateTypes: forbiddenWorkerFragments.length
  });
}

function findFunctionClosingBrace(source, openingBraceIndex) {
  let depth = 0;
  let quote = "";
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = openingBraceIndex; index < source.length; index += 1) {
    const character = source[index];
    const nextCharacter = source[index + 1] ?? "";

    if (inLineComment) {
      if (character === "\n") {
        inLineComment = false;
      }
      continue;
    }

    if (inBlockComment) {
      if (character === "*" && nextCharacter === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (character === "\\") {
        escaped = true;
        continue;
      }
      if (character === quote) {
        quote = "";
      }
      continue;
    }

    if (character === "/" && nextCharacter === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (character === "/" && nextCharacter === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }

    if (character === "\"" || character === "'" || character === "`") {
      quote = character;
      continue;
    }

    if (character === "{") {
      depth += 1;
      continue;
    }

    if (character === "}") {
      depth -= 1;

      if (depth === 0) {
        return index;
      }
    }
  }

  return -1;
}

function topLevelFunctionSource(source, functionName) {
  const signatureMatches = [
    `async function ${functionName}(`,
    `const ${functionName} = async (`,
    `  const ${functionName} = async (`
  ]
    .map((signature) => ({
      index: source.indexOf(signature),
      signature
    }))
    .filter((match) => match.index !== -1)
    .sort((left, right) => left.index - right.index);
  const match = signatureMatches[0];

  if (!match) {
    return "";
  }

  const start = match.index;

  if (match.signature.startsWith("async function ")) {
    const endCandidates = [
      source.indexOf("\nasync function ", start + 1),
      source.indexOf("\n  async function ", start + 1),
      source.indexOf("\nfunction ", start + 1),
      source.indexOf("\n  function ", start + 1)
    ]
      .filter((index) => index > start)
      .sort((left, right) => left - right);
    const end = endCandidates[0] ?? source.length;

    return source.slice(start, end);
  }

  const openingBrace = source.indexOf("{", start + match.signature.length);

  if (openingBrace === -1) {
    return "";
  }

  const closingBrace = findFunctionClosingBrace(source, openingBrace);

  if (closingBrace === -1) {
    return "";
  }

  const semicolonAfterFunction = source.indexOf(";", closingBrace + 1);
  const end =
    match.signature.includes("= async") && semicolonAfterFunction !== -1
      ? semicolonAfterFunction + 1
      : closingBrace + 1;

  return source.slice(start, end);
}

function checkApiWorkerRateLimitRouteBoundary(
  apiWorkerSource,
  apiWorkerTestSource,
  postgresTransactionSource,
  postgresTransactionTestSource
) {
  const aiRateLimitedFunctions = [
    "readAiSafetyEvaluationSummaryFromPostgres",
    "readAiEvaluationRegressionReportFromPostgres",
    "readAiPolicyDecisionsFromPostgres",
    "readAiProviderCredentialsFromPostgres",
    "readAiOperationsEvidenceFromPostgres",
    "submitAiGenerationJobToPostgres",
    "readAiGenerationJobsFromPostgres",
    "readAiGenerationJobFromPostgres",
    "readAiMediaAssetsFromPostgres",
    "readAiMediaAssetForAccessFromPostgres",
    "mutateAiMediaAssetLifecycleInPostgres",
    "hardenAiSafetyReadinessInPostgres",
    "hardenIdpDirectoryReadinessInPostgres",
    "readAiOutboxEventsFromPostgres",
    "claimAiOutboxEventsInPostgres",
    "recordAiOutboxDispatchResultInPostgres",
    "retryAiOutboxEventInPostgres",
    "readAiBudgetFromPostgres",
    "readAiModelConfigsFromPostgres",
    "upsertAiModelConfigInPostgres",
    "rollbackAiModelConfigPolicyInPostgres",
    "upsertAiProviderCredentialInPostgres",
    "readAiProviderObservabilityFromPostgres"
  ];
  const enterpriseReadRateLimitedFunctions = [
    "readCurriculumCoverageFromPostgres",
    "readRiskRegisterFromPostgres",
    "readAnalyticsFromPostgres",
    "readImplementationReadinessFromPostgres",
    "readLaunchEvidenceFromPostgres",
    "readDistrictLaunchConsoleFromPostgres",
    "readRenewalEvidenceFromPostgres",
    "readGeneratedResourcesFromPostgres",
    "readUsageReportFromPostgres"
  ];
  const enterpriseGenerateResourceWriteRateLimitedFunctions = [
    "initializeGenerateResourceInPostgres"
  ];
  const enterpriseOperationalReadRateLimitedFunctions = [
    "readProgressAnalyticsFromPostgres",
    "readStudentAssignmentsFromPostgres",
    "readTemplateLineageFromPostgres",
    "readServiceHealthSummaryFromPostgres",
    "readContinuitySummaryFromPostgres",
    "readSupportSlaSummaryFromPostgres",
    "readAccessibilitySummaryFromPostgres",
    "readLegalPrivacySummaryFromPostgres",
    "readAuditLogFromPostgres",
    "readAuditLogIntegrityFromPostgres",
    "readProcurementReadinessFromPostgres",
    "readSsoReadinessFromPostgres",
    "readIdpDirectoryReadinessFromPostgres",
    "readTrustEvidenceFromPostgres",
    "readLmsSyncQueueFromPostgres",
    "readLaunchWorkOrderQueueFromPostgres",
    "readEnterpriseIncidentQueueFromPostgres",
    "readReviewTaskQueueFromPostgres"
  ];
  const enterprisePostgresTransactionHelperFunctions = [
    "readAiSafetyEvaluationSummaryFromPostgres",
    "readAiEvaluationRegressionReportFromPostgres",
    "readAiPolicyDecisionsFromPostgres",
    "readAiProviderCredentialsFromPostgres",
    "readAiOperationsEvidenceFromPostgres",
    "submitAiGenerationJobToPostgres",
    "readAiGenerationJobsFromPostgres",
    "readAiGenerationJobFromPostgres",
    "readAiMediaAssetsFromPostgres",
    "readAiMediaAssetForAccessFromPostgres",
    "mutateAiMediaAssetLifecycleInPostgres",
    "readAiOutboxEventsFromPostgres",
    "claimAiOutboxEventsInPostgres",
    "recordAiOutboxDispatchResultInPostgres",
    "retryAiOutboxEventInPostgres",
    "recordAiOutboxDispatchResultFromQueueInPostgres",
    "readAiBudgetFromPostgres",
    "readAiModelConfigsFromPostgres",
    "readAiProviderObservabilityFromPostgres",
    "readAnalyticsFromPostgres",
    "readImplementationReadinessFromPostgres",
    "readLaunchEvidenceFromPostgres",
    "readDistrictLaunchConsoleFromPostgres",
    "readRenewalEvidenceFromPostgres",
    "readGeneratedResourcesFromPostgres",
    "readUsageReportFromPostgres",
    "upsertAiModelConfigInPostgres",
    "rollbackAiModelConfigPolicyInPostgres",
    "upsertAiProviderCredentialInPostgres",
    "readCurriculumCoverageFromPostgres",
    "readRiskRegisterFromPostgres",
    "readProgressAnalyticsFromPostgres",
    "readStudentAssignmentsFromPostgres",
    "readTemplateLineageFromPostgres",
    "readServiceHealthSummaryFromPostgres",
    "readContinuitySummaryFromPostgres",
    "readSupportSlaSummaryFromPostgres",
    "readAccessibilitySummaryFromPostgres",
    "readLegalPrivacySummaryFromPostgres",
    "readAuditLogFromPostgres",
    "readAuditLogIntegrityFromPostgres",
    "readProcurementReadinessFromPostgres",
    "readSsoReadinessFromPostgres",
    "reviewTenantHealthInPostgres",
    "updateCustomerSuccessMilestoneInPostgres",
    "updateCompliancePolicyRuleInPostgres",
    "createPolicyViolationWorkOrdersInPostgres",
    "updatePolicyViolationStatusInPostgres",
    "hardenPolicyReadinessInPostgres",
    "createLaunchApprovalWorkOrdersInPostgres",
    "hardenSsoReadinessInPostgres",
    "upsertSsoClaimMappingInPostgres",
    "evaluateSsoClaimsInPostgres",
    "readIdpDirectoryReadinessFromPostgres",
    "runIdpDirectorySyncInPostgres",
    "upsertIdpDirectorySyncJobInPostgres",
    "runIdpDirectorySyncJobInPostgres",
    "runIdpDirectoryWebhookInPostgres",
    "runIdpDirectoryEventRetryInPostgres",
    "readTrustEvidenceFromPostgres",
    "readLmsSyncQueueFromPostgres",
    "readLaunchWorkOrderQueueFromPostgres",
    "readEnterpriseIncidentQueueFromPostgres",
    "hardenAiSafetyReadinessInPostgres",
    "hardenIdpDirectoryReadinessInPostgres",
    "createEnterpriseIncidentInPostgres",
    "updateEnterpriseIncidentInPostgres",
    "updateTenantPlanInPostgres",
    "updateTenantSecurityPolicyInPostgres",
    "updateTenantExportPolicyInPostgres",
    "updateLaunchOperationsPolicyInPostgres",
    "updateLaunchWorkOrderInPostgres",
    "reviewLaunchWorkOrderSlaInPostgres",
    "runLaunchSlaMonitorInPostgres",
    "publishTemplateFromApprovalInPostgres",
    "updateTemplateGovernanceInPostgres",
    "recordTemplateUseInPostgres",
    "createAssignmentInPostgres",
    "createTemplateAssignmentInPostgres",
    "createTemplateVersionInPostgres",
    "rollbackTemplateVersionInPostgres",
    "upsertAssignmentRubricInPostgres",
    "createAssignmentSubmissionInPostgres",
    "reviewAssignmentSubmissionInPostgres",
    "updateAssignmentDeliveryInPostgres",
    "syncAssignmentToLmsInPostgres",
    "retryLmsSyncRunInPostgres",
    "hardenLmsReadinessInPostgres",
    "revokeEnterpriseSessionInPostgres",
    "updateRosterImportIssueStatusInPostgres",
    "upsertRosterSyncJobInPostgres",
    "runRosterSyncJobInPostgres",
    "runRosterImportInPostgres",
    "updateAdminNotificationStatusInPostgres",
    "updateImplementationChecklistItemInPostgres",
    "createDataRetentionRunInPostgres",
    "createDataExportInPostgres",
    "createReportExportInPostgres",
    "createDataSubjectRequestInPostgres",
    "updateDataSubjectRequestStatusInPostgres",
    "hardenDataGovernanceReadinessInPostgres",
    "createEnterpriseSsoSessionInPostgres",
    "createEnterpriseInvitationInPostgres",
    "acceptEnterpriseInvitationInPostgres",
    "createTeacherSeatInPostgres",
    "createClassroomInPostgres",
    "createStudentInPostgres",
    "revokeEnterpriseInvitationInPostgres",
    "createAccessReviewInPostgres",
    "completeAccessReviewInPostgres",
    "hardenAccessReviewReadinessInPostgres",
    "updateUserRolesInPostgres",
    "deprovisionEnterpriseUserInPostgres",
    "updateRolePermissionsInPostgres",
    "readReviewTaskQueueFromPostgres"
  ];
  const enterpriseCurriculumWriteRateLimitedFunctions = [
    "createCurriculumStandardInPostgres",
    "updateCurriculumStandardInPostgres"
  ];
  const enterpriseRiskRemediationWriteRateLimitedFunctions = [
    "createRiskRemediationPlanInPostgres"
  ];
  const enterpriseTemplateWriteRateLimitedFunctions = [
    "publishTemplateFromApprovalInPostgres",
    "updateTemplateGovernanceInPostgres",
    "recordTemplateUseInPostgres",
    "createTemplateAssignmentInPostgres",
    "createTemplateVersionInPostgres",
    "rollbackTemplateVersionInPostgres"
  ];
  const enterpriseAssignmentWriteRateLimitedFunctions = [
    "createAssignmentInPostgres",
    "upsertAssignmentRubricInPostgres",
    "updateAssignmentDeliveryInPostgres",
    "createAssignmentSubmissionInPostgres",
    "reviewAssignmentSubmissionInPostgres",
    "syncAssignmentToLmsInPostgres",
    "retryLmsSyncRunInPostgres",
    "hardenLmsReadinessInPostgres"
  ];
  const enterpriseIdentityAccessWriteRateLimitedFunctions = [
    "createEnterpriseInvitationInPostgres",
    "createTeacherSeatInPostgres",
    "createClassroomInPostgres",
    "createStudentInPostgres",
    "revokeEnterpriseInvitationInPostgres",
    "createAccessReviewInPostgres",
    "completeAccessReviewInPostgres",
    "hardenAccessReviewReadinessInPostgres",
    "updateUserRolesInPostgres",
    "deprovisionEnterpriseUserInPostgres",
    "updateRolePermissionsInPostgres"
  ];
  const enterpriseDataGovernanceWriteRateLimitedFunctions = [
    "createDataRetentionRunInPostgres",
    "createDataExportInPostgres",
    "createReportExportInPostgres",
    "createDataSubjectRequestInPostgres",
    "updateDataSubjectRequestStatusInPostgres",
    "hardenDataGovernanceReadinessInPostgres"
  ];
  const enterpriseApprovalWriteRateLimitedFunctions = [
    "createSessionPolicyExceptionApprovalInPostgres",
    "updateSessionPolicyExceptionStatusInPostgres",
    "createApprovalSubmissionInPostgres",
    "updateApprovalStatusInPostgres"
  ];
  const enterpriseSessionLifecycleWriteRateLimitedFunctions = [
    "revokeEnterpriseSessionInPostgres"
  ];
  const enterpriseIncidentWriteRateLimitedFunctions = [
    "createEnterpriseIncidentInPostgres",
    "updateEnterpriseIncidentInPostgres"
  ];
  const enterprisePolicyViolationWriteRateLimitedFunctions = [
    "updatePolicyViolationStatusInPostgres",
    "createPolicyViolationWorkOrdersInPostgres"
  ];
  const enterpriseLaunchWorkOrderWriteRateLimitedFunctions = [
    "updateLaunchWorkOrderInPostgres",
    "reviewLaunchWorkOrderSlaInPostgres",
    "runLaunchSlaMonitorInPostgres"
  ];
  const enterpriseLaunchApprovalWriteRateLimitedFunctions = [
    "createLaunchApprovalWorkOrdersInPostgres",
    "activateTenantLaunchInPostgres",
    "signOffTenantLaunchInPostgres",
    "applyDistrictLaunchUnitActionInPostgres"
  ];
  const enterpriseRosterOperationsWriteRateLimitedFunctions = [
    "updateRosterImportIssueStatusInPostgres",
    "upsertRosterSyncJobInPostgres",
    "runRosterSyncJobInPostgres",
    "runRosterImportInPostgres",
    "updateAdminNotificationStatusInPostgres",
    "updateImplementationChecklistItemInPostgres"
  ];
  const enterpriseIdpDirectoryWriteRateLimitedFunctions = [
    "runIdpDirectorySyncInPostgres",
    "upsertIdpDirectorySyncJobInPostgres",
    "runIdpDirectorySyncJobInPostgres",
    "runIdpDirectoryEventRetryInPostgres"
  ];
  const enterpriseTenantCustomerComplianceWriteRateLimitedFunctions = [
    "reviewTenantHealthInPostgres",
    "updateCustomerSuccessMilestoneInPostgres",
    "updateCompliancePolicyRuleInPostgres"
  ];
  const enterpriseReadinessHardeningWriteRateLimitedFunctions = [
    "hardenLaunchReadinessInPostgres",
    "hardenLaunchApprovalInPostgres",
    "hardenAdoptionReadinessInPostgres",
    "hardenRenewalReadinessInPostgres",
    "hardenPolicyReadinessInPostgres"
  ];
  const enterpriseSsoSecurityWriteRateLimitedFunctions = [
    "updateTenantSecurityPolicyInPostgres",
    "updateSsoConfigurationInPostgres",
    "hardenSsoReadinessInPostgres",
    "upsertSsoClaimMappingInPostgres",
    "evaluateSsoClaimsInPostgres"
  ];
  const enterpriseTenantAdminSettingsWriteRateLimitedFunctions = [
    "updateTenantPlanInPostgres",
    "createOrganizationUnitInPostgres",
    "updateOrganizationUnitInPostgres",
    "updateSchoolBrandingInPostgres",
    "updateWorkspaceModeInPostgres",
    "updateTenantExportPolicyInPostgres",
    "updateLaunchOperationsPolicyInPostgres"
  ];
  const enterpriseSecurityHardeningWriteRateLimitedFunctions = [
    "hardenAiSafetyReadinessInPostgres",
    "hardenIdpDirectoryReadinessInPostgres"
  ];
  const requiredWorkerFragments = [
    "function requiredWorkerSessionProof(request: Request): string",
    "async function authorizeWorkerSessionForRoute",
    "async function authorizeWorkerSessionForAnyRoute",
    "./api-worker/postgresTransaction",
    "readAiOperationsEvidenceFromPostgres",
    "submitAiGenerationJobToPostgres",
    "claimAiOutboxEventsInPostgres",
    "initializeGenerateResourceInPostgres",
    "readCurriculumCoverageFromPostgres",
    "readRiskRegisterFromPostgres",
    "readAnalyticsFromPostgres",
    "readServiceHealthSummaryFromPostgres",
    "readStudentAssignmentsFromPostgres",
    "readReviewTaskQueueFromPostgres",
    "readLaunchEvidenceFromPostgres",
    "readUsageReportFromPostgres",
    "createCurriculumStandardInPostgres",
    "updateCurriculumStandardInPostgres",
    "createRiskRemediationPlanInPostgres",
    "publishTemplateFromApprovalInPostgres",
    "createTemplateVersionInPostgres",
    "createAssignmentInPostgres",
    "syncAssignmentToLmsInPostgres",
    "createEnterpriseInvitationInPostgres",
    "updateRolePermissionsInPostgres",
    "createDataExportInPostgres",
    "createReportExportInPostgres",
    "hardenDataGovernanceReadinessInPostgres",
    "createSessionPolicyExceptionApprovalInPostgres",
    "revokeEnterpriseSessionInPostgres",
    "createApprovalSubmissionInPostgres",
    "updateApprovalStatusInPostgres",
    "createEnterpriseIncidentInPostgres",
    "updateEnterpriseIncidentInPostgres",
    "updatePolicyViolationStatusInPostgres",
    "createPolicyViolationWorkOrdersInPostgres",
    "updateLaunchWorkOrderInPostgres",
    "reviewLaunchWorkOrderSlaInPostgres",
    "runLaunchSlaMonitorInPostgres",
    "createLaunchApprovalWorkOrdersInPostgres",
    "activateTenantLaunchInPostgres",
    "signOffTenantLaunchInPostgres",
    "applyDistrictLaunchUnitActionInPostgres",
    "updateRosterImportIssueStatusInPostgres",
    "upsertRosterSyncJobInPostgres",
    "runRosterSyncJobInPostgres",
    "runRosterImportInPostgres",
    "updateAdminNotificationStatusInPostgres",
    "updateImplementationChecklistItemInPostgres",
    "runIdpDirectorySyncInPostgres",
    "upsertIdpDirectorySyncJobInPostgres",
    "runIdpDirectorySyncJobInPostgres",
    "runIdpDirectoryEventRetryInPostgres",
    "reviewTenantHealthInPostgres",
    "updateCustomerSuccessMilestoneInPostgres",
    "updateCompliancePolicyRuleInPostgres",
    "hardenLaunchReadinessInPostgres",
    "hardenLaunchApprovalInPostgres",
    "hardenAdoptionReadinessInPostgres",
    "hardenRenewalReadinessInPostgres",
    "hardenPolicyReadinessInPostgres",
    "updateTenantSecurityPolicyInPostgres",
    "updateSsoConfigurationInPostgres",
    "hardenSsoReadinessInPostgres",
    "upsertSsoClaimMappingInPostgres",
    "evaluateSsoClaimsInPostgres",
    "updateTenantPlanInPostgres",
    "createOrganizationUnitInPostgres",
    "updateOrganizationUnitInPostgres",
    "updateSchoolBrandingInPostgres",
    "updateWorkspaceModeInPostgres",
    "updateTenantExportPolicyInPostgres",
    "updateLaunchOperationsPolicyInPostgres",
    "hardenAiSafetyReadinessInPostgres",
    "hardenIdpDirectoryReadinessInPostgres",
    "await dependencies.enforceAppRateLimit({",
    "config: input.config",
    "now: input.now",
    "tenantExternalKey: input.tenantExternalKey"
  ];
  const requiredPostgresTransactionFragments = [
    "export class WorkerPostgresCommittedTransactionError extends Error",
    "export async function withWorkerPostgresTransaction<T>(input:",
    "export async function withWorkerConnectedPostgresTransaction<T>(input:",
    "await client.query(input.beginStatement ?? \"BEGIN\")",
    "await input.client.query(input.beginStatement ?? \"BEGIN\")",
    "await client.query(\"COMMIT\")",
    "await input.client.query(\"COMMIT\")",
    "await client.query(\"ROLLBACK\")",
    "await input.client.query(\"ROLLBACK\")",
    "await client.end().catch",
    "serviceName: string"
  ];
  const requiredPostgresTransactionTestFragments = [
    "Postgres transaction helper",
    "commits and closes standalone Worker PostgreSQL transactions",
    "rolls back and closes standalone Worker PostgreSQL transactions",
    "commits before rethrowing committed transaction causes",
    "runs connected-client transactions without opening or closing the client"
  ];
  const requiredTestFragments = [
    "rate-limits AI operations evidence reads before tenant evidence SQL runs",
    "rate-limits Worker AI job submission before idempotency, job, budget, or outbox writes",
    "rate-limits Worker AI outbox claim before outbox events are locked or updated",
    "rate-limits Worker generate-resource initialization before idempotency, policy, job, resource, or audit writes",
    "rejects Worker generate-resource when PostgreSQL marks the session revoked before idempotency or AI writes",
    "rejects Worker generate-resource when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rate-limits Worker analytics reads before tenant analytics SQL runs",
    "rejects Worker analytics when PostgreSQL marks the session revoked before analytics SQL runs",
    "rejects Worker analytics when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rate-limits Worker service-health reads before service health SQL runs",
    "rejects service-health when PostgreSQL marks the session revoked before service health SQL runs",
    "rejects service-health when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker continuity when PostgreSQL marks the session revoked before continuity SQL runs",
    "rejects Worker continuity when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker support SLA when PostgreSQL marks the session revoked before support SQL runs",
    "rejects Worker support SLA when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker accessibility when PostgreSQL marks the session revoked before accessibility SQL runs",
    "rejects Worker accessibility when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker progress analytics when PostgreSQL marks the session revoked before progress SQL runs",
    "rejects Worker progress analytics when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker risk register when PostgreSQL marks the session revoked before risk SQL runs",
    "rejects Worker risk register when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker implementation readiness when PostgreSQL marks the session revoked before readiness SQL runs",
    "rejects Worker implementation readiness when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rejects Worker launch evidence when PostgreSQL marks the session revoked before evidence SQL runs",
    "rejects Worker launch evidence when spoofed tenant headers conflict with the PostgreSQL session proof",
    "rate-limits Worker curriculum standard creation before duplicate, operational, or audit writes",
    "rate-limits Worker risk remediation plans before risk, notification, operational, or audit writes",
    "rate-limits Worker template publish before policy, template, or audit writes",
    "rate-limits Worker assignment creation before policy, resource, assignment, or audit writes",
    "rate-limits Worker invitation creation before staff, role, invitation, or audit writes",
    "rate-limits Worker data export creation before scope, export, or audit writes",
    "rate-limits Worker approval submissions before policy, review, or audit writes",
    "rate-limits Worker session revocation before session row locks, updates, or audit writes",
    "rate-limits Worker incident creates before owner, operational, work-order, or audit writes",
    "rate-limits Worker policy violation work-order creation before policy, work-order, snapshot, or audit writes",
    "rate-limits Worker launch work-order updates before work-order, owner, operational, or audit writes",
    "rate-limits Worker launch approval work-order creation before evidence, work-order, operational, or audit writes",
    "rate-limits Worker roster sync job upserts before roster, snapshot, operational, or audit writes",
    "rate-limits Worker IdP directory sync job upserts before job, webhook secret, operational, or audit writes",
    "rate-limits Worker compliance policy updates before policy, scope, operational, or audit writes",
    "rate-limits Worker launch readiness hardening before checklist, approval, billing, or audit writes",
    "rate-limits Worker SSO configuration updates before tenant settings or audit writes",
    "rate-limits Worker tenant plan updates before usage, plan, or audit writes",
    "rate-limits Worker AI safety hardening before evaluation, evidence, or audit writes",
    "rate-limits Worker IdP directory hardening before tenant settings, staff, operational, or audit writes",
    "req_worker_ai_ops_rate_limit",
    "req_worker_ai_job_rate_limit",
    "req_worker_ai_outbox_claim_rate_limit",
    "req_worker_generate_resource_rate_limit",
    "req_worker_analytics_rate_limit",
    "req_worker_service_health_rate_limit",
    "req_worker_curriculum_standard_rate_limit",
    "req_worker_risk_remediation_rate_limit",
    "req_worker_template_publish_rate_limit",
    "req_worker_assignment_create_rate_limit",
    "req_worker_invitation_create_rate_limit",
    "req_worker_data_export_rate_limit",
    "req_worker_approval_submission_rate_limit",
    "req_worker_session_revoke_rate_limit",
    "req_worker_incident_create_rate_limit",
    "req_worker_policy_violation_work_order_rate_limit",
    "req_worker_launch_work_order_update_rate_limit",
    "req_worker_launch_approval_work_order_rate_limit",
    "req_worker_roster_sync_job_rate_limit",
    "req_worker_idp_directory_sync_job_rate_limit",
    "req_worker_compliance_policy_rate_limit",
    "req_worker_launch_readiness_rate_limit",
    "req_worker_sso_update_rate_limit",
    "req_worker_tenant_plan_rate_limit",
    "req_worker_ai_safety_hardening_rate_limit",
    "req_worker_idp_directory_hardening_rate_limit",
    "INSERT INTO enterprise_rate_limit_counters",
    "worker_rate_limit_exceeded",
    "INSERT INTO enterprise_api_idempotency_keys",
    "UPDATE enterprise_outbox_events events",
    "INSERT INTO enterprise_outbox_events",
    "INSERT INTO enterprise_resource_templates",
    "INSERT INTO enterprise_resources",
    "INSERT INTO enterprise_assignments",
    "INSERT INTO enterprise_users",
    "INSERT INTO enterprise_user_roles",
    "INSERT INTO enterprise_invitations",
    "INSERT INTO enterprise_policy_decisions",
    "INSERT INTO enterprise_idp_directory_webhook_secrets",
    "data_export_student_for_scope",
    "INSERT INTO enterprise_audit_log",
    "record_type = 'analytics_snapshot'",
    "record_type = 'service_health_check'"
  ];
  const missingRateLimitedFunctions = [
    ...aiRateLimitedFunctions,
    ...enterpriseReadRateLimitedFunctions,
    ...enterpriseGenerateResourceWriteRateLimitedFunctions,
    ...enterpriseOperationalReadRateLimitedFunctions,
    ...enterpriseCurriculumWriteRateLimitedFunctions,
    ...enterpriseRiskRemediationWriteRateLimitedFunctions,
    ...enterpriseTemplateWriteRateLimitedFunctions,
    ...enterpriseAssignmentWriteRateLimitedFunctions,
    ...enterpriseIdentityAccessWriteRateLimitedFunctions,
    ...enterpriseDataGovernanceWriteRateLimitedFunctions,
    ...enterpriseApprovalWriteRateLimitedFunctions,
    ...enterpriseSessionLifecycleWriteRateLimitedFunctions,
    ...enterpriseIncidentWriteRateLimitedFunctions,
    ...enterprisePolicyViolationWriteRateLimitedFunctions,
    ...enterpriseLaunchWorkOrderWriteRateLimitedFunctions,
    ...enterpriseLaunchApprovalWriteRateLimitedFunctions,
    ...enterpriseRosterOperationsWriteRateLimitedFunctions,
    ...enterpriseIdpDirectoryWriteRateLimitedFunctions,
    ...enterpriseTenantCustomerComplianceWriteRateLimitedFunctions,
    ...enterpriseReadinessHardeningWriteRateLimitedFunctions,
    ...enterpriseSsoSecurityWriteRateLimitedFunctions,
    ...enterpriseTenantAdminSettingsWriteRateLimitedFunctions,
    ...enterpriseSecurityHardeningWriteRateLimitedFunctions
  ].filter((functionName) => {
    const functionSource = topLevelFunctionSource(apiWorkerSource, functionName);

    return (
      !functionSource.includes("authorizeWorkerSessionForRoute({") &&
      !functionSource.includes("authorizeWorkerSessionForAnyRoute({")
    );
  });
  const missingTransactionHelperFunctions = enterprisePostgresTransactionHelperFunctions.filter(
    (functionName) => {
      const functionSource = topLevelFunctionSource(apiWorkerSource, functionName);

      return !functionSource.includes("withWorkerPostgresTransaction({");
    }
  );
  const unsafeTransactionLifecycleFunctions = enterprisePostgresTransactionHelperFunctions.filter(
    (functionName) => {
      const functionSource = topLevelFunctionSource(apiWorkerSource, functionName);

      return (
        functionSource.includes('client.query("BEGIN")') ||
        functionSource.includes('client.query("ROLLBACK")') ||
        functionSource.includes("client.end()")
      );
    }
  );
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingPostgresTransactionFragments = requiredPostgresTransactionFragments.filter(
    (fragment) => !postgresTransactionSource.includes(fragment)
  );
  const missingPostgresTransactionTestFragments = requiredPostgresTransactionTestFragments.filter(
    (fragment) => !postgresTransactionTestSource.includes(fragment)
  );
  const missingTestFragments = requiredTestFragments.filter(
    (fragment) => !apiWorkerTestSource.includes(fragment)
  );

  if (
    missingRateLimitedFunctions.length ||
    missingTransactionHelperFunctions.length ||
    missingPostgresTransactionFragments.length ||
    missingPostgresTransactionTestFragments.length ||
    unsafeTransactionLifecycleFunctions.length ||
    missingWorkerFragments.length ||
    missingTestFragments.length
  ) {
    return failed("cloudflare-api-worker-rate-limit-route-boundary", {
      missingRateLimitedFunctions,
      missingPostgresTransactionFragments,
      missingPostgresTransactionTestFragments,
      missingTransactionHelperFunctions,
      missingTestFragments,
      missingWorkerFragments,
      unsafeTransactionLifecycleFunctions
    });
  }

  return passed("cloudflare-api-worker-rate-limit-route-boundary", {
    routeClasses: [
      "GET /api/enterprise/ai/operations-evidence",
      "POST /api/enterprise/ai/jobs",
      "POST /api/enterprise/ai/outbox-events/claim",
      "POST /api/generate-resource",
      "GET /api/enterprise/analytics",
      "GET /api/enterprise/service-health",
      "POST /api/enterprise/curriculum/standards",
      "POST /api/enterprise/risk-register/remediation-plan",
      "POST /api/enterprise/templates",
      "POST /api/enterprise/assignments",
      "POST /api/enterprise/invitations",
      "POST /api/enterprise/data-governance/exports",
      "POST /api/enterprise/approvals",
      "POST /api/enterprise/sessions/:id/revoke",
      "POST /api/enterprise/incidents",
      "POST /api/enterprise/compliance/violations/work-orders",
      "PATCH /api/enterprise/launch-work-orders/:id",
      "POST /api/enterprise/implementation/launch-approval/work-orders",
      "POST /api/enterprise/roster/sync-jobs",
      "POST /api/enterprise/security/idp-directory-sync/jobs",
      "PATCH /api/enterprise/compliance/policies/:id",
      "POST /api/enterprise/implementation/launch-readiness-hardening",
      "PATCH /api/enterprise/sso",
      "PATCH /api/enterprise/billing/plan",
      "POST /api/enterprise/security/ai-safety-hardening",
      "POST /api/enterprise/security/idp-directory-hardening",
      "AI read, model-config, media, budget, provider-credential, and outbox helpers",
      "Enterprise curriculum, risk, analytics, launch evidence, generated resources, and usage read helpers",
      "Enterprise operational, audit, readiness, queue, and lineage read helpers",
      "Enterprise curriculum standard create and update write helpers",
      "Enterprise risk remediation plan write helper",
      "Enterprise template publish, governance, use, assignment, version, and rollback write helpers",
      "Enterprise assignment creation, rubric, delivery, submission, review, LMS sync/retry, and LMS readiness write helpers",
      "Enterprise invitation, roster identity, access review, user lifecycle, and role permission write helpers",
      "Enterprise data export, report export, retention, subject request, and data-governance hardening write helpers",
      "Enterprise approval submission/status and session policy exception approval/status write helpers",
      "Enterprise session lifecycle revoke write helpers",
      "Enterprise incident create/update write helpers",
      "Enterprise policy violation status, acknowledgement, and work-order write helpers",
      "Enterprise launch work-order update, SLA review, and SLA monitor write helpers",
      "Enterprise launch approval, activation, sign-off, and district launch unit action write helpers",
      "Enterprise roster import, roster sync, admin notification, and implementation checklist write helpers",
      "Enterprise IdP directory sync, sync job, sync job run, and event retry write helpers",
      "Enterprise tenant health, customer success, and compliance policy write helpers",
      "Enterprise launch, adoption, renewal, and policy readiness hardening write helpers",
      "Enterprise SSO, SSO claims, and tenant security policy write helpers",
      "Enterprise tenant plan, organization unit, branding, workspace, export, and launch operations settings write helpers",
      "Enterprise AI safety and IdP directory readiness hardening write helpers"
    ],
    transactionHelperFunctions: enterprisePostgresTransactionHelperFunctions,
    tests: path.relative(rootDir, apiWorkerTestPath)
  });
}

function checkApiWorkerBehaviorTests(behaviorReport) {
  if (!behaviorReport?.valid) {
    return failed("cloudflare-api-worker-behavior-tests", {
      command: behaviorReport?.command,
      exitCode: behaviorReport?.exitCode,
      reportPath: behaviorReport?.reportPath,
      stderr: behaviorReport?.stderr,
      stdout: behaviorReport?.stdout,
      summary: behaviorReport?.summary
    });
  }

  return passed("cloudflare-api-worker-behavior-tests", {
    command: behaviorReport.command,
    reporterCompatibility: behaviorReport.reporterCompatibility,
    reportPath: behaviorReport.reportPath,
    summary: behaviorReport.summary,
    testCommandPaths: behaviorReport.testCommandPaths
  });
}

function truncateOutput(value, maxLength = 12000) {
  if (typeof value !== "string") {
    return "";
  }

  if (value.length <= maxLength) {
    return value;
  }

  const headLength = Math.floor(maxLength * 0.45);
  const tailLength = maxLength - headLength;

  return `${value.slice(0, headLength)}...<truncated>...\n${value.slice(-tailLength)}`;
}

function parseVitestJsonReport(stdout) {
  if (typeof stdout !== "string") return undefined;
  const normalizedStdout = stdout
    .replace(/\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "")
    .replace(/\r\n?/g, "\n");
  const jsonStart = normalizedStdout.indexOf('{"numTotalTestSuites"');
  if (jsonStart < 0) return undefined;

  try {
    return JSON.parse(normalizedStdout.slice(jsonStart).trim());
  } catch {
    return undefined;
  }
}

function extractVitestDotSummary(stdout) {
  const normalizedStdout = typeof stdout === "string"
    ? stdout
        .replace(/\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "")
        .replace(/\r\n?/g, "\n")
    : "";
  const testFilesMatch = normalizedStdout.match(
    /Test Files\s+(\d+)\s+passed\s+\((\d+)\)/
  );
  const testsMatch = normalizedStdout.match(
    /Tests\s+(\d+)\s+passed\s+\((\d+)\)/
  );
  return {
    testFilesPassed: testFilesMatch ? Number(testFilesMatch[1]) : 0,
    testFilesTotal: testFilesMatch ? Number(testFilesMatch[2]) : 0,
    testsPassed: testsMatch ? Number(testsMatch[1]) : 0,
    testsTotal: testsMatch ? Number(testsMatch[2]) : 0
  };
}

function normalizeBehaviorTestPath(fileName) {
  if (typeof fileName !== "string" || !fileName.trim()) return undefined;
  const resolved = path.resolve(fileName);
  const relative = path.relative(rootDir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  return relative;
}

function vitestFileResultsFromJson(report) {
  if (!Array.isArray(report?.testResults)) return [];

  return report.testResults.map((testFile) => {
    const assertions = Array.isArray(testFile?.assertionResults)
      ? testFile.assertionResults.map((assertion) => ({
          ancestorTitles: Array.isArray(assertion?.ancestorTitles)
            ? assertion.ancestorTitles.filter((title) => typeof title === "string")
            : [],
          fullName: typeof assertion?.fullName === "string" ? assertion.fullName : undefined,
          status: String(assertion?.status ?? "unknown").toLowerCase(),
          title: typeof assertion?.title === "string" ? assertion.title : undefined
        }))
      : [];
    return {
      assertions,
      path: normalizeBehaviorTestPath(testFile?.name),
      status: String(testFile?.status ?? "unknown").toLowerCase()
    };
  });
}

async function runCloudflareApiWorkerBehaviorTests() {
  const args = [
    "run",
    "test:unit",
    "--",
    "--run",
    ...apiWorkerBehaviorTestCommandPaths,
    "--reporter=dot",
    "--reporter=json"
  ];
  const childResult = await new Promise((resolve) => {
    const child = spawn("npm", args, {
      cwd: rootDir,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("close", (exitCode, signal) => {
      resolve({
        exitCode,
        signal,
        stderr,
        stdout
      });
    });
    child.on("error", (error) => {
      resolve({
        error: error.message,
        exitCode: 1,
        signal: undefined,
        stderr: "",
        stdout: ""
      });
    });
  });
  const vitestJsonReport = parseVitestJsonReport(childResult.stdout);
  const legacyDotSummary = extractVitestDotSummary(childResult.stdout);
  const testFileResults = vitestFileResultsFromJson(vitestJsonReport);
  const actualTestPaths = testFileResults.map((testFile) => testFile.path);
  const expectedTestPaths = new Set(apiWorkerBehaviorTestCommandPaths);
  const testsTotal = testFileResults.reduce(
    (total, testFile) => total + testFile.assertions.length,
    0
  );
  const testsPassed = testFileResults.reduce(
    (total, testFile) =>
      total + testFile.assertions.filter((assertion) => assertion.status === "passed").length,
    0
  );
  const testFilesPassed = testFileResults.filter(
    (testFile) =>
      testFile.status === "passed" &&
      testFile.assertions.length > 0 &&
      testFile.assertions.every((assertion) => assertion.status === "passed")
  ).length;
  const summary = {
    testFilesPassed,
    testFilesTotal: testFileResults.length,
    testsPassed,
    testsTotal
  };
  const valid =
    childResult.exitCode === 0 &&
    vitestJsonReport?.success === true &&
    summary.testFilesPassed === apiWorkerBehaviorTestCommandPaths.length &&
    summary.testFilesTotal === apiWorkerBehaviorTestCommandPaths.length &&
    summary.testsPassed > 0 &&
    summary.testsPassed === summary.testsTotal &&
    Number(vitestJsonReport?.numTotalTests) === summary.testsTotal &&
    Number(vitestJsonReport?.numPassedTests) === summary.testsPassed &&
    Number(vitestJsonReport?.numFailedTests ?? 0) === 0 &&
    Number(vitestJsonReport?.numPendingTests ?? 0) === 0 &&
    Number(vitestJsonReport?.numTodoTests ?? 0) === 0 &&
    legacyDotSummary.testFilesPassed === summary.testFilesPassed &&
    legacyDotSummary.testFilesTotal === summary.testFilesTotal &&
    legacyDotSummary.testsPassed === summary.testsPassed &&
    legacyDotSummary.testsTotal === summary.testsTotal &&
    actualTestPaths.every((testPath) => testPath && expectedTestPaths.has(testPath)) &&
    new Set(actualTestPaths).size === expectedTestPaths.size;
  const behaviorReport = {
    command: ["npm", ...args].join(" "),
    exitCode: childResult.exitCode,
    generatedAt: new Date().toISOString(),
    legacyDotSummary,
    reportPath: behaviorReportPath,
    reporterCompatibility: {
      additivePerFileEvidence: true,
      legacyReporter: "dot",
      structuredReporter: "json"
    },
    schema: "digentra-cloudflare-api-worker-runtime-behavior-v1",
    stderr: truncateOutput(childResult.stderr),
    stdout: truncateOutput(childResult.stdout),
    summary,
    testCommandPaths: apiWorkerBehaviorTestCommandPaths,
    testFileResults,
    testPaths: apiWorkerBehaviorTestCommandPaths.map((relativePath) =>
      path.join(rootDir, relativePath)
    ),
    valid
  };

  await fs.writeFile(behaviorReportPath, `${JSON.stringify(behaviorReport, null, 2)}\n`, "utf8");

  return behaviorReport;
}

function checkPackageScripts(packageJson) {
  const scripts = packageJson.scripts ?? {};
  const requiredScripts = [
    "dev:cloudflare-api",
    "deploy:cloudflare-api:dry-run",
    "verify:cloudflare-api-worker"
  ];
  const missingScripts = requiredScripts.filter((script) => !scripts[script]);
  const requiredDeps = ["hono", "pg"];
  const missingDeps = requiredDeps.filter((dep) => !packageJson.dependencies?.[dep]);
  const dryRunScript = scripts["deploy:cloudflare-api:dry-run"] ?? "";
  const dryRunScriptTokens = [
    "CLOUDFLARE_ENV=production",
    "wrangler versions upload",
    "--config wrangler.api.jsonc",
    "--env production",
    "--name digentra-classroom-api-production",
    "--dry-run",
    "--outdir work/cloudflare-api-worker-dry-run"
  ];
  const missingDryRunTokens = dryRunScriptTokens.filter((token) => !dryRunScript.includes(token));

  if (
    missingScripts.length ||
    missingDeps.length ||
    missingDryRunTokens.length ||
    !packageJson.devDependencies?.wrangler
  ) {
    return failed("cloudflare-api-package-scripts", {
      dryRunScript,
      missingDeps,
      missingDryRunTokens,
      missingScripts,
      wranglerConfigured: Boolean(packageJson.devDependencies?.wrangler)
    });
  }

  return passed("cloudflare-api-package-scripts");
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    wranglerSource,
    apiWorkerSource,
    enterpriseApiContractSource,
    apiWorkerQueueSource,
    apiWorkerAiConfigReadRoutesSource,
    apiWorkerAiConfigWriteRoutesSource,
    apiWorkerAiGovernanceReadRoutesSource,
    apiWorkerAiJobSubmissionWriteRoutesSource,
    apiWorkerAiSafetyHardeningWriteRoutesSource,
    apiWorkerAiJobsReadRoutesSource,
    apiWorkerAiMediaReadRoutesSource,
    apiWorkerAiMediaWriteRoutesSource,
    apiWorkerAiOperationsReadRoutesSource,
    apiWorkerAiOutboxReadRoutesSource,
    apiWorkerAiOutboxClaimWriteRoutesSource,
    apiWorkerAiOutboxDispatchResultWriteRoutesSource,
    apiWorkerAiOutboxDispatchWriteRoutesSource,
    apiWorkerAiOutboxRetryWriteRoutesSource,
    apiWorkerAiOutboxWriteModelSource,
    apiWorkerAiJobSubmissionWriteModelSource,
    apiWorkerFalWebhookWriteModelSource,
    apiWorkerGenerateResourceWriteModelSource,
    apiWorkerAiMediaLifecycleWriteModelSource,
    apiWorkerAiMediaLifecyclePrimitivesSource,
    apiWorkerAiMediaLifecyclePrimitivesTestSource,
    apiWorkerAiSafetyHardeningPrimitivesSource,
    apiWorkerAiSafetyHardeningPrimitivesTestSource,
    apiWorkerAiProviderConfigWriteModelSource,
    apiWorkerAiSafetyHardeningWriteModelSource,
    apiWorkerSsoSessionWriteModelSource,
    apiWorkerInvitationWriteModelSource,
    apiWorkerRosterIdentityWriteModelSource,
    apiWorkerAccessReviewWriteModelSource,
    apiWorkerUserAccessControlWriteModelSource,
    apiWorkerSessionPolicyExceptionWriteModelSource,
    apiWorkerSessionPolicyExceptionPrimitivesSource,
    apiWorkerSessionPolicyExceptionPrimitivesTestSource,
    apiWorkerSsoGovernanceWriteModelSource,
    apiWorkerTemplateWriteModelSource,
    apiWorkerAssignmentWriteModelSource,
    apiWorkerSubmissionWriteModelSource,
    apiWorkerLmsSyncWriteModelSource,
    apiWorkerLmsSyncRetryPrimitivesSource,
    apiWorkerLmsSyncRetryPrimitivesTestSource,
    apiWorkerApprovalsWriteModelSource,
    apiWorkerCurriculumWriteModelSource,
    apiWorkerRosterOperationsWriteModelSource,
    apiWorkerRosterImportIssuePrimitivesSource,
    apiWorkerRosterImportIssuePrimitivesTestSource,
    apiWorkerImplementationChecklistPrimitivesSource,
    apiWorkerImplementationChecklistPrimitivesTestSource,
    apiWorkerAdminNotificationPrimitivesSource,
    apiWorkerAdminNotificationPrimitivesTestSource,
    apiWorkerDataSubjectRequestPrimitivesSource,
    apiWorkerDataSubjectRequestPrimitivesTestSource,
    apiWorkerDataGovernanceHardeningPrimitivesSource,
    apiWorkerDataGovernanceHardeningPrimitivesTestSource,
    apiWorkerDataRetentionPrimitivesSource,
    apiWorkerDataRetentionPrimitivesTestSource,
    apiWorkerIdpDirectoryEventPrimitivesSource,
    apiWorkerIdpDirectoryEventPrimitivesTestSource,
    apiWorkerWorkspaceModePrimitivesSource,
    apiWorkerWorkspaceModePrimitivesTestSource,
    apiWorkerLaunchInputPrimitivesSource,
    apiWorkerLaunchInputPrimitivesTestSource,
    apiWorkerLaunchApprovalWorkOrdersPrimitivesSource,
    apiWorkerLaunchApprovalWorkOrdersPrimitivesTestSource,
    apiWorkerTenantLaunchActivationPrimitivesSource,
    apiWorkerTenantLaunchActivationPrimitivesTestSource,
    apiWorkerTenantLaunchSignOffPrimitivesSource,
    apiWorkerTenantLaunchSignOffPrimitivesTestSource,
    apiWorkerIdpDirectoryWriteModelSource,
    apiWorkerDataGovernanceWriteModelSource,
    apiWorkerTenantSettingsWriteModelSource,
    apiWorkerLaunchWorkOrderWriteModelSource,
    apiWorkerCustomerComplianceWriteModelSource,
    apiWorkerCustomerComplianceWriteModelTestSource,
    apiWorkerIncidentWriteModelSource,
    apiWorkerIncidentWriteModelTestSource,
    apiWorkerRiskRemediationWriteModelSource,
    apiWorkerRiskRemediationWriteModelTestSource,
    apiWorkerLaunchReadinessWriteModelSource,
    apiWorkerLaunchReadinessWriteModelTestSource,
    apiWorkerFalWebhookWriteRoutesSource,
    apiWorkerClerkWebhookWriteRoutesSource,
    apiWorkerClerkWebhookWriteModelSource,
    apiWorkerInvitationAcceptWriteRoutesSource,
    apiWorkerInvitationCreateWriteRoutesSource,
    apiWorkerInvitationRevokeWriteRoutesSource,
    apiWorkerLmsReadinessHardeningWriteRoutesSource,
    apiWorkerLmsSyncRetryWriteRoutesSource,
    apiWorkerTeacherSeatWriteRoutesSource,
    apiWorkerClassroomCreateWriteRoutesSource,
    apiWorkerStudentCreateWriteRoutesSource,
    apiWorkerAssignmentCreateWriteRoutesSource,
    apiWorkerAssignmentDeliveryWriteRoutesSource,
    apiWorkerAssignmentLmsSyncWriteRoutesSource,
    apiWorkerAssignmentSubmissionWriteRoutesSource,
    apiWorkerAssignmentSubmissionReviewWriteRoutesSource,
    apiWorkerAccessControlWriteRoutesSource,
    apiWorkerAccessReviewCreationWriteRoutesSource,
    apiWorkerAccessReviewCompletionWriteRoutesSource,
    apiWorkerAccessReviewHardeningWriteRoutesSource,
    apiWorkerAnalyticsRoutesSource,
    apiWorkerBrandingWriteRoutesSource,
    apiWorkerAdminNotificationWriteRoutesSource,
    apiWorkerRosterImportWriteRoutesSource,
    apiWorkerRosterImportIssueWriteRoutesSource,
    apiWorkerRosterSyncJobRunWriteRoutesSource,
    apiWorkerRosterSyncJobWriteRoutesSource,
    apiWorkerPolicyViolationStatusWriteRoutesSource,
    apiWorkerPolicyViolationAcknowledgeWriteRoutesSource,
    apiWorkerPolicyViolationWorkOrderWriteRoutesSource,
    apiWorkerPolicyReadinessHardeningWriteRoutesSource,
    apiWorkerCompliancePolicyWriteRoutesSource,
    apiWorkerTenantHealthReviewWriteRoutesSource,
    apiWorkerCustomerSuccessMilestoneWriteRoutesSource,
    apiWorkerDataExportCreateWriteRoutesSource,
    apiWorkerDataGovernanceHardeningWriteRoutesSource,
    apiWorkerDataRetentionRunWriteRoutesSource,
    apiWorkerDataSubjectRequestCreateWriteRoutesSource,
    apiWorkerDataSubjectRequestStatusWriteRoutesSource,
    apiWorkerDemoSessionWriteRoutesSource,
    apiWorkerDemoSessionPrimitivesSource,
    apiWorkerDemoSessionPrimitivesTestSource,
    apiWorkerTemplateAssignmentWriteRoutesSource,
    apiWorkerTemplateGovernanceWriteRoutesSource,
    apiWorkerTemplatePublishWriteRoutesSource,
    apiWorkerTemplateRollbackWriteRoutesSource,
    apiWorkerTemplateUseWriteRoutesSource,
    apiWorkerTemplateVersionWriteRoutesSource,
    apiWorkerUserDeprovisionWriteRoutesSource,
    apiWorkerWorkspaceModeWriteRoutesSource,
    apiWorkerApprovalsWriteRoutesSource,
    apiWorkerAssignmentRubricWriteRoutesSource,
    apiWorkerCurriculumStandardWriteRoutesSource,
    apiWorkerDistrictLaunchReadRoutesSource,
    apiWorkerDistrictLaunchUnitActionWriteRoutesSource,
    apiWorkerDistrictLaunchUnitActionWriteModelSource,
    apiWorkerAuditReadRoutesSource,
    apiWorkerHealthRoutesSource,
    apiWorkerImplementationChecklistWriteRoutesSource,
    apiWorkerImplementationReadRoutesSource,
    apiWorkerIncidentReviewReadRoutesSource,
    apiWorkerIncidentCreateWriteRoutesSource,
    apiWorkerIncidentUpdateWriteRoutesSource,
    apiWorkerInstructionalReadRoutesSource,
    apiWorkerGenerateResourceWriteRoutesSource,
    apiWorkerIdpDirectorySyncWriteRoutesSource,
    apiWorkerIdpDirectorySyncJobWriteRoutesSource,
    apiWorkerIdpDirectoryWebhookWriteRoutesSource,
    apiWorkerIdpDirectorySyncJobRunWriteRoutesSource,
    apiWorkerIdpDirectoryEventRetryWriteRoutesSource,
    apiWorkerIdpDirectoryHardeningWriteRoutesSource,
    apiWorkerAdoptionReadinessHardeningWriteRoutesSource,
    apiWorkerRenewalReadinessHardeningWriteRoutesSource,
    apiWorkerLaunchReadinessHardeningWriteRoutesSource,
    apiWorkerLaunchApprovalHardeningWriteRoutesSource,
    apiWorkerLaunchApprovalWorkOrderWriteRoutesSource,
    apiWorkerTenantLaunchActivationWriteRoutesSource,
    apiWorkerTenantLaunchSignOffWriteRoutesSource,
    apiWorkerLaunchWorkOrderUpdateWriteRoutesSource,
    apiWorkerLaunchWorkOrderSlaMonitorWriteRoutesSource,
    apiWorkerLaunchWorkOrderSlaReviewWriteRoutesSource,
    apiWorkerLaunchOperationsPolicyWriteRoutesSource,
    apiWorkerOperationalReadRoutesSource,
    apiWorkerOrganizationUnitCreateWriteRoutesSource,
    apiWorkerOrganizationUnitUpdateWriteRoutesSource,
    apiWorkerQueueReadRoutesSource,
    apiWorkerReportReadRoutesSource,
    apiWorkerReportExportCreateWriteRoutesSource,
    apiWorkerRiskRegisterRoutesSource,
    apiWorkerRiskRemediationPlanWriteRoutesSource,
    apiWorkerSecurityReadinessRoutesSource,
    apiWorkerSessionPolicyExceptionApprovalWriteRoutesSource,
    apiWorkerSessionPolicyExceptionStatusWriteRoutesSource,
    apiWorkerSessionRevokeWriteRoutesSource,
    apiWorkerSsoClaimMappingWriteRoutesSource,
    apiWorkerSsoClaimsEvaluationWriteRoutesSource,
    apiWorkerSsoConfigurationWriteRoutesSource,
    apiWorkerSsoHardeningWriteRoutesSource,
    apiWorkerSsoSessionWriteRoutesSource,
    apiWorkerTenantExportPolicyWriteRoutesSource,
    apiWorkerTenantPlanWriteRoutesSource,
    apiWorkerTenantSecurityPolicyWriteRoutesSource,
    apiWorkerSnapshotRoutesSource,
    apiWorkerPostgresTransactionSource,
    apiWorkerPostgresTransactionTestSource,
    apiWorkerRequestPrimitivesSource,
    apiWorkerRequestPrimitivesTestSource,
    apiWorkerEmptyJsonObjectPrimitivesSource,
    apiWorkerEmptyJsonObjectPrimitivesTestSource,
    apiWorkerConfigPrimitivesSource,
    apiWorkerConfigPrimitivesTestSource,
    apiWorkerRuntimeGuardsSource,
    apiWorkerRuntimeGuardsTestSource,
    apiWorkerWorkerErrorsSource,
    apiWorkerWorkerErrorsTestSource,
    apiWorkerQueryPrimitivesSource,
    apiWorkerQueryPrimitivesTestSource,
    apiWorkerUsageReportQueryPrimitivesSource,
    apiWorkerUsageReportQueryPrimitivesTestSource,
    apiWorkerAppRateLimitSource,
    apiWorkerAppRateLimitTestSource,
    apiWorkerWorkerConfigSource,
    apiWorkerWorkerConfigTestSource,
    apiWorkerResponsePrimitivesSource,
    apiWorkerResponsePrimitivesTestSource,
    apiWorkerCryptoPrimitivesSource,
    apiWorkerCryptoPrimitivesTestSource,
    apiWorkerSecretPrimitivesSource,
    apiWorkerSecretPrimitivesTestSource,
    apiWorkerSessionPrimitivesSource,
    apiWorkerSessionPrimitivesTestSource,
    apiWorkerSsoJwtPrimitivesSource,
    apiWorkerSsoJwtPrimitivesTestSource,
    apiWorkerWebhookPrimitivesSource,
    apiWorkerWebhookPrimitivesTestSource,
    apiWorkerWebhookEventPrimitivesSource,
    apiWorkerWebhookEventPrimitivesTestSource,
    apiWorkerMediaAssetAccessSource,
    apiWorkerMediaAssetAccessTestSource,
    apiWorkerMediaAssetPrimitivesSource,
    apiWorkerMediaAssetPrimitivesTestSource,
    apiWorkerAiOutboxEventPrimitivesSource,
    apiWorkerAiOutboxEventPrimitivesTestSource,
    apiWorkerInvitationAcceptPrimitivesSource,
    apiWorkerInvitationAcceptPrimitivesTestSource,
    apiWorkerAiProviderCredentialPrimitivesSource,
    apiWorkerAiProviderCredentialPrimitivesTestSource,
    apiWorkerAiBudgetPrimitivesSource,
    apiWorkerAiBudgetPrimitivesTestSource,
    apiWorkerAiModelConfigPrimitivesSource,
    apiWorkerAiModelConfigPrimitivesTestSource,
    apiWorkerAiJobPrimitivesSource,
    apiWorkerAiJobPrimitivesTestSource,
    apiWorkerAiOperationsEvidencePrimitivesSource,
    apiWorkerAiOperationsEvidencePrimitivesTestSource,
    apiWorkerAiProviderObservabilityPrimitivesSource,
    apiWorkerAiProviderObservabilityPrimitivesTestSource,
    apiWorkerApprovalSubmissionPrimitivesSource,
    apiWorkerApprovalSubmissionPrimitivesTestSource,
    apiWorkerApprovalStatusPrimitivesSource,
    apiWorkerApprovalStatusPrimitivesTestSource,
    apiWorkerAssignmentRubricPrimitivesSource,
    apiWorkerAssignmentRubricPrimitivesTestSource,
    apiWorkerAssignmentDeliveryPrimitivesSource,
    apiWorkerAssignmentDeliveryPrimitivesTestSource,
    apiWorkerAssignmentLmsSyncPrimitivesSource,
    apiWorkerAssignmentLmsSyncPrimitivesTestSource,
    apiWorkerLmsReadinessPrimitivesSource,
    apiWorkerLmsReadinessPrimitivesTestSource,
    apiWorkerPolicyViolationStatusPrimitivesSource,
    apiWorkerPolicyViolationStatusPrimitivesTestSource,
    apiWorkerPolicyViolationWorkOrderPrimitivesSource,
    apiWorkerPolicyViolationWorkOrderPrimitivesTestSource,
    apiWorkerUserDeprovisionPrimitivesSource,
    apiWorkerUserDeprovisionPrimitivesTestSource,
    apiWorkerLaunchSlaMonitorPrimitivesSource,
    apiWorkerLaunchSlaMonitorPrimitivesTestSource,
    apiWorkerLaunchReadinessHardeningPrimitivesSource,
    apiWorkerLaunchReadinessHardeningPrimitivesTestSource,
    apiWorkerAccessReviewCreationPrimitivesSource,
    apiWorkerAccessReviewCreationPrimitivesTestSource,
    apiWorkerAccessReviewHardeningPrimitivesSource,
    apiWorkerAccessReviewHardeningPrimitivesTestSource,
    apiWorkerAccessReviewCompletionPrimitivesSource,
    apiWorkerAccessReviewCompletionPrimitivesTestSource,
    apiWorkerUserRolesPrimitivesSource,
    apiWorkerUserRolesPrimitivesTestSource,
    apiWorkerAssignmentSubmissionPrimitivesSource,
    apiWorkerAssignmentSubmissionPrimitivesTestSource,
    apiWorkerAssignmentSubmissionReviewPrimitivesSource,
    apiWorkerAssignmentSubmissionReviewPrimitivesTestSource,
    apiWorkerTemplateAssignmentPrimitivesSource,
    apiWorkerTemplateAssignmentPrimitivesTestSource,
    apiWorkerTemplateUsePrimitivesSource,
    apiWorkerTemplateUsePrimitivesTestSource,
    apiWorkerTemplateVersionPrimitivesSource,
    apiWorkerTemplateVersionPrimitivesTestSource,
    apiWorkerFalWebhookPayloadPrimitivesSource,
    apiWorkerFalWebhookPayloadPrimitivesTestSource,
    apiWorkerGenerateResourcePrimitivesSource,
    apiWorkerGenerateResourcePrimitivesTestSource,
    apiWorkerSnapshotReadModelSource,
    apiWorkerOperationalSummaryReadModelSource,
    apiWorkerOperationalSummaryReadModelTestSource,
    apiWorkerAuditReadModelSource,
    apiWorkerAuditReadModelTestSource,
    apiWorkerTrustReadinessReadModelSource,
    apiWorkerTrustReadinessReadModelTestSource,
    apiWorkerQueueReadModelSource,
    apiWorkerQueueReadModelTestSource,
    apiWorkerAiGovernanceReadModelSource,
    apiWorkerAiGovernanceReadModelTestSource,
    apiWorkerAiJobsMediaReadModelSource,
    apiWorkerAiJobsMediaReadModelTestSource,
    apiWorkerLaunchAnalyticsReadModelSource,
    apiWorkerLaunchAnalyticsReadModelTestSource,
    apiWorkerInstructionalReadModelSource,
    apiWorkerInstructionalReadModelTestSource,
    apiWorkerReportReadModelSource,
    apiWorkerReportReadModelTestSource,
    apiWorkerSessionAuthoritySource,
    apiWorkerSessionAuthorityTestSource,
    apiWorkerIdempotencySource,
    apiWorkerIdempotencyTestSource,
    apiWorkerOutboxEnqueueSource,
    apiWorkerOutboxEnqueueTestSource,
    apiWorkerTestSource,
    apiWorkerQueueTestSource,
    packageJsonSource
  ] =
    await Promise.all([
      fs.readFile(wranglerApiConfigPath, "utf8"),
      fs.readFile(apiWorkerPath, "utf8"),
      fs.readFile(enterpriseApiContractPath, "utf8"),
      fs.readFile(apiWorkerQueuePath, "utf8"),
      fs.readFile(apiWorkerAiConfigReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiConfigWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiGovernanceReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiJobSubmissionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiSafetyHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiJobsReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiMediaReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiMediaWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOperationsReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxClaimWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxDispatchResultWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxDispatchWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxRetryWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAiJobSubmissionWriteModelPath, "utf8"),
      fs.readFile(apiWorkerFalWebhookWriteModelPath, "utf8"),
      fs.readFile(apiWorkerGenerateResourceWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAiMediaLifecycleWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAiMediaLifecyclePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiMediaLifecyclePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiSafetyHardeningPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiSafetyHardeningPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiProviderConfigWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAiSafetyHardeningWriteModelPath, "utf8"),
      fs.readFile(apiWorkerSsoSessionWriteModelPath, "utf8"),
      fs.readFile(apiWorkerInvitationWriteModelPath, "utf8"),
      fs.readFile(apiWorkerRosterIdentityWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewWriteModelPath, "utf8"),
      fs.readFile(apiWorkerUserAccessControlWriteModelPath, "utf8"),
      fs.readFile(apiWorkerSessionPolicyExceptionWriteModelPath, "utf8"),
      fs.readFile(apiWorkerSessionPolicyExceptionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerSessionPolicyExceptionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerSsoGovernanceWriteModelPath, "utf8"),
      fs.readFile(apiWorkerTemplateWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAssignmentWriteModelPath, "utf8"),
      fs.readFile(apiWorkerSubmissionWriteModelPath, "utf8"),
      fs.readFile(apiWorkerLmsSyncWriteModelPath, "utf8"),
      fs.readFile(apiWorkerLmsSyncRetryPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLmsSyncRetryPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerApprovalsWriteModelPath, "utf8"),
      fs.readFile(apiWorkerCurriculumWriteModelPath, "utf8"),
      fs.readFile(apiWorkerRosterOperationsWriteModelPath, "utf8"),
      fs.readFile(apiWorkerRosterImportIssuePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerRosterImportIssuePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerImplementationChecklistPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerImplementationChecklistPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAdminNotificationPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAdminNotificationPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerDataSubjectRequestPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerDataSubjectRequestPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerDataGovernanceHardeningPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerDataGovernanceHardeningPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerDataRetentionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerDataRetentionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryEventPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryEventPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerWorkspaceModePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerWorkspaceModePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchInputPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLaunchInputPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchApprovalWorkOrdersPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLaunchApprovalWorkOrdersPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchActivationPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchActivationPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchSignOffPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchSignOffPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryWriteModelPath, "utf8"),
      fs.readFile(apiWorkerDataGovernanceWriteModelPath, "utf8"),
      fs.readFile(apiWorkerTenantSettingsWriteModelPath, "utf8"),
      fs.readFile(apiWorkerLaunchWorkOrderWriteModelPath, "utf8"),
      fs.readFile(apiWorkerCustomerComplianceWriteModelPath, "utf8"),
      fs.readFile(apiWorkerCustomerComplianceWriteModelTestPath, "utf8"),
      fs.readFile(apiWorkerIncidentWriteModelPath, "utf8"),
      fs.readFile(apiWorkerIncidentWriteModelTestPath, "utf8"),
      fs.readFile(apiWorkerRiskRemediationWriteModelPath, "utf8"),
      fs.readFile(apiWorkerRiskRemediationWriteModelTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchReadinessWriteModelPath, "utf8"),
      fs.readFile(apiWorkerLaunchReadinessWriteModelTestPath, "utf8"),
      fs.readFile(apiWorkerFalWebhookWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerClerkWebhookWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerClerkWebhookWriteModelPath, "utf8"),
      fs.readFile(apiWorkerInvitationAcceptWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerInvitationCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerInvitationRevokeWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLmsReadinessHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLmsSyncRetryWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTeacherSeatWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerClassroomCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerStudentCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentDeliveryWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentLmsSyncWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionReviewWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAccessControlWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCreationWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCompletionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAnalyticsRoutesPath, "utf8"),
      fs.readFile(apiWorkerBrandingWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAdminNotificationWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRosterImportWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRosterImportIssueWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRosterSyncJobRunWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRosterSyncJobWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationStatusWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationAcknowledgeWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationWorkOrderWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerPolicyReadinessHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerCompliancePolicyWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantHealthReviewWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerCustomerSuccessMilestoneWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDataExportCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDataGovernanceHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDataRetentionRunWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDataSubjectRequestCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDataSubjectRequestStatusWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDemoSessionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDemoSessionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerDemoSessionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTemplateAssignmentWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTemplateGovernanceWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTemplatePublishWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTemplateRollbackWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTemplateUseWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTemplateVersionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerUserDeprovisionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerWorkspaceModeWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerApprovalsWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentRubricWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerCurriculumStandardWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDistrictLaunchReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerDistrictLaunchUnitActionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerDistrictLaunchUnitActionWriteModelPath, "utf8"),
      fs.readFile(apiWorkerAuditReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerHealthRoutesPath, "utf8"),
      fs.readFile(apiWorkerImplementationChecklistWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerImplementationReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerIncidentReviewReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerIncidentCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIncidentUpdateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerInstructionalReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerGenerateResourceWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectorySyncWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectorySyncJobWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryWebhookWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectorySyncJobRunWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryEventRetryWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerIdpDirectoryHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerAdoptionReadinessHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRenewalReadinessHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchReadinessHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchApprovalHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchApprovalWorkOrderWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchActivationWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantLaunchSignOffWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchWorkOrderUpdateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchWorkOrderSlaMonitorWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchWorkOrderSlaReviewWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerLaunchOperationsPolicyWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerOperationalReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerOrganizationUnitCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerOrganizationUnitUpdateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerQueueReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerReportReadRoutesPath, "utf8"),
      fs.readFile(apiWorkerReportExportCreateWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerRiskRegisterRoutesPath, "utf8"),
      fs.readFile(apiWorkerRiskRemediationPlanWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSecurityReadinessRoutesPath, "utf8"),
      fs.readFile(apiWorkerSessionPolicyExceptionApprovalWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSessionPolicyExceptionStatusWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSessionRevokeWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSsoClaimMappingWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSsoClaimsEvaluationWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSsoConfigurationWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSsoHardeningWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSsoSessionWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantExportPolicyWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantPlanWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerTenantSecurityPolicyWriteRoutesPath, "utf8"),
      fs.readFile(apiWorkerSnapshotRoutesPath, "utf8"),
      fs.readFile(apiWorkerPostgresTransactionPath, "utf8"),
      fs.readFile(apiWorkerPostgresTransactionTestPath, "utf8"),
      fs.readFile(apiWorkerRequestPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerRequestPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerEmptyJsonObjectPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerEmptyJsonObjectPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerConfigPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerConfigPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerRuntimeGuardsPath, "utf8"),
      fs.readFile(apiWorkerRuntimeGuardsTestPath, "utf8"),
      fs.readFile(apiWorkerWorkerErrorsPath, "utf8"),
      fs.readFile(apiWorkerWorkerErrorsTestPath, "utf8"),
      fs.readFile(apiWorkerQueryPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerQueryPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerUsageReportQueryPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerUsageReportQueryPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAppRateLimitPath, "utf8"),
      fs.readFile(apiWorkerAppRateLimitTestPath, "utf8"),
      fs.readFile(apiWorkerWorkerConfigPath, "utf8"),
      fs.readFile(apiWorkerWorkerConfigTestPath, "utf8"),
      fs.readFile(apiWorkerResponsePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerResponsePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerCryptoPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerCryptoPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerSecretPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerSecretPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerSessionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerSessionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerSsoJwtPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerSsoJwtPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerWebhookPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerWebhookPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerWebhookEventPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerWebhookEventPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerMediaAssetAccessPath, "utf8"),
      fs.readFile(apiWorkerMediaAssetAccessTestPath, "utf8"),
      fs.readFile(apiWorkerMediaAssetPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerMediaAssetPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxEventPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiOutboxEventPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerInvitationAcceptPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerInvitationAcceptPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiProviderCredentialPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiProviderCredentialPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiBudgetPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiBudgetPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiModelConfigPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiModelConfigPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiJobPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiJobPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiOperationsEvidencePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiOperationsEvidencePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAiProviderObservabilityPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAiProviderObservabilityPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerApprovalSubmissionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerApprovalSubmissionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerApprovalStatusPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerApprovalStatusPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAssignmentRubricPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentRubricPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAssignmentDeliveryPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentDeliveryPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAssignmentLmsSyncPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentLmsSyncPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerLmsReadinessPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLmsReadinessPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationStatusPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationStatusPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationWorkOrderPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerPolicyViolationWorkOrderPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerUserDeprovisionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerUserDeprovisionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchSlaMonitorPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLaunchSlaMonitorPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchReadinessHardeningPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerLaunchReadinessHardeningPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCreationPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCreationPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewHardeningPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewHardeningPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCompletionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAccessReviewCompletionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerUserRolesPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerUserRolesPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionReviewPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerAssignmentSubmissionReviewPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTemplateAssignmentPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerTemplateAssignmentPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTemplateUsePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerTemplateUsePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerTemplateVersionPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerTemplateVersionPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerFalWebhookPayloadPrimitivesPath, "utf8"),
      fs.readFile(apiWorkerFalWebhookPayloadPrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerGenerateResourcePrimitivesPath, "utf8"),
      fs.readFile(apiWorkerGenerateResourcePrimitivesTestPath, "utf8"),
      fs.readFile(apiWorkerSnapshotReadModelPath, "utf8"),
      fs.readFile(apiWorkerOperationalSummaryReadModelPath, "utf8"),
      fs.readFile(apiWorkerOperationalSummaryReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerAuditReadModelPath, "utf8"),
      fs.readFile(apiWorkerAuditReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerTrustReadinessReadModelPath, "utf8"),
      fs.readFile(apiWorkerTrustReadinessReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerQueueReadModelPath, "utf8"),
      fs.readFile(apiWorkerQueueReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerAiGovernanceReadModelPath, "utf8"),
      fs.readFile(apiWorkerAiGovernanceReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerAiJobsMediaReadModelPath, "utf8"),
      fs.readFile(apiWorkerAiJobsMediaReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerLaunchAnalyticsReadModelPath, "utf8"),
      fs.readFile(apiWorkerLaunchAnalyticsReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerInstructionalReadModelPath, "utf8"),
      fs.readFile(apiWorkerInstructionalReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerReportReadModelPath, "utf8"),
      fs.readFile(apiWorkerReportReadModelTestPath, "utf8"),
      fs.readFile(apiWorkerSessionAuthorityPath, "utf8"),
      fs.readFile(apiWorkerSessionAuthorityTestPath, "utf8"),
      fs.readFile(apiWorkerIdempotencyPath, "utf8"),
      fs.readFile(apiWorkerIdempotencyTestPath, "utf8"),
      fs.readFile(apiWorkerOutboxEnqueuePath, "utf8"),
      fs.readFile(apiWorkerOutboxEnqueueTestPath, "utf8"),
      fs.readFile(apiWorkerTestPath, "utf8"),
      fs.readFile(apiWorkerQueueTestPath, "utf8"),
      fs.readFile(packageJsonPath, "utf8")
    ]);
  const serverApiSources = await readServerApiSources();
  const config = JSON.parse(stripJsonComments(wranglerSource));
  const packageJson = JSON.parse(packageJsonSource);
  const behaviorReport = await runCloudflareApiWorkerBehaviorTests();
  const apiWorkerRouteSource = [
    apiWorkerSource,
    apiWorkerAiConfigReadRoutesSource,
    apiWorkerAiConfigWriteRoutesSource,
    apiWorkerAiGovernanceReadRoutesSource,
    apiWorkerAiJobsMediaReadModelSource,
    apiWorkerAiJobSubmissionWriteRoutesSource,
    apiWorkerAiSafetyHardeningWriteRoutesSource,
    apiWorkerAiJobsReadRoutesSource,
    apiWorkerAiMediaReadRoutesSource,
    apiWorkerAiMediaWriteRoutesSource,
    apiWorkerAiOperationsReadRoutesSource,
    apiWorkerAiOutboxReadRoutesSource,
    apiWorkerAiOutboxClaimWriteRoutesSource,
    apiWorkerAiOutboxDispatchResultWriteRoutesSource,
    apiWorkerAiOutboxDispatchWriteRoutesSource,
    apiWorkerAiOutboxRetryWriteRoutesSource,
    apiWorkerAiOutboxWriteModelSource,
    apiWorkerAiJobSubmissionWriteModelSource,
    apiWorkerFalWebhookWriteModelSource,
    apiWorkerGenerateResourceWriteModelSource,
    apiWorkerAiMediaLifecycleWriteModelSource,
    apiWorkerAiMediaLifecyclePrimitivesSource,
    apiWorkerAiSafetyHardeningPrimitivesSource,
    apiWorkerAiProviderConfigWriteModelSource,
    apiWorkerAiSafetyHardeningWriteModelSource,
    apiWorkerSsoSessionWriteModelSource,
    apiWorkerInvitationWriteModelSource,
    apiWorkerRosterIdentityWriteModelSource,
    apiWorkerAccessReviewWriteModelSource,
    apiWorkerUserAccessControlWriteModelSource,
    apiWorkerSessionPolicyExceptionWriteModelSource,
    apiWorkerSessionPolicyExceptionPrimitivesSource,
    apiWorkerSsoGovernanceWriteModelSource,
    apiWorkerTemplateWriteModelSource,
    apiWorkerAssignmentRubricPrimitivesSource,
    apiWorkerAssignmentDeliveryPrimitivesSource,
    apiWorkerAssignmentLmsSyncPrimitivesSource,
    apiWorkerLmsReadinessPrimitivesSource,
    apiWorkerPolicyViolationStatusPrimitivesSource,
    apiWorkerPolicyViolationWorkOrderPrimitivesSource,
    apiWorkerUserDeprovisionPrimitivesSource,
    apiWorkerLaunchSlaMonitorPrimitivesSource,
    apiWorkerLaunchReadinessHardeningPrimitivesSource,
    apiWorkerAccessReviewCreationPrimitivesSource,
    apiWorkerAccessReviewHardeningPrimitivesSource,
    apiWorkerAccessReviewCompletionPrimitivesSource,
    apiWorkerUserRolesPrimitivesSource,
    apiWorkerAssignmentSubmissionPrimitivesSource,
    apiWorkerAssignmentSubmissionReviewPrimitivesSource,
    apiWorkerTemplateAssignmentPrimitivesSource,
    apiWorkerTemplateUsePrimitivesSource,
    apiWorkerTemplateVersionPrimitivesSource,
    apiWorkerAssignmentWriteModelSource,
    apiWorkerSubmissionWriteModelSource,
    apiWorkerLmsSyncWriteModelSource,
    apiWorkerLmsSyncRetryPrimitivesSource,
    apiWorkerApprovalsWriteModelSource,
    apiWorkerApprovalStatusPrimitivesSource,
    apiWorkerCurriculumWriteModelSource,
    apiWorkerRosterOperationsWriteModelSource,
    apiWorkerRosterImportIssuePrimitivesSource,
    apiWorkerImplementationChecklistPrimitivesSource,
    apiWorkerAdminNotificationPrimitivesSource,
    apiWorkerDataSubjectRequestPrimitivesSource,
    apiWorkerDataGovernanceHardeningPrimitivesSource,
    apiWorkerDataRetentionPrimitivesSource,
    apiWorkerIdpDirectoryEventPrimitivesSource,
    apiWorkerWorkspaceModePrimitivesSource,
    apiWorkerLaunchInputPrimitivesSource,
    apiWorkerLaunchApprovalWorkOrdersPrimitivesSource,
    apiWorkerTenantLaunchActivationPrimitivesSource,
    apiWorkerTenantLaunchSignOffPrimitivesSource,
    apiWorkerIdpDirectoryWriteModelSource,
    apiWorkerDataGovernanceWriteModelSource,
    apiWorkerTenantSettingsWriteModelSource,
    apiWorkerLaunchWorkOrderWriteModelSource,
    apiWorkerCustomerComplianceWriteModelSource,
    apiWorkerIncidentWriteModelSource,
    apiWorkerRiskRemediationWriteModelSource,
    apiWorkerLaunchReadinessWriteModelSource,
    apiWorkerFalWebhookWriteRoutesSource,
    apiWorkerClerkWebhookWriteRoutesSource,
    apiWorkerClerkWebhookWriteModelSource,
    apiWorkerInvitationAcceptWriteRoutesSource,
    apiWorkerInvitationCreateWriteRoutesSource,
    apiWorkerInvitationRevokeWriteRoutesSource,
    apiWorkerLmsReadinessHardeningWriteRoutesSource,
    apiWorkerLmsSyncRetryWriteRoutesSource,
    apiWorkerTeacherSeatWriteRoutesSource,
    apiWorkerClassroomCreateWriteRoutesSource,
    apiWorkerStudentCreateWriteRoutesSource,
    apiWorkerAssignmentCreateWriteRoutesSource,
    apiWorkerAssignmentDeliveryWriteRoutesSource,
    apiWorkerAssignmentLmsSyncWriteRoutesSource,
    apiWorkerAssignmentSubmissionWriteRoutesSource,
    apiWorkerAssignmentSubmissionReviewWriteRoutesSource,
    apiWorkerAccessControlWriteRoutesSource,
    apiWorkerAccessReviewCreationWriteRoutesSource,
    apiWorkerAccessReviewCompletionWriteRoutesSource,
    apiWorkerAccessReviewHardeningWriteRoutesSource,
    apiWorkerAnalyticsRoutesSource,
    apiWorkerBrandingWriteRoutesSource,
    apiWorkerAdminNotificationWriteRoutesSource,
    apiWorkerRosterImportWriteRoutesSource,
    apiWorkerRosterImportIssueWriteRoutesSource,
    apiWorkerRosterSyncJobRunWriteRoutesSource,
    apiWorkerRosterSyncJobWriteRoutesSource,
    apiWorkerPolicyViolationStatusWriteRoutesSource,
    apiWorkerPolicyViolationAcknowledgeWriteRoutesSource,
    apiWorkerPolicyViolationWorkOrderWriteRoutesSource,
    apiWorkerPolicyReadinessHardeningWriteRoutesSource,
    apiWorkerCompliancePolicyWriteRoutesSource,
    apiWorkerTenantHealthReviewWriteRoutesSource,
    apiWorkerCustomerSuccessMilestoneWriteRoutesSource,
    apiWorkerDataExportCreateWriteRoutesSource,
    apiWorkerDataGovernanceHardeningWriteRoutesSource,
    apiWorkerDataRetentionRunWriteRoutesSource,
    apiWorkerDataSubjectRequestCreateWriteRoutesSource,
    apiWorkerDataSubjectRequestStatusWriteRoutesSource,
    apiWorkerDemoSessionWriteRoutesSource,
    apiWorkerDemoSessionPrimitivesSource,
    apiWorkerTemplateAssignmentWriteRoutesSource,
    apiWorkerTemplateGovernanceWriteRoutesSource,
    apiWorkerTemplatePublishWriteRoutesSource,
    apiWorkerTemplateRollbackWriteRoutesSource,
    apiWorkerTemplateUseWriteRoutesSource,
    apiWorkerTemplateVersionWriteRoutesSource,
    apiWorkerUserDeprovisionWriteRoutesSource,
    apiWorkerWorkspaceModeWriteRoutesSource,
    apiWorkerApprovalsWriteRoutesSource,
    apiWorkerAssignmentRubricWriteRoutesSource,
    apiWorkerCurriculumStandardWriteRoutesSource,
    apiWorkerDistrictLaunchReadRoutesSource,
    apiWorkerDistrictLaunchUnitActionWriteRoutesSource,
    apiWorkerDistrictLaunchUnitActionWriteModelSource,
    apiWorkerAuditReadRoutesSource,
    apiWorkerHealthRoutesSource,
    apiWorkerImplementationChecklistWriteRoutesSource,
    apiWorkerImplementationReadRoutesSource,
    apiWorkerIncidentReviewReadRoutesSource,
    apiWorkerIncidentCreateWriteRoutesSource,
    apiWorkerIncidentUpdateWriteRoutesSource,
    apiWorkerInstructionalReadRoutesSource,
    apiWorkerGenerateResourceWriteRoutesSource,
    apiWorkerIdpDirectorySyncWriteRoutesSource,
    apiWorkerIdpDirectorySyncJobWriteRoutesSource,
    apiWorkerIdpDirectoryWebhookWriteRoutesSource,
    apiWorkerIdpDirectorySyncJobRunWriteRoutesSource,
    apiWorkerIdpDirectoryEventRetryWriteRoutesSource,
    apiWorkerIdpDirectoryHardeningWriteRoutesSource,
    apiWorkerAdoptionReadinessHardeningWriteRoutesSource,
    apiWorkerRenewalReadinessHardeningWriteRoutesSource,
    apiWorkerLaunchReadinessHardeningWriteRoutesSource,
    apiWorkerLaunchApprovalHardeningWriteRoutesSource,
    apiWorkerLaunchApprovalWorkOrderWriteRoutesSource,
    apiWorkerTenantLaunchActivationWriteRoutesSource,
    apiWorkerTenantLaunchSignOffWriteRoutesSource,
    apiWorkerLaunchWorkOrderUpdateWriteRoutesSource,
    apiWorkerLaunchWorkOrderSlaMonitorWriteRoutesSource,
    apiWorkerLaunchWorkOrderSlaReviewWriteRoutesSource,
    apiWorkerLaunchOperationsPolicyWriteRoutesSource,
    apiWorkerOperationalReadRoutesSource,
    apiWorkerOrganizationUnitCreateWriteRoutesSource,
    apiWorkerOrganizationUnitUpdateWriteRoutesSource,
    apiWorkerQueueReadRoutesSource,
    apiWorkerReportReadRoutesSource,
    apiWorkerReportExportCreateWriteRoutesSource,
    apiWorkerRiskRegisterRoutesSource,
    apiWorkerRiskRemediationPlanWriteRoutesSource,
    apiWorkerSecurityReadinessRoutesSource,
    apiWorkerSessionPolicyExceptionApprovalWriteRoutesSource,
    apiWorkerSessionPolicyExceptionStatusWriteRoutesSource,
    apiWorkerSessionRevokeWriteRoutesSource,
    apiWorkerSsoClaimMappingWriteRoutesSource,
    apiWorkerSsoClaimsEvaluationWriteRoutesSource,
    apiWorkerSsoConfigurationWriteRoutesSource,
    apiWorkerSsoHardeningWriteRoutesSource,
    apiWorkerSsoSessionWriteRoutesSource,
    apiWorkerTenantExportPolicyWriteRoutesSource,
    apiWorkerTenantPlanWriteRoutesSource,
    apiWorkerTenantSecurityPolicyWriteRoutesSource,
    apiWorkerSnapshotRoutesSource,
    apiWorkerOperationalSummaryReadModelSource,
    apiWorkerAuditReadModelSource,
    apiWorkerQueueReadModelSource,
    apiWorkerAiGovernanceReadModelSource,
    apiWorkerLaunchAnalyticsReadModelSource,
    apiWorkerInstructionalReadModelSource,
    apiWorkerReportReadModelSource,
    apiWorkerSessionAuthoritySource,
    apiWorkerIdempotencySource,
    apiWorkerOutboxEnqueueSource,
    apiWorkerEmptyJsonObjectPrimitivesSource,
    apiWorkerRuntimeGuardsSource,
    apiWorkerWorkerErrorsSource,
    apiWorkerQueryPrimitivesSource,
    apiWorkerUsageReportQueryPrimitivesSource,
    apiWorkerAppRateLimitSource,
    apiWorkerWorkerConfigSource
  ].join("\n");
  const checks = [
    checkProductionHostnameGuard(),
    checkWranglerApiConfig(config),
    checkApiWorkerSource(apiWorkerRouteSource),
    checkApiWorkerEntrypointLineBudget(apiWorkerSource),
    checkApiWorkerRouteInventory(apiWorkerRouteSource, enterpriseApiContractSource, serverApiSources),
    checkApiWorkerQueueBoundary(apiWorkerSource, apiWorkerQueueSource, apiWorkerQueueTestSource),
    checkApiWorkerClerkWebhookWriteModelBoundary(
      apiWorkerSource,
      apiWorkerClerkWebhookWriteModelSource
    ),
    checkApiWorkerAiOutboxWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAiOutboxWriteModelSource
    ),
    checkApiWorkerAiJobSubmissionWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAiJobSubmissionWriteModelSource
    ),
    checkApiWorkerRequestPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerRequestPrimitivesSource,
      apiWorkerRequestPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerEmptyJsonObjectBodyLimit(
      apiWorkerEmptyJsonObjectPrimitivesSource,
      apiWorkerTestSource
    ),
    checkApiWorkerEmptyJsonObjectPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerEmptyJsonObjectPrimitivesSource,
      apiWorkerEmptyJsonObjectPrimitivesTestSource
    ),
    checkApiWorkerConfigPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerWorkerConfigSource,
      apiWorkerConfigPrimitivesSource,
      apiWorkerConfigPrimitivesTestSource
    ),
    checkApiWorkerRuntimeGuardsBoundary(
      apiWorkerSource,
      apiWorkerRuntimeGuardsSource,
      apiWorkerRuntimeGuardsTestSource
    ),
    checkApiWorkerErrorsBoundary(
      apiWorkerSource,
      apiWorkerWorkerErrorsSource,
      apiWorkerWorkerErrorsTestSource
    ),
    checkApiWorkerQueryPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerQueryPrimitivesSource,
      apiWorkerQueryPrimitivesTestSource
    ),
    checkApiWorkerUsageReportQueryPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerUsageReportQueryPrimitivesSource,
      apiWorkerUsageReportQueryPrimitivesTestSource
    ),
    checkApiWorkerAppRateLimitBoundary(
      apiWorkerSource,
      apiWorkerAppRateLimitSource,
      apiWorkerAppRateLimitTestSource
    ),
    checkApiWorkerConfigBoundary(
      apiWorkerSource,
      apiWorkerWorkerConfigSource,
      apiWorkerWorkerConfigTestSource
    ),
    checkApiWorkerResponsePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerResponsePrimitivesSource,
      apiWorkerResponsePrimitivesTestSource
    ),
    checkApiWorkerCryptoPrimitivesBoundary(
      apiWorkerRouteSource,
      apiWorkerCryptoPrimitivesSource,
      apiWorkerCryptoPrimitivesTestSource
    ),
    checkApiWorkerSecretPrimitivesBoundary(
      apiWorkerRouteSource,
      apiWorkerSecretPrimitivesSource,
      apiWorkerSecretPrimitivesTestSource
    ),
    checkApiWorkerSessionPrimitivesBoundary(
      apiWorkerRouteSource,
      apiWorkerSsoSessionWriteModelSource,
      apiWorkerInvitationWriteModelSource,
      apiWorkerSessionPrimitivesSource,
      apiWorkerSessionPrimitivesTestSource
    ),
    checkApiWorkerSsoJwtPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerSsoJwtPrimitivesSource,
      apiWorkerSsoJwtPrimitivesTestSource
    ),
    checkApiWorkerWebhookPrimitivesBoundary(
      apiWorkerRouteSource,
      apiWorkerWebhookPrimitivesSource,
      apiWorkerWebhookPrimitivesTestSource
    ),
    checkApiWorkerWebhookEventPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerWebhookEventPrimitivesSource,
      apiWorkerWebhookEventPrimitivesTestSource,
      apiWorkerFalWebhookWriteModelSource
    ),
    checkApiWorkerMediaAssetAccessBoundary(
      apiWorkerSource,
      apiWorkerAiMediaReadRoutesSource,
      apiWorkerMediaAssetAccessSource,
      apiWorkerMediaAssetAccessTestSource
    ),
    checkApiWorkerMediaAssetPrimitivesBoundary(
      [apiWorkerSource, apiWorkerAiJobsMediaReadModelSource].join("\n"),
      apiWorkerMediaAssetPrimitivesSource,
      apiWorkerMediaAssetPrimitivesTestSource
    ),
    checkApiWorkerAiOutboxEventPrimitivesBoundary(
      [apiWorkerSource, apiWorkerAiJobsMediaReadModelSource].join("\n"),
      apiWorkerAiOutboxEventPrimitivesSource,
      apiWorkerAiOutboxEventPrimitivesTestSource
    ),
    checkApiWorkerInvitationAcceptPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerInvitationWriteModelSource,
      apiWorkerInvitationAcceptPrimitivesSource,
      apiWorkerInvitationAcceptPrimitivesTestSource
    ),
    checkApiWorkerAiProviderCredentialPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAiProviderConfigWriteModelSource,
      apiWorkerAiGovernanceReadModelSource,
      apiWorkerAiProviderCredentialPrimitivesSource,
      apiWorkerAiProviderCredentialPrimitivesTestSource
    ),
    checkApiWorkerAiBudgetPrimitivesBoundary(
      [apiWorkerSource, apiWorkerAiJobsMediaReadModelSource].join("\n"),
      apiWorkerAiBudgetPrimitivesSource,
      apiWorkerAiBudgetPrimitivesTestSource,
      apiWorkerGenerateResourceWriteModelSource
    ),
    checkApiWorkerAiModelConfigPrimitivesBoundary(
      [apiWorkerSource, apiWorkerAiJobsMediaReadModelSource].join("\n"),
      apiWorkerAiModelConfigPrimitivesSource,
      apiWorkerAiModelConfigPrimitivesTestSource
    ),
    checkApiWorkerAiJobPrimitivesBoundary(
      [apiWorkerSource, apiWorkerAiJobsMediaReadModelSource].join("\n"),
      apiWorkerAiJobPrimitivesSource,
      apiWorkerAiJobPrimitivesTestSource,
      apiWorkerAiJobSubmissionWriteModelSource
    ),
    checkApiWorkerAiOperationsEvidencePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAiGovernanceReadModelSource,
      apiWorkerAiOperationsEvidencePrimitivesSource,
      apiWorkerAiOperationsEvidencePrimitivesTestSource
    ),
    checkApiWorkerAiProviderObservabilityPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAiGovernanceReadModelSource,
      apiWorkerAiProviderObservabilityPrimitivesSource,
      apiWorkerAiProviderObservabilityPrimitivesTestSource
    ),
    checkApiWorkerApprovalSubmissionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerApprovalSubmissionPrimitivesSource,
      apiWorkerApprovalSubmissionPrimitivesTestSource
    ),
    checkApiWorkerApprovalStatusPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerApprovalStatusPrimitivesSource,
      apiWorkerApprovalStatusPrimitivesTestSource
    ),
    checkApiWorkerAssignmentRubricPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAssignmentWriteModelSource,
      apiWorkerAssignmentRubricPrimitivesSource,
      apiWorkerAssignmentRubricPrimitivesTestSource
    ),
    checkApiWorkerAssignmentDeliveryPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerSubmissionWriteModelSource,
      apiWorkerAssignmentDeliveryPrimitivesSource,
      apiWorkerAssignmentDeliveryPrimitivesTestSource,
      apiWorkerLmsReadinessPrimitivesSource
    ),
    checkApiWorkerAssignmentLmsSyncPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLmsSyncWriteModelSource,
      apiWorkerAssignmentLmsSyncPrimitivesSource,
      apiWorkerAssignmentLmsSyncPrimitivesTestSource
    ),
    checkApiWorkerLmsReadinessPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLmsSyncWriteModelSource,
      apiWorkerLmsReadinessPrimitivesSource,
      apiWorkerLmsReadinessPrimitivesTestSource
    ),
    checkApiWorkerPolicyViolationStatusPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerCustomerComplianceWriteModelSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerPolicyViolationStatusPrimitivesSource,
      apiWorkerPolicyViolationStatusPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerPolicyViolationWorkOrderPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerCustomerComplianceWriteModelSource,
      apiWorkerPolicyViolationWorkOrderPrimitivesSource,
      apiWorkerPolicyViolationWorkOrderPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerUserDeprovisionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerUserAccessControlWriteModelSource,
      apiWorkerUserDeprovisionPrimitivesSource,
      apiWorkerUserDeprovisionPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerLaunchSlaMonitorPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchWorkOrderWriteModelSource,
      apiWorkerLaunchSlaMonitorPrimitivesSource,
      apiWorkerLaunchSlaMonitorPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerLaunchReadinessHardeningPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerLaunchReadinessHardeningPrimitivesSource,
      apiWorkerLaunchReadinessHardeningPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerAccessReviewCreationPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAccessReviewWriteModelSource,
      apiWorkerAccessReviewCreationPrimitivesSource,
      apiWorkerAccessReviewCreationPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerAccessReviewHardeningCompletionNoteTypeGuard(
      apiWorkerAccessReviewHardeningPrimitivesSource,
      apiWorkerTestSource,
      behaviorReport
    ),
    checkApiWorkerAccessReviewHardeningPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAccessReviewWriteModelSource,
      apiWorkerAccessReviewHardeningPrimitivesSource,
      apiWorkerAccessReviewHardeningPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerAccessReviewCompletionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAccessReviewWriteModelSource,
      apiWorkerAccessReviewCompletionPrimitivesSource,
      apiWorkerAccessReviewCompletionPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerUserRolesPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerUserAccessControlWriteModelSource,
      apiWorkerUserRolesPrimitivesSource,
      apiWorkerUserRolesPrimitivesTestSource,
      behaviorReport
    ),
    checkApiWorkerAssignmentSubmissionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerSubmissionWriteModelSource,
      apiWorkerAssignmentSubmissionPrimitivesSource,
      apiWorkerAssignmentSubmissionPrimitivesTestSource
    ),
    checkApiWorkerAssignmentSubmissionReviewPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerSubmissionWriteModelSource,
      apiWorkerAssignmentSubmissionReviewPrimitivesSource,
      apiWorkerAssignmentSubmissionReviewPrimitivesTestSource
    ),
    checkApiWorkerTemplateAssignmentPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAssignmentWriteModelSource,
      apiWorkerTemplateAssignmentPrimitivesSource,
      apiWorkerTemplateAssignmentPrimitivesTestSource
    ),
    checkApiWorkerTemplateUsePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerTemplateWriteModelSource,
      apiWorkerTemplateUsePrimitivesSource,
      apiWorkerTemplateUsePrimitivesTestSource
    ),
    checkApiWorkerTemplateVersionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerTemplateWriteModelSource,
      apiWorkerTemplateVersionPrimitivesSource,
      apiWorkerTemplateVersionPrimitivesTestSource
    ),
    checkApiWorkerFalWebhookPayloadPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerFalWebhookPayloadPrimitivesSource,
      apiWorkerFalWebhookPayloadPrimitivesTestSource,
      apiWorkerFalWebhookWriteModelSource
    ),
    checkApiWorkerFalWebhookWriteModelBoundary(
      apiWorkerSource,
      apiWorkerFalWebhookWriteModelSource
    ),
    checkApiWorkerGenerateResourcePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerGenerateResourcePrimitivesSource,
      apiWorkerGenerateResourcePrimitivesTestSource,
      apiWorkerGenerateResourceWriteModelSource
    ),
    checkApiWorkerGenerateResourceWriteModelBoundary(
      apiWorkerSource,
      apiWorkerGenerateResourceWriteModelSource
    ),
    checkApiWorkerAiMediaLifecycleWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAiMediaLifecycleWriteModelSource
    ),
    checkApiWorkerAiMediaLifecyclePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAiMediaLifecycleWriteModelSource,
      apiWorkerAiMediaLifecyclePrimitivesSource,
      apiWorkerAiMediaLifecyclePrimitivesTestSource
    ),
    checkApiWorkerAiProviderConfigWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAiProviderConfigWriteModelSource
    ),
    checkApiWorkerAiSafetyHardeningWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAiSafetyHardeningWriteModelSource
    ),
    checkApiWorkerAiSafetyHardeningPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerAiSafetyHardeningWriteModelSource,
      apiWorkerAiSafetyHardeningPrimitivesSource,
      apiWorkerAiSafetyHardeningPrimitivesTestSource
    ),
    checkApiWorkerSsoSessionWriteModelBoundary(
      apiWorkerSource,
      apiWorkerSsoSessionWriteModelSource
    ),
    checkApiWorkerInvitationWriteModelBoundary(
      apiWorkerSource,
      apiWorkerInvitationWriteModelSource
    ),
    checkApiWorkerRosterIdentityWriteModelBoundary(
      apiWorkerSource,
      apiWorkerRosterIdentityWriteModelSource
    ),
    checkApiWorkerAccessReviewWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAccessReviewWriteModelSource
    ),
    checkApiWorkerUserAccessControlWriteModelBoundary(
      apiWorkerSource,
      apiWorkerUserAccessControlWriteModelSource
    ),
    checkApiWorkerSessionPolicyExceptionWriteModelBoundary(
      apiWorkerSource,
      apiWorkerSessionPolicyExceptionWriteModelSource
    ),
    checkApiWorkerSessionPolicyExceptionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerSessionPolicyExceptionWriteModelSource,
      apiWorkerSessionPolicyExceptionPrimitivesSource,
      apiWorkerSessionPolicyExceptionPrimitivesTestSource
    ),
    checkApiWorkerDemoSessionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerDemoSessionPrimitivesSource,
      apiWorkerDemoSessionPrimitivesTestSource
    ),
    checkApiWorkerSsoGovernanceWriteModelBoundary(
      apiWorkerSource,
      apiWorkerSsoGovernanceWriteModelSource
    ),
    checkApiWorkerTemplateWriteModelBoundary(
      apiWorkerSource,
      apiWorkerTemplateWriteModelSource
    ),
    checkApiWorkerAssignmentWriteModelBoundary(
      apiWorkerSource,
      apiWorkerAssignmentWriteModelSource
    ),
    checkApiWorkerSubmissionWriteModelBoundary(
      apiWorkerSource,
      apiWorkerSubmissionWriteModelSource
    ),
    checkApiWorkerLmsSyncWriteModelBoundary(
      apiWorkerSource,
      apiWorkerLmsSyncWriteModelSource
    ),
    checkApiWorkerLmsSyncRetryPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLmsSyncWriteModelSource,
      apiWorkerLmsSyncRetryPrimitivesSource,
      apiWorkerLmsSyncRetryPrimitivesTestSource
    ),
    checkApiWorkerApprovalsWriteModelBoundary(
      apiWorkerSource,
      apiWorkerApprovalsWriteModelSource
    ),
    checkApiWorkerCurriculumWriteModelBoundary(
      apiWorkerSource,
      apiWorkerCurriculumWriteModelSource
    ),
    checkApiWorkerRosterOperationsWriteModelBoundary(
      apiWorkerSource,
      apiWorkerRosterOperationsWriteModelSource
    ),
    checkApiWorkerRosterImportIssuePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerRosterOperationsWriteModelSource,
      apiWorkerRosterImportIssuePrimitivesSource,
      apiWorkerRosterImportIssuePrimitivesTestSource
    ),
    checkApiWorkerImplementationChecklistPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerRosterOperationsWriteModelSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerImplementationChecklistPrimitivesSource,
      apiWorkerImplementationChecklistPrimitivesTestSource
    ),
    checkApiWorkerAdminNotificationPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerRosterOperationsWriteModelSource,
      apiWorkerCustomerComplianceWriteModelSource,
      apiWorkerIncidentWriteModelSource,
      apiWorkerTemplateWriteModelSource,
      apiWorkerRiskRemediationWriteModelSource,
      apiWorkerAdminNotificationPrimitivesSource,
      apiWorkerAdminNotificationPrimitivesTestSource
    ),
    checkApiWorkerDataSubjectRequestPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerDataGovernanceWriteModelSource,
      apiWorkerDataSubjectRequestPrimitivesSource,
      apiWorkerDataSubjectRequestPrimitivesTestSource
    ),
    checkApiWorkerDataGovernanceHardeningPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerDataGovernanceWriteModelSource,
      apiWorkerDataGovernanceHardeningPrimitivesSource,
      apiWorkerDataGovernanceHardeningPrimitivesTestSource
    ),
    checkApiWorkerDataRetentionPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerDataGovernanceWriteModelSource,
      apiWorkerDataRetentionPrimitivesSource,
      apiWorkerDataRetentionPrimitivesTestSource
    ),
    checkApiWorkerIdpDirectoryEventPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerIdpDirectoryWriteModelSource,
      apiWorkerIdpDirectoryEventPrimitivesSource,
      apiWorkerIdpDirectoryEventPrimitivesTestSource
    ),
    checkApiWorkerWorkspaceModePrimitivesBoundary(
      apiWorkerSource,
      apiWorkerTenantSettingsWriteModelSource,
      apiWorkerWorkspaceModePrimitivesSource,
      apiWorkerWorkspaceModePrimitivesTestSource
    ),
    checkApiWorkerLaunchInputPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerLaunchInputPrimitivesSource,
      apiWorkerLaunchInputPrimitivesTestSource
    ),
    checkApiWorkerLaunchApprovalWorkOrdersPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerLaunchApprovalWorkOrdersPrimitivesSource,
      apiWorkerLaunchApprovalWorkOrdersPrimitivesTestSource
    ),
    checkApiWorkerTenantLaunchActivationPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerTenantLaunchActivationPrimitivesSource,
      apiWorkerTenantLaunchActivationPrimitivesTestSource
    ),
    checkApiWorkerTenantLaunchSignOffPrimitivesBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerTenantLaunchSignOffPrimitivesSource,
      apiWorkerTenantLaunchSignOffPrimitivesTestSource
    ),
    checkApiWorkerIdpDirectoryWriteModelBoundary(
      apiWorkerSource,
      apiWorkerIdpDirectoryWriteModelSource
    ),
    checkApiWorkerDataGovernanceWriteModelBoundary(
      apiWorkerSource,
      apiWorkerDataGovernanceWriteModelSource
    ),
    checkApiWorkerTenantSettingsWriteModelBoundary(
      apiWorkerSource,
      apiWorkerTenantSettingsWriteModelSource
    ),
    checkApiWorkerLaunchWorkOrderWriteModelBoundary(
      apiWorkerSource,
      apiWorkerLaunchWorkOrderWriteModelSource
    ),
    checkApiWorkerCustomerComplianceWriteModelBoundary(
      apiWorkerSource,
      apiWorkerCustomerComplianceWriteModelSource,
      apiWorkerCustomerComplianceWriteModelTestSource
    ),
    checkApiWorkerIncidentWriteModelBoundary(
      apiWorkerSource,
      apiWorkerIncidentWriteModelSource,
      apiWorkerIncidentWriteModelTestSource
    ),
    checkApiWorkerRiskRemediationWriteModelBoundary(
      apiWorkerSource,
      apiWorkerRiskRemediationWriteModelSource,
      apiWorkerRiskRemediationWriteModelTestSource
    ),
    checkApiWorkerLaunchReadinessWriteModelBoundary(
      apiWorkerSource,
      apiWorkerLaunchReadinessWriteModelSource,
      apiWorkerLaunchReadinessWriteModelTestSource
    ),
    checkApiWorkerSnapshotBoundary(apiWorkerRouteSource, apiWorkerSnapshotReadModelSource),
    checkApiWorkerOperationalSummaryReadModelBoundary(
      apiWorkerSource,
      apiWorkerOperationalSummaryReadModelSource,
      apiWorkerOperationalSummaryReadModelTestSource
    ),
    checkApiWorkerAuditReadModelBoundary(
      apiWorkerSource,
      apiWorkerAuditReadModelSource,
      apiWorkerAuditReadModelTestSource
    ),
    checkApiWorkerTrustReadinessReadModelBoundary(
      apiWorkerSource,
      apiWorkerTrustReadinessReadModelSource,
      apiWorkerTrustReadinessReadModelTestSource
    ),
    checkApiWorkerQueueReadModelBoundary(
      apiWorkerSource,
      apiWorkerQueueReadModelSource,
      apiWorkerQueueReadModelTestSource
    ),
    checkApiWorkerAiGovernanceReadModelBoundary(
      apiWorkerSource,
      apiWorkerAiGovernanceReadModelSource,
      apiWorkerAiGovernanceReadModelTestSource
    ),
    checkApiWorkerAiJobsMediaReadModelBoundary(
      apiWorkerSource,
      apiWorkerAiJobsMediaReadModelSource,
      apiWorkerAiJobsMediaReadModelTestSource
    ),
    checkApiWorkerLaunchAnalyticsReadModelBoundary(
      apiWorkerSource,
      apiWorkerLaunchAnalyticsReadModelSource,
      apiWorkerLaunchAnalyticsReadModelTestSource
    ),
    checkApiWorkerInstructionalReadModelBoundary(
      apiWorkerSource,
      apiWorkerInstructionalReadModelSource,
      apiWorkerInstructionalReadModelTestSource
    ),
    checkApiWorkerReportReadModelBoundary(
      apiWorkerSource,
      apiWorkerReportReadModelSource,
      apiWorkerReportReadModelTestSource
    ),
    checkApiWorkerSessionAuthorityBoundary(
      apiWorkerSource,
      apiWorkerSessionAuthoritySource,
      apiWorkerSessionAuthorityTestSource
    ),
    checkApiWorkerIdempotencyBoundary(
      apiWorkerSource,
      apiWorkerIdempotencySource,
      apiWorkerIdempotencyTestSource,
      apiWorkerTestSource
    ),
    checkApiWorkerOutboxEnqueueBoundary(
      apiWorkerSource,
      apiWorkerFalWebhookWriteModelSource,
      apiWorkerOutboxEnqueueSource,
      apiWorkerOutboxEnqueueTestSource
    ),
    checkApiWorkerShellDeadTypeBoundary(
      apiWorkerSource,
      [
        apiWorkerAiProviderConfigWriteModelSource,
        apiWorkerAiProviderCredentialPrimitivesSource,
        apiWorkerAiOutboxEventPrimitivesSource,
        apiWorkerLaunchReadinessWriteModelSource,
        apiWorkerLaunchWorkOrderWriteModelSource,
        apiWorkerTenantSettingsWriteModelSource,
        apiWorkerDataGovernanceWriteModelSource
      ].join("\n")
    ),
    checkApiWorkerRateLimitRouteBoundary(
      [
        apiWorkerSource,
        apiWorkerOperationalSummaryReadModelSource,
        apiWorkerAuditReadModelSource,
        apiWorkerTrustReadinessReadModelSource,
        apiWorkerQueueReadModelSource,
        apiWorkerAiGovernanceReadModelSource,
        apiWorkerAiJobsMediaReadModelSource,
        apiWorkerLaunchAnalyticsReadModelSource,
        apiWorkerInstructionalReadModelSource,
        apiWorkerReportReadModelSource,
        apiWorkerSessionAuthoritySource,
        apiWorkerIdempotencySource,
        apiWorkerOutboxEnqueueSource,
        apiWorkerDistrictLaunchUnitActionWriteModelSource,
        apiWorkerClerkWebhookWriteModelSource,
        apiWorkerAiOutboxWriteModelSource,
        apiWorkerAiJobSubmissionWriteModelSource,
        apiWorkerFalWebhookWriteModelSource,
        apiWorkerGenerateResourceWriteModelSource,
        apiWorkerAiMediaLifecycleWriteModelSource,
        apiWorkerAiProviderConfigWriteModelSource,
        apiWorkerAiSafetyHardeningWriteModelSource,
        apiWorkerSsoSessionWriteModelSource,
        apiWorkerInvitationWriteModelSource,
        apiWorkerRosterIdentityWriteModelSource,
        apiWorkerAccessReviewWriteModelSource,
        apiWorkerUserAccessControlWriteModelSource,
        apiWorkerSessionPolicyExceptionWriteModelSource,
        apiWorkerSsoGovernanceWriteModelSource,
        apiWorkerTemplateWriteModelSource,
        apiWorkerAssignmentWriteModelSource,
        apiWorkerSubmissionWriteModelSource,
        apiWorkerLmsSyncWriteModelSource,
        apiWorkerApprovalsWriteModelSource,
        apiWorkerCurriculumWriteModelSource,
        apiWorkerRosterOperationsWriteModelSource,
        apiWorkerIdpDirectoryWriteModelSource,
        apiWorkerDataGovernanceWriteModelSource,
        apiWorkerTenantSettingsWriteModelSource,
        apiWorkerLaunchWorkOrderWriteModelSource,
        apiWorkerCustomerComplianceWriteModelSource,
        apiWorkerIncidentWriteModelSource,
        apiWorkerRiskRemediationWriteModelSource,
        apiWorkerLaunchReadinessWriteModelSource
      ].join("\n"),
      apiWorkerTestSource,
      apiWorkerPostgresTransactionSource,
      apiWorkerPostgresTransactionTestSource
    ),
    checkApiWorkerBehaviorTests(behaviorReport),
    checkPackageScripts(packageJson)
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    },
    behaviorReport,
    checks
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
