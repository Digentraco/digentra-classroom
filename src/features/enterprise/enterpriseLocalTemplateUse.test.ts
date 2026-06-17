import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalTemplateUse } from "./enterpriseLocalTemplateUse";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T13:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local template use", () => {
  it("records template usage count, actor, timestamp, and audit evidence", () => {
    const originalTemplate = enterpriseSnapshot.templates.find((template) => template.id === "template_001")!;
    const result = runLocalTemplateUse({
      input: {
        id: "template_001",
        useContext: "resource_creation"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.template).toMatchObject({
      id: "template_001",
      usageCount: originalTemplate.usageCount + 1,
      lastUsedAt: now,
      lastUsedByName: enterpriseSnapshot.user.name
    });
    expect(result.snapshot.templates.find((template) => template.id === "template_001")).toEqual(result.template);
    expect(result.auditLog[0]).toMatchObject({
      action: "template.used",
      entityType: "template",
      entityId: "template_001",
      metadata: {
        useContext: "resource_creation",
        visibility: originalTemplate.visibility,
        organizationUnitId: originalTemplate.organizationUnitId || null
      }
    });
  });

  it("rejects missing, archived, and blocked templates", () => {
    expect(() =>
      runLocalTemplateUse({
        input: {
          id: "missing_template",
          useContext: "preview"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const archivedSnapshot = snapshot();
    archivedSnapshot.templates = archivedSnapshot.templates.map((template) =>
      template.id === "template_001"
        ? {
            ...template,
            lifecycleStatus: "archived"
          }
        : template
    );
    expect(() =>
      runLocalTemplateUse({
        input: {
          id: "template_001",
          useContext: "preview"
        },
        snapshot: archivedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template is not available for use.");

    const blockedSnapshot = snapshot();
    blockedSnapshot.templates = blockedSnapshot.templates.map((template) =>
      template.id === "template_001"
        ? {
            ...template,
            governanceStatus: "blocked"
          }
        : template
    );
    expect(() =>
      runLocalTemplateUse({
        input: {
          id: "template_001",
          useContext: "preview"
        },
        snapshot: blockedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template is not available for use.");
  });
});
