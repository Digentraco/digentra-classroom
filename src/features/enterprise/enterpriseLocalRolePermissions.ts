import { EnterpriseApiError } from "./enterpriseApiErrors";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateRolePermissionsInput
} from "./types";

export interface RunLocalRolePermissionsUpdateInput {
  input: UpdateRolePermissionsInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalRolePermissionsUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalRolePermissionsUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalRolePermissionsUpdateInput): RunLocalRolePermissionsUpdateResult {
  if (input.role === "owner") {
    throw new EnterpriseApiError("Owner permissions are locked.");
  }

  return {
    snapshot: {
      ...snapshot,
      rolePermissions: snapshot.rolePermissions.map((item) =>
        item.role === input.role
          ? {
              ...item,
              permissions: Array.from(new Set(input.permissions))
            }
          : item
      )
    },
    auditLog: [
      createAuditLogEntry("rbac.role_permissions.updated", "role", input.role, {
        role: input.role,
        permissions: input.permissions.join(",")
      }),
      ...auditLog
    ]
  };
}
