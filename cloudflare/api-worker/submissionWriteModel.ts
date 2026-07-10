import type { QueryResultRow } from "pg";
import type { WorkerAssignmentSubmissionInput } from "./assignmentSubmissionPrimitives";
import { isoTimestamp, isRecord, nonEmptyString, nonNegativeInteger, stringArray } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

export type { WorkerAssignmentSubmissionInput } from "./assignmentSubmissionPrimitives";

/**
 * Slice S18 (`submissionWriteModel.ts`) extracts three functions that were
 * grouped together in the monolith split plan because they share the
 * student-submission and assignment-delivery helper clusters with each
 * other but with almost nothing else still inline in the monolith:
 * `createAssignmentSubmissionInPostgres` (a student submits a response),
 * `reviewAssignmentSubmissionInPostgres` (a teacher scores/returns a
 * submission), and `updateAssignmentDeliveryInPostgres` (publish/close/
 * remind actions on an assignment's delivery state).
 *
 * `WorkerSessionAuthority`, `PolicyDecision`, `WorkerTemplateAssignmentClassroom`,
 * `WorkerLmsIntegration`, `WorkerTemplateAssignmentSecurityPolicy`,
 * `WorkerAssignmentDeliveryReadiness`, `WorkerStudentAssignment`, the
 * review/delivery request-body types, and result types are shared with dozens
 * of other still-inline monolith flows, so this module defines its own
 * structurally-compatible local copies rather than importing the monolith's,
 * per the established "shared types stay, new module gets a compatible local
 * copy" rule. The assignment-submission request type is now imported from and
 * re-exported through its canonical primitive owner.
 *
 * `assignmentDeliveryAssignmentFromRow` (+ its private helper
 * `assignmentDeliveryClassroomIdFromSettings`), `assignmentDeliveryPolicyDecision`,
 * `assignmentDeliveryApplyAction` (+ its private helper `assignmentDeliveryReadiness`
 * and that helper's own private helpers `assignmentDeliveryApprovalStatus`/
 * `assignmentDeliveryLmsSyncStatus`), `assertAssignmentDeliveryActionAllowed`,
 * `assertAssignmentDeliveryActorScope` (+ its private helper
 * `workerHasTenantWideAssignmentDeliveryRole`), `assignmentDeliverySettings`
 * (+ its private helper `assignmentRubricSettingsFromRow`),
 * `assignmentDeliveryAuditMetadata`, `assignmentDeliveryAssignmentForUpdateSql`,
 * `assignmentDeliveryUpdateSql`, `templateAssignmentClassroomForUpdateSql`,
 * `templateAssignmentClassroomFromRow`, `templateAssignmentConnectedLmsIntegrationSql`,
 * `templateAssignmentLmsIntegrationFromRow`, `templateAssignmentSecurityPolicy`,
 * `approvalSubmissionTenantPolicySql`, `progressMasteryBandForRate`, and
 * `requiredGeneratedResourceText` all looked like plausible candidates for
 * exclusive ownership at first read (some are only one call removed from
 * this module's three target functions), but each one is also used by a
 * still-inline flow outside this module's scope: the adoption-readiness
 * handoff flow (`publishAdoptionReadinessAssignmentsInTransaction` and
 * friends), the LMS-sync flow that will become Slice S19
 * (`assignmentLmsSyncAssignmentForUpdateSql`/`assignmentLmsSyncUpdateSql` are
 * literal aliases of the two delivery SQL constants), the progress-tracking
 * read models, or dozens of other row-mapping call sites -- confirmed via a
 * full-file usage count for every candidate before writing any code, not
 * just a spot check. All of these stay in the monolith and are injected
 * here. `assignmentSubmissionAssignmentForUpdateSql` was a pure monolith-level
 * alias (`= assignmentDeliveryAssignmentForUpdateSql`) with its only call site
 * inside this module's `createAssignmentSubmissionInPostgres`, so rather than
 * re-creating a redundant alias this module simply reuses the injected
 * `assignmentDeliveryAssignmentForUpdateSql` dependency for both queries that
 * need it (byte-identical SQL, one fewer injected dependency). By contrast,
 * `assignmentSubmissionStudentFromRow`, `assignmentSubmissionHasTenantWideRole`,
 * `assertAssignmentSubmissionScope`, `assertAssignmentOpenForSubmission`,
 * `buildAssignmentSubmissionPolicyDecision`, `assignmentSubmissionMaxScore`,
 * `assignmentSubmissionFromRow`, `assignmentSubmissionSummaryFromRow`,
 * `assignmentSubmissionUpdatedSettings`, `assignmentSubmissionReviewSubmissionRow`,
 * `assertAssignmentSubmissionReviewScope`, `assignmentSubmissionReviewRubricCriteria`,
 * `assignmentSubmissionReviewScoreFromRequest`, `assignmentSubmissionReviewFeedback`,
 * `studentSubmissionStatuses`, `assignmentSubmissionStudentForUpdateSql`,
 * `assignmentSubmissionInsertSql`, `assignmentSubmissionSummarySql`,
 * `assignmentSubmissionAssignmentUpdateSql`, `assignmentSubmissionReviewForUpdateSql`,
 * and `assignmentSubmissionReviewUpdateSql` looked shared at first glance
 * (same "assignmentSubmission" naming family as some injected constants
 * above) but a full-file usage count showed every call site is inside this
 * module's own three functions, so they moved as module-exclusive helpers/
 * SQL constants. Ran `scripts/dev/verify-extraction-range.py` against every
 * candidate deletion range before removing any code from the monolith, per
 * the standing Slice S11/S13/S16/S17 lesson.
 */
export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerPolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
export type PolicyRuleEffect = "allow" | "block" | "require_approval";

export type PolicyDecision = {
  action: WorkerPolicyAction;
  actorId: string;
  actorName: string;
  allowed: boolean;
  createdAt: string;
  effect: PolicyRuleEffect;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  requestId?: string;
  requiresApproval: boolean;
  ruleIds: string[];
  tenantId: string;
};

export type StudentSubmissionStatus = "not_started" | "submitted" | "reviewed" | "returned";
export type MasteryBand = "developing" | "approaching" | "secure" | "advanced";
export type AssignmentStatus = "draft" | "assigned" | "in_progress" | "submitted" | "reviewed" | "closed";
export type AssignmentDeliveryStatus = "not_ready" | "ready" | "delivered" | "closed" | "blocked";

export type WorkerTemplateAssignmentClassroom = {
  gradeLevel?: string;
  id: string;
  name?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  organizationUnitStatus?: string;
  organizationUnitUuid?: string;
  status?: string;
  subjectFocus?: string[];
  teacherExternalKey?: string;
  teacherName?: string;
};

export type WorkerLmsIntegration = {
  id: string;
  name: string;
  providerKey: string;
  status: string;
};

export type WorkerTemplateAssignmentSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  requireApprovalBeforeSharing: boolean;
};

export type WorkerAssignmentDeliveryReadiness = {
  approvalReady: boolean;
  blockers: string[];
  dueDateReady: boolean;
  lmsReady: boolean;
  recommendedActions: string[];
  resourceReady: boolean;
  status: AssignmentDeliveryStatus;
  studentVisible: boolean;
  warnings: string[];
};

export type WorkerStudentAssignment = Record<string, unknown> & {
  classroomId: string;
  deliveryReadiness: Record<string, unknown>;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  resource?: Record<string, unknown>;
  resourceType: string;
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
  tenantId: string;
  title: string;
};

export type WorkerAssignmentSubmissionReviewRubricScoreInput = {
  criterionId: string;
  feedback?: string;
  score: number;
};

export type WorkerAssignmentSubmissionReviewInput = {
  feedback: string;
  maxScore: number;
  returnToStudent?: boolean;
  rubricScores?: WorkerAssignmentSubmissionReviewRubricScoreInput[];
  score: number;
};

export type WorkerAssignmentSubmissionAssignmentSummary = {
  assignmentId: string;
  averageScore?: number;
  reviewedCount: number;
  studentCompletionRate: number;
  submittedCount: number;
};

export type WorkerStudentSubmissionResult = {
  assignmentId: string;
  classroomId: string;
  feedback?: string;
  id: string;
  masteryBand?: MasteryBand;
  maxScore: number;
  responseText: string;
  returnedAt?: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  rubricScores?: unknown[];
  score?: number;
  status: StudentSubmissionStatus;
  studentId: string;
  studentName: string;
  submittedAt: string;
  tenantId: string;
};

export type WorkerAssignmentSubmissionResult = {
  assignmentSummary: WorkerAssignmentSubmissionAssignmentSummary;
  submission: WorkerStudentSubmissionResult;
};

export type WorkerAssignmentSubmissionReviewScore = {
  maxScore: number;
  masteryBand?: MasteryBand;
  rubricScores?: unknown[];
  score: number;
};

export type WorkerAssignmentDeliveryInput = {
  action: "close" | "publish" | "remind";
  note?: string;
};

export type WorkerAssignmentDeliveryResult = {
  assignment: WorkerStudentAssignment;
  blockers: string[];
  deliveryStatus: AssignmentDeliveryStatus;
  studentVisible: boolean;
  warnings: string[];
};

const studentSubmissionStatuses = new Set<StudentSubmissionStatus>([
  "not_started",
  "submitted",
  "reviewed",
  "returned"
]);

export type SubmissionWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  approvalSubmissionTenantPolicySql: string;
  assertAssignmentDeliveryActionAllowed(input: {
    action: WorkerAssignmentDeliveryInput["action"];
    assignment: WorkerStudentAssignment;
    readiness: WorkerAssignmentDeliveryReadiness;
  }): void;
  assertAssignmentDeliveryActorScope(input: {
    authority: WorkerSessionAuthority;
    classroom: WorkerTemplateAssignmentClassroom;
  }): void;
  assignmentDeliveryApplyAction(input: {
    action: WorkerAssignmentDeliveryInput["action"];
    assignment: WorkerStudentAssignment;
    classroom: WorkerTemplateAssignmentClassroom;
    connectedLmsIntegration?: WorkerLmsIntegration;
    note?: string;
    now: string;
    policyDecisionId?: string;
    securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  }): WorkerStudentAssignment;
  assignmentDeliveryAssignmentForUpdateSql: string;
  assignmentDeliveryAssignmentFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): WorkerStudentAssignment;
  assignmentDeliveryAuditMetadata(input: {
    action: WorkerAssignmentDeliveryInput["action"];
    deliveryStatus: AssignmentDeliveryStatus;
    note?: string;
    policyDecisionId?: string;
    studentVisible: boolean;
  }): Record<string, boolean | null | string>;
  assignmentDeliveryPolicyDecision(input: {
    assignment: WorkerStudentAssignment;
    authority: WorkerSessionAuthority;
    classroom: WorkerTemplateAssignmentClassroom;
    now: Date;
    securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
    tenantExternalKey: string;
  }): PolicyDecision;
  assignmentDeliverySettings(input: {
    assignment: WorkerStudentAssignment;
    row: QueryResultRow;
  }): Record<string, unknown>;
  assignmentDeliveryUpdateSql: string;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "assignment.create" | "assignment.review" | "student.access";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  insertPolicyDecision(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    decision: PolicyDecision;
    tenantUuid: string;
  }): Promise<void>;
  progressMasteryBandForRate(rate: number, assignmentCount: number): MasteryBand;
  requiredGeneratedResourceText(value: unknown, context: string): string;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  templateAssignmentClassroomForUpdateSql: string;
  templateAssignmentClassroomFromRow(row: QueryResultRow): WorkerTemplateAssignmentClassroom;
  templateAssignmentConnectedLmsIntegrationSql: string;
  templateAssignmentLmsIntegrationFromRow(row: QueryResultRow): WorkerLmsIntegration;
  templateAssignmentSecurityPolicy(value: unknown): WorkerTemplateAssignmentSecurityPolicy;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
};

export function createSubmissionWriteModel<Config>(
  dependencies: SubmissionWriteModelDependencies<Config>
): {
  createAssignmentSubmissionInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentSubmissionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentSubmissionResult>;
  reviewAssignmentSubmissionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentSubmissionReviewInput;
    requestId: string;
    submissionId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentSubmissionResult>;
  updateAssignmentDeliveryInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentDeliveryInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentDeliveryResult>;
} {
  function assignmentSubmissionPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assignmentDeliveryPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assignmentSubmissionHasTenantWideRole(authority: WorkerSessionAuthority): boolean {
    return authority.roles.some((role) =>
      role === "owner" ||
      role === "school_admin" ||
      role === "curriculum_lead"
    );
  }

  function assignmentSubmissionStudentFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): {
    classroomId: string;
    classroomName?: string;
    classroomStatus?: string;
    id: string;
    name: string;
    organizationUnitId?: string;
    status: string;
    studentCount: number;
    studentUuid: string;
    teacherId?: string;
    tenantId: string;
  } {
    const metadata = isRecord(input.row.student_metadata) ? input.row.student_metadata : {};
    const id = nonEmptyString(input.row.student_external_key);
    const name = nonEmptyString(input.row.student_name);
    const studentUuid = nonEmptyString(input.row.student_uuid);
    const classroomId = nonEmptyString(input.row.classroom_external_key) ??
      nonEmptyString(metadata.classroomId);

    if (!id || !name || !studentUuid || !classroomId) {
      throw assignmentSubmissionPayloadError(404, "student_not_found");
    }

    return {
      classroomId,
      ...(nonEmptyString(input.row.classroom_name)
        ? { classroomName: nonEmptyString(input.row.classroom_name) }
        : {}),
      ...(nonEmptyString(input.row.classroom_status)
        ? { classroomStatus: nonEmptyString(input.row.classroom_status) }
        : {}),
      id,
      name,
      ...(nonEmptyString(input.row.organization_unit_external_key)
        ? { organizationUnitId: nonEmptyString(input.row.organization_unit_external_key) }
        : {}),
      status: nonEmptyString(input.row.student_status) ?? "suspended",
      studentCount: nonNegativeInteger(input.row.student_count, 0),
      studentUuid,
      ...(nonEmptyString(input.row.teacher_external_key)
        ? { teacherId: nonEmptyString(input.row.teacher_external_key) }
        : {}),
      tenantId: input.tenantExternalKey
    };
  }

  function assertAssignmentSubmissionScope(input: {
    assignment: WorkerStudentAssignment;
    authority: WorkerSessionAuthority;
    student: ReturnType<typeof assignmentSubmissionStudentFromRow>;
  }): void {
    if (input.authority.roles.includes("student")) {
      if (input.authority.userExternalKey !== input.student.id) {
        throw assignmentSubmissionPayloadError(403, "student_submission_scope_denied");
      }

      return;
    }

    if (assignmentSubmissionHasTenantWideRole(input.authority)) {
      return;
    }

    if (input.student.teacherId && input.student.teacherId === input.authority.userExternalKey) {
      return;
    }

    if (
      input.authority.organizationUnitId &&
      input.student.organizationUnitId &&
      input.authority.organizationUnitId === input.student.organizationUnitId
    ) {
      return;
    }

    throw assignmentSubmissionPayloadError(403, "student_submission_scope_denied");
  }

  function assertAssignmentOpenForSubmission(input: {
    assignment: WorkerStudentAssignment;
    student: ReturnType<typeof assignmentSubmissionStudentFromRow>;
  }): void {
    if (input.student.status !== "active") {
      throw assignmentSubmissionPayloadError(403, "student_account_inactive");
    }

    if (input.student.classroomId !== input.assignment.classroomId) {
      throw assignmentSubmissionPayloadError(409, "assignment_student_classroom_mismatch");
    }

    if (input.assignment.status === "closed") {
      throw assignmentSubmissionPayloadError(409, "assignment_closed");
    }

    if (!input.assignment.studentVisible || input.assignment.deliveryStatus !== "delivered") {
      throw assignmentSubmissionPayloadError(409, "assignment_not_open_for_submission");
    }
  }

  function buildAssignmentSubmissionPolicyDecision(input: {
    assignment: WorkerStudentAssignment;
    authority: WorkerSessionAuthority;
    now: Date;
    requestId: string;
    student: ReturnType<typeof assignmentSubmissionStudentFromRow>;
    tenantExternalKey: string;
  }): PolicyDecision {
    return {
      action: "student.access",
      actorId: input.authority.userExternalKey,
      actorName: input.authority.userName,
      allowed: true,
      createdAt: input.now.toISOString(),
      effect: "allow",
      entityId: input.assignment.id,
      entityType: "assignment",
      id: `policy_decision_assignment_submission_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
      reasons: ["Student submission access policy passed."],
      requestId: input.requestId,
      requiresApproval: false,
      ruleIds: [
        `student:${input.student.id}`,
        `classroom:${input.student.classroomId}`
      ],
      tenantId: input.tenantExternalKey
    };
  }

  function assignmentSubmissionMaxScore(feedback: Record<string, unknown>): number {
    const value = Number(feedback.maxScore);

    return Number.isFinite(value) && value > 0 ? value : 10;
  }

  function assignmentSubmissionFromRow(input: {
    assignment: WorkerStudentAssignment;
    row: QueryResultRow;
    student: ReturnType<typeof assignmentSubmissionStudentFromRow>;
    tenantExternalKey: string;
  }): WorkerStudentSubmissionResult {
    const response = isRecord(input.row.response) ? input.row.response : {};
    const feedback = isRecord(input.row.feedback) ? input.row.feedback : {};
    const status = nonEmptyString(input.row.status) as StudentSubmissionStatus | undefined;
    const submittedAt = isoTimestamp(input.row.submitted_at) ?? isoTimestamp(input.row.created_at);
    const reviewedAt = isoTimestamp(input.row.reviewed_at);
    const maxScore = assignmentSubmissionMaxScore(feedback);
    const score = Number(feedback.score);
    const rubricScores = Array.isArray(feedback.rubricScores)
      ? feedback.rubricScores.filter(isRecord)
      : undefined;
    const feedbackText = nonEmptyString(feedback.feedback);
    const masteryBand = nonEmptyString(feedback.masteryBand) as MasteryBand | undefined;

    if (!status || !studentSubmissionStatuses.has(status) || !submittedAt) {
      throw new Error("assignment_submission_readback_invalid");
    }

    return {
      assignmentId: input.assignment.id,
      classroomId: input.student.classroomId,
      id: nonEmptyString(input.row.external_key) ??
        dependencies.requiredGeneratedResourceText(input.row.id, "assignment_submission_id"),
      ...(feedbackText ? { feedback: feedbackText } : {}),
      ...(masteryBand ? { masteryBand } : {}),
      maxScore,
      responseText: nonEmptyString(response.responseText) ?? "",
      ...(reviewedAt ? { reviewedAt } : {}),
      ...(nonEmptyString(input.row.reviewed_by_external_key)
        ? { reviewedById: nonEmptyString(input.row.reviewed_by_external_key) }
        : {}),
      ...(nonEmptyString(input.row.reviewed_by_name)
        ? { reviewedByName: nonEmptyString(input.row.reviewed_by_name) }
        : {}),
      ...(rubricScores?.length ? { rubricScores } : {}),
      ...(Number.isFinite(score) ? { score } : {}),
      status,
      studentId: input.student.id,
      studentName: input.student.name,
      submittedAt,
      tenantId: input.tenantExternalKey,
      ...(status === "returned" && reviewedAt ? { returnedAt: reviewedAt } : {})
    };
  }

  function assignmentSubmissionSummaryFromRow(input: {
    assignmentId: string;
    row: QueryResultRow;
    studentCount: number;
  }): WorkerAssignmentSubmissionAssignmentSummary {
    const submittedCount = nonNegativeInteger(input.row.submitted_count, 0);
    const reviewedCount = nonNegativeInteger(input.row.reviewed_count, 0);
    const averageScore = Number(input.row.average_score);
    const denominator = Math.max(1, input.studentCount || submittedCount || 1);
    const studentCompletionRate = Math.round((submittedCount / denominator) * 100) / 100;

    return {
      assignmentId: input.assignmentId,
      ...(Number.isFinite(averageScore)
        ? { averageScore: Math.round(averageScore * 100) / 100 }
        : {}),
      reviewedCount,
      studentCompletionRate,
      submittedCount
    };
  }

  function assignmentSubmissionUpdatedSettings(input: {
    assignmentRow: QueryResultRow;
    summary: WorkerAssignmentSubmissionAssignmentSummary;
  }): Record<string, unknown> {
    const settings = isRecord(input.assignmentRow.settings) ? input.assignmentRow.settings : {};
    const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
    const summaryPatch = {
      ...(input.summary.averageScore !== undefined
        ? { averageScore: input.summary.averageScore }
        : {}),
      reviewedCount: input.summary.reviewedCount,
      studentCompletionRate: input.summary.studentCompletionRate,
      submittedCount: input.summary.submittedCount
    };

    return {
      ...settings,
      ...summaryPatch,
      legacyAssignment: {
        ...legacyAssignment,
        ...summaryPatch
      }
    };
  }

  function assignmentSubmissionReviewSubmissionRow(row: QueryResultRow): QueryResultRow {
    return {
      created_at: row.submission_created_at,
      external_key: row.submission_external_key,
      feedback: row.submission_feedback,
      id: row.submission_uuid,
      response: row.submission_response,
      reviewed_at: row.submission_reviewed_at,
      reviewed_by_external_key: row.reviewed_by_external_key,
      reviewed_by_name: row.reviewed_by_name,
      status: row.submission_status,
      submitted_at: row.submission_submitted_at,
      updated_at: row.submission_updated_at
    };
  }

  function assertAssignmentSubmissionReviewScope(input: {
    authority: WorkerSessionAuthority;
    row: QueryResultRow;
  }): void {
    if (assignmentSubmissionHasTenantWideRole(input.authority)) {
      return;
    }

    const teacherExternalKey = nonEmptyString(input.row.teacher_external_key);

    if (teacherExternalKey && teacherExternalKey === input.authority.userExternalKey) {
      return;
    }

    throw assignmentSubmissionPayloadError(403, "teacher_assignment_review_scope_denied");
  }

  function assignmentSubmissionReviewRubricCriteria(
    assignment: WorkerStudentAssignment
  ): Map<string, Record<string, unknown>> {
    const rubric = isRecord(assignment.rubric) ? assignment.rubric : {};
    const criteria = Array.isArray(rubric.criteria) ? rubric.criteria.filter(isRecord) : [];

    return new Map(
      criteria
        .map((criterion) => {
          const id = nonEmptyString(criterion.id);

          return id ? [id, criterion] as const : undefined;
        })
        .filter((entry): entry is readonly [string, Record<string, unknown>] => Boolean(entry))
    );
  }

  function assignmentSubmissionReviewScoreFromRequest(input: {
    assignment: WorkerStudentAssignment;
    requestBody: WorkerAssignmentSubmissionReviewInput;
  }): WorkerAssignmentSubmissionReviewScore {
    const requestedRubricScores = input.requestBody.rubricScores;

    if (!requestedRubricScores?.length) {
      const rate = input.requestBody.score / input.requestBody.maxScore;

      return {
        maxScore: input.requestBody.maxScore,
        masteryBand: dependencies.progressMasteryBandForRate(rate, 1),
        score: input.requestBody.score
      };
    }

    const criteria = assignmentSubmissionReviewRubricCriteria(input.assignment);
    const rubricScores = requestedRubricScores.map((scoreInput) => {
      const criterion = criteria.get(scoreInput.criterionId);

      if (!criterion) {
        throw assignmentSubmissionPayloadError(400, "rubric_criterion_not_found");
      }

      const maxScore = Number(criterion.maxScore);

      if (!Number.isFinite(maxScore) || maxScore <= 0 || scoreInput.score > maxScore) {
        throw assignmentSubmissionPayloadError(400, "rubric_score_out_of_range");
      }

      return {
        criterionId: scoreInput.criterionId,
        ...(scoreInput.feedback ? { feedback: scoreInput.feedback } : {}),
        label: nonEmptyString(criterion.label) ?? "Criterion",
        maxScore,
        score: scoreInput.score,
        standardIds: stringArray(criterion.standardIds)
      };
    });
    const totals = rubricScores.reduce(
      (total, score) => ({
        maxScore: total.maxScore + score.maxScore,
        score: total.score + score.score
      }),
      { maxScore: 0, score: 0 }
    );
    const rate = totals.maxScore > 0 ? totals.score / totals.maxScore : 0;

    return {
      maxScore: totals.maxScore,
      masteryBand: dependencies.progressMasteryBandForRate(rate, 1),
      rubricScores,
      score: totals.score
    };
  }

  function assignmentSubmissionReviewFeedback(input: {
    reviewScore: WorkerAssignmentSubmissionReviewScore;
    requestBody: WorkerAssignmentSubmissionReviewInput;
  }): Record<string, unknown> {
    return {
      feedback: input.requestBody.feedback,
      masteryBand: input.reviewScore.masteryBand,
      maxScore: input.reviewScore.maxScore,
      ...(input.reviewScore.rubricScores?.length
        ? { rubricScores: input.reviewScore.rubricScores }
        : {}),
      score: input.reviewScore.score
    };
  }

  async function createAssignmentSubmissionInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentSubmissionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentSubmissionResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "assignment_submission_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "assignment_submission_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "student.access",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const assignmentResult = await client.query(dependencies.assignmentDeliveryAssignmentForUpdateSql, [
          tenantUuid,
          input.assignmentId
        ]);
        const assignmentRow = assignmentResult.rows[0];

        if (!assignmentRow) {
          throw assignmentSubmissionPayloadError(404, "assignment_not_found");
        }

        const assignmentUuid = nonEmptyString(assignmentRow.assignment_uuid);
        const assignment = dependencies.assignmentDeliveryAssignmentFromRow({
          row: assignmentRow,
          tenantExternalKey: input.tenantExternalKey
        });

        if (!assignmentUuid) {
          throw new Error("assignment_submission_assignment_uuid_missing");
        }

        const studentResult = await client.query(assignmentSubmissionStudentForUpdateSql, [
          tenantUuid,
          input.requestBody.studentId
        ]);
        const studentRow = studentResult.rows[0];

        if (!studentRow) {
          throw assignmentSubmissionPayloadError(404, "student_not_found");
        }

        const student = assignmentSubmissionStudentFromRow({
          row: studentRow,
          tenantExternalKey: input.tenantExternalKey
        });

        assertAssignmentSubmissionScope({
          assignment,
          authority,
          student
        });
        assertAssignmentOpenForSubmission({
          assignment,
          student
        });

        const policyDecision = buildAssignmentSubmissionPolicyDecision({
          assignment,
          authority,
          now: input.now,
          requestId: input.requestId,
          student,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.insertPolicyDecision({
          authority,
          client,
          decision: policyDecision,
          tenantUuid
        });

        const nowIso = input.now.toISOString();
        const submissionExternalKey =
          `submission_${input.assignmentId}_${student.id}_${input.now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
        const submissionResult = await client.query(assignmentSubmissionInsertSql, [
          await dependencies.tenantExternalKeyToUuid("enterprise_student_submission", submissionExternalKey),
          tenantUuid,
          submissionExternalKey,
          assignmentUuid,
          student.studentUuid,
          {
            responseText: input.requestBody.responseText
          },
          {
            maxScore: 10
          },
          nowIso
        ]);
        const submissionRow = submissionResult.rows[0];

        if (!submissionRow) {
          throw new Error("assignment_submission_upsert_failed");
        }

        const summaryResult = await client.query(assignmentSubmissionSummarySql, [
          tenantUuid,
          assignmentUuid
        ]);
        const summary = assignmentSubmissionSummaryFromRow({
          assignmentId: assignment.id,
          row: summaryResult.rows[0] ?? {},
          studentCount: student.studentCount
        });
        const updateResult = await client.query(assignmentSubmissionAssignmentUpdateSql, [
          tenantUuid,
          input.assignmentId,
          assignmentSubmissionUpdatedSettings({
            assignmentRow,
            summary
          }),
          nowIso
        ]);

        if (!updateResult.rows[0]) {
          throw new Error("assignment_submission_assignment_summary_update_failed");
        }

        const submission = assignmentSubmissionFromRow({
          assignment,
          row: submissionRow,
          student,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "assignment.submission.created",
          authority,
          client,
          createdAt: input.now,
          entityId: input.assignmentId,
          entityType: "assignment",
          metadata: {
            classroomId: student.classroomId,
            policyDecisionId: policyDecision.id,
            studentId: student.id,
            submissionId: submission.id
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          assignmentSummary: summary,
          submission
        };
      }
    });
  }

  async function reviewAssignmentSubmissionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentSubmissionReviewInput;
    requestId: string;
    submissionId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentSubmissionResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "assignment_submission_review_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "assignment_submission_review_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "assignment.review",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const reviewSourceResult = await client.query(assignmentSubmissionReviewForUpdateSql, [
          tenantUuid,
          input.submissionId
        ]);
        const reviewSourceRow = reviewSourceResult.rows[0];

        if (!reviewSourceRow) {
          throw assignmentSubmissionPayloadError(404, "student_submission_not_found");
        }

        assertAssignmentSubmissionReviewScope({
          authority,
          row: reviewSourceRow
        });

        const assignmentUuid = nonEmptyString(reviewSourceRow.assignment_uuid);
        const assignment = dependencies.assignmentDeliveryAssignmentFromRow({
          row: reviewSourceRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const student = assignmentSubmissionStudentFromRow({
          row: reviewSourceRow,
          tenantExternalKey: input.tenantExternalKey
        });

        if (!assignmentUuid) {
          throw new Error("assignment_submission_review_assignment_uuid_missing");
        }

        const existingSubmission = assignmentSubmissionFromRow({
          assignment,
          row: assignmentSubmissionReviewSubmissionRow(reviewSourceRow),
          student,
          tenantExternalKey: input.tenantExternalKey
        });

        if (existingSubmission.assignmentId !== assignment.id || existingSubmission.studentId !== student.id) {
          throw new Error("assignment_submission_review_relationship_invalid");
        }

        const reviewScore = assignmentSubmissionReviewScoreFromRequest({
          assignment,
          requestBody: input.requestBody
        });
        const nowIso = input.now.toISOString();
        const status: StudentSubmissionStatus = input.requestBody.returnToStudent ? "returned" : "reviewed";
        const updateResult = await client.query(assignmentSubmissionReviewUpdateSql, [
          tenantUuid,
          input.submissionId,
          authority.userUuid,
          status,
          assignmentSubmissionReviewFeedback({
            requestBody: input.requestBody,
            reviewScore
          }),
          nowIso
        ]);
        const updatedSubmissionRow = updateResult.rows[0];

        if (!updatedSubmissionRow) {
          throw new Error("assignment_submission_review_update_failed");
        }

        const summaryResult = await client.query(assignmentSubmissionSummarySql, [
          tenantUuid,
          assignmentUuid
        ]);
        const summary = assignmentSubmissionSummaryFromRow({
          assignmentId: assignment.id,
          row: summaryResult.rows[0] ?? {},
          studentCount: student.studentCount
        });
        const assignmentUpdateResult = await client.query(assignmentSubmissionAssignmentUpdateSql, [
          tenantUuid,
          assignment.id,
          assignmentSubmissionUpdatedSettings({
            assignmentRow: reviewSourceRow,
            summary
          }),
          nowIso
        ]);

        if (!assignmentUpdateResult.rows[0]) {
          throw new Error("assignment_submission_review_assignment_summary_update_failed");
        }

        const submission = assignmentSubmissionFromRow({
          assignment,
          row: {
            ...updatedSubmissionRow,
            reviewed_by_external_key: authority.userExternalKey,
            reviewed_by_name: authority.userName
          },
          student,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "assignment.submission.reviewed",
          authority,
          client,
          createdAt: input.now,
          entityId: assignment.id,
          entityType: "assignment",
          metadata: {
            maxScore: reviewScore.maxScore,
            returned: Boolean(input.requestBody.returnToStudent),
            rubricCriteria: reviewScore.rubricScores?.length ?? 0,
            score: reviewScore.score,
            studentId: student.id,
            submissionId: submission.id
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          assignmentSummary: summary,
          submission
        };
      }
    });
  }

  async function updateAssignmentDeliveryInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentDeliveryInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentDeliveryResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "assignment_delivery_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "assignment_delivery_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "assignment.create",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const assignmentResult = await client.query(dependencies.assignmentDeliveryAssignmentForUpdateSql, [
          tenantUuid,
          input.assignmentId
        ]);
        const assignmentRow = assignmentResult.rows[0];

        if (!assignmentRow) {
          throw assignmentDeliveryPayloadError(404, "assignment_not_found");
        }

        const assignment = dependencies.assignmentDeliveryAssignmentFromRow({
          row: assignmentRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const classroomResult = await client.query(dependencies.templateAssignmentClassroomForUpdateSql, [
          tenantUuid,
          assignment.classroomId
        ]);
        const classroomRow = classroomResult.rows[0];

        if (!classroomRow) {
          throw assignmentDeliveryPayloadError(404, "classroom_not_found");
        }

        const classroom = dependencies.templateAssignmentClassroomFromRow(classroomRow);
        dependencies.assertAssignmentDeliveryActorScope({
          authority,
          classroom
        });

        const securityPolicyResult = await client.query(dependencies.approvalSubmissionTenantPolicySql, [
          tenantUuid
        ]);
        const securityPolicy = dependencies.templateAssignmentSecurityPolicy(
          securityPolicyResult.rows[0]?.settings
        );
        const connectedLmsResult = await client.query(dependencies.templateAssignmentConnectedLmsIntegrationSql, [
          tenantUuid
        ]);
        const connectedLmsIntegration = connectedLmsResult.rows[0]
          ? dependencies.templateAssignmentLmsIntegrationFromRow(connectedLmsResult.rows[0])
          : undefined;
        const policyDecision = input.requestBody.action === "publish"
          ? dependencies.assignmentDeliveryPolicyDecision({
              assignment,
              authority,
              classroom,
              now: input.now,
              securityPolicy,
              tenantExternalKey: input.tenantExternalKey
            })
          : undefined;

        if (policyDecision) {
          await dependencies.insertPolicyDecision({
            authority,
            client,
            decision: policyDecision,
            tenantUuid
          });

          if (!policyDecision.allowed) {
            throw assignmentDeliveryPayloadError(
              409,
              policyDecision.requiresApproval
                ? "assignment_delivery_requires_approval"
                : "assignment_delivery_policy_denied"
            );
          }
        }

        const updatedAssignment = dependencies.assignmentDeliveryApplyAction({
          action: input.requestBody.action,
          assignment,
          classroom,
          connectedLmsIntegration,
          note: input.requestBody.note,
          now: input.now.toISOString(),
          policyDecisionId: policyDecision?.id,
          securityPolicy
        });

        dependencies.assertAssignmentDeliveryActionAllowed({
          action: input.requestBody.action,
          assignment,
          readiness: updatedAssignment.deliveryReadiness as WorkerAssignmentDeliveryReadiness
        });

        const updateResult = await client.query(dependencies.assignmentDeliveryUpdateSql, [
          tenantUuid,
          input.assignmentId,
          updatedAssignment.status,
          updatedAssignment.deliveryStatus,
          dependencies.assignmentDeliverySettings({
            assignment: updatedAssignment,
            row: assignmentRow
          }),
          input.now.toISOString()
        ]);

        if (!updateResult.rows[0]) {
          throw new Error("assignment_delivery_update_failed");
        }

        await dependencies.appendAuditLogEntry({
          action: input.requestBody.action === "remind"
            ? "assignment.reminder.sent"
            : "assignment.delivery.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: input.assignmentId,
          entityType: "assignment",
          metadata: dependencies.assignmentDeliveryAuditMetadata({
            action: input.requestBody.action,
            deliveryStatus: updatedAssignment.deliveryStatus,
            note: input.requestBody.note,
            policyDecisionId: policyDecision?.id,
            studentVisible: updatedAssignment.studentVisible
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          assignment: updatedAssignment,
          blockers: (updatedAssignment.deliveryReadiness as WorkerAssignmentDeliveryReadiness).blockers,
          deliveryStatus: updatedAssignment.deliveryStatus,
          studentVisible: updatedAssignment.studentVisible,
          warnings: (updatedAssignment.deliveryReadiness as WorkerAssignmentDeliveryReadiness).warnings
        };
      }
    });
  }

  return {
    createAssignmentSubmissionInPostgres,
    reviewAssignmentSubmissionInPostgres,
    updateAssignmentDeliveryInPostgres
  };
}

const assignmentSubmissionStudentForUpdateSql = `
SELECT users.id::text AS student_uuid,
  users.external_key AS student_external_key,
  users.name AS student_name,
  users.status AS student_status,
  users.metadata AS student_metadata,
  org.external_key AS organization_unit_external_key,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  classrooms.status AS classroom_status,
  classrooms.student_count,
  teachers.external_key AS teacher_external_key
FROM enterprise_users users
LEFT JOIN enterprise_organization_units org
  ON org.id = users.organization_unit_id
  AND org.tenant_id = users.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.tenant_id = users.tenant_id
  AND classrooms.external_key = users.metadata->>'classroomId'
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = users.tenant_id
  AND teachers.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.user_type = 'student'
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;
const assignmentSubmissionInsertSql = `
INSERT INTO enterprise_student_submissions (
  id, tenant_id, external_key, assignment_id, student_user_id, reviewed_by_user_id,
  status, response, feedback, submitted_at, reviewed_at, created_at, updated_at, deleted_at
)
VALUES ($1, $2, $3, $4, $5, NULL, 'submitted', $6::jsonb, $7::jsonb, $8::timestamptz, NULL, $8::timestamptz, $8::timestamptz, NULL)
ON CONFLICT (tenant_id, assignment_id, student_user_id) DO UPDATE SET
  external_key = COALESCE(enterprise_student_submissions.external_key, EXCLUDED.external_key),
  reviewed_by_user_id = NULL,
  status = 'submitted',
  response = EXCLUDED.response,
  feedback = jsonb_build_object(
    'maxScore',
    CASE
      WHEN jsonb_typeof(enterprise_student_submissions.feedback->'maxScore') = 'number'
      THEN COALESCE((enterprise_student_submissions.feedback->>'maxScore')::double precision, 10)
      ELSE 10
    END
  ),
  submitted_at = EXCLUDED.submitted_at,
  reviewed_at = NULL,
  updated_at = EXCLUDED.updated_at,
  deleted_at = NULL
RETURNING id::text, external_key, status, response, feedback, submitted_at, reviewed_at, created_at, updated_at
`;
const assignmentSubmissionSummarySql = `
SELECT COUNT(*)::int AS submitted_count,
  COUNT(*) FILTER (
    WHERE status IN ('reviewed', 'returned')
      AND jsonb_typeof(feedback->'score') = 'number'
      AND jsonb_typeof(feedback->'maxScore') = 'number'
      AND (feedback->>'maxScore')::double precision > 0
  )::int AS reviewed_count,
  AVG(
    CASE
      WHEN status IN ('reviewed', 'returned')
        AND jsonb_typeof(feedback->'score') = 'number'
        AND jsonb_typeof(feedback->'maxScore') = 'number'
        AND (feedback->>'maxScore')::double precision > 0
      THEN (feedback->>'score')::double precision / (feedback->>'maxScore')::double precision
      ELSE NULL
    END
  )::double precision AS average_score
FROM enterprise_student_submissions
WHERE tenant_id = $1
  AND assignment_id = $2
  AND deleted_at IS NULL
`;
const assignmentSubmissionAssignmentUpdateSql = `
-- assignment_submission_summary_update
UPDATE enterprise_assignments
SET settings = $3::jsonb,
  updated_at = $4::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, settings
`;
const assignmentSubmissionReviewForUpdateSql = `
SELECT submissions.id::text AS submission_uuid,
  submissions.external_key AS submission_external_key,
  submissions.status AS submission_status,
  submissions.response AS submission_response,
  submissions.feedback AS submission_feedback,
  submissions.submitted_at AS submission_submitted_at,
  submissions.reviewed_at AS submission_reviewed_at,
  submissions.created_at AS submission_created_at,
  submissions.updated_at AS submission_updated_at,
  assignments.id::text AS assignment_uuid,
  assignments.external_key,
  assignments.title,
  assignments.status,
  assignments.delivery_status,
  assignments.due_at,
  assignments.settings,
  assignments.created_at,
  org.external_key AS organization_unit_external_key,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at,
  students.id::text AS student_uuid,
  students.external_key AS student_external_key,
  students.name AS student_name,
  students.status AS student_status,
  students.metadata AS student_metadata,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  classrooms.status AS classroom_status,
  classrooms.student_count,
  teachers.external_key AS teacher_external_key,
  reviewers.external_key AS reviewed_by_external_key,
  reviewers.name AS reviewed_by_name
FROM enterprise_student_submissions submissions
JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = submissions.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = submissions.tenant_id
  AND resources.deleted_at IS NULL
LEFT JOIN enterprise_users students
  ON students.id = submissions.student_user_id
  AND students.tenant_id = submissions.tenant_id
  AND students.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.tenant_id = submissions.tenant_id
  AND classrooms.external_key = students.metadata->>'classroomId'
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = submissions.tenant_id
  AND teachers.deleted_at IS NULL
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = submissions.reviewed_by_user_id
  AND reviewers.tenant_id = submissions.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.external_key = $2
  AND submissions.deleted_at IS NULL
FOR UPDATE OF submissions, assignments
`;
const assignmentSubmissionReviewUpdateSql = `
-- assignment_submission_review_update
UPDATE enterprise_student_submissions
SET reviewed_by_user_id = $3,
  status = $4,
  feedback = $5::jsonb,
  reviewed_at = $6::timestamptz,
  updated_at = $6::timestamptz,
  deleted_at = NULL
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING id::text, external_key, status, response, feedback, submitted_at, reviewed_at, created_at, updated_at
`;
