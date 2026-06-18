import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateSchoolBrandingInput,
  UpdateTenantExportPolicyInput,
  WorkspaceMode
} from "./types";

export interface RunLocalSettingsUpdateInput<TInput> {
  input: TInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSettingsUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalSchoolBrandingUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalSettingsUpdateInput<UpdateSchoolBrandingInput>): RunLocalSettingsUpdateResult {
  const branding = {
    displayName: input.displayName.trim(),
    logoUrl: input.logoUrl?.trim() || undefined,
    primaryColor: input.primaryColor.trim().toLowerCase(),
    secondaryColor: input.secondaryColor?.trim().toLowerCase() || undefined,
    accentColor: input.accentColor?.trim().toLowerCase() || undefined,
    footerNote: input.footerNote.trim()
  };

  return {
    snapshot: {
      ...snapshot,
      branding
    },
    auditLog: [
      createAuditLogEntry("branding.updated", "branding", "school-branding", {
        displayName: branding.displayName,
        primaryColor: branding.primaryColor
      }),
      ...auditLog
    ]
  };
}

export function runLocalExportPolicyUpdate({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalSettingsUpdateInput<UpdateTenantExportPolicyInput>): RunLocalSettingsUpdateResult {
  const exportPolicy = {
    ...input,
    watermarkLabel: input.watermarkLabel?.trim() || undefined,
    updatedAt: now
  };

  return {
    snapshot: {
      ...snapshot,
      exportPolicy
    },
    auditLog: [
      createAuditLogEntry("export.policy.updated", "export_policy", "tenant-export-policy", {
        defaultPaperSize: input.defaultPaperSize,
        defaultPdfTheme: input.defaultPdfTheme
      }),
      ...auditLog
    ]
  };
}

export function runLocalWorkspaceModeUpdate({
  input: mode,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalSettingsUpdateInput<WorkspaceMode>): RunLocalSettingsUpdateResult {
  const nextSnapshot = {
    ...snapshot,
    user: {
      ...snapshot.user,
      mode
    }
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("workspace.mode.updated", "workspace", nextSnapshot.user.id, {
        mode,
        previousMode: snapshot.user.mode,
        toMode: mode,
        tenantId: snapshot.tenant.id,
        tenantName: snapshot.tenant.name
      }),
      ...auditLog
    ]
  };
}
