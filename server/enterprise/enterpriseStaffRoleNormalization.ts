import type { EnterpriseRole } from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { uniqueRoles } from "./enterpriseIdentityNormalization";

export function normalizeStaffRoles(
  roles: EnterpriseRole[],
  allowOwner: boolean
): EnterpriseRole[] {
  const normalizedRoles = uniqueRoles(roles).filter((role) => role !== "student");

  if (!normalizedRoles.length) {
    throw new EnterpriseRepositoryError(400, "At least one staff role is required.");
  }

  if (!allowOwner && normalizedRoles.includes("owner")) {
    throw new EnterpriseRepositoryError(409, "Owner role can only belong to the tenant owner.");
  }

  return normalizedRoles;
}
