import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyDataExportStatePatch,
  buildCompletedDataExport,
  dataExportCompletedAuditMetadata,
  dataExportRequestedAuditMetadata,
  runDataExportRequestWorkflow
} from "./enterpriseDataExportWorkflow";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateFile(overrides: Partial<EnterpriseStateFile> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      ...clone(enterpriseSnapshot),
      dataExports: []
    },
    updatedAt: now,
    ...overrides
  };
}

describe("enterprise data export workflow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds completed export artifacts and applies audit-backed state patches", () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const dataExport = buildCompletedDataExport({
      actor,
      createdAt: now,
      idSeed: "unit",
      recordCount: 12,
      request: {
        format: "json",
        scope: "students",
        studentId: "student_unit"
      }
    });
    const auditEntry: AuditLogEntry = {
      action: "data.export.completed",
      actorId: actor.id,
      actorName: actor.name,
      actorRoles: ["owner"],
      createdAt: now,
      entityId: dataExport.id,
      entityType: "data_export",
      id: "audit_data_export",
      metadata: dataExportCompletedAuditMetadata(dataExport),
      tenantId: actor.tenantId
    };
    const patched = applyDataExportStatePatch({
      auditEntries: [auditEntry],
      dataExport,
      state: stateFile()
    });

    expect(dataExport).toMatchObject({
      completedAt: now,
      createdAt: now,
      downloadUrl: `digentra://exports/${actor.tenantId}/unit.json`,
      id: "export_unit",
      recordCount: 12,
      requestedById: actor.id,
      status: "completed"
    });
    expect(dataExportRequestedAuditMetadata(dataExport)).toEqual({
      format: "json",
      organizationUnitId: null,
      scope: "students",
      studentId: "student_unit"
    });
    expect(patched.snapshot.dataExports[0]).toBe(dataExport);
    expect(patched.auditLog[0]).toBe(auditEntry);
  });

  it("runs scoped data exports with live record counts and audit evidence", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const student = enterpriseSnapshot.students[0];
    const scopedTenantIds: (string | undefined)[] = [];
    let state = stateFile();
    const recordCountForDataExport = vi.fn(() => 7);

    const result = await runDataExportRequestWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          scopedTenantIds.push(tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        dataExportIdSeed: () => "workflow",
        loadState: async () => state,
        now: () => now,
        recordCountForDataExport,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        format: "csv",
        scope: "students",
        studentId: student.id
      }
    });

    expect(scopedTenantIds).toEqual([
      enterpriseSnapshot.tenant.id,
      student.tenantId ?? enterpriseSnapshot.tenant.id,
      enterpriseSnapshot.tenant.id,
      student.tenantId ?? enterpriseSnapshot.tenant.id
    ]);
    expect(recordCountForDataExport).toHaveBeenCalledWith(
      expect.objectContaining({ tenant: expect.objectContaining({ id: enterpriseSnapshot.tenant.id }) }),
      expect.objectContaining({ studentId: student.id })
    );
    expect(result.dataExports[0]).toMatchObject({
      format: "csv",
      id: "export_workflow",
      recordCount: 7,
      scope: "students",
      studentId: student.id
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "data.export.completed",
      "data.export.requested"
    ]);
  });

  it("rejects malformed export requests before state access", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid export input");
    });
    const assertTenantScoped = vi.fn();
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile())
    );

    await expect(runDataExportRequestWorkflow({
      actor,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        now: () => now,
        recordCountForDataExport: vi.fn(() => 0),
        updateState
      },
      request: {
        format: "json",
        scope: "audit",
        studentId: "student_001",
        tenantId: "tenant_evil"
      } as never
    })).rejects.toMatchObject({
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant-wide exports before mutation state access", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const crossTenantSnapshot = {
      ...clone(enterpriseSnapshot),
      dataExports: [],
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant export baseline rejected");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant exports.");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile())
    );

    await expect(runDataExportRequestWorkflow({
      actor,
      baseSnapshot: crossTenantSnapshot,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry,
        dataExportIdSeed: () => "cross_tenant",
        loadState: async () => stateFile(),
        now: () => now,
        recordCountForDataExport: vi.fn(() => 0),
        updateState
      },
      request: {
        format: "json",
        scope: "audit"
      }
    })).rejects.toThrow("cross-tenant export baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant live-state exports before audit or export creation", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baselineState = stateFile();
    const liveState = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        dataExports: [],
        tenant: {
          ...clone(enterpriseSnapshot.tenant),
          id: "tenant_escape"
        }
      }
    });
    const assertTenantScoped = vi.fn((_, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant export live state rejected");
      }
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant export live state.");
    });
    const recordCountForDataExport = vi.fn(() => {
      throw new Error("recordCountForDataExport should not run for cross-tenant export live state.");
    });

    await expect(runDataExportRequestWorkflow({
      actor,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry,
        dataExportIdSeed: () => "live_cross_tenant",
        loadState: async () => baselineState,
        now: () => now,
        recordCountForDataExport,
        updateState: async (mutator) => mutator(liveState)
      },
      request: {
        format: "json",
        scope: "audit"
      }
    })).rejects.toThrow("cross-tenant export live state rejected");

    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, actor, enterpriseSnapshot.tenant.id);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(2, actor, "tenant_escape");
    expect(recordCountForDataExport).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("runs scoped exports from the authoritative base snapshot when file state is stale", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const student = enterpriseSnapshot.students[0];
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      dataExports: []
    };
    let state = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        dataExports: [],
        students: []
      }
    });
    const recordCountForDataExport = vi.fn((snapshot: EnterpriseSnapshot) => snapshot.students.length);

    const result = await runDataExportRequestWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        dataExportIdSeed: () => "base_snapshot",
        loadState: async () => state,
        now: () => now,
        recordCountForDataExport,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        format: "json",
        scope: "students",
        studentId: student.id
      }
    });

    expect(recordCountForDataExport).toHaveBeenCalledWith(
      expect.objectContaining({ students: expect.arrayContaining([student]) }),
      expect.objectContaining({ studentId: student.id })
    );
    expect(result.dataExports[0]).toMatchObject({
      id: "export_base_snapshot",
      recordCount: baseSnapshot.students.length,
      studentId: student.id
    });
    expect(state.snapshot.students).toContainEqual(student);
  });

  it("persists production PostgreSQL-authoritative exports without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const student = enterpriseSnapshot.students[0];
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      dataExports: []
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production export must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production export must not update JSON state.");
    });
    const recordCountForDataExport = vi.fn(() => 17);
    const persistDataExportRequestToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    const result = await runDataExportRequestWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now,
          entityId,
          entityType,
          id: `audit_pg_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        dataExportIdSeed: () => "postgres_authority",
        loadState,
        now: () => now,
        persistDataExportRequestToPostgres,
        recordCountForDataExport,
        updateState
      },
      request: {
        format: "json",
        scope: "students",
        studentId: student.id
      }
    });

    expect(result.dataExports[0]).toMatchObject({
      id: "export_postgres_authority",
      recordCount: 17,
      studentId: student.id
    });
    expect(persistDataExportRequestToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({ action: "data.export.completed" }),
        expect.objectContaining({ action: "data.export.requested" })
      ],
      snapshot: expect.objectContaining({
        dataExports: [
          expect.objectContaining({ id: "export_postgres_authority" })
        ]
      })
    });
    expect(recordCountForDataExport).toHaveBeenCalledWith(
      baseSnapshot,
      expect.objectContaining({ studentId: student.id })
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL base snapshot and persistence hook in production export mode", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile())
    );

    await expect(runDataExportRequestWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: vi.fn(),
        loadState,
        recordCountForDataExport: vi.fn(() => 0),
        updateState
      },
      request: {
        format: "json",
        scope: "audit"
      }
    })).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative data export persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rechecks live student scope before writing exports", async () => {
    const actor = {
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const student = enterpriseSnapshot.students[0];
    const staleState = stateFile();
    const liveState = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        dataExports: [],
        students: []
      }
    });

    await expect(
      runDataExportRequestWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
            action,
            actorId: auditActor.id,
            actorName: auditActor.name,
            actorRoles: auditActor.roles,
            createdAt: now,
            entityId,
            entityType,
            id: `audit_${action}`,
            metadata,
            tenantId: auditActor.tenantId
          }),
          loadState: async () => staleState,
          now: () => now,
          recordCountForDataExport: vi.fn(() => 0),
          updateState: async (mutator) => mutator(liveState)
        },
        request: {
          format: "json",
          scope: "students",
          studentId: student.id
        }
      })
    ).rejects.toThrow("Student was not found.");
  });
});
