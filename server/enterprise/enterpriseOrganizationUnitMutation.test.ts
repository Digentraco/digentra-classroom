import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  OrganizationUnit,
  StudentAccount
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildOrganizationUnit,
  organizationUnitCreatedAuditMetadata,
  runOrganizationUnitCreationWorkflow,
  runOrganizationUnitUpdateWorkflow
} from "./enterpriseOrganizationUnitMutation";

const actor = {
  id: "user_org",
  name: "Organization Admin",
  tenantId: "tenant_unit"
};

afterEach(() => {
  vi.unstubAllEnvs();
});

function organizationUnit(overrides: Partial<OrganizationUnit> = {}): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeBands: ["Grade 4"],
    id: "org_school",
    name: "School Unit",
    parentId: "org_district",
    status: "implementation",
    studentLimit: 10,
    teacherSeatLimit: 5,
    tenantId: "tenant_unit",
    type: "school",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 0,
    classroomId: "class_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Student Unit",
    organizationUnitId: "org_school",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    organizationUnits: [
      organizationUnit({
        id: "org_district",
        name: "District Unit",
        parentId: undefined,
        type: "district"
      }),
      organizationUnit()
    ],
    students: [],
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
    actorName: "Organization Admin",
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_org",
    metadata: input.metadata,
    tenantId: actor.tenantId
  };
}

function workflowDependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertOrganizationPlanCapacity: async () => undefined,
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
    organizationUnitIdFactory: () => "org_new",
    updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

describe("enterprise organization unit mutation", () => {
  it("builds organization units with normalized metadata and audit evidence", () => {
    const unit = buildOrganizationUnit({
      id: "org_new",
      now: "2026-06-15T12:00:00.000Z",
      request: {
        adminUserIds: [" admin_1 ", "admin_1"],
        gradeBands: [" Grade 4 ", "Grade 4"],
        name: "  North Campus  ",
        studentLimit: 100,
        teacherSeatLimit: 20,
        type: "school"
      },
      snapshot: snapshotFixture(),
      tenantId: "tenant_unit"
    });

    expect(unit).toMatchObject({
      adminUserIds: ["admin_1"],
      createdAt: "2026-06-15T12:00:00.000Z",
      gradeBands: ["Grade 4"],
      id: "org_new",
      name: "North Campus",
      parentId: "org_district",
      studentLimit: 100,
      teacherSeatLimit: 20,
      tenantId: "tenant_unit",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(organizationUnitCreatedAuditMetadata(unit)).toEqual({
      parentId: "org_district",
      studentLimit: 100,
      teacherSeatLimit: 20,
      type: "school"
    });
  });

  it("creates organization units through the locked live state", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };

    const snapshot = await runOrganizationUnitCreationWorkflow({
      actor,
      dependencies: workflowDependencies(stateRef),
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    });

    expect(snapshot.organizationUnits[0]).toMatchObject({
      id: "org_new",
      name: "New School",
      parentId: "org_district"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "organization_unit.created",
      entityId: "org_new",
      entityType: "organization_unit",
      metadata: {
        parentId: "org_district",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    });
  });

  it("rejects malformed organization unit creation input before mutation state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitCreationWorkflow({
      actor,
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        updateState
      },
      request: {
        adminUserIds: [],
        domain: "not a domain",
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        tenantId: "tenant_spoof",
        type: "school"
      } as never
    })).rejects.toMatchObject({ status: 400 });

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed organization unit creation actors before mutation state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitCreationWorkflow({
      actor: {
        ...actor,
        name: "Organization\u0000Admin"
      },
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise organization unit actor is invalid"),
      status: 400
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant organization unit creation base snapshots before mutation state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitCreationWorkflow({
      actor,
      baseSnapshot: snapshotFixture({
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_other"
        }
      }),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Organization unit creation base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("creates organization units from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        organizationUnits: []
      }))
    };
    const baseSnapshot = snapshotFixture();

    const snapshot = await runOrganizationUnitCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    });

    expect(snapshot.organizationUnits.map((unit) => unit.id).slice(0, 3)).toEqual([
      "org_new",
      "org_district",
      "org_school"
    ]);
    expect(snapshot.organizationUnits[0]).toMatchObject({
      name: "New School",
      parentId: "org_district"
    });
  });

  it("rejects cross-tenant organization unit creation live snapshots before audit persistence", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const createAuditLogEntry = vi.fn();
    const dependencies = {
      ...workflowDependencies(stateRef),
      createAuditLogEntry,
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = stateFile(snapshotFixture({
          tenant: {
            ...enterpriseSnapshot.tenant,
            id: "tenant_other"
          }
        }));
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runOrganizationUnitCreationWorkflow({
      actor,
      dependencies,
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Organization unit creation live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("updates organization units using live parent fallback metadata", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            organizationUnits: [
              organizationUnit({
                id: "org_district_live",
                name: "Live District",
                parentId: undefined,
                type: "district"
              }),
              organizationUnit({ parentId: "org_district_live" })
            ]
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    const snapshot = await runOrganizationUnitUpdateWorkflow({
      actor,
      dependencies,
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    });

    expect(snapshot.organizationUnits.find((unit) => unit.id === "org_school")).toMatchObject({
      name: "Updated School",
      parentId: "org_district_live",
      status: "active"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "organization_unit.updated",
      entityId: "org_school",
      metadata: {
        parentId: "org_district_live",
        status: "active",
        type: "school"
      }
    });
  });

  it("rejects malformed organization unit update input before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid organization unit update input");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "deleted",
        studentLimit: 100,
        teacherSeatLimit: 10,
        tenantId: "tenant_spoof",
        type: "school"
      } as never
    })).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed organization unit update actors before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid organization unit update actor");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitUpdateWorkflow({
      actor: {
        ...actor,
        name: "Organization\u0000Admin"
      },
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise organization unit actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant organization unit update base snapshots before state access", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant organization unit update baseline");
    });
    const updateState = vi.fn(async (mutator: (stateToUpdate: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      baseSnapshot: snapshotFixture({
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_other"
        }
      }),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        loadState,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Organization unit update base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("updates organization units from the authoritative base snapshot when file state is stale", async () => {
    const stateRef = {
      state: stateFile(snapshotFixture({
        organizationUnits: []
      }))
    };
    const baseSnapshot = snapshotFixture();

    const snapshot = await runOrganizationUnitUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    });

    expect(snapshot.organizationUnits.find((unit) => unit.id === "org_school")).toMatchObject({
      name: "Updated School",
      parentId: "org_district",
      status: "active"
    });
    expect(stateRef.state.snapshot.organizationUnits.find((unit) => unit.id === "org_school")).toMatchObject({
      name: "Updated School",
      status: "active"
    });
  });

  it("blocks live updates that would undersize organization student capacity", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const dependencies = {
      ...workflowDependencies(stateRef),
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...stateRef.state.snapshot,
            students: [student()]
          }
        };
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      dependencies,
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 4"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 0,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      status: 409
    });
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant organization unit update live snapshots before audit persistence", async () => {
    const stateRef = { state: stateFile(snapshotFixture()) };
    const createAuditLogEntry = vi.fn();
    const dependencies = {
      ...workflowDependencies(stateRef),
      createAuditLogEntry,
      updateState: async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
        stateRef.state = stateFile(snapshotFixture({
          tenant: {
            ...enterpriseSnapshot.tenant,
            id: "tenant_other"
          }
        }));
        stateRef.state = mutator(stateRef.state);
        return stateRef.state;
      }
    };

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      dependencies,
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Organization unit update live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant persisted production organization unit creation snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const loadState = vi.fn(async () => {
      throw new Error("Production organization unit creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production organization unit creation must not mutate JSON state.");
    });
    const createAuditLogEntry = vi.fn((
      _auditActor: typeof actor,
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
      })
    );
    const persistOrganizationUnitMutationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_other"
      }
    }));

    await expect(runOrganizationUnitCreationWorkflow({
      actor,
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        loadState,
        persistOrganizationUnitMutationToPostgres,
        updateState
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Persisted organization unit creation snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistOrganizationUnitMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant persisted production organization unit creation records", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const createAuditLogEntry = vi.fn((
      _auditActor: typeof actor,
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
      })
    );
    const persistOrganizationUnitMutationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      organizationUnits: input.snapshot.organizationUnits.map((unit) =>
        unit.id === "org_new" ? { ...unit, tenantId: "tenant_other" } : unit
      )
    }));

    await expect(runOrganizationUnitCreationWorkflow({
      actor,
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        persistOrganizationUnitMutationToPostgres
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 5"],
        name: "New School",
        studentLimit: 120,
        teacherSeatLimit: 12,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Persisted organization unit creation record is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistOrganizationUnitMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant persisted production organization unit update snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const createAuditLogEntry = vi.fn((
      _auditActor: typeof actor,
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
      })
    );
    const persistOrganizationUnitMutationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_other"
      }
    }));

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        persistOrganizationUnitMutationToPostgres
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Persisted organization unit update snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistOrganizationUnitMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant persisted production organization unit update records", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const stateRef = { state: stateFile(snapshotFixture()) };
    const createAuditLogEntry = vi.fn((
      _auditActor: typeof actor,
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
      })
    );
    const persistOrganizationUnitMutationToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      organizationUnits: input.snapshot.organizationUnits.map((unit) =>
        unit.id === "org_school" ? { ...unit, tenantId: "tenant_other" } : unit
      )
    }));

    await expect(runOrganizationUnitUpdateWorkflow({
      actor,
      baseSnapshot: snapshotFixture(),
      dependencies: {
        ...workflowDependencies(stateRef),
        createAuditLogEntry,
        persistOrganizationUnitMutationToPostgres
      },
      request: {
        adminUserIds: [],
        gradeBands: ["Grade 6"],
        id: "org_school",
        name: "Updated School",
        status: "active",
        studentLimit: 100,
        teacherSeatLimit: 10,
        type: "school"
      }
    })).rejects.toMatchObject({
      message: "Persisted organization unit update record is not scoped to the acting tenant.",
      status: 403
    });

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistOrganizationUnitMutationToPostgres).toHaveBeenCalledTimes(1);
  });
});
