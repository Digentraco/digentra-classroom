import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  TenantExportPolicy,
  UpdateTenantExportPolicyInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";
import { validateUpdateTenantExportPolicyInput } from "./enterpriseTenantSettingsValidation";

export interface TenantExportPolicyMutationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface TenantExportPolicyUpdateWorkflowDependencies<
  Actor extends TenantExportPolicyMutationActor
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
  persistTenantExportPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeTenantExportPolicyPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTenantExportPolicyPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistTenantExportPolicyUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTenantExportPolicyPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant export policy update requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistTenantExportPolicyUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative tenant export policy persistence is required before updating export policy in production."
    );
  }

  return true;
}

function validateTenantExportPolicyMutationActor<
  Actor extends TenantExportPolicyMutationActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise tenant export policy actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertTenantExportPolicySnapshotTenantScoped(input: {
  actor: TenantExportPolicyMutationActor;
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

export function normalizeExportPolicy(
  policy: Partial<TenantExportPolicy> | undefined
): TenantExportPolicy {
  return {
    ...enterpriseSnapshot.exportPolicy,
    ...policy,
    defaultPaperSize: policy?.defaultPaperSize ?? enterpriseSnapshot.exportPolicy.defaultPaperSize,
    defaultPdfTheme: policy?.defaultPdfTheme ?? enterpriseSnapshot.exportPolicy.defaultPdfTheme,
    forceSchoolBranding:
      policy?.forceSchoolBranding ?? enterpriseSnapshot.exportPolicy.forceSchoolBranding,
    allowTeacherPdfThemeOverride:
      policy?.allowTeacherPdfThemeOverride ??
      enterpriseSnapshot.exportPolicy.allowTeacherPdfThemeOverride,
    includeTeacherReviewNote:
      policy?.includeTeacherReviewNote ??
      enterpriseSnapshot.exportPolicy.includeTeacherReviewNote,
    includeFooterNote:
      policy?.includeFooterNote ?? enterpriseSnapshot.exportPolicy.includeFooterNote,
    watermarkLabel: policy?.watermarkLabel?.trim() || undefined,
    updatedAt: policy?.updatedAt ?? enterpriseSnapshot.exportPolicy.updatedAt
  };
}

export function tenantExportPolicyUpdatedAuditMetadata(
  exportPolicy: TenantExportPolicy
): AuditLogEntry["metadata"] {
  return {
    defaultPaperSize: exportPolicy.defaultPaperSize,
    defaultPdfTheme: exportPolicy.defaultPdfTheme,
    forceSchoolBranding: exportPolicy.forceSchoolBranding,
    allowTeacherPdfThemeOverride: exportPolicy.allowTeacherPdfThemeOverride
  };
}

export async function runTenantExportPolicyUpdateWorkflow<
  Actor extends TenantExportPolicyMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TenantExportPolicyUpdateWorkflowDependencies<Actor>;
  request: UpdateTenantExportPolicyInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateTenantExportPolicyInput(input.request);
  const actor = validateTenantExportPolicyMutationActor(input.actor);
  if (input.baseSnapshot) {
    assertTenantExportPolicySnapshotTenantScoped({
      actor,
      label: "Tenant export policy base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertTenantExportPolicyPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistTenantExportPolicyUpdateToPostgres:
        input.dependencies.persistTenantExportPolicyUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertTenantExportPolicySnapshotTenantScoped({
    actor,
    label: "Tenant export policy baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  const exportPolicy = normalizeExportPolicy({
    ...request,
    updatedAt: new Date().toISOString()
  });
  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      exportPolicy
    };
    assertTenantExportPolicySnapshotTenantScoped({
      actor,
      label: "Tenant export policy persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);

    const persistedSnapshot =
      await input.dependencies.persistTenantExportPolicyUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            actor,
            "export.policy.updated",
            "export_policy",
            "tenant-export-policy",
            tenantExportPolicyUpdatedAuditMetadata(exportPolicy)
          )
        ],
        snapshot
      });
    assertTenantExportPolicySnapshotTenantScoped({
      actor,
      label: "Persisted tenant export policy snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          exportPolicy: input.baseSnapshot.exportPolicy,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    assertTenantExportPolicySnapshotTenantScoped({
      actor,
      label: "Tenant export policy live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        exportPolicy
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "export.policy.updated",
          "export_policy",
          "tenant-export-policy",
          tenantExportPolicyUpdatedAuditMetadata(exportPolicy)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
