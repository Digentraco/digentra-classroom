import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateOrganizationUnitInput,
  EnterpriseSnapshot,
  OrganizationUnit,
  UpdateOrganizationUnitInput
} from "../../src/features/enterprise/types";
import { organizationPlanCapacityViolation } from "./enterpriseCapacityLimits";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeOrganizationUnitInput } from "./enterpriseOrganizationUnitInput";
import { computePlanUsage } from "./enterprisePlanUsage";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface OrganizationUnitMutationActor {
  id: string;
  tenantId: string;
}

export interface OrganizationUnitMutationWorkflowDependencies<
  Actor extends OrganizationUnitMutationActor
> {
  assertOrganizationPlanCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    organizationUnitId: string,
    teacherSeatLimit: number,
    studentLimit: number
  ) => Promise<void>;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  organizationUnitIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function defaultOrganizationUnitId(): string {
  return `org_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function findOrganizationUnitOrThrow(
  snapshot: EnterpriseSnapshot,
  organizationUnitId: string
): OrganizationUnit {
  const organizationUnit = snapshot.organizationUnits.find(
    (unit) => unit.id === organizationUnitId
  );

  if (!organizationUnit) {
    throw new EnterpriseRepositoryError(404, "Organization unit was not found.");
  }

  return organizationUnit;
}

function assertLiveOrganizationPlanCapacity(input: {
  organizationUnitId: string;
  snapshot: EnterpriseSnapshot;
  studentLimit: number;
  teacherSeatLimit: number;
}): void {
  const usage = computePlanUsage(input.snapshot);
  const violation = organizationPlanCapacityViolation({
    usage,
    organizationUnitId: input.organizationUnitId,
    teacherSeatLimit: input.teacherSeatLimit,
    studentLimit: input.studentLimit
  });

  if (violation) {
    throw new EnterpriseRepositoryError(409, violation.message);
  }
}

export function buildOrganizationUnit(input: {
  id: string;
  now: string;
  request: CreateOrganizationUnitInput;
  snapshot: EnterpriseSnapshot;
  tenantId: string;
}): OrganizationUnit {
  return {
    id: input.id,
    tenantId: input.tenantId,
    ...normalizeOrganizationUnitInput(input.request, input.snapshot),
    createdAt: input.now,
    updatedAt: input.now
  };
}

export function organizationUnitCreatedAuditMetadata(
  organizationUnit: OrganizationUnit
): Record<string, null | number | string> {
  return {
    type: organizationUnit.type,
    parentId: organizationUnit.parentId || null,
    teacherSeatLimit: organizationUnit.teacherSeatLimit,
    studentLimit: organizationUnit.studentLimit
  };
}

export function organizationUnitUpdatedAuditMetadata(
  organizationUnit: Omit<OrganizationUnit, "id" | "createdAt">
): Record<string, null | string> {
  return {
    type: organizationUnit.type,
    status: organizationUnit.status,
    parentId: organizationUnit.parentId || null
  };
}

export async function runOrganizationUnitCreationWorkflow<
  Actor extends OrganizationUnitMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: OrganizationUnitMutationWorkflowDependencies<Actor>;
  request: CreateOrganizationUnitInput;
}): Promise<EnterpriseSnapshot> {
  const now = input.dependencies.now?.() ?? new Date().toISOString();

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const organizationUnit = buildOrganizationUnit({
      id: input.dependencies.organizationUnitIdFactory?.() ?? defaultOrganizationUnitId(),
      now,
      request: input.request,
      snapshot: liveSnapshot,
      tenantId: input.actor.tenantId
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        organizationUnits: [organizationUnit, ...liveSnapshot.organizationUnits]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "organization_unit.created",
          "organization_unit",
          organizationUnit.id,
          organizationUnitCreatedAuditMetadata(organizationUnit)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runOrganizationUnitUpdateWorkflow<
  Actor extends OrganizationUnitMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: OrganizationUnitMutationWorkflowDependencies<Actor>;
  request: UpdateOrganizationUnitInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const existingUnit = findOrganizationUnitOrThrow(baselineSnapshot, input.request.id);
  input.dependencies.assertTenantScoped(input.actor, existingUnit.tenantId);
  const unitDetails = normalizeOrganizationUnitInput(
    input.request,
    baselineSnapshot,
    existingUnit.id
  );

  await input.dependencies.assertOrganizationPlanCapacity(
    baselineSnapshot,
    input.actor,
    existingUnit.id,
    unitDetails.teacherSeatLimit,
    unitDetails.studentLimit
  );

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const liveUnit = findOrganizationUnitOrThrow(liveSnapshot, input.request.id);
    input.dependencies.assertTenantScoped(input.actor, liveUnit.tenantId);
    const liveUnitDetails = normalizeOrganizationUnitInput(
      input.request,
      liveSnapshot,
      liveUnit.id
    );
    assertLiveOrganizationPlanCapacity({
      organizationUnitId: liveUnit.id,
      snapshot: liveSnapshot,
      studentLimit: liveUnitDetails.studentLimit,
      teacherSeatLimit: liveUnitDetails.teacherSeatLimit
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        organizationUnits: liveSnapshot.organizationUnits.map((unit) =>
          unit.id === input.request.id
            ? {
                ...unit,
                ...liveUnitDetails
              }
            : unit
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "organization_unit.updated",
          "organization_unit",
          input.request.id,
          organizationUnitUpdatedAuditMetadata(liveUnitDetails)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
