import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateLibraryItem,
  UseTemplateInput
} from "./types";

export interface RunLocalTemplateUseInput {
  input: UseTemplateInput;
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

export interface RunLocalTemplateUseResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  template: TemplateLibraryItem;
}

export function runLocalTemplateUse({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalTemplateUseInput): RunLocalTemplateUseResult {
  const template = snapshot.templates.find((item) => item.id === input.id);

  if (!template) {
    throw new EnterpriseApiError("Template was not found.");
  }

  if (template.lifecycleStatus === "archived" || template.governanceStatus === "blocked") {
    throw new EnterpriseApiError("Template is not available for use.");
  }

  const nextTemplate: TemplateLibraryItem = {
    ...template,
    usageCount: (template.usageCount ?? 0) + 1,
    lastUsedAt: now,
    lastUsedByName: snapshot.user.name
  };
  const nextSnapshot = {
    ...snapshot,
    templates: snapshot.templates.map((item) => (item.id === input.id ? nextTemplate : item))
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("template.used", "template", input.id, {
        useContext: input.useContext,
        visibility: template.visibility,
        organizationUnitId: template.organizationUnitId || null
      }),
      ...auditLog
    ],
    template: nextTemplate
  };
}
