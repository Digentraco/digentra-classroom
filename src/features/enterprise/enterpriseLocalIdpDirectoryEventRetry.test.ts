import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalIdentityProviderDirectoryEventRetry } from "./enterpriseLocalIdpDirectoryEventRetry";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob
} from "./types";

const now = "2026-06-16T16:00:00.000Z";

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
    sampleUsers: [],
    updatedAt: "2026-06-15T00:00:00.000Z",
    ...overrides
  };
}

function directoryEvent(
  overrides: Partial<IdentityProviderDirectoryEventQueueItem> = {}
): IdentityProviderDirectoryEventQueueItem {
  return {
    id: "idp_event_retry_google_workspace",
    tenantId: enterpriseSnapshot.tenant.id,
    jobId: "idp_job_google_workspace",
    providerName: "Google Workspace",
    adapter: "google_workspace",
    trigger: "scheduled",
    mode: "apply",
    status: "retrying",
    users: [
      {
        email: "district.admin@northview.edu",
        name: "District Admin",
        status: "active",
        groups: ["northview-admins"]
      }
    ],
    deprovisionMissingUsers: false,
    payloadHash: "local_retry_payload",
    userCount: 1,
    attempts: 1,
    maxAttempts: 3,
    createdAt: "2026-06-16T15:45:00.000Z",
    updatedAt: "2026-06-16T15:45:00.000Z",
    ...overrides
  };
}

function blockedDirectoryEvent(
  overrides: Partial<IdentityProviderDirectoryEventQueueItem> = {}
): IdentityProviderDirectoryEventQueueItem {
  return directoryEvent({
    users: [
      {
        email: "external@example.com",
        name: "External User",
        status: "active"
      }
    ],
    ...overrides
  });
}

describe("enterprise local IdP directory event retry", () => {
  it("retries queued directory events and completes them when sync succeeds", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [directoryJob()];
    baseSnapshot.idpDirectoryEventQueue = [directoryEvent()];

    const result = runLocalIdentityProviderDirectoryEventRetry({
      input: { eventId: "idp_event_retry_google_workspace" },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun).toMatchObject({
      jobId: "idp_job_google_workspace",
      providerName: "Google Workspace",
      mode: "apply",
      trigger: "scheduled",
      status: "completed",
      appliedAt: now
    });
    expect(result.event).toMatchObject({
      id: "idp_event_retry_google_workspace",
      status: "completed",
      attempts: 2,
      syncRunId: result.syncRun?.id,
      lastError: undefined,
      nextAttemptAt: undefined,
      completedAt: now,
      updatedAt: now
    });
    expect(result.job).toMatchObject({
      id: "idp_job_google_workspace",
      providerName: "Google Workspace"
    });
    expect(result.snapshot.idpDirectoryEventQueue[0]).toStrictEqual(result.event);
    expect(result.snapshot.teachers.some((teacher) => teacher.email === "district.admin@northview.edu")).toBe(true);
    expect(result.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.run",
      entityType: "idp_directory_sync",
      entityId: result.syncRun?.id,
      metadata: {
        providerName: "Google Workspace",
        status: "completed",
        errors: 0
      }
    });
  });

  it("keeps blocked events retrying until the max attempt is reached", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [directoryJob()];
    baseSnapshot.idpDirectoryEventQueue = [blockedDirectoryEvent()];

    const result = runLocalIdentityProviderDirectoryEventRetry({
      input: { eventId: "idp_event_retry_google_workspace" },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun?.status).toBe("blocked");
    expect(result.event).toMatchObject({
      status: "retrying",
      attempts: 2,
      lastError: "1 validation error(s) blocked directory sync.",
      nextAttemptAt: "2026-06-16T16:05:00.000Z",
      completedAt: undefined,
      deadLetteredAt: undefined
    });
    expect(result.snapshot.teachers.some((teacher) => teacher.email === "external@example.com")).toBe(false);
  });

  it("moves blocked events to dead letter when retry attempts are exhausted", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [directoryJob()];
    baseSnapshot.idpDirectoryEventQueue = [
      blockedDirectoryEvent({
        attempts: 2,
        maxAttempts: 3
      })
    ];

    const result = runLocalIdentityProviderDirectoryEventRetry({
      input: { eventId: "idp_event_retry_google_workspace" },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.event).toMatchObject({
      status: "dead_letter",
      attempts: 3,
      nextAttemptAt: undefined,
      deadLetteredAt: now,
      updatedAt: now
    });
  });

  it("rejects missing or completed directory events", () => {
    expect(() =>
      runLocalIdentityProviderDirectoryEventRetry({
        input: { eventId: "missing_event" },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const completedSnapshot = snapshot();
    completedSnapshot.idpDirectoryEventQueue = [directoryEvent({ status: "completed" })];

    expect(() =>
      runLocalIdentityProviderDirectoryEventRetry({
        input: { eventId: "idp_event_retry_google_workspace" },
        snapshot: completedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Completed IdP directory events cannot be retried.");
  });
});
