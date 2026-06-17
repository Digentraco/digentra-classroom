import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalCurriculumStandardUpdate } from "./enterpriseLocalCurriculumStandardUpdate";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T05:00:00.000Z";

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

describe("enterprise local curriculum standard update", () => {
  it("updates standards with normalized code and trimmed text while preserving snapshot defaults", () => {
    const result = runLocalCurriculumStandardUpdate({
      input: {
        id: "std_sci_4_earth_01",
        code: " sci.4.ess2.1 ",
        subject: "science",
        gradeBand: " Grade 4 ",
        strand: " Earth systems ",
        description: "  Make observations to provide evidence of weathering effects.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry,
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });

    expect(result.standard).toMatchObject({
      id: "std_sci_4_earth_01",
      code: "SCI.4.ESS2.1",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Earth systems",
      description: "Make observations to provide evidence of weathering effects."
    });
    expect(result.snapshot.curriculumStandards.find((standard) => standard.id === "std_sci_4_earth_01")).toEqual(
      result.standard
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "curriculum.standard.updated",
      entityType: "curriculum_standard",
      entityId: "std_sci_4_earth_01",
      metadata: {
        code: "SCI.4.ESS2.1",
        subject: "science",
        gradeBand: " Grade 4 "
      }
    });
  });

  it("rejects duplicate standard codes across other standards", () => {
    expect(() =>
      runLocalCurriculumStandardUpdate({
        input: {
          id: "std_sci_4_earth_01",
          code: "SCI.4.VOCAB.2",
          subject: "science",
          gradeBand: "Grade 4",
          description: "Duplicate code"
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry,
        normalizeSnapshot: withEnterpriseSnapshotDefaults
      })
    ).toThrow("Curriculum standard code already exists.");
  });

  it("rejects missing standards", () => {
    expect(() =>
      runLocalCurriculumStandardUpdate({
        input: {
          id: "missing_standard",
          code: "NEW-1",
          subject: "science",
          gradeBand: "Grade 4",
          description: "Missing standard"
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry,
        normalizeSnapshot: withEnterpriseSnapshotDefaults
      })
    ).toThrow(EnterpriseApiError);
  });
});
