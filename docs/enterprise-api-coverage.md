# Enterprise API Coverage

Generated from `server/api` route registrations and enterprise/resource client calls.

- Server endpoints: 141
- Client references matched: 137
- Server-only endpoints: 5
- Client-facing endpoints without client references: 0
- Unknown client references: 0

| Method | Path | Operation | Tag | Client refs | Notes | Source |
| --- | --- | --- | --- | ---: | --- | --- |
| POST | `/api/enterprise/access-control/reviews` | `postApiEnterpriseAccessControlReviews` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:130` |
| POST | `/api/enterprise/access-control/reviews/:id/complete` | `postApiEnterpriseAccessControlReviewsByIdComplete` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:157` |
| PATCH | `/api/enterprise/access-control/roles/:role` | `patchApiEnterpriseAccessControlRolesByRole` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:67` |
| PATCH | `/api/enterprise/access-control/users/:userId/roles` | `patchApiEnterpriseAccessControlUsersByUserIdRoles` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:101` |
| GET | `/api/enterprise/accessibility` | `getApiEnterpriseAccessibility` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:360` |
| PATCH | `/api/enterprise/admin-notifications/:id` | `patchApiEnterpriseAdminNotificationsById` | Enterprise | 1 |  | `server/api/enterpriseRosterRoutes.ts:204` |
| POST | `/api/enterprise/adoption/readiness-hardening` | `postApiEnterpriseAdoptionReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:322` |
| GET | `/api/enterprise/ai-safety/evaluations` | `getApiEnterpriseAiSafetyEvaluations` | AI Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:265` |
| GET | `/api/enterprise/ai/budget` | `getApiEnterpriseAiBudget` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:230` |
| GET | `/api/enterprise/ai/evaluation-regressions` | `getApiEnterpriseAiEvaluationRegressions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:270` |
| GET | `/api/enterprise/ai/jobs` | `getApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:416` |
| POST | `/api/enterprise/ai/jobs` | `postApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:625` |
| GET | `/api/enterprise/ai/jobs/:id` | `getApiEnterpriseAiJobsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:435` |
| GET | `/api/enterprise/ai/media-assets` | `getApiEnterpriseAiMediaAssets` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:449` |
| DELETE | `/api/enterprise/ai/media-assets/:id` | `deleteApiEnterpriseAiMediaAssetsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:529` |
| GET | `/api/enterprise/ai/media-assets/:id/access` | `getApiEnterpriseAiMediaAssetsByIdAccess` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:468` |
| POST | `/api/enterprise/ai/media-assets/:id/quarantine` | `postApiEnterpriseAiMediaAssetsByIdQuarantine` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:503` |
| GET | `/api/enterprise/ai/model-configs` | `getApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:346` |
| PUT | `/api/enterprise/ai/model-configs` | `putApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:366` |
| POST | `/api/enterprise/ai/model-configs/:id/rollback` | `postApiEnterpriseAiModelConfigsByIdRollback` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:390` |
| GET | `/api/enterprise/ai/operations-evidence` | `getApiEnterpriseAiOperationsEvidence` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:287` |
| GET | `/api/enterprise/ai/outbox-events` | `getApiEnterpriseAiOutboxEvents` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:555` |
| POST | `/api/enterprise/ai/outbox-events/:id/retry` | `postApiEnterpriseAiOutboxEventsByIdRetry` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:608` |
| POST | `/api/enterprise/ai/outbox-events/dispatch` | `postApiEnterpriseAiOutboxEventsDispatch` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:576` |
| GET | `/api/enterprise/ai/policy-decisions` | `getApiEnterpriseAiPolicyDecisions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:325` |
| GET | `/api/enterprise/ai/provider-credentials` | `getApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:190` |
| PUT | `/api/enterprise/ai/provider-credentials` | `putApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:206` |
| GET | `/api/enterprise/ai/provider-observability` | `getApiEnterpriseAiProviderObservability` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:246` |
| POST | `/api/enterprise/ai/webhooks/fal` | `postApiEnterpriseAiWebhooksFal` | AI Operations | 0 | fal.ai provider callback endpoint consumed by external webhook delivery. | `server/api/enterpriseAiRoutes.ts:690` |
| GET | `/api/enterprise/analytics` | `getApiEnterpriseAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:78` |
| POST | `/api/enterprise/approvals` | `postApiEnterpriseApprovals` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:639` |
| POST | `/api/enterprise/approvals/:id/status` | `postApiEnterpriseApprovalsByIdStatus` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:235` |
| POST | `/api/enterprise/assignments` | `postApiEnterpriseAssignments` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:187` |
| POST | `/api/enterprise/assignments/:id/delivery` | `postApiEnterpriseAssignmentsByIdDelivery` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:461` |
| POST | `/api/enterprise/assignments/:id/lms-sync` | `postApiEnterpriseAssignmentsByIdLmsSync` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:388` |
| PUT | `/api/enterprise/assignments/:id/rubric` | `putApiEnterpriseAssignmentsByIdRubric` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:509` |
| POST | `/api/enterprise/assignments/:id/submissions` | `postApiEnterpriseAssignmentsByIdSubmissions` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:557` |
| GET | `/api/enterprise/audit-log` | `getApiEnterpriseAuditLog` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:447` |
| GET | `/api/enterprise/audit-log/integrity` | `getApiEnterpriseAuditLogIntegrity` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:461` |
| POST | `/api/enterprise/auth/accept-invitation` | `postApiEnterpriseAuthAcceptInvitation` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:283` |
| POST | `/api/enterprise/auth/demo-session` | `postApiEnterpriseAuthDemoSession` | Identity and Access | 2 |  | `server/api/enterpriseIdentityAccessRoutes.ts:308` |
| POST | `/api/enterprise/auth/sso-session` | `postApiEnterpriseAuthSsoSession` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:333` |
| PATCH | `/api/enterprise/billing/plan` | `patchApiEnterpriseBillingPlan` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:302` |
| PATCH | `/api/enterprise/branding` | `patchApiEnterpriseBranding` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:227` |
| POST | `/api/enterprise/classrooms` | `postApiEnterpriseClassrooms` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:58` |
| PATCH | `/api/enterprise/compliance/policies/:id` | `patchApiEnterpriseCompliancePoliciesById` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:323` |
| POST | `/api/enterprise/compliance/violations/:id/acknowledge` | `postApiEnterpriseComplianceViolationsByIdAcknowledge` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:351` |
| PATCH | `/api/enterprise/compliance/violations/:id/status` | `patchApiEnterpriseComplianceViolationsByIdStatus` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:421` |
| POST | `/api/enterprise/compliance/violations/work-orders` | `postApiEnterpriseComplianceViolationsWorkOrders` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:368` |
| GET | `/api/enterprise/continuity` | `getApiEnterpriseContinuity` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:318` |
| GET | `/api/enterprise/curriculum/coverage` | `getApiEnterpriseCurriculumCoverage` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:163` |
| POST | `/api/enterprise/curriculum/standards` | `postApiEnterpriseCurriculumStandards` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:177` |
| PATCH | `/api/enterprise/curriculum/standards/:id` | `patchApiEnterpriseCurriculumStandardsById` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:202` |
| POST | `/api/enterprise/customer-success/health-review` | `postApiEnterpriseCustomerSuccessHealthReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:193` |
| PATCH | `/api/enterprise/customer-success/milestones/:id` | `patchApiEnterpriseCustomerSuccessMilestonesById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:207` |
| POST | `/api/enterprise/data-governance/exports` | `postApiEnterpriseDataGovernanceExports` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:28` |
| POST | `/api/enterprise/data-governance/retention-runs` | `postApiEnterpriseDataGovernanceRetentionRuns` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:53` |
| POST | `/api/enterprise/data-governance/subject-requests` | `postApiEnterpriseDataGovernanceSubjectRequests` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:78` |
| PATCH | `/api/enterprise/data-governance/subject-requests/:id` | `patchApiEnterpriseDataGovernanceSubjectRequestsById` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:103` |
| GET | `/api/enterprise/district-launch-console` | `getApiEnterpriseDistrictLaunchConsole` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:258` |
| POST | `/api/enterprise/district-launch-console/actions` | `postApiEnterpriseDistrictLaunchConsoleActions` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:372` |
| PATCH | `/api/enterprise/export-policy` | `patchApiEnterpriseExportPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:252` |
| PATCH | `/api/enterprise/implementation-checklist/:id` | `patchApiEnterpriseImplementationChecklistById` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:64` |
| GET | `/api/enterprise/implementation-readiness` | `getApiEnterpriseImplementationReadiness` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:230` |
| POST | `/api/enterprise/implementation/activate` | `postApiEnterpriseImplementationActivate` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:92` |
| POST | `/api/enterprise/implementation/launch-approval-hardening` | `postApiEnterpriseImplementationLaunchApprovalHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:297` |
| POST | `/api/enterprise/implementation/launch-approval/work-orders` | `postApiEnterpriseImplementationLaunchApprovalWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:422` |
| GET | `/api/enterprise/implementation/launch-evidence` | `getApiEnterpriseImplementationLaunchEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:244` |
| POST | `/api/enterprise/implementation/launch-readiness-hardening` | `postApiEnterpriseImplementationLaunchReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:272` |
| POST | `/api/enterprise/implementation/sign-off` | `postApiEnterpriseImplementationSignOff` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:397` |
| GET | `/api/enterprise/incidents` | `getApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:98` |
| POST | `/api/enterprise/incidents` | `postApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:112` |
| PATCH | `/api/enterprise/incidents/:incidentId` | `patchApiEnterpriseIncidentsByIncidentId` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:137` |
| POST | `/api/enterprise/invitations` | `postApiEnterpriseInvitations` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:244` |
| POST | `/api/enterprise/invitations/:id/revoke` | `postApiEnterpriseInvitationsByIdRevoke` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:269` |
| PATCH | `/api/enterprise/launch-operations-policy` | `patchApiEnterpriseLaunchOperationsPolicy` | Launch Operations | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:277` |
| GET | `/api/enterprise/launch-work-orders` | `getApiEnterpriseLaunchWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:34` |
| PATCH | `/api/enterprise/launch-work-orders/:id` | `patchApiEnterpriseLaunchWorkOrdersById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:165` |
| POST | `/api/enterprise/launch-work-orders/sla-monitor` | `postApiEnterpriseLaunchWorkOrdersSlaMonitor` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:73` |
| POST | `/api/enterprise/launch-work-orders/sla-review` | `postApiEnterpriseLaunchWorkOrdersSlaReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:48` |
| GET | `/api/enterprise/legal-privacy` | `getApiEnterpriseLegalPrivacy` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:332` |
| GET | `/api/enterprise/lms-sync-queue` | `getApiEnterpriseLmsSyncQueue` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:226` |
| POST | `/api/enterprise/lms-sync-runs/:id/retry` | `postApiEnterpriseLmsSyncRunsByIdRetry` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:433` |
| POST | `/api/enterprise/lms/readiness-hardening` | `postApiEnterpriseLmsReadinessHardening` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:240` |
| POST | `/api/enterprise/organization-units` | `postApiEnterpriseOrganizationUnits` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:450` |
| PATCH | `/api/enterprise/organization-units/:id` | `patchApiEnterpriseOrganizationUnitsById` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:475` |
| GET | `/api/enterprise/procurement-readiness` | `getApiEnterpriseProcurementReadiness` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:374` |
| GET | `/api/enterprise/progress-analytics` | `getApiEnterpriseProgressAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:149` |
| POST | `/api/enterprise/renewal/readiness-hardening` | `postApiEnterpriseRenewalReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:347` |
| POST | `/api/enterprise/reports/exports` | `postApiEnterpriseReportsExports` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:537` |
| GET | `/api/enterprise/reports/renewal-evidence` | `getApiEnterpriseReportsRenewalEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:499` |
| GET | `/api/enterprise/reports/trust-evidence` | `getApiEnterpriseReportsTrustEvidence` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:523` |
| GET | `/api/enterprise/reports/usage` | `getApiEnterpriseReportsUsage` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:475` |
| GET | `/api/enterprise/resources/generated` | `getApiEnterpriseResourcesGenerated` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:92` |
| GET | `/api/enterprise/review-tasks` | `getApiEnterpriseReviewTasks` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:664` |
| GET | `/api/enterprise/risk-register` | `getApiEnterpriseRiskRegister` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:110` |
| POST | `/api/enterprise/risk-register/remediation-plan` | `postApiEnterpriseRiskRegisterRemediationPlan` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:124` |
| PATCH | `/api/enterprise/roster/import-issues/:id` | `patchApiEnterpriseRosterImportIssuesById` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:176` |
| POST | `/api/enterprise/roster/imports` | `postApiEnterpriseRosterImports` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:100` |
| POST | `/api/enterprise/roster/sync-jobs` | `postApiEnterpriseRosterSyncJobs` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:129` |
| POST | `/api/enterprise/roster/sync-jobs/:id/run` | `postApiEnterpriseRosterSyncJobsByIdRun` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:150` |
| PATCH | `/api/enterprise/security-policy` | `patchApiEnterpriseSecurityPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:202` |
| POST | `/api/enterprise/security/access-review-hardening` | `postApiEnterpriseSecurityAccessReviewHardening` | Security and Governance | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:187` |
| POST | `/api/enterprise/security/ai-safety-hardening` | `postApiEnterpriseSecurityAiSafetyHardening` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:279` |
| POST | `/api/enterprise/security/data-governance-hardening` | `postApiEnterpriseSecurityDataGovernanceHardening` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:131` |
| POST | `/api/enterprise/security/idp-directory-hardening` | `postApiEnterpriseSecurityIdpDirectoryHardening` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:372` |
| GET | `/api/enterprise/security/idp-directory-readiness` | `getApiEnterpriseSecurityIdpDirectoryReadiness` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:358` |
| POST | `/api/enterprise/security/idp-directory-sync` | `postApiEnterpriseSecurityIdpDirectorySync` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:403` |
| POST | `/api/enterprise/security/idp-directory-sync/events/:eventId/retry` | `postApiEnterpriseSecurityIdpDirectorySyncEventsByEventIdRetry` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:486` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs` | `postApiEnterpriseSecurityIdpDirectorySyncJobs` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:430` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs/:jobId/run` | `postApiEnterpriseSecurityIdpDirectorySyncJobsByJobIdRun` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:455` |
| POST | `/api/enterprise/security/idp-directory-sync/webhook/:jobId` | `postApiEnterpriseSecurityIdpDirectorySyncWebhookByJobId` | Identity and Access | 0 | Identity provider directory sync callback consumed by external webhook delivery. | `server/api/enterpriseIdentityAccessRoutes.ts:516` |
| POST | `/api/enterprise/security/policy-readiness-hardening` | `postApiEnterpriseSecurityPolicyReadinessHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:396` |
| POST | `/api/enterprise/security/sso-claim-mappings` | `postApiEnterpriseSecuritySsoClaimMappings` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:147` |
| POST | `/api/enterprise/security/sso-claims/evaluate` | `postApiEnterpriseSecuritySsoClaimsEvaluate` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:177` |
| POST | `/api/enterprise/security/sso-hardening` | `postApiEnterpriseSecuritySsoHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:117` |
| GET | `/api/enterprise/security/sso-readiness` | `getApiEnterpriseSecuritySsoReadiness` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:103` |
| GET | `/api/enterprise/service-health` | `getApiEnterpriseServiceHealth` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:304` |
| POST | `/api/enterprise/session-policy-exceptions/:id/status` | `postApiEnterpriseSessionPolicyExceptionsByIdStatus` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:159` |
| POST | `/api/enterprise/sessions/:id/policy-exception-approvals` | `postApiEnterpriseSessionsByIdPolicyExceptionApprovals` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:131` |
| POST | `/api/enterprise/sessions/:id/revoke` | `postApiEnterpriseSessionsByIdRevoke` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:117` |
| GET | `/api/enterprise/snapshot` | `getApiEnterpriseSnapshot` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:64` |
| PATCH | `/api/enterprise/sso` | `patchApiEnterpriseSso` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:82` |
| POST | `/api/enterprise/students` | `postApiEnterpriseStudents` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:79` |
| GET | `/api/enterprise/students/:studentId/assignments` | `getApiEnterpriseStudentsByStudentIdAssignments` | Roster | 1 |  | `server/api/enterpriseOverviewRoutes.ts:562` |
| POST | `/api/enterprise/submissions/:id/review` | `postApiEnterpriseSubmissionsByIdReview` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:590` |
| GET | `/api/enterprise/support-sla` | `getApiEnterpriseSupportSla` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:346` |
| POST | `/api/enterprise/teacher-seats` | `postApiEnterpriseTeacherSeats` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:37` |
| POST | `/api/enterprise/templates` | `postApiEnterpriseTemplates` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:38` |
| POST | `/api/enterprise/templates/:id/assign` | `postApiEnterpriseTemplatesByIdAssign` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:161` |
| PATCH | `/api/enterprise/templates/:id/governance` | `patchApiEnterpriseTemplatesByIdGovernance` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:207` |
| GET | `/api/enterprise/templates/:id/lineage` | `getApiEnterpriseTemplatesByIdLineage` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:91` |
| POST | `/api/enterprise/templates/:id/rollback` | `postApiEnterpriseTemplatesByIdRollback` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:133` |
| POST | `/api/enterprise/templates/:id/use` | `postApiEnterpriseTemplatesByIdUse` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:63` |
| POST | `/api/enterprise/templates/:id/versions` | `postApiEnterpriseTemplatesByIdVersions` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:105` |
| POST | `/api/enterprise/users/:userId/deprovision` | `postApiEnterpriseUsersByUserIdDeprovision` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:213` |
| POST | `/api/enterprise/workspace-mode` | `postApiEnterpriseWorkspaceMode` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:61` |
| POST | `/api/generate-resource` | `postApiGenerateResource` | Resource Generation | 1 |  | `server/api/resourceGenerationRoutes.ts:97` |
| GET | `/health` | `getHealth` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:46` |
| GET | `/metrics` | `getMetrics` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:50` |
| GET | `/ready` | `getReady` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:63` |
