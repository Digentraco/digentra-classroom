import type {
  AiSafetyEvaluation,
  ApprovalRequest,
  DistrictLaunchConsole,
  EnterpriseSnapshot,
  ReviewTask,
  StudentAccount
} from "../../src/features/enterprise/types";
import { averageAssignmentCompletion } from "./enterpriseProgressAnalytics";
import { organizationScopeIds } from "./enterpriseLaunchWorkOrderScope";

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

function isActiveStudentAccount(student: Pick<StudentAccount, "status">): boolean {
  return student.status === "active";
}

function reviewTaskSlaHours(approval: ApprovalRequest): number {
  return approval.requestType === "template_version" ? 24 : 48;
}

function reviewTaskDueAt(approval: ApprovalRequest): string {
  const submittedAt = new Date(approval.submittedAt).getTime();
  const baseTime = Number.isFinite(submittedAt) ? submittedAt : Date.now();

  return new Date(baseTime + reviewTaskSlaHours(approval) * 60 * 60 * 1000).toISOString();
}

function reviewTaskStatusWithSla(
  task: Pick<ReviewTask, "status" | "dueAt">,
  referenceTime = Date.now()
): ReviewTask["status"] {
  if (task.status === "completed" || task.status === "blocked") {
    return task.status;
  }

  const dueTime = new Date(task.dueAt).getTime();
  if (Number.isFinite(dueTime) && dueTime < referenceTime) {
    return "overdue";
  }

  return task.status === "overdue" ? "open" : task.status;
}

function reviewTaskForPendingApproval(
  approval: ApprovalRequest,
  tenantId: string
): ReviewTask {
  const dueAt = reviewTaskDueAt(approval);

  return {
    id: `task_review_${approval.id}`,
    tenantId: approval.tenantId ?? tenantId,
    approvalId: approval.id,
    approvalRequestType: approval.requestType ?? "resource",
    title:
      approval.requestType === "template_version"
        ? `Review ${approval.templateTitle ?? approval.title} v${approval.templateVersion ?? "?"}`
        : `Review ${approval.title}`,
    taskType:
      approval.requestType === "template_version"
        ? "template_version_approval"
        : "resource_approval",
    status: reviewTaskStatusWithSla({ dueAt, status: "open" }),
    priority: approval.requestType === "template_version" ? "urgent" : "normal",
    assignedRole: "curriculum_lead",
    organizationUnitId: approval.organizationUnitId,
    organizationUnitName: approval.organizationUnitName,
    dueAt,
    createdAt: approval.submittedAt || new Date().toISOString(),
    sourceTemplateId: approval.templateId,
    sourceTemplateVersion: approval.templateVersion,
    sourceTemplateVersionId: approval.templateVersionId,
    slaHours: reviewTaskSlaHours(approval)
  };
}

function normalizedReviewTasks(snapshot: EnterpriseSnapshot): ReviewTask[] {
  const approvals = snapshot.approvals ?? [];
  const approvalById = new Map(approvals.map((approval) => [approval.id, approval]));
  const seenApprovalIds = new Set<string>();
  const existingTasks = (snapshot.reviewTasks ?? []).map((task) => {
    const approval = approvalById.get(task.approvalId);
    const dueAt = task.dueAt || (approval ? reviewTaskDueAt(approval) : new Date().toISOString());

    seenApprovalIds.add(task.approvalId);

    return {
      ...task,
      tenantId: task.tenantId ?? snapshot.tenant.id,
      status:
        approval && approval.status !== "pending" && task.status !== "completed" && task.status !== "blocked"
          ? "completed"
          : reviewTaskStatusWithSla({
              ...task,
              dueAt
            }),
      organizationUnitId: task.organizationUnitId ?? approval?.organizationUnitId,
      organizationUnitName: task.organizationUnitName ?? approval?.organizationUnitName,
      dueAt,
      createdAt: task.createdAt || approval?.submittedAt || new Date().toISOString(),
      slaHours: task.slaHours ?? (approval ? reviewTaskSlaHours(approval) : 48)
    };
  });
  const backfilledTasks = approvals
    .filter((approval) => approval.status === "pending" && !seenApprovalIds.has(approval.id))
    .map((approval) => reviewTaskForPendingApproval(approval, snapshot.tenant.id));

  return [...backfilledTasks, ...existingTasks];
}

function normalizedAiSafetyEvaluations(snapshot: EnterpriseSnapshot): AiSafetyEvaluation[] {
  return (snapshot.aiSafetyEvaluations ?? []).map((evaluation) => ({
    ...evaluation,
    tenantId: evaluation.tenantId ?? snapshot.tenant.id,
    flags: evaluation.flags ?? [],
    teacherReviewRequired: evaluation.teacherReviewRequired ?? true,
    checkedAt: evaluation.checkedAt || new Date().toISOString(),
    promptPolicyVersion:
      evaluation.promptPolicyVersion || "digentra-resource-policy-2026-06",
    inputFingerprint: evaluation.inputFingerprint || evaluation.id,
    sourceTopic: evaluation.sourceTopic || "Unknown topic"
  }));
}

export function buildDistrictLaunchConsole(snapshot: EnterpriseSnapshot): DistrictLaunchConsole {
  const classroomUnitById = new Map(
    (snapshot.classrooms ?? []).map((classroom) => [classroom.id, classroom.organizationUnitId])
  );
  const reviewTasks = normalizedReviewTasks(snapshot);
  const activeReviewTasks = reviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const aiSafety = normalizedAiSafetyEvaluations(snapshot);
  const aiNeedsReview = aiSafety.filter((evaluation) => evaluation.status === "needs_review").length;
  const aiBlocked = aiSafety.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  ).length;
  const units = (snapshot.organizationUnits ?? []).filter((unit) => unit.status !== "archived");
  const unitSummaries = units.map((unit) => {
    const scopeIds = organizationScopeIds(snapshot, unit);
    const teachers = (snapshot.teachers ?? []).filter((teacher) =>
      scopeIds.has(teacher.organizationUnitId ?? "")
    );
    const activeTeachers = teachers.filter((teacher) => teacher.status === "active");
    const students = (snapshot.students ?? []).filter(
      (student) => isActiveStudentAccount(student) && scopeIds.has(student.organizationUnitId ?? "")
    );
    const classrooms = (snapshot.classrooms ?? []).filter((classroom) =>
      scopeIds.has(classroom.organizationUnitId ?? "")
    );
    const assignments = (snapshot.assignments ?? []).filter((assignment) =>
      scopeIds.has(assignment.organizationUnitId ?? classroomUnitById.get(assignment.classroomId) ?? "")
    );
    const activeAssignments = assignments.filter((assignment) => assignment.status !== "closed");
    const deliveredAssignments = assignments.filter(
      (assignment) => assignment.deliveryStatus === "delivered" || assignment.studentVisible
    );
    const unitReviewTasks = activeReviewTasks.filter((task) =>
      scopeIds.has(task.organizationUnitId ?? "")
    );
    const overdueReviewTasks = unitReviewTasks.filter((task) => task.status === "overdue");
    const teacherCapacityRate = unit.teacherSeatLimit
      ? activeTeachers.length / unit.teacherSeatLimit
      : 0;
    const studentCapacityRate = unit.studentLimit ? students.length / unit.studentLimit : 0;
    const unitAiNeedsReview = unit.type === "district" ? aiNeedsReview + aiBlocked : 0;
    const blockers = uniqueStrings([
      ...(unit.status !== "active" ? ["Organization unit is not active."] : []),
      ...(!activeTeachers.length ? ["No active teacher seats are assigned."] : []),
      ...(!students.length ? ["No student accounts are assigned."] : []),
      ...(!classrooms.length ? ["No classrooms are configured."] : []),
      ...(activeTeachers.length > unit.teacherSeatLimit
        ? ["Teacher seat usage exceeds the organization limit."]
        : []),
      ...(students.length > unit.studentLimit
        ? ["Student usage exceeds the organization limit."]
        : []),
      ...(overdueReviewTasks.length
        ? [`${overdueReviewTasks.length} review task(s) are overdue.`]
        : []),
      ...(unit.type === "district" && snapshot.launchReadiness.blockers
        ? [`${snapshot.launchReadiness.blockers} tenant launch blocker(s) remain.`]
        : [])
    ]);
    const warnings = uniqueStrings([
      ...(teacherCapacityRate >= 0.85 && activeTeachers.length <= unit.teacherSeatLimit
        ? ["Teacher seat capacity is above 85%."]
        : []),
      ...(studentCapacityRate >= 0.85 && students.length <= unit.studentLimit
        ? ["Student capacity is above 85%."]
        : []),
      ...(!activeAssignments.length ? ["No active assignments are staged for rollout."] : []),
      ...(!deliveredAssignments.length ? ["No assignments have been delivered to students."] : []),
      ...(unitReviewTasks.length && !overdueReviewTasks.length
        ? [`${unitReviewTasks.length} review task(s) are still open.`]
        : []),
      ...(unitAiNeedsReview ? [`${unitAiNeedsReview} AI safety item(s) need attention.`] : []),
      ...(unit.type === "district" && snapshot.launchReadiness.warnings
        ? [`${snapshot.launchReadiness.warnings} tenant launch warning(s) need acknowledgement.`]
        : [])
    ]);
    const launchStatus: DistrictLaunchConsole["unitSummaries"][number]["launchStatus"] = blockers.length
      ? "blocked"
      : warnings.length
        ? "needs_attention"
        : snapshot.tenant.status === "active" && unit.status === "active" && deliveredAssignments.length
          ? "launched"
          : "ready";

    return {
      organizationUnitId: unit.id,
      organizationUnitName: unit.name,
      type: unit.type,
      organizationStatus: unit.status,
      launchStatus,
      teacherSeatsUsed: activeTeachers.length,
      teacherSeatLimit: unit.teacherSeatLimit,
      studentsUsed: students.length,
      studentLimit: unit.studentLimit,
      classrooms: classrooms.length,
      activeAssignments: activeAssignments.length,
      deliveredAssignments: deliveredAssignments.length,
      averageCompletionRate: averageAssignmentCompletion(deliveredAssignments),
      openReviewTasks: unitReviewTasks.length,
      overdueReviewTasks: overdueReviewTasks.length,
      aiSafetyNeedsReview: unitAiNeedsReview,
      blockers: blockers.slice(0, 6),
      warnings: warnings.slice(0, 6),
      recommendedActions: uniqueStrings([
        ...blockers,
        ...warnings,
        ...(!activeAssignments.length ? ["Stage at least one classroom assignment for launch."] : []),
        ...(!deliveredAssignments.length ? ["Deliver a pilot assignment before marking launch complete."] : [])
      ]).slice(0, 6)
    };
  });
  const blockedUnits = unitSummaries.filter((unit) => unit.launchStatus === "blocked").length;
  const needsAttentionUnits = unitSummaries.filter((unit) => unit.launchStatus === "needs_attention").length;
  const readyUnits = unitSummaries.filter((unit) => unit.launchStatus === "ready").length;
  const launchedUnits = unitSummaries.filter((unit) => unit.launchStatus === "launched").length;
  const schoolUnits = unitSummaries.filter((unit) => unit.type === "school").length;
  const capacityWarnings = unitSummaries.filter(
    (unit) =>
      unit.teacherSeatsUsed > unit.teacherSeatLimit ||
      unit.studentsUsed > unit.studentLimit ||
      unit.warnings.some((warning) => warning.includes("capacity"))
  ).length;
  const overallStatus: DistrictLaunchConsole["overallStatus"] = blockedUnits
    ? "blocked"
    : needsAttentionUnits
      ? "needs_attention"
      : launchedUnits >= Math.max(1, schoolUnits)
        ? "launched"
        : "ready";
  const topRisks = uniqueStrings(
    unitSummaries.flatMap((unit) => [
      ...unit.blockers.map((risk) => `${unit.organizationUnitName}: ${risk}`),
      ...unit.warnings.map((risk) => `${unit.organizationUnitName}: ${risk}`)
    ])
  ).slice(0, 8);

  return {
    tenantId: snapshot.tenant.id,
    tenantName: snapshot.tenant.name,
    generatedAt: new Date().toISOString(),
    overallStatus,
    totalUnits: unitSummaries.length,
    schoolUnits,
    activeSchools: (snapshot.organizationUnits ?? []).filter(
      (unit) => unit.type === "school" && unit.status === "active"
    ).length,
    blockedUnits,
    needsAttentionUnits,
    readyUnits,
    launchedUnits,
    openReviewTasks: activeReviewTasks.length,
    overdueReviewTasks: activeReviewTasks.filter((task) => task.status === "overdue").length,
    aiSafetyNeedsReview: aiNeedsReview,
    aiSafetyBlocked: aiBlocked,
    launchBlockers: snapshot.launchReadiness.blockers,
    capacityWarnings,
    topRisks,
    recommendedActions: uniqueStrings([
      ...topRisks,
      ...(snapshot.tenantHealth?.recommendedActions ?? []),
      ...unitSummaries.flatMap((unit) => unit.recommendedActions)
    ]).slice(0, 10),
    unitSummaries
  };
}
