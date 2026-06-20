import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  CreateCurriculumStandardInput,
  CurriculumStandard,
  EnterpriseSnapshot,
  UpdateCurriculumStandardInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateCreateCurriculumStandardInput,
  validateUpdateCurriculumStandardInput
} from "./enterpriseOperationsValidation";

export interface CurriculumStandardMutationActor {
  id: string;
  tenantId: string;
}

export interface CurriculumStandardMutationWorkflowDependencies<
  Actor extends CurriculumStandardMutationActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  curriculumStandardIdFactory?: () => string;
  loadState: () => Promise<EnterpriseStateFile>;
  persistCurriculumStandardMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeCurriculumStandardPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertCurriculumStandardPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "create" | "update";
  persistCurriculumStandardMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeCurriculumStandardPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative curriculum standard ${input.operation} requires a PostgreSQL-backed base snapshot.`
    );
  }

  if (!input.persistCurriculumStandardMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative curriculum standard persistence is required before curriculum standard ${input.operation} in production.`
    );
  }

  return true;
}

function defaultCurriculumStandardId(): string {
  return `std_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function normalizeCurriculumStandardCode(code: string): string {
  return code.trim().toUpperCase();
}

function findCurriculumStandardOrThrow(
  snapshot: EnterpriseSnapshot,
  standardId: string
): CurriculumStandard {
  const standard = snapshot.curriculumStandards.find((item) => item.id === standardId);

  if (!standard) {
    throw new EnterpriseRepositoryError(404, "Curriculum standard was not found.");
  }

  return standard;
}

function assertCurriculumStandardCodeAvailable(input: {
  code: string;
  excludingId?: string;
  snapshot: EnterpriseSnapshot;
}): void {
  const duplicateCode = input.snapshot.curriculumStandards.some(
    (standard) =>
      standard.id !== input.excludingId &&
      standard.code.toUpperCase() === input.code
  );

  if (duplicateCode) {
    throw new EnterpriseRepositoryError(409, "Curriculum standard code already exists.");
  }
}

export function buildCurriculumStandard(input: {
  actorTenantId: string;
  id: string;
  request: CreateCurriculumStandardInput;
}): CurriculumStandard {
  return {
    id: input.id,
    tenantId: input.actorTenantId,
    code: normalizeCurriculumStandardCode(input.request.code),
    subject: input.request.subject,
    gradeBand: input.request.gradeBand.trim(),
    strand: input.request.strand?.trim() || undefined,
    description: input.request.description.trim()
  };
}

export function applyCurriculumStandardUpdate(input: {
  existing: CurriculumStandard;
  request: UpdateCurriculumStandardInput;
}): CurriculumStandard {
  return {
    ...input.existing,
    code: normalizeCurriculumStandardCode(input.request.code),
    subject: input.request.subject,
    gradeBand: input.request.gradeBand.trim(),
    strand: input.request.strand?.trim() || undefined,
    description: input.request.description.trim()
  };
}

export function curriculumStandardAuditMetadata(
  standard: CurriculumStandard
): Record<string, string> {
  return {
    code: standard.code,
    subject: standard.subject,
    gradeBand: standard.gradeBand
  };
}

export async function runCurriculumStandardCreationWorkflow<
  Actor extends CurriculumStandardMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CurriculumStandardMutationWorkflowDependencies<Actor>;
  request: CreateCurriculumStandardInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateCreateCurriculumStandardInput(input.request);
  if (input.baseSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertCurriculumStandardPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "create",
      persistCurriculumStandardMutationToPostgres:
        input.dependencies.persistCurriculumStandardMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  const code = normalizeCurriculumStandardCode(request.code);

  assertCurriculumStandardCodeAvailable({
    code,
    snapshot: baselineSnapshot
  });

  if (usePostgresAuthoritativePersistence) {
    const standard = buildCurriculumStandard({
      actorTenantId: input.actor.tenantId,
      id:
        input.dependencies.curriculumStandardIdFactory?.() ??
        defaultCurriculumStandardId(),
      request
    });
    const snapshot = {
      ...baselineSnapshot,
      curriculumStandards: [standard, ...baselineSnapshot.curriculumStandards]
    };
    input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistCurriculumStandardMutationToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "curriculum.standard.created",
            "curriculum_standard",
            standard.id,
            curriculumStandardAuditMetadata(standard)
          )
        ],
        snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          curriculumStandards: input.baseSnapshot.curriculumStandards
        }
      : stateToUpdate.snapshot;

    assertCurriculumStandardCodeAvailable({
      code,
      snapshot: liveSnapshot
    });

    const standard = buildCurriculumStandard({
      actorTenantId: input.actor.tenantId,
      id:
        input.dependencies.curriculumStandardIdFactory?.() ??
        defaultCurriculumStandardId(),
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        curriculumStandards: [standard, ...liveSnapshot.curriculumStandards]
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "curriculum.standard.created",
          "curriculum_standard",
          standard.id,
          curriculumStandardAuditMetadata(standard)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runCurriculumStandardUpdateWorkflow<
  Actor extends CurriculumStandardMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: CurriculumStandardMutationWorkflowDependencies<Actor>;
  request: UpdateCurriculumStandardInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateCurriculumStandardInput(input.request);
  if (input.baseSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertCurriculumStandardPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "update",
      persistCurriculumStandardMutationToPostgres:
        input.dependencies.persistCurriculumStandardMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);
  const existing = findCurriculumStandardOrThrow(baselineSnapshot, request.id);
  const code = normalizeCurriculumStandardCode(request.code);

  input.dependencies.assertTenantScoped(input.actor, existing.tenantId);
  assertCurriculumStandardCodeAvailable({
    code,
    excludingId: request.id,
    snapshot: baselineSnapshot
  });

  if (usePostgresAuthoritativePersistence) {
    const updated = applyCurriculumStandardUpdate({
      existing,
      request
    });
    const snapshot = {
      ...baselineSnapshot,
      curriculumStandards: baselineSnapshot.curriculumStandards.map((standard) =>
        standard.id === request.id ? updated : standard
      )
    };
    input.dependencies.assertTenantScoped(input.actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistCurriculumStandardMutationToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "curriculum.standard.updated",
            "curriculum_standard",
            updated.id,
            curriculumStandardAuditMetadata(updated)
          )
        ],
        snapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          curriculumStandards: input.baseSnapshot.curriculumStandards
        }
      : stateToUpdate.snapshot;
    const liveExisting = findCurriculumStandardOrThrow(
      liveSnapshot,
      request.id
    );

    input.dependencies.assertTenantScoped(input.actor, liveExisting.tenantId);
    assertCurriculumStandardCodeAvailable({
      code,
      excludingId: request.id,
      snapshot: liveSnapshot
    });

    const updated = applyCurriculumStandardUpdate({
      existing: liveExisting,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        curriculumStandards: liveSnapshot.curriculumStandards.map((standard) =>
          standard.id === request.id ? updated : standard
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "curriculum.standard.updated",
          "curriculum_standard",
          updated.id,
          curriculumStandardAuditMetadata(updated)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
