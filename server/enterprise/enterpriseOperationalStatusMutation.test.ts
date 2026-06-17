import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterImportIssueQueueItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  adminNotificationUpdatedAuditMetadata,
  applyAdminNotificationStatusUpdate,
  applyRosterImportIssueStatusUpdate,
  rosterImportIssueUpdatedAuditMetadata,
  runAdminNotificationStatusUpdateWorkflow,
  runRosterImportIssueStatusUpdateWorkflow,
  type OperationalStatusMutationActor
} from "./enterpriseOperationalStatusMutation";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function rosterIssue(
  overrides: Partial<RosterImportIssueQueueItem> = {}
): RosterImportIssueQueueItem {
  return {
    createdAt: "2026-06-15T10:00:00.000Z",
    id: "issue_unit",
    importRunId: "import_unit",
    issue: {
      field: "email",
      level: "error",
      message: "Email is required.",
      rowIndex: 1,
      rowType: "teacher"
    },
    status: "open",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function notification(overrides: Partial<AdminNotification> = {}): AdminNotification {
  return {
    category: "roster_import",
    createdAt: "2026-06-15T10:00:00.000Z",
    id: "notification_unit",
    message: "Roster import needs review.",
    severity: "warning",
    status: "unread",
    tenantId: "tenant_unit",
    title: "Roster issue",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    adminNotifications: [notification()],
    rosterImportIssueQueue: [rosterIssue()],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function actor(): OperationalStatusMutationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
    tenantId: "tenant_unit"
  };
}

function auditEntry(
  auditActor: OperationalStatusMutationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: auditActor.name,
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise operational status mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("updates roster issue state and audit metadata", () => {
    const request = {
      id: "issue_unit",
      resolutionNote: "  Fixed source CSV. ",
      status: "resolved" as const
    };

    expect(
      applyRosterImportIssueStatusUpdate({
        actorName: "Admin Unit",
        issue: rosterIssue(),
        now,
        request
      })
    ).toMatchObject({
      resolvedAt: now,
      resolvedByName: "Admin Unit",
      resolutionNote: "Fixed source CSV.",
      status: "resolved",
      updatedAt: now
    });
    expect(rosterImportIssueUpdatedAuditMetadata(request)).toEqual({
      resolutionNote: "Fixed source CSV.",
      status: "resolved"
    });
  });

  it("updates admin notification state and audit metadata", () => {
    const sourceNotification = notification({
      category: "security",
      severity: "critical"
    });
    const request = {
      id: "notification_unit",
      status: "resolved" as const
    };

    expect(
      applyAdminNotificationStatusUpdate({
        notification: sourceNotification,
        now,
        request
      })
    ).toMatchObject({
      resolvedAt: now,
      status: "resolved"
    });
    expect(adminNotificationUpdatedAuditMetadata(sourceNotification, request)).toEqual({
      category: "security",
      severity: "critical",
      status: "resolved"
    });
  });

  it("rejects roster issue writes when the live issue disappears", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  rosterImportIssueQueue: []
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: {
          id: "issue_unit",
          resolutionNote: "Ignored duplicate.",
          status: "ignored"
        }
      })
    ).rejects.toThrow("Roster import issue was not found.");

    expect(state.snapshot.rosterImportIssueQueue).toHaveLength(0);
    expect(state.auditLog).toHaveLength(0);
  });

  it("updates roster import issues from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({ rosterImportIssueQueue: [] }),
      updatedAt: now
    };
    const baseSnapshot = snapshot({
      rosterImportIssueQueue: [rosterIssue({ id: "issue_base" })]
    });

    const result = await runRosterImportIssueStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        id: "issue_base",
        resolutionNote: "Resolved from authoritative queue.",
        status: "resolved"
      }
    });

    expect(result.rosterImportIssueQueue[0]).toMatchObject({
      id: "issue_base",
      resolutionNote: "Resolved from authoritative queue.",
      status: "resolved"
    });
    expect(state.snapshot.rosterImportIssueQueue[0]).toMatchObject({
      id: "issue_base",
      status: "resolved"
    });
  });

  it("audits live admin notification metadata during status writes", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    const result = await runAdminNotificationStatusUpdateWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                adminNotifications: [
                  notification({
                    category: "security",
                    severity: "critical"
                  })
                ]
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: {
        id: "notification_unit",
        status: "read"
      }
    });

    expect(result.adminNotifications[0]).toMatchObject({
      readAt: now,
      status: "read"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "admin.notification.updated",
      metadata: {
        category: "security",
        severity: "critical",
        status: "read"
      }
    });
  });

  it("updates admin notifications from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({ adminNotifications: [] }),
      updatedAt: now
    };
    const baseSnapshot = snapshot({
      adminNotifications: [notification({ id: "notification_base" })]
    });

    const result = await runAdminNotificationStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        id: "notification_base",
        status: "read"
      }
    });

    expect(result.adminNotifications[0]).toMatchObject({
      id: "notification_base",
      readAt: now,
      status: "read"
    });
    expect(state.snapshot.adminNotifications[0]).toMatchObject({
      id: "notification_base",
      status: "read"
    });
  });
});
