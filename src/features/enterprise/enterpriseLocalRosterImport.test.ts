import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  localRosterImportPayloadHash,
  runLocalRosterImport
} from "./enterpriseLocalRosterImport";
import {
  AuditLogEntry,
  RunRosterImportInput
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

function snapshot() {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

function importInput(overrides: Partial<RunRosterImportInput> = {}): RunRosterImportInput {
  return {
    source: "csv",
    mode: "apply",
    idempotencyKey: "roster-import-2026-06-16",
    teachers: [
      {
        name: "New Teacher",
        email: "new.teacher@northview.edu",
        roles: ["teacher"]
      }
    ],
    classrooms: [
      {
        name: "Grade 6 Geography",
        gradeLevel: "Grade 6",
        teacherEmail: "new.teacher@northview.edu",
        subjectFocus: ["geography"]
      }
    ],
    students: [
      {
        name: "New Student",
        gradeLevel: "Grade 6",
        classroomName: "Grade 6 Geography"
      }
    ],
    ...overrides
  };
}

describe("enterprise local roster import", () => {
  it("applies clean roster rows and records audit evidence", () => {
    const result = runLocalRosterImport({
      input: importInput(),
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.importRun).toMatchObject({
      source: "csv",
      mode: "apply",
      status: "applied",
      idempotencyKey: "roster-import-2026-06-16",
      createdAt: now,
      appliedAt: now,
      summary: {
        teachersToCreate: 1,
        classroomsToCreate: 1,
        studentsToCreate: 1,
        errors: 0,
        warnings: 0
      }
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      name: "New Teacher",
      email: "new.teacher@northview.edu",
      status: "invited"
    });
    expect(result.snapshot.classrooms[0]).toMatchObject({
      name: "Grade 6 Geography",
      studentCount: 1
    });
    expect(result.snapshot.students[0]).toMatchObject({
      name: "New Student",
      classroomId: result.snapshot.classrooms[0].id
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "roster.import.applied",
      entityType: "roster_import",
      entityId: result.importRun.id,
      metadata: {
        source: "csv",
        mode: "apply",
        status: "applied",
        errors: 0,
        warnings: 0
      }
    });
  });

  it("blocks imports with unresolved classroom references and opens issue evidence", () => {
    const result = runLocalRosterImport({
      input: importInput({
        mode: "dry_run",
        classrooms: [],
        students: [
          {
            name: "Missing Classroom Student",
            gradeLevel: "Grade 6",
            classroomName: "Missing Classroom"
          }
        ]
      }),
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.importRun.status).toBe("blocked");
    expect(result.importRun.summary.errors).toBe(1);
    expect(result.importRun.issues[0]).toMatchObject({
      rowType: "student",
      field: "classroomName",
      message: "Student classroom was not found."
    });
    expect(result.snapshot.rosterImportIssueQueue[0]).toMatchObject({
      importRunId: result.importRun.id,
      status: "open"
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      category: "roster_import",
      severity: "critical",
      title: "Roster import blocked"
    });
    expect(result.auditLog[0].action).toBe("roster.import.blocked");
  });

  it("replays matching idempotency keys and rejects payload conflicts", () => {
    const input = importInput();
    const first = runLocalRosterImport({
      input,
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const replay = runLocalRosterImport({
      input,
      snapshot: first.snapshot,
      auditLog: first.auditLog,
      now,
      createAuditLogEntry: auditEntry
    });
    const conflictingInput = importInput({
      teachers: [
        {
          name: "Different Teacher",
          email: "different.teacher@northview.edu",
          roles: ["teacher"]
        }
      ]
    });

    expect(localRosterImportPayloadHash(input)).toBe(first.importRun.payloadHash);
    expect(replay.importRun).toMatchObject({
      id: first.importRun.id,
      idempotentReplayOf: first.importRun.id
    });
    expect(replay.auditLog[0]).toMatchObject({
      action: "roster.import.idempotent_replay",
      entityId: first.importRun.id
    });
    expect(() =>
      runLocalRosterImport({
        input: conflictingInput,
        snapshot: first.snapshot,
        auditLog: first.auditLog,
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
