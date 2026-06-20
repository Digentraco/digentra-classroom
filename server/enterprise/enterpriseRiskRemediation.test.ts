import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  CreateRiskRemediationPlanInput,
  EnterpriseRiskItem,
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyRiskRemediationPlanCreationSnapshotPatch,
  buildRiskNotificationKey,
  buildRiskRemediationPlan,
  buildRiskRemediationPlanCreationArtifacts,
  buildRiskRemediationPlanFromAudit,
  riskRemediationPlanCreatedAuditMetadata,
  riskNotificationCategory,
  riskNotificationEntityType,
  runRiskRemediationPlanCreationWorkflow,
  selectRiskRemediationItems
} from "./enterpriseRiskRemediation";

function risk(overrides: Partial<EnterpriseRiskItem> = {}): EnterpriseRiskItem {
  return {
    category: "launch",
    detectedAt: "2026-06-14T00:00:00.000Z",
    entityId: "launch_check_unit",
    entityType: "launch_readiness_check",
    id: "risk_unit",
    message: "Launch blocker",
    ownerRole: "owner",
    recommendedAction: "Clear the launch blocker.",
    severity: "critical",
    status: "open",
    title: "Launch blocker",
    ...overrides
  };
}

function register(items: EnterpriseRiskItem[]): EnterpriseRiskRegister {
  return {
    critical: items.filter((item) => item.severity === "critical").length,
    generatedAt: "2026-06-14T00:00:00.000Z",
    info: items.filter((item) => item.severity === "info").length,
    items,
    open: items.filter((item) => item.status === "open").length,
    resolved: items.filter((item) => item.status === "resolved").length,
    tenantId: "tenant_unit",
    topRisks: items.slice(0, 3),
    total: items.length,
    warning: items.filter((item) => item.severity === "warning").length,
    watch: items.filter((item) => item.status === "watch").length
  };
}

function notification(overrides: Partial<AdminNotification> = {}): AdminNotification {
  return {
    category: "launch_readiness",
    createdAt: "2026-06-14T00:00:00.000Z",
    entityId: "launch_check_unit",
    entityType: "implementation_step",
    id: "notification_unit",
    message: "Risk remediation needed.",
    severity: "critical",
    status: "unread",
    tenantId: "tenant_unit",
    title: "Risk remediation: Launch blocker",
    ...overrides
  };
}

function createStateFile(overrides: Partial<EnterpriseStateFile> = {}): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: "2026-06-15T00:00:00.000Z",
    snapshot: {
      ...enterpriseSnapshot,
      adminNotifications: [],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_unit"
      }
    },
    auditLog: [],
    ...overrides
  };
}

function auditEntry(input: {
  action: AuditAction;
  actor: { id: string; name: string; tenantId: string };
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_unit",
    metadata: input.metadata,
    tenantId: input.actor.tenantId
  };
}

describe("enterprise risk remediation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects malformed risk remediation plan input before mutation state access", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(createStateFile())
    );
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk()]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          updateState
        },
        request: {
          includeWatchItems: "yes",
          note: "Unsafe\u0000note",
          notifyOwners: "no",
          riskIds: ["../risk_escape", "../risk_escape"],
          tenantId: "tenant_escape"
        } as unknown as CreateRiskRemediationPlanInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise risk remediation plan input is invalid"),
      status: 400
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed risk remediation actors before mutation state access", async () => {
    const actor = {
      id: "user_owner",
      name: "Owner\u0000",
      tenantId: "tenant_unit"
    };
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(createStateFile())
    );
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk()]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: {
          id: auditActor.id,
          name: auditActor.name,
          tenantId: auditActor.tenantId
        },
        entityId,
        entityType,
        metadata
      })
    );

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          updateState
        },
        request: { notifyOwners: true }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise risk remediation actor is invalid"),
      status: 400
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant base snapshots before risk remediation state mutation", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const baseSnapshot = {
      ...createStateFile().snapshot,
      tenant: {
        ...createStateFile().snapshot.tenant,
        id: "tenant_other"
      }
    };
    const updateState = vi.fn(async () => {
      throw new Error("Cross-tenant base snapshots must not reach JSON mutation.");
    });
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk()]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          updateState
        },
        request: { notifyOwners: true }
      })
    ).rejects.toMatchObject({
      message: "Risk remediation base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant live snapshots before risk remediation audit persistence", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const crossTenantState = createStateFile({
      snapshot: {
        ...createStateFile().snapshot,
        tenant: {
          ...createStateFile().snapshot.tenant,
          id: "tenant_other"
        }
      }
    });
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(crossTenantState)
    );
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk()]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          updateState
        },
        request: { notifyOwners: true }
      })
    ).rejects.toMatchObject({
      message: "Risk remediation live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("maps risk categories and entity types into notification metadata", () => {
    expect(riskNotificationCategory("launch")).toBe("launch_readiness");
    expect(riskNotificationCategory("capacity")).toBe("billing");
    expect(riskNotificationCategory("customer_health")).toBe("customer_success");
    expect(riskNotificationCategory("data_governance")).toBe("policy");
    expect(riskNotificationEntityType("plan_limit_event")).toBe("plan_limit");
    expect(riskNotificationEntityType("launch_readiness_check")).toBe("implementation_step");
    expect(riskNotificationEntityType("sso_configuration")).toBe("enterprise");
    expect(riskNotificationEntityType("unknown")).toBeUndefined();
  });

  it("selects explicit risks or open/critical/watch risks with a hard cap", () => {
    const items = Array.from({ length: 14 }, (_, index) =>
      risk({
        id: `risk_${index}`,
        severity: index === 13 ? "info" : "warning",
        status: index % 2 === 0 ? "open" : "watch"
      })
    );

    expect(selectRiskRemediationItems(register(items), { includeWatchItems: true })).toHaveLength(12);
    expect(selectRiskRemediationItems(register(items), { riskIds: ["risk_13"] })).toEqual([
      expect.objectContaining({ id: "risk_13" })
    ]);
    expect(selectRiskRemediationItems(register(items), { includeWatchItems: false }).every(
      (item) => item.status === "open" || item.severity === "critical"
    )).toBe(true);
  });

  it("builds remediation plans with linked notifications and de-duplicated sequence", () => {
    const selectedRisks = [
      risk({
        id: "risk_launch",
        recommendedAction: "Clear the launch blocker."
      }),
      risk({
        category: "billing",
        entityId: "plan_event_unit",
        entityType: "plan_limit_event",
        id: "risk_billing",
        recommendedAction: "Clear the launch blocker.",
        severity: "warning",
        title: "Capacity warning"
      })
    ];
    const plan = buildRiskRemediationPlan({
      actor: { id: "user_owner", name: "Owner", tenantId: "tenant_unit" },
      existingNotifications: [notification()],
      notifications: [],
      note: " Review during renewal. ",
      selectedRisks,
      snapshot: {
        ...enterpriseSnapshot,
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_unit"
        }
      }
    });

    expect(plan).toMatchObject({
      tenantId: "tenant_unit",
      createdById: "user_owner",
      createdByName: "Owner",
      selectedRiskCount: 2,
      critical: 1,
      warning: 1,
      info: 0,
      notificationsCreated: 0,
      note: "Review during renewal."
    });
    expect(plan.actions[0]).toMatchObject({
      riskId: "risk_launch",
      notificationId: "notification_unit"
    });
    expect(plan.recommendedSequence.filter((item) => item === "Clear the launch blocker.")).toHaveLength(1);
  });

  it("builds creation artifacts with de-duplicated owner notifications", () => {
    let notificationCounter = 0;
    const selectedRegister = register([
      risk({ id: "risk_existing" }),
      risk({
        category: "capacity",
        entityId: "capacity_unit",
        entityType: "plan_limit_event",
        id: "risk_capacity",
        severity: "warning",
        status: "watch",
        title: "Capacity warning"
      })
    ]);
    const snapshot = {
      ...enterpriseSnapshot,
      adminNotifications: [notification()],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_unit"
      }
    };
    const artifacts = buildRiskRemediationPlanCreationArtifacts({
      actor: { id: "user_owner", name: "Owner", tenantId: "tenant_unit" },
      idFactory: () => `notification_new_${++notificationCounter}`,
      now: "2026-06-15T00:00:00.000Z",
      planInput: { includeWatchItems: true, note: " Renewal prep. " },
      register: selectedRegister,
      snapshot
    });
    const patched = applyRiskRemediationPlanCreationSnapshotPatch({
      notifications: artifacts.notifications,
      snapshot
    });

    expect(artifacts.selectedRisks.map((item) => item.id)).toEqual([
      "risk_existing",
      "risk_capacity"
    ]);
    expect(artifacts.notifications).toEqual([
      expect.objectContaining({
        category: "billing",
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId: "capacity_unit",
        entityType: "plan_limit",
        id: "notification_new_1",
        severity: "warning",
        title: "Risk remediation: Capacity warning"
      })
    ]);
    expect(artifacts.plan).toMatchObject({
      notificationsCreated: 1,
      selectedRiskCount: 2,
      warning: 1,
      note: "Renewal prep."
    });
    expect(artifacts.plan.actions.map((action) => action.notificationId)).toEqual([
      "notification_unit",
      "notification_new_1"
    ]);
    expect(patched.adminNotifications[0].id).toBe("notification_new_1");
    expect(riskRemediationPlanCreatedAuditMetadata({
      notificationsCreated: artifacts.notifications.length,
      plan: artifacts.plan,
      selectedRiskCount: artifacts.selectedRisks.length,
      shouldNotifyOwners: artifacts.shouldNotifyOwners
    })).toEqual({
      critical: 1,
      notificationsCreated: 1,
      notifyOwners: true,
      selectedRiskCount: 2,
      warning: 1
    });
  });

  it("runs plan creation as a state mutation workflow with audit evidence", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const risks = [risk({ id: "risk_live" })];
    let state = createStateFile();

    const result = await runRiskRemediationPlanCreationWorkflow({
      actor,
      dependencies: {
        buildEnterpriseRiskRegister: () => register(risks),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: auditActor,
            entityId,
            entityType,
            metadata
          }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { includeWatchItems: true, note: " Priority remediation. " }
    });

    expect(result.plan).toMatchObject({
      tenantId: "tenant_unit",
      selectedRiskCount: 1,
      notificationsCreated: 1,
      note: "Priority remediation."
    });
    expect(result.register.items).toEqual(risks);
    expect(state.snapshot.adminNotifications[0]).toMatchObject({
      tenantId: "tenant_unit",
      title: "Risk remediation: Launch blocker"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "risk.remediation_plan.created",
      entityId: "tenant_unit",
      entityType: "enterprise",
      metadata: {
        critical: 1,
        notificationsCreated: 1,
        notifyOwners: true,
        selectedRiskCount: 1,
        warning: 0
      }
    });
  });

  it("uses live state inside the mutation to avoid duplicate risk notifications", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    let state = createStateFile();

    const result = await runRiskRemediationPlanCreationWorkflow({
      actor,
      dependencies: {
        buildEnterpriseRiskRegister: () => register([risk()]),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: auditActor,
            entityId,
            entityType,
            metadata
          }),
        updateState: async (mutator) => {
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              adminNotifications: [notification({ id: "notification_live" })]
            }
          };
          state = mutator(state);
          return state;
        }
      },
      request: { notifyOwners: true }
    });

    expect(result.plan).toMatchObject({
      notificationsCreated: 0,
      selectedRiskCount: 1
    });
    expect(result.plan.actions[0]).toMatchObject({
      notificationId: "notification_live",
      riskId: "risk_unit"
    });
    expect(state.snapshot.adminNotifications).toHaveLength(1);
    expect(state.auditLog[0].metadata).toMatchObject({
      notificationsCreated: 0,
      selectedRiskCount: 1
    });
  });

  it("creates plans from the authoritative base snapshot when file state is stale", async () => {
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const staleState = createStateFile();
    const baseSnapshot = {
      ...staleState.snapshot,
      adminNotifications: [notification({ id: "notification_base" })]
    } as EnterpriseSnapshot;
    const observedSnapshots: EnterpriseSnapshot[] = [];
    let state = staleState;

    const result = await runRiskRemediationPlanCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        buildEnterpriseRiskRegister: (snapshot) => {
          observedSnapshots.push(snapshot);
          return register([risk()]);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: auditActor,
            entityId,
            entityType,
            metadata
          }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { notifyOwners: true }
    });

    expect(observedSnapshots[0].adminNotifications.map((item) => item.id)).toEqual([
      "notification_base"
    ]);
    expect(result.plan).toMatchObject({
      notificationsCreated: 0,
      selectedRiskCount: 1
    });
    expect(result.plan.actions[0]).toMatchObject({
      notificationId: "notification_base",
      riskId: "risk_unit"
    });
    expect(state.snapshot.adminNotifications.map((item) => item.id)).toEqual([
      "notification_base"
    ]);
  });

  it("persists production risk remediation plans through PostgreSQL authority without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const baseSnapshot = createStateFile().snapshot;
    const updateState = vi.fn(async () => {
      throw new Error("Production risk remediation must not update JSON state.");
    });
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk({ id: "risk_production" })]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );
    const persistRiskRemediationPlanToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }) => input.snapshot);

    const result = await runRiskRemediationPlanCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        buildEnterpriseRiskRegister,
        createAuditLogEntry,
        persistRiskRemediationPlanToPostgres,
        updateState
      },
      request: { notifyOwners: true, note: "Production remediation." }
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(persistRiskRemediationPlanToPostgres).toHaveBeenCalledTimes(1);
    const persisted = persistRiskRemediationPlanToPostgres.mock.calls[0][0];
    expect(persisted.auditLog).toEqual([
      expect.objectContaining({
        action: "risk.remediation_plan.created",
        entityId: "tenant_unit",
        entityType: "enterprise",
        metadata: expect.objectContaining({
          notificationsCreated: 1,
          selectedRiskCount: 1
        })
      })
    ]);
    expect(persisted.snapshot.adminNotifications[0]).toMatchObject({
      tenantId: "tenant_unit",
      title: "Risk remediation: Launch blocker"
    });
    expect(result.plan).toMatchObject({
      note: "Production remediation.",
      notificationsCreated: 1,
      selectedRiskCount: 1,
      tenantId: "tenant_unit"
    });
    expect(result.snapshot).toBe(persisted.snapshot);
  });

  it("rejects cross-tenant persisted production risk remediation snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const baseSnapshot = createStateFile().snapshot;
    const updateState = vi.fn(async () => {
      throw new Error("Production risk remediation must not update JSON state.");
    });
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk({ id: "risk_production" })]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );
    const persistRiskRemediationPlanToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_other"
      }
    }));

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          persistRiskRemediationPlanToPostgres,
          updateState
        },
        request: { notifyOwners: true, note: "Production remediation." }
      })
    ).rejects.toMatchObject({
      message: "Persisted risk remediation snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(persistRiskRemediationPlanToPostgres).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseRiskRegister).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production risk remediation state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const actor = { id: "user_owner", name: "Owner", tenantId: "tenant_unit" };
    const updateState = vi.fn(async () => {
      throw new Error("Production risk remediation must not update JSON state.");
    });
    const buildEnterpriseRiskRegister = vi.fn(() => register([risk()]));
    const createAuditLogEntry = vi.fn((
      auditActor: typeof actor,
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry =>
      auditEntry({
        action,
        actor: auditActor,
        entityId,
        entityType,
        metadata
      })
    );

    await expect(
      runRiskRemediationPlanCreationWorkflow({
        actor,
        dependencies: {
          buildEnterpriseRiskRegister,
          createAuditLogEntry,
          updateState
        },
        request: { notifyOwners: true }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative risk remediation plan creation requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegister).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("reconstructs the latest remediation plan from audit evidence", () => {
    const items = [
      risk({ id: "risk_open", status: "open" }),
      risk({ id: "risk_resolved_critical", status: "resolved", severity: "critical" }),
      risk({ id: "risk_watch", status: "watch", severity: "warning" })
    ];
    const auditLog: AuditLogEntry[] = [
      {
        action: "risk.remediation_plan.created",
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId: "risk_plan",
        entityType: "enterprise",
        id: "audit_risk_plan",
        metadata: { selectedRiskCount: 2 },
        tenantId: "tenant_unit"
      }
    ];
    const plan = buildRiskRemediationPlanFromAudit(
      {
        ...enterpriseSnapshot,
        adminNotifications: [notification()],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_unit"
        }
      },
      register(items),
      auditLog
    );

    expect(plan).toMatchObject({
      createdById: "user_owner",
      selectedRiskCount: 2,
      note: "Latest remediation plan reconstructed from audit evidence."
    });
    expect(plan?.actions.map((action) => action.riskId)).toEqual([
      "risk_open",
      "risk_resolved_critical"
    ]);
    expect(buildRiskNotificationKey(notification())).toBe(
      "launch_readiness:implementation_step:launch_check_unit:Risk remediation: Launch blocker"
    );
  });
});
