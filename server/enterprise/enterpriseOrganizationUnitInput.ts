import type {
  CreateOrganizationUnitInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  UpdateOrganizationUnitInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeDomain } from "./enterpriseIdentityNormalization";

export function normalizeOrganizationUnitInput(
  input: CreateOrganizationUnitInput | UpdateOrganizationUnitInput,
  snapshot: EnterpriseSnapshot,
  existingId?: string
): Omit<OrganizationUnit, "id" | "createdAt"> {
  const parentId =
    input.type === "district"
      ? undefined
      : input.parentId ||
        snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status !== "archived")
          ?.id;

  if (parentId === existingId) {
    throw new EnterpriseRepositoryError(409, "Organization unit cannot be its own parent.");
  }

  if (parentId && !snapshot.organizationUnits.some((unit) => unit.id === parentId)) {
    throw new EnterpriseRepositoryError(404, "Parent organization unit was not found.");
  }

  return {
    name: input.name.trim(),
    type: input.type,
    status: input.status ?? "implementation",
    parentId,
    domain: normalizeDomain(input.domain),
    gradeBands: Array.from(
      new Set(input.gradeBands.map((band) => band.trim()).filter(Boolean))
    ),
    adminUserIds: Array.from(
      new Set(input.adminUserIds.map((adminId) => adminId.trim()).filter(Boolean))
    ),
    teacherSeatLimit: input.teacherSeatLimit,
    studentLimit: input.studentLimit,
    updatedAt: new Date().toISOString()
  };
}
