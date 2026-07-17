# Enterprise API Coverage

Generated from `server/api` route registrations and enterprise/resource client calls.

- Server endpoints: 138
- Client references matched: 138
- Server-only endpoints: 2
- Client-facing endpoints without client references: 0
- Unknown client references: 0

| Method | Path | Operation | Tag | Client refs | Notes | Source |
| --- | --- | --- | --- | ---: | --- | --- |
| POST | `/api/enterprise/access-control/reviews` | `postApiEnterpriseAccessControlReviews` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:198` |
| POST | `/api/enterprise/access-control/reviews/:id/complete` | `postApiEnterpriseAccessControlReviewsByIdComplete` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:225` |
| PATCH | `/api/enterprise/access-control/roles/:role` | `patchApiEnterpriseAccessControlRolesByRole` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:135` |
| PATCH | `/api/enterprise/access-control/users/:userId/roles` | `patchApiEnterpriseAccessControlUsersByUserIdRoles` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:169` |
| GET | `/api/enterprise/accessibility` | `getApiEnterpriseAccessibility` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:404` |
| PATCH | `/api/enterprise/admin-notifications/:id` | `patchApiEnterpriseAdminNotificationsById` | Enterprise | 1 |  | `server/api/enterpriseRosterRoutes.ts:289` |
| POST | `/api/enterprise/adoption/readiness-hardening` | `postApiEnterpriseAdoptionReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:348` |
| GET | `/api/enterprise/ai-safety/evaluations` | `getApiEnterpriseAiSafetyEvaluations` | AI Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:307` |
| GET | `/api/enterprise/ai/budget` | `getApiEnterpriseAiBudget` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:521` |
| GET | `/api/enterprise/ai/evaluation-regressions` | `getApiEnterpriseAiEvaluationRegressions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:561` |
| GET | `/api/enterprise/ai/jobs` | `getApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:715` |
| POST | `/api/enterprise/ai/jobs` | `postApiEnterpriseAiJobs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:997` |
| GET | `/api/enterprise/ai/jobs/:id` | `getApiEnterpriseAiJobsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:739` |
| GET | `/api/enterprise/ai/media-assets` | `getApiEnterpriseAiMediaAssets` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:753` |
| DELETE | `/api/enterprise/ai/media-assets/:id` | `deleteApiEnterpriseAiMediaAssetsById` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:852` |
| GET | `/api/enterprise/ai/media-assets/:id/access` | `getApiEnterpriseAiMediaAssetsByIdAccess` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:777` |
| POST | `/api/enterprise/ai/media-assets/:id/quarantine` | `postApiEnterpriseAiMediaAssetsByIdQuarantine` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:812` |
| GET | `/api/enterprise/ai/model-configs` | `getApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:640` |
| PUT | `/api/enterprise/ai/model-configs` | `putApiEnterpriseAiModelConfigs` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:665` |
| POST | `/api/enterprise/ai/model-configs/:id/rollback` | `postApiEnterpriseAiModelConfigsByIdRollback` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:689` |
| GET | `/api/enterprise/ai/operations-evidence` | `getApiEnterpriseAiOperationsEvidence` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:578` |
| GET | `/api/enterprise/ai/outbox-events` | `getApiEnterpriseAiOutboxEvents` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:892` |
| POST | `/api/enterprise/ai/outbox-events/:id/retry` | `postApiEnterpriseAiOutboxEventsByIdRetry` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:960` |
| POST | `/api/enterprise/ai/outbox-events/dispatch` | `postApiEnterpriseAiOutboxEventsDispatch` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:917` |
| GET | `/api/enterprise/ai/policy-decisions` | `getApiEnterpriseAiPolicyDecisions` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:616` |
| GET | `/api/enterprise/ai/provider-credentials` | `getApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:477` |
| PUT | `/api/enterprise/ai/provider-credentials` | `putApiEnterpriseAiProviderCredentials` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:495` |
| GET | `/api/enterprise/ai/provider-observability` | `getApiEnterpriseAiProviderObservability` | AI Operations | 1 |  | `server/api/enterpriseAiRoutes.ts:537` |
| POST | `/api/enterprise/ai/webhooks/fal` | `postApiEnterpriseAiWebhooksFal` | AI Operations | 0 | fal.ai provider callback endpoint consumed by external webhook delivery. | `server/api/enterpriseAiRoutes.ts:1062` |
| GET | `/api/enterprise/analytics` | `getApiEnterpriseAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:94` |
| POST | `/api/enterprise/approvals` | `postApiEnterpriseApprovals` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:736` |
| POST | `/api/enterprise/approvals/:id/status` | `postApiEnterpriseApprovalsByIdStatus` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:305` |
| POST | `/api/enterprise/assignments` | `postApiEnterpriseAssignments` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:225` |
| POST | `/api/enterprise/assignments/:id/delivery` | `postApiEnterpriseAssignmentsByIdDelivery` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:537` |
| POST | `/api/enterprise/assignments/:id/lms-sync` | `postApiEnterpriseAssignmentsByIdLmsSync` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:432` |
| PUT | `/api/enterprise/assignments/:id/rubric` | `putApiEnterpriseAssignmentsByIdRubric` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:600` |
| POST | `/api/enterprise/assignments/:id/submissions` | `postApiEnterpriseAssignmentsByIdSubmissions` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:650` |
| GET | `/api/enterprise/audit-log` | `getApiEnterpriseAuditLog` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:483` |
| GET | `/api/enterprise/audit-log/integrity` | `getApiEnterpriseAuditLogIntegrity` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:497` |
| POST | `/api/enterprise/auth/accept-invitation` | `postApiEnterpriseAuthAcceptInvitation` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:375` |
| POST | `/api/enterprise/auth/demo-session` | `postApiEnterpriseAuthDemoSession` | Identity and Access | 2 |  | `server/api/enterpriseIdentityAccessRoutes.ts:417` |
| POST | `/api/enterprise/auth/sso-session` | `postApiEnterpriseAuthSsoSession` | Identity and Access | 2 |  | `server/api/enterpriseIdentityAccessRoutes.ts:443` |
| PATCH | `/api/enterprise/billing/plan` | `patchApiEnterpriseBillingPlan` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:367` |
| PATCH | `/api/enterprise/branding` | `patchApiEnterpriseBranding` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:280` |
| POST | `/api/enterprise/classrooms` | `postApiEnterpriseClassrooms` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:81` |
| PATCH | `/api/enterprise/compliance/policies/:id` | `patchApiEnterpriseCompliancePoliciesById` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:394` |
| POST | `/api/enterprise/compliance/violations/:id/acknowledge` | `postApiEnterpriseComplianceViolationsByIdAcknowledge` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:426` |
| PATCH | `/api/enterprise/compliance/violations/:id/status` | `patchApiEnterpriseComplianceViolationsByIdStatus` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:517` |
| POST | `/api/enterprise/compliance/violations/work-orders` | `postApiEnterpriseComplianceViolationsWorkOrders` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:456` |
| GET | `/api/enterprise/continuity` | `getApiEnterpriseContinuity` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:362` |
| GET | `/api/enterprise/curriculum/coverage` | `getApiEnterpriseCurriculumCoverage` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:181` |
| POST | `/api/enterprise/curriculum/standards` | `postApiEnterpriseCurriculumStandards` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:195` |
| PATCH | `/api/enterprise/curriculum/standards/:id` | `patchApiEnterpriseCurriculumStandardsById` | Learning Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:222` |
| POST | `/api/enterprise/customer-success/health-review` | `postApiEnterpriseCustomerSuccessHealthReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:249` |
| PATCH | `/api/enterprise/customer-success/milestones/:id` | `patchApiEnterpriseCustomerSuccessMilestonesById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:274` |
| POST | `/api/enterprise/data-governance/exports` | `postApiEnterpriseDataGovernanceExports` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:51` |
| POST | `/api/enterprise/data-governance/retention-runs` | `postApiEnterpriseDataGovernanceRetentionRuns` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:92` |
| POST | `/api/enterprise/data-governance/subject-requests` | `postApiEnterpriseDataGovernanceSubjectRequests` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:133` |
| PATCH | `/api/enterprise/data-governance/subject-requests/:id` | `patchApiEnterpriseDataGovernanceSubjectRequestsById` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:164` |
| GET | `/api/enterprise/district-launch-console` | `getApiEnterpriseDistrictLaunchConsole` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:280` |
| POST | `/api/enterprise/district-launch-console/actions` | `postApiEnterpriseDistrictLaunchConsoleActions` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:402` |
| PATCH | `/api/enterprise/export-policy` | `patchApiEnterpriseExportPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:309` |
| PATCH | `/api/enterprise/implementation-checklist/:id` | `patchApiEnterpriseImplementationChecklistById` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:85` |
| GET | `/api/enterprise/implementation-readiness` | `getApiEnterpriseImplementationReadiness` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:252` |
| POST | `/api/enterprise/implementation/activate` | `postApiEnterpriseImplementationActivate` | Launch Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:115` |
| POST | `/api/enterprise/implementation/launch-approval-hardening` | `postApiEnterpriseImplementationLaunchApprovalHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:321` |
| POST | `/api/enterprise/implementation/launch-approval/work-orders` | `postApiEnterpriseImplementationLaunchApprovalWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:456` |
| GET | `/api/enterprise/implementation/launch-evidence` | `getApiEnterpriseImplementationLaunchEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:266` |
| POST | `/api/enterprise/implementation/launch-readiness-hardening` | `postApiEnterpriseImplementationLaunchReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:294` |
| POST | `/api/enterprise/implementation/sign-off` | `postApiEnterpriseImplementationSignOff` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:429` |
| GET | `/api/enterprise/incidents` | `getApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:132` |
| POST | `/api/enterprise/incidents` | `postApiEnterpriseIncidents` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:150` |
| PATCH | `/api/enterprise/incidents/:incidentId` | `patchApiEnterpriseIncidentsByIncidentId` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:181` |
| POST | `/api/enterprise/invitations` | `postApiEnterpriseInvitations` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:315` |
| POST | `/api/enterprise/invitations/:id/revoke` | `postApiEnterpriseInvitationsByIdRevoke` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:352` |
| PATCH | `/api/enterprise/launch-operations-policy` | `patchApiEnterpriseLaunchOperationsPolicy` | Launch Operations | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:338` |
| GET | `/api/enterprise/launch-work-orders` | `getApiEnterpriseLaunchWorkOrders` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:52` |
| PATCH | `/api/enterprise/launch-work-orders/:id` | `patchApiEnterpriseLaunchWorkOrdersById` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:215` |
| POST | `/api/enterprise/launch-work-orders/sla-monitor` | `postApiEnterpriseLaunchWorkOrdersSlaMonitor` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:101` |
| POST | `/api/enterprise/launch-work-orders/sla-review` | `postApiEnterpriseLaunchWorkOrdersSlaReview` | Launch Operations | 1 |  | `server/api/enterpriseLaunchOperationsRoutes.ts:70` |
| GET | `/api/enterprise/legal-privacy` | `getApiEnterpriseLegalPrivacy` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:376` |
| GET | `/api/enterprise/lms-sync-queue` | `getApiEnterpriseLmsSyncQueue` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:266` |
| POST | `/api/enterprise/lms-sync-runs/:id/retry` | `postApiEnterpriseLmsSyncRunsByIdRetry` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:492` |
| POST | `/api/enterprise/lms/readiness-hardening` | `postApiEnterpriseLmsReadinessHardening` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:280` |
| POST | `/api/enterprise/organization-units` | `postApiEnterpriseOrganizationUnits` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:550` |
| PATCH | `/api/enterprise/organization-units/:id` | `patchApiEnterpriseOrganizationUnitsById` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:579` |
| GET | `/api/enterprise/procurement-readiness` | `getApiEnterpriseProcurementReadiness` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:418` |
| GET | `/api/enterprise/progress-analytics` | `getApiEnterpriseProgressAnalytics` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:167` |
| POST | `/api/enterprise/renewal/readiness-hardening` | `postApiEnterpriseRenewalReadinessHardening` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:375` |
| POST | `/api/enterprise/reports/exports` | `postApiEnterpriseReportsExports` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:573` |
| GET | `/api/enterprise/reports/renewal-evidence` | `getApiEnterpriseReportsRenewalEvidence` | Launch Operations | 1 |  | `server/api/enterpriseOverviewRoutes.ts:535` |
| GET | `/api/enterprise/reports/trust-evidence` | `getApiEnterpriseReportsTrustEvidence` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:559` |
| GET | `/api/enterprise/reports/usage` | `getApiEnterpriseReportsUsage` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:511` |
| GET | `/api/enterprise/resources/generated` | `getApiEnterpriseResourcesGenerated` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:108` |
| GET | `/api/enterprise/review-tasks` | `getApiEnterpriseReviewTasks` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:763` |
| GET | `/api/enterprise/risk-register` | `getApiEnterpriseRiskRegister` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:126` |
| POST | `/api/enterprise/risk-register/remediation-plan` | `postApiEnterpriseRiskRegisterRemediationPlan` | Security and Governance | 1 |  | `server/api/enterpriseOverviewRoutes.ts:140` |
| PATCH | `/api/enterprise/roster/import-issues/:id` | `patchApiEnterpriseRosterImportIssuesById` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:255` |
| POST | `/api/enterprise/roster/imports` | `postApiEnterpriseRosterImports` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:135` |
| POST | `/api/enterprise/roster/sync-jobs` | `postApiEnterpriseRosterSyncJobs` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:168` |
| POST | `/api/enterprise/roster/sync-jobs/:id/run` | `postApiEnterpriseRosterSyncJobsByIdRun` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:205` |
| PATCH | `/api/enterprise/security-policy` | `patchApiEnterpriseSecurityPolicy` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:251` |
| POST | `/api/enterprise/security/access-review-hardening` | `postApiEnterpriseSecurityAccessReviewHardening` | Security and Governance | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:255` |
| POST | `/api/enterprise/security/ai-safety-hardening` | `postApiEnterpriseSecurityAiSafetyHardening` | Security and Governance | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:321` |
| POST | `/api/enterprise/security/data-governance-hardening` | `postApiEnterpriseSecurityDataGovernanceHardening` | Security and Governance | 1 |  | `server/api/enterpriseDataGovernanceRoutes.ts:198` |
| POST | `/api/enterprise/security/idp-directory-hardening` | `postApiEnterpriseSecurityIdpDirectoryHardening` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:488` |
| GET | `/api/enterprise/security/idp-directory-readiness` | `getApiEnterpriseSecurityIdpDirectoryReadiness` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:474` |
| POST | `/api/enterprise/security/idp-directory-sync` | `postApiEnterpriseSecurityIdpDirectorySync` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:524` |
| POST | `/api/enterprise/security/idp-directory-sync/events/:eventId/retry` | `postApiEnterpriseSecurityIdpDirectorySyncEventsByEventIdRetry` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:650` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs` | `postApiEnterpriseSecurityIdpDirectorySyncJobs` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:567` |
| POST | `/api/enterprise/security/idp-directory-sync/jobs/:jobId/run` | `postApiEnterpriseSecurityIdpDirectorySyncJobsByJobIdRun` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:602` |
| POST | `/api/enterprise/security/idp-directory-sync/webhook/:jobId` | `postApiEnterpriseSecurityIdpDirectorySyncWebhookByJobId` | Identity and Access | 0 | Identity provider directory sync callback consumed by external webhook delivery. | `server/api/enterpriseIdentityAccessRoutes.ts:704` |
| POST | `/api/enterprise/security/policy-readiness-hardening` | `postApiEnterpriseSecurityPolicyReadinessHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:488` |
| POST | `/api/enterprise/security/sso-claim-mappings` | `postApiEnterpriseSecuritySsoClaimMappings` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:186` |
| POST | `/api/enterprise/security/sso-claims/evaluate` | `postApiEnterpriseSecuritySsoClaimsEvaluate` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:220` |
| POST | `/api/enterprise/security/sso-hardening` | `postApiEnterpriseSecuritySsoHardening` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:152` |
| GET | `/api/enterprise/security/sso-readiness` | `getApiEnterpriseSecuritySsoReadiness` | Security and Governance | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:134` |
| GET | `/api/enterprise/service-health` | `getApiEnterpriseServiceHealth` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:348` |
| POST | `/api/enterprise/session-policy-exceptions/:id/status` | `postApiEnterpriseSessionPolicyExceptionsByIdStatus` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:195` |
| POST | `/api/enterprise/sessions/:id/policy-exception-approvals` | `postApiEnterpriseSessionsByIdPolicyExceptionApprovals` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:165` |
| POST | `/api/enterprise/sessions/:id/revoke` | `postApiEnterpriseSessionsByIdRevoke` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:142` |
| GET | `/api/enterprise/snapshot` | `getApiEnterpriseSnapshot` | Enterprise | 1 |  | `server/api/enterpriseOverviewRoutes.ts:80` |
| PATCH | `/api/enterprise/sso` | `patchApiEnterpriseSso` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:107` |
| POST | `/api/enterprise/students` | `postApiEnterpriseStudents` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:108` |
| GET | `/api/enterprise/students/:studentId/assignments` | `getApiEnterpriseStudentsByStudentIdAssignments` | Roster | 1 |  | `server/api/enterpriseOverviewRoutes.ts:610` |
| POST | `/api/enterprise/submissions/:id/review` | `postApiEnterpriseSubmissionsByIdReview` | Learning Operations | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:685` |
| GET | `/api/enterprise/support-sla` | `getApiEnterpriseSupportSla` | Enterprise | 1 |  | `server/api/enterpriseLearningOperationsRoutes.ts:390` |
| POST | `/api/enterprise/teacher-seats` | `postApiEnterpriseTeacherSeats` | Roster | 1 |  | `server/api/enterpriseRosterRoutes.ts:54` |
| POST | `/api/enterprise/templates` | `postApiEnterpriseTemplates` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:68` |
| POST | `/api/enterprise/templates/:id/assign` | `postApiEnterpriseTemplatesByIdAssign` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:219` |
| PATCH | `/api/enterprise/templates/:id/governance` | `patchApiEnterpriseTemplatesByIdGovernance` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:271` |
| GET | `/api/enterprise/templates/:id/lineage` | `getApiEnterpriseTemplatesByIdLineage` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:133` |
| POST | `/api/enterprise/templates/:id/rollback` | `postApiEnterpriseTemplatesByIdRollback` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:185` |
| POST | `/api/enterprise/templates/:id/use` | `postApiEnterpriseTemplatesByIdUse` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:99` |
| POST | `/api/enterprise/templates/:id/versions` | `postApiEnterpriseTemplatesByIdVersions` | Learning Operations | 1 |  | `server/api/enterpriseTemplateRoutes.ts:151` |
| POST | `/api/enterprise/users/:userId/deprovision` | `postApiEnterpriseUsersByUserIdDeprovision` | Identity and Access | 1 |  | `server/api/enterpriseIdentityAccessRoutes.ts:281` |
| POST | `/api/enterprise/workspace-mode` | `postApiEnterpriseWorkspaceMode` | Enterprise | 1 |  | `server/api/enterpriseGovernanceRoutes.ts:80` |
| POST | `/api/generate-resource` | `postApiGenerateResource` | Resource Generation | 1 |  | `server/api/resourceGenerationRoutes.ts:284` |
