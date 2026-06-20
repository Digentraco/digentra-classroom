import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  SchoolBranding,
  UpdateSchoolBrandingInput,
  WorkspaceMode
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateUpdateSchoolBrandingInput,
  validateWorkspaceModeInput
} from "./enterpriseTenantSettingsValidation";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

export interface WorkspaceSettingsMutationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface WorkspaceSettingsWorkflowDependencies<
  Actor extends WorkspaceSettingsMutationActor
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
  persistSchoolBrandingUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  persistWorkspaceModeUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeWorkspaceModePersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeSchoolBrandingPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertWorkspaceModePersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistWorkspaceModeUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeWorkspaceModePersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative workspace mode update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistWorkspaceModeUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative workspace mode persistence is required before updating workspace mode in production."
    );
  }

  return true;
}

function assertSchoolBrandingPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistSchoolBrandingUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeSchoolBrandingPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative school branding update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistSchoolBrandingUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative school branding persistence is required before updating school branding in production."
    );
  }

  return true;
}

function validateWorkspaceSettingsActor<Actor extends WorkspaceSettingsMutationActor>(
  actor: Actor
): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise workspace settings actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertWorkspaceSettingsSnapshotTenantScoped(input: {
  actor: WorkspaceSettingsMutationActor;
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

export function normalizeHexColor(value: string | undefined, fallback: string): string {
  const color = value?.trim();

  if (!color) {
    return fallback;
  }

  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    throw new EnterpriseRepositoryError(400, "Brand colors must use #RRGGBB hex format.");
  }

  return color.toLowerCase();
}

export function normalizeBranding(
  branding: Partial<SchoolBranding> | undefined
): SchoolBranding {
  return {
    ...enterpriseSnapshot.branding,
    ...branding,
    displayName:
      branding?.displayName?.trim() || enterpriseSnapshot.branding.displayName,
    logoUrl: branding?.logoUrl?.trim() || undefined,
    primaryColor: normalizeHexColor(
      branding?.primaryColor,
      enterpriseSnapshot.branding.primaryColor
    ),
    secondaryColor: normalizeHexColor(
      branding?.secondaryColor,
      enterpriseSnapshot.branding.secondaryColor || enterpriseSnapshot.branding.primaryColor
    ),
    accentColor: normalizeHexColor(
      branding?.accentColor,
      enterpriseSnapshot.branding.accentColor || enterpriseSnapshot.branding.primaryColor
    ),
    footerNote: branding?.footerNote?.trim() || enterpriseSnapshot.branding.footerNote
  };
}

export function brandingUpdatedAuditMetadata(
  branding: SchoolBranding
): AuditLogEntry["metadata"] {
  return {
    displayName: branding.displayName,
    primaryColor: branding.primaryColor,
    logoUrl: branding.logoUrl || null
  };
}

export function workspaceModeUpdatedAuditMetadata(input: {
  mode: WorkspaceMode;
  previousMode?: WorkspaceMode;
  tenantId?: string;
  tenantName?: string;
}): AuditLogEntry["metadata"] {
  return {
    mode: input.mode,
    previousMode: input.previousMode ?? null,
    toMode: input.mode,
    tenantId: input.tenantId ?? null,
    tenantName: input.tenantName ?? null
  };
}

export async function runWorkspaceModeUpdateWorkflow<
  Actor extends WorkspaceSettingsMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: WorkspaceSettingsWorkflowDependencies<Actor>;
  mode: WorkspaceMode;
}): Promise<EnterpriseSnapshot> {
  const mode = validateWorkspaceModeInput(input.mode);
  const actor = validateWorkspaceSettingsActor(input.actor);
  if (input.baseSnapshot) {
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "Workspace mode base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertWorkspaceModePersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistWorkspaceModeUpdateToPostgres:
        input.dependencies.persistWorkspaceModeUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertWorkspaceSettingsSnapshotTenantScoped({
    actor,
    label: "Workspace mode baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      user: {
        ...baselineSnapshot.user,
        mode
      }
    };
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "Workspace mode persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistWorkspaceModeUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "workspace.mode.updated",
            "workspace",
            actor.id,
            workspaceModeUpdatedAuditMetadata({
              mode,
              previousMode: baselineSnapshot.user.mode,
              tenantId: baselineSnapshot.tenant.id,
              tenantName: baselineSnapshot.tenant.name
            })
          )
        ],
        snapshot
      });
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "Persisted workspace mode snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "Workspace mode live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        user: {
          ...liveSnapshot.user,
          mode
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "workspace.mode.updated",
          "workspace",
          actor.id,
          workspaceModeUpdatedAuditMetadata({
            mode,
            previousMode: liveSnapshot.user.mode,
            tenantId: liveSnapshot.tenant.id,
            tenantName: liveSnapshot.tenant.name
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runSchoolBrandingUpdateWorkflow<
  Actor extends WorkspaceSettingsMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: WorkspaceSettingsWorkflowDependencies<Actor>;
  request: UpdateSchoolBrandingInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateSchoolBrandingInput(input.request);
  const actor = validateWorkspaceSettingsActor(input.actor);
  if (input.baseSnapshot) {
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "School branding base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertSchoolBrandingPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistSchoolBrandingUpdateToPostgres:
        input.dependencies.persistSchoolBrandingUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertWorkspaceSettingsSnapshotTenantScoped({
    actor,
    label: "School branding baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  const branding = normalizeBranding(request);
  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      branding
    };
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "School branding persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistSchoolBrandingUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "branding.updated",
            "branding",
            "school-branding",
            brandingUpdatedAuditMetadata(branding)
          )
        ],
        snapshot
      });
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "Persisted school branding snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          branding: input.baseSnapshot.branding,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    assertWorkspaceSettingsSnapshotTenantScoped({
      actor,
      label: "School branding live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        branding
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "branding.updated",
          "branding",
          "school-branding",
          brandingUpdatedAuditMetadata(branding)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
