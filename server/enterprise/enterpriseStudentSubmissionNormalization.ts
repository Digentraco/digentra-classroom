import type {
  Assignment,
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  CreateStudentSubmissionInput,
  EnterpriseRole,
  EnterpriseSnapshot,
  MasteryBand,
  PolicyAction,
  PolicyDecision,
  ReviewStudentSubmissionInput,
  RubricCriterionScore,
  StudentAccount,
  StudentSubmission
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateCreateStudentSubmissionInput,
  validateReviewStudentSubmissionInput
} from "./enterpriseLearningValidation";
import type { PolicyContext } from "./enterprisePolicyDecision";
import { masteryBandForRate } from "./enterpriseProgressAnalytics";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { applySubmissionSummaries } from "./enterpriseSubmissionSummaries";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface StudentSubmissionActorContext {
  id: string;
  name: string;
  roles: EnterpriseRole[];
  tenantId: string;
  organizationUnitId?: string;
}

export interface StudentSubmissionSource {
  assignment: Assignment;
  classroom?: ClassroomGroup;
  student: StudentAccount;
}

export interface StudentSubmissionReviewSource {
  assignment: Assignment;
  classroom?: ClassroomGroup;
  submission: StudentSubmission;
}

export interface StudentSubmissionCreationWorkflowDependencies<
  Actor extends StudentSubmissionActorContext
> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  assertPolicyAllowed: (decision: PolicyDecision, status?: number) => void;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistStudentSubmissionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  submissionIdFactory: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface StudentSubmissionReviewWorkflowDependencies<
  Actor extends StudentSubmissionActorContext
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistStudentSubmissionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function masteryBandFromScore(
  score: number | undefined,
  maxScore: number | undefined
): MasteryBand | undefined {
  if (!Number.isFinite(score) || !Number.isFinite(maxScore) || !maxScore) {
    return undefined;
  }

  return masteryBandForRate((score ?? 0) / (maxScore ?? 1), 1);
}

export function normalizeRubricScores(
  scores: RubricCriterionScore[] | undefined,
  assignment: Assignment | undefined
): RubricCriterionScore[] | undefined {
  if (!scores?.length) {
    return undefined;
  }

  return scores.map((scoreItem) => {
    const criterion = assignment?.rubric?.criteria.find(
      (item) => item.id === scoreItem.criterionId
    );
    const maxScore = criterion?.maxScore ?? scoreItem.maxScore;

    return {
      criterionId: scoreItem.criterionId,
      label: scoreItem.label || criterion?.label || "Criterion",
      score: Math.max(0, Math.min(maxScore, scoreItem.score)),
      maxScore,
      feedback: scoreItem.feedback?.trim() || undefined,
      standardIds: Array.from(
        new Set(scoreItem.standardIds?.length ? scoreItem.standardIds : criterion?.standardIds ?? [])
      )
    };
  });
}

export function normalizeStudentSubmissions(
  submissions: StudentSubmission[] | undefined,
  snapshot: Pick<EnterpriseSnapshot, "tenant" | "students" | "assignments">
): StudentSubmission[] {
  return (submissions ?? []).map((submission) => {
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
      masteryBand: submission.masteryBand ?? masteryBandFromScore(score, maxScore),
      rubricScores: normalizeRubricScores(submission.rubricScores, assignment)
    };
  });
}

export function assertStudentSubmissionSource(input: {
  assignment?: Assignment;
  student?: StudentAccount;
}): { assignment: Assignment; student: StudentAccount } {
  if (!input.student) {
    throw new EnterpriseRepositoryError(404, "Student account was not found.");
  }

  if (!input.assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  return {
    assignment: input.assignment,
    student: input.student
  };
}

export function assertStudentSubmissionAllowed(input: {
  actor: StudentSubmissionActorContext;
  classroom?: ClassroomGroup;
  source: StudentSubmissionSource;
}): void {
  if (input.source.student.status !== "active") {
    throw new EnterpriseRepositoryError(403, "Student account is not active.");
  }

  if (input.actor.roles.includes("student") && input.actor.id !== input.source.student.id) {
    throw new EnterpriseRepositoryError(403, "Students can only submit their own work.");
  }

  const isTenantWideActor = input.actor.roles.some((role) =>
    ["owner", "school_admin", "curriculum_lead"].includes(role)
  );

  if (
    !input.actor.roles.includes("student") &&
    !isTenantWideActor &&
    input.classroom?.teacherId !== input.actor.id &&
    input.actor.organizationUnitId !== input.source.student.organizationUnitId
  ) {
    throw new EnterpriseRepositoryError(
      403,
      "Actor cannot submit work outside their classroom or organization scope."
    );
  }
}

export function assertAssignmentOpenForStudentSubmission(source: StudentSubmissionSource): void {
  if (source.assignment.classroomId !== source.student.classroomId) {
    throw new EnterpriseRepositoryError(409, "Assignment is not assigned to this student classroom.");
  }

  if (!source.assignment.studentVisible || source.assignment.deliveryStatus !== "delivered") {
    throw new EnterpriseRepositoryError(409, "Assignment is not open for student submissions.");
  }

  if (source.assignment.status === "closed") {
    throw new EnterpriseRepositoryError(409, "Closed assignments cannot receive submissions.");
  }
}

export function buildStudentSubmissionRecord(input: {
  actor: StudentSubmissionActorContext;
  existingSubmission?: StudentSubmission;
  now: string;
  request: CreateStudentSubmissionInput;
  source: StudentSubmissionSource;
  submissionId: string;
}): StudentSubmission {
  const responseText = input.request.responseText.trim();

  if (!responseText) {
    throw new EnterpriseRepositoryError(400, "Submission response cannot be empty.");
  }

  return {
    ...(input.existingSubmission ?? {
      id: input.submissionId,
      tenantId: input.actor.tenantId,
      assignmentId: input.source.assignment.id,
      studentId: input.source.student.id,
      studentName: input.source.student.name,
      classroomId: input.source.student.classroomId,
      maxScore: 10
    }),
    status: "submitted",
    responseText,
    submittedAt: input.now,
    reviewedAt: undefined,
    reviewedById: undefined,
    reviewedByName: undefined,
    score: undefined,
    masteryBand: undefined,
    feedback: undefined,
    returnedAt: undefined
  };
}

export function applyStudentSubmissionSnapshotPatch(input: {
  existingSubmission?: StudentSubmission;
  snapshot: EnterpriseSnapshot;
  submission: StudentSubmission;
}): EnterpriseSnapshot {
  const studentSubmissions = input.existingSubmission
    ? input.snapshot.studentSubmissions.map((item) =>
        item.id === input.existingSubmission?.id ? input.submission : item
      )
    : [input.submission, ...input.snapshot.studentSubmissions];

  return {
    ...input.snapshot,
    assignments: applySubmissionSummaries(
      input.snapshot.assignments,
      studentSubmissions,
      input.snapshot.classrooms ?? []
    ),
    studentSubmissions
  };
}

export function studentSubmissionCreatedAuditMetadata(input: {
  classroomId: string;
  policyDecisionId: string;
  studentId: string;
  submissionId: string;
}): Record<string, string> {
  return {
    submissionId: input.submissionId,
    studentId: input.studentId,
    classroomId: input.classroomId,
    policyDecisionId: input.policyDecisionId
  };
}

function shouldUsePostgresAuthoritativeStudentSubmissionPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertStudentSubmissionPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: string;
  persistStudentSubmissionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeStudentSubmissionPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistStudentSubmissionMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export async function runStudentSubmissionCreationWorkflow<
  Actor extends StudentSubmissionActorContext
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: StudentSubmissionCreationWorkflowDependencies<Actor>;
  request: CreateStudentSubmissionInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateStudentSubmissionInput(input.request);
  const usePostgresAuthoritativePersistence = assertStudentSubmissionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "student submission creation",
    persistStudentSubmissionMutationToPostgres:
      input.dependencies.persistStudentSubmissionMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const student = baselineSnapshot.students.find((item) => item.id === request.studentId);
  const assignment = baselineSnapshot.assignments.find(
    (item) => item.id === request.assignmentId
  );
  const source = assertStudentSubmissionSource({ assignment, student });

  input.dependencies.assertTenantScoped(input.actor, source.student.tenantId);
  input.dependencies.assertTenantScoped(input.actor, source.assignment.tenantId);

  const classroom = baselineSnapshot.classrooms.find(
    (item) => item.id === source.assignment.classroomId
  );
  assertStudentSubmissionAllowed({
    actor: input.actor,
    classroom,
    source: {
      ...source,
      classroom
    }
  });
  assertAssignmentOpenForStudentSubmission(source);

  const decision = await input.dependencies.applyPolicyDecision("student.access", input.actor, {
    entityType: "assignment",
    entityId: source.assignment.id,
    organizationUnitId: source.student.organizationUnitId,
    classroomId: source.student.classroomId
  });
  input.dependencies.assertPolicyAllowed(decision, 403);

  const now = new Date().toISOString();
  if (usePostgresAuthoritativePersistence) {
    const existingSubmission = baselineSnapshot.studentSubmissions.find(
      (submission) =>
        submission.assignmentId === source.assignment.id && submission.studentId === source.student.id
    );
    const submission = buildStudentSubmissionRecord({
      actor: input.actor,
      existingSubmission,
      now,
      request,
      source,
      submissionId: existingSubmission?.id ?? input.dependencies.submissionIdFactory()
    });
    const nextSnapshot = applyStudentSubmissionSnapshotPatch({
      existingSubmission,
      snapshot: baselineSnapshot,
      submission
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.submission.created",
        "assignment",
        source.assignment.id,
        studentSubmissionCreatedAuditMetadata({
          submissionId: submission.id,
          studentId: source.student.id,
          classroomId: source.student.classroomId,
          policyDecisionId: decision.id
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistStudentSubmissionMutationToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    const persistedSubmission = persistedSnapshot.studentSubmissions.find(
      (item) => item.id === submission.id
    );

    if (!persistedSubmission) {
      throw new EnterpriseRepositoryError(500, "Student submission was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedSubmission.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          studentSubmissions: input.baseSnapshot.studentSubmissions,
          students: input.baseSnapshot.students
        }
      : stateToUpdate.snapshot;
    const latestStudent = liveSnapshot.students.find(
      (item) => item.id === request.studentId
    );
    const latestAssignment = liveSnapshot.assignments.find(
      (item) => item.id === request.assignmentId
    );
    const latestSource = assertStudentSubmissionSource({
      assignment: latestAssignment,
      student: latestStudent
    });

    input.dependencies.assertTenantScoped(input.actor, latestSource.student.tenantId);
    input.dependencies.assertTenantScoped(input.actor, latestSource.assignment.tenantId);

    const latestClassroom = liveSnapshot.classrooms.find(
      (item) => item.id === latestSource.assignment.classroomId
    );
    assertStudentSubmissionAllowed({
      actor: input.actor,
      classroom: latestClassroom,
      source: {
        ...latestSource,
        classroom: latestClassroom
      }
    });
    assertAssignmentOpenForStudentSubmission(latestSource);

    const existingSubmission = liveSnapshot.studentSubmissions.find(
      (submission) =>
        submission.assignmentId === latestSource.assignment.id &&
        submission.studentId === latestSource.student.id
    );
    const submission = buildStudentSubmissionRecord({
      actor: input.actor,
      existingSubmission,
      now,
      request,
      source: latestSource,
      submissionId: existingSubmission?.id ?? input.dependencies.submissionIdFactory()
    });

    return {
      ...stateToUpdate,
      snapshot: applyStudentSubmissionSnapshotPatch({
        existingSubmission,
        snapshot: liveSnapshot,
        submission
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.submission.created",
          "assignment",
          latestSource.assignment.id,
          studentSubmissionCreatedAuditMetadata({
            submissionId: submission.id,
            studentId: latestSource.student.id,
            classroomId: latestSource.student.classroomId,
            policyDecisionId: decision.id
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export function assertStudentSubmissionReviewSource(input: {
  actor: StudentSubmissionActorContext;
  assignment?: Assignment;
  classroom?: ClassroomGroup;
  submission?: StudentSubmission;
}): StudentSubmissionReviewSource {
  if (!input.submission) {
    throw new EnterpriseRepositoryError(404, "Student submission was not found.");
  }

  if (!input.assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  const isTenantWideActor = input.actor.roles.some((role) =>
    ["owner", "school_admin", "curriculum_lead"].includes(role)
  );

  if (!isTenantWideActor && input.classroom?.teacherId !== input.actor.id) {
    throw new EnterpriseRepositoryError(
      403,
      "Teachers can only review submissions for their own classroom assignments."
    );
  }

  return {
    assignment: input.assignment,
    classroom: input.classroom,
    submission: input.submission
  };
}

export function buildReviewedStudentSubmission(input: {
  actor: StudentSubmissionActorContext;
  assignment: Assignment;
  now: string;
  request: ReviewStudentSubmissionInput;
  submission: StudentSubmission;
}): StudentSubmission {
  if (
    input.request.maxScore <= 0 ||
    input.request.score < 0 ||
    input.request.score > input.request.maxScore
  ) {
    throw new EnterpriseRepositoryError(400, "Submission score must be between 0 and maxScore.");
  }

  const rubricScores = buildReviewedRubricScores(input.request, input.assignment);
  const rubricTotal = rubricScores?.reduce(
    (total, score) => ({
      score: total.score + score.score,
      maxScore: total.maxScore + score.maxScore
    }),
    { score: 0, maxScore: 0 }
  );
  const finalScore = rubricTotal?.maxScore ? rubricTotal.score : input.request.score;
  const finalMaxScore = rubricTotal?.maxScore || input.request.maxScore;

  return {
    ...input.submission,
    status: input.request.returnToStudent ? "returned" : "reviewed",
    score: finalScore,
    maxScore: finalMaxScore,
    masteryBand: masteryBandFromScore(finalScore, finalMaxScore),
    rubricScores,
    feedback: input.request.feedback.trim(),
    reviewedAt: input.now,
    reviewedById: input.actor.id,
    reviewedByName: input.actor.name,
    returnedAt: input.request.returnToStudent ? input.now : input.submission.returnedAt
  };
}

export function studentSubmissionReviewedAuditMetadata(input: {
  maxScore: number;
  returned?: boolean;
  rubricScores?: RubricCriterionScore[];
  score: number;
  studentId: string;
  submissionId: string;
}): Record<string, boolean | number | string> {
  return {
    submissionId: input.submissionId,
    studentId: input.studentId,
    score: input.score,
    maxScore: input.maxScore,
    rubricCriteria: input.rubricScores?.length ?? 0,
    returned: Boolean(input.returned)
  };
}

export async function runStudentSubmissionReviewWorkflow<
  Actor extends StudentSubmissionActorContext
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: StudentSubmissionReviewWorkflowDependencies<Actor>;
  request: ReviewStudentSubmissionInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateReviewStudentSubmissionInput(input.request);
  const usePostgresAuthoritativePersistence = assertStudentSubmissionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "student submission review",
    persistStudentSubmissionMutationToPostgres:
      input.dependencies.persistStudentSubmissionMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const submission = baselineSnapshot.studentSubmissions.find(
    (item) => item.id === request.submissionId
  );

  if (!submission) {
    throw new EnterpriseRepositoryError(404, "Student submission was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, submission.tenantId);

  const now = new Date().toISOString();
  if (usePostgresAuthoritativePersistence) {
    const assignment = baselineSnapshot.assignments.find(
      (item) => item.id === submission.assignmentId
    );
    const classroom = assignment
      ? baselineSnapshot.classrooms.find((item) => item.id === assignment.classroomId)
      : undefined;
    const reviewSource = assertStudentSubmissionReviewSource({
      actor: input.actor,
      assignment,
      classroom,
      submission
    });
    const nextSubmission = buildReviewedStudentSubmission({
      actor: input.actor,
      assignment: reviewSource.assignment,
      now,
      request,
      submission: reviewSource.submission
    });
    const nextSnapshot = applyStudentSubmissionSnapshotPatch({
      existingSubmission: submission,
      snapshot: baselineSnapshot,
      submission: nextSubmission
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.submission.reviewed",
        "assignment",
        reviewSource.assignment.id,
        studentSubmissionReviewedAuditMetadata({
          submissionId: submission.id,
          studentId: submission.studentId,
          score: nextSubmission.score ?? 0,
          maxScore: nextSubmission.maxScore,
          rubricScores: nextSubmission.rubricScores,
          returned: request.returnToStudent
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistStudentSubmissionMutationToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    const persistedSubmission = persistedSnapshot.studentSubmissions.find(
      (item) => item.id === submission.id
    );

    if (!persistedSubmission) {
      throw new EnterpriseRepositoryError(500, "Student submission review was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedSubmission.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          studentSubmissions: input.baseSnapshot.studentSubmissions,
          students: input.baseSnapshot.students
        }
      : stateToUpdate.snapshot;
    const latestSubmission = liveSnapshot.studentSubmissions.find(
      (item) => item.id === request.submissionId
    );

    if (!latestSubmission) {
      throw new EnterpriseRepositoryError(404, "Student submission was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, latestSubmission.tenantId);

    const assignment = liveSnapshot.assignments.find(
      (item) => item.id === latestSubmission.assignmentId
    );
    const classroom = assignment
      ? liveSnapshot.classrooms.find((item) => item.id === assignment.classroomId)
      : undefined;
    const reviewSource = assertStudentSubmissionReviewSource({
      actor: input.actor,
      assignment,
      classroom,
      submission: latestSubmission
    });
    const nextSubmission = buildReviewedStudentSubmission({
      actor: input.actor,
      assignment: reviewSource.assignment,
      now,
      request,
      submission: reviewSource.submission
    });

    return {
      ...stateToUpdate,
      snapshot: applyStudentSubmissionSnapshotPatch({
        existingSubmission: latestSubmission,
        snapshot: liveSnapshot,
        submission: nextSubmission
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.submission.reviewed",
          "assignment",
          reviewSource.assignment.id,
          studentSubmissionReviewedAuditMetadata({
            submissionId: latestSubmission.id,
            studentId: latestSubmission.studentId,
            score: nextSubmission.score ?? 0,
            maxScore: nextSubmission.maxScore,
            rubricScores: nextSubmission.rubricScores,
            returned: request.returnToStudent
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function buildReviewedRubricScores(
  input: ReviewStudentSubmissionInput,
  assignment: Assignment
): RubricCriterionScore[] | undefined {
  if (!input.rubricScores?.length) {
    return undefined;
  }

  return input.rubricScores.map((score) => {
    const criterion = assignment.rubric?.criteria.find(
      (item) => item.id === score.criterionId
    );

    if (!criterion) {
      throw new EnterpriseRepositoryError(
        400,
        `Rubric criterion was not found: ${score.criterionId}`
      );
    }

    if (score.score < 0 || score.score > criterion.maxScore) {
      throw new EnterpriseRepositoryError(
        400,
        `Rubric score for ${criterion.label} must be between 0 and ${criterion.maxScore}.`
      );
    }

    return {
      criterionId: criterion.id,
      label: criterion.label,
      score: score.score,
      maxScore: criterion.maxScore,
      feedback: score.feedback?.trim() || undefined,
      standardIds: criterion.standardIds
    };
  });
}
