import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runDataGovernanceReadinessHardeningWorkflow,
  type DataGovernanceReadinessActor,
  type DataGovernanceReadinessDependencies
} from "./enterpriseDataGovernanceReadiness";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    dataSubjectRequests: [],
    ...overrides
  };
}

function actor(): DataGovernanceReadinessActor {
  return {
    id: "admin_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    name: "Admin Unit"
  };
}

function readinessDependencies(
  stateRef: { state: EnterpriseStateFile }
): DataGovernanceReadinessDependencies<DataGovernanceReadinessActor> {
  return {
    assertTenantScoped: (scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    },
    buildEnterpriseProcurementReadinessPacket: (snapshot): EnterpriseProcurementReadinessPacket =>
      ({
        requiredActions: snapshot.dataSubjectRequests.some(
          (request) => request.status === "open" || request.status === "in_review"
        )
          ? ["Close open data subject requests."]
          : []
      }) as EnterpriseProcurementReadinessPacket,
    buildEnterpriseTrustEvidencePacket: (snapshot): EnterpriseTrustEvidencePacket =>
      ({
        controls: [
          {
            id: "data_governance",
            status: snapshot.dataSubjectRequests.some(
              (request) => request.status === "open" || request.status === "in_review"
            )
              ? "needs_attention"
              : "met"
          }
        ]
      }) as EnterpriseTrustEvidencePacket,
    createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
      action,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRoles: ["school_admin"],
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId,
      entityType,
      id: `audit_${entityId}`,
      metadata,
      tenantId: auditActor.tenantId
    }),
    loadState: async () => stateRef.state,
    updateState: async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

describe("enterprise data governance readiness", () => {
  it("fulfills open data subject requests with audit evidence", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1 as const,
        snapshot: testSnapshot({
          dataSubjectRequests: [
            {
              createdAt: "2026-06-15T00:00:00.000Z",
              id: "dsr_open",
              requesterName: "Parent",
              requestType: "export",
              status: "open",
              studentId: "student_001",
              studentName: "Maya K.",
              tenantId: enterpriseSnapshot.tenant.id
            },
            {
              createdAt: "2026-06-14T00:00:00.000Z",
              id: "dsr_review",
              requesterName: "Guardian",
              requestType: "deletion",
              status: "in_review",
              studentId: "student_002",
              studentName: "Omar T.",
              tenantId: enterpriseSnapshot.tenant.id
            },
            {
              createdAt: "2026-06-13T00:00:00.000Z",
              id: "dsr_closed",
              requesterName: "Closed",
              requestType: "access",
              status: "fulfilled",
              studentId: "student_003",
              studentName: "Lena P.",
              tenantId: enterpriseSnapshot.tenant.id
            }
          ]
        }),
        updatedAt: "2026-06-15T12:00:00.000Z"
      } satisfies EnterpriseStateFile
    };

    const result = await runDataGovernanceReadinessHardeningWorkflow({
      actor: actor(),
      dependencies: readinessDependencies(stateRef),
      request: { subjectRequestStatus: "fulfilled" }
    });

    expect(result.updatedRequestIds).toEqual(["dsr_open", "dsr_review"]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(result.procurementReadiness.requiredActions).toEqual([]);
    expect(result.trustEvidence.controls.find((control) => control.id === "data_governance")).toMatchObject({
      status: "met"
    });
    expect(
      stateRef.state.snapshot.dataSubjectRequests.filter((request) => request.status === "fulfilled")
    ).toHaveLength(3);
    expect(stateRef.state.auditLog).toHaveLength(2);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "data.subject_request.updated",
      entityId: "dsr_open",
      metadata: {
      hardening: true,
        status: "fulfilled"
      }
    });
  });

  it("fulfills open data subject requests from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1 as const,
        snapshot: testSnapshot({
          dataSubjectRequests: []
        }),
        updatedAt: "2026-06-15T12:00:00.000Z"
      } satisfies EnterpriseStateFile
    };
    const baseSnapshot = testSnapshot({
      dataSubjectRequests: [
        {
          createdAt: "2026-06-15T00:00:00.000Z",
          id: "dsr_authoritative",
          requesterName: "Parent",
          requestType: "export",
          status: "open",
          studentId: "student_001",
          studentName: "Maya K.",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ]
    });

    const result = await runDataGovernanceReadinessHardeningWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: readinessDependencies(stateRef),
      request: { subjectRequestStatus: "fulfilled" }
    });

    expect(result.updatedRequestIds).toEqual(["dsr_authoritative"]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(stateRef.state.snapshot.dataSubjectRequests).toEqual([
      expect.objectContaining({
        id: "dsr_authoritative",
        resolvedByName: "Admin Unit",
        status: "fulfilled"
      })
    ]);
    expect(stateRef.state.auditLog).toEqual([
      expect.objectContaining({
        action: "data.subject_request.updated",
        entityId: "dsr_authoritative"
      })
    ]);
  });

  it("is idempotent when no data subject requests are open", async () => {
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1 as const,
        snapshot: testSnapshot({
          dataSubjectRequests: [
            {
              createdAt: "2026-06-13T00:00:00.000Z",
              id: "dsr_closed",
              requesterName: "Closed",
              requestType: "access",
              status: "fulfilled",
              studentId: "student_003",
              studentName: "Lena P.",
              tenantId: enterpriseSnapshot.tenant.id
            }
          ]
        }),
        updatedAt: "2026-06-15T12:00:00.000Z"
      } satisfies EnterpriseStateFile
    };

    const result = await runDataGovernanceReadinessHardeningWorkflow({
      actor: actor(),
      dependencies: readinessDependencies(stateRef),
      request: {}
    });

    expect(result.updatedRequestIds).toEqual([]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(stateRef.state.auditLog).toEqual([]);
  });
});
