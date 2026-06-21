import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalIdentityProviderDirectorySyncJobUpsert } from "./enterpriseLocalIdpDirectorySyncJobUpsert";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob,
  RosterSyncFrequency
} from "./types";

const now = "2026-06-17T00:00:00.000Z";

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

function directoryJob(
  overrides: Partial<IdentityProviderDirectorySyncJob> = {}
): IdentityProviderDirectorySyncJob {
  return {
    id: "idp_job_google_workspace",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Google Workspace",
    adapter: "google_workspace",
    enabled: true,
    frequency: "daily",
    mode: "apply",
    status: "scheduled",
    nextRunAt: "2026-06-17T06:00:00.000Z",
    lastRunAt: "2026-06-16T06:00:00.000Z",
    lastRunStatus: "completed",
    deprovisionMissingUsers: false,
    webhookEnabled: true,
    webhookSecretConfigured: true,
    webhookSecretHash: "existing_hash",
    webhookSecretPreview: "exis...cret",
    sampleUsers: [
      {
        email: "district.admin@northview.edu",
        name: "District Admin",
        status: "active",
        groups: ["northview-admins"]
      }
    ],
    updatedAt: "2026-06-16T06:00:00.000Z",
    ...overrides
  };
}

describe("enterprise local IdP directory sync job upsert", () => {
  it("creates enabled webhook jobs without putting secret hashes or previews in local state", () => {
    const result = runLocalIdentityProviderDirectorySyncJobUpsert({
      input: {
        providerName: "Google Workspace",
        adapter: "google_workspace",
        enabled: true,
        frequency: "hourly",
        mode: "dry_run",
        deprovisionMissingUsers: true,
        webhookEnabled: true,
        webhookSecret: "  super-secret-2026  ",
        sampleUsers: [
          {
            email: "teacher@northview.edu",
            name: "Teacher",
            status: "active",
            groups: ["northview-teachers"]
          }
        ]
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      jobId: "idp_job_created_google",
      nextRunAtForFrequency,
      createAuditLogEntry: auditEntry
    });

    expect(result.job).toMatchObject({
      id: "idp_job_created_google",
      tenantId: enterpriseSnapshot.tenant.id,
      providerName: "Google Workspace",
      adapter: "google_workspace",
      enabled: true,
      frequency: "hourly",
      mode: "dry_run",
      status: "scheduled",
      nextRunAt: "next_hourly",
      deprovisionMissingUsers: true,
      webhookEnabled: true,
      webhookSecretConfigured: true,
      updatedAt: now
    });
    expect(result.job).not.toHaveProperty("webhookSecret");
    expect(result.job).not.toHaveProperty("webhookSecretHash");
    expect(result.job).not.toHaveProperty("webhookSecretPreview");
    expect(result.snapshot.idpDirectorySyncJobs[0]).toEqual(result.job);
    expect(JSON.stringify(result.snapshot)).not.toContain("super-secret-2026");
    expect(result.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.scheduled",
      entityType: "idp_directory_sync_job",
      entityId: "idp_job_created_google",
      metadata: {
        providerName: "Google Workspace",
        enabled: true,
        frequency: "hourly",
        mode: "dry_run",
        webhookEnabled: true,
        webhookSecretConfigured: true,
        deprovisionMissingUsers: true
      }
    });
  });

  it("updates existing jobs while preserving configured webhook secrets when no new secret is provided", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.idpDirectorySyncJobs = [directoryJob()];

    const result = runLocalIdentityProviderDirectorySyncJobUpsert({
      input: {
        id: "idp_job_google_workspace",
        providerName: "Google Workspace Updated",
        enabled: true,
        frequency: "daily",
        mode: "apply",
        deprovisionMissingUsers: false,
        webhookEnabled: true,
        sampleUsers: []
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      nextRunAtForFrequency,
      createAuditLogEntry: auditEntry
    });

    expect(result.job).toMatchObject({
      id: "idp_job_google_workspace",
      providerName: "Google Workspace Updated",
      adapter: "google_workspace",
      nextRunAt: "2026-06-17T06:00:00.000Z",
      lastRunAt: "2026-06-16T06:00:00.000Z",
      lastRunStatus: "completed",
      webhookSecretConfigured: true,
      updatedAt: now
    });
    expect(result.job).not.toHaveProperty("webhookSecretHash");
    expect(result.job).not.toHaveProperty("webhookSecretPreview");
  });

  it("rejects missing jobs and webhook-enabled jobs without a configured signing secret", () => {
    expect(() =>
      runLocalIdentityProviderDirectorySyncJobUpsert({
        input: {
          id: "missing_job",
          providerName: "Google Workspace",
          enabled: true,
          frequency: "manual",
          mode: "dry_run",
          sampleUsers: []
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    expect(() =>
      runLocalIdentityProviderDirectorySyncJobUpsert({
        input: {
          providerName: "Google Workspace",
          enabled: true,
          frequency: "manual",
          mode: "dry_run",
          webhookEnabled: true,
          sampleUsers: []
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Webhook-enabled IdP sync jobs need a signing secret.");
  });
});
