import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  ImplementationChecklistItem,
  UpdateImplementationChecklistItemInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateUpdateImplementationChecklistItemInput } from "./enterpriseOperationsValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface ImplementationChecklistMutationActor {
  id: string;
  tenantId: string;
}

export interface ImplementationChecklistItemUpdateWorkflowDependencies<
  Actor extends ImplementationChecklistMutationActor
> {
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
  persistImplementationChecklistUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function findImplementationChecklistItemOrThrow(
  snapshot: EnterpriseSnapshot,
  itemId: string
): ImplementationChecklistItem {
  const item = snapshot.implementationChecklist.find((entry) => entry.id === itemId);

  if (!item) {
    throw new EnterpriseRepositoryError(404, "Implementation checklist item was not found.");
  }

  return item;
}

export function implementationChecklistBlockerNote(input: {
  existingItem: ImplementationChecklistItem;
  request: UpdateImplementationChecklistItemInput;
}): string | undefined {
  if (input.request.status !== "blocked") {
    return undefined;
  }

  return input.request.blockerNote?.trim() || input.existingItem.blockerNote;
}

export function applyImplementationChecklistItemUpdate(input: {
  blockerNote?: string;
  existingItem: ImplementationChecklistItem;
  now: string;
  request: UpdateImplementationChecklistItemInput;
}): ImplementationChecklistItem {
  return {
    ...input.existingItem,
    status: input.request.status,
    blockerNote: input.blockerNote,
    completedAt:
      input.request.status === "completed"
        ? input.existingItem.completedAt ?? input.now
        : undefined,
    updatedAt: input.now
  };
}

export function implementationChecklistItemUpdatedAuditMetadata(input: {
  blockerNote?: string;
  item: ImplementationChecklistItem;
  request: UpdateImplementationChecklistItemInput;
}): Record<string, boolean | null | string> {
  return {
    status: input.request.status,
    category: input.item.category,
    required: input.item.required,
    blockerNote: input.blockerNote || null
  };
}

function shouldUsePostgresAuthoritativeImplementationChecklistPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertImplementationChecklistPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistImplementationChecklistUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeImplementationChecklistPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistImplementationChecklistUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative implementation checklist update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runImplementationChecklistItemUpdateWorkflow<
  Actor extends ImplementationChecklistMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ImplementationChecklistItemUpdateWorkflowDependencies<Actor>;
  request: UpdateImplementationChecklistItemInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateImplementationChecklistItemInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertImplementationChecklistPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistImplementationChecklistUpdateToPostgres:
        input.dependencies.persistImplementationChecklistUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const existingItem = findImplementationChecklistItemOrThrow(
    baselineSnapshot,
    request.id
  );
  input.dependencies.assertTenantScoped(input.actor, existingItem.tenantId);
  const now = input.dependencies.now?.() ?? new Date().toISOString();

  if (usePostgresAuthoritativePersistence) {
    const blockerNote = implementationChecklistBlockerNote({
      existingItem,
      request
    });
    const snapshot = {
      ...baselineSnapshot,
      implementationChecklist: baselineSnapshot.implementationChecklist.map((item) =>
        item.id === request.id
          ? applyImplementationChecklistItemUpdate({
              blockerNote,
              existingItem: item,
              now,
              request
            })
          : item
      )
    };
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "implementation.step.updated",
        "implementation_step",
        request.id,
        implementationChecklistItemUpdatedAuditMetadata({
          blockerNote,
          item: existingItem,
          request
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistImplementationChecklistUpdateToPostgres!({
        auditLog,
        snapshot
      });
    const persistedItem = findImplementationChecklistItemOrThrow(
      persistedSnapshot,
      request.id
    );
    input.dependencies.assertTenantScoped(input.actor, persistedItem.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          implementationChecklist: input.baseSnapshot.implementationChecklist
        }
      : stateToUpdate.snapshot;
    const liveItem = findImplementationChecklistItemOrThrow(
      liveSnapshot,
      request.id
    );
    input.dependencies.assertTenantScoped(input.actor, liveItem.tenantId);
    const blockerNote = implementationChecklistBlockerNote({
      existingItem: liveItem,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        implementationChecklist: liveSnapshot.implementationChecklist.map((item) =>
          item.id === request.id
            ? applyImplementationChecklistItemUpdate({
                blockerNote,
                existingItem: item,
                now,
                request
              })
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "implementation.step.updated",
          "implementation_step",
          request.id,
          implementationChecklistItemUpdatedAuditMetadata({
            blockerNote,
            item: liveItem,
            request
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
