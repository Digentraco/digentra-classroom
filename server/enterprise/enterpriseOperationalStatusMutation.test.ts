import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterImportIssueQueueItem,
  UpdateAdminNotificationInput,
  UpdateRosterImportIssueInput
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

function stateFile(snapshotOverrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: snapshot(snapshotOverrides),
    updatedAt: now
  };
}

describe("enterprise operational status mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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

  it("persists production roster import issue updates through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      rosterImportIssueQueue: [rosterIssue({ id: "issue_base" })]
    });
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production roster import issue update must not load JSON state");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production roster import issue update must not write JSON state");
    });
    const persistRosterImportIssueStatusUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runRosterImportIssueStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState,
        persistRosterImportIssueStatusUpdateToPostgres,
        updateState
      },
      request: {
        id: "issue_base",
        resolutionNote: "Resolved through production queue.",
        status: "resolved"
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRosterImportIssueStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
    expect(persistRosterImportIssueStatusUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "roster.import_issue.updated",
          entityId: "issue_base",
          entityType: "roster_import",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        rosterImportIssueQueue: [
          expect.objectContaining({
            id: "issue_base",
            status: "resolved"
          })
        ]
      })
    });
    expect(result.rosterImportIssueQueue[0]).toMatchObject({
      id: "issue_base",
      status: "resolved"
    });
  });

  it("requires PostgreSQL authority before production roster import issue state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run without roster import issue authority.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run without roster import issue authority.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run without roster import issue authority.");
    });

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState,
          persistRosterImportIssueStatusUpdateToPostgres: vi.fn(),
          updateState
        },
        request: {
          id: "issue_unit",
          status: "resolved"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative roster import issue status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed roster import issue input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid roster issue input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid roster issue input");
      }
    );

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          id: "../issue_unit",
          status: "open"
        } as unknown as UpdateRosterImportIssueInput
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed operational status actors before roster issue state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid operational status actor.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run for invalid operational status actor.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for invalid operational status actor.");
    });

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: {
          id: "../admin_unit",
          name: "",
          tenantId: "tenant_unit"
        } as OperationalStatusMutationActor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          id: "issue_unit",
          status: "resolved"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise operational status actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant roster import issue base snapshots before state access", async () => {
    const baseSnapshot = snapshot({
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    });
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for cross-tenant roster issue base.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run for cross-tenant roster issue base.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant roster issue base.");
    });

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          id: "issue_unit",
          status: "resolved"
        }
      })
    ).rejects.toMatchObject({
      message: "Roster import issue base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production roster import issue snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      rosterImportIssueQueue: [rosterIssue({ id: "issue_base" })]
    });
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production roster import issue update must not load JSON state");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production roster import issue update must not write JSON state");
    });
    const persistRosterImportIssueStatusUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            expect(tenantId).toBe(scopedActor.tenantId);
          },
          createAuditLogEntry: auditEntry,
          loadState,
          persistRosterImportIssueStatusUpdateToPostgres,
          updateState
        },
        request: {
          id: "issue_base",
          resolutionNote: "Resolved through production queue.",
          status: "resolved"
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted roster import issue snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRosterImportIssueStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant roster import issue live state before audit or persistence", async () => {
    let state = stateFile();
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant roster issue live state.");
    });

    await expect(
      runRosterImportIssueStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                tenant: {
                  ...state.snapshot.tenant,
                  id: "tenant_escape"
                }
              }
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          id: "issue_unit",
          resolutionNote: "Resolved duplicate.",
          status: "resolved"
        }
      })
    ).rejects.toMatchObject({
      message: "Roster import issue live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).not.toHaveBeenCalled();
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

  it("persists production admin notification updates through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      adminNotifications: [notification({ id: "notification_base" })]
    });
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production admin notification update must not load JSON state");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production admin notification update must not write JSON state");
    });
    const persistAdminNotificationStatusUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) =>
        snapshot
    );

    const result = await runAdminNotificationStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState,
        persistAdminNotificationStatusUpdateToPostgres,
        updateState
      },
      request: {
        id: "notification_base",
        status: "read"
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAdminNotificationStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
    expect(persistAdminNotificationStatusUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "admin.notification.updated",
          entityId: "notification_base",
          entityType: "notification",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        adminNotifications: [
          expect.objectContaining({
            id: "notification_base",
            readAt: now,
            status: "read"
          })
        ]
      })
    });
    expect(result.adminNotifications[0]).toMatchObject({
      id: "notification_base",
      readAt: now,
      status: "read"
    });
  });

  it("requires PostgreSQL authority before production admin notification state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run without admin notification authority.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run without admin notification authority.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run without admin notification authority.");
    });

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState,
          persistAdminNotificationStatusUpdateToPostgres: vi.fn(),
          updateState
        },
        request: {
          id: "notification_unit",
          status: "read"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative admin notification status update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed admin notification input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid admin notification input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid admin notification input");
      }
    );

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          id: "notification_unit",
          status: "unread"
        } as unknown as UpdateAdminNotificationInput
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed operational status actors before admin notification state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid admin notification actor.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run for invalid admin notification actor.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for invalid admin notification actor.");
    });

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: {
          id: "../admin_unit",
          name: "",
          tenantId: "tenant_unit"
        } as OperationalStatusMutationActor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          id: "notification_unit",
          status: "read"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise operational status actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant admin notification base snapshots before state access", async () => {
    const baseSnapshot = snapshot({
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    });
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for cross-tenant admin notification base.");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("updateState should not run for cross-tenant admin notification base.");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant admin notification base.");
    });

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          id: "notification_unit",
          status: "read"
        }
      })
    ).rejects.toMatchObject({
      message: "Admin notification base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production admin notification snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      adminNotifications: [notification({ id: "notification_base" })]
    });
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production admin notification update must not load JSON state");
    });
    const updateState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("production admin notification update must not write JSON state");
    });
    const persistAdminNotificationStatusUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            expect(tenantId).toBe(scopedActor.tenantId);
          },
          createAuditLogEntry: auditEntry,
          loadState,
          persistAdminNotificationStatusUpdateToPostgres,
          updateState
        },
        request: {
          id: "notification_base",
          status: "read"
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted admin notification snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAdminNotificationStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant admin notification live state before audit or persistence", async () => {
    let state = stateFile();
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant admin notification live state.");
    });

    await expect(
      runAdminNotificationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                tenant: {
                  ...state.snapshot.tenant,
                  id: "tenant_escape"
                }
              }
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          id: "notification_unit",
          status: "read"
        }
      })
    ).rejects.toMatchObject({
      message: "Admin notification live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
