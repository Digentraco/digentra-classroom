import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseStateUpdateNormalizationDependencies {
  normalizeSnapshot: (snapshot: Partial<EnterpriseSnapshot>) => EnterpriseSnapshot;
  recomputeAnalytics: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export function normalizeEnterpriseStateForUpdate(
  nextState: EnterpriseStateFile,
  dependencies: EnterpriseStateUpdateNormalizationDependencies
): EnterpriseStateFile {
  const snapshot = dependencies.recomputeAnalytics(
    dependencies.normalizeSnapshot(nextState.snapshot)
  );

  return {
    ...nextState,
    snapshot: {
      ...snapshot,
      policyDecisions: snapshot.policyDecisions.slice(0, 500),
      policyViolations: snapshot.policyViolations.slice(0, 500),
      dataExports: snapshot.dataExports.slice(0, 500),
      reportExports: snapshot.reportExports.slice(0, 500),
      retentionRuns: snapshot.retentionRuns.slice(0, 500),
      dataSubjectRequests: snapshot.dataSubjectRequests.slice(0, 500),
      implementationChecklist: snapshot.implementationChecklist.slice(0, 500),
      planLimitEvents: snapshot.planLimitEvents.slice(0, 500),
      rosterImportRuns: snapshot.rosterImportRuns.slice(0, 500),
      rosterSyncJobs: snapshot.rosterSyncJobs.slice(0, 500),
      rosterSyncRuns: snapshot.rosterSyncRuns.slice(0, 500),
      idpDirectorySyncJobs: snapshot.idpDirectorySyncJobs.slice(0, 500),
      idpDirectoryEventQueue: snapshot.idpDirectoryEventQueue.slice(0, 500),
      rosterImportIssueQueue: snapshot.rosterImportIssueQueue.slice(0, 500),
      adminNotifications: snapshot.adminNotifications.slice(0, 500),
      enterpriseIncidents: snapshot.enterpriseIncidents.slice(0, 500),
      serviceHealthChecks: snapshot.serviceHealthChecks.slice(0, 500),
      continuityBackups: snapshot.continuityBackups.slice(0, 500),
      restoreDrills: snapshot.restoreDrills.slice(0, 500),
      legalDocuments: snapshot.legalDocuments.slice(0, 500),
      supportCases: snapshot.supportCases.slice(0, 500),
      accessibilityArtifacts: snapshot.accessibilityArtifacts.slice(0, 500),
      launchWorkOrders: snapshot.launchWorkOrders.slice(0, 500),
      reviewTasks: snapshot.reviewTasks.slice(0, 500),
      accessReviews: snapshot.accessReviews.slice(0, 500),
      ssoClaimMappings: snapshot.ssoClaimMappings.slice(0, 500),
      idpDirectorySyncRuns: snapshot.idpDirectorySyncRuns.slice(0, 500),
      lmsSyncRuns: snapshot.lmsSyncRuns.slice(0, 500),
      aiSafetyEvaluations: snapshot.aiSafetyEvaluations.slice(0, 1000),
      curriculumStandards: snapshot.curriculumStandards.slice(0, 500),
      studentSubmissions: snapshot.studentSubmissions.slice(0, 1000),
      invitations: snapshot.invitations.slice(0, 500)
    },
    auditLog: nextState.auditLog.slice(0, 500)
  };
}
