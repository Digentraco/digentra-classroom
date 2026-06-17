import { buildLocalAiSafetyEvaluationSummary } from "./enterpriseLocalReadModels";
import { isActiveStudentAccount, recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { averageLocalAssignmentCompletion } from "./enterpriseLocalLearningAnalytics";
import { buildLocalReviewTaskQueueSummary } from "./enterpriseLocalReports";
import type { DistrictLaunchConsole, EnterpriseSnapshot } from "./types";

function uniqueLocalStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter((item) => item.trim().length > 0)));
}

function localOrganizationScopeIds(snapshot: EnterpriseSnapshot, organizationUnitId: string): Set<string> {
  const unit = snapshot.organizationUnits.find((item) => item.id === organizationUnitId);

  if (!unit || unit.type !== "district") {
    return new Set([organizationUnitId]);
  }

  return new Set([
    unit.id,
    ...snapshot.organizationUnits
      .filter((item) => item.parentId === unit.id && item.status !== "archived")
      .map((item) => item.id)
  ]);
}

export function buildLocalDistrictLaunchConsole(
  sourceSnapshot: EnterpriseSnapshot
): DistrictLaunchConsole {
  const snapshot = recomputeApprovalQueue(sourceSnapshot);
  const classroomUnitById = new Map(
    snapshot.classrooms.map((classroom) => [classroom.id, classroom.organizationUnitId])
  );
  const reviewQueue = buildLocalReviewTaskQueueSummary(snapshot);
  const activeReviewTasks = reviewQueue.tasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const aiSafety = buildLocalAiSafetyEvaluationSummary(snapshot);
  const unitSummaries = snapshot.organizationUnits
    .filter((unit) => unit.status !== "archived")
    .map((unit) => {
      const scopeIds = localOrganizationScopeIds(snapshot, unit.id);
      const teachers = snapshot.teachers.filter((teacher) =>
        scopeIds.has(teacher.organizationUnitId ?? "")
      );
      const activeTeachers = teachers.filter((teacher) => teacher.status === "active");
      const students = snapshot.students.filter(
        (student) => isActiveStudentAccount(student) && scopeIds.has(student.organizationUnitId ?? "")
      );
      const classrooms = snapshot.classrooms.filter((classroom) =>
        scopeIds.has(classroom.organizationUnitId ?? "")
      );
      const assignments = snapshot.assignments.filter((assignment) =>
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
      const unitAiNeedsReview =
        unit.type === "district" ? aiSafety.needsReview + aiSafety.blocked + aiSafety.highRisk : 0;
      const blockers = uniqueLocalStrings([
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
      const warnings = uniqueLocalStrings([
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
      const launchStatus: DistrictLaunchConsole["unitSummaries"][number]["launchStatus"] =
        blockers.length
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
        averageCompletionRate: averageLocalAssignmentCompletion(deliveredAssignments),
        openReviewTasks: unitReviewTasks.length,
        overdueReviewTasks: overdueReviewTasks.length,
        aiSafetyNeedsReview: unitAiNeedsReview,
        blockers: blockers.slice(0, 6),
        warnings: warnings.slice(0, 6),
        recommendedActions: uniqueLocalStrings([
          ...blockers,
          ...warnings,
          ...(!activeAssignments.length ? ["Stage at least one classroom assignment for launch."] : []),
          ...(!deliveredAssignments.length
            ? ["Deliver a pilot assignment before marking launch complete."]
            : [])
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
  const topRisks = uniqueLocalStrings(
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
    activeSchools: snapshot.organizationUnits.filter(
      (unit) => unit.type === "school" && unit.status === "active"
    ).length,
    blockedUnits,
    needsAttentionUnits,
    readyUnits,
    launchedUnits,
    openReviewTasks: activeReviewTasks.length,
    overdueReviewTasks: activeReviewTasks.filter((task) => task.status === "overdue").length,
    aiSafetyNeedsReview: aiSafety.needsReview,
    aiSafetyBlocked: aiSafety.blocked + aiSafety.highRisk,
    launchBlockers: snapshot.launchReadiness.blockers,
    capacityWarnings,
    topRisks,
    recommendedActions: uniqueLocalStrings([
      ...topRisks,
      ...snapshot.tenantHealth.recommendedActions,
      ...unitSummaries.flatMap((unit) => unit.recommendedActions)
    ]).slice(0, 10),
    unitSummaries
  };
}
