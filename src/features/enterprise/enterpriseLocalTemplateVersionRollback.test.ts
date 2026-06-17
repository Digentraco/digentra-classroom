import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalTemplateVersionRollback } from "./enterpriseLocalTemplateVersionRollback";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T12:30:00.000Z";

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

describe("enterprise local template version rollback", () => {
  it("restores a previous template version while preserving current version history and lineage", () => {
    const result = runLocalTemplateVersionRollback({
      input: {
        id: "template_001",
        versionId: "tmplver_water_cycle_v0",
        rollbackNote: "Restore the simpler draft for district reteach week."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const template = result.snapshot.templates.find((item) => item.id === "template_001");

    expect(result.template).toBe(template);
    expect(template).toMatchObject({
      title: "Water Cycle Worksheet Draft",
      version: 2,
      currentVersionId: "template_001_v2",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      approved: true,
      tags: ["worksheet", "science", "water cycle"],
      governanceNote: "Restore the simpler draft for district reteach week.",
      changeSummary: "Restore the simpler draft for district reteach week.",
      versionCreatedAt: now,
      versionCreatedById: enterpriseSnapshot.user.id,
      versionCreatedByName: enterpriseSnapshot.user.name,
      rollbackOfVersionId: "tmplver_water_cycle_v0"
    });
    expect(template?.rubric?.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(template?.standardIds).toEqual([
      "std_sci_4_earth_01",
      "std_sci_4_vocab_02",
      "std_ela_4_write_01"
    ]);
    expect(template?.versionHistory?.map((version) => version.version)).toEqual([1, 0]);
    expect(template?.versionHistory?.[0]).toMatchObject({
      id: "tmplver_water_cycle_v1",
      version: 1,
      title: "The Water Cycle Worksheet Template",
      changeSummary: "Rubric-ready template metadata approved for assignment pipeline.",
      createdAt: now,
      createdById: enterpriseSnapshot.user.id,
      createdByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "template.version.rollback",
      entityType: "template",
      entityId: "template_001",
      metadata: {
        fromVersion: 1,
        toVersion: 2,
        rollbackTargetVersion: 0,
        rollbackTargetVersionId: "tmplver_water_cycle_v0",
        previousVersionId: "tmplver_water_cycle_v1"
      }
    });
    expect(result.lineage.template.id).toBe("template_001");
    expect(result.lineage.versions.map((version) => version.version)).toEqual([2, 1, 0]);
    expect(result.lineage.versions[0]).toMatchObject({
      version: 2,
      rollbackOfVersionId: "tmplver_water_cycle_v0"
    });
  });

  it("uses default rollback copy when no note is provided", () => {
    const result = runLocalTemplateVersionRollback({
      input: {
        id: "template_001",
        versionId: "tmplver_water_cycle_v0"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.template).toMatchObject({
      governanceNote: "Rolled back to version 0.",
      changeSummary: "Rollback restored version 0.",
      rollbackOfVersionId: "tmplver_water_cycle_v0"
    });
  });

  it("rejects missing templates and missing rollback targets", () => {
    expect(() =>
      runLocalTemplateVersionRollback({
        input: {
          id: "missing_template",
          versionId: "tmplver_water_cycle_v0"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template was not found.");

    expect(() =>
      runLocalTemplateVersionRollback({
        input: {
          id: "template_001",
          versionId: "missing_version"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalTemplateVersionRollback({
        input: {
          id: "template_001",
          versionId: "missing_version"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template version was not found.");
  });
});
