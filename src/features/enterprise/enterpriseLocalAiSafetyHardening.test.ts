import { describe, expect, it } from "vitest";
import { runLocalAiSafetyHardening } from "./enterpriseLocalAiSafetyHardening";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T09:00:00.000Z";
const defaultReviewNote = "Default AI safety review note.";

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

describe("enterprise local AI safety hardening", () => {
  it("clears flagged evaluations and records review audit evidence", () => {
    const result = runLocalAiSafetyHardening({
      input: {
        reviewNote: "Reviewed flagged AI safety evidence with curriculum lead."
      },
      snapshot: snapshot(),
      auditLog: [],
      defaultReviewNote,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.reviewedEvaluationIds).toEqual(["eval_seed_source_permission"]);
    expect(result.snapshot.aiSafetyEvaluations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "eval_seed_source_permission",
          status: "cleared",
          riskLevel: "low",
          teacherReviewRequired: false,
          checkedAt: now
        }),
        expect.objectContaining({
          id: "eval_seed_water_cycle",
          checkedAt: "2026-06-12T09:00:30.000Z"
        })
      ])
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "ai.safety.reviewed",
      entityType: "ai_safety_evaluation",
      entityId: "eval_seed_source_permission",
      metadata: {
        resourceId: "res_permission_review_001",
        previousStatus: "needs_review",
        previousRiskLevel: "medium",
        status: "cleared",
        riskLevel: "low",
        reviewNote: "Reviewed flagged AI safety evidence with curriculum lead.",
        hardening: true
      }
    });
  });

  it("requires an explicit review note before clearing flagged evaluations", () => {
    expect(() =>
      runLocalAiSafetyHardening({
        snapshot: snapshot(),
        auditLog: [],
        defaultReviewNote,
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(
      "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared."
    );

    expect(() =>
      runLocalAiSafetyHardening({
        input: { reviewNote: "   " },
        snapshot: snapshot(),
        auditLog: [],
        defaultReviewNote,
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(
      "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared."
    );
  });

  it("allows no-op evidence reads without a review note when no evaluations are flagged", () => {
    const clearSnapshot = snapshot();
    clearSnapshot.aiSafetyEvaluations = clearSnapshot.aiSafetyEvaluations.map((evaluation) => ({
      ...evaluation,
      riskLevel: "low",
      status: "cleared",
      teacherReviewRequired: false
    }));

    const result = runLocalAiSafetyHardening({
      snapshot: clearSnapshot,
      auditLog: [],
      defaultReviewNote,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.reviewedEvaluationIds).toEqual([]);
    expect(result.auditLog).toEqual([]);
  });

  it("uses trimmed custom review notes and preserves prior audit entries", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalAiSafetyHardening({
      input: {
        reviewNote: "  Reviewed source permissions with curriculum lead.  "
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      defaultReviewNote,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "ai.safety.reviewed",
      "workspace.mode.updated"
    ]);
    expect(result.auditLog[0].metadata).toMatchObject({
      reviewNote: "Reviewed source permissions with curriculum lead."
    });
  });
});
