import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalImplementationChecklistItemUpdate } from "./enterpriseLocalImplementationChecklistItemUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T14:00:00.000Z";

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

describe("enterprise local implementation checklist item update", () => {
  it("marks checklist items completed with deterministic timestamps and audit evidence", () => {
    const result = runLocalImplementationChecklistItemUpdate({
      input: {
        id: "impl_training",
        status: "completed"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.item).toMatchObject({
      id: "impl_training",
      status: "completed",
      blockerNote: undefined,
      completedAt: now,
      updatedAt: now
    });
    expect(result.snapshot.implementationChecklist.find((item) => item.id === "impl_training")).toEqual(result.item);
    expect(result.auditLog[0]).toMatchObject({
      action: "implementation.step.updated",
      entityType: "implementation_step",
      entityId: "impl_training",
      metadata: {
        status: "completed"
      }
    });
  });

  it("tracks blocker notes only for blocked checklist items", () => {
    const blockedResult = runLocalImplementationChecklistItemUpdate({
      input: {
        id: "impl_roster",
        status: "blocked",
        blockerNote: "  Waiting on SIS export approval.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(blockedResult.item).toMatchObject({
      status: "blocked",
      blockerNote: "Waiting on SIS export approval.",
      completedAt: undefined,
      updatedAt: now
    });

    const inProgressResult = runLocalImplementationChecklistItemUpdate({
      input: {
        id: "impl_roster",
        status: "in_progress",
        blockerNote: "Should clear"
      },
      snapshot: blockedResult.snapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(inProgressResult.item).toMatchObject({
      status: "in_progress",
      blockerNote: undefined,
      completedAt: undefined
    });
  });

  it("rejects missing checklist items", () => {
    expect(() =>
      runLocalImplementationChecklistItemUpdate({
        input: {
          id: "missing_step",
          status: "completed"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
