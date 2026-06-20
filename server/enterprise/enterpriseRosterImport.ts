import { createHash, randomUUID } from "crypto";
import { z } from "zod";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseRole,
  EnterpriseSnapshot,
  PlanUsageSnapshot,
  RosterImportClassroomRow,
  RosterImportIssue,
  RosterImportIssueQueueItem,
  RosterImportResult,
  RosterImportRun,
  RosterImportStudentRow,
  RosterImportTeacherRow,
  RosterSyncFrequency,
  RosterSyncJob,
  RosterSyncJobRunResult,
  RosterSyncRun,
  RunRosterImportInput,
  RunRosterSyncJobInput,
  StudentAccount,
  TeacherSeat,
  UpsertRosterSyncJobInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const rosterImportRoleBoundarySchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

const rosterImportSubjectBoundarySchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

const rosterImportObject = <Shape extends z.ZodRawShape>(shape: Shape) => z.object(shape).strict();

const rosterImportTeacherRowBoundarySchema = rosterImportObject({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(160),
  organizationUnitId: z.string().trim().min(1).max(120).optional(),
  roles: z.array(rosterImportRoleBoundarySchema).min(1).max(4).optional()
});

const rosterImportClassroomRowBoundarySchema = rosterImportObject({
  name: z.string().trim().min(1).max(100),
  gradeLevel: z.string().trim().min(1).max(40),
  organizationUnitId: z.string().trim().min(1).max(120).optional(),
  teacherId: z.string().trim().min(1).max(120).optional(),
  teacherEmail: z.string().trim().email().max(160).optional(),
  studentCount: z.number().int().min(0).max(500).optional(),
  subjectFocus: z.array(rosterImportSubjectBoundarySchema).min(1).max(8)
});

const rosterImportStudentRowBoundarySchema = rosterImportObject({
  name: z.string().trim().min(1).max(100),
  gradeLevel: z.string().trim().min(1).max(40),
  classroomId: z.string().trim().min(1).max(120).optional(),
  classroomName: z.string().trim().min(1).max(100).optional(),
  organizationUnitId: z.string().trim().min(1).max(120).optional()
});

const runRosterImportBoundarySchema = rosterImportObject({
  source: z.enum(["csv", "sis", "manual"]),
  mode: z.enum(["dry_run", "apply"]),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  teachers: z.array(rosterImportTeacherRowBoundarySchema).max(1000).optional(),
  classrooms: z.array(rosterImportClassroomRowBoundarySchema).max(1000).optional(),
  students: z.array(rosterImportStudentRowBoundarySchema).max(1000).optional()
}).refine(
  (input) => input.teachers?.length || input.classrooms?.length || input.students?.length,
  "Roster import must include at least one row."
);

const rosterSyncSamplePayloadBoundarySchema = rosterImportObject({
  teachers: z.array(rosterImportTeacherRowBoundarySchema).max(1000).optional(),
  classrooms: z.array(rosterImportClassroomRowBoundarySchema).max(1000).optional(),
  students: z.array(rosterImportStudentRowBoundarySchema).max(1000).optional()
});

const upsertRosterSyncJobBoundarySchema = rosterImportObject({
  id: z.string().trim().min(1).max(120).optional(),
  source: z.enum(["sis", "csv"]),
  providerName: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
  frequency: z.enum(["manual", "hourly", "daily", "weekly"]),
  mode: z.enum(["dry_run", "apply"]),
  nextRunAt: z.string().datetime().optional(),
  samplePayload: rosterSyncSamplePayloadBoundarySchema
});

const runRosterSyncJobBoundarySchema = rosterImportObject({
  jobId: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[A-Za-z0-9_.:-]+$/, "Roster sync job identifiers must be stable safe identifiers.")
});

export interface RosterImportActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface RosterImportDependencies {
  computePlanUsage: (snapshot: EnterpriseSnapshot) => PlanUsageSnapshot;
  normalizeStaffRoles: (roles: EnterpriseRole[], allowOwner: boolean) => EnterpriseRole[];
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
}

export interface RosterImportWorkflowDependencies<
  Actor extends RosterImportActor = RosterImportActor
> extends RosterImportDependencies {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistRosterImportToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  persistRosterSyncJobRunToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  rosterSyncRunIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface RosterSyncJobUpsertWorkflowDependencies<
  Actor extends RosterImportActor = RosterImportActor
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
  now?: () => string;
  persistRosterSyncJobUpsertToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  rosterSyncJobIdFactory?: (input: UpsertRosterSyncJobInput) => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface PreparedRosterImportRun {
  run: RosterImportRun;
  teachersToCreate: TeacherSeat[];
  classroomsToCreate: ClassroomGroup[];
  studentsToCreate: StudentAccount[];
}

export interface RosterImportReplayArtifacts {
  auditMetadata: Record<string, string>;
  importRun: RosterImportRun;
}

export interface RosterImportApplicationArtifacts {
  action: AuditAction;
  auditMetadata: Record<string, null | number | string>;
  issueQueueItems: RosterImportIssueQueueItem[];
  notification?: AdminNotification;
  prepared: PreparedRosterImportRun;
}

export function assertRosterImportHasRows(input: RunRosterImportInput): void {
  if (!(input.teachers?.length || input.classrooms?.length || input.students?.length)) {
    throw new EnterpriseRepositoryError(400, "Roster import must include at least one row.");
  }
}

export function validateRunRosterImportInput(input: RunRosterImportInput): RunRosterImportInput {
  const parsed = runRosterImportBoundarySchema.safeParse(input);

  if (!parsed.success) {
    throw new EnterpriseRepositoryError(
      400,
      `Invalid roster import input: ${formatBoundaryIssues(parsed.error)}`
    );
  }

  return parsed.data;
}

export function validateUpsertRosterSyncJobInput(
  input: UpsertRosterSyncJobInput
): UpsertRosterSyncJobInput {
  const parsed = upsertRosterSyncJobBoundarySchema.safeParse(input);

  if (!parsed.success) {
    throw new EnterpriseRepositoryError(
      400,
      `Invalid roster sync job input: ${formatBoundaryIssues(parsed.error)}`
    );
  }

  return parsed.data;
}

export function validateRunRosterSyncJobInput(
  input: RunRosterSyncJobInput
): RunRosterSyncJobInput {
  const parsed = runRosterSyncJobBoundarySchema.safeParse(input);

  if (!parsed.success) {
    throw new EnterpriseRepositoryError(
      400,
      `Invalid roster sync job run input: ${formatBoundaryIssues(parsed.error)}`
    );
  }

  return parsed.data;
}

export function rosterImportIdempotencyKey(input: RunRosterImportInput): string | undefined {
  return input.idempotencyKey?.trim() || undefined;
}

export function resolveRosterImportReplay(input: {
  idempotencyKey?: string;
  payloadHash: string;
  runs: RosterImportRun[];
}): RosterImportRun | undefined {
  if (!input.idempotencyKey) {
    return undefined;
  }

  const existingRun = input.runs.find((run) => run.idempotencyKey === input.idempotencyKey);

  if (existingRun?.payloadHash && existingRun.payloadHash !== input.payloadHash) {
    throw new EnterpriseRepositoryError(
      409,
      "Roster import idempotency key conflicts with a different payload."
    );
  }

  return existingRun;
}

export function rosterImportReplayAuditMetadata(input: {
  idempotencyKey: string;
  payloadHash: string;
  run: RosterImportRun;
}): Record<string, string> {
  return {
    idempotencyKey: input.idempotencyKey,
    payloadHash: input.payloadHash,
    replayedImportRunId: input.run.id,
    status: input.run.status
  };
}

export function buildRosterImportReplayArtifacts(input: {
  idempotencyKey: string;
  payloadHash: string;
  run: RosterImportRun;
}): RosterImportReplayArtifacts {
  return {
    auditMetadata: rosterImportReplayAuditMetadata(input),
    importRun: {
      ...input.run,
      idempotentReplayOf: input.run.id
    }
  };
}

function importIssue(
  rowType: RosterImportIssue["rowType"],
  rowIndex: number,
  level: RosterImportIssue["level"],
  message: string,
  field?: string
): RosterImportIssue {
  return { rowType, rowIndex, level, field, message };
}

function resolveImportOrganizationUnitId(
  snapshot: EnterpriseSnapshot,
  organizationUnitId: string | undefined,
  issues: RosterImportIssue[],
  rowType: RosterImportIssue["rowType"],
  rowIndex: number,
  dependencies: RosterImportDependencies
): string | undefined {
  try {
    return dependencies.resolveOrganizationUnitId(snapshot, organizationUnitId);
  } catch (error) {
    issues.push(
      importIssue(
        rowType,
        rowIndex,
        "error",
        error instanceof Error ? error.message : "Organization unit is invalid.",
        "organizationUnitId"
      )
    );
    return undefined;
  }
}

function canonicalizeRosterImportInput(input: RunRosterImportInput): RunRosterImportInput {
  return {
    source: input.source,
    mode: input.mode,
    idempotencyKey: input.idempotencyKey?.trim() || undefined,
    teachers: (input.teachers ?? []).map((teacher) => ({
      name: teacher.name.trim(),
      email: teacher.email.trim().toLowerCase(),
      organizationUnitId: teacher.organizationUnitId?.trim() || undefined,
      roles: teacher.roles?.slice().sort()
    })),
    classrooms: (input.classrooms ?? []).map((classroom) => ({
      name: classroom.name.trim(),
      gradeLevel: classroom.gradeLevel.trim(),
      organizationUnitId: classroom.organizationUnitId?.trim() || undefined,
      teacherId: classroom.teacherId?.trim() || undefined,
      teacherEmail: classroom.teacherEmail?.trim().toLowerCase() || undefined,
      studentCount: classroom.studentCount,
      subjectFocus: classroom.subjectFocus.slice().sort()
    })),
    students: (input.students ?? []).map((student) => ({
      name: student.name.trim(),
      gradeLevel: student.gradeLevel.trim(),
      classroomId: student.classroomId?.trim() || undefined,
      classroomName: student.classroomName?.trim() || undefined,
      organizationUnitId: student.organizationUnitId?.trim() || undefined
    }))
  };
}

export function rosterImportPayloadHash(input: RunRosterImportInput): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalizeRosterImportInput(input)))
    .digest("hex");
}

export function buildRosterImportRun(
  input: RunRosterImportInput,
  actor: RosterImportActor,
  snapshot: EnterpriseSnapshot,
  dependencies: RosterImportDependencies
): PreparedRosterImportRun {
  const now = new Date().toISOString();
  const issues: RosterImportIssue[] = [];
  const teacherIdsByEmail = new Map(
    snapshot.teachers.map((teacher) => [teacher.email.toLowerCase(), teacher.id])
  );
  const teacherOrgById = new Map(
    snapshot.teachers.map((teacher) => [teacher.id, teacher.organizationUnitId])
  );
  const classroomIdsByName = new Map(
    snapshot.classrooms.map((classroom) => [classroom.name.trim().toLowerCase(), classroom.id])
  );
  const classroomOrgById = new Map(
    snapshot.classrooms.map((classroom) => [classroom.id, classroom.organizationUnitId])
  );
  const existingStudentKeys = new Set(
    snapshot.students.map((student) => `${student.classroomId}:${student.name.trim().toLowerCase()}`)
  );
  const importedTeacherEmails = new Set<string>();
  const importedClassroomNames = new Set<string>();
  const importedStudentKeys = new Set<string>();
  const teachersToCreate: TeacherSeat[] = [];
  const classroomsToCreate: ClassroomGroup[] = [];
  const studentsToCreate: StudentAccount[] = [];
  let teachersSkipped = 0;
  let classroomsSkipped = 0;
  let studentsSkipped = 0;

  (input.teachers ?? []).forEach((row: RosterImportTeacherRow, index) => {
    const email = row.email.trim().toLowerCase();
    const name = row.name.trim();

    if (!name) {
      issues.push(importIssue("teacher", index, "error", "Teacher name is required.", "name"));
      teachersSkipped += 1;
      return;
    }

    if (!email || !email.includes("@")) {
      issues.push(importIssue("teacher", index, "error", "Valid teacher email is required.", "email"));
      teachersSkipped += 1;
      return;
    }

    if (teacherIdsByEmail.has(email)) {
      issues.push(importIssue("teacher", index, "warning", "Teacher already exists and will be skipped.", "email"));
      teachersSkipped += 1;
      return;
    }

    if (importedTeacherEmails.has(email)) {
      issues.push(importIssue("teacher", index, "error", "Duplicate teacher email in import.", "email"));
      teachersSkipped += 1;
      return;
    }

    let roles: EnterpriseRole[];
    try {
      roles = dependencies.normalizeStaffRoles(row.roles?.length ? row.roles : ["teacher"], false);
    } catch (error) {
      issues.push(
        importIssue(
          "teacher",
          index,
          "error",
          error instanceof Error ? error.message : "Teacher role is invalid.",
          "roles"
        )
      );
      teachersSkipped += 1;
      return;
    }

    const organizationUnitId = resolveImportOrganizationUnitId(
      snapshot,
      row.organizationUnitId,
      issues,
      "teacher",
      index,
      dependencies
    );

    if (issues.some((issue) => issue.rowType === "teacher" && issue.rowIndex === index && issue.level === "error")) {
      teachersSkipped += 1;
      return;
    }

    const teacher: TeacherSeat = {
      id: `teacher_${Date.now()}_${index}_${randomUUID().slice(0, 8)}`,
      tenantId: actor.tenantId,
      name,
      email,
      organizationUnitId,
      roles,
      status: "invited",
      resourcesCreated: 0,
      lastActiveAt: now
    };

    importedTeacherEmails.add(email);
    teacherIdsByEmail.set(email, teacher.id);
    teacherOrgById.set(teacher.id, organizationUnitId);
    teachersToCreate.push(teacher);
  });

  (input.classrooms ?? []).forEach((row: RosterImportClassroomRow, index) => {
    const name = row.name.trim();
    const nameKey = name.toLowerCase();

    if (!name || !row.gradeLevel.trim()) {
      issues.push(importIssue("classroom", index, "error", "Classroom name and grade level are required."));
      classroomsSkipped += 1;
      return;
    }

    if (!row.subjectFocus.length) {
      issues.push(importIssue("classroom", index, "error", "At least one subject focus is required.", "subjectFocus"));
      classroomsSkipped += 1;
      return;
    }

    if (classroomIdsByName.has(nameKey)) {
      issues.push(importIssue("classroom", index, "warning", "Classroom already exists and will be skipped.", "name"));
      classroomsSkipped += 1;
      return;
    }

    if (importedClassroomNames.has(nameKey)) {
      issues.push(importIssue("classroom", index, "error", "Duplicate classroom name in import.", "name"));
      classroomsSkipped += 1;
      return;
    }

    const teacherId = row.teacherId || (row.teacherEmail ? teacherIdsByEmail.get(row.teacherEmail.trim().toLowerCase()) : undefined);
    if (!teacherId) {
      issues.push(importIssue("classroom", index, "error", "Classroom teacher was not found.", "teacherEmail"));
      classroomsSkipped += 1;
      return;
    }

    const organizationUnitId = resolveImportOrganizationUnitId(
      snapshot,
      row.organizationUnitId || teacherOrgById.get(teacherId),
      issues,
      "classroom",
      index,
      dependencies
    );

    if (issues.some((issue) => issue.rowType === "classroom" && issue.rowIndex === index && issue.level === "error")) {
      classroomsSkipped += 1;
      return;
    }

    const classroom: ClassroomGroup = {
      id: `class_${Date.now()}_${index}_${randomUUID().slice(0, 8)}`,
      tenantId: actor.tenantId,
      name,
      gradeLevel: row.gradeLevel.trim(),
      organizationUnitId,
      teacherId,
      studentCount: row.studentCount ?? 0,
      subjectFocus: row.subjectFocus
    };

    importedClassroomNames.add(nameKey);
    classroomIdsByName.set(nameKey, classroom.id);
    classroomOrgById.set(classroom.id, organizationUnitId);
    classroomsToCreate.push(classroom);
  });

  (input.students ?? []).forEach((row: RosterImportStudentRow, index) => {
    const name = row.name.trim();
    const classroomId =
      row.classroomId ||
      (row.classroomName ? classroomIdsByName.get(row.classroomName.trim().toLowerCase()) : undefined);

    if (!name || !row.gradeLevel.trim()) {
      issues.push(importIssue("student", index, "error", "Student name and grade level are required."));
      studentsSkipped += 1;
      return;
    }

    if (!classroomId) {
      issues.push(importIssue("student", index, "error", "Student classroom was not found.", "classroomName"));
      studentsSkipped += 1;
      return;
    }

    const studentKey = `${classroomId}:${name.toLowerCase()}`;
    if (existingStudentKeys.has(studentKey)) {
      issues.push(importIssue("student", index, "warning", "Student already exists in this classroom and will be skipped.", "name"));
      studentsSkipped += 1;
      return;
    }

    if (importedStudentKeys.has(studentKey)) {
      issues.push(importIssue("student", index, "error", "Duplicate student in import.", "name"));
      studentsSkipped += 1;
      return;
    }

    const organizationUnitId = resolveImportOrganizationUnitId(
      snapshot,
      row.organizationUnitId || classroomOrgById.get(classroomId),
      issues,
      "student",
      index,
      dependencies
    );

    if (issues.some((issue) => issue.rowType === "student" && issue.rowIndex === index && issue.level === "error")) {
      studentsSkipped += 1;
      return;
    }

    importedStudentKeys.add(studentKey);
    studentsToCreate.push({
      id: `student_${Date.now()}_${index}_${randomUUID().slice(0, 8)}`,
      tenantId: actor.tenantId,
      name,
      gradeLevel: row.gradeLevel.trim(),
      classroomId,
      organizationUnitId,
      status: "active",
      activeAssignments: snapshot.assignments.filter((assignment) => assignment.classroomId === classroomId).length
    });
  });

  const usage = dependencies.computePlanUsage(snapshot);
  if (usage.teacherSeatsUsed + teachersToCreate.length > usage.teacherSeatLimit) {
    issues.push(
      importIssue(
        "teacher",
        -1,
        "error",
        `Import would exceed tenant teacher seat limit (${usage.teacherSeatLimit}).`,
        "seatLimit"
      )
    );
  }

  if (usage.studentsUsed + studentsToCreate.length > usage.studentLimit) {
    issues.push(
      importIssue(
        "student",
        -1,
        "error",
        `Import would exceed tenant student limit (${usage.studentLimit}).`,
        "studentLimit"
      )
    );
  }

  usage.organizationUsage.forEach((organizationUsage) => {
    const newTeacherCount = teachersToCreate.filter(
      (teacher) => teacher.organizationUnitId === organizationUsage.organizationUnitId
    ).length;
    const newStudentCount = studentsToCreate.filter(
      (student) => student.organizationUnitId === organizationUsage.organizationUnitId
    ).length;

    if (organizationUsage.teacherSeatsUsed + newTeacherCount > organizationUsage.teacherSeatLimit) {
      issues.push(
        importIssue(
          "teacher",
          -1,
          "error",
          `Import would exceed teacher seat limit for ${organizationUsage.organizationUnitName}.`,
          "organizationTeacherSeatLimit"
        )
      );
    }

    if (organizationUsage.studentsUsed + newStudentCount > organizationUsage.studentLimit) {
      issues.push(
        importIssue(
          "student",
          -1,
          "error",
          `Import would exceed student limit for ${organizationUsage.organizationUnitName}.`,
          "organizationStudentLimit"
        )
      );
    }
  });

  const summary = {
    teachersToCreate: teachersToCreate.length,
    teachersSkipped,
    classroomsToCreate: classroomsToCreate.length,
    classroomsSkipped,
    studentsToCreate: studentsToCreate.length,
    studentsSkipped,
    warnings: issues.filter((issue) => issue.level === "warning").length,
    errors: issues.filter((issue) => issue.level === "error").length,
    conflicts: issues.filter((issue) => /already exists|duplicate/i.test(issue.message)).length
  };
  const status = summary.errors ? "blocked" : input.mode === "apply" ? "applied" : "validated";
  const payloadHash = rosterImportPayloadHash(input);

  return {
    run: {
      id: `roster_import_${Date.now()}_${randomUUID().slice(0, 8)}`,
      tenantId: actor.tenantId,
      source: input.source,
      mode: input.mode,
      status,
      summary,
      issues,
      idempotencyKey: input.idempotencyKey?.trim() || undefined,
      payloadHash,
      requestedById: actor.id,
      requestedByName: actor.name,
      createdAt: now,
      appliedAt: status === "applied" ? now : undefined
    },
    teachersToCreate,
    classroomsToCreate,
    studentsToCreate
  };
}

export function rosterImportIssueQueueItems(run: RosterImportRun): RosterImportIssueQueueItem[] {
  return run.issues.map((issue, index) => ({
    id: `roster_issue_${Date.now()}_${index}_${randomUUID().slice(0, 8)}`,
    tenantId: run.tenantId,
    importRunId: run.id,
    issue,
    status: "open",
    createdAt: new Date().toISOString()
  }));
}

export function notificationForRosterImport(
  run: RosterImportRun,
  entityType: "roster_import" | "roster_sync"
): AdminNotification | undefined {
  if (!run.summary.errors && !run.summary.warnings) {
    return undefined;
  }

  const hasErrors = run.summary.errors > 0;

  return {
    id: `notification_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: run.tenantId,
    category: entityType === "roster_sync" ? "roster_sync" : "roster_import",
    severity: hasErrors ? "critical" : "warning",
    status: "unread",
    title: hasErrors ? "Roster import blocked" : "Roster import needs review",
    message: hasErrors
      ? `${run.summary.errors} error(s) blocked ${run.source.toUpperCase()} roster ${run.mode}.`
      : `${run.summary.warnings} warning(s) were found in ${run.source.toUpperCase()} roster ${run.mode}.`,
    entityType,
    entityId: run.id,
    createdAt: new Date().toISOString()
  };
}

export function rosterImportAuditAction(run: RosterImportRun): AuditAction {
  return run.status === "applied"
    ? "roster.import.applied"
    : run.status === "blocked"
      ? "roster.import.blocked"
      : "roster.import.validated";
}

export function rosterImportAuditMetadata(
  run: RosterImportRun
): Record<string, null | number | string> {
  return {
    source: run.source,
    mode: run.mode,
    status: run.status,
    idempotencyKey: run.idempotencyKey ?? null,
    payloadHash: run.payloadHash ?? null,
    teachersToCreate: run.summary.teachersToCreate,
    classroomsToCreate: run.summary.classroomsToCreate,
    studentsToCreate: run.summary.studentsToCreate,
    conflicts: run.summary.conflicts,
    errors: run.summary.errors,
    warnings: run.summary.warnings
  };
}

export function buildRosterImportApplicationArtifacts(
  prepared: PreparedRosterImportRun,
  notificationEntityType: "roster_import" | "roster_sync" = "roster_import"
): RosterImportApplicationArtifacts {
  return {
    action: rosterImportAuditAction(prepared.run),
    auditMetadata: rosterImportAuditMetadata(prepared.run),
    issueQueueItems: rosterImportIssueQueueItems(prepared.run),
    notification: notificationForRosterImport(prepared.run, notificationEntityType),
    prepared
  };
}

export function applyRosterImportRunToSnapshot(input: {
  issueQueueItems: RosterImportIssueQueueItem[];
  notification?: AdminNotification;
  prepared: PreparedRosterImportRun;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  const shouldApply = input.prepared.run.status === "applied";

  return {
    ...input.snapshot,
    teachers: shouldApply
      ? [...input.prepared.teachersToCreate, ...input.snapshot.teachers]
      : input.snapshot.teachers,
    classrooms: shouldApply
      ? [...input.prepared.classroomsToCreate, ...input.snapshot.classrooms].map((classroom) => {
          const addedStudents = input.prepared.studentsToCreate.filter(
            (student) => student.classroomId === classroom.id
          ).length;

          return addedStudents
            ? { ...classroom, studentCount: classroom.studentCount + addedStudents }
            : classroom;
        })
      : input.snapshot.classrooms,
    students: shouldApply
      ? [...input.prepared.studentsToCreate, ...input.snapshot.students]
      : input.snapshot.students,
    rosterImportRuns: [input.prepared.run, ...input.snapshot.rosterImportRuns],
    rosterImportIssueQueue: [
      ...input.issueQueueItems,
      ...input.snapshot.rosterImportIssueQueue
    ],
    adminNotifications: [
      ...(input.notification ? [input.notification] : []),
      ...input.snapshot.adminNotifications
    ]
  };
}

export function applyRosterImportApplicationStatePatch(input: {
  artifacts: RosterImportApplicationArtifacts;
  auditEntry: AuditLogEntry;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyRosterImportRunToSnapshot({
      issueQueueItems: input.artifacts.issueQueueItems,
      notification: input.artifacts.notification,
      prepared: input.artifacts.prepared,
      snapshot: input.state.snapshot
    }),
    auditLog: [input.auditEntry, ...input.state.auditLog]
  };
}

function shouldUsePostgresAuthoritativeRosterPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertRosterPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "roster import" | "roster sync job run" | "roster sync job upsert";
  persistToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeRosterPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export async function runRosterImportWorkflow<Actor extends RosterImportActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RosterImportWorkflowDependencies<Actor>;
  request: RunRosterImportInput;
}): Promise<RosterImportResult> {
  const request = validateRunRosterImportInput(input.request);
  const usePostgresAuthoritativePersistence = assertRosterPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "roster import",
    persistToPostgres: input.dependencies.persistRosterImportToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  assertRosterImportHasRows(request);

  const idempotencyKey = rosterImportIdempotencyKey(request);
  const payloadHash = idempotencyKey ? rosterImportPayloadHash(request) : undefined;
  let importRun: RosterImportRun | undefined;

  if (usePostgresAuthoritativePersistence) {
    if (idempotencyKey && payloadHash) {
      const existingRun = resolveRosterImportReplay({
        idempotencyKey,
        payloadHash,
        runs: baselineSnapshot.rosterImportRuns
      });

      if (existingRun) {
        const replay = buildRosterImportReplayArtifacts({
          idempotencyKey,
          payloadHash,
          run: existingRun
        });
        const persistedSnapshot = await input.dependencies.persistRosterImportToPostgres!({
          auditLog: [
            input.dependencies.createAuditLogEntry(
              input.actor,
              "roster.import.idempotent_replay",
              "roster_import",
              existingRun.id,
              replay.auditMetadata
            )
          ],
          snapshot: baselineSnapshot
        });
        input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

        return {
          snapshot: persistedSnapshot,
          importRun: replay.importRun
        };
      }
    }

    const prepared = buildRosterImportRun(
      request,
      input.actor,
      baselineSnapshot,
      input.dependencies
    );
    const artifacts = buildRosterImportApplicationArtifacts(prepared, "roster_import");
    const nextSnapshot = applyRosterImportRunToSnapshot({
      issueQueueItems: artifacts.issueQueueItems,
      notification: artifacts.notification,
      prepared: artifacts.prepared,
      snapshot: baselineSnapshot
    });
    const persistedSnapshot = await input.dependencies.persistRosterImportToPostgres!({
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          artifacts.action,
          "roster_import",
          prepared.run.id,
          artifacts.auditMetadata
        )
      ],
      snapshot: nextSnapshot
    });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return {
      snapshot: persistedSnapshot,
      importRun:
        persistedSnapshot.rosterImportRuns.find((run) => run.id === prepared.run.id) ??
        prepared.run
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          invitations: input.baseSnapshot.invitations,
          organizationUnits: input.baseSnapshot.organizationUnits,
          rosterImportIssueQueue: input.baseSnapshot.rosterImportIssueQueue,
          rosterImportRuns: input.baseSnapshot.rosterImportRuns,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;

    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    if (idempotencyKey && payloadHash) {
      const existingRun = resolveRosterImportReplay({
        idempotencyKey,
        payloadHash,
        runs: liveSnapshot.rosterImportRuns
      });

      if (existingRun) {
        const replay = buildRosterImportReplayArtifacts({
          idempotencyKey,
          payloadHash,
          run: existingRun
        });
        importRun = replay.importRun;

        return {
          ...stateToUpdate,
          snapshot: liveSnapshot,
          auditLog: [
            input.dependencies.createAuditLogEntry(
              input.actor,
              "roster.import.idempotent_replay",
              "roster_import",
              existingRun.id,
              replay.auditMetadata
            ),
            ...stateToUpdate.auditLog
          ]
        };
      }
    }

    const prepared = buildRosterImportRun(request, input.actor, liveSnapshot, input.dependencies);
    const artifacts = buildRosterImportApplicationArtifacts(prepared, "roster_import");
    importRun = prepared.run;

    return applyRosterImportApplicationStatePatch({
      artifacts,
      auditEntry: input.dependencies.createAuditLogEntry(
        input.actor,
        artifacts.action,
        "roster_import",
        prepared.run.id,
        artifacts.auditMetadata
      ),
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  if (!importRun) {
    throw new EnterpriseRepositoryError(500, "Roster import did not produce a run.");
  }

  return {
    snapshot: state.snapshot,
    importRun: importRun.idempotentReplayOf
      ? importRun
      : state.snapshot.rosterImportRuns.find((run) => run.id === importRun?.id) ?? importRun
  };
}

export function nextRosterSyncRunAt(
  frequency: RosterSyncFrequency,
  from = new Date()
): string | undefined {
  if (frequency === "manual") {
    return undefined;
  }

  const next = new Date(from);

  if (frequency === "hourly") {
    next.setHours(next.getHours() + 1);
  } else if (frequency === "daily") {
    next.setDate(next.getDate() + 1);
  } else {
    next.setDate(next.getDate() + 7);
  }

  return next.toISOString();
}

export function assertRosterSyncJobRunnable(job?: RosterSyncJob): RosterSyncJob {
  if (!job) {
    throw new EnterpriseRepositoryError(404, "Roster sync job was not found.");
  }

  if (!job.enabled) {
    throw new EnterpriseRepositoryError(409, "Roster sync job is paused.");
  }

  return job;
}

export function ensureRosterSyncPayload(input: UpsertRosterSyncJobInput): void {
  if (
    input.enabled &&
    !(input.samplePayload.teachers?.length || input.samplePayload.classrooms?.length || input.samplePayload.students?.length)
  ) {
    throw new EnterpriseRepositoryError(
      400,
      "Enabled roster sync jobs need a sample payload for validation in this MVP."
    );
  }
}

export function buildRosterSyncJobFromUpsert(input: {
  actorTenantId: string;
  existingJob?: RosterSyncJob;
  id: string;
  now: Date;
  request: UpsertRosterSyncJobInput;
}): RosterSyncJob {
  return {
    id: input.id,
    tenantId: input.actorTenantId,
    source: input.request.source,
    providerName: input.request.providerName.trim(),
    enabled: input.request.enabled,
    frequency: input.request.frequency,
    mode: input.request.mode,
    status: input.request.enabled ? "scheduled" : "paused",
    nextRunAt: input.request.enabled
      ? input.request.nextRunAt || nextRosterSyncRunAt(input.request.frequency, input.now)
      : undefined,
    lastRunAt: input.existingJob?.lastRunAt,
    lastRunStatus: input.existingJob?.lastRunStatus,
    samplePayload: {
      teachers: input.request.samplePayload.teachers ?? [],
      classrooms: input.request.samplePayload.classrooms ?? [],
      students: input.request.samplePayload.students ?? []
    },
    updatedAt: input.now.toISOString()
  };
}

export function rosterSyncJobScheduledAuditMetadata(
  job: RosterSyncJob
): Record<string, boolean | string> {
  return {
    source: job.source,
    providerName: job.providerName,
    enabled: job.enabled,
    frequency: job.frequency,
    mode: job.mode
  };
}

export async function runRosterSyncJobUpsertWorkflow<
  Actor extends RosterImportActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RosterSyncJobUpsertWorkflowDependencies<Actor>;
  request: UpsertRosterSyncJobInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpsertRosterSyncJobInput(input.request);
  const usePostgresAuthoritativePersistence = assertRosterPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "roster sync job upsert",
    persistToPostgres: input.dependencies.persistRosterSyncJobUpsertToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  ensureRosterSyncPayload(request);

  const currentJob = request.id
    ? baselineSnapshot.rosterSyncJobs.find((job) => job.id === request.id)
    : undefined;

  if (request.id && !currentJob) {
    throw new EnterpriseRepositoryError(404, "Roster sync job was not found.");
  }

  if (currentJob) {
    input.dependencies.assertTenantScoped(input.actor, currentJob.tenantId);
  }

  const now = new Date(input.dependencies.now?.() ?? new Date().toISOString());
  let savedJob: RosterSyncJob | undefined;

  if (usePostgresAuthoritativePersistence) {
    const job = buildRosterSyncJobFromUpsert({
      actorTenantId: input.actor.tenantId,
      existingJob: currentJob,
      id:
        currentJob?.id ??
        input.dependencies.rosterSyncJobIdFactory?.(request) ??
        `sync_${request.source}_${Date.now()}_${randomUUID().slice(0, 8)}`,
      now,
      request
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      rosterSyncJobs: currentJob
        ? baselineSnapshot.rosterSyncJobs.map((item) => (item.id === job.id ? job : item))
        : [job, ...baselineSnapshot.rosterSyncJobs]
    };
    const persistedSnapshot =
      await input.dependencies.persistRosterSyncJobUpsertToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "roster.sync.scheduled",
            "roster_sync",
            job.id,
            rosterSyncJobScheduledAuditMetadata(job)
          )
        ],
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          rosterSyncJobs: input.baseSnapshot.rosterSyncJobs,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);
    const liveExistingJob = request.id
      ? liveSnapshot.rosterSyncJobs.find((job) => job.id === request.id)
      : undefined;

    if (request.id && !liveExistingJob) {
      throw new EnterpriseRepositoryError(404, "Roster sync job was not found.");
    }

    if (liveExistingJob) {
      input.dependencies.assertTenantScoped(input.actor, liveExistingJob.tenantId);
    }

    const job = buildRosterSyncJobFromUpsert({
      actorTenantId: input.actor.tenantId,
      existingJob: liveExistingJob,
      id:
        liveExistingJob?.id ??
        input.dependencies.rosterSyncJobIdFactory?.(request) ??
        `sync_${request.source}_${Date.now()}_${randomUUID().slice(0, 8)}`,
      now,
      request
    });
    savedJob = job;

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        rosterSyncJobs: liveExistingJob
          ? liveSnapshot.rosterSyncJobs.map((item) => (item.id === job.id ? job : item))
          : [job, ...liveSnapshot.rosterSyncJobs]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "roster.sync.scheduled",
          "roster_sync",
          job.id,
          rosterSyncJobScheduledAuditMetadata(job)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!savedJob) {
    throw new EnterpriseRepositoryError(500, "Roster sync job was not saved.");
  }

  return state.snapshot;
}

export function buildRosterSyncRun(input: {
  actorTenantId: string;
  completedAt: string;
  importRun: RosterImportRun;
  job: RosterSyncJob;
  startedAt: string;
  syncRunId: string;
}): RosterSyncRun {
  const status: RosterSyncRun["status"] =
    input.importRun.status === "blocked" ? "blocked" : "completed";

  return {
    id: input.syncRunId,
    tenantId: input.actorTenantId,
    jobId: input.job.id,
    providerName: input.job.providerName,
    source: input.job.source,
    mode: input.job.mode,
    status,
    importRunId: input.importRun.id,
    summary: input.importRun.summary,
    issueCount: input.importRun.issues.length,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    errorMessage:
      input.importRun.status === "blocked"
        ? "Roster import validation blocked sync apply."
        : undefined
  };
}

export function applyRosterSyncRunToSnapshot(input: {
  issueQueueItems: RosterImportIssueQueueItem[];
  job: RosterSyncJob;
  notification?: AdminNotification;
  prepared: PreparedRosterImportRun;
  snapshot: EnterpriseSnapshot;
  syncRun: RosterSyncRun;
}): EnterpriseSnapshot {
  const snapshotWithImport = applyRosterImportRunToSnapshot({
    issueQueueItems: input.issueQueueItems,
    notification: input.notification,
    prepared: input.prepared,
    snapshot: input.snapshot
  });

  return {
    ...snapshotWithImport,
    rosterSyncRuns: [input.syncRun, ...snapshotWithImport.rosterSyncRuns],
    rosterSyncJobs: snapshotWithImport.rosterSyncJobs.map((item) =>
      item.id === input.job.id
        ? {
            ...item,
            status: input.syncRun.status === "blocked" ? "needs_attention" : "scheduled",
            lastRunAt: input.syncRun.completedAt,
            lastRunStatus: input.syncRun.status,
            nextRunAt: nextRosterSyncRunAt(item.frequency, new Date(input.syncRun.completedAt)),
            updatedAt: input.syncRun.completedAt
          }
        : item
    )
  };
}

export function rosterSyncRunAuditMetadata(input: {
  job: RosterSyncJob;
  syncRun: RosterSyncRun;
}): Record<string, null | number | string> {
  return {
    jobId: input.job.id,
    source: input.syncRun.source,
    providerName: input.syncRun.providerName ?? null,
    status: input.syncRun.status,
    importRunId: input.syncRun.importRunId ?? null,
    errors: input.syncRun.summary.errors,
    warnings: input.syncRun.summary.warnings
  };
}

function formatBoundaryIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "input";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

export async function runRosterSyncJobWorkflow<Actor extends RosterImportActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RosterImportWorkflowDependencies<Actor>;
  request: RunRosterSyncJobInput;
}): Promise<RosterSyncJobRunResult> {
  const request = validateRunRosterSyncJobInput(input.request);
  const usePostgresAuthoritativePersistence = assertRosterPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "roster sync job run",
    persistToPostgres: input.dependencies.persistRosterSyncJobRunToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const currentJob = assertRosterSyncJobRunnable(
    baselineSnapshot.rosterSyncJobs.find((item) => item.id === request.jobId)
  );

  input.dependencies.assertTenantScoped(input.actor, currentJob.tenantId);

  const startedAt = input.dependencies.now?.() ?? new Date().toISOString();
  const completedAt = input.dependencies.now?.() ?? new Date().toISOString();
  let importRun: RosterImportRun | undefined;
  let syncRun: RosterSyncRun | undefined;

  if (usePostgresAuthoritativePersistence) {
    const importRequest = validateRunRosterImportInput({
      source: currentJob.source,
      mode: currentJob.mode,
      teachers: currentJob.samplePayload.teachers ?? [],
      classrooms: currentJob.samplePayload.classrooms ?? [],
      students: currentJob.samplePayload.students ?? []
    });
    const prepared = buildRosterImportRun(
      importRequest,
      input.actor,
      baselineSnapshot,
      input.dependencies
    );
    const nextSyncRun = buildRosterSyncRun({
      actorTenantId: input.actor.tenantId,
      completedAt,
      importRun: prepared.run,
      job: currentJob,
      startedAt,
      syncRunId:
        input.dependencies.rosterSyncRunIdFactory?.() ??
        `roster_sync_run_${Date.now()}_${randomUUID().slice(0, 8)}`
    });
    const issueQueueItems = rosterImportIssueQueueItems(prepared.run);
    const notification = notificationForRosterImport(prepared.run, "roster_sync");
    const nextSnapshot = applyRosterSyncRunToSnapshot({
      issueQueueItems,
      job: currentJob,
      notification,
      prepared,
      snapshot: baselineSnapshot,
      syncRun: nextSyncRun
    });
    const persistedSnapshot =
      await input.dependencies.persistRosterSyncJobRunToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "roster.sync.run",
            "roster_sync",
            nextSyncRun.id,
            rosterSyncRunAuditMetadata({ job: currentJob, syncRun: nextSyncRun })
          )
        ],
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return {
      snapshot: persistedSnapshot,
      syncRun:
        persistedSnapshot.rosterSyncRuns.find((run) => run.id === nextSyncRun.id) ??
        nextSyncRun,
      importRun:
        persistedSnapshot.rosterImportRuns.find((run) => run.id === prepared.run.id) ??
        prepared.run
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          invitations: input.baseSnapshot.invitations,
          organizationUnits: input.baseSnapshot.organizationUnits,
          rosterImportIssueQueue: input.baseSnapshot.rosterImportIssueQueue,
          rosterImportRuns: input.baseSnapshot.rosterImportRuns,
          rosterSyncJobs: input.baseSnapshot.rosterSyncJobs,
          rosterSyncRuns: input.baseSnapshot.rosterSyncRuns,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    const job = assertRosterSyncJobRunnable(
      liveSnapshot.rosterSyncJobs.find((item) => item.id === request.jobId)
    );

    input.dependencies.assertTenantScoped(input.actor, job.tenantId);

    const importRequest = validateRunRosterImportInput({
        source: job.source,
        mode: job.mode,
        teachers: job.samplePayload.teachers ?? [],
        classrooms: job.samplePayload.classrooms ?? [],
        students: job.samplePayload.students ?? []
      });
    const prepared = buildRosterImportRun(importRequest, input.actor, liveSnapshot, input.dependencies);
    const nextSyncRun = buildRosterSyncRun({
      actorTenantId: input.actor.tenantId,
      completedAt,
      importRun: prepared.run,
      job,
      startedAt,
      syncRunId:
        input.dependencies.rosterSyncRunIdFactory?.() ??
        `roster_sync_run_${Date.now()}_${randomUUID().slice(0, 8)}`
    });
    const issueQueueItems = rosterImportIssueQueueItems(prepared.run);
    const notification = notificationForRosterImport(prepared.run, "roster_sync");

    importRun = prepared.run;
    syncRun = nextSyncRun;

    return {
      ...stateToUpdate,
      snapshot: applyRosterSyncRunToSnapshot({
        issueQueueItems,
        job,
        notification,
        prepared,
        snapshot: liveSnapshot,
        syncRun: nextSyncRun
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "roster.sync.run",
          "roster_sync",
          nextSyncRun.id,
          rosterSyncRunAuditMetadata({ job, syncRun: nextSyncRun })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!importRun || !syncRun) {
    throw new EnterpriseRepositoryError(500, "Roster sync job did not produce a run.");
  }

  return {
    snapshot: state.snapshot,
    syncRun: state.snapshot.rosterSyncRuns.find((run) => run.id === syncRun?.id) ?? syncRun,
    importRun: state.snapshot.rosterImportRuns.find((run) => run.id === importRun?.id) ?? importRun
  };
}
