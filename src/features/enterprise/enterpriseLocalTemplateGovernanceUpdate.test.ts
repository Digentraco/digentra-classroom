import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalTemplateGovernanceUpdate } from "./enterpriseLocalTemplateGovernanceUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T03:00:00.000Z";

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

describe("enterprise local template governance update", () => {
  it("updates governance fields, bumps versioned changes, and records audit evidence", () => {
    const result = runLocalTemplateGovernanceUpdate({
      input: {
        id: "template_001",
        visibility: "district",
        lifecycleStatus: "needs_review",
        governanceStatus: "needs_review",
        organizationUnitId: "org_school_northview_middle",
        governanceNote: "  Review before district-wide publishing.  ",
        tags: ["science", "grade-4", "review"],
        reviewDueAt: "2026-06-30T00:00:00.000Z"
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });
    const originalTemplate = enterpriseSnapshot.templates.find((item) => item.id === "template_001")!;

    expect(result.template).toMatchObject({
      id: "template_001",
      visibility: "district",
      lifecycleStatus: "needs_review",
      governanceStatus: "needs_review",
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      governanceNote: "Review before district-wide publishing.",
      tags: ["science", "grade-4", "review"],
      reviewDueAt: "2026-06-30T00:00:00.000Z",
      version: originalTemplate.version + 1,
      provenanceSummary: "Review before district-wide publishing."
    });
    expect(result.snapshot.templates.find((item) => item.id === "template_001")).toEqual(result.template);
    expect(result.auditLog[0]).toMatchObject({
      action: "template.governance.updated",
      entityType: "template",
      entityId: "template_001",
      metadata: {
        visibility: "district",
        lifecycleStatus: "needs_review",
        governanceStatus: "needs_review",
        organizationUnitId: "org_school_northview_middle",
        version: originalTemplate.version + 1
      }
    });
  });

  it("preserves version when only non-versioned governance details change", () => {
    const baseSnapshot = snapshot();
    const originalTemplate = baseSnapshot.templates.find((item) => item.id === "template_001")!;
    const result = runLocalTemplateGovernanceUpdate({
      input: {
        id: "template_001",
        tags: ["science", "low-ink"],
        reviewDueAt: "2026-07-15T00:00:00.000Z"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.template).toMatchObject({
      tags: ["science", "low-ink"],
      reviewDueAt: "2026-07-15T00:00:00.000Z",
      version: originalTemplate.version
    });
    expect(result.auditLog[0].metadata).toMatchObject({
      version: originalTemplate.version
    });
  });

  it("rejects missing templates", () => {
    expect(() =>
      runLocalTemplateGovernanceUpdate({
        input: {
          id: "missing_template",
          governanceStatus: "blocked"
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
