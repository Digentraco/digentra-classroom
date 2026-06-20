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
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateCreateOrganizationUnitInput,
  validateTenantAdminActor,
  validateUpdateOrganizationUnitInput
} from "./enterpriseTenantAdminValidation";

export interface OrganizationUnitMutationActor {
  id: string;
  name: string;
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
  persistOrganizationUnitMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeOrganizationUnitPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertOrganizationUnitPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistOrganizationUnitMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeOrganizationUnitPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistOrganizationUnitMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative organization unit persistence requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateOrganizationUnitMutationActor<
  Actor extends OrganizationUnitMutationActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise organization unit actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertOrganizationUnitSnapshotTenantScoped(input: {
  actor: OrganizationUnitMutationActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

function assertOrganizationUnitRecordTenantScoped(input: {
  actor: OrganizationUnitMutationActor;
  label: string;
  tenantId: string;
  unit: OrganizationUnit;
}): void {
  if ((input.unit.tenantId ?? input.tenantId) !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

export async function runOrganizationUnitCreationWorkflow<
  Actor extends OrganizationUnitMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: OrganizationUnitMutationWorkflowDependencies<Actor>;
  request: CreateOrganizationUnitInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateOrganizationUnitInput(input.request);
  const actor = validateOrganizationUnitMutationActor(input.actor);
  const now = input.dependencies.now?.() ?? new Date().toISOString();
  const usePostgresAuthoritativePersistence = assertOrganizationUnitPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistOrganizationUnitMutationToPostgres:
      input.dependencies.persistOrganizationUnitMutationToPostgres
  });

  if (input.baseSnapshot) {
    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Organization unit creation base snapshot",
      snapshot: input.baseSnapshot
    });
  }

  if (usePostgresAuthoritativePersistence) {
    const snapshot = input.baseSnapshot!;
    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Organization unit creation baseline snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);
    const organizationUnit = buildOrganizationUnit({
      id: input.dependencies.organizationUnitIdFactory?.() ?? defaultOrganizationUnitId(),
      now,
      request,
      snapshot,
      tenantId: actor.tenantId
    });
    assertOrganizationUnitRecordTenantScoped({
      actor,
      label: "Organization unit creation record",
      tenantId: snapshot.tenant.id,
      unit: organizationUnit
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "organization_unit.created",
        "organization_unit",
        organizationUnit.id,
        organizationUnitCreatedAuditMetadata(organizationUnit)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistOrganizationUnitMutationToPostgres!({
        auditLog,
        snapshot: {
          ...snapshot,
          organizationUnits: [organizationUnit, ...snapshot.organizationUnits]
        }
      });
    const persistedUnit = persistedSnapshot.organizationUnits.find(
      (unit) => unit.id === organizationUnit.id
    );

    if (!persistedUnit) {
      throw new EnterpriseRepositoryError(500, "Organization unit was not persisted.");
    }

    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Persisted organization unit creation snapshot",
      snapshot: persistedSnapshot
    });
    assertOrganizationUnitRecordTenantScoped({
      actor,
      label: "Persisted organization unit creation record",
      tenantId: persistedSnapshot.tenant.id,
      unit: persistedUnit
    });
    input.dependencies.assertTenantScoped(actor, persistedUnit.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Organization unit creation live snapshot",
      snapshot: liveSnapshot
    });
    const organizationUnit = buildOrganizationUnit({
      id: input.dependencies.organizationUnitIdFactory?.() ?? defaultOrganizationUnitId(),
      now,
      request,
      snapshot: liveSnapshot,
      tenantId: actor.tenantId
    });
    assertOrganizationUnitRecordTenantScoped({
      actor,
      label: "Organization unit creation record",
      tenantId: liveSnapshot.tenant.id,
      unit: organizationUnit
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        organizationUnits: [organizationUnit, ...liveSnapshot.organizationUnits]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "organization_unit.created",
          "organization_unit",
          organizationUnit.id,
          organizationUnitCreatedAuditMetadata(organizationUnit)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  assertOrganizationUnitSnapshotTenantScoped({
    actor,
    label: "Organization unit creation final snapshot",
    snapshot: state.snapshot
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
  const request = validateUpdateOrganizationUnitInput(input.request);
  const actor = validateOrganizationUnitMutationActor(input.actor);
  const usePostgresAuthoritativePersistence = assertOrganizationUnitPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistOrganizationUnitMutationToPostgres:
      input.dependencies.persistOrganizationUnitMutationToPostgres
  });

  if (input.baseSnapshot) {
    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Organization unit update base snapshot",
      snapshot: input.baseSnapshot
    });
  }

  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertOrganizationUnitSnapshotTenantScoped({
    actor,
    label: "Organization unit update baseline snapshot",
    snapshot: baselineSnapshot
  });
  const existingUnit = findOrganizationUnitOrThrow(baselineSnapshot, request.id);
  input.dependencies.assertTenantScoped(
    actor,
    existingUnit.tenantId ?? baselineSnapshot.tenant.id
  );
  assertOrganizationUnitRecordTenantScoped({
    actor,
    label: "Organization unit update baseline record",
    tenantId: baselineSnapshot.tenant.id,
    unit: existingUnit
  });
  const unitDetails = normalizeOrganizationUnitInput(
    request,
    baselineSnapshot,
    existingUnit.id
  );

  await input.dependencies.assertOrganizationPlanCapacity(
    baselineSnapshot,
    actor,
    existingUnit.id,
    unitDetails.teacherSeatLimit,
    unitDetails.studentLimit
  );

  if (usePostgresAuthoritativePersistence) {
    assertLiveOrganizationPlanCapacity({
      organizationUnitId: existingUnit.id,
      snapshot: baselineSnapshot,
      studentLimit: unitDetails.studentLimit,
      teacherSeatLimit: unitDetails.teacherSeatLimit
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "organization_unit.updated",
        "organization_unit",
        request.id,
        organizationUnitUpdatedAuditMetadata(unitDetails)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistOrganizationUnitMutationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          organizationUnits: baselineSnapshot.organizationUnits.map((unit) =>
            unit.id === request.id
              ? {
                  ...unit,
                  ...unitDetails
                }
              : unit
          )
        }
      });
    const persistedUnit = findOrganizationUnitOrThrow(persistedSnapshot, request.id);

    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Persisted organization unit update snapshot",
      snapshot: persistedSnapshot
    });
    assertOrganizationUnitRecordTenantScoped({
      actor,
      label: "Persisted organization unit update record",
      tenantId: persistedSnapshot.tenant.id,
      unit: persistedUnit
    });
    input.dependencies.assertTenantScoped(
      actor,
      persistedUnit.tenantId ?? persistedSnapshot.tenant.id
    );

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertOrganizationUnitSnapshotTenantScoped({
      actor,
      label: "Organization unit update live snapshot",
      snapshot: liveSnapshot
    });
    const liveUnit = findOrganizationUnitOrThrow(liveSnapshot, request.id);
    input.dependencies.assertTenantScoped(
      actor,
      liveUnit.tenantId ?? liveSnapshot.tenant.id
    );
    assertOrganizationUnitRecordTenantScoped({
      actor,
      label: "Organization unit update live record",
      tenantId: liveSnapshot.tenant.id,
      unit: liveUnit
    });
    const liveUnitDetails = normalizeOrganizationUnitInput(
      request,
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
          unit.id === request.id
            ? {
                ...unit,
                ...liveUnitDetails
              }
            : unit
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "organization_unit.updated",
          "organization_unit",
          request.id,
          organizationUnitUpdatedAuditMetadata(liveUnitDetails)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  assertOrganizationUnitSnapshotTenantScoped({
    actor,
    label: "Organization unit update final snapshot",
    snapshot: state.snapshot
  });
  assertOrganizationUnitRecordTenantScoped({
    actor,
    label: "Organization unit update final record",
    tenantId: state.snapshot.tenant.id,
    unit: findOrganizationUnitOrThrow(state.snapshot, request.id)
  });

  return state.snapshot;
}
