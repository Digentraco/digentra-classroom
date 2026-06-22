import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterprisePermission,
  EnterpriseSession,
  EnterpriseSnapshot,
  RolePermissionMatrixItem,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runRolePermissionsUpdateWorkflow,
  runUserRolesUpdateWorkflow,
  type RbacMutationActor,
  type UserRolesUpdateWorkflowDependencies
} from "./enterpriseRbacMutation";

const now = "2026-06-15T12:00:00.000Z";

function actor(): RbacMutationActor {
  return {
    id: "admin_unit",
    tenantId: "tenant_unit"
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: now,
    name: "Teacher Unit",
    organizationUnitId: "school_unit",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: now,
    deviceName: "Mac",
    expiresAt: "2026-06-16T12:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: now,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    userId: "teacher_unit",
    userName: "Teacher Unit",
    ...overrides
  };
}

function rolePermissions(
  overrides: Partial<RolePermissionMatrixItem> & Pick<RolePermissionMatrixItem, "role">
): RolePermissionMatrixItem {
  return {
    description: `${overrides.role} permissions`,
    label: overrides.role,
    locked: false,
    permissions: ["enterprise.read"],
    ...overrides
  };
}

function stateFile(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      rolePermissions: [
        rolePermissions({
          role: "school_admin",
          permissions: ["enterprise.read"]
        }),
        rolePermissions({
          locked: true,
          role: "owner",
          permissions: ["enterprise.read", "security.manage"]
        })
      ],
      sessions: [session()],
      teachers: [teacher()],
      tenant: {
        id: "tenant_unit"
      },
      user: {
        id: "owner_unit",
        roles: ["owner"]
      },
      ...overrides
    } as EnterpriseSnapshot,
    updatedAt: now
  };
}

function dependencies(
  stateRef: { state: EnterpriseStateFile },
  overrides: Partial<UserRolesUpdateWorkflowDependencies<RbacMutationActor>> = {}
): UserRolesUpdateWorkflowDependencies<RbacMutationActor> {
  return {
    assertTenantScoped: vi.fn((scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    }),
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: now,
        entityId,
        entityType,
        id: "audit_user_roles_updated",
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }),
    ...overrides
  };
}

describe("enterprise RBAC mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("updates role permissions with deduplicated audit evidence", async () => {
    const stateRef = { state: stateFile() };
    const workflowActor = actor();
    const deps = dependencies(stateRef);

    const result = await runRolePermissionsUpdateWorkflow({
      actor: workflowActor,
      dependencies: deps,
      request: {
        role: "school_admin",
        permissions: [
          "enterprise.read",
          "security.manage",
          "security.manage"
        ] as EnterprisePermission[]
      }
    });

    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, workflowActor, "tenant_unit");
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(2, workflowActor, "tenant_unit");
    expect(result.rolePermissions.find((item) => item.role === "school_admin")).toMatchObject({
      permissions: ["enterprise.read", "security.manage"]
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "rbac.role_permissions.updated",
      entityId: "school_admin",
      metadata: {
        permissionCount: 2,
        permissions: "enterprise.read,security.manage",
        role: "school_admin"
      }
    });
  });

  it("updates role permissions from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile({
        rolePermissions: []
      })
    };
    const baseSnapshot = stateFile().snapshot;
    const workflowActor = actor();
    const deps = dependencies(stateRef);

    const result = await runRolePermissionsUpdateWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: deps,
      request: {
        role: "school_admin",
        permissions: ["security.manage"]
      }
    });

    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, workflowActor, "tenant_unit");
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(2, workflowActor, "tenant_unit");
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(result.rolePermissions.find((item) => item.role === "school_admin")).toMatchObject({
      permissions: ["security.manage"]
    });
    expect(stateRef.state.snapshot.rolePermissions.find((item) => item.role === "owner")).toBeDefined();
  });

  it("updates production role permissions through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = {
      state: stateFile({
        rolePermissions: []
      })
    };
    const baseSnapshot = stateFile().snapshot;
    const workflowActor = actor();
    const loadState = vi.fn(async () => {
      throw new Error("Production RBAC role permission update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production RBAC role permission update must not update JSON state.");
    });
    const persistRbacMutationToPostgres = vi.fn(async ({
      snapshot
    }: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }) => snapshot);
    const deps = dependencies(stateRef, {
      loadState,
      persistRbacMutationToPostgres,
      updateState
    });

    const result = await runRolePermissionsUpdateWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: deps,
      request: {
        role: "school_admin",
        permissions: ["security.manage"]
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistRbacMutationToPostgres).toHaveBeenCalledTimes(1);
    expect(persistRbacMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "rbac.role_permissions.updated",
          entityId: "school_admin"
        })
      ],
      snapshot: expect.objectContaining({
        rolePermissions: expect.arrayContaining([
          expect.objectContaining({
            permissions: ["security.manage"],
            role: "school_admin"
          })
        ])
      })
    });
    expect(result.rolePermissions.find((item) => item.role === "school_admin")).toMatchObject({
      permissions: ["security.manage"]
    });
    expect(stateRef.state.snapshot.rolePermissions).toEqual([]);
  });

  it("keeps owner permissions locked", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef),
        request: {
          role: "owner",
          permissions: ["enterprise.read"]
        }
      })
    ).rejects.toThrow("Owner permissions are locked.");
  });

  it("requires at least one role permission", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef),
        request: {
          role: "school_admin",
          permissions: []
        }
      })
    ).rejects.toThrow("At least one permission is required.");
  });

  it("rejects malformed role permission updates before mutation state access", async () => {
    const stateRef = { state: stateFile() };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          permissions: ["security.manage", "root.shell"],
          role: "school_admin",
          tenantId: "tenant_spoof"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant role permission base snapshots before state access", async () => {
    const stateRef = { state: stateFile() };
    const workflowActor = actor();
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant role permission baseline rejected");
    });
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();
    const baseSnapshot = stateFile({
      tenant: {
        ...stateFile().snapshot.tenant,
        id: "tenant_escape"
      }
    }).snapshot;

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies: dependencies(stateRef, {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          role: "school_admin",
          permissions: ["security.manage"]
        }
      })
    ).rejects.toThrow("cross-tenant role permission baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(workflowActor, "tenant_escape");
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant role permission live state before audit or persistence", async () => {
    const stateRef = { state: stateFile() };
    const workflowActor = actor();
    const liveState = stateFile({
      tenant: {
        ...stateFile().snapshot.tenant,
        id: "tenant_escape"
      }
    });
    const assertTenantScoped = vi.fn((_scopedActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant role permission live state rejected");
      }
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: workflowActor,
        dependencies: dependencies(stateRef, {
          assertTenantScoped,
          createAuditLogEntry,
          updateState: async (mutator) => {
            stateRef.state = mutator(liveState);
            return stateRef.state;
          }
        }),
        request: {
          role: "school_admin",
          permissions: ["security.manage"]
        }
      })
    ).rejects.toThrow("cross-tenant role permission live state rejected");

    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, workflowActor, "tenant_unit");
    expect(assertTenantScoped).toHaveBeenNthCalledWith(2, workflowActor, "tenant_escape");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(liveState.snapshot.rolePermissions.find((item) =>
      item.role === "school_admin"
    )?.permissions).toEqual(["enterprise.read"]);
    expect(liveState.auditLog).toEqual([]);
  });

  it("rechecks live role permission matrix before writing audit", async () => {
    const stateRef = { state: stateFile() };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: now,
        entityId,
        entityType,
        id: "audit_role_permissions_updated",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runRolePermissionsUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          updateState: async (mutator) => {
            stateRef.state = {
              ...stateRef.state,
              snapshot: {
                ...stateRef.state.snapshot,
                rolePermissions: stateRef.state.snapshot.rolePermissions.filter(
                  (item) => item.role !== "school_admin"
                )
              } as EnterpriseSnapshot
            };
            stateRef.state = mutator(stateRef.state);
            return stateRef.state;
          }
        }),
        request: {
          role: "school_admin",
          permissions: ["security.manage"]
        }
      })
    ).rejects.toThrow("Role permissions were not found.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("updates staff account roles and active session roles with audit evidence", async () => {
    const stateRef = { state: stateFile() };

    const result = await runUserRolesUpdateWorkflow({
      actor: actor(),
      dependencies: dependencies(stateRef),
      request: {
        userId: "teacher_unit",
        roles: ["school_admin", "teacher", "student"]
      }
    });

    expect(result.teachers[0].roles).toEqual(["school_admin", "teacher"]);
    expect(result.sessions[0].roles).toEqual(["school_admin", "teacher"]);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "rbac.user_roles.updated",
      entityId: "teacher_unit",
      metadata: {
        roles: "school_admin,teacher"
      }
    });
  });

  it("rejects malformed user role updates before state access", async () => {
    const stateRef = { state: stateFile() };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid user roles input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runUserRolesUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          loadState,
          updateState
        }),
        request: {
          roles: ["school_admin", "super_admin"],
          tenantId: "tenant_spoof",
          userId: "teacher_unit"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("updates staff account roles from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile({
        sessions: [],
        teachers: []
      })
    };
    const baseSnapshot = stateFile().snapshot;

    const result = await runUserRolesUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies(stateRef),
      request: {
        userId: "teacher_unit",
        roles: ["school_admin"]
      }
    });

    expect(result.teachers[0].roles).toEqual(["school_admin"]);
    expect(result.sessions[0].roles).toEqual(["school_admin"]);
    expect(stateRef.state.snapshot.teachers[0]).toMatchObject({
      id: "teacher_unit",
      roles: ["school_admin"]
    });
  });

  it("keeps tenant owner role protected", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runUserRolesUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef),
        request: {
          userId: "owner_unit",
          roles: ["school_admin"]
        }
      })
    ).rejects.toThrow("The tenant owner must keep the owner role.");
  });

  it("rechecks live staff existence before writing role audit", async () => {
    const stateRef = { state: stateFile() };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: now,
        entityId,
        entityType,
        id: "audit_user_roles_updated",
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    await expect(
      runUserRolesUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          updateState: async (mutator) => {
            stateRef.state = {
              ...stateRef.state,
              snapshot: {
                ...stateRef.state.snapshot,
                teachers: []
              } as EnterpriseSnapshot
            };
            stateRef.state = mutator(stateRef.state);
            return stateRef.state;
          }
        }),
        request: {
          userId: "teacher_unit",
          roles: ["school_admin"]
        }
      })
    ).rejects.toThrow("Staff account was not found.");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
