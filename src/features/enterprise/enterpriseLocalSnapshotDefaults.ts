import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  normalizeLocalEnterpriseAccessibilityArtifacts,
  normalizeLocalEnterpriseContinuityBackups,
  normalizeLocalEnterpriseLegalDocuments,
  normalizeLocalEnterpriseRestoreDrills,
  normalizeLocalEnterpriseServiceHealthChecks,
  normalizeLocalEnterpriseSupportCases,
  normalizeLocalLmsSyncRuns
} from "./enterpriseLocalReadModels";
import { normalizeLocalReviewTasks, recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { localMasteryBandForRate } from "./enterpriseLocalLearningAnalytics";
import { normalizeCompliancePolicyRuleLifecycle } from "./enterpriseCompliancePolicyLifecycle";
import type {
  Assignment,
  AssignmentDeliveryReadiness,
  AssignmentRubric,
  EnterpriseIncident,
  EnterpriseSnapshot,
  LaunchOperationsPolicy,
  LaunchSlaMonitorDigest,
  StudentSubmission,
  TemplateVersionSnapshot
} from "./types";

export function localMasteryBandFromScore(score: number | undefined, maxScore: number | undefined) {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || !maxScore) {
    return undefined;
  }

  return localMasteryBandForRate((score ?? 0) / (maxScore ?? 1), 1);
}

export function sanitizeIdentityProviderDirectorySyncJobForClientState(
  job: EnterpriseSnapshot["idpDirectorySyncJobs"][number]
): EnterpriseSnapshot["idpDirectorySyncJobs"][number] {
  const {
    webhookSecret: _webhookSecret,
    webhookSecretHash: _webhookSecretHash,
    webhookSecretPreview: _webhookSecretPreview,
    ...safeJob
  } = job;

  return safeJob;
}

export function normalizeLocalCurriculumStandards(
  standards: EnterpriseSnapshot["curriculumStandards"] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
) {
  return (standards?.length ? standards : enterpriseSnapshot.curriculumStandards).map((standard) => ({
    ...standard,
    tenantId: standard.tenantId ?? tenantId,
    code: standard.code.trim(),
    description: standard.description.trim(),
    gradeBand: standard.gradeBand.trim(),
    strand: standard.strand?.trim() || undefined
  }));
}

export function normalizeLocalAssignmentRubric(
  rubric: AssignmentRubric | undefined,
  assignmentId: string,
  tenantId: string,
  fallbackStandardIds: string[]
): AssignmentRubric | undefined {
  if (!rubric) {
    return undefined;
  }

  const criteria = rubric.criteria.map((criterion, index) => ({
    ...criterion,
    id: criterion.id || `crit_${index + 1}`,
    label: criterion.label.trim(),
    description: criterion.description.trim(),
    maxScore: Math.max(1, Math.round(criterion.maxScore)),
    standardIds: Array.from(new Set(criterion.standardIds ?? []))
  }));
  const criteriaStandardIds = criteria.flatMap((criterion) => criterion.standardIds);

  return {
    ...rubric,
    tenantId: rubric.tenantId ?? tenantId,
    assignmentId,
    title: rubric.title.trim() || "Assignment Rubric",
    criteria,
    standardIds: Array.from(
      new Set([...(rubric.standardIds ?? []), ...fallbackStandardIds, ...criteriaStandardIds])
    ),
    createdAt: rubric.createdAt || new Date().toISOString()
  };
}

export function localTemplateVersionId(templateId: string, version: number) {
  return `${templateId}_v${version}`;
}

export function normalizeLocalTemplateVersionHistory(
  history: TemplateVersionSnapshot[] | undefined,
  templateId: string,
  tenantId: string
): TemplateVersionSnapshot[] {
  return (history ?? [])
    .map((version) => {
      const standardIds = Array.from(
        new Set(version.standardIds ?? version.rubric?.standardIds ?? [])
      );

      return {
        ...version,
        tenantId: version.tenantId ?? tenantId,
        templateId,
        tags: version.tags ?? [],
        standardIds,
        rubric: normalizeLocalAssignmentRubric(version.rubric, templateId, tenantId, standardIds),
        approvalStatus: version.approvalStatus,
        changeSummary: version.changeSummary?.trim() || `Version ${version.version} snapshot.`,
        createdAt: version.createdAt || new Date().toISOString()
      };
    })
    .sort((a, b) => b.version - a.version);
}

export function normalizeLocalStudentSubmissions(
  submissions: StudentSubmission[] | undefined,
  snapshot: Pick<EnterpriseSnapshot, "tenant" | "students" | "assignments">
): StudentSubmission[] {
  return (submissions ?? enterpriseSnapshot.studentSubmissions).map((submission) => {
    const student = snapshot.students.find((item) => item.id === submission.studentId);
    const assignment = snapshot.assignments.find((item) => item.id === submission.assignmentId);
    const maxScore = submission.maxScore || 10;
    const score = Number.isFinite(submission.score) ? submission.score : undefined;

    return {
      ...submission,
      tenantId: submission.tenantId ?? snapshot.tenant.id,
      studentName: submission.studentName || student?.name || "Student",
      classroomId: submission.classroomId || student?.classroomId || assignment?.classroomId || "",
      status: submission.status ?? (score !== undefined ? "reviewed" : "submitted"),
      responseText: submission.responseText ?? "",
      submittedAt: submission.submittedAt || new Date().toISOString(),
      maxScore,
      score,
      masteryBand: submission.masteryBand ?? localMasteryBandFromScore(score, maxScore),
      rubricScores: submission.rubricScores?.map((rubricScore) => {
        const criterion = assignment?.rubric?.criteria.find(
          (item) => item.id === rubricScore.criterionId
        );
        const maxScore = criterion?.maxScore ?? rubricScore.maxScore;

        return {
          criterionId: rubricScore.criterionId,
          label: rubricScore.label || criterion?.label || "Criterion",
          score: Math.max(0, Math.min(maxScore, rubricScore.score)),
          maxScore,
          feedback: rubricScore.feedback?.trim() || undefined,
          standardIds: Array.from(
            new Set(
              rubricScore.standardIds?.length ? rubricScore.standardIds : criterion?.standardIds ?? []
            )
          )
        };
      })
    };
  });
}

export function applyLocalSubmissionSummaries(
  assignments: Assignment[],
  submissions: StudentSubmission[],
  classrooms: EnterpriseSnapshot["classrooms"]
): Assignment[] {
  return assignments.map((assignment) => {
    const assignmentSubmissions = submissions.filter(
      (submission) => submission.assignmentId === assignment.id
    );
    const reviewedSubmissions = assignmentSubmissions.filter(
      (submission) =>
        ["reviewed", "returned"].includes(submission.status) &&
        Number.isFinite(submission.score) &&
        submission.maxScore > 0
    );
    const scoreRateForSubmission = (submission: StudentSubmission) => {
      if (submission.rubricScores?.length) {
        const scored = submission.rubricScores.reduce(
          (total, item) => ({
            score: total.score + item.score,
            maxScore: total.maxScore + item.maxScore
          }),
          { score: 0, maxScore: 0 }
        );

        return scored.maxScore ? scored.score / scored.maxScore : 0;
      }

      return (submission.score ?? 0) / submission.maxScore;
    };
    const averageScore = reviewedSubmissions.length
      ? reviewedSubmissions.reduce(
          (total, submission) => total + scoreRateForSubmission(submission),
          0
        ) / reviewedSubmissions.length
      : assignment.averageScore;
    const classroom = classrooms.find((item) => item.id === assignment.classroomId);
    const studentCompletionRate = assignmentSubmissions.length
      ? assignmentSubmissions.length / Math.max(1, classroom?.studentCount ?? assignmentSubmissions.length)
      : assignment.studentCompletionRate;

    return {
      ...assignment,
      submittedCount: assignmentSubmissions.length,
      reviewedCount: reviewedSubmissions.length,
      averageScore: Number.isFinite(averageScore)
        ? Math.round((averageScore ?? 0) * 100) / 100
        : undefined,
      studentCompletionRate: Math.round(studentCompletionRate * 100) / 100
    };
  });
}

export function normalizeLocalLaunchOperationsPolicy(
  policy: Partial<LaunchOperationsPolicy> | undefined
): LaunchOperationsPolicy {
  const defaultPolicy = enterpriseSnapshot.launchOperationsPolicy;
  const dueSoonHours = Number.isFinite(policy?.dueSoonHours)
    ? Math.min(Math.max(Math.round(policy?.dueSoonHours ?? defaultPolicy.dueSoonHours), 1), 168)
    : defaultPolicy.dueSoonHours;
  const escalateOverdueHours = Number.isFinite(policy?.escalateOverdueHours)
    ? Math.min(
        Math.max(Math.round(policy?.escalateOverdueHours ?? defaultPolicy.escalateOverdueHours), 1),
        720
      )
    : defaultPolicy.escalateOverdueHours;

  return {
    ...defaultPolicy,
    ...policy,
    dueSoonHours,
    escalateOverdueHours,
    autoReviewEnabled: policy?.autoReviewEnabled ?? defaultPolicy.autoReviewEnabled,
    notifyOnDueSoon: policy?.notifyOnDueSoon ?? defaultPolicy.notifyOnDueSoon,
    notifyOnOverdue: policy?.notifyOnOverdue ?? defaultPolicy.notifyOnOverdue,
    updatedAt: policy?.updatedAt ?? defaultPolicy.updatedAt
  };
}

export function normalizeLocalLaunchSlaDigests(
  digests: LaunchSlaMonitorDigest[] | undefined
): LaunchSlaMonitorDigest[] {
  return (digests ?? enterpriseSnapshot.launchSlaDigests ?? []).map((digest) => ({
    ...digest,
    tenantId: digest.tenantId ?? enterpriseSnapshot.tenant.id,
    trigger: digest.trigger ?? "manual",
    status: digest.status ?? "completed",
    policy: normalizeLocalLaunchOperationsPolicy(digest.policy),
    dueSoon: digest.dueSoon ?? 0,
    overdue: digest.overdue ?? 0,
    breached: digest.breached ?? 0,
    eventsCreated: digest.eventsCreated ?? 0,
    notificationsCreated: digest.notificationsCreated ?? 0,
    escalated: digest.escalated ?? 0,
    workOrderIds: digest.workOrderIds ?? [],
    recommendedActions: digest.recommendedActions ?? [],
    createdAt: digest.createdAt || new Date().toISOString()
  }));
}

export function localIncidentResolutionHours(severity: EnterpriseIncident["severity"]): number {
  if (severity === "sev1") {
    return 4;
  }

  if (severity === "sev2") {
    return 24;
  }

  if (severity === "sev3") {
    return 72;
  }

  return 168;
}

export function localIncidentDueAt(createdAt: string, severity: EnterpriseIncident["severity"]): string {
  const createdTime = new Date(createdAt).getTime();
  const baseTime = Number.isFinite(createdTime) ? createdTime : Date.now();
  return new Date(baseTime + localIncidentResolutionHours(severity) * 60 * 60 * 1000).toISOString();
}

export function localEnterpriseIncidentSlaStatus(
  incident: Pick<EnterpriseIncident, "status" | "dueAt">
): EnterpriseIncident["slaStatus"] {
  if (incident.status === "resolved") {
    return "resolved";
  }

  const dueTime = new Date(incident.dueAt).getTime();

  if (!Number.isFinite(dueTime)) {
    return "on_track";
  }

  const remainingMs = dueTime - Date.now();

  if (remainingMs < 0) {
    return "breached";
  }

  return remainingMs <= 6 * 60 * 60 * 1000 ? "due_soon" : "on_track";
}

export function normalizeLocalEnterpriseIncidents(
  incidents: EnterpriseIncident[] | undefined
): EnterpriseIncident[] {
  return (incidents ?? enterpriseSnapshot.enterpriseIncidents ?? []).map((incident) => {
    const createdAt = incident.createdAt || new Date().toISOString();
    const dueAt = incident.dueAt || localIncidentDueAt(createdAt, incident.severity ?? "sev3");
    const slaStatus = incident.slaStatus ?? localEnterpriseIncidentSlaStatus({
      status: incident.status ?? "open",
      dueAt
    });

    return {
      ...incident,
      tenantId: incident.tenantId ?? enterpriseSnapshot.tenant.id,
      severity: incident.severity ?? "sev3",
      status: incident.status ?? "open",
      ownerRole: incident.ownerRole ?? "school_admin",
      impact: incident.impact ?? "Impact assessment pending.",
      dueAt,
      slaStatus,
      slaBreachedAt: slaStatus === "breached" ? incident.slaBreachedAt ?? new Date().toISOString() : incident.slaBreachedAt,
      runbookSteps: incident.runbookSteps ?? [],
      timeline: incident.timeline ?? [],
      createdAt,
      updatedAt: incident.updatedAt ?? createdAt
    };
  });
}

export function withEnterpriseSnapshotDefaults(snapshot: EnterpriseSnapshot): EnterpriseSnapshot {
  const raw = snapshot as EnterpriseSnapshot & {
    branding?: EnterpriseSnapshot["branding"];
    exportPolicy?: EnterpriseSnapshot["exportPolicy"];
    launchOperationsPolicy?: EnterpriseSnapshot["launchOperationsPolicy"];
    launchReadiness?: EnterpriseSnapshot["launchReadiness"];
    launchSlaDigests?: EnterpriseSnapshot["launchSlaDigests"];
    tenantHealth?: EnterpriseSnapshot["tenantHealth"];
    customerSuccessPlan?: EnterpriseSnapshot["customerSuccessPlan"];
    rosterImportRuns?: EnterpriseSnapshot["rosterImportRuns"];
    rosterSyncJobs?: EnterpriseSnapshot["rosterSyncJobs"];
    rosterSyncRuns?: EnterpriseSnapshot["rosterSyncRuns"];
    rosterImportIssueQueue?: EnterpriseSnapshot["rosterImportIssueQueue"];
    adminNotifications?: EnterpriseSnapshot["adminNotifications"];
    sessionPolicyExceptionApprovals?: EnterpriseSnapshot["sessionPolicyExceptionApprovals"];
    enterpriseIncidents?: EnterpriseSnapshot["enterpriseIncidents"];
    serviceHealthChecks?: EnterpriseSnapshot["serviceHealthChecks"];
    continuityBackups?: EnterpriseSnapshot["continuityBackups"];
    restoreDrills?: EnterpriseSnapshot["restoreDrills"];
    legalDocuments?: EnterpriseSnapshot["legalDocuments"];
    accessReviews?: EnterpriseSnapshot["accessReviews"];
    ssoClaimMappings?: EnterpriseSnapshot["ssoClaimMappings"];
    idpDirectorySyncJobs?: EnterpriseSnapshot["idpDirectorySyncJobs"];
    idpDirectoryEventQueue?: EnterpriseSnapshot["idpDirectoryEventQueue"];
    idpDirectorySyncRuns?: EnterpriseSnapshot["idpDirectorySyncRuns"];
    launchWorkOrders?: EnterpriseSnapshot["launchWorkOrders"];
    reviewTasks?: EnterpriseSnapshot["reviewTasks"];
    lmsSyncRuns?: EnterpriseSnapshot["lmsSyncRuns"];
    curriculumStandards?: EnterpriseSnapshot["curriculumStandards"];
    studentSubmissions?: EnterpriseSnapshot["studentSubmissions"];
    supportCases?: EnterpriseSnapshot["supportCases"];
    accessibilityArtifacts?: EnterpriseSnapshot["accessibilityArtifacts"];
  };
  const normalizedCurriculumStandards = normalizeLocalCurriculumStandards(
    raw.curriculumStandards,
    snapshot.tenant.id
  );
  const normalizedAssignments = snapshot.assignments.map((assignment) => {
    const standardIds = Array.from(new Set(assignment.standardIds ?? assignment.rubric?.standardIds ?? []));

    return {
      ...assignment,
      standardIds,
      rubric: normalizeLocalAssignmentRubric(
        assignment.rubric,
        assignment.id,
        assignment.tenantId ?? snapshot.tenant.id,
        standardIds
      )
    };
  });
  const normalizedStudentSubmissions = normalizeLocalStudentSubmissions(raw.studentSubmissions, {
    tenant: snapshot.tenant,
    students: snapshot.students.map((student) => ({
      ...student,
      status: student.status ?? "active"
    })),
    assignments: normalizedAssignments
  });
  const normalizedApprovals = snapshot.approvals.map((approval) => ({
    ...approval,
    requestType: approval.requestType ?? "resource"
  }));
  const defaultsNow = new Date().toISOString();

  const snapshotWithDefaults: EnterpriseSnapshot = {
    ...snapshot,
    branding: {
      ...enterpriseSnapshot.branding,
      ...raw.branding
    },
    exportPolicy: {
      ...enterpriseSnapshot.exportPolicy,
      ...raw.exportPolicy
    },
    launchOperationsPolicy: normalizeLocalLaunchOperationsPolicy(raw.launchOperationsPolicy),
    launchSlaDigests: normalizeLocalLaunchSlaDigests(raw.launchSlaDigests),
    curriculumStandards: normalizedCurriculumStandards,
    students: snapshot.students.map((student) => ({
      ...student,
      status: student.status ?? "active"
    })),
    approvals: normalizedApprovals,
    assignments: normalizedAssignments.map((assignment) => {
      const deliveryReadiness =
        assignment.deliveryReadiness ??
        ({
          status: assignment.status === "draft" ? "not_ready" : "ready",
          studentVisible: assignment.studentVisible ?? assignment.status !== "draft",
          resourceReady: Boolean(assignment.resource),
          approvalReady: assignment.approvalStatus === "approved",
          lmsReady: assignment.lmsSyncStatus === "synced",
          dueDateReady: true,
          blockers: [],
          warnings: [],
          recommendedActions: []
        } as AssignmentDeliveryReadiness);

      return {
        ...assignment,
        deliveryStatus:
          assignment.deliveryStatus ?? (assignment.status === "draft" ? "not_ready" : "ready"),
        studentVisible: assignment.studentVisible ?? false,
        deliveryReadiness
      };
    }),
    studentSubmissions: normalizedStudentSubmissions,
    templates: snapshot.templates.map((template) => {
      const seedTemplate = enterpriseSnapshot.templates.find((item) => item.id === template.id);
      const templateWithSeed = {
        ...template,
        resource: template.resource ?? seedTemplate?.resource,
        standardIds: template.standardIds ?? seedTemplate?.standardIds,
        rubric: template.rubric ?? seedTemplate?.rubric,
        versionHistory: template.versionHistory ?? seedTemplate?.versionHistory,
        currentVersionId: template.currentVersionId ?? seedTemplate?.currentVersionId,
        currentVersionApprovalId:
          template.currentVersionApprovalId ?? seedTemplate?.currentVersionApprovalId,
        currentVersionApprovalStatus:
          template.currentVersionApprovalStatus ?? seedTemplate?.currentVersionApprovalStatus,
        approvedVersionId: template.approvedVersionId ?? seedTemplate?.approvedVersionId,
        approvedVersion: template.approvedVersion ?? seedTemplate?.approvedVersion,
        changeSummary: template.changeSummary ?? seedTemplate?.changeSummary,
        versionCreatedAt: template.versionCreatedAt ?? seedTemplate?.versionCreatedAt,
        versionCreatedById: template.versionCreatedById ?? seedTemplate?.versionCreatedById,
        versionCreatedByName: template.versionCreatedByName ?? seedTemplate?.versionCreatedByName
      };
      const organizationUnitId =
        templateWithSeed.organizationUnitId ??
        (templateWithSeed.visibility === "district"
          ? snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status !== "archived")
              ?.id
          : snapshot.organizationUnits.find((unit) => unit.type === "school" && unit.status !== "archived")
              ?.id);
      const standardIds = Array.from(
        new Set(templateWithSeed.standardIds ?? templateWithSeed.rubric?.standardIds ?? [])
      );

      return {
        ...templateWithSeed,
        version: templateWithSeed.version ?? 1,
        lifecycleStatus:
          templateWithSeed.lifecycleStatus ?? (templateWithSeed.approved ? "published" : "needs_review"),
        governanceStatus:
          templateWithSeed.governanceStatus ?? (templateWithSeed.approved ? "school_safe" : "needs_review"),
        organizationUnitId,
        organizationUnitName:
          templateWithSeed.organizationUnitName ??
          snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
        sourceApprovalStatus:
          templateWithSeed.sourceApprovalStatus ??
          snapshot.approvals.find((approval) => approval.id === templateWithSeed.sourceApprovalId)?.status,
        sourceResourceId: templateWithSeed.sourceResourceId ?? templateWithSeed.resource?.id,
        sourceResourceTitle: templateWithSeed.sourceResourceTitle ?? templateWithSeed.resource?.title,
        standardIds,
        rubric: normalizeLocalAssignmentRubric(
          templateWithSeed.rubric,
          templateWithSeed.id,
          templateWithSeed.tenantId ?? snapshot.tenant.id,
          standardIds
        ),
        currentVersionId:
          templateWithSeed.currentVersionId ??
          localTemplateVersionId(templateWithSeed.id, templateWithSeed.version ?? 1),
        versionHistory: normalizeLocalTemplateVersionHistory(
          templateWithSeed.versionHistory,
          templateWithSeed.id,
          templateWithSeed.tenantId ?? snapshot.tenant.id
        ),
        changeSummary: templateWithSeed.changeSummary,
        versionCreatedAt: templateWithSeed.versionCreatedAt ?? templateWithSeed.createdAt,
        versionCreatedById: templateWithSeed.versionCreatedById ?? templateWithSeed.createdById,
        versionCreatedByName: templateWithSeed.versionCreatedByName ?? templateWithSeed.createdByName,
        currentVersionApprovalStatus:
          templateWithSeed.currentVersionApprovalStatus ??
          (templateWithSeed.approved ? "approved" : "pending"),
        approvedVersionId:
          templateWithSeed.approvedVersionId ??
          (templateWithSeed.approved
            ? templateWithSeed.currentVersionId ??
              localTemplateVersionId(templateWithSeed.id, templateWithSeed.version ?? 1)
            : undefined),
        approvedVersion:
          templateWithSeed.approvedVersion ??
          (templateWithSeed.approved ? templateWithSeed.version ?? 1 : undefined),
        usageCount: templateWithSeed.usageCount ?? 0,
        tags: templateWithSeed.tags ?? [],
        provenanceSummary:
          templateWithSeed.provenanceSummary ??
          (templateWithSeed.sourceApprovalId
            ? `Published from approval ${templateWithSeed.sourceApprovalId}.`
            : "Seeded enterprise template."),
        reviewDueAt:
          templateWithSeed.reviewDueAt ??
          new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString()
      };
    }),
    launchReadiness: raw.launchReadiness ?? enterpriseSnapshot.launchReadiness,
    tenantHealth: raw.tenantHealth ?? enterpriseSnapshot.tenantHealth,
    customerSuccessPlan: raw.customerSuccessPlan ?? enterpriseSnapshot.customerSuccessPlan,
    rosterImportRuns: raw.rosterImportRuns ?? enterpriseSnapshot.rosterImportRuns,
    rosterSyncJobs: raw.rosterSyncJobs ?? enterpriseSnapshot.rosterSyncJobs,
    rosterSyncRuns: raw.rosterSyncRuns ?? enterpriseSnapshot.rosterSyncRuns,
    rosterImportIssueQueue:
      raw.rosterImportIssueQueue ?? enterpriseSnapshot.rosterImportIssueQueue,
    adminNotifications: raw.adminNotifications ?? enterpriseSnapshot.adminNotifications,
    sessionPolicyExceptionApprovals:
      raw.sessionPolicyExceptionApprovals ?? enterpriseSnapshot.sessionPolicyExceptionApprovals,
    compliancePolicies: (raw.compliancePolicies ?? enterpriseSnapshot.compliancePolicies).map((policy) =>
      normalizeCompliancePolicyRuleLifecycle({
        now: defaultsNow,
        rule: {
          ...policy,
          tenantId: policy.tenantId ?? snapshot.tenant.id,
          status: policy.status ?? "enabled",
          effect: policy.effect ?? "allow",
          severity: policy.severity ?? "info",
          updatedAt: policy.updatedAt ?? defaultsNow
        }
      })
    ),
    enterpriseIncidents: normalizeLocalEnterpriseIncidents(raw.enterpriseIncidents),
    serviceHealthChecks: normalizeLocalEnterpriseServiceHealthChecks(raw.serviceHealthChecks),
    continuityBackups: normalizeLocalEnterpriseContinuityBackups(raw.continuityBackups),
    restoreDrills: normalizeLocalEnterpriseRestoreDrills(raw.restoreDrills),
    legalDocuments: normalizeLocalEnterpriseLegalDocuments(raw.legalDocuments),
    supportCases: normalizeLocalEnterpriseSupportCases(raw.supportCases),
    accessibilityArtifacts: normalizeLocalEnterpriseAccessibilityArtifacts(raw.accessibilityArtifacts),
    accessReviews: raw.accessReviews ?? enterpriseSnapshot.accessReviews,
    ssoClaimMappings: raw.ssoClaimMappings ?? enterpriseSnapshot.ssoClaimMappings,
    idpDirectorySyncJobs: (raw.idpDirectorySyncJobs ?? enterpriseSnapshot.idpDirectorySyncJobs).map(
      sanitizeIdentityProviderDirectorySyncJobForClientState
    ),
    idpDirectoryEventQueue: raw.idpDirectoryEventQueue ?? enterpriseSnapshot.idpDirectoryEventQueue,
    idpDirectorySyncRuns: raw.idpDirectorySyncRuns ?? enterpriseSnapshot.idpDirectorySyncRuns,
    launchWorkOrders: (raw.launchWorkOrders ?? enterpriseSnapshot.launchWorkOrders).map((workOrder) => ({
      ...workOrder,
      assignmentHistory: workOrder.assignmentHistory ?? [],
      escalationLevel: workOrder.escalationLevel ?? 0,
      escalationHistory: workOrder.escalationHistory ?? [],
      slaStatus: workOrder.slaStatus ?? "on_track",
      slaEvents: workOrder.slaEvents ?? []
    })),
    reviewTasks: normalizeLocalReviewTasks(raw.reviewTasks, normalizedApprovals, snapshot.tenant.id),
    lmsSyncRuns: normalizeLocalLmsSyncRuns(raw.lmsSyncRuns, snapshot)
  };

  return recomputeApprovalQueue({
    ...snapshotWithDefaults,
    assignments: applyLocalSubmissionSummaries(
      snapshotWithDefaults.assignments,
      normalizedStudentSubmissions,
      snapshotWithDefaults.classrooms
    )
  });
}
