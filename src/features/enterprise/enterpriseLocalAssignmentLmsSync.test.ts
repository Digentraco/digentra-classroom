import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAssignmentLmsSync } from "./enterpriseLocalAssignmentLmsSync";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T23:00:00.000Z";
const currentTimeMs = new Date(now).getTime();

function snapshot(): EnterpriseSnapshot {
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

describe("enterprise local assignment LMS sync", () => {
  it("syncs assignments to connected LMS integrations and records run plus audit evidence", () => {
    const result = runLocalAssignmentLmsSync({
      input: {
        assignmentId: "assign_001",
        integrationId: "lms_google"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      currentTimeMs,
      syncRunId: "lms_run_assign_001_resync",
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(result.syncRun).toMatchObject({
      id: "lms_run_assign_001_resync",
      tenantId: enterpriseSnapshot.tenant.id,
      assignmentId: "assign_001",
      assignmentTitle: "The Water Cycle Worksheet",
      classroomId: "class_004",
      classroomName: "Grade 4 Science",
      integrationId: "lms_google",
      integrationName: "Google Classroom",
      status: "synced",
      attempt: 1,
      maxAttempts: 3,
      queuedAt: now,
      startedAt: now,
      completedAt: now,
      externalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
      triggeredById: enterpriseSnapshot.user.id,
      triggeredByName: enterpriseSnapshot.user.name
    });
    expect(result.snapshot.lmsSyncRuns[0]).toEqual(result.syncRun);
    expect(assignment).toMatchObject({
      id: "assign_001",
      lmsSyncStatus: "synced",
      lmsIntegrationId: "lms_google",
      lmsName: "Google Classroom",
      lmsSyncedAt: now,
      lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
      deliveryStatus: "delivered",
      deliveryReadiness: {
        lmsReady: true
      }
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.lms_synced",
      entityType: "assignment",
      entityId: "assign_001",
      metadata: {
        integrationId: "lms_google",
        integrationName: "Google Classroom",
        lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_001"
      }
    });
  });

  it("preserves closed assignment delivery status after LMS sync", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.assignments = [
      {
        ...baseSnapshot.assignments[0],
        status: "closed",
        deliveryStatus: "closed",
        studentVisible: false
      },
      ...baseSnapshot.assignments.slice(1)
    ];

    const result = runLocalAssignmentLmsSync({
      input: {
        assignmentId: "assign_001",
        integrationId: "lms_google"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      currentTimeMs,
      syncRunId: "lms_run_closed_assignment",
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_001");

    expect(assignment).toMatchObject({
      status: "closed",
      deliveryStatus: "closed",
      lmsSyncStatus: "synced"
    });
  });

  it("rejects missing assignments and disconnected LMS integrations", () => {
    expect(() =>
      runLocalAssignmentLmsSync({
        input: {
          assignmentId: "missing_assignment",
          integrationId: "lms_google"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    expect(() =>
      runLocalAssignmentLmsSync({
        input: {
          assignmentId: "assign_001",
          integrationId: "lms_moodle"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Assignment and connected LMS integration are required.");
  });
});
