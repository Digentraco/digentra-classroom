import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalRosterSyncJobUpsert } from "./enterpriseLocalRosterSyncJobUpsert";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T08:00:00.000Z";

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

describe("enterprise local roster sync job upsert", () => {
  it("creates scheduled roster sync jobs with normalized provider and sample payload defaults", () => {
    const result = runLocalRosterSyncJobUpsert({
      input: {
        source: "sis",
        providerName: "  Northview SIS Nightly  ",
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        samplePayload: {
          teachers: [],
          classrooms: [],
          students: []
        }
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      jobId: "sync_sis_nightly",
      nextRunAtForFrequency: () => "2026-06-18T06:00:00.000Z",
      createAuditLogEntry: auditEntry
    });

    expect(result.job).toMatchObject({
      id: "sync_sis_nightly",
      tenantId: enterpriseSnapshot.tenant.id,
      source: "sis",
      providerName: "Northview SIS Nightly",
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      status: "scheduled",
      nextRunAt: "2026-06-18T06:00:00.000Z",
      samplePayload: {
        teachers: [],
        classrooms: [],
        students: []
      },
      updatedAt: now
    });
    expect(result.snapshot.rosterSyncJobs[0]).toEqual(result.job);
    expect(result.auditLog[0]).toMatchObject({
      action: "roster.sync.scheduled",
      entityType: "roster_sync",
      entityId: "sync_sis_nightly",
      metadata: {
        source: "sis",
        providerName: "Northview SIS Nightly",
        enabled: true,
        frequency: "daily",
        mode: "dry_run"
      }
    });
  });

  it("updates existing roster sync jobs while preserving last run evidence", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.rosterSyncJobs = baseSnapshot.rosterSyncJobs.map((job) =>
      job.id === "sync_sis_northview_daily"
        ? {
            ...job,
            lastRunAt: "2026-06-16T06:00:00.000Z",
            lastRunStatus: "completed"
          }
        : job
    );
    const result = runLocalRosterSyncJobUpsert({
      input: {
        id: "sync_sis_northview_daily",
        source: "sis",
        providerName: "Northview SIS",
        enabled: false,
        frequency: "weekly",
        mode: "apply",
        samplePayload: {
          teachers: [],
          classrooms: [],
          students: []
        }
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.job).toMatchObject({
      id: "sync_sis_northview_daily",
      enabled: false,
      frequency: "weekly",
      mode: "apply",
      status: "paused",
      nextRunAt: undefined,
      lastRunAt: "2026-06-16T06:00:00.000Z",
      lastRunStatus: "completed",
      updatedAt: now
    });
    expect(result.snapshot.rosterSyncJobs.find((job) => job.id === "sync_sis_northview_daily")).toEqual(result.job);
  });

  it("rejects updates for missing roster sync jobs", () => {
    expect(() =>
      runLocalRosterSyncJobUpsert({
        input: {
          id: "missing_sync_job",
          source: "sis",
          providerName: "Missing SIS",
          enabled: true,
          frequency: "daily",
          mode: "dry_run",
          samplePayload: {
            teachers: [],
            classrooms: [],
            students: []
          }
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
