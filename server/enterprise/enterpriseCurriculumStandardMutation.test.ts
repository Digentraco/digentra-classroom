import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CreateCurriculumStandardInput,
  CurriculumStandard,
  EnterpriseSnapshot,
  UpdateCurriculumStandardInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildCurriculumStandard,
  curriculumStandardAuditMetadata,
  runCurriculumStandardCreationWorkflow,
  runCurriculumStandardUpdateWorkflow,
  type CurriculumStandardMutationActor
} from "./enterpriseCurriculumStandardMutation";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function standard(overrides: Partial<CurriculumStandard> = {}): CurriculumStandard {
  return {
    code: "SCI-4-OLD",
    description: "Old standard",
    gradeBand: "Grade 4",
    id: "std_target",
    strand: "Earth Science",
    subject: "science",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    curriculumStandards: [],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    user: {
      ...enterpriseSnapshot.user,
      tenantId: "tenant_unit"
    },
    ...overrides
  };
}

function actor(): CurriculumStandardMutationActor {
  return {
    id: "admin_unit",
    tenantId: "tenant_unit"
  };
}

function createRequest(
  overrides: Partial<CreateCurriculumStandardInput> = {}
): CreateCurriculumStandardInput {
  return {
    code: " sci-4-1 ",
    description: " Students explain the water cycle. ",
    gradeBand: " Grade 4 ",
    strand: " Earth Science ",
    subject: "science",
    ...overrides
  };
}

function updateRequest(
  overrides: Partial<UpdateCurriculumStandardInput> = {}
): UpdateCurriculumStandardInput {
  return {
    id: "std_target",
    ...createRequest({ code: "SCI-4-UPDATED" }),
    ...overrides
  };
}

function auditEntry(
  auditActor: CurriculumStandardMutationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: "Admin Unit",
    actorRoles: ["curriculum_lead"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise curriculum standard mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("normalizes standards and audit metadata", () => {
    const built = buildCurriculumStandard({
      actorTenantId: "tenant_unit",
      id: "std_new",
      request: createRequest()
    });

    expect(built).toEqual({
      code: "SCI-4-1",
      description: "Students explain the water cycle.",
      gradeBand: "Grade 4",
      id: "std_new",
      strand: "Earth Science",
      subject: "science",
      tenantId: "tenant_unit"
    });
    expect(curriculumStandardAuditMetadata(built)).toEqual({
      code: "SCI-4-1",
      gradeBand: "Grade 4",
      subject: "science"
    });
  });

  it("creates curriculum standards through injected enterprise dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };

    const result = await runCurriculumStandardCreationWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: auditEntry,
        curriculumStandardIdFactory: () => "std_new",
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: createRequest()
    });

    expect(result.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-1",
      id: "std_new",
      gradeBand: "Grade 4"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "curriculum.standard.created",
      entityId: "std_new",
      entityType: "curriculum_standard",
      metadata: {
        code: "SCI-4-1",
        gradeBand: "Grade 4",
        subject: "science"
      }
    });
  });

  it("rejects malformed curriculum standard creation input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid curriculum input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid curriculum input");
      }
    );

    await expect(
      runCurriculumStandardCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          ...createRequest(),
          code: "SCI/4/1"
        } as CreateCurriculumStandardInput
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("creates curriculum standards from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const baseSnapshot = snapshot({
      curriculumStandards: [standard({ id: "std_existing", code: "SCI-4-EXISTING" })]
    });

    const result = await runCurriculumStandardCreationWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: auditEntry,
        curriculumStandardIdFactory: () => "std_new",
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: createRequest()
    });

    expect(result.curriculumStandards.map((item) => item.id)).toEqual([
      "std_new",
      "std_existing"
    ]);
    expect(state.snapshot.curriculumStandards.map((item) => item.id)).toEqual([
      "std_new",
      "std_existing"
    ]);
  });

  it("persists production curriculum standard creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      curriculumStandards: [standard({ id: "std_existing", code: "SCI-4-EXISTING" })]
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production curriculum standard create must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production curriculum standard create must not update JSON state.");
    });
    const persistCurriculumStandardMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runCurriculumStandardCreationWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        curriculumStandardIdFactory: () => "std_new",
        loadState,
        persistCurriculumStandardMutationToPostgres,
        updateState
      },
      request: createRequest()
    });

    expect(result.curriculumStandards.map((item) => item.id)).toEqual([
      "std_new",
      "std_existing"
    ]);
    expect(persistCurriculumStandardMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "curriculum.standard.created",
          entityId: "std_new",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        curriculumStandards: [
          expect.objectContaining({
            code: "SCI-4-1",
            id: "std_new"
          }),
          expect.objectContaining({
            id: "std_existing"
          })
        ],
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production curriculum standard creation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production curriculum standard create must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runCurriculumStandardCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistCurriculumStandardMutationToPostgres: vi.fn(),
          updateState
        },
        request: createRequest()
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative curriculum standard create requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects create writes when a duplicate code appears in live state", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runCurriculumStandardCreationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          curriculumStandardIdFactory: () => "std_new",
          loadState: async () => state,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  curriculumStandards: [standard({ code: "SCI-4-1", id: "std_existing" })]
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: createRequest()
      })
    ).rejects.toThrow("Curriculum standard code already exists.");

    expect(state.snapshot.curriculumStandards).toHaveLength(1);
    expect(state.snapshot.curriculumStandards[0].id).toBe("std_existing");
    expect(state.auditLog).toHaveLength(0);
  });

  it("updates live standards and rejects live duplicate codes", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        curriculumStandards: [standard()]
      }),
      updatedAt: now
    };

    const result = await runCurriculumStandardUpdateWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator({
            ...state,
            snapshot: {
              ...state.snapshot,
              curriculumStandards: state.snapshot.curriculumStandards.map((item) =>
                item.id === "std_target"
                  ? { ...item, description: "Concurrent preserved field" }
                  : item
              )
            }
          });
          return state;
        }
      },
      request: updateRequest()
    });

    expect(result.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-UPDATED",
      description: "Students explain the water cycle.",
      id: "std_target"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "curriculum.standard.updated",
      entityId: "std_target"
    });

    let duplicateState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        curriculumStandards: [standard()]
      }),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runCurriculumStandardUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState: async () => duplicateState,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              duplicateState = {
                ...duplicateState,
                snapshot: {
                  ...duplicateState.snapshot,
                  curriculumStandards: [
                    ...duplicateState.snapshot.curriculumStandards,
                    standard({
                      code: "SCI-4-UPDATED",
                      id: "std_duplicate"
                    })
                  ]
                }
              };
            }

            duplicateState = mutator(duplicateState);
            return duplicateState;
          }
        },
        request: updateRequest()
      })
    ).rejects.toThrow("Curriculum standard code already exists.");

    expect(duplicateState.auditLog).toHaveLength(0);
    expect(duplicateState.snapshot.curriculumStandards.map((item) => item.id)).toEqual([
      "std_target",
      "std_duplicate"
    ]);
  });

  it("updates curriculum standards from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    const baseSnapshot = snapshot({
      curriculumStandards: [standard()]
    });

    const result = await runCurriculumStandardUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: updateRequest()
    });

    expect(result.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-UPDATED",
      id: "std_target"
    });
    expect(state.snapshot.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-UPDATED",
      id: "std_target"
    });
  });

  it("persists production curriculum standard updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      curriculumStandards: [standard()]
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production curriculum standard update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production curriculum standard update must not update JSON state.");
    });
    const persistCurriculumStandardMutationToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runCurriculumStandardUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState,
        persistCurriculumStandardMutationToPostgres,
        updateState
      },
      request: updateRequest()
    });

    expect(result.curriculumStandards[0]).toMatchObject({
      code: "SCI-4-UPDATED",
      id: "std_target"
    });
    expect(persistCurriculumStandardMutationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "curriculum.standard.updated",
          entityId: "std_target",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        curriculumStandards: [
          expect.objectContaining({
            code: "SCI-4-UPDATED",
            id: "std_target"
          })
        ],
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production curriculum standard updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production curriculum standard update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runCurriculumStandardUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistCurriculumStandardMutationToPostgres: vi.fn(),
          updateState
        },
        request: updateRequest()
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative curriculum standard update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed curriculum standard update input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid curriculum update input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid curriculum update input");
      }
    );

    await expect(
      runCurriculumStandardUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          ...updateRequest(),
          id: "../std_target"
        } as UpdateCurriculumStandardInput
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
