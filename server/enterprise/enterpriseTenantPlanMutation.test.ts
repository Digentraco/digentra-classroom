import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  TeacherSeat,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  normalizedTenantPlanBillingEmail,
  runTenantPlanUpdateWorkflow,
  tenantPlanUpdatedAuditMetadata
} from "./enterpriseTenantPlanMutation";

const now = "2026-06-15T12:00:00.000Z";

const actor = {
  id: "admin_unit",
  name: "Admin Unit",
  tenantId: "tenant_unit"
};

function planInput(overrides: Partial<UpdateTenantPlanInput> = {}): UpdateTenantPlanInput {
  return {
    billingEmail: " Billing@School.Example ",
    billingStatus: "active",
    plan: "district",
    renewalAt: "2027-06-15T00:00:00.000Z",
    seatLimit: 10,
    studentLimit: 100,
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: now,
    name: "Teacher Unit",
    organizationUnitId: "school_unit",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function stateFile(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      invitations: [],
      organizationUnits: [
        {
          id: "school_unit",
          name: "Northview School",
          studentLimit: 100,
          teacherSeatLimit: 10
        }
      ],
      planLimitEvents: [],
      students: [],
      teachers: [teacher()],
      tenant: {
        billingStatus: "trialing",
        id: "tenant_unit",
        name: "Northview District",
        plan: "school",
        seatLimit: 5,
        studentLimit: 50
      },
      user: {
        email: "owner@school.example",
        id: "owner_unit"
      },
      ...overrides
    } as EnterpriseSnapshot,
    updatedAt: now
  };
}

function dependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertTenantScoped: vi.fn(),
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["owner"],
        createdAt: now,
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
  };
}

describe("enterprise tenant plan mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("normalizes billing email and builds plan audit metadata", () => {
    const input = planInput();

    expect(normalizedTenantPlanBillingEmail(input)).toBe("billing@school.example");
    expect(tenantPlanUpdatedAuditMetadata(input)).toEqual({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      renewalAt: "2027-06-15T00:00:00.000Z",
      seatLimit: 10,
      studentLimit: 100
    });
  });

  it("updates tenant plan and records billing audit", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);

    const result = await runTenantPlanUpdateWorkflow({
      actor,
      dependencies: deps,
      request: planInput()
    });

    expect(deps.assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_unit");
    expect(result.tenant).toMatchObject({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      renewalAt: "2027-06-15T00:00:00.000Z",
      seatLimit: 10,
      studentLimit: 100
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "billing.plan.updated",
      entityId: "tenant-plan",
      metadata: {
        billingEmail: "billing@school.example",
        plan: "district",
        seatLimit: 10,
        studentLimit: 100
      }
    });
  });

  it("updates tenant plan from the authoritative base snapshot when file state is stale", async () => {
    const tenant = stateFile().snapshot.tenant;
    const stateRef = {
      state: stateFile({
        teachers: [],
        tenant: {
          ...tenant,
          id: "tenant_stale_file",
          name: "Stale District",
          seatLimit: 1,
          studentLimit: 10
        }
      })
    };
    const baseSnapshot = stateFile({
      teachers: [teacher(), teacher({ id: "teacher_two", email: "teacher2@school.example" })],
      tenant: {
        ...tenant,
        id: "tenant_unit",
        seatLimit: 5,
        studentLimit: 50
      }
    }).snapshot;

    const deps = dependencies(stateRef);
    const result = await runTenantPlanUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: deps,
      request: planInput({
        seatLimit: 3
      })
    });

    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, actor, "tenant_unit");
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(2, actor, "tenant_unit");
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(result.tenant).toMatchObject({
      id: "tenant_unit",
      billingEmail: "billing@school.example",
      billingStatus: "active",
      seatLimit: 3
    });
    expect(stateRef.state.snapshot.tenant.id).toBe("tenant_unit");
    expect(stateRef.state.snapshot.teachers).toHaveLength(2);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "billing.plan.updated",
      entityId: "tenant-plan"
    });
  });

  it("persists production tenant plan through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = stateFile().snapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not update JSON state.");
    });
    const persistTenantPlanUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runTenantPlanUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toMatchObject(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: dependencies({ state: stateFile() }).createAuditLogEntry,
        loadState,
        persistTenantPlanUpdateToPostgres,
        updateState
      },
      request: planInput({
        seatLimit: 10,
        studentLimit: 100
      })
    });

    expect(result.tenant).toMatchObject({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      renewalAt: "2027-06-15T00:00:00.000Z",
      seatLimit: 10,
      studentLimit: 100
    });
    expect(persistTenantPlanUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "billing.plan.updated",
          entityId: "tenant-plan",
          tenantId: actor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        tenant: expect.objectContaining({
          billingEmail: "billing@school.example",
          id: actor.tenantId,
          plan: "district"
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production tenant plan updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistTenantPlanUpdateToPostgres: vi.fn(),
          updateState
        },
        request: planInput()
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative tenant plan update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects production tenant plan capacity violations without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant plan capacity block must not update JSON state.");
    });
    const persistTenantPlanUpdateToPostgres = vi.fn();

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        baseSnapshot: stateFile().snapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistTenantPlanUpdateToPostgres,
          updateState
        },
        request: planInput({
          seatLimit: 1
        })
      })
    ).rejects.toMatchObject({
      status: 409,
      message: "Seat limit cannot be set below current usage (2)."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistTenantPlanUpdateToPostgres).not.toHaveBeenCalled();
  });

  it("records a plan limit event when requested limits are below current usage", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: dependencies(stateRef),
        request: planInput({
          seatLimit: 1
        })
      })
    ).rejects.toThrow("Seat limit cannot be set below current usage (2).");

    expect(stateRef.state.snapshot.planLimitEvents).toHaveLength(1);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "plan.limit.blocked",
      entityType: "plan_limit"
    });
  });

  it("rechecks live usage before writing tenant plan audit", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);
    deps.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          teachers: [
            ...stateRef.state.snapshot.teachers,
            teacher({
              email: "teacher2@school.example",
              id: "teacher_two"
            })
          ]
        } as EnterpriseSnapshot
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: deps,
        request: planInput({
          seatLimit: 2
        })
      })
    ).rejects.toThrow("Seat limit cannot be set below current usage (3).");

    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.snapshot.tenant.seatLimit).toBe(5);
  });

  it("rejects malformed tenant plan input before state access", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: deps,
        request: {
          ...planInput({
            billingEmail: "not an email",
            renewalAt: "not-a-date",
            seatLimit: 0
          }),
          tenantId: "attacker_tenant"
        } as unknown as UpdateTenantPlanInput
      })
    ).rejects.toThrow("Enterprise tenant plan input is invalid");

    expect(deps.assertTenantScoped).not.toHaveBeenCalled();
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(deps.updateState).not.toHaveBeenCalled();
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed tenant plan actors before state access", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);

    await expect(
      runTenantPlanUpdateWorkflow({
        actor: {
          ...actor,
          name: "Admin\u0000Unit"
        },
        dependencies: deps,
        request: planInput()
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise tenant plan actor is invalid"),
      status: 400
    });

    expect(deps.assertTenantScoped).not.toHaveBeenCalled();
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(deps.updateState).not.toHaveBeenCalled();
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant plan base snapshots before state access", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);
    const baseSnapshot = stateFile({
      tenant: {
        ...stateFile().snapshot.tenant,
        id: "tenant_escape"
      }
    }).snapshot;

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: deps,
        request: planInput()
      })
    ).rejects.toMatchObject({
      message: "Tenant plan base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(deps.assertTenantScoped).not.toHaveBeenCalled();
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(deps.updateState).not.toHaveBeenCalled();
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.snapshot.planLimitEvents).toEqual([]);
  });

  it("rejects cross-tenant persisted production tenant plan snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = stateFile().snapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant plan update must not update JSON state.");
    });
    const createAuditLogEntry = dependencies({ state: stateFile() }).createAuditLogEntry;
    const persistTenantPlanUpdateToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_escape"
      }
    }));

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          persistTenantPlanUpdateToPostgres,
          updateState
        },
        request: planInput({
          seatLimit: 10,
          studentLimit: 100
        })
      })
    ).rejects.toMatchObject({
      message: "Persisted tenant plan snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistTenantPlanUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant tenant plan live state before audit or persistence", async () => {
    const baselineState = stateFile();
    const liveState = stateFile({
      tenant: {
        ...stateFile().snapshot.tenant,
        id: "tenant_escape"
      }
    });
    const stateRef = { state: baselineState };
    const deps = dependencies(stateRef);
    deps.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = mutator(liveState);
      return stateRef.state;
    });

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: deps,
        request: planInput()
      })
    ).rejects.toMatchObject({
      message: "Tenant plan live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(deps.assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(actor), "tenant_unit");
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
    expect(liveState.snapshot.tenant.plan).toBe("school");
    expect(liveState.snapshot.planLimitEvents).toEqual([]);
  });
});
