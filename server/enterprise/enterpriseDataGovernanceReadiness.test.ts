import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseDataGovernanceInput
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

function snapshotWithTenant(snapshot: EnterpriseSnapshot, tenantId: string): EnterpriseSnapshot {
  return {
    ...clone(snapshot),
    tenant: {
      ...clone(snapshot.tenant),
      id: tenantId
    }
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
      actorRoles: ["school_admin" as const],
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
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects malformed data governance readiness input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot(),
      updatedAt: "2026-06-15T12:00:00.000Z"
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(() =>
      ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket
    );

    await expect(
      runDataGovernanceReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          subjectRequestStatus: "deleted",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseDataGovernanceInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise data governance readiness input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant data governance readiness base snapshots before mutation or evidence", async () => {
    const baseSnapshot = snapshotWithTenant(testSnapshot(), "tenant_escape");
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: baseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn((_scopedActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant data governance baseline rejected");
      }
    });
    const createAuditLogEntry = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(() =>
      ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket
    );

    await expect(
      runDataGovernanceReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: { subjectRequestStatus: "fulfilled" }
      })
    ).rejects.toThrow("cross-tenant data governance baseline rejected");

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant data governance live state before audit creation", async () => {
    const baselineSnapshot = testSnapshot({
      dataSubjectRequests: [
        {
          createdAt: "2026-06-15T00:00:00.000Z",
          id: "dsr_baseline",
          requesterName: "Parent",
          requestType: "export",
          status: "open",
          studentId: "student_001",
          studentName: "Maya K.",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ]
    });
    const liveSnapshot = snapshotWithTenant(baselineSnapshot, "tenant_escape");
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: baselineSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> =>
        mutator({
          auditLog: [],
          schemaVersion: 1,
          snapshot: liveSnapshot,
          updatedAt: "2026-06-15T12:00:00.000Z"
        })
    );
    const assertTenantScoped = vi.fn((_scopedActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant data governance live state rejected");
      }
    });
    const createAuditLogEntry = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(() =>
      ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket
    );

    await expect(
      runDataGovernanceReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: { subjectRequestStatus: "fulfilled" }
      })
    ).rejects.toThrow("cross-tenant data governance live state rejected");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant data governance final state before evidence packets", async () => {
    const baselineSnapshot = testSnapshot({
      dataSubjectRequests: [
        {
          createdAt: "2026-06-15T00:00:00.000Z",
          id: "dsr_final",
          requesterName: "Parent",
          requestType: "export",
          status: "open",
          studentId: "student_001",
          studentName: "Maya K.",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ]
    });
    const finalSnapshot = snapshotWithTenant(baselineSnapshot, "tenant_escape");
    const stateRef = {
      state: {
        auditLog: [],
        schemaVersion: 1 as const,
        snapshot: baselineSnapshot,
        updatedAt: "2026-06-15T12:00:00.000Z"
      } satisfies EnterpriseStateFile
    };
    const loadState = vi.fn(async () => stateRef.state);
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => ({
        ...mutator(stateRef.state),
        snapshot: finalSnapshot
      })
    );
    const assertTenantScoped = vi.fn((_scopedActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant data governance final state rejected");
      }
    });
    const createAuditLogEntry = vi.fn((auditActor, action, entityType, entityId, metadata) => ({
      action,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRoles: ["school_admin" as const],
      createdAt: "2026-06-15T12:00:00.000Z",
      entityId,
      entityType,
      id: `audit_${entityId}`,
      metadata,
      tenantId: auditActor.tenantId
    }));
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(() =>
      ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket
    );

    await expect(
      runDataGovernanceReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: { subjectRequestStatus: "fulfilled" }
      })
    ).rejects.toThrow("cross-tenant data governance final state rejected");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("persists production data governance readiness through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = testSnapshot({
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
        }
      ]
    });
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "data.subject_request.created",
        actorId: "parent_001",
        actorName: "Parent",
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T12:00:00.000Z",
        entityId: "dsr_open",
        entityType: "data_subject_request",
        id: "audit_existing",
        metadata: {},
        tenantId: enterpriseSnapshot.tenant.id
      }
    ];
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production data governance readiness must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production data governance readiness must not mutate JSON state.");
      }
    );
    const assertTenantScoped = vi.fn((scopedActor: DataGovernanceReadinessActor, tenantId?: string) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: DataGovernanceReadinessActor,
        action: AuditLogEntry["action"],
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: `2026-06-15T12:00:00.000Z-${entityId}`,
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const persistDataGovernanceReadinessMutationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.entityId)).toEqual([
          "dsr_open",
          "dsr_review"
        ]);
        expect(snapshot.dataSubjectRequests).toEqual([
          expect.objectContaining({
            id: "dsr_open",
            resolvedByName: "Admin Unit",
            status: "fulfilled"
          }),
          expect.objectContaining({
            id: "dsr_review",
            resolvedByName: "Admin Unit",
            status: "fulfilled"
          })
        ]);
        return snapshot;
      }
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]): EnterpriseProcurementReadinessPacket => {
        expect(snapshot.dataSubjectRequests.every((request) => request.status === "fulfilled")).toBe(true);
        expect(auditLog.map((entry) => entry.id)).toEqual([
          "audit_dsr_open",
          "audit_dsr_review",
          "audit_existing"
        ]);
        return { requiredActions: [] } as unknown as EnterpriseProcurementReadinessPacket;
      }
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(
      (snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]): EnterpriseTrustEvidencePacket => {
        expect(snapshot.dataSubjectRequests.some((request) => request.status === "open")).toBe(false);
        expect(auditLog).toHaveLength(3);
        return {
          controls: [{ id: "data_governance", status: "met" }]
        } as unknown as EnterpriseTrustEvidencePacket;
      }
    );

    const result = await runDataGovernanceReadinessHardeningWorkflow({
      actor: actor(),
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        buildEnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket,
        createAuditLogEntry,
        loadState,
        persistDataGovernanceReadinessMutationToPostgres,
        updateState
      },
      request: { subjectRequestStatus: "fulfilled" }
    });

    expect(result.updatedRequestIds).toEqual(["dsr_open", "dsr_review"]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistDataGovernanceReadinessMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production data governance readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production data governance readiness must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production data governance readiness must not mutate JSON state.");
      }
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();
    const buildEnterpriseProcurementReadinessPacket = vi.fn(() =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(() =>
      ({ controls: [] }) as unknown as EnterpriseTrustEvidencePacket
    );

    await expect(
      runDataGovernanceReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: { subjectRequestStatus: "fulfilled" }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative data governance readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("keeps production data governance readiness idempotent without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = testSnapshot({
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
    });
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "data.subject_request.updated",
        actorId: "admin_unit",
        actorName: "Admin Unit",
        actorRoles: ["school_admin"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId: "dsr_closed",
        entityType: "data_subject_request",
        id: "audit_closed",
        metadata: { status: "fulfilled" },
        tenantId: enterpriseSnapshot.tenant.id
      }
    ];
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production data governance readiness must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production data governance readiness must not mutate JSON state.");
      }
    );
    const assertTenantScoped = vi.fn((scopedActor: DataGovernanceReadinessActor, tenantId?: string) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    });
    const persistDataGovernanceReadinessMutationToPostgres = vi.fn(
      async (): Promise<EnterpriseSnapshot> => {
        throw new Error("Closed data governance readiness should not persist a no-op.");
      }
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (_snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]): EnterpriseProcurementReadinessPacket => {
        expect(auditLog).toBe(baseAuditLog);
        return { requiredActions: [] } as unknown as EnterpriseProcurementReadinessPacket;
      }
    );
    const buildEnterpriseTrustEvidencePacket = vi.fn(
      (_snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]): EnterpriseTrustEvidencePacket => {
        expect(auditLog).toBe(baseAuditLog);
        return {
          controls: [{ id: "data_governance", status: "met" }]
        } as unknown as EnterpriseTrustEvidencePacket;
      }
    );

    const result = await runDataGovernanceReadinessHardeningWorkflow({
      actor: actor(),
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        buildEnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket,
        createAuditLogEntry: vi.fn(),
        loadState,
        persistDataGovernanceReadinessMutationToPostgres,
        updateState
      },
      request: { subjectRequestStatus: "fulfilled" }
    });

    expect(result.updatedRequestIds).toEqual([]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistDataGovernanceReadinessMutationToPostgres).not.toHaveBeenCalled();
  });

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
      request: { subjectRequestStatus: "fulfilled" }
    });

    expect(result.updatedRequestIds).toEqual([]);
    expect(result.openDataSubjectRequests).toBe(0);
    expect(stateRef.state.auditLog).toEqual([]);
  });
});
