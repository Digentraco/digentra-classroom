import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  runLocalDataGovernanceHardening,
  runLocalDataSubjectRequestCreation,
  runLocalDataSubjectRequestUpdate
} from "./enterpriseLocalDataSubjectRequests";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T15:00:00.000Z";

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

describe("enterprise local data subject requests", () => {
  it("creates data subject requests for known students with audit evidence", () => {
    const result = runLocalDataSubjectRequestCreation({
      input: {
        studentId: "student_001",
        requesterName: "Maya K. guardian",
        requestType: "export",
        reason: "Export resource and assignment activity."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      requestId: "dsr_export_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.request).toMatchObject({
      id: "dsr_export_001",
      tenantId: enterpriseSnapshot.tenant.id,
      studentId: "student_001",
      studentName: "Maya K.",
      requesterName: "Maya K. guardian",
      requestType: "export",
      status: "open",
      reason: "Export resource and assignment activity.",
      createdAt: now,
      updatedAt: now
    });
    expect(result.snapshot.dataSubjectRequests[0]).toEqual(result.request);
    expect(result.auditLog[0]).toMatchObject({
      action: "data.subject_request.created",
      entityType: "data_subject_request",
      entityId: "dsr_export_001"
    });
  });

  it("rejects creation for unknown students", () => {
    expect(() =>
      runLocalDataSubjectRequestCreation({
        input: {
          studentId: "missing_student",
          requesterName: "Guardian",
          requestType: "access"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });

  it("updates active requests without resolution evidence until fulfilled or rejected", () => {
    const result = runLocalDataSubjectRequestUpdate({
      input: {
        id: "dsr_001",
        status: "in_review"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.request).toMatchObject({
      id: "dsr_001",
      status: "in_review",
      updatedAt: now,
      resolvedAt: undefined,
      resolvedByName: undefined
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "data.subject_request.updated",
      entityType: "data_subject_request",
      entityId: "dsr_001",
      metadata: {
        status: "in_review"
      }
    });
  });

  it("adds resolution evidence when a request is fulfilled", () => {
    const result = runLocalDataSubjectRequestUpdate({
      input: {
        id: "dsr_001",
        status: "fulfilled"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.request).toMatchObject({
      status: "fulfilled",
      updatedAt: now,
      resolvedAt: now,
      resolvedByName: enterpriseSnapshot.user.name
    });
  });

  it("rejects updates for unknown requests", () => {
    expect(() =>
      runLocalDataSubjectRequestUpdate({
        input: {
          id: "missing_dsr",
          status: "fulfilled"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });

  it("hardens data governance by resolving active subject requests with audit evidence", () => {
    const result = runLocalDataGovernanceHardening({
      input: { subjectRequestStatus: "fulfilled" },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.updatedRequestIds).toEqual(["dsr_001"]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(result.snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_001",
      status: "fulfilled",
      updatedAt: now,
      resolvedAt: now,
      resolvedByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "data.subject_request.updated",
      entityType: "data_subject_request",
      entityId: "dsr_001",
      metadata: {
        status: "fulfilled",
        resolvedAt: now,
        hardening: true
      }
    });
  });

  it("supports rejected data governance hardening while preserving previous audit entries", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalDataGovernanceHardening({
      input: {
        subjectRequestStatus: "rejected"
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.dataSubjectRequests[0]).toMatchObject({
      status: "rejected",
      resolvedByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "data.subject_request.updated",
      "workspace.mode.updated"
    ]);
  });
});
