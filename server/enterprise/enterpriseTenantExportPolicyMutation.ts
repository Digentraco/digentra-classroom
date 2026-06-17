import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  TenantExportPolicy,
  UpdateTenantExportPolicyInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface TenantExportPolicyMutationActor {
  id: string;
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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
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
  const exportPolicy = normalizeExportPolicy({
    ...input.request,
    updatedAt: new Date().toISOString()
  });
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          exportPolicy: input.baseSnapshot.exportPolicy,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    input.dependencies.assertTenantScoped(input.actor, liveSnapshot.tenant.id);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        exportPolicy
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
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
