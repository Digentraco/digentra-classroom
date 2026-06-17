import { describe, expect, it } from "vitest";
import {
  commitLocalEnterpriseAuditLog,
  commitLocalEnterpriseSnapshot,
  commitLocalEnterpriseState,
  localEnterpriseState,
  resetLocalEnterpriseState
} from "./enterpriseApiLocalState";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { AuditLogEntry } from "./types";

describe("enterprise API local state", () => {
  it("keeps the local snapshot and audit log behind a resettable gateway", () => {
    resetLocalEnterpriseState();

    const initialSnapshot = localEnterpriseState.snapshot;
    const auditEntry: AuditLogEntry = {
      id: "audit_test_001",
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "workspace.mode.updated",
      entityType: "enterprise",
      createdAt: "2026-06-15T00:00:00.000Z"
    };

    localEnterpriseState.snapshot = {
      ...initialSnapshot,
      tenant: {
        ...initialSnapshot.tenant,
        name: "Changed Tenant"
      }
    };
    localEnterpriseState.auditLog = [auditEntry];

    expect(localEnterpriseState.snapshot.tenant.name).toBe("Changed Tenant");
    expect(localEnterpriseState.auditLog).toEqual([auditEntry]);

    resetLocalEnterpriseState();

    expect(localEnterpriseState.snapshot.tenant.name).toBe(enterpriseSnapshot.tenant.name);
    expect(localEnterpriseState.snapshot).not.toBe(enterpriseSnapshot);
    expect(localEnterpriseState.auditLog).toEqual([]);
  });

  it("commits local snapshot and audit log together", () => {
    resetLocalEnterpriseState();

    const nextSnapshot = {
      ...localEnterpriseState.snapshot,
      tenant: {
        ...localEnterpriseState.snapshot.tenant,
        name: "Committed Tenant"
      }
    };
    const auditEntry: AuditLogEntry = {
      id: "audit_commit_001",
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "workspace.mode.updated",
      entityType: "enterprise",
      createdAt: "2026-06-15T00:00:00.000Z"
    };

    commitLocalEnterpriseState({
      snapshot: nextSnapshot,
      auditLog: [auditEntry]
    });

    expect(localEnterpriseState.snapshot.tenant.name).toBe("Committed Tenant");
    expect(localEnterpriseState.auditLog).toEqual([auditEntry]);
  });

  it("commits audit-only local state updates without changing the snapshot", () => {
    resetLocalEnterpriseState();

    const initialSnapshot = localEnterpriseState.snapshot;
    const auditEntry: AuditLogEntry = {
      id: "audit_only_001",
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "student.assignments.read",
      entityType: "assignment",
      createdAt: "2026-06-15T00:00:00.000Z"
    };

    commitLocalEnterpriseAuditLog([auditEntry]);

    expect(localEnterpriseState.snapshot).toBe(initialSnapshot);
    expect(localEnterpriseState.auditLog).toEqual([auditEntry]);
  });

  it("commits snapshot-only local state updates without changing the audit log", () => {
    resetLocalEnterpriseState();

    const auditEntry: AuditLogEntry = {
      id: "audit_snapshot_only_001",
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "workspace.mode.updated",
      entityType: "enterprise",
      createdAt: "2026-06-15T00:00:00.000Z"
    };
    commitLocalEnterpriseAuditLog([auditEntry]);

    commitLocalEnterpriseSnapshot({
      ...localEnterpriseState.snapshot,
      tenant: {
        ...localEnterpriseState.snapshot.tenant,
        name: "Snapshot Only Tenant"
      }
    });

    expect(localEnterpriseState.snapshot.tenant.name).toBe("Snapshot Only Tenant");
    expect(localEnterpriseState.auditLog).toEqual([auditEntry]);
  });
});
