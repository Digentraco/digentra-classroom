import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalRosterSyncJob } from "./enterpriseLocalRosterSyncJob";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterSyncFrequency,
  RosterSyncJob
} from "./types";

const now = "2026-06-16T13:00:00.000Z";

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

function nextRunAtForFrequency(frequency: RosterSyncFrequency) {
  return frequency === "manual" ? undefined : `next_${frequency}`;
}

function brokenSyncJob(overrides: Partial<RosterSyncJob> = {}): RosterSyncJob {
  return {
    ...enterpriseSnapshot.rosterSyncJobs[0],
    id: "sync_sis_broken",
    samplePayload: {
      teachers: [],
      classrooms: [],
      students: [
        {
          name: "Missing Classroom Student",
          gradeLevel: "Grade 6",
          classroomName: "Missing Classroom"
        }
      ]
    },
    ...overrides
  };
}

describe("enterprise local roster sync job", () => {
  it("runs enabled sync jobs and records import plus sync evidence", () => {
    const result = runLocalRosterSyncJob({
      input: { jobId: "sync_sis_northview_daily" },
      snapshot: snapshot(),
      auditLog: [],
      now,
      syncRunId: "sync_run_2026_06_16",
      nextRunAtForFrequency,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun).toMatchObject({
      id: "sync_run_2026_06_16",
      jobId: "sync_sis_northview_daily",
      providerName: "Northview SIS",
      source: "sis",
      mode: "dry_run",
      status: "completed",
      issueCount: 0,
      startedAt: now,
      completedAt: now
    });
    expect(result.importRun).toMatchObject({
      source: "sis",
      mode: "dry_run",
      status: "validated",
      createdAt: now
    });
    expect(result.syncRun.importRunId).toBe(result.importRun.id);
    expect(result.snapshot.rosterSyncRuns[0]).toEqual(result.syncRun);
    expect(result.snapshot.rosterSyncJobs[0]).toMatchObject({
      id: "sync_sis_northview_daily",
      status: "scheduled",
      lastRunAt: now,
      lastRunStatus: "completed",
      nextRunAt: "next_daily",
      updatedAt: now
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "roster.sync.run",
      entityType: "roster_sync",
      entityId: "sync_run_2026_06_16",
      metadata: {
        jobId: "sync_sis_northview_daily",
        status: "completed",
        importRunId: result.importRun.id,
        errors: 0,
        warnings: 0
      }
    });
    expect(result.auditLog[1]).toMatchObject({
      action: "roster.import.validated",
      entityType: "roster_import",
      entityId: result.importRun.id
    });
  });

  it("marks sync jobs for attention when roster import validation blocks apply", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.rosterSyncJobs = [brokenSyncJob(), ...baseSnapshot.rosterSyncJobs];

    const result = runLocalRosterSyncJob({
      input: { jobId: "sync_sis_broken" },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      syncRunId: "sync_run_blocked",
      nextRunAtForFrequency,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun).toMatchObject({
      id: "sync_run_blocked",
      jobId: "sync_sis_broken",
      status: "blocked",
      issueCount: 1,
      errorMessage: "Roster import validation blocked sync apply."
    });
    expect(result.importRun.status).toBe("blocked");
    expect(result.snapshot.rosterSyncJobs[0]).toMatchObject({
      id: "sync_sis_broken",
      status: "needs_attention",
      lastRunStatus: "blocked",
      nextRunAt: "next_daily"
    });
    expect(result.snapshot.rosterImportIssueQueue[0]).toMatchObject({
      importRunId: result.importRun.id,
      status: "open"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "roster.sync.run",
      metadata: {
        status: "blocked",
        errors: 1
      }
    });
    expect(result.auditLog[1].action).toBe("roster.import.blocked");
  });

  it("rejects missing or paused sync jobs", () => {
    expect(() =>
      runLocalRosterSyncJob({
        input: { jobId: "missing_job" },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const baseSnapshot = snapshot();
    baseSnapshot.rosterSyncJobs = [
      {
        ...enterpriseSnapshot.rosterSyncJobs[0],
        enabled: false,
        status: "paused"
      }
    ];

    expect(() =>
      runLocalRosterSyncJob({
        input: { jobId: "sync_sis_northview_daily" },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Roster sync job is paused.");
  });
});
