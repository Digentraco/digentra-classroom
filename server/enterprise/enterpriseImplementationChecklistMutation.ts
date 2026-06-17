import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  ImplementationChecklistItem,
  UpdateImplementationChecklistItemInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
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

export async function runImplementationChecklistItemUpdateWorkflow<
  Actor extends ImplementationChecklistMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ImplementationChecklistItemUpdateWorkflowDependencies<Actor>;
  request: UpdateImplementationChecklistItemInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const existingItem = findImplementationChecklistItemOrThrow(
    baselineSnapshot,
    input.request.id
  );
  input.dependencies.assertTenantScoped(input.actor, existingItem.tenantId);
  const now = input.dependencies.now?.() ?? new Date().toISOString();

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          implementationChecklist: input.baseSnapshot.implementationChecklist
        }
      : stateToUpdate.snapshot;
    const liveItem = findImplementationChecklistItemOrThrow(
      liveSnapshot,
      input.request.id
    );
    input.dependencies.assertTenantScoped(input.actor, liveItem.tenantId);
    const blockerNote = implementationChecklistBlockerNote({
      existingItem: liveItem,
      request: input.request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        implementationChecklist: liveSnapshot.implementationChecklist.map((item) =>
          item.id === input.request.id
            ? applyImplementationChecklistItemUpdate({
                blockerNote,
                existingItem: item,
                now,
                request: input.request
              })
            : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "implementation.step.updated",
          "implementation_step",
          input.request.id,
          implementationChecklistItemUpdatedAuditMetadata({
            blockerNote,
            item: liveItem,
            request: input.request
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
