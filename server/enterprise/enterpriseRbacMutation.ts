import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateRolePermissionsInput,
  UpdateUserRolesInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface RolePermissionsUpdateWorkflowDependencies<Actor extends RbacMutationActor> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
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

export async function runUserRolesUpdateWorkflow<Actor extends RbacMutationActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: UserRolesUpdateWorkflowDependencies<Actor>;
  request: UpdateUserRolesInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const currentTeacher = baselineSnapshot.teachers.find(
    (item) => item.id === input.request.userId
  );
  assertTargetStaffAccount({
    request: input.request,
    snapshot: baselineSnapshot
  });

  if (currentTeacher) {
    input.dependencies.assertTenantScoped(input.actor, currentTeacher.tenantId);
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const liveTeacher = liveSnapshot.teachers.find(
      (item) => item.id === input.request.userId
    );
    const target = assertTargetStaffAccount({
      request: input.request,
      snapshot: liveSnapshot
    });

    if (liveTeacher) {
      input.dependencies.assertTenantScoped(input.actor, liveTeacher.tenantId);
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
          item.id === input.request.userId
            ? {
                ...item,
                roles: target.roles
              }
            : item
        ),
        sessions: liveSnapshot.sessions.map((session) =>
          session.userId === input.request.userId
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
          input.request.userId,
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
  const permissions = normalizedRolePermissions(input.request);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const existingRolePermissions = liveSnapshot.rolePermissions.find(
      (item) => item.role === input.request.role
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
          item.role === input.request.role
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
          input.request.role,
          rolePermissionsUpdatedAuditMetadata(input.request, permissions)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
