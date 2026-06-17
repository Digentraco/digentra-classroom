import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  CreateOrganizationUnitInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  UpdateOrganizationUnitInput
} from "./types";

export interface RunLocalOrganizationUnitCreationInput {
  input: CreateOrganizationUnitInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  organizationUnitId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalOrganizationUnitUpdateInput {
  input: UpdateOrganizationUnitInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalOrganizationUnitMutationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  organizationUnit: OrganizationUnit;
}

function normalizeDomain(domain?: string) {
  return domain?.trim().toLowerCase().replace(/^@/, "") || undefined;
}

function normalizeList(items: string[]) {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));
}

function defaultParentId(input: CreateOrganizationUnitInput, snapshot: EnterpriseSnapshot) {
  return input.type === "district"
    ? undefined
    : input.parentId || snapshot.organizationUnits.find((unit) => unit.type === "district")?.id;
}

export function runLocalOrganizationUnitCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  organizationUnitId = `local_org_${Date.now()}`,
  createAuditLogEntry
}: RunLocalOrganizationUnitCreationInput): RunLocalOrganizationUnitMutationResult {
  const organizationUnit: OrganizationUnit = {
    id: organizationUnitId,
    tenantId: snapshot.tenant.id,
    name: input.name.trim(),
    type: input.type,
    status: input.status ?? "implementation",
    parentId: defaultParentId(input, snapshot),
    domain: normalizeDomain(input.domain),
    gradeBands: normalizeList(input.gradeBands),
    adminUserIds: normalizeList(input.adminUserIds),
    teacherSeatLimit: input.teacherSeatLimit,
    studentLimit: input.studentLimit,
    createdAt: now,
    updatedAt: now
  };
  const nextSnapshot = {
    ...snapshot,
    organizationUnits: [organizationUnit, ...snapshot.organizationUnits]
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry(
        "organization_unit.created",
        "organization_unit",
        organizationUnit.id,
        {
          type: organizationUnit.type,
          parentId: organizationUnit.parentId || null
        }
      ),
      ...auditLog
    ],
    organizationUnit
  };
}

export function runLocalOrganizationUnitUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalOrganizationUnitUpdateInput): RunLocalOrganizationUnitMutationResult {
  const existing = snapshot.organizationUnits.find((unit) => unit.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Organization unit was not found.");
  }

  const organizationUnit: OrganizationUnit = {
    ...existing,
    name: input.name.trim(),
    type: input.type,
    status: input.status,
    parentId: input.type === "district" ? undefined : input.parentId,
    domain: normalizeDomain(input.domain),
    gradeBands: normalizeList(input.gradeBands),
    adminUserIds: normalizeList(input.adminUserIds),
    teacherSeatLimit: input.teacherSeatLimit,
    studentLimit: input.studentLimit,
    updatedAt: now
  };
  const nextSnapshot = {
    ...snapshot,
    organizationUnits: snapshot.organizationUnits.map((unit) =>
      unit.id === input.id ? organizationUnit : unit
    )
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("organization_unit.updated", "organization_unit", input.id, {
        type: input.type,
        status: input.status
      }),
      ...auditLog
    ],
    organizationUnit
  };
}
