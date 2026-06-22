# Enterprise API Coverage

Generated from `server/api` route registrations and enterprise/resource client calls.

- Server endpoints: 141
- Client references matched: 137
- Server-only endpoints: 5
- Client-facing endpoints without client references: 0
- Unknown client references: 0

| Method | Path | Operation | Tag | Client refs | Notes | Source |
| --- | --- | --- | --- | ---: | --- | --- |
| POST | `/api/enterprise/access-control/reviews` | `postApiEnterpriseAccessControlReviews` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:137` |
| POST | `/api/enterprise/access-control/reviews/:id/complete` | `postApiEnterpriseAccessControlReviewsByIdComplete` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:164` |
| PATCH | `/api/enterprise/access-control/roles/:role` | `patchApiEnterpriseAccessControlRolesByRole` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:74` |
| PATCH | `/api/enterprise/access-control/users/:userId/roles` | `patchApiEnterpriseAccessControlUsersByUserIdRoles` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:108` |
| GET | `/api/enterprise/accessibility` | `getApiEnterpriseAccessibility` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:380` |
| PATCH | `/api/enterprise/admin-notifications/:id` | `patchApiEnterpriseAdminNotificationsById` | Enterprise | 1 |  | `server/api/enterpriseRosterRoutes.ts:215` |
| POST | `/api/enterprise/adoption/readiness-hardening` | `postApiEnterpriseAdoptionReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:336` |
| GET | `/api/enterprise/ai-safety/evaluations` | `getApiEnterpriseAiSafetyEvaluations` | AI Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:283` |
| GET | `/api/enterprise/ai/budget` | `getApiEnterpriseAiBudget` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:411` |
| GET | `/api/enterprise/ai/evaluation-regressions` | `getApiEnterpriseAiEvaluationRegressions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:451` |
| GET | `/api/enterprise/ai/jobs` | `getApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:597` |
| POST | `/api/enterprise/ai/jobs` | `postApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:806` |
| GET | `/api/enterprise/ai/jobs/:id` | `getApiEnterpriseAiJobsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:616` |
| GET | `/api/enterprise/ai/media-assets` | `getApiEnterpriseAiMediaAssets` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:630` |
| DELETE | `/api/enterprise/ai/media-assets/:id` | `deleteApiEnterpriseAiMediaAssetsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:710` |
| GET | `/api/enterprise/ai/media-assets/:id/access` | `getApiEnterpriseAiMediaAssetsByIdAccess` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:649` |
| POST | `/api/enterprise/ai/media-assets/:id/quarantine` | `postApiEnterpriseAiMediaAssetsByIdQuarantine` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:684` |
| GET | `/api/enterprise/ai/model-configs` | `getApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:527` |
| PUT | `/api/enterprise/ai/model-configs` | `putApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:547` |
| POST | `/api/enterprise/ai/model-configs/:id/rollback` | `postApiEnterpriseAiModelConfigsByIdRollback` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:571` |
| GET | `/api/enterprise/ai/operations-evidence` | `getApiEnterpriseAiOperationsEvidence` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:468` |
| GET | `/api/enterprise/ai/outbox-events` | `getApiEnterpriseAiOutboxEvents` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:736` |
| POST | `/api/enterprise/ai/outbox-events/:id/retry` | `postApiEnterpriseAiOutboxEventsByIdRetry` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:789` |
| POST | `/api/enterprise/ai/outbox-events/dispatch` | `postApiEnterpriseAiOutboxEventsDispatch` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:757` |
| GET | `/api/enterprise/ai/policy-decisions` | `getApiEnterpriseAiPolicyDecisions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:506` |
| GET | `/api/enterprise/ai/provider-credentials` | `getApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:367` |
| PUT | `/api/enterprise/ai/provider-credentials` | `putApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:385` |
| GET | `/api/enterprise/ai/provider-observability` | `getApiEnterpriseAiProviderObservability` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:427` |
| POST | `/api/enterprise/ai/webhooks/fal` | `postApiEnterpriseAiWebhooksFal` | AI Operations | 0 | fal.ai provider callback endpoint consumed by external webhook delivery. | `server/api/enterpriseAiRoutes.ts:871` |
| GET | `/api/enterprise/analytics` | `getApiEnterpriseAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:82` |
| POST | `/api/enterprise/approvals` | `postApiEnterpriseApprovals` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:671` |
| POST | `/api/enterprise/approvals/:id/status` | `postApiEnterpriseApprovalsByIdStatus` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:255` |
| POST | `/api/enterprise/assignments` | `postApiEnterpriseAssignments` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:201` |
| POST | `/api/enterprise/assignments/:id/delivery` | `postApiEnterpriseAssignmentsByIdDelivery` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:485` |
| POST | `/api/enterprise/assignments/:id/lms-sync` | `postApiEnterpriseAssignmentsByIdLmsSync` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:408` |
| PUT | `/api/enterprise/assignments/:id/rubric` | `putApiEnterpriseAssignmentsByIdRubric` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:535` |
| POST | `/api/enterprise/assignments/:id/submissions` | `postApiEnterpriseAssignmentsByIdSubmissions` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:585` |
| GET | `/api/enterprise/audit-log` | `getApiEnterpriseAuditLog` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:471` |
| GET | `/api/enterprise/audit-log/integrity` | `getApiEnterpriseAuditLogIntegrity` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:485` |
| POST | `/api/enterprise/auth/accept-invitation` | `postApiEnterpriseAuthAcceptInvitation` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:295` |
| POST | `/api/enterprise/auth/demo-session` | `postApiEnterpriseAuthDemoSession` | Identity and Access | 2 |  | `server/api/enterpriseIdentityAccessRoutes.ts:323` |
| POST | `/api/enterprise/auth/sso-session` | `postApiEnterpriseAuthSsoSession` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:351` |
| PATCH | `/api/enterprise/billing/plan` | `patchApiEnterpriseBillingPlan` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:317` |
| PATCH | `/api/enterprise/branding` | `patchApiEnterpriseBranding` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:242` |
| POST | `/api/enterprise/classrooms` | `postApiEnterpriseClassrooms` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:61` |
| PATCH | `/api/enterprise/compliance/policies/:id` | `patchApiEnterpriseCompliancePoliciesById` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:340` |
| POST | `/api/enterprise/compliance/violations/:id/acknowledge` | `postApiEnterpriseComplianceViolationsByIdAcknowledge` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:368` |
| PATCH | `/api/enterprise/compliance/violations/:id/status` | `patchApiEnterpriseComplianceViolationsByIdStatus` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:440` |
| POST | `/api/enterprise/compliance/violations/work-orders` | `postApiEnterpriseComplianceViolationsWorkOrders` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:387` |
| GET | `/api/enterprise/continuity` | `getApiEnterpriseContinuity` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:338` |
| GET | `/api/enterprise/curriculum/coverage` | `getApiEnterpriseCurriculumCoverage` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:169` |
| POST | `/api/enterprise/curriculum/standards` | `postApiEnterpriseCurriculumStandards` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:183` |
| PATCH | `/api/enterprise/curriculum/standards/:id` | `patchApiEnterpriseCurriculumStandardsById` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:210` |
| POST | `/api/enterprise/customer-success/health-review` | `postApiEnterpriseCustomerSuccessHealthReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:211` |
| PATCH | `/api/enterprise/customer-success/milestones/:id` | `patchApiEnterpriseCustomerSuccessMilestonesById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:225` |
| POST | `/api/enterprise/data-governance/exports` | `postApiEnterpriseDataGovernanceExports` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:36` |
| POST | `/api/enterprise/data-governance/retention-runs` | `postApiEnterpriseDataGovernanceRetentionRuns` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:63` |
| POST | `/api/enterprise/data-governance/subject-requests` | `postApiEnterpriseDataGovernanceSubjectRequests` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:90` |
| PATCH | `/api/enterprise/data-governance/subject-requests/:id` | `patchApiEnterpriseDataGovernanceSubjectRequestsById` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:117` |
| GET | `/api/enterprise/district-launch-console` | `getApiEnterpriseDistrictLaunchConsole` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:268` |
| POST | `/api/enterprise/district-launch-console/actions` | `postApiEnterpriseDistrictLaunchConsoleActions` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:390` |
| PATCH | `/api/enterprise/export-policy` | `patchApiEnterpriseExportPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:267` |
| PATCH | `/api/enterprise/implementation-checklist/:id` | `patchApiEnterpriseImplementationChecklistById` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:68` |
| GET | `/api/enterprise/implementation-readiness` | `getApiEnterpriseImplementationReadiness` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:240` |
| POST | `/api/enterprise/implementation/activate` | `postApiEnterpriseImplementationActivate` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:98` |
| POST | `/api/enterprise/implementation/launch-approval-hardening` | `postApiEnterpriseImplementationLaunchApprovalHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:309` |
| POST | `/api/enterprise/implementation/launch-approval/work-orders` | `postApiEnterpriseImplementationLaunchApprovalWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:444` |
| GET | `/api/enterprise/implementation/launch-evidence` | `getApiEnterpriseImplementationLaunchEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:254` |
| POST | `/api/enterprise/implementation/launch-readiness-hardening` | `postApiEnterpriseImplementationLaunchReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:282` |
| POST | `/api/enterprise/implementation/sign-off` | `postApiEnterpriseImplementationSignOff` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:417` |
| GET | `/api/enterprise/incidents` | `getApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:110` |
| POST | `/api/enterprise/incidents` | `postApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:124` |
| PATCH | `/api/enterprise/incidents/:incidentId` | `patchApiEnterpriseIncidentsByIncidentId` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:151` |
| POST | `/api/enterprise/invitations` | `postApiEnterpriseInvitations` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:254` |
| POST | `/api/enterprise/invitations/:id/revoke` | `postApiEnterpriseInvitationsByIdRevoke` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:279` |
| PATCH | `/api/enterprise/launch-operations-policy` | `patchApiEnterpriseLaunchOperationsPolicy` | Launch Operations | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:292` |
| GET | `/api/enterprise/launch-work-orders` | `getApiEnterpriseLaunchWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:42` |
| PATCH | `/api/enterprise/launch-work-orders/:id` | `patchApiEnterpriseLaunchWorkOrdersById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:181` |
| POST | `/api/enterprise/launch-work-orders/sla-monitor` | `postApiEnterpriseLaunchWorkOrdersSlaMonitor` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:83` |
| POST | `/api/enterprise/launch-work-orders/sla-review` | `postApiEnterpriseLaunchWorkOrdersSlaReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:56` |
| GET | `/api/enterprise/legal-privacy` | `getApiEnterpriseLegalPrivacy` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:352` |
| GET | `/api/enterprise/lms-sync-queue` | `getApiEnterpriseLmsSyncQueue` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:242` |
| POST | `/api/enterprise/lms-sync-runs/:id/retry` | `postApiEnterpriseLmsSyncRunsByIdRetry` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:455` |
| POST | `/api/enterprise/lms/readiness-hardening` | `postApiEnterpriseLmsReadinessHardening` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:256` |
| POST | `/api/enterprise/organization-units` | `postApiEnterpriseOrganizationUnits` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:469` |
| PATCH | `/api/enterprise/organization-units/:id` | `patchApiEnterpriseOrganizationUnitsById` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:494` |
| GET | `/api/enterprise/procurement-readiness` | `getApiEnterpriseProcurementReadiness` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:394` |
| GET | `/api/enterprise/progress-analytics` | `getApiEnterpriseProgressAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:155` |
| POST | `/api/enterprise/renewal/readiness-hardening` | `postApiEnterpriseRenewalReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:363` |
| POST | `/api/enterprise/reports/exports` | `postApiEnterpriseReportsExports` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:561` |
| GET | `/api/enterprise/reports/renewal-evidence` | `getApiEnterpriseReportsRenewalEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:523` |
| GET | `/api/enterprise/reports/trust-evidence` | `getApiEnterpriseReportsTrustEvidence` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:547` |
| GET | `/api/enterprise/reports/usage` | `getApiEnterpriseReportsUsage` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:499` |
| GET | `/api/enterprise/resources/generated` | `getApiEnterpriseResourcesGenerated` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:96` |
| GET | `/api/enterprise/review-tasks` | `getApiEnterpriseReviewTasks` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:698` |
| GET | `/api/enterprise/risk-register` | `getApiEnterpriseRiskRegister` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:114` |
| POST | `/api/enterprise/risk-register/remediation-plan` | `postApiEnterpriseRiskRegisterRemediationPlan` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:128` |
| PATCH | `/api/enterprise/roster/import-issues/:id` | `patchApiEnterpriseRosterImportIssuesById` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:185` |
| POST | `/api/enterprise/roster/imports` | `postApiEnterpriseRosterImports` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:107` |
| POST | `/api/enterprise/roster/sync-jobs` | `postApiEnterpriseRosterSyncJobs` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:136` |
| POST | `/api/enterprise/roster/sync-jobs/:id/run` | `postApiEnterpriseRosterSyncJobsByIdRun` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:159` |
| PATCH | `/api/enterprise/security-policy` | `patchApiEnterpriseSecurityPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:217` |
| POST | `/api/enterprise/security/access-review-hardening` | `postApiEnterpriseSecurityAccessReviewHardening` | Security and Governance | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:194` |
| POST | `/api/enterprise/security/ai-safety-hardening` | `postApiEnterpriseSecurityAiSafetyHardening` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:297` |
| POST | `/api/enterprise/security/data-governance-hardening` | `postApiEnterpriseSecurityDataGovernanceHardening` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:147` |
| POST | `/api/enterprise/security/idp-directory-hardening` | `postApiEnterpriseSecurityIdpDirectoryHardening` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:398` |
| GET | `/api/enterprise/security/idp-directory-readiness` | `getApiEnterpriseSecurityIdpDirectoryReadiness` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:384` |
| POST | `/api/enterprise/security/idp-directory-sync` | `postApiEnterpriseSecurityIdpDirectorySync` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:434` |
| POST | `/api/enterprise/security/idp-directory-sync/events/:eventId/retry` | `postApiEnterpriseSecurityIdpDirectorySyncEventsByEventIdRetry` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:518` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs` | `postApiEnterpriseSecurityIdpDirectorySyncJobs` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:461` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs/:jobId/run` | `postApiEnterpriseSecurityIdpDirectorySyncJobsByJobIdRun` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:486` |
| POST | `/api/enterprise/security/idp-directory-sync/webhook/:jobId` | `postApiEnterpriseSecurityIdpDirectorySyncWebhookByJobId` | Identity and Access | 0 | Identity provider directory sync callback consumed by external webhook delivery. | `server/api/enterpriseIdentityAccessRoutes.ts:549` |
| POST | `/api/enterprise/security/policy-readiness-hardening` | `postApiEnterpriseSecurityPolicyReadinessHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:415` |
| POST | `/api/enterprise/security/sso-claim-mappings` | `postApiEnterpriseSecuritySsoClaimMappings` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:160` |
| POST | `/api/enterprise/security/sso-claims/evaluate` | `postApiEnterpriseSecuritySsoClaimsEvaluate` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:190` |
| POST | `/api/enterprise/security/sso-hardening` | `postApiEnterpriseSecuritySsoHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:130` |
| GET | `/api/enterprise/security/sso-readiness` | `getApiEnterpriseSecuritySsoReadiness` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:116` |
| GET | `/api/enterprise/service-health` | `getApiEnterpriseServiceHealth` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:324` |
| POST | `/api/enterprise/session-policy-exceptions/:id/status` | `postApiEnterpriseSessionPolicyExceptionsByIdStatus` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:171` |
| POST | `/api/enterprise/sessions/:id/policy-exception-approvals` | `postApiEnterpriseSessionsByIdPolicyExceptionApprovals` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:141` |
| POST | `/api/enterprise/sessions/:id/revoke` | `postApiEnterpriseSessionsByIdRevoke` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:125` |
| GET | `/api/enterprise/snapshot` | `getApiEnterpriseSnapshot` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:68` |
| PATCH | `/api/enterprise/sso` | `patchApiEnterpriseSso` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:93` |
| POST | `/api/enterprise/students` | `postApiEnterpriseStudents` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:84` |
| GET | `/api/enterprise/students/:studentId/assignments` | `getApiEnterpriseStudentsByStudentIdAssignments` | Roster | 1 |  | `server/api/enterpriseOverviewRoutes.ts:588` |
| POST | `/api/enterprise/submissions/:id/review` | `postApiEnterpriseSubmissionsByIdReview` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:620` |
| GET | `/api/enterprise/support-sla` | `getApiEnterpriseSupportSla` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:366` |
| POST | `/api/enterprise/teacher-seats` | `postApiEnterpriseTeacherSeats` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:38` |
| POST | `/api/enterprise/templates` | `postApiEnterpriseTemplates` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:46` |
| POST | `/api/enterprise/templates/:id/assign` | `postApiEnterpriseTemplatesByIdAssign` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:177` |
| PATCH | `/api/enterprise/templates/:id/governance` | `patchApiEnterpriseTemplatesByIdGovernance` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:225` |
| GET | `/api/enterprise/templates/:id/lineage` | `getApiEnterpriseTemplatesByIdLineage` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:103` |
| POST | `/api/enterprise/templates/:id/rollback` | `postApiEnterpriseTemplatesByIdRollback` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:147` |
| POST | `/api/enterprise/templates/:id/use` | `postApiEnterpriseTemplatesByIdUse` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:73` |
| POST | `/api/enterprise/templates/:id/versions` | `postApiEnterpriseTemplatesByIdVersions` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:117` |
| POST | `/api/enterprise/users/:userId/deprovision` | `postApiEnterpriseUsersByUserIdDeprovision` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:220` |
| POST | `/api/enterprise/workspace-mode` | `postApiEnterpriseWorkspaceMode` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:70` |
| POST | `/api/generate-resource` | `postApiGenerateResource` | Resource Generation | 1 |  | `server/api/resourceGenerationRoutes.ts:113` |
| GET | `/health` | `getHealth` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:46` |
| GET | `/metrics` | `getMetrics` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:50` |
| GET | `/ready` | `getReady` | Operations | 0 | Operations probe consumed by infrastructure, not web/mobile clients. | `server/api/generate-resource.ts:63` |
