import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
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
