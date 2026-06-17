# Enterprise API Coverage

Generated from `server/api` route registrations and enterprise/resource client calls.

- Server endpoints: 135
- Client references matched: 129
- Unknown client references: 0

| Method | Path | Operation | Tag | Client refs | Source |
| --- | --- | --- | --- | ---: | --- |
| POST | `/api/enterprise/access-control/reviews` | `postApiEnterpriseAccessControlReviews` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:128` |
| POST | `/api/enterprise/access-control/reviews/:id/complete` | `postApiEnterpriseAccessControlReviewsByIdComplete` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:151` |
| PATCH | `/api/enterprise/access-control/roles/:role` | `patchApiEnterpriseAccessControlRolesByRole` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:67` |
| PATCH | `/api/enterprise/access-control/users/:userId/roles` | `patchApiEnterpriseAccessControlUsersByUserIdRoles` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:100` |
| GET | `/api/enterprise/accessibility` | `getApiEnterpriseAccessibility` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:293` |
| PATCH | `/api/enterprise/admin-notifications/:id` | `patchApiEnterpriseAdminNotificationsById` | Enterprise | 1 | `server/api/enterpriseRosterRoutes.ts:203` |
| POST | `/api/enterprise/adoption/readiness-hardening` | `postApiEnterpriseAdoptionReadinessHardening` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:317` |
| GET | `/api/enterprise/ai-safety/evaluations` | `getApiEnterpriseAiSafetyEvaluations` | AI Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:199` |
| GET | `/api/enterprise/ai/budget` | `getApiEnterpriseAiBudget` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:153` |
| GET | `/api/enterprise/ai/jobs` | `getApiEnterpriseAiJobs` | AI Operations | 2 | `server/api/enterpriseAiRoutes.ts:234` |
| POST | `/api/enterprise/ai/jobs` | `postApiEnterpriseAiJobs` | AI Operations | 0 | `server/api/enterpriseAiRoutes.ts:443` |
| GET | `/api/enterprise/ai/jobs/:id` | `getApiEnterpriseAiJobsById` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:253` |
| GET | `/api/enterprise/ai/media-assets` | `getApiEnterpriseAiMediaAssets` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:267` |
| DELETE | `/api/enterprise/ai/media-assets/:id` | `deleteApiEnterpriseAiMediaAssetsById` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:347` |
| GET | `/api/enterprise/ai/media-assets/:id/access` | `getApiEnterpriseAiMediaAssetsByIdAccess` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:286` |
| POST | `/api/enterprise/ai/media-assets/:id/quarantine` | `postApiEnterpriseAiMediaAssetsByIdQuarantine` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:321` |
| GET | `/api/enterprise/ai/model-configs` | `getApiEnterpriseAiModelConfigs` | AI Operations | 2 | `server/api/enterpriseAiRoutes.ts:190` |
| PUT | `/api/enterprise/ai/model-configs` | `putApiEnterpriseAiModelConfigs` | AI Operations | 0 | `server/api/enterpriseAiRoutes.ts:210` |
| GET | `/api/enterprise/ai/outbox-events` | `getApiEnterpriseAiOutboxEvents` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:373` |
| POST | `/api/enterprise/ai/outbox-events/:id/retry` | `postApiEnterpriseAiOutboxEventsByIdRetry` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:426` |
| POST | `/api/enterprise/ai/outbox-events/dispatch` | `postApiEnterpriseAiOutboxEventsDispatch` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:394` |
| GET | `/api/enterprise/ai/policy-decisions` | `getApiEnterpriseAiPolicyDecisions` | AI Operations | 1 | `server/api/enterpriseAiRoutes.ts:169` |
| GET | `/api/enterprise/ai/provider-credentials` | `getApiEnterpriseAiProviderCredentials` | AI Operations | 2 | `server/api/enterpriseAiRoutes.ts:113` |
| PUT | `/api/enterprise/ai/provider-credentials` | `putApiEnterpriseAiProviderCredentials` | AI Operations | 0 | `server/api/enterpriseAiRoutes.ts:129` |
| POST | `/api/enterprise/ai/webhooks/fal` | `postApiEnterpriseAiWebhooksFal` | AI Operations | 0 | `server/api/enterpriseAiRoutes.ts:468` |
| GET | `/api/enterprise/analytics` | `getApiEnterpriseAnalytics` | Enterprise | 0 | `server/api/enterpriseOverviewRoutes.ts:78` |
| POST | `/api/enterprise/approvals` | `postApiEnterpriseApprovals` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:566` |
| POST | `/api/enterprise/approvals/:id/status` | `postApiEnterpriseApprovalsByIdStatus` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:229` |
| POST | `/api/enterprise/assignments` | `postApiEnterpriseAssignments` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:122` |
| POST | `/api/enterprise/assignments/:id/delivery` | `postApiEnterpriseAssignmentsByIdDelivery` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:392` |
| POST | `/api/enterprise/assignments/:id/lms-sync` | `postApiEnterpriseAssignmentsByIdLmsSync` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:321` |
| PUT | `/api/enterprise/assignments/:id/rubric` | `putApiEnterpriseAssignmentsByIdRubric` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:439` |
| POST | `/api/enterprise/assignments/:id/submissions` | `postApiEnterpriseAssignmentsByIdSubmissions` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:486` |
| GET | `/api/enterprise/audit-log` | `getApiEnterpriseAuditLog` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:434` |
| GET | `/api/enterprise/audit-log/integrity` | `getApiEnterpriseAuditLogIntegrity` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:448` |
| POST | `/api/enterprise/auth/accept-invitation` | `postApiEnterpriseAuthAcceptInvitation` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:273` |
| POST | `/api/enterprise/auth/demo-session` | `postApiEnterpriseAuthDemoSession` | Identity and Access | 3 | `server/api/enterpriseIdentityAccessRoutes.ts:297` |
| POST | `/api/enterprise/auth/sso-session` | `postApiEnterpriseAuthSsoSession` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:321` |
| PATCH | `/api/enterprise/billing/plan` | `patchApiEnterpriseBillingPlan` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:289` |
| PATCH | `/api/enterprise/branding` | `patchApiEnterpriseBranding` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:220` |
| POST | `/api/enterprise/classrooms` | `postApiEnterpriseClassrooms` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:58` |
| PATCH | `/api/enterprise/compliance/policies/:id` | `patchApiEnterpriseCompliancePoliciesById` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:310` |
| POST | `/api/enterprise/compliance/violations/:id/acknowledge` | `postApiEnterpriseComplianceViolationsByIdAcknowledge` | Security and Governance | 0 | `server/api/enterpriseGovernanceRoutes.ts:337` |
| PATCH | `/api/enterprise/compliance/violations/:id/status` | `patchApiEnterpriseComplianceViolationsByIdStatus` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:405` |
| POST | `/api/enterprise/compliance/violations/work-orders` | `postApiEnterpriseComplianceViolationsWorkOrders` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:354` |
| GET | `/api/enterprise/continuity` | `getApiEnterpriseContinuity` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:251` |
| GET | `/api/enterprise/curriculum/coverage` | `getApiEnterpriseCurriculumCoverage` | Learning Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:162` |
| POST | `/api/enterprise/curriculum/standards` | `postApiEnterpriseCurriculumStandards` | Learning Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:176` |
| PATCH | `/api/enterprise/curriculum/standards/:id` | `patchApiEnterpriseCurriculumStandardsById` | Learning Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:200` |
| POST | `/api/enterprise/customer-success/health-review` | `postApiEnterpriseCustomerSuccessHealthReview` | Launch Operations | 1 | `server/api/enterpriseLaunchOperationsRoutes.ts:176` |
| PATCH | `/api/enterprise/customer-success/milestones/:id` | `patchApiEnterpriseCustomerSuccessMilestonesById` | Launch Operations | 1 | `server/api/enterpriseLaunchOperationsRoutes.ts:190` |
| POST | `/api/enterprise/data-governance/exports` | `postApiEnterpriseDataGovernanceExports` | Security and Governance | 1 | `server/api/enterpriseDataGovernanceRoutes.ts:28` |
| POST | `/api/enterprise/data-governance/retention-runs` | `postApiEnterpriseDataGovernanceRetentionRuns` | Security and Governance | 1 | `server/api/enterpriseDataGovernanceRoutes.ts:52` |
| POST | `/api/enterprise/data-governance/subject-requests` | `postApiEnterpriseDataGovernanceSubjectRequests` | Security and Governance | 1 | `server/api/enterpriseDataGovernanceRoutes.ts:73` |
| PATCH | `/api/enterprise/data-governance/subject-requests/:id` | `patchApiEnterpriseDataGovernanceSubjectRequestsById` | Security and Governance | 1 | `server/api/enterpriseDataGovernanceRoutes.ts:97` |
| GET | `/api/enterprise/district-launch-console` | `getApiEnterpriseDistrictLaunchConsole` | Enterprise | 1 | `server/api/enterpriseOverviewRoutes.ts:255` |
| POST | `/api/enterprise/district-launch-console/actions` | `postApiEnterpriseDistrictLaunchConsoleActions` | Enterprise | 1 | `server/api/enterpriseOverviewRoutes.ts:365` |
| PATCH | `/api/enterprise/export-policy` | `patchApiEnterpriseExportPolicy` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:241` |
| PATCH | `/api/enterprise/implementation-checklist/:id` | `patchApiEnterpriseImplementationChecklistById` | Launch Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:60` |
| GET | `/api/enterprise/implementation-readiness` | `getApiEnterpriseImplementationReadiness` | Launch Operations | 0 | `server/api/enterpriseOverviewRoutes.ts:227` |
| POST | `/api/enterprise/implementation/activate` | `postApiEnterpriseImplementationActivate` | Launch Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:87` |
| POST | `/api/enterprise/implementation/launch-approval-hardening` | `postApiEnterpriseImplementationLaunchApprovalHardening` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:293` |
| POST | `/api/enterprise/implementation/launch-approval/work-orders` | `postApiEnterpriseImplementationLaunchApprovalWorkOrders` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:410` |
| GET | `/api/enterprise/implementation/launch-evidence` | `getApiEnterpriseImplementationLaunchEvidence` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:241` |
| POST | `/api/enterprise/implementation/launch-readiness-hardening` | `postApiEnterpriseImplementationLaunchReadinessHardening` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:269` |
| POST | `/api/enterprise/implementation/sign-off` | `postApiEnterpriseImplementationSignOff` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:389` |
| GET | `/api/enterprise/incidents` | `getApiEnterpriseIncidents` | Launch Operations | 2 | `server/api/enterpriseLaunchOperationsRoutes.ts:90` |
| POST | `/api/enterprise/incidents` | `postApiEnterpriseIncidents` | Launch Operations | 0 | `server/api/enterpriseLaunchOperationsRoutes.ts:104` |
| PATCH | `/api/enterprise/incidents/:incidentId` | `patchApiEnterpriseIncidentsByIncidentId` | Launch Operations | 1 | `server/api/enterpriseLaunchOperationsRoutes.ts:125` |
| POST | `/api/enterprise/invitations` | `postApiEnterpriseInvitations` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:235` |
| POST | `/api/enterprise/invitations/:id/revoke` | `postApiEnterpriseInvitationsByIdRevoke` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:259` |
| PATCH | `/api/enterprise/launch-operations-policy` | `patchApiEnterpriseLaunchOperationsPolicy` | Launch Operations | 1 | `server/api/enterpriseGovernanceRoutes.ts:265` |
| GET | `/api/enterprise/launch-work-orders` | `getApiEnterpriseLaunchWorkOrders` | Launch Operations | 1 | `server/api/enterpriseLaunchOperationsRoutes.ts:34` |
| PATCH | `/api/enterprise/launch-work-orders/:id` | `patchApiEnterpriseLaunchWorkOrdersById` | Launch Operations | 3 | `server/api/enterpriseLaunchOperationsRoutes.ts:149` |
| POST | `/api/enterprise/launch-work-orders/sla-monitor` | `postApiEnterpriseLaunchWorkOrdersSlaMonitor` | Launch Operations | 0 | `server/api/enterpriseLaunchOperationsRoutes.ts:69` |
| POST | `/api/enterprise/launch-work-orders/sla-review` | `postApiEnterpriseLaunchWorkOrdersSlaReview` | Launch Operations | 0 | `server/api/enterpriseLaunchOperationsRoutes.ts:48` |
| GET | `/api/enterprise/legal-privacy` | `getApiEnterpriseLegalPrivacy` | Security and Governance | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:265` |
| GET | `/api/enterprise/lms-sync-queue` | `getApiEnterpriseLmsSyncQueue` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:161` |
| POST | `/api/enterprise/lms-sync-runs/:id/retry` | `postApiEnterpriseLmsSyncRunsByIdRetry` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:365` |
| POST | `/api/enterprise/lms/readiness-hardening` | `postApiEnterpriseLmsReadinessHardening` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:175` |
| POST | `/api/enterprise/organization-units` | `postApiEnterpriseOrganizationUnits` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:433` |
| PATCH | `/api/enterprise/organization-units/:id` | `patchApiEnterpriseOrganizationUnitsById` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:457` |
| GET | `/api/enterprise/procurement-readiness` | `getApiEnterpriseProcurementReadiness` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:307` |
| GET | `/api/enterprise/progress-analytics` | `getApiEnterpriseProgressAnalytics` | Enterprise | 1 | `server/api/enterpriseOverviewRoutes.ts:148` |
| POST | `/api/enterprise/renewal/readiness-hardening` | `postApiEnterpriseRenewalReadinessHardening` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:341` |
| POST | `/api/enterprise/reports/exports` | `postApiEnterpriseReportsExports` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:524` |
| GET | `/api/enterprise/reports/renewal-evidence` | `getApiEnterpriseReportsRenewalEvidence` | Launch Operations | 1 | `server/api/enterpriseOverviewRoutes.ts:486` |
| GET | `/api/enterprise/reports/trust-evidence` | `getApiEnterpriseReportsTrustEvidence` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:510` |
| GET | `/api/enterprise/reports/usage` | `getApiEnterpriseReportsUsage` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:462` |
| GET | `/api/enterprise/resources/generated` | `getApiEnterpriseResourcesGenerated` | Enterprise | 1 | `server/api/enterpriseOverviewRoutes.ts:92` |
| GET | `/api/enterprise/review-tasks` | `getApiEnterpriseReviewTasks` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:590` |
| GET | `/api/enterprise/risk-register` | `getApiEnterpriseRiskRegister` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:110` |
| POST | `/api/enterprise/risk-register/remediation-plan` | `postApiEnterpriseRiskRegisterRemediationPlan` | Security and Governance | 1 | `server/api/enterpriseOverviewRoutes.ts:124` |
| PATCH | `/api/enterprise/roster/import-issues/:id` | `patchApiEnterpriseRosterImportIssuesById` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:176` |
| POST | `/api/enterprise/roster/imports` | `postApiEnterpriseRosterImports` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:100` |
| POST | `/api/enterprise/roster/sync-jobs` | `postApiEnterpriseRosterSyncJobs` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:129` |
| POST | `/api/enterprise/roster/sync-jobs/:id/run` | `postApiEnterpriseRosterSyncJobsByIdRun` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:150` |
| PATCH | `/api/enterprise/security-policy` | `patchApiEnterpriseSecurityPolicy` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:196` |
| POST | `/api/enterprise/security/access-review-hardening` | `postApiEnterpriseSecurityAccessReviewHardening` | Security and Governance | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:180` |
| POST | `/api/enterprise/security/ai-safety-hardening` | `postApiEnterpriseSecurityAiSafetyHardening` | Security and Governance | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:213` |
| POST | `/api/enterprise/security/data-governance-hardening` | `postApiEnterpriseSecurityDataGovernanceHardening` | Security and Governance | 1 | `server/api/enterpriseDataGovernanceRoutes.ts:124` |
| POST | `/api/enterprise/security/idp-directory-hardening` | `postApiEnterpriseSecurityIdpDirectoryHardening` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:359` |
| GET | `/api/enterprise/security/idp-directory-readiness` | `getApiEnterpriseSecurityIdpDirectoryReadiness` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:345` |
| POST | `/api/enterprise/security/idp-directory-sync` | `postApiEnterpriseSecurityIdpDirectorySync` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:389` |
| POST | `/api/enterprise/security/idp-directory-sync/events/:eventId/retry` | `postApiEnterpriseSecurityIdpDirectorySyncEventsByEventIdRetry` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:470` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs` | `postApiEnterpriseSecurityIdpDirectorySyncJobs` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:415` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs/:jobId/run` | `postApiEnterpriseSecurityIdpDirectorySyncJobsByJobIdRun` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:439` |
| POST | `/api/enterprise/security/idp-directory-sync/webhook/:jobId` | `postApiEnterpriseSecurityIdpDirectorySyncWebhookByJobId` | Identity and Access | 0 | `server/api/enterpriseIdentityAccessRoutes.ts:500` |
| POST | `/api/enterprise/security/policy-readiness-hardening` | `postApiEnterpriseSecurityPolicyReadinessHardening` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:381` |
| POST | `/api/enterprise/security/sso-claim-mappings` | `postApiEnterpriseSecuritySsoClaimMappings` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:146` |
| POST | `/api/enterprise/security/sso-claims/evaluate` | `postApiEnterpriseSecuritySsoClaimsEvaluate` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:175` |
| POST | `/api/enterprise/security/sso-hardening` | `postApiEnterpriseSecuritySsoHardening` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:117` |
| GET | `/api/enterprise/security/sso-readiness` | `getApiEnterpriseSecuritySsoReadiness` | Security and Governance | 1 | `server/api/enterpriseGovernanceRoutes.ts:103` |
| GET | `/api/enterprise/service-health` | `getApiEnterpriseServiceHealth` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:237` |
| POST | `/api/enterprise/sessions/:id/revoke` | `postApiEnterpriseSessionsByIdRevoke` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:108` |
| GET | `/api/enterprise/snapshot` | `getApiEnterpriseSnapshot` | Enterprise | 1 | `server/api/enterpriseOverviewRoutes.ts:64` |
| PATCH | `/api/enterprise/sso` | `patchApiEnterpriseSso` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:82` |
| POST | `/api/enterprise/students` | `postApiEnterpriseStudents` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:79` |
| GET | `/api/enterprise/students/:studentId/assignments` | `getApiEnterpriseStudentsByStudentIdAssignments` | Roster | 1 | `server/api/enterpriseOverviewRoutes.ts:548` |
| POST | `/api/enterprise/submissions/:id/review` | `postApiEnterpriseSubmissionsByIdReview` | Learning Operations | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:518` |
| GET | `/api/enterprise/support-sla` | `getApiEnterpriseSupportSla` | Enterprise | 1 | `server/api/enterpriseLearningOperationsRoutes.ts:279` |
| POST | `/api/enterprise/teacher-seats` | `postApiEnterpriseTeacherSeats` | Roster | 1 | `server/api/enterpriseRosterRoutes.ts:37` |
| POST | `/api/enterprise/templates` | `postApiEnterpriseTemplates` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:38` |
| POST | `/api/enterprise/templates/:id/assign` | `postApiEnterpriseTemplatesByIdAssign` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:157` |
| PATCH | `/api/enterprise/templates/:id/governance` | `patchApiEnterpriseTemplatesByIdGovernance` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:202` |
| GET | `/api/enterprise/templates/:id/lineage` | `getApiEnterpriseTemplatesByIdLineage` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:89` |
| POST | `/api/enterprise/templates/:id/rollback` | `postApiEnterpriseTemplatesByIdRollback` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:130` |
| POST | `/api/enterprise/templates/:id/use` | `postApiEnterpriseTemplatesByIdUse` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:62` |
| POST | `/api/enterprise/templates/:id/versions` | `postApiEnterpriseTemplatesByIdVersions` | Learning Operations | 1 | `server/api/enterpriseTemplateRoutes.ts:103` |
| POST | `/api/enterprise/users/:userId/deprovision` | `postApiEnterpriseUsersByUserIdDeprovision` | Identity and Access | 1 | `server/api/enterpriseIdentityAccessRoutes.ts:205` |
| POST | `/api/enterprise/workspace-mode` | `postApiEnterpriseWorkspaceMode` | Enterprise | 1 | `server/api/enterpriseGovernanceRoutes.ts:61` |
| POST | `/api/generate-resource` | `postApiGenerateResource` | Resource Generation | 1 | `server/api/resourceGenerationRoutes.ts:97` |
| GET | `/health` | `getHealth` | Operations | 0 | `server/api/generate-resource.ts:48` |
| GET | `/metrics` | `getMetrics` | Enterprise | 0 | `server/api/generate-resource.ts:52` |
| GET | `/ready` | `getReady` | Operations | 0 | `server/api/generate-resource.ts:65` |
