import { describe, expect, it, vi } from "vitest";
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
    loadState: async () => stateRef.state,
    updateState: async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    },
    ...overrides
  };
}

describe("enterprise RBAC mutation", () => {
  it("updates role permissions with deduplicated audit evidence", async () => {
    const stateRef = { state: stateFile() };

    const result = await runRolePermissionsUpdateWorkflow({
      actor: actor(),
      dependencies: dependencies(stateRef),
      request: {
        role: "school_admin",
        permissions: [
          "enterprise.read",
          "security.manage",
          "security.manage"
        ] as EnterprisePermission[]
      }
    });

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

    const result = await runRolePermissionsUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies(stateRef),
      request: {
        role: "school_admin",
        permissions: ["security.manage"]
      }
    });

    expect(result.rolePermissions.find((item) => item.role === "school_admin")).toMatchObject({
      permissions: ["security.manage"]
    });
    expect(stateRef.state.snapshot.rolePermissions.find((item) => item.role === "owner")).toBeDefined();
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
