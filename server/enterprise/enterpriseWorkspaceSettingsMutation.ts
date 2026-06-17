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
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface WorkspaceSettingsMutationActor {
  id: string;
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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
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

export function workspaceModeUpdatedAuditMetadata(
  mode: WorkspaceMode
): AuditLogEntry["metadata"] {
  return { mode };
}

export async function runWorkspaceModeUpdateWorkflow<
  Actor extends WorkspaceSettingsMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: WorkspaceSettingsWorkflowDependencies<Actor>;
  mode: WorkspaceMode;
}): Promise<EnterpriseSnapshot> {
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        user: {
          ...liveSnapshot.user,
          mode: input.mode
        }
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "workspace.mode.updated",
          "workspace",
          input.actor.id,
          workspaceModeUpdatedAuditMetadata(input.mode)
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
  const branding = normalizeBranding(input.request);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          branding: input.baseSnapshot.branding,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        branding
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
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
