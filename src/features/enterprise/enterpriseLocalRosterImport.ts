import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterImportResult,
  RunRosterImportInput
} from "./types";
import { EnterpriseApiError } from "./enterpriseApiErrors";

export interface RunLocalRosterImportInput {
  input: RunRosterImportInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalRosterImportResult extends RosterImportResult {
  auditLog: AuditLogEntry[];
}

export function localRosterImportPayloadHash(input: RunRosterImportInput): string {
  const raw = JSON.stringify({
    source: input.source,
    mode: input.mode,
    idempotencyKey: input.idempotencyKey?.trim() || undefined,
    teachers: input.teachers ?? [],
    classrooms: input.classrooms ?? [],
    students: input.students ?? []
  });
  let hash = 0;

  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 31 + raw.charCodeAt(index)) | 0;
  }

  return `local_${Math.abs(hash).toString(16)}`;
}

function defaultLocalOrganizationUnitId(snapshot: EnterpriseSnapshot) {
  return (
    snapshot.organizationUnits.find((unit) => unit.type === "school" && unit.status !== "archived")
      ?.id ?? snapshot.organizationUnits[0]?.id
  );
}

export function runLocalRosterImport({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalRosterImportInput): RunLocalRosterImportResult {
  const idempotencyKey = input.idempotencyKey?.trim();
  const payloadHash = localRosterImportPayloadHash(input);

  if (idempotencyKey) {
    const existingRun = snapshot.rosterImportRuns.find(
      (run) => run.idempotencyKey === idempotencyKey
    );

    if (existingRun) {
      if (existingRun.payloadHash && existingRun.payloadHash !== payloadHash) {
        throw new EnterpriseApiError(
          "Roster import idempotency key conflicts with a different payload."
        );
      }

      return {
        snapshot,
        auditLog: [
          createAuditLogEntry(
            "roster.import.idempotent_replay",
            "roster_import",
            existingRun.id,
            {
              idempotencyKey,
              payloadHash,
              replayedImportRunId: existingRun.id,
              status: existingRun.status
            }
          ),
          ...auditLog
        ],
        importRun: {
          ...existingRun,
          idempotentReplayOf: existingRun.id
        }
      };
    }
  }

  const issues: RosterImportResult["importRun"]["issues"] = [];
  const teacherIdsByEmail = new Map(
    snapshot.teachers.map((teacher) => [teacher.email.toLowerCase(), teacher.id])
  );
  const classroomIdsByName = new Map(
    snapshot.classrooms.map((classroom) => [classroom.name.trim().toLowerCase(), classroom.id])
  );
  const teachers = (input.teachers ?? [])
    .filter((teacher, index) => {
      const email = teacher.email.trim().toLowerCase();

      if (teacherIdsByEmail.has(email)) {
        issues.push({
          rowType: "teacher",
          rowIndex: index,
          level: "warning",
          field: "email",
          message: "Teacher already exists and will be skipped."
        });
        return false;
      }

      return true;
    })
    .map((teacher, index) => {
      const created = {
        id: `local_import_teacher_${Date.now()}_${index}`,
        tenantId: snapshot.tenant.id,
        name: teacher.name.trim(),
        email: teacher.email.trim().toLowerCase(),
        organizationUnitId: teacher.organizationUnitId ?? defaultLocalOrganizationUnitId(snapshot),
        roles: teacher.roles?.length ? teacher.roles : ["teacher" as const],
        status: "invited" as const,
        resourcesCreated: 0,
        lastActiveAt: now
      };
      teacherIdsByEmail.set(created.email, created.id);
      return created;
    });
  const classrooms = (input.classrooms ?? [])
    .filter((classroom, index) => {
      if (classroomIdsByName.has(classroom.name.trim().toLowerCase())) {
        issues.push({
          rowType: "classroom",
          rowIndex: index,
          level: "warning",
          field: "name",
          message: "Classroom already exists and will be skipped."
        });
        return false;
      }

      if (!classroom.teacherId && !(classroom.teacherEmail && teacherIdsByEmail.has(classroom.teacherEmail.toLowerCase()))) {
        issues.push({
          rowType: "classroom",
          rowIndex: index,
          level: "error",
          field: "teacherEmail",
          message: "Classroom teacher was not found."
        });
        return false;
      }

      return true;
    })
    .map((classroom, index) => {
      const created = {
        id: `local_import_class_${Date.now()}_${index}`,
        tenantId: snapshot.tenant.id,
        name: classroom.name.trim(),
        gradeLevel: classroom.gradeLevel,
        organizationUnitId: classroom.organizationUnitId ?? defaultLocalOrganizationUnitId(snapshot),
        teacherId:
          classroom.teacherId ??
          teacherIdsByEmail.get(classroom.teacherEmail?.toLowerCase() ?? "") ??
          snapshot.teachers[0]?.id,
        studentCount: classroom.studentCount ?? 0,
        subjectFocus: classroom.subjectFocus
      };
      classroomIdsByName.set(created.name.toLowerCase(), created.id);
      return created;
    });
  const students = (input.students ?? [])
    .filter((student, index) => {
      const classroomId =
        student.classroomId ??
        classroomIdsByName.get(student.classroomName?.trim().toLowerCase() ?? "");

      if (!classroomId) {
        issues.push({
          rowType: "student",
          rowIndex: index,
          level: "error",
          field: "classroomName",
          message: "Student classroom was not found."
        });
        return false;
      }

      return true;
    })
    .map((student, index) => {
      const classroomId =
        student.classroomId ??
        classroomIdsByName.get(student.classroomName?.trim().toLowerCase() ?? "") ??
        snapshot.classrooms[0]?.id;

      return {
        id: `local_import_student_${Date.now()}_${index}`,
        tenantId: snapshot.tenant.id,
        name: student.name.trim(),
        gradeLevel: student.gradeLevel,
        classroomId,
        organizationUnitId: student.organizationUnitId ?? defaultLocalOrganizationUnitId(snapshot),
        status: "active" as const,
        activeAssignments: snapshot.assignments.filter(
          (assignment) => assignment.classroomId === classroomId
        ).length
      };
    });
  const errors = issues.filter((issue) => issue.level === "error").length;
  const importRun = {
    id: `local_roster_import_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    source: input.source,
    mode: input.mode,
    status: errors ? "blocked" as const : input.mode === "apply" ? "applied" as const : "validated" as const,
    summary: {
      teachersToCreate: teachers.length,
      teachersSkipped: (input.teachers?.length ?? 0) - teachers.length,
      classroomsToCreate: classrooms.length,
      classroomsSkipped: (input.classrooms?.length ?? 0) - classrooms.length,
      studentsToCreate: students.length,
      studentsSkipped: (input.students?.length ?? 0) - students.length,
      warnings: issues.filter((issue) => issue.level === "warning").length,
      errors,
      conflicts: issues.filter((issue) => /already exists|duplicate/i.test(issue.message)).length
    },
    issues,
    idempotencyKey,
    payloadHash,
    requestedById: snapshot.user.id,
    requestedByName: snapshot.user.name,
    createdAt: now,
    appliedAt: !errors && input.mode === "apply" ? now : undefined
  };
  const shouldApply = importRun.status === "applied";
  const issueQueueItems = importRun.issues.map((issue, index) => ({
    id: `local_roster_issue_${Date.now()}_${index}`,
    tenantId: snapshot.tenant.id,
    importRunId: importRun.id,
    issue,
    status: "open" as const,
    createdAt: now
  }));
  const notification =
    importRun.summary.errors || importRun.summary.warnings
      ? {
          id: `local_notification_${Date.now()}`,
          tenantId: snapshot.tenant.id,
          category: "roster_import" as const,
          severity: importRun.summary.errors ? "critical" as const : "warning" as const,
          status: "unread" as const,
          title: importRun.summary.errors ? "Roster import blocked" : "Roster import needs review",
          message: importRun.summary.errors
            ? `${importRun.summary.errors} error(s) blocked roster import.`
            : `${importRun.summary.warnings} warning(s) need review.`,
          entityType: "roster_import" as const,
          entityId: importRun.id,
          createdAt: now
        }
      : undefined;

  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    teachers: shouldApply ? [...teachers, ...snapshot.teachers] : snapshot.teachers,
    classrooms: shouldApply
      ? [...classrooms, ...snapshot.classrooms].map((classroom) => {
          const addedStudents = students.filter((student) => student.classroomId === classroom.id).length;
          return addedStudents ? { ...classroom, studentCount: classroom.studentCount + addedStudents } : classroom;
        })
      : snapshot.classrooms,
    students: shouldApply ? [...students, ...snapshot.students] : snapshot.students,
    rosterImportRuns: [importRun, ...snapshot.rosterImportRuns],
    rosterImportIssueQueue: [
      ...issueQueueItems,
      ...snapshot.rosterImportIssueQueue
    ],
    adminNotifications: [
      ...(notification ? [notification] : []),
      ...snapshot.adminNotifications
    ]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry(
        importRun.status === "applied"
          ? "roster.import.applied"
          : importRun.status === "blocked"
            ? "roster.import.blocked"
            : "roster.import.validated",
        "roster_import",
        importRun.id,
        {
          source: importRun.source,
          mode: importRun.mode,
          status: importRun.status,
          idempotencyKey: importRun.idempotencyKey ?? null,
          payloadHash: importRun.payloadHash ?? null,
          conflicts: importRun.summary.conflicts,
          errors: importRun.summary.errors,
          warnings: importRun.summary.warnings
        }
      ),
      ...auditLog
    ],
    importRun
  };
}
