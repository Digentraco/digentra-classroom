import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  TemplateLibraryItem,
  UseTemplateInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface TemplateUsageActor {
  id: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  tenantId: string;
}

export interface TemplateUsageWorkflowDependencies<Actor extends TemplateUsageActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isTemplateVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    template: TemplateLibraryItem
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function findTemplateOrThrow(
  snapshot: EnterpriseSnapshot,
  templateId: string
): TemplateLibraryItem {
  const template = snapshot.templates.find((item) => item.id === templateId);

  if (!template) {
    throw new EnterpriseRepositoryError(404, "Template was not found.");
  }

  return template;
}

export function assertTemplateAvailableForUse(template: TemplateLibraryItem): void {
  if (template.lifecycleStatus === "archived" || template.governanceStatus === "blocked") {
    throw new EnterpriseRepositoryError(409, "Template is not available for use.");
  }
}

export function assertTemplateUsableByActor<Actor extends TemplateUsageActor>(input: {
  actor: Actor;
  dependencies: Pick<
    TemplateUsageWorkflowDependencies<Actor>,
    "assertTenantScoped" | "isTemplateVisibleToActor"
  >;
  snapshot: EnterpriseSnapshot;
  template: TemplateLibraryItem;
}): void {
  input.dependencies.assertTenantScoped(input.actor, input.template.tenantId);

  if (
    !input.dependencies.isTemplateVisibleToActor(
      input.snapshot,
      input.actor,
      input.template
    )
  ) {
    throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
  }

  assertTemplateAvailableForUse(input.template);
}

export function applyTemplateUsage(template: TemplateLibraryItem, input: {
  actorName: string;
  now: string;
}): TemplateLibraryItem {
  return {
    ...template,
    usageCount: (template.usageCount ?? 0) + 1,
    lastUsedAt: input.now,
    lastUsedByName: input.actorName
  };
}

export function templateUsedAuditMetadata(input: {
  request: UseTemplateInput;
  template: TemplateLibraryItem;
}): AuditLogEntry["metadata"] {
  return {
    useContext: input.request.useContext,
    visibility: input.template.visibility,
    organizationUnitId: input.template.organizationUnitId || null
  };
}

export async function runTemplateUsageWorkflow<Actor extends TemplateUsageActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateUsageWorkflowDependencies<Actor>;
  request: UseTemplateInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const template = findTemplateOrThrow(baselineSnapshot, input.request.id);

  assertTemplateUsableByActor({
    actor: input.actor,
    dependencies: input.dependencies,
    snapshot: baselineSnapshot,
    template
  });

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          organizationUnits: input.baseSnapshot.organizationUnits,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;
    const liveTemplate = findTemplateOrThrow(liveSnapshot, input.request.id);

    assertTemplateUsableByActor({
      actor: input.actor,
      dependencies: input.dependencies,
      snapshot: liveSnapshot,
      template: liveTemplate
    });

    const now = new Date().toISOString();
    const updatedTemplate = applyTemplateUsage(liveTemplate, {
      actorName: input.actor.name,
      now
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        templates: liveSnapshot.templates.map((item) =>
          item.id === input.request.id ? updatedTemplate : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "template.used",
          "template",
          input.request.id,
          templateUsedAuditMetadata({
            request: input.request,
            template: liveTemplate
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
