import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateLibraryItem,
  UpdateTemplateGovernanceInput
} from "./types";

export interface RunLocalTemplateGovernanceUpdateInput {
  input: UpdateTemplateGovernanceInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalTemplateGovernanceUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  template: TemplateLibraryItem;
}

function localOrganizationUnitName(snapshot: EnterpriseSnapshot, organizationUnitId?: string) {
  return organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}

export function runLocalTemplateGovernanceUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalTemplateGovernanceUpdateInput): RunLocalTemplateGovernanceUpdateResult {
  const template = snapshot.templates.find((item) => item.id === input.id);

  if (!template) {
    throw new EnterpriseApiError("Template was not found.");
  }

  const organizationUnitId = input.organizationUnitId ?? template.organizationUnitId;
  const governanceNote = input.governanceNote?.trim();
  const nextTemplate: TemplateLibraryItem = {
    ...template,
    visibility: input.visibility ?? template.visibility,
    lifecycleStatus: input.lifecycleStatus ?? template.lifecycleStatus,
    governanceStatus: input.governanceStatus ?? template.governanceStatus,
    organizationUnitId,
    organizationUnitName: localOrganizationUnitName(snapshot, organizationUnitId),
    governanceNote: governanceNote || template.governanceNote,
    tags: input.tags ?? template.tags,
    reviewDueAt: input.reviewDueAt ?? template.reviewDueAt,
    version:
      input.lifecycleStatus || input.governanceStatus || input.visibility
        ? template.version + 1
        : template.version,
    provenanceSummary:
      governanceNote || template.provenanceSummary || `Governance updated by ${snapshot.user.name}.`
  };
  const nextSnapshot = {
    ...snapshot,
    templates: snapshot.templates.map((item) => (item.id === input.id ? nextTemplate : item))
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("template.governance.updated", "template", input.id, {
        visibility: nextTemplate.visibility,
        lifecycleStatus: nextTemplate.lifecycleStatus,
        governanceStatus: nextTemplate.governanceStatus,
        organizationUnitId: organizationUnitId || null,
        version: nextTemplate.version
      }),
      ...auditLog
    ],
    template: nextTemplate
  };
}
