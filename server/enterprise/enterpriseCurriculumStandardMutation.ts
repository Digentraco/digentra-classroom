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
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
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
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const code = normalizeCurriculumStandardCode(input.request.code);

  assertCurriculumStandardCodeAvailable({
    code,
    snapshot: baselineSnapshot
  });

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
      request: input.request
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
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const existing = findCurriculumStandardOrThrow(baselineSnapshot, input.request.id);
  const code = normalizeCurriculumStandardCode(input.request.code);

  input.dependencies.assertTenantScoped(input.actor, existing.tenantId);
  assertCurriculumStandardCodeAvailable({
    code,
    excludingId: input.request.id,
    snapshot: baselineSnapshot
  });

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          curriculumStandards: input.baseSnapshot.curriculumStandards
        }
      : stateToUpdate.snapshot;
    const liveExisting = findCurriculumStandardOrThrow(
      liveSnapshot,
      input.request.id
    );

    input.dependencies.assertTenantScoped(input.actor, liveExisting.tenantId);
    assertCurriculumStandardCodeAvailable({
      code,
      excludingId: input.request.id,
      snapshot: liveSnapshot
    });

    const updated = applyCurriculumStandardUpdate({
      existing: liveExisting,
      request: input.request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        curriculumStandards: liveSnapshot.curriculumStandards.map((standard) =>
          standard.id === input.request.id ? updated : standard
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
