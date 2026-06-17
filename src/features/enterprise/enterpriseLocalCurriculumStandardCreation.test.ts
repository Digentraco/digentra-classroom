import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalCurriculumStandardCreation } from "./enterpriseLocalCurriculumStandardCreation";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T22:00:00.000Z";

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

describe("enterprise local curriculum standard creation", () => {
  it("creates standards with normalized code and trimmed fields", () => {
    const result = runLocalCurriculumStandardCreation({
      input: {
        code: " sci.4.life.1 ",
        subject: "science",
        gradeBand: " Grade 4 ",
        strand: " Life science ",
        description: "  Explain how organisms depend on their environments.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      standardId: "std_test_life_01",
      createAuditLogEntry: auditEntry,
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });

    expect(result.standard).toMatchObject({
      id: "std_test_life_01",
      tenantId: enterpriseSnapshot.tenant.id,
      code: "SCI.4.LIFE.1",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Life science",
      description: "Explain how organisms depend on their environments."
    });
    expect(result.snapshot.curriculumStandards[0]).toEqual(result.standard);
    expect(result.auditLog[0]).toMatchObject({
      action: "curriculum.standard.created",
      entityType: "curriculum_standard",
      entityId: "std_test_life_01",
      metadata: {
        code: "SCI.4.LIFE.1",
        subject: "science",
        gradeBand: "Grade 4"
      }
    });
  });

  it("rejects duplicate standard codes", () => {
    expect(() =>
      runLocalCurriculumStandardCreation({
        input: {
          code: "sci.4.ess2.1",
          subject: "science",
          gradeBand: "Grade 4",
          description: "Duplicate code"
        },
        snapshot: snapshot(),
        auditLog: [],
        standardId: "std_duplicate",
        createAuditLogEntry: auditEntry,
        normalizeSnapshot: withEnterpriseSnapshotDefaults
      })
    ).toThrow(EnterpriseApiError);
  });
});
