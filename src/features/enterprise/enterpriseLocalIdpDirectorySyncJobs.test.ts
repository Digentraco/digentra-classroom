import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalIdentityProviderDirectorySyncJob } from "./enterpriseLocalIdpDirectorySyncJobs";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob
} from "./types";

const now = "2026-06-16T15:00:00.000Z";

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

function directoryJob(
  overrides: Partial<IdentityProviderDirectorySyncJob> = {}
): IdentityProviderDirectorySyncJob {
  return {
    id: "idp_job_google_workspace",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Google Workspace",
    adapter: "google_workspace",
    enabled: true,
    frequency: "manual",
    mode: "apply",
    status: "scheduled",
    deprovisionMissingUsers: false,
    webhookEnabled: false,
    webhookSecretConfigured: false,
    sampleUsers: [
      {
        email: "district.admin@northview.edu",
        name: "District Admin",
        status: "active",
        groups: ["northview-admins"]
      }
    ],
    updatedAt: "2026-06-15T00:00:00.000Z",
    ...overrides
  };
}

describe("enterprise local IdP directory sync jobs", () => {
  it("runs enabled jobs, updates job state, records event evidence, and preserves sync audit log", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [directoryJob()];

    const result = runLocalIdentityProviderDirectorySyncJob({
      input: {
        jobId: "idp_job_google_workspace",
        trigger: "manual"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const newTeacher = result.snapshot.teachers.find((teacher) => teacher.email === "district.admin@northview.edu");

    expect(result.syncRun).toMatchObject({
      jobId: "idp_job_google_workspace",
      providerName: "Google Workspace",
      mode: "apply",
      trigger: "manual",
      status: "completed",
      appliedAt: now
    });
    expect(newTeacher).toMatchObject({
      name: "District Admin",
      status: "active",
      roles: expect.arrayContaining(["school_admin", "teacher"])
    });
    expect(result.job).toMatchObject({
      id: "idp_job_google_workspace",
      status: "scheduled",
      lastRunAt: now,
      lastRunStatus: "completed",
      nextRunAt: undefined,
      updatedAt: now
    });
    expect(result.event).toMatchObject({
      jobId: "idp_job_google_workspace",
      providerName: "Google Workspace",
      trigger: "manual",
      mode: "apply",
      status: "completed",
      userCount: 1,
      syncRunId: result.syncRun.id,
      completedAt: now,
      updatedAt: now
    });
    expect(result.snapshot.idpDirectoryEventQueue[0]).toStrictEqual(result.event);
    expect(result.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.run",
      entityType: "idp_directory_sync",
      entityId: result.syncRun.id,
      metadata: {
        providerName: "Google Workspace",
        mode: "apply",
        status: "completed",
        usersSeen: 1
      }
    });
  });

  it("marks blocked runs as needs-attention jobs with retrying event evidence", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [
      directoryJob({
        sampleUsers: [
          {
            email: "external@example.com",
            name: "External User",
            status: "active"
          }
        ]
      })
    ];

    const result = runLocalIdentityProviderDirectorySyncJob({
      input: {
        jobId: "idp_job_google_workspace",
        trigger: "scheduled"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun.status).toBe("blocked");
    expect(result.job).toMatchObject({
      status: "needs_attention",
      lastRunAt: now,
      lastRunStatus: "blocked"
    });
    expect(result.event).toMatchObject({
      status: "retrying",
      lastError: "1 validation error(s) blocked directory sync.",
      completedAt: undefined
    });
    expect(result.event?.nextAttemptAt).toBeTruthy();
    expect(result.snapshot.teachers.some((teacher) => teacher.email === "external@example.com")).toBe(false);
  });

  it("rejects missing and paused jobs", () => {
    expect(() =>
      runLocalIdentityProviderDirectorySyncJob({
        input: {
          jobId: "missing_job"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("IdP directory sync job was not found.");

    const pausedSnapshot = snapshot();
    pausedSnapshot.idpDirectorySyncJobs = [directoryJob({ enabled: false })];

    expect(() =>
      runLocalIdentityProviderDirectorySyncJob({
        input: {
          jobId: "idp_job_google_workspace"
        },
        snapshot: pausedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalIdentityProviderDirectorySyncJob({
        input: {
          jobId: "idp_job_google_workspace"
        },
        snapshot: pausedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("IdP directory sync job is paused.");
  });
});
