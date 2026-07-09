import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

export const studentAssignmentsStudentReadModelSql = `
SELECT students.external_key AS student_external_key,
  students.name AS student_name,
  students.status,
  student_org.external_key AS organization_unit_external_key,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  teachers.external_key AS teacher_external_key
FROM enterprise_users students
LEFT JOIN enterprise_organization_units student_org
  ON student_org.id = students.organization_unit_id
  AND student_org.tenant_id = students.tenant_id
  AND student_org.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = students.metadata->>'classroomId'
  AND classrooms.tenant_id = students.tenant_id
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = students.tenant_id
  AND teachers.deleted_at IS NULL
WHERE students.tenant_id = $1
  AND students.external_key = $2
  AND students.user_type = 'student'
  AND students.deleted_at IS NULL
LIMIT 1
`;

export const studentAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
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
  resources.created_at AS resource_created_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND assignments.settings->>'classroomId' = $2
  AND COALESCE((assignments.settings->>'studentVisible')::boolean, false) = true
ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
`;

export const progressAnalyticsClassroomsReadModelSql = `
SELECT classrooms.external_key AS classroom_external_key,
  classrooms.name,
  classrooms.grade_level,
  classrooms.student_count,
  classrooms.subject_focus,
  teachers.external_key AS teacher_external_key,
  teachers.name AS teacher_name
FROM enterprise_classrooms classrooms
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = classrooms.tenant_id
  AND teachers.deleted_at IS NULL
WHERE classrooms.tenant_id = $1
  AND classrooms.deleted_at IS NULL
  AND classrooms.status = 'active'
ORDER BY classrooms.name ASC, classrooms.external_key ASC
`;

export const progressAnalyticsStudentsReadModelSql = `
SELECT students.external_key AS student_external_key,
  students.name AS student_name,
  students.metadata->>'classroomId' AS classroom_external_key,
  students.metadata->>'gradeLevel' AS grade_level,
  classrooms.grade_level AS classroom_grade_level
FROM enterprise_users students
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = students.metadata->>'classroomId'
  AND classrooms.tenant_id = students.tenant_id
  AND classrooms.deleted_at IS NULL
WHERE students.tenant_id = $1
  AND students.user_type = 'student'
  AND students.status = 'active'
  AND students.deleted_at IS NULL
ORDER BY students.name ASC, students.external_key ASC
`;

export const progressAnalyticsAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
  assignments.created_at,
  assignments.settings->>'classroomId' AS classroom_external_key,
  org.external_key AS organization_unit_external_key,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at
FROM enterprise_assignments assignments
LEFT JOIN enterprise_organization_units org
  ON org.id = assignments.organization_unit_id
  AND org.tenant_id = assignments.tenant_id
  AND org.deleted_at IS NULL
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
ORDER BY assignments.due_at ASC NULLS LAST, assignments.created_at DESC
`;

export const progressAnalyticsSubmissionsReadModelSql = `
SELECT assignments.external_key AS assignment_external_key,
  assignments.settings AS assignment_settings,
  students.external_key AS student_external_key,
  students.name AS student_name,
  reviewers.external_key AS reviewed_by_external_key,
  reviewers.name AS reviewed_by_name,
  submissions.status,
  submissions.response,
  submissions.feedback,
  submissions.submitted_at,
  submissions.reviewed_at
FROM enterprise_student_submissions submissions
LEFT JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
LEFT JOIN enterprise_users students
  ON students.id = submissions.student_user_id
  AND students.tenant_id = submissions.tenant_id
  AND students.deleted_at IS NULL
LEFT JOIN enterprise_users reviewers
  ON reviewers.id = submissions.reviewed_by_user_id
  AND reviewers.tenant_id = submissions.tenant_id
  AND reviewers.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.deleted_at IS NULL
ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
`;

export const progressAnalyticsCurriculumStandardsReadModelSql = `
SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'curriculum_standard'
  AND deleted_at IS NULL
ORDER BY order_index ASC, external_key ASC
`;

export const curriculumCoverageAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.settings
FROM enterprise_assignments assignments
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
ORDER BY assignments.created_at DESC, assignments.external_key ASC
`;

export const curriculumCoverageSubmissionRubricScoresReadModelSql = `
SELECT assignments.external_key AS assignment_external_key,
  submissions.feedback
FROM enterprise_student_submissions submissions
LEFT JOIN enterprise_assignments assignments
  ON assignments.id = submissions.assignment_id
  AND assignments.tenant_id = submissions.tenant_id
  AND assignments.deleted_at IS NULL
WHERE submissions.tenant_id = $1
  AND submissions.deleted_at IS NULL
ORDER BY submissions.submitted_at DESC NULLS LAST, submissions.created_at DESC
`;

export const curriculumCoverageCurriculumStandardsReadModelSql =
  progressAnalyticsCurriculumStandardsReadModelSql;

export const templateLineageTemplateReadModelSql = `
SELECT templates.id::text, templates.external_key,
  owners.external_key AS owner_external_key,
  owners.name AS owner_name,
  owner_org.external_key AS owner_organization_unit_external_key,
  template_org.name AS organization_unit_name,
  template_org_parent.external_key AS organization_unit_parent_external_key,
  templates.name, templates.visibility, templates.lifecycle_status,
  templates.current_version, templates.template, templates.governance,
  templates.created_at, templates.updated_at
FROM enterprise_resource_templates templates
LEFT JOIN enterprise_users owners
  ON owners.id = templates.owner_user_id
  AND owners.tenant_id = templates.tenant_id
  AND owners.deleted_at IS NULL
LEFT JOIN enterprise_organization_units owner_org
  ON owner_org.id = owners.organization_unit_id
  AND owner_org.tenant_id = owners.tenant_id
  AND owner_org.deleted_at IS NULL
LEFT JOIN enterprise_organization_units template_org
  ON template_org.tenant_id = templates.tenant_id
  AND template_org.external_key = templates.template->>'organizationUnitId'
  AND template_org.deleted_at IS NULL
LEFT JOIN enterprise_organization_units template_org_parent
  ON template_org_parent.id = template_org.parent_id
  AND template_org_parent.tenant_id = template_org.tenant_id
  AND template_org_parent.deleted_at IS NULL
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
LIMIT 1
`;

export const templateLineageAssignmentsReadModelSql = `
SELECT assignments.external_key, assignments.title, assignments.status,
  assignments.delivery_status, assignments.due_at, assignments.settings,
  assignments.created_at,
  resources.external_key AS resource_external_key,
  resources.title AS resource_title,
  resources.resource_type AS resource_type,
  resources.subject AS resource_subject,
  resources.grade_level AS resource_grade_level,
  resources.input AS resource_input,
  resources.content AS resource_content,
  resources.governance AS resource_governance,
  resources.created_at AS resource_created_at,
  classrooms.external_key AS classroom_external_key,
  classrooms.name AS classroom_name,
  teachers.name AS teacher_name
FROM enterprise_assignments assignments
LEFT JOIN enterprise_resources resources
  ON resources.id = assignments.resource_id
  AND resources.tenant_id = assignments.tenant_id
  AND resources.deleted_at IS NULL
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.external_key = assignments.settings->>'classroomId'
  AND classrooms.tenant_id = assignments.tenant_id
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = assignments.tenant_id
  AND teachers.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.deleted_at IS NULL
  AND (
    assignments.settings->'legacyAssignment'->>'sourceTemplateId' = $2
    OR EXISTS (
      SELECT 1
      FROM enterprise_audit_log audit
      WHERE audit.tenant_id = assignments.tenant_id
        AND audit.action = 'template.assignment.created'
        AND audit.entity_id = $2
        AND audit.metadata->>'assignmentId' = assignments.external_key
    )
  )
ORDER BY assignments.created_at DESC, assignments.external_key
`;

export const templateLineageAuditReadModelSql = `
SELECT audit.entity_id, audit.metadata, audit.created_at,
  audit.metadata->>'assignmentId' AS assignment_id,
  audit.metadata->>'templateVersion' AS template_version,
  audit.metadata->>'templateVersionId' AS template_version_id
FROM enterprise_audit_log audit
WHERE audit.tenant_id = $1
  AND audit.action = 'template.assignment.created'
  AND audit.entity_id = $2
ORDER BY audit.created_at DESC
`;

export type InstructionalReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type GeneratedInstructionalReadInput<Config> = InstructionalReadInput<Config> & {
  generatedAt: Date;
};

export type StudentAssignmentsReadInput<Config> = InstructionalReadInput<Config> & {
  requestId: string;
  studentId: string;
};

export type TemplateLineageReadInput<Config> = InstructionalReadInput<Config> & {
  generatedAt: string;
  templateId: string;
};

type InstructionalReadPermission = "analytics.read" | "enterprise.read";
type StudentAssignmentReadPermission = "student.access" | "assignment.review";
type InstructionalAuthorizationStatus = 403 | 404 | 503;

type InstructionalReadAuthority = {
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

type InstructionalStudentRow = {
  classroom_external_key: string | null;
  organization_unit_external_key: string | null;
  status: string | null;
  student_external_key: string | null;
};

type CurriculumCoverageReportInput<AssignmentStandardIds, CurriculumStandard, RubricScores> = {
  assignmentStandardIds: AssignmentStandardIds[];
  generatedAt: string;
  standards: CurriculumStandard[];
  submissionRubricScores: RubricScores[];
  tenantExternalKey: string;
};

type RiskRegisterInput<AiSafetyEvaluation, LaunchPolicy, OperationalRow, TenantProfile> = {
  aiSafetyEvaluations: AiSafetyEvaluation[];
  generatedAt: string;
  operationalRows: OperationalRow[];
  policy: LaunchPolicy;
  tenantExternalKey: string;
  tenantProfile: TenantProfile;
};

type ProgressAnalyticsInput<
  Assignment,
  Classroom,
  CurriculumStandard,
  Student,
  Submission
> = {
  assignments: Assignment[];
  classrooms: Classroom[];
  generatedAt: string;
  standards: CurriculumStandard[];
  students: Student[];
  submissions: Submission[];
  tenantExternalKey: string;
};

type TemplateLineageReportInput<Template> = {
  assignmentRows: QueryResultRow[];
  auditRows: QueryResultRow[];
  generatedAt: string;
  template: Template;
  tenantExternalKey: string;
};

export type InstructionalReadModelDependencies<
  Config,
  Authority extends InstructionalReadAuthority,
  StudentRow extends InstructionalStudentRow,
  AssignmentStandardIds,
  CurriculumRubricScores,
  CurriculumStandard,
  CurriculumCoverageReport,
  RiskTenantProfile,
  LaunchPolicy,
  OperationalRow,
  AiSafetyEvaluationRow,
  AiSafetyEvaluation,
  RiskRegister,
  ProgressClassroom,
  ProgressStudent,
  ProgressAssignment,
  ProgressSubmission,
  ProgressAnalytics,
  StudentAssignment,
  Template,
  TemplateLineageReport
> = {
  aiSafetyEvaluationFromRow(
    row: AiSafetyEvaluationRow,
    tenantExternalKey: string
  ): AiSafetyEvaluation;
  aiSafetyEvaluationRowFromQueryRow(row: QueryResultRow): AiSafetyEvaluationRow;
  aiSafetyEvaluationsReadModelSql: string;
  appendAuditLogEntry(input: {
    action: string;
    authority: Authority;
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
  assertStudentAssignmentScope(input: {
    authority: Authority;
    student: StudentRow;
    studentId: string;
  }): void;
  authorizeWorkerSessionForAnyRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permissions: StudentAssignmentReadPermission[];
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: InstructionalReadPermission;
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<Authority>;
  buildWorkerCurriculumCoverageReport(
    input: CurriculumCoverageReportInput<
      AssignmentStandardIds,
      CurriculumStandard,
      CurriculumRubricScores
    >
  ): CurriculumCoverageReport;
  buildWorkerProgressAnalytics(
    input: ProgressAnalyticsInput<
      ProgressAssignment,
      ProgressClassroom,
      CurriculumStandard,
      ProgressStudent,
      ProgressSubmission
    >
  ): ProgressAnalytics;
  buildWorkerRiskRegister(
    input: RiskRegisterInput<AiSafetyEvaluation, LaunchPolicy, OperationalRow, RiskTenantProfile>
  ): RiskRegister | Promise<RiskRegister>;
  buildWorkerTemplateLineageReport(
    input: TemplateLineageReportInput<Template>
  ): TemplateLineageReport;
  createAuthorizationError(status: InstructionalAuthorizationStatus, code: string): Error;
  curriculumCoverageAssignmentStandardIdsFromRow(row: QueryResultRow): AssignmentStandardIds;
  curriculumCoverageRubricScoresFromRow(row: QueryResultRow): CurriculumRubricScores;
  curriculumStandardFromRow(
    row: QueryResultRow,
    tenantExternalKey: string
  ): CurriculumStandard | Promise<CurriculumStandard>;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchPolicy;
  launchOperationsPolicyReadModelSql: string;
  progressAssignmentFromRow(
    row: QueryResultRow,
    tenantExternalKey: string
  ): ProgressAssignment;
  progressClassroomFromRow(row: QueryResultRow): ProgressClassroom;
  progressStudentFromRow(row: QueryResultRow): ProgressStudent;
  progressSubmissionFromRow(row: QueryResultRow): ProgressSubmission;
  requiredSessionProof(request: Request): string;
  riskRegisterOperationalReadModelSql: string;
  riskRegisterOperationalRecordTypes: readonly string[];
  riskRegisterTenantProfileFromRow(
    row: QueryResultRow | undefined,
    tenantExternalKey: string
  ): RiskTenantProfile;
  riskRegisterTenantProfileSql: string;
  riskRegisterVerifiedOperationalRows(
    rows: QueryResultRow[],
    tenantExternalKey: string
  ): OperationalRow[] | Promise<OperationalRow[]>;
  serviceName: string;
  studentAssignmentFromRow(
    row: QueryResultRow,
    input: { classroomId: string; tenantExternalKey: string }
  ): StudentAssignment;
  studentRowFromQueryRow(row: QueryResultRow): StudentRow;
  templateLineageTemplateFromRow(row: QueryResultRow, tenantExternalKey: string): Template;
  templateVisibleToAuthority(input: { authority: Authority; template: Template }): boolean;
  tenantExternalKeyToUuid(
    scope: "enterprise_tenant",
    tenantExternalKey: string
  ): Promise<string>;
};

export function createInstructionalReadModel<
  Config,
  Authority extends InstructionalReadAuthority,
  StudentRow extends InstructionalStudentRow,
  AssignmentStandardIds,
  CurriculumRubricScores,
  CurriculumStandard,
  CurriculumCoverageReport,
  RiskTenantProfile,
  LaunchPolicy,
  OperationalRow,
  AiSafetyEvaluationRow,
  AiSafetyEvaluation,
  RiskRegister,
  ProgressClassroom,
  ProgressStudent,
  ProgressAssignment,
  ProgressSubmission,
  ProgressAnalytics,
  StudentAssignment,
  Template,
  TemplateLineageReport
>(
  dependencies: InstructionalReadModelDependencies<
    Config,
    Authority,
    StudentRow,
    AssignmentStandardIds,
    CurriculumRubricScores,
    CurriculumStandard,
    CurriculumCoverageReport,
    RiskTenantProfile,
    LaunchPolicy,
    OperationalRow,
    AiSafetyEvaluationRow,
    AiSafetyEvaluation,
    RiskRegister,
    ProgressClassroom,
    ProgressStudent,
    ProgressAssignment,
    ProgressSubmission,
    ProgressAnalytics,
    StudentAssignment,
    Template,
    TemplateLineageReport
  >
) {
  async function readCurriculumCoverageFromPostgres(
    input: GeneratedInstructionalReadInput<Config>
  ): Promise<CurriculumCoverageReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "curriculum_coverage_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "curriculum_coverage_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "analytics.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const assignmentResult = await client.query(curriculumCoverageAssignmentsReadModelSql, [
          tenantUuid
        ]);
        const submissionResult = await client.query(
          curriculumCoverageSubmissionRubricScoresReadModelSql,
          [tenantUuid]
        );
        const standardResult = await client.query(
          curriculumCoverageCurriculumStandardsReadModelSql,
          [tenantUuid]
        );
        const standards = await Promise.all(
          standardResult.rows.map((row) =>
            dependencies.curriculumStandardFromRow(row, input.tenantExternalKey)
          )
        );

        return dependencies.buildWorkerCurriculumCoverageReport({
          assignmentStandardIds: assignmentResult.rows.map(
            dependencies.curriculumCoverageAssignmentStandardIdsFromRow
          ),
          generatedAt: input.generatedAt.toISOString(),
          standards,
          submissionRubricScores: submissionResult.rows.map(
            dependencies.curriculumCoverageRubricScoresFromRow
          ),
          tenantExternalKey: input.tenantExternalKey
        });
      }
    });
  }

  async function readRiskRegisterFromPostgres(
    input: GeneratedInstructionalReadInput<Config>
  ): Promise<RiskRegister> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "risk_register_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "risk_register_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "analytics.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantProfileResult = await client.query(dependencies.riskRegisterTenantProfileSql, [
          tenantUuid
        ]);
        const launchPolicyResult = await client.query(
          dependencies.launchOperationsPolicyReadModelSql,
          [tenantUuid]
        );
        const operationalResult = await client.query(
          dependencies.riskRegisterOperationalReadModelSql,
          [tenantUuid, [...dependencies.riskRegisterOperationalRecordTypes]]
        );
        const aiSafetyResult = await client.query(dependencies.aiSafetyEvaluationsReadModelSql, [
          tenantUuid
        ]);
        const operationalRows = await dependencies.riskRegisterVerifiedOperationalRows(
          operationalResult.rows,
          input.tenantExternalKey
        );

        return dependencies.buildWorkerRiskRegister({
          aiSafetyEvaluations: aiSafetyResult.rows.map((row) =>
            dependencies.aiSafetyEvaluationFromRow(
              dependencies.aiSafetyEvaluationRowFromQueryRow(row),
              input.tenantExternalKey
            )
          ),
          generatedAt: input.generatedAt.toISOString(),
          operationalRows,
          policy: dependencies.launchOperationsPolicyFromRow(launchPolicyResult.rows[0]),
          tenantExternalKey: input.tenantExternalKey,
          tenantProfile: dependencies.riskRegisterTenantProfileFromRow(
            tenantProfileResult.rows[0],
            input.tenantExternalKey
          )
        });
      }
    });
  }

  async function readProgressAnalyticsFromPostgres(
    input: GeneratedInstructionalReadInput<Config>
  ): Promise<ProgressAnalytics> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "progress_analytics_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "progress_analytics_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "analytics.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const classroomResult = await client.query(progressAnalyticsClassroomsReadModelSql, [
          tenantUuid
        ]);
        const studentResult = await client.query(progressAnalyticsStudentsReadModelSql, [
          tenantUuid
        ]);
        const assignmentResult = await client.query(progressAnalyticsAssignmentsReadModelSql, [
          tenantUuid
        ]);
        const submissionResult = await client.query(progressAnalyticsSubmissionsReadModelSql, [
          tenantUuid
        ]);
        const standardResult = await client.query(
          progressAnalyticsCurriculumStandardsReadModelSql,
          [tenantUuid]
        );
        const standards = await Promise.all(
          standardResult.rows.map((row) =>
            dependencies.curriculumStandardFromRow(row, input.tenantExternalKey)
          )
        );

        return dependencies.buildWorkerProgressAnalytics({
          assignments: assignmentResult.rows.map((row) =>
            dependencies.progressAssignmentFromRow(row, input.tenantExternalKey)
          ),
          classrooms: classroomResult.rows.map(dependencies.progressClassroomFromRow),
          generatedAt: input.generatedAt.toISOString(),
          standards,
          students: studentResult.rows.map(dependencies.progressStudentFromRow),
          submissions: submissionResult.rows.map(dependencies.progressSubmissionFromRow),
          tenantExternalKey: input.tenantExternalKey
        });
      }
    });
  }

  async function readStudentAssignmentsFromPostgres(
    input: StudentAssignmentsReadInput<Config>
  ): Promise<StudentAssignment[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "student_assignments_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "student_assignments_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForAnyRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permissions: ["student.access", "assignment.review"],
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const studentResult = await client.query(studentAssignmentsStudentReadModelSql, [
          tenantUuid,
          input.studentId
        ]);
        const student = studentResult.rows[0]
          ? dependencies.studentRowFromQueryRow(studentResult.rows[0])
          : undefined;

        if (!student?.student_external_key) {
          throw dependencies.createAuthorizationError(404, "student_not_found");
        }

        if (student.status !== "active") {
          throw dependencies.createAuthorizationError(403, "student_account_inactive");
        }

        if (!student.classroom_external_key) {
          throw dependencies.createAuthorizationError(503, "student_classroom_reference_invalid");
        }

        const classroomId = student.classroom_external_key;

        dependencies.assertStudentAssignmentScope({
          authority,
          student,
          studentId: input.studentId
        });

        const assignmentsResult = await client.query(studentAssignmentsReadModelSql, [
          tenantUuid,
          classroomId
        ]);
        const assignments = assignmentsResult.rows.map((row) =>
          dependencies.studentAssignmentFromRow(row, {
            classroomId,
            tenantExternalKey: input.tenantExternalKey
          })
        );

        await dependencies.appendAuditLogEntry({
          action: "student.assignments.read",
          authority,
          client,
          createdAt: input.now,
          entityId: input.studentId,
          entityType: "student",
          metadata: {
            assignmentCount: assignments.length,
            classroomId,
            organizationUnitId: student.organization_unit_external_key,
            sessionId: authority.externalKey
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return assignments;
      }
    });
  }

  async function readTemplateLineageFromPostgres(
    input: TemplateLineageReadInput<Config>
  ): Promise<TemplateLineageReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_lineage_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_lineage_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const templateResult = await client.query(templateLineageTemplateReadModelSql, [
          tenantUuid,
          input.templateId
        ]);
        const templateRow = templateResult.rows[0];

        if (!templateRow) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const template = dependencies.templateLineageTemplateFromRow(
          templateRow,
          input.tenantExternalKey
        );

        if (!dependencies.templateVisibleToAuthority({ authority, template })) {
          throw dependencies.createAuthorizationError(403, "template_not_visible");
        }

        const auditResult = await client.query(templateLineageAuditReadModelSql, [
          tenantUuid,
          input.templateId
        ]);
        const assignmentResult = await client.query(templateLineageAssignmentsReadModelSql, [
          tenantUuid,
          input.templateId
        ]);

        return dependencies.buildWorkerTemplateLineageReport({
          assignmentRows: assignmentResult.rows,
          auditRows: auditResult.rows,
          generatedAt: input.generatedAt,
          template,
          tenantExternalKey: input.tenantExternalKey
        });
      }
    });
  }

  return {
    readCurriculumCoverageFromPostgres,
    readProgressAnalyticsFromPostgres,
    readRiskRegisterFromPostgres,
    readStudentAssignmentsFromPostgres,
    readTemplateLineageFromPostgres
  };
}
