import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  DataSubjectRequest,
  EnterpriseSnapshot,
  StudentAccount
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyDataSubjectRequestStatusUpdate,
  buildDataSubjectRequest,
  dataSubjectRequestCreatedAuditMetadata,
  dataSubjectRequestUpdatedAuditMetadata,
  runDataSubjectRequestCreationWorkflow,
  runDataSubjectRequestStatusUpdateWorkflow
} from "./enterpriseDataSubjectRequestMutation";

const actor = {
  id: "user_privacy",
  name: "Privacy Admin",
  tenantId: "tenant_unit"
};

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 0,
    classroomId: "class_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Ava Student",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function subjectRequest(overrides: Partial<DataSubjectRequest> = {}): DataSubjectRequest {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    id: "dsr_unit",
    requesterName: "Parent Reviewer",
    requestType: "access",
    status: "open",
    studentId: "student_unit",
    studentName: "Ava Student",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    dataSubjectRequests: [],
    students: [student()],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-15T00:00:00.000Z"
  };
}

function auditEntry(input: {
  action: AuditAction;
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_dsr",
    metadata: input.metadata,
    tenantId: actor.tenantId
  };
}

function workflowDependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertTenantScoped: (
      scopedActor: typeof actor,
      tenantId?: string
    ) => {
      if (tenantId && tenantId !== scopedActor.tenantId) {
        throw new EnterpriseRepositoryError(403, "Actor cannot access this tenant.");
      }
    },
    createAuditLogEntry: (
      _actor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ) =>
      auditEntry({
        action,
        entityId,
        entityType,
        metadata
      }),
    loadState: async () => stateRef.state,
    now: () => "2026-06-15T12:00:00.000Z",
    requestIdFactory: () => "dsr_new",
    updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

describe("enterprise data subject request mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds creation records with trimmed fields and audit metadata", () => {
    const request = buildDataSubjectRequest({
      id: "dsr_new",
      now: "2026-06-15T12:00:00.000Z",
      request: {
        reason: "  Parent request  ",
        requesterName: "  Parent Reviewer  ",
        requestType: "export",
        studentId: "student_unit"
      },
      student: student(),
      tenantId: "tenant_unit"
    });

    expect(request).toMatchObject({
      id: "dsr_new",
      reason: "Parent request",
      requesterName: "Parent Reviewer",
      requestType: "export",
      status: "open",
      studentName: "Ava Student",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(dataSubjectRequestCreatedAuditMetadata(request)).toEqual({
      requestType: "export",
      studentId: "student_unit"
    });
  });

  it("creates requests against the live student record inside the write", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            students: [student({ name: "Live Student" })]
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    const snapshot = await runDataSubjectRequestCreationWorkflow({
      actor,
      dependencies,
      request: {
        requesterName: "Parent Reviewer",
        requestType: "access",
        studentId: "student_unit"
      }
    });

    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_new",
      studentName: "Live Student",
      tenantId: "tenant_unit"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "data.subject_request.created",
      entityId: "dsr_new",
      entityType: "data_subject_request",
      metadata: {
        requestType: "access",
        studentId: "student_unit"
      }
    });
  });

  it("rejects malformed request creation input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid DSR creation input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile(snapshotFixture()))
    );

    await expect(runDataSubjectRequestCreationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (
          _actor: typeof actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        requestIdFactory: () => "dsr_new",
        updateState
      },
      request: {
        requesterName: "Parent Reviewer",
        requestType: "export",
        studentId: "student_unit",
        tenantId: "tenant_evil"
      } as never
    })).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("creates requests from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        students: []
      }))
    };
    const baseSnapshot = snapshotFixture({
      students: [student({ name: "Base Snapshot Student" })]
    });

    const snapshot = await runDataSubjectRequestCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        requesterName: "Parent Reviewer",
        requestType: "access",
        studentId: "student_unit"
      }
    });

    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_new",
      studentName: "Base Snapshot Student",
      tenantId: "tenant_unit"
    });
    expect(stateRef.state.snapshot.students).toContainEqual(
      expect.objectContaining({
        id: "student_unit",
        name: "Base Snapshot Student"
      })
    );
  });

  it("updates terminal request status with resolver evidence", async () => {
    const updated = applyDataSubjectRequestStatusUpdate({
      actorName: actor.name,
      now: "2026-06-15T12:00:00.000Z",
      request: subjectRequest(),
      status: "fulfilled"
    });
    const stateRef = {
      state: stateFile(snapshotFixture({
        dataSubjectRequests: [subjectRequest()]
      }))
    };

    const snapshot = await runDataSubjectRequestStatusUpdateWorkflow({
      actor,
      dependencies: workflowDependencies(stateRef),
      request: {
        id: "dsr_unit",
        status: "fulfilled"
      }
    });

    expect(updated).toMatchObject({
      resolvedAt: "2026-06-15T12:00:00.000Z",
      resolvedByName: "Privacy Admin",
      status: "fulfilled"
    });
    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      resolvedAt: "2026-06-15T12:00:00.000Z",
      resolvedByName: "Privacy Admin",
      status: "fulfilled"
    });
    expect(dataSubjectRequestUpdatedAuditMetadata({
      now: "2026-06-15T12:00:00.000Z",
      status: "fulfilled"
    })).toEqual({
      resolvedAt: "2026-06-15T12:00:00.000Z",
      status: "fulfilled"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "data.subject_request.updated",
      entityId: "dsr_unit",
      metadata: {
        resolvedAt: "2026-06-15T12:00:00.000Z",
        status: "fulfilled"
      }
    });
  });

  it("rejects malformed request status input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid DSR status input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile(snapshotFixture()))
    );

    await expect(runDataSubjectRequestStatusUpdateWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (
          _actor: typeof actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        requestIdFactory: () => "dsr_new",
        updateState
      },
      request: {
        id: "dsr_unit",
        status: "deleted",
        resolvedByName: "Injected Resolver"
      } as never
    })).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("updates request status from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        dataSubjectRequests: []
      }))
    };
    const baseSnapshot = snapshotFixture({
      dataSubjectRequests: [subjectRequest()]
    });

    const snapshot = await runDataSubjectRequestStatusUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        id: "dsr_unit",
        status: "fulfilled"
      }
    });

    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_unit",
      resolvedByName: "Privacy Admin",
      status: "fulfilled"
    });
    expect(stateRef.state.snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_unit",
      status: "fulfilled"
    });
  });

  it("persists production PostgreSQL-authoritative request creation without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshotFixture();
    const loadState = vi.fn(async () => {
      throw new Error("Production DSR creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production DSR creation must not update JSON state.");
    });
    const persistDataSubjectRequestMutationToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    const snapshot = await runDataSubjectRequestCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: (
          _actor: typeof actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        persistDataSubjectRequestMutationToPostgres,
        requestIdFactory: () => "dsr_postgres_create",
        updateState
      },
      request: {
        requesterName: "Parent Reviewer",
        requestType: "access",
        studentId: "student_unit"
      }
    });

    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_postgres_create",
      status: "open",
      studentId: "student_unit"
    });
    expect(persistDataSubjectRequestMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "data.subject_request.created",
          entityId: "dsr_postgres_create"
        })
      ],
      snapshot: expect.objectContaining({
        dataSubjectRequests: [
          expect.objectContaining({ id: "dsr_postgres_create" })
        ]
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists production PostgreSQL-authoritative request status updates without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshotFixture({
      dataSubjectRequests: [subjectRequest()]
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production DSR status update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production DSR status update must not update JSON state.");
    });
    const persistDataSubjectRequestMutationToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    const snapshot = await runDataSubjectRequestStatusUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: (
          _actor: typeof actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        persistDataSubjectRequestMutationToPostgres,
        requestIdFactory: () => "dsr_unused",
        updateState
      },
      request: {
        id: "dsr_unit",
        status: "fulfilled"
      }
    });

    expect(snapshot.dataSubjectRequests[0]).toMatchObject({
      id: "dsr_unit",
      resolvedByName: actor.name,
      status: "fulfilled"
    });
    expect(persistDataSubjectRequestMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "data.subject_request.updated",
          entityId: "dsr_unit"
        })
      ],
      snapshot: expect.objectContaining({
        dataSubjectRequests: [
          expect.objectContaining({
            id: "dsr_unit",
            status: "fulfilled"
          })
        ]
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL base snapshot and persistence hook in production request mode", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => stateFile(snapshotFixture()));
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateFile(snapshotFixture()))
    );

    await expect(runDataSubjectRequestCreationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: (
          _actor: typeof actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ) =>
          auditEntry({
            action,
            entityId,
            entityType,
            metadata
          }),
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        requestIdFactory: () => "dsr_missing_pg",
        updateState
      },
      request: {
        requesterName: "Parent Reviewer",
        requestType: "access",
        studentId: "student_unit"
      }
    })).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative data subject request persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects status updates when the live request disappears before write", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        dataSubjectRequests: [subjectRequest()]
      }))
    };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            dataSubjectRequests: []
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runDataSubjectRequestStatusUpdateWorkflow({
      actor,
      dependencies,
      request: {
        id: "dsr_unit",
        status: "rejected"
      }
    })).rejects.toMatchObject({
      status: 404
    });
    expect(stateRef.state.auditLog).toEqual([]);
  });
});
