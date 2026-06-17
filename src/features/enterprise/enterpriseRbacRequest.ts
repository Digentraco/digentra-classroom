import type {
  UpdateRolePermissionsInput,
  UpdateUserRolesInput
} from "./types";

export type UpdateRolePermissionsRequestBody = Omit<
  UpdateRolePermissionsInput,
  "role"
>;
export type UpdateUserRolesRequestBody = Omit<UpdateUserRolesInput, "userId">;

export function buildUpdateRolePermissionsRequestBody(
  input: UpdateRolePermissionsInput
): UpdateRolePermissionsRequestBody {
  return {
    permissions: input.permissions
  };
}

export function buildUpdateUserRolesRequestBody(
  input: UpdateUserRolesInput
): UpdateUserRolesRequestBody {
  return {
    roles: input.roles
  };
}
