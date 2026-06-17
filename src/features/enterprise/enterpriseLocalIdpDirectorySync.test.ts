import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalIdentityProviderDirectorySync } from "./enterpriseLocalIdpDirectorySync";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RunIdentityProviderDirectorySyncInput
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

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

function syncInput(
  overrides: Partial<RunIdentityProviderDirectorySyncInput> = {}
): RunIdentityProviderDirectorySyncInput {
  return {
    providerName: "Google Workspace",
    adapter: "google_workspace",
    mode: "apply",
    trigger: "manual",
    deprovisionMissingUsers: false,
    users: [
      {
        email: "new.teacher@northview.edu",
        name: "New Teacher",
        status: "active"
      }
    ],
    ...overrides
  };
}

describe("enterprise local IdP directory sync", () => {
  it("records a completed dry run without mutating teacher accounts", () => {
    const initialSnapshot = snapshot();
    const result = runLocalIdentityProviderDirectorySync({
      input: syncInput({
        mode: "dry_run",
        users: [
          {
            email: "new.teacher@northview.edu",
            name: "New Teacher",
            status: "active"
          },
          {
            email: "marcus.hill@northview.edu",
            name: "Marcus Hill Updated",
            status: "active"
          }
        ]
      }),
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun).toMatchObject({
      providerName: "Google Workspace",
      mode: "dry_run",
      trigger: "manual",
      status: "completed",
      createdAt: now,
      appliedAt: undefined,
      summary: {
        usersSeen: 2,
        staffToCreate: 1,
        staffToUpdate: 1,
        staffToDeprovision: 0,
        sessionsToRevoke: 0,
        skipped: 0,
        warnings: 0,
        errors: 0
      }
    });
    expect(result.snapshot.teachers.some((teacher) => teacher.email === "new.teacher@northview.edu")).toBe(false);
    expect(result.snapshot.teachers.find((teacher) => teacher.id === "teacher_002")?.name).toBe("Marcus Hill");
    expect(result.snapshot.idpDirectorySyncRuns[0]).toBe(result.syncRun);
    expect(result.auditLog[0]).toMatchObject({
      action: "idp.directory_sync.run",
      entityType: "idp_directory_sync",
      entityId: result.syncRun.id,
      metadata: {
        providerName: "Google Workspace",
        mode: "dry_run",
        status: "completed",
        staffToCreate: 1,
        staffToUpdate: 1
      }
    });
  });

  it("applies staff upserts, deprovisions removed users, and revokes active sessions", () => {
    const result = runLocalIdentityProviderDirectorySync({
      input: syncInput({
        jobId: "idp_job_google_workspace",
        users: [
          {
            email: "district.admin@northview.edu",
            name: "District Admin",
            status: "active",
            groups: ["northview-admins"]
          },
          {
            email: "marcus.hill@northview.edu",
            status: "deleted"
          }
        ]
      }),
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    const newTeacher = result.snapshot.teachers.find((teacher) => teacher.email === "district.admin@northview.edu");
    const deprovisionedTeacher = result.snapshot.teachers.find((teacher) => teacher.id === "teacher_002");
    const revokedSession = result.snapshot.sessions.find((session) => session.id === "session_teacher_ipad");

    expect(result.syncRun).toMatchObject({
      jobId: "idp_job_google_workspace",
      mode: "apply",
      status: "completed",
      appliedAt: now,
      summary: {
        usersSeen: 2,
        staffToCreate: 1,
        staffToUpdate: 0,
        staffToDeprovision: 1,
        sessionsToRevoke: 1,
        skipped: 0,
        warnings: 0,
        errors: 0
      }
    });
    expect(newTeacher).toMatchObject({
      name: "District Admin",
      roles: expect.arrayContaining(["school_admin", "teacher"]),
      status: "active",
      lastActiveAt: now
    });
    expect(deprovisionedTeacher).toMatchObject({
      status: "deprovisioned",
      deprovisionedAt: now,
      deprovisionedByName: enterpriseSnapshot.user.name,
      deprovisionReason: "IdP directory sync deprovisioned this user."
    });
    expect(revokedSession).toMatchObject({
      status: "revoked",
      revokedAt: now
    });
  });

  it("blocks apply when SSO mapping errors remain but preserves warning evidence", () => {
    const initialSnapshot = snapshot();
    const result = runLocalIdentityProviderDirectorySync({
      input: syncInput({
        users: [
          {
            email: "outside@example.com",
            name: "External User",
            status: "active"
          },
          {
            email: enterpriseSnapshot.user.email,
            status: "deleted"
          }
        ]
      }),
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.syncRun).toMatchObject({
      status: "blocked",
      appliedAt: undefined,
      summary: {
        usersSeen: 2,
        staffToCreate: 0,
        staffToUpdate: 0,
        staffToDeprovision: 0,
        sessionsToRevoke: 0,
        skipped: 2,
        warnings: 1,
        errors: 1
      }
    });
    expect(result.syncRun.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rowIndex: 0,
          level: "error",
          email: "outside@example.com",
          message: "Email domain is not allowed for this tenant."
        }),
        expect.objectContaining({
          rowIndex: 1,
          level: "warning",
          email: enterpriseSnapshot.user.email,
          message: "Owner cannot be deprovisioned by IdP sync."
        })
      ])
    );
    expect(result.snapshot.teachers).toEqual(initialSnapshot.teachers);
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        status: "blocked",
        warnings: 1,
        errors: 1
      }
    });
  });
});
