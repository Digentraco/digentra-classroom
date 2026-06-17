import type {
  Assignment,
  EnterpriseProgressAnalytics,
  EnterpriseSnapshot,
  MasteryBand,
  ProgressRiskLevel,
  StudentSubmission
} from "../../src/features/enterprise/types";

function clampCompletionRate(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(1, value ?? 0));
}

export function roundRate(value: number): number {
  return Math.round(clampCompletionRate(value) * 100) / 100;
}

export function averageAssignmentCompletion(assignments: Assignment[]): number {
  if (!assignments.length) {
    return 0;
  }

  const total = assignments.reduce(
    (sum, assignment) => sum + clampCompletionRate(assignment.studentCompletionRate),
    0
  );

  return roundRate(total / assignments.length);
}

export function masteryBandForRate(rate: number, assignmentCount: number): MasteryBand {
  if (!assignmentCount) {
    return "developing";
  }

  if (rate >= 0.9) {
    return "advanced";
  }

  if (rate >= 0.75) {
    return "secure";
  }

  if (rate >= 0.5) {
    return "approaching";
  }

  return "developing";
}

function riskLevelForProgress(
  completionRate: number,
  visibleAssignmentCount: number,
  overdueAssignmentCount: number,
  blockedAssignmentCount = 0
): ProgressRiskLevel {
  if (!visibleAssignmentCount) {
    return "medium";
  }

  if ((overdueAssignmentCount > 0 && completionRate < 0.6) || completionRate < 0.5) {
    return "high";
  }

  if (overdueAssignmentCount > 0 || completionRate < 0.7 || blockedAssignmentCount > 0) {
    return "medium";
  }

  return "low";
}

function isAssignmentOverdue(assignment: Assignment, nowTime: number): boolean {
  const dueTime = new Date(assignment.dueAt).getTime();

  return Boolean(
    assignment.studentVisible &&
      assignment.status !== "closed" &&
      assignment.status !== "reviewed" &&
      Number.isFinite(dueTime) &&
      dueTime < nowTime
  );
}

function latestAssignmentActivity(assignments: Assignment[]): string | undefined {
  const latestTime = Math.max(
    ...assignments
      .flatMap((assignment) => [
        assignment.deliveredAt,
        assignment.lastReminderAt,
        assignment.lmsSyncedAt,
        assignment.resource?.createdAt
      ])
      .map((date) => (date ? new Date(date).getTime() : NaN))
      .filter(Number.isFinite)
  );

  return Number.isFinite(latestTime) ? new Date(latestTime).toISOString() : undefined;
}

function latestSubmissionActivity(submissions: StudentSubmission[]): string | undefined {
  const latestTime = Math.max(
    ...submissions
      .flatMap((submission) => [
        submission.submittedAt,
        submission.reviewedAt,
        submission.returnedAt
      ])
      .map((date) => (date ? new Date(date).getTime() : NaN))
      .filter(Number.isFinite)
  );

  return Number.isFinite(latestTime) ? new Date(latestTime).toISOString() : undefined;
}

function averageReviewedSubmissionScore(submissions: StudentSubmission[]): number | undefined {
  const reviewed = submissions.filter(
    (submission) =>
      submission.status === "reviewed" &&
      Number.isFinite(submission.score) &&
      submission.maxScore > 0
  );

  if (!reviewed.length) {
    return undefined;
  }

  const total = reviewed.reduce(
    (sum, submission) => sum + (submission.score ?? 0) / submission.maxScore,
    0
  );

  return roundRate(total / reviewed.length);
}

function rubricScoreRate(submission: StudentSubmission): number | undefined {
  if (submission.rubricScores?.length) {
    const total = submission.rubricScores.reduce(
      (sum, score) => ({
        score: sum.score + score.score,
        maxScore: sum.maxScore + score.maxScore
      }),
      { score: 0, maxScore: 0 }
    );

    return total.maxScore ? roundRate(total.score / total.maxScore) : undefined;
  }

  if (submission.status === "reviewed" && Number.isFinite(submission.score) && submission.maxScore > 0) {
    return roundRate((submission.score ?? 0) / submission.maxScore);
  }

  return undefined;
}

function buildInterventionFlags(input: {
  visibleAssignments: number;
  overdueAssignments: number;
  completionRate: number;
  blockedAssignments?: number;
  lmsUnsyncedAssignments?: number;
}): string[] {
  const flags: string[] = [];

  if (!input.visibleAssignments) {
    flags.push("No published assignments are currently visible to students.");
  }

  if (input.completionRate < 0.5 && input.visibleAssignments > 0) {
    flags.push("Completion is below the intervention threshold.");
  }

  if (input.overdueAssignments > 0) {
    flags.push("One or more student-visible assignments are overdue.");
  }

  if ((input.blockedAssignments ?? 0) > 0) {
    flags.push("Some assignments still have delivery blockers.");
  }

  if ((input.lmsUnsyncedAssignments ?? 0) > 0) {
    flags.push("Some delivered assignments are not synced to the LMS.");
  }

  return flags.slice(0, 5);
}

export function buildEnterpriseProgressAnalytics(
  snapshot: EnterpriseSnapshot
): EnterpriseProgressAnalytics {
  type ProgressSubject = EnterpriseProgressAnalytics["subjectSummaries"][number]["subject"];
  const riskRank: Record<ProgressRiskLevel, number> = { high: 3, medium: 2, low: 1 };
  const nowTime = Date.now();
  const teachersById = new Map(snapshot.teachers.map((teacher) => [teacher.id, teacher]));
  const classroomsById = new Map(snapshot.classrooms.map((classroom) => [classroom.id, classroom]));
  const assignmentsByClassroom = new Map<string, Assignment[]>();

  snapshot.assignments.forEach((assignment) => {
    const assignments = assignmentsByClassroom.get(assignment.classroomId) ?? [];
    assignments.push(assignment);
    assignmentsByClassroom.set(assignment.classroomId, assignments);
  });

  const visibleAssignments = snapshot.assignments.filter((assignment) => assignment.studentVisible);
  const deliveredAssignments = snapshot.assignments.filter(
    (assignment) => assignment.deliveryStatus === "delivered"
  );
  const overdueAssignments = visibleAssignments.filter((assignment) =>
    isAssignmentOverdue(assignment, nowTime)
  );
  const blockedAssignments = snapshot.assignments.filter(
    (assignment) => assignment.deliveryReadiness.blockers.length > 0
  );
  const lmsUnsyncedAssignments = deliveredAssignments.filter(
    (assignment) => assignment.lmsSyncStatus !== "synced"
  );
  const averageCompletionRate = averageAssignmentCompletion(visibleAssignments);

  const classroomSummaries = snapshot.classrooms.map((classroom) => {
    const classroomAssignments = assignmentsByClassroom.get(classroom.id) ?? [];
    const activeAssignments = classroomAssignments.filter(
      (assignment) => assignment.status !== "draft" && assignment.status !== "closed"
    );
    const studentVisibleAssignments = classroomAssignments.filter(
      (assignment) => assignment.studentVisible
    );
    const classroomOverdueAssignments = studentVisibleAssignments.filter((assignment) =>
      isAssignmentOverdue(assignment, nowTime)
    );
    const classroomBlockedAssignments = classroomAssignments.filter(
      (assignment) => assignment.deliveryReadiness.blockers.length > 0
    );
    const classroomLmsUnsyncedAssignments = classroomAssignments.filter(
      (assignment) =>
        assignment.deliveryStatus === "delivered" && assignment.lmsSyncStatus !== "synced"
    );
    const completionRate = averageAssignmentCompletion(studentVisibleAssignments);
    const teacher = teachersById.get(classroom.teacherId);

    return {
      classroomId: classroom.id,
      classroomName: classroom.name,
      teacherId: classroom.teacherId,
      teacherName: teacher?.name ?? "Unassigned teacher",
      gradeLevel: classroom.gradeLevel,
      subjectFocus: classroom.subjectFocus,
      studentCount: classroom.studentCount,
      activeAssignments: activeAssignments.length,
      averageCompletionRate: completionRate,
      deliveredAssignments: classroomAssignments.filter(
        (assignment) => assignment.deliveryStatus === "delivered"
      ).length,
      overdueAssignments: classroomOverdueAssignments.length,
      masteryBand: masteryBandForRate(completionRate, studentVisibleAssignments.length),
      riskLevel: riskLevelForProgress(
        completionRate,
        studentVisibleAssignments.length,
        classroomOverdueAssignments.length,
        classroomBlockedAssignments.length
      ),
      interventionFlags: buildInterventionFlags({
        visibleAssignments: studentVisibleAssignments.length,
        overdueAssignments: classroomOverdueAssignments.length,
        completionRate,
        blockedAssignments: classroomBlockedAssignments.length,
        lmsUnsyncedAssignments: classroomLmsUnsyncedAssignments.length
      })
    };
  });

  const studentSummaries = snapshot.students.map((student) => {
    const classroom = classroomsById.get(student.classroomId);
    const classroomAssignments = assignmentsByClassroom.get(student.classroomId) ?? [];
    const studentVisibleAssignments = classroomAssignments.filter(
      (assignment) => assignment.studentVisible
    );
    const visibleAssignmentIds = new Set(studentVisibleAssignments.map((assignment) => assignment.id));
    const studentSubmissions = snapshot.studentSubmissions.filter(
      (submission) =>
        submission.studentId === student.id && visibleAssignmentIds.has(submission.assignmentId)
    );
    const studentOverdueAssignments = studentVisibleAssignments.filter((assignment) =>
      isAssignmentOverdue(assignment, nowTime)
    );
    const blockedClassroomAssignments = classroomAssignments.filter(
      (assignment) => assignment.deliveryReadiness.blockers.length > 0
    );
    const completionRate = studentVisibleAssignments.length
      ? roundRate(studentSubmissions.length / studentVisibleAssignments.length)
      : 0;
    const rubricRates = studentSubmissions
      .map((submission) => rubricScoreRate(submission))
      .filter((rate): rate is number => Number.isFinite(rate));
    const reviewedScoreRate = rubricRates.length
      ? roundRate(rubricRates.reduce((sum, rate) => sum + rate, 0) / rubricRates.length)
      : averageReviewedSubmissionScore(studentSubmissions);
    const masteryRate = reviewedScoreRate ?? completionRate;

    return {
      studentId: student.id,
      studentName: student.name,
      classroomId: student.classroomId,
      classroomName: classroom?.name ?? "Unknown classroom",
      gradeLevel: student.gradeLevel,
      completionRate,
      assignmentCount: classroomAssignments.length,
      visibleAssignments: studentVisibleAssignments.length,
      overdueAssignments: studentOverdueAssignments.length,
      masteryBand: masteryBandForRate(masteryRate, studentSubmissions.length),
      riskLevel: riskLevelForProgress(
        completionRate,
        studentVisibleAssignments.length,
        studentOverdueAssignments.length,
        blockedClassroomAssignments.length
      ),
      interventionFlags: buildInterventionFlags({
        visibleAssignments: studentVisibleAssignments.length,
        overdueAssignments: studentOverdueAssignments.length,
        completionRate,
        blockedAssignments: blockedClassroomAssignments.length
      }),
      lastActivityAt:
        latestSubmissionActivity(studentSubmissions) ?? latestAssignmentActivity(studentVisibleAssignments)
    };
  });

  const subjectAssignments = new Map<ProgressSubject, Assignment[]>();
  snapshot.assignments.forEach((assignment) => {
    const classroom = classroomsById.get(assignment.classroomId);
    const subject =
      assignment.resource?.input.subject ?? classroom?.subjectFocus[0] ?? ("general" as ProgressSubject);
    const assignments = subjectAssignments.get(subject) ?? [];
    assignments.push(assignment);
    subjectAssignments.set(subject, assignments);
  });

  const subjectSummaries = Array.from(subjectAssignments.entries()).map(([subject, assignments]) => {
    const subjectVisibleAssignments = assignments.filter((assignment) => assignment.studentVisible);
    const subjectOverdueAssignments = subjectVisibleAssignments.filter((assignment) =>
      isAssignmentOverdue(assignment, nowTime)
    );
    const completionRate = averageAssignmentCompletion(subjectVisibleAssignments);

    return {
      subject,
      assignmentCount: assignments.length,
      averageCompletionRate: completionRate,
      deliveredAssignments: assignments.filter(
        (assignment) => assignment.deliveryStatus === "delivered"
      ).length,
      masteryBand: masteryBandForRate(completionRate, subjectVisibleAssignments.length),
      riskLevel: riskLevelForProgress(
        completionRate,
        subjectVisibleAssignments.length,
        subjectOverdueAssignments.length,
        assignments.filter((assignment) => assignment.deliveryReadiness.blockers.length > 0).length
      )
    };
  });
  const standardSummaries = snapshot.curriculumStandards
    .map((standard) => {
      const matchingScores = snapshot.studentSubmissions.flatMap((submission) =>
        (submission.rubricScores ?? []).filter((score) =>
          score.standardIds.includes(standard.id)
        )
      );
      const averageScore = matchingScores.length
        ? roundRate(
            matchingScores.reduce((sum, score) => sum + score.score / score.maxScore, 0) /
              matchingScores.length
          )
        : 0;

      return {
        standardId: standard.id,
        code: standard.code,
        subject: standard.subject,
        gradeBand: standard.gradeBand,
        description: standard.description,
        reviewedSubmissions: matchingScores.length,
        averageScore,
        masteryBand: masteryBandForRate(averageScore, matchingScores.length),
        riskLevel: riskLevelForProgress(averageScore, matchingScores.length, 0)
      };
    })
    .filter(
      (summary) =>
        summary.reviewedSubmissions > 0 ||
        snapshot.assignments.some((assignment) => assignment.standardIds?.includes(summary.standardId))
    );

  const studentsAtRisk = studentSummaries.filter((student) => student.riskLevel !== "low").length;
  const classroomsAtRisk = classroomSummaries.filter(
    (classroom) => classroom.riskLevel !== "low"
  ).length;

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    averageCompletionRate,
    deliveredAssignments: deliveredAssignments.length,
    visibleAssignments: visibleAssignments.length,
    overdueAssignments: overdueAssignments.length,
    studentsAtRisk,
    classroomsAtRisk,
    masteryBand: masteryBandForRate(averageCompletionRate, visibleAssignments.length),
    riskLevel: riskLevelForProgress(
      averageCompletionRate,
      visibleAssignments.length,
      overdueAssignments.length,
      blockedAssignments.length
    ),
    interventionFlags: buildInterventionFlags({
      visibleAssignments: visibleAssignments.length,
      overdueAssignments: overdueAssignments.length,
      completionRate: averageCompletionRate,
      blockedAssignments: blockedAssignments.length,
      lmsUnsyncedAssignments: lmsUnsyncedAssignments.length
    }),
    studentSummaries: studentSummaries
      .sort(
        (first, second) =>
          riskRank[second.riskLevel] - riskRank[first.riskLevel] ||
          first.completionRate - second.completionRate ||
          first.studentName.localeCompare(second.studentName)
      )
      .slice(0, 20),
    classroomSummaries,
    subjectSummaries,
    standardSummaries
  };
}
