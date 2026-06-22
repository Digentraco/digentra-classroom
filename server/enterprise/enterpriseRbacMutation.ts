import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateRolePermissionsInput,
  UpdateUserRolesInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateUpdateRolePermissionsInput,
  validateUpdateUserRolesInput
} from "./enterpriseRbacValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import { normalizeStaffRoles } from "./enterpriseStaffRoleNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface RbacMutationActor {
  id: string;
  tenantId: string;
}

export interface UserRolesUpdateWorkflowDependencies<Actor extends RbacMutationActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistRbacMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface RolePermissionsUpdateWorkflowDependencies<Actor extends RbacMutationActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistRbacMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function userRolesAuditMetadata(roles: string[]): Record<string, string> {
  return {
    roles: roles.join(",")
  };
}

export function normalizedRolePermissions(
  input: UpdateRolePermissionsInput
): UpdateRolePermissionsInput["permissions"] {
  if (input.role === "owner") {
    throw new EnterpriseRepositoryError(409, "Owner permissions are locked.");
  }

  const permissions = Array.from(new Set(input.permissions));

  if (!permissions.length) {
    throw new EnterpriseRepositoryError(400, "At least one permission is required.");
  }

  return permissions;
}

export function rolePermissionsUpdatedAuditMetadata(
  input: UpdateRolePermissionsInput,
  permissions = normalizedRolePermissions(input)
): AuditLogEntry["metadata"] {
  return {
    role: input.role,
    permissions: permissions.join(","),
    permissionCount: permissions.length
  };
}

function assertTargetStaffAccount(input: {
  request: UpdateUserRolesInput;
  snapshot: EnterpriseSnapshot;
}): { isTenantOwner: boolean; roles: ReturnType<typeof normalizeStaffRoles> } {
  const isTenantOwner = input.request.userId === input.snapshot.user.id;
  const roles = normalizeStaffRoles(input.request.roles, isTenantOwner);

  if (isTenantOwner && !roles.includes("owner")) {
    throw new EnterpriseRepositoryError(409, "The tenant owner must keep the owner role.");
  }

  const teacher = input.snapshot.teachers.find((item) => item.id === input.request.userId);
  if (!isTenantOwner && !teacher) {
    throw new EnterpriseRepositoryError(404, "Staff account was not found.");
  }

  return {
    isTenantOwner,
    roles
  };
}

function shouldUsePostgresAuthoritativeRbacPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertRbacPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistRbacMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  operation: string;
}): boolean {
  if (!shouldUsePostgresAuthoritativeRbacPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistRbacMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export async function runUserRolesUpdateWorkflow<Actor extends RbacMutationActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: UserRolesUpdateWorkflowDependencies<Actor>;
  request: UpdateUserRolesInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateUserRolesInput(input.request);
  const usePostgresAuthoritativePersistence = assertRbacPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "user role update",
    persistRbacMutationToPostgres: input.dependencies.persistRbacMutationToPostgres
  });
  const currentState = input.baseSnapshot || usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const currentTeacher = baselineSnapshot.teachers.find(
    (item) => item.id === request.userId
  );
  assertTargetStaffAccount({
    request,
    snapshot: baselineSnapshot
  });

  if (currentTeacher) {
    input.dependencies.assertTenantScoped(
      input.actor,
      currentTeacher.tenantId ?? baselineSnapshot.tenant.id
    );
  }

  if (usePostgresAuthoritativePersistence) {
    const target = assertTargetStaffAccount({
      request,
      snapshot: baselineSnapshot
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "rbac.user_roles.updated",
        "teacher",
        request.userId,
        userRolesAuditMetadata(target.roles)
      )
    ];
    const persistedSnapshot = await input.dependencies.persistRbacMutationToPostgres!({
      auditLog,
      snapshot: {
        ...baselineSnapshot,
        user: target.isTenantOwner
          ? {
              ...baselineSnapshot.user,
              roles: target.roles
            }
          : baselineSnapshot.user,
        teachers: baselineSnapshot.teachers.map((item) =>
          item.id === request.userId
            ? {
                ...item,
                roles: target.roles
              }
            : item
        ),
        sessions: baselineSnapshot.sessions.map((session) =>
          session.userId === request.userId
            ? {
                ...session,
                roles: target.roles
              }
            : session
        )
      }
    });

    if (currentTeacher) {
      const persistedTeacher = persistedSnapshot.teachers.find(
        (item) => item.id === request.userId
      );

      if (!persistedTeacher) {
        throw new EnterpriseRepositoryError(500, "User role update was not persisted.");
      }

      input.dependencies.assertTenantScoped(
        input.actor,
        persistedTeacher.tenantId ?? persistedSnapshot.tenant.id
      );
    }

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const liveTeacher = liveSnapshot.teachers.find(
      (item) => item.id === request.userId
    );
    const target = assertTargetStaffAccount({
      request,
      snapshot: liveSnapshot
    });

    if (liveTeacher) {
      input.dependencies.assertTenantScoped(
        input.actor,
        liveTeacher.tenantId ?? liveSnapshot.tenant.id
      );
    }

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        user: target.isTenantOwner
          ? {
              ...liveSnapshot.user,
              roles: target.roles
            }
          : liveSnapshot.user,
        teachers: liveSnapshot.teachers.map((item) =>
          item.id === request.userId
            ? {
                ...item,
                roles: target.roles
              }
            : item
        ),
        sessions: liveSnapshot.sessions.map((session) =>
          session.userId === request.userId
            ? {
                ...session,
                roles: target.roles
              }
            : session
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "rbac.user_roles.updated",
          "teacher",
          request.userId,
          userRolesAuditMetadata(target.roles)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runRolePermissionsUpdateWorkflow<
  Actor extends RbacMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: RolePermissionsUpdateWorkflowDependencies<Actor>;
  request: UpdateRolePermissionsInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateRolePermissionsInput(input.request);
  const permissions = normalizedRolePermissions(request);
  const usePostgresAuthoritativePersistence = assertRbacPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "role permission update",
    persistRbacMutationToPostgres: input.dependencies.persistRbacMutationToPostgres
  });
  const currentState = input.baseSnapshot || usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    const existingRolePermissions = baselineSnapshot.rolePermissions.find(
      (item) => item.role === request.role
    );

    if (!existingRolePermissions) {
      throw new EnterpriseRepositoryError(404, "Role permissions were not found.");
    }

    if (existingRolePermissions.locked) {
      throw new EnterpriseRepositoryError(409, "Role permissions are locked.");
    }

    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "rbac.role_permissions.updated",
        "role",
        request.role,
        rolePermissionsUpdatedAuditMetadata(request, permissions)
      )
    ];
    const persistedSnapshot = await input.dependencies.persistRbacMutationToPostgres!({
      auditLog,
      snapshot: {
        ...baselineSnapshot,
        rolePermissions: baselineSnapshot.rolePermissions.map((item) =>
          item.role === request.role
            ? {
                ...item,
                permissions
              }
            : item
        )
      }
    });

    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    const existingRolePermissions = liveSnapshot.rolePermissions.find(
      (item) => item.role === request.role
    );

    if (!existingRolePermissions) {
      throw new EnterpriseRepositoryError(404, "Role permissions were not found.");
    }

    if (existingRolePermissions.locked) {
      throw new EnterpriseRepositoryError(409, "Role permissions are locked.");
    }

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        rolePermissions: liveSnapshot.rolePermissions.map((item) =>
          item.role === request.role
            ? {
                ...item,
                permissions
              }
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "rbac.role_permissions.updated",
          "role",
          request.role,
          rolePermissionsUpdatedAuditMetadata(request, permissions)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
