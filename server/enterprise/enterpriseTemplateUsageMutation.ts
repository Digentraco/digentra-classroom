import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  TemplateLibraryItem,
  UseTemplateInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateUseTemplateInput } from "./enterpriseTemplateValidation";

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
  persistTemplateUsageToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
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

function shouldUsePostgresAuthoritativeTemplateUsagePersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTemplateUsagePersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTemplateUsageToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTemplateUsagePersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTemplateUsageToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative template usage requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runTemplateUsageWorkflow<Actor extends TemplateUsageActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateUsageWorkflowDependencies<Actor>;
  request: UseTemplateInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUseTemplateInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplateUsagePersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistTemplateUsageToPostgres: input.dependencies.persistTemplateUsageToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const template = findTemplateOrThrow(baselineSnapshot, request.id);

  assertTemplateUsableByActor({
    actor: input.actor,
    dependencies: input.dependencies,
    snapshot: baselineSnapshot,
    template
  });

  if (usePostgresAuthoritativePersistence) {
    const now = new Date().toISOString();
    const updatedTemplate = applyTemplateUsage(template, {
      actorName: input.actor.name,
      now
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "template.used",
        "template",
        request.id,
        templateUsedAuditMetadata({
          request,
          template
        })
      )
    ];
    const persistedSnapshot = await input.dependencies.persistTemplateUsageToPostgres!({
      auditLog,
      snapshot: {
        ...baselineSnapshot,
        templates: baselineSnapshot.templates.map((item) =>
          item.id === request.id ? updatedTemplate : item
        )
      }
    });
    const persistedTemplate = persistedSnapshot.templates.find(
      (item) => item.id === request.id
    );

    if (!persistedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template usage was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedTemplate.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          organizationUnits: input.baseSnapshot.organizationUnits,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;
    const liveTemplate = findTemplateOrThrow(liveSnapshot, request.id);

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
          item.id === request.id ? updatedTemplate : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "template.used",
          "template",
          request.id,
          templateUsedAuditMetadata({
            request,
            template: liveTemplate
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
