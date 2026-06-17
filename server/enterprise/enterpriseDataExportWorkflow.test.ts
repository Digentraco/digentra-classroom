import { describe, expect, it, vi } from "vitest";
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
    let scopedTenantId: string | undefined;
    let state = stateFile();
    const recordCountForDataExport = vi.fn(() => 7);

    const result = await runDataExportRequestWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          scopedTenantId = tenantId;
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

    expect(scopedTenantId).toBe(student.tenantId);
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
