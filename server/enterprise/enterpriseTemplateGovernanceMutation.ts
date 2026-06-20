import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  TemplateLibraryItem,
  UpdateTemplateGovernanceInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateUpdateTemplateGovernanceInput } from "./enterpriseTemplateValidation";

export interface TemplateGovernanceActor {
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
}

export interface TemplateGovernanceWorkflowActor extends TemplateGovernanceActor {
  id: string;
  tenantId: string;
}

export interface TemplateGovernanceDependencies<Actor extends TemplateGovernanceActor> {
  isTenantWideTemplateRole: (actor: Actor) => boolean;
  organizationUnitNameFor: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  resolveScopedOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    organizationUnitId?: string
  ) => string | undefined;
}

export interface TemplateGovernanceWorkflowDependencies<
  Actor extends TemplateGovernanceWorkflowActor
> extends TemplateGovernanceDependencies<Actor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTemplateGovernanceUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface TemplateGovernanceUpdatePlan {
  auditMetadata: Record<string, null | number | string>;
  template: TemplateLibraryItem;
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

export function assertTemplateGovernancePromotionAllowed<Actor extends TemplateGovernanceActor>(
  input: {
    actor: Actor;
    dependencies: Pick<TemplateGovernanceDependencies<Actor>, "isTenantWideTemplateRole">;
    request: UpdateTemplateGovernanceInput;
  }
): void {
  if (input.request.visibility !== "district" || input.dependencies.isTenantWideTemplateRole(input.actor)) {
    return;
  }

  throw new EnterpriseRepositoryError(
    403,
    "Only tenant or curriculum leaders can promote district-wide templates."
  );
}

export function buildTemplateGovernanceUpdatePlan<Actor extends TemplateGovernanceActor>(
  input: {
    actor: Actor;
    dependencies: TemplateGovernanceDependencies<Actor>;
    now: string;
    request: UpdateTemplateGovernanceInput;
    snapshot: EnterpriseSnapshot;
    template: TemplateLibraryItem;
  }
): TemplateGovernanceUpdatePlan {
  assertTemplateGovernancePromotionAllowed({
    actor: input.actor,
    dependencies: input.dependencies,
    request: input.request
  });

  const organizationUnitId =
    input.request.organizationUnitId !== undefined || input.request.visibility
      ? input.request.visibility === "district"
        ? input.dependencies.resolveOrganizationUnitId(
            input.snapshot,
            input.request.organizationUnitId
          )
        : input.dependencies.resolveScopedOrganizationUnitId(
            input.snapshot,
            input.actor,
            input.request.organizationUnitId ?? input.template.organizationUnitId
          )
      : input.template.organizationUnitId;
  const organizationUnitName = input.dependencies.organizationUnitNameFor(
    input.snapshot,
    organizationUnitId
  );
  const nextVisibility = input.request.visibility ?? input.template.visibility;
  const template: TemplateLibraryItem = {
    ...input.template,
    visibility: nextVisibility,
    lifecycleStatus: input.request.lifecycleStatus ?? input.template.lifecycleStatus,
    governanceStatus: input.request.governanceStatus ?? input.template.governanceStatus,
    organizationUnitId,
    organizationUnitName,
    governanceNote: input.request.governanceNote?.trim() || input.template.governanceNote,
    tags: input.request.tags?.map((tag) => tag.trim()).filter(Boolean) ?? input.template.tags,
    reviewDueAt: input.request.reviewDueAt ?? input.template.reviewDueAt,
    version:
      input.request.lifecycleStatus || input.request.governanceStatus || input.request.visibility
        ? input.template.version + 1
        : input.template.version,
    provenanceSummary:
      input.request.governanceNote?.trim() ||
      input.template.provenanceSummary ||
      `Governance updated by ${input.actor.name}.`
  };

  return {
    auditMetadata: {
      visibility: nextVisibility,
      lifecycleStatus: input.request.lifecycleStatus || input.template.lifecycleStatus,
      governanceStatus: input.request.governanceStatus || input.template.governanceStatus,
      organizationUnitId: organizationUnitId || null,
      version: input.template.version + 1,
      updatedAt: input.now
    },
    template
  };
}

export function applyTemplateGovernanceStatePatch(input: {
  auditEntry: AuditLogEntry;
  plan: TemplateGovernanceUpdatePlan;
  request: UpdateTemplateGovernanceInput;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      templates: input.state.snapshot.templates.map((template) =>
        template.id === input.request.id ? input.plan.template : template
      )
    },
    auditLog: [input.auditEntry, ...input.state.auditLog]
  };
}

function shouldUsePostgresAuthoritativeTemplateGovernancePersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTemplateGovernancePersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTemplateGovernanceUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTemplateGovernancePersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTemplateGovernanceUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative template governance update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runTemplateGovernanceUpdateWorkflow<
  Actor extends TemplateGovernanceWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateGovernanceWorkflowDependencies<Actor>;
  request: UpdateTemplateGovernanceInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateTemplateGovernanceInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplateGovernancePersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistTemplateGovernanceUpdateToPostgres:
      input.dependencies.persistTemplateGovernanceUpdateToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const template = findTemplateOrThrow(baselineSnapshot, request.id);

  input.dependencies.assertTenantScoped(input.actor, template.tenantId);
  const baselinePlan = buildTemplateGovernanceUpdatePlan({
    actor: input.actor,
    dependencies: input.dependencies,
    now: new Date().toISOString(),
    request,
    snapshot: baselineSnapshot,
    template
  });

  if (usePostgresAuthoritativePersistence) {
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "template.governance.updated",
      "template",
      request.id,
      baselinePlan.auditMetadata
    );
    const patchedState = applyTemplateGovernanceStatePatch({
      auditEntry,
      plan: baselinePlan,
      request,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: baselineSnapshot,
        updatedAt: new Date().toISOString()
      }
    });
    const persistedSnapshot =
      await input.dependencies.persistTemplateGovernanceUpdateToPostgres!({
        auditLog: [auditEntry],
        snapshot: patchedState.snapshot
      });
    const persistedTemplate = persistedSnapshot.templates.find(
      (item) => item.id === request.id
    );

    if (!persistedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template governance update was not persisted.");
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

    input.dependencies.assertTenantScoped(input.actor, liveTemplate.tenantId);

    const plan = buildTemplateGovernanceUpdatePlan({
      actor: input.actor,
      dependencies: input.dependencies,
      now: new Date().toISOString(),
      request,
      snapshot: liveSnapshot,
      template: liveTemplate
    });

    return applyTemplateGovernanceStatePatch({
      auditEntry: input.dependencies.createAuditLogEntry(
        input.actor,
        "template.governance.updated",
        "template",
        request.id,
        plan.auditMetadata
      ),
      plan,
      request,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  return state.snapshot;
}
