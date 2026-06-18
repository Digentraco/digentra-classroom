import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AssignmentDeliveryReadiness,
  EnterpriseSnapshot,
  IdentityProviderDirectoryAdapter,
  LaunchReadinessReport,
  SsoConfiguration,
  TenantAccount,
  TenantSecurityPolicy
} from "../../src/features/enterprise/types";
import { computeAssignmentDeliveryReadiness } from "./enterpriseAssignmentDelivery";
import {
  normalizeAssignmentRubric,
  normalizeEnterpriseAssignments
} from "./enterpriseAssignmentRubricNormalization";
import {
  normalizeClassroomGroups,
  normalizeStudentAccounts,
  normalizeTeacherSeats
} from "./enterpriseCoreDirectoryNormalization";
import { normalizeCustomerSuccessPlan } from "./enterpriseCustomerSuccessPlan";
import { normalizeDataSubjectRequests } from "./enterpriseDataSubjectRequestNormalization";
import { normalizeEnterpriseAccessibilityArtifacts } from "./enterpriseAccessibility";
import {
  normalizeEnterpriseContinuityBackups,
  normalizeEnterpriseRestoreDrills
} from "./enterpriseContinuity";
import { normalizeEnterpriseGovernanceRecords } from "./enterpriseGovernanceRecordNormalization";
import { normalizeEnterpriseInvitations } from "./enterpriseInvitationNormalization";
import { normalizeEnterpriseLegalDocuments } from "./enterpriseLegalPrivacy";
import { normalizeEnterpriseServiceHealthChecks } from "./enterpriseServiceHealth";
import { normalizeEnterpriseSessions } from "./enterpriseSessionNormalization";
import { normalizeEnterpriseSupportCases } from "./enterpriseSupportSla";
import {
  computeImplementationSummary,
  normalizeImplementationChecklist
} from "./enterpriseImplementationChecklistNormalization";
import {
  normalizeIdentityProviderDirectoryEventQueue,
  normalizeIdentityProviderDirectorySyncJobs
} from "./enterpriseIdpDirectoryEvents";
import { normalizeLaunchOperationsPolicy } from "./enterpriseLaunchOperations";
import { normalizeLmsSyncRuns } from "./enterpriseLmsSync";
import {
  normalizeAdminNotifications,
  normalizeDataExports,
  normalizePlanLimitEvents,
  normalizeReportExports,
  normalizeRetentionRuns
} from "./enterpriseOperationalRecordsNormalization";
import { computePlanUsage } from "./enterprisePlanUsage";
import {
  normalizeCompliancePolicies,
  normalizeRoleMatrix
} from "./enterpriseRbacPolicyNormalization";
import {
  normalizeRosterImportIssueQueue,
  normalizeRosterImportRuns,
  normalizeRosterSyncJobs,
  normalizeRosterSyncRuns
} from "./enterpriseRosterStateNormalization";
import { normalizeReviewTasks } from "./enterpriseReviewTasks";
import {
  normalizeAiSafetyEvaluations
} from "./enterpriseAiSafety";
import { normalizeSsoClaimMappings } from "./enterpriseIdentityNormalization";
import { normalizeStudentSubmissions } from "./enterpriseStudentSubmissionNormalization";
import { applySubmissionSummaries } from "./enterpriseSubmissionSummaries";
import { normalizeTemplateLibrary } from "./enterpriseTemplateNormalization";
import { computeTenantHealth } from "./enterpriseTenantHealth";

export interface EnterpriseSnapshotNormalizationDependencies {
  computeLaunchReadiness: (snapshot: EnterpriseSnapshot) => LaunchReadinessReport;
  defaultOrganizationUnitId: (snapshot: Partial<EnterpriseSnapshot>) => string | undefined;
  hashWebhookSecret: (secret: string) => string;
  identityProviderDirectoryAdapterFromName: (
    providerName: string
  ) => IdentityProviderDirectoryAdapter;
  normalizeAccessReviews: (
    reviews: EnterpriseSnapshot["accessReviews"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["accessReviews"];
  normalizeBranding: (
    branding: Partial<EnterpriseSnapshot["branding"]> | undefined
  ) => EnterpriseSnapshot["branding"];
  normalizeCurriculumStandards: (
    standards: EnterpriseSnapshot["curriculumStandards"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["curriculumStandards"];
  normalizeEnterpriseIncidents: (
    incidents: EnterpriseSnapshot["enterpriseIncidents"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["enterpriseIncidents"];
  normalizeExportPolicy: (
    policy: Partial<EnterpriseSnapshot["exportPolicy"]> | undefined
  ) => EnterpriseSnapshot["exportPolicy"];
  normalizeLaunchSlaDigests: (
    digests: EnterpriseSnapshot["launchSlaDigests"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["launchSlaDigests"];
  normalizeLaunchWorkOrders: (
    workOrders: EnterpriseSnapshot["launchWorkOrders"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["launchWorkOrders"];
  normalizeOrganizationUnits: (
    organizationUnits: EnterpriseSnapshot["organizationUnits"] | undefined,
    tenantId?: string
  ) => EnterpriseSnapshot["organizationUnits"];
  normalizeTenant: (tenant: Partial<TenantAccount> | undefined) => TenantAccount;
  templateVersionId: (templateId: string, version: number) => string;
  webhookSecretPreview: (secret: string) => string;
}

export function normalizeEnterpriseSnapshot(
  snapshot: Partial<EnterpriseSnapshot>,
  dependencies: EnterpriseSnapshotNormalizationDependencies
): EnterpriseSnapshot {
  const securityPolicy = snapshot.securityPolicy ?? enterpriseSnapshot.securityPolicy;
  const allowedEmailDomains =
    securityPolicy.allowedEmailDomains?.length
      ? securityPolicy.allowedEmailDomains
      : enterpriseSnapshot.securityPolicy.allowedEmailDomains;
  const tenant = dependencies.normalizeTenant(snapshot.tenant);
  const organizationUnits = dependencies.normalizeOrganizationUnits(
    snapshot.organizationUnits,
    tenant.id
  );
  const fallbackOrganizationUnitId = dependencies.defaultOrganizationUnitId({
    ...snapshot,
    organizationUnits
  });
  const normalizedTeachers = normalizeTeacherSeats({
    teachers: snapshot.teachers ?? enterpriseSnapshot.teachers,
    tenantId: tenant.id,
    fallbackOrganizationUnitId
  });
  const normalizedClassrooms = normalizeClassroomGroups({
    classrooms: snapshot.classrooms ?? enterpriseSnapshot.classrooms,
    tenantId: tenant.id,
    fallbackOrganizationUnitId
  });
  const normalizedCurriculumStandards = dependencies.normalizeCurriculumStandards(
    snapshot.curriculumStandards,
    tenant.id
  );
  const normalizedStudents = normalizeStudentAccounts({
    students: snapshot.students ?? enterpriseSnapshot.students,
    classrooms: normalizedClassrooms,
    tenantId: tenant.id,
    fallbackOrganizationUnitId
  });
  const normalizedAssignments = normalizeEnterpriseAssignments({
    assignments: snapshot.assignments ?? enterpriseSnapshot.assignments,
    tenantId: tenant.id
  });
  const normalizedStudentSubmissions = normalizeStudentSubmissions(
    snapshot.studentSubmissions ?? enterpriseSnapshot.studentSubmissions,
    {
      tenant,
      students: normalizedStudents,
      assignments: normalizedAssignments
    }
  );
  const summarizedAssignments = applySubmissionSummaries(
    normalizedAssignments,
    normalizedStudentSubmissions,
    normalizedClassrooms
  );
  const {
    approvals: normalizedApprovals,
    policyDecisions: normalizedPolicyDecisions,
    policyViolations: normalizedPolicyViolations
  } = normalizeEnterpriseGovernanceRecords({
    approvals: snapshot.approvals,
    fallbackApprovals: enterpriseSnapshot.approvals,
    policyDecisions: snapshot.policyDecisions,
    policyViolations: snapshot.policyViolations,
    tenantId: tenant.id
  });
  const normalizedTemplates = normalizeTemplateLibrary({
    approvals: snapshot.approvals,
    fallbackOrganizationUnitId,
    normalizeAssignmentRubric,
    organizationUnits,
    seedTemplates: enterpriseSnapshot.templates,
    templateVersionId: dependencies.templateVersionId,
    templates: snapshot.templates,
    tenantId: tenant.id
  });
  const normalizedInvitations = normalizeEnterpriseInvitations({
    fallbackInvitations: enterpriseSnapshot.invitations,
    invitations: snapshot.invitations,
    tenantId: tenant.id
  });
  const normalizedDataExports = normalizeDataExports({
    dataExports: snapshot.dataExports,
    fallbackDataExports: enterpriseSnapshot.dataExports,
    tenantId: tenant.id
  });
  const normalizedReportExports = normalizeReportExports({
    reportExports: snapshot.reportExports,
    fallbackReportExports: enterpriseSnapshot.reportExports,
    tenantId: tenant.id
  });
  const normalizedRetentionRuns = normalizeRetentionRuns({
    retentionRuns: snapshot.retentionRuns,
    fallbackRetentionRuns: enterpriseSnapshot.retentionRuns,
    tenantId: tenant.id
  });
  const normalizedRosterImportRuns = normalizeRosterImportRuns({
    runs: snapshot.rosterImportRuns,
    fallbackRuns: enterpriseSnapshot.rosterImportRuns,
    tenantId: tenant.id
  });
  const normalizedRosterSyncJobs = normalizeRosterSyncJobs({
    jobs: snapshot.rosterSyncJobs,
    fallbackJobs: enterpriseSnapshot.rosterSyncJobs,
    tenantId: tenant.id
  });
  const normalizedIdpDirectorySyncJobs = normalizeIdentityProviderDirectorySyncJobs({
    jobs: snapshot.idpDirectorySyncJobs,
    fallbackJobs: enterpriseSnapshot.idpDirectorySyncJobs,
    tenantId: tenant.id,
    adapterFromProviderName: dependencies.identityProviderDirectoryAdapterFromName,
    hashWebhookSecret: dependencies.hashWebhookSecret,
    webhookSecretPreview: dependencies.webhookSecretPreview
  });
  const normalizedIdpDirectoryEventQueue = normalizeIdentityProviderDirectoryEventQueue({
    events: snapshot.idpDirectoryEventQueue,
    fallbackEvents: enterpriseSnapshot.idpDirectoryEventQueue,
    tenantId: tenant.id,
    adapterFromProviderName: dependencies.identityProviderDirectoryAdapterFromName
  });
  const normalizedRosterSyncRuns = normalizeRosterSyncRuns({
    runs: snapshot.rosterSyncRuns,
    fallbackRuns: enterpriseSnapshot.rosterSyncRuns,
    tenantId: tenant.id
  });
  const normalizedRosterImportIssueQueue = normalizeRosterImportIssueQueue({
    issues: snapshot.rosterImportIssueQueue,
    fallbackIssues: enterpriseSnapshot.rosterImportIssueQueue,
    tenantId: tenant.id
  });
  const normalizedAdminNotifications = normalizeAdminNotifications({
    notifications: snapshot.adminNotifications,
    fallbackNotifications: enterpriseSnapshot.adminNotifications,
    tenantId: tenant.id
  });
  const normalizedAccessReviews = dependencies.normalizeAccessReviews(
    snapshot.accessReviews,
    tenant.id
  );
  const normalizedLaunchWorkOrders = dependencies.normalizeLaunchWorkOrders(
    snapshot.launchWorkOrders,
    tenant.id
  );
  const normalizedLaunchSlaDigests = dependencies.normalizeLaunchSlaDigests(
    snapshot.launchSlaDigests,
    tenant.id
  );
  const normalizedEnterpriseIncidents = dependencies.normalizeEnterpriseIncidents(
    snapshot.enterpriseIncidents,
    tenant.id
  );
  const normalizedServiceHealthChecks = normalizeEnterpriseServiceHealthChecks(
    snapshot.serviceHealthChecks,
    tenant.id
  );
  const normalizedContinuityBackups = normalizeEnterpriseContinuityBackups(
    snapshot.continuityBackups,
    tenant.id
  );
  const normalizedRestoreDrills = normalizeEnterpriseRestoreDrills(
    snapshot.restoreDrills,
    tenant.id
  );
  const normalizedLegalDocuments = normalizeEnterpriseLegalDocuments(
    snapshot.legalDocuments,
    tenant.id
  );
  const normalizedSupportCases = normalizeEnterpriseSupportCases(
    snapshot.supportCases,
    tenant.id
  );
  const normalizedAccessibilityArtifacts = normalizeEnterpriseAccessibilityArtifacts(
    snapshot.accessibilityArtifacts,
    tenant.id
  );
  const normalizedReviewTasks = normalizeReviewTasks(
    snapshot.reviewTasks,
    normalizedApprovals,
    tenant.id
  );
  const normalizedLmsSyncRuns = normalizeLmsSyncRuns(
    snapshot.lmsSyncRuns,
    {
      ...snapshot,
      assignments: summarizedAssignments,
      classrooms: normalizedClassrooms,
      integrations: snapshot.integrations ?? enterpriseSnapshot.integrations
    },
    tenant.id
  );
  const normalizedAiSafetyEvaluations = normalizeAiSafetyEvaluations(
    snapshot.aiSafetyEvaluations,
    tenant.id
  );
  const normalizedCustomerSuccessPlan = normalizeCustomerSuccessPlan(
    snapshot.customerSuccessPlan,
    tenant.id
  );
  const normalizedDataSubjectRequests = normalizeDataSubjectRequests({
    fallbackRequests: enterpriseSnapshot.dataSubjectRequests,
    requests: snapshot.dataSubjectRequests,
    students: normalizedStudents,
    tenantId: tenant.id
  });
  const normalizedImplementationChecklist = normalizeImplementationChecklist({
    checklist: snapshot.implementationChecklist,
    fallbackChecklist: enterpriseSnapshot.implementationChecklist,
    tenantId: tenant.id
  });
  const normalizedPlanLimitEvents = normalizePlanLimitEvents({
    events: snapshot.planLimitEvents,
    fallbackEvents: enterpriseSnapshot.planLimitEvents,
    tenantId: tenant.id,
    organizationUnits
  });
  const normalizedSnapshot: EnterpriseSnapshot = {
    ...enterpriseSnapshot,
    ...snapshot,
    user: {
      ...enterpriseSnapshot.user,
      ...snapshot.user,
      tenantId: snapshot.user?.tenantId ?? tenant.id
    },
    branding: dependencies.normalizeBranding(snapshot.branding),
    exportPolicy: dependencies.normalizeExportPolicy(snapshot.exportPolicy),
    launchOperationsPolicy: normalizeLaunchOperationsPolicy(snapshot.launchOperationsPolicy),
    tenant,
    organizationUnits,
    teachers: normalizedTeachers,
    students: normalizedStudents,
    classrooms: normalizedClassrooms,
    curriculumStandards: normalizedCurriculumStandards,
    assignments: summarizedAssignments,
    studentSubmissions: normalizedStudentSubmissions,
    approvals: normalizedApprovals,
    sessionPolicyExceptionApprovals:
      snapshot.sessionPolicyExceptionApprovals ?? enterpriseSnapshot.sessionPolicyExceptionApprovals,
    analytics: {
      ...enterpriseSnapshot.analytics,
      ...snapshot.analytics
    },
    integrations: snapshot.integrations ?? enterpriseSnapshot.integrations,
    lmsSyncRuns: normalizedLmsSyncRuns,
    aiSafetyEvaluations: normalizedAiSafetyEvaluations,
    sso: {
      ...enterpriseSnapshot.sso,
      ...snapshot.sso
    } as SsoConfiguration,
    ssoClaimMappings: normalizeSsoClaimMappings(
      snapshot.ssoClaimMappings,
      tenant.id,
      organizationUnits
    ),
    idpDirectorySyncJobs: normalizedIdpDirectorySyncJobs,
    idpDirectoryEventQueue: normalizedIdpDirectoryEventQueue,
    idpDirectorySyncRuns: snapshot.idpDirectorySyncRuns ?? enterpriseSnapshot.idpDirectorySyncRuns,
    securityPolicy: {
      ...enterpriseSnapshot.securityPolicy,
      ...securityPolicy,
      allowedEmailDomains
    } as TenantSecurityPolicy,
    implementationChecklist: normalizedImplementationChecklist,
    implementationSummary: computeImplementationSummary(normalizedImplementationChecklist),
    launchReadiness: snapshot.launchReadiness ?? enterpriseSnapshot.launchReadiness,
    launchSlaDigests: normalizedLaunchSlaDigests,
    enterpriseIncidents: normalizedEnterpriseIncidents,
    tenantHealth: snapshot.tenantHealth ?? enterpriseSnapshot.tenantHealth,
    serviceHealthChecks: normalizedServiceHealthChecks,
    continuityBackups: normalizedContinuityBackups,
    restoreDrills: normalizedRestoreDrills,
    legalDocuments: normalizedLegalDocuments,
    supportCases: normalizedSupportCases,
    accessibilityArtifacts: normalizedAccessibilityArtifacts,
    customerSuccessPlan: normalizedCustomerSuccessPlan,
    dataExports: normalizedDataExports,
    reportExports: normalizedReportExports,
    retentionRuns: normalizedRetentionRuns,
    dataSubjectRequests: normalizedDataSubjectRequests,
    planUsage: enterpriseSnapshot.planUsage,
    planLimitEvents: normalizedPlanLimitEvents,
    rosterImportRuns: normalizedRosterImportRuns,
    rosterSyncJobs: normalizedRosterSyncJobs,
    rosterSyncRuns: normalizedRosterSyncRuns,
    rosterImportIssueQueue: normalizedRosterImportIssueQueue,
    adminNotifications: normalizedAdminNotifications,
    launchWorkOrders: normalizedLaunchWorkOrders,
    reviewTasks: normalizedReviewTasks,
    compliancePolicies: normalizeCompliancePolicies({
      fallbackPolicies: enterpriseSnapshot.compliancePolicies,
      policies: snapshot.compliancePolicies,
      tenantId: tenant.id
    }),
    policyDecisions: normalizedPolicyDecisions,
    policyViolations: normalizedPolicyViolations,
    rolePermissions: normalizeRoleMatrix({
      matrix: snapshot.rolePermissions,
      seedRolePermissions: enterpriseSnapshot.rolePermissions
    }),
    accessReviews: normalizedAccessReviews,
    sessions: normalizeEnterpriseSessions(
      snapshot.sessions,
      {
        ...snapshot,
        teachers: normalizedTeachers,
        students: normalizedStudents
      },
      {
        fallbackSessions: enterpriseSnapshot.sessions,
        tenantId: tenant.id
      }
    ),
    invitations: normalizedInvitations,
    templates: normalizedTemplates
  };

  const snapshotWithAssignmentReadiness = {
    ...normalizedSnapshot,
    assignments: normalizedSnapshot.assignments.map((assignment) => {
      const draftAssignment = {
        ...assignment,
        deliveryStatus: assignment.deliveryStatus ?? (assignment.status === "draft" ? "not_ready" : "ready"),
        studentVisible: assignment.studentVisible ?? false,
        deliveryReadiness:
          assignment.deliveryReadiness ??
          ({
            status: assignment.status === "draft" ? "not_ready" : "ready",
            studentVisible: assignment.status !== "draft",
            resourceReady: Boolean(assignment.resource),
            approvalReady: assignment.approvalStatus === "approved",
            lmsReady: assignment.lmsSyncStatus === "synced",
            dueDateReady: true,
            blockers: [],
            warnings: [],
            recommendedActions: []
          } as AssignmentDeliveryReadiness)
      };
      const deliveryReadiness = computeAssignmentDeliveryReadiness(
        normalizedSnapshot,
        draftAssignment
      );

      return {
        ...draftAssignment,
        deliveryReadiness,
        deliveryStatus:
          draftAssignment.deliveryStatus === "closed" ? "closed" : deliveryReadiness.status,
        studentVisible: deliveryReadiness.studentVisible
      };
    })
  };

  const snapshotWithUsage = {
    ...snapshotWithAssignmentReadiness,
    planUsage: computePlanUsage(snapshotWithAssignmentReadiness)
  };
  const launchReadiness = dependencies.computeLaunchReadiness(snapshotWithUsage);

  return {
    ...snapshotWithUsage,
    launchReadiness,
    tenantHealth: computeTenantHealth({
      ...snapshotWithUsage,
      launchReadiness
    })
  };
}
