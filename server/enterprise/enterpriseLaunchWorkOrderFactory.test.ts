import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  DistrictLaunchUnitActionInput,
  EnterpriseIncident,
  EnterpriseSnapshot,
  LaunchApprovalGateRequirement,
  LaunchEvidencePacket,
  OrganizationUnit,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyDistrictLaunchUnitActionSnapshotPatch,
  applyLaunchWorkOrderCreationSnapshotPatch,
  buildDistrictLaunchUnitActionNotification,
  buildIncidentWorkOrder,
  buildLaunchApprovalWorkOrderArtifacts,
  buildLaunchApprovalRequirementWorkOrder,
  buildLaunchWorkOrderForUnitAction,
  buildPolicyViolationWorkOrderArtifacts,
  buildPolicyViolationWorkOrder,
  districtLaunchUnitActionAuditMetadata,
  districtLaunchUnitActionNextStatus,
  districtLaunchWorkOrderCreatedAuditMetadata,
  incidentNotificationSeverity,
  incidentOwnerRole,
  incidentPriority,
  launchApprovalWorkOrderCategory,
  launchApprovalWorkOrderCreatedAuditMetadata,
  launchApprovalWorkOrdersCreatedAuditMetadata,
  policyViolationWorkOrderCreatedAuditMetadata,
  policyViolationWorkOrdersCreatedAuditMetadata,
  runDistrictLaunchUnitActionWorkflow,
  runLaunchApprovalWorkOrderCreationWorkflow,
  runPolicyViolationWorkOrderCreationWorkflow,
  selectLaunchApprovalRequirementsForWorkOrders,
  selectPolicyViolationsForWorkOrders,
  policyViolationWorkOrderUnit
} from "./enterpriseLaunchWorkOrderFactory";

const now = new Date("2026-06-14T12:00:00.000Z");
const actor = {
  id: "user_owner",
  name: "Owner User",
  organizationUnitId: "school_a",
  roles: ["owner" as const],
  tenantId: "tenant_unit"
};

function unit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeBands: [],
    id: "unit",
    name: "Unit",
    status: "active",
    studentLimit: 500,
    teacherSeatLimit: 50,
    tenantId: "tenant_unit",
    type: "school",
    ...overrides
  };
}

function snapshotFixture(): EnterpriseSnapshot {
  const district = unit({ id: "district", name: "District", type: "district" });
  const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });
  const schoolB = unit({ id: "school_b", name: "School B", parentId: district.id });

  return {
    organizationUnits: [district, schoolA, schoolB],
    tenant: { id: "tenant_unit", name: "Unit Tenant" }
  } as EnterpriseSnapshot;
}

function incident(overrides: Partial<EnterpriseIncident> = {}): EnterpriseIncident {
  return {
    category: "availability",
    createdAt: now.toISOString(),
    description: "API outage",
    dueAt: "2026-06-14T13:00:00.000Z",
    id: "incident_1",
    impact: "Teachers cannot generate packets.",
    ownerName: "Incident Owner",
    ownerRole: "school_admin",
    ownerUserId: "incident_owner",
    runbookSteps: [],
    severity: "sev1",
    status: "open",
    tenantId: "tenant_unit",
    timeline: [],
    title: "API outage",
    updatedAt: now.toISOString(),
    ...overrides
  };
}

function requirement(overrides: Partial<LaunchApprovalGateRequirement> = {}): LaunchApprovalGateRequirement {
  return {
    id: "launch_blockers_clear",
    label: "Launch blockers clear",
    message: "Clear launch blockers.",
    ownerRole: "school_admin",
    status: "blocked",
    ...overrides
  };
}

function launchPacket(requirements: LaunchApprovalGateRequirement[]): LaunchEvidencePacket {
  return {
    approvalGate: {
      criticalRisks: 0,
      launchBlockers: requirements.filter((item) => item.status === "blocked").length,
      recommendedActions: [],
      remediationActions: 0,
      requiredApproverRoles: ["owner"],
      requirements,
      status: "blocked",
      warnings: requirements.filter((item) => item.status === "required").length
    },
    auditTrail: [],
    launchStatus: "blocked",
    tenantId: "tenant_unit",
    tenantName: "Unit Tenant"
  } as unknown as LaunchEvidencePacket;
}

function violation(overrides: Partial<PolicyViolation> = {}): PolicyViolation {
  return {
    action: "resource.generate",
    actorId: "actor_1",
    actorName: "Policy Actor",
    createdAt: now.toISOString(),
    decisionId: "decision_1",
    entityId: "school_b",
    entityType: "organization_unit",
    id: "violation_1",
    reasons: ["Sensitive topic requires approval."],
    severity: "critical",
    status: "open",
    tenantId: "tenant_unit",
    ...overrides
  };
}

describe("enterprise launch work-order factory", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("maps incident severity and category into launch ownership defaults", () => {
    expect(incidentPriority("sev1")).toBe("urgent");
    expect(incidentPriority("sev2")).toBe("high");
    expect(incidentPriority("sev4")).toBe("normal");
    expect(incidentNotificationSeverity("sev1")).toBe("critical");
    expect(incidentNotificationSeverity("sev3")).toBe("warning");
    expect(incidentOwnerRole("ai_safety")).toBe("curriculum_lead");
    expect(incidentOwnerRole("availability")).toBe("school_admin");
  });

  it("builds incident work orders from incident response metadata", () => {
    const workOrder = buildIncidentWorkOrder({
      actor,
      incident: incident({ notificationId: "notification_1" }),
      snapshot: snapshotFixture()
    });

    expect(workOrder).toMatchObject({
      category: "incident_response",
      organizationUnitId: "school_a",
      organizationUnitName: "School A",
      priority: "urgent",
      sourceNotificationId: "notification_1",
      status: "open",
      title: "Incident response: API outage"
    });
    expect(workOrder.description).toContain("Teachers cannot generate packets.");
  });

  it("builds unit action work orders with action-specific status, due date, and priority", () => {
    const triage = buildLaunchWorkOrderForUnitAction(
      { action: "open_review_triage", organizationUnitId: "school_a" },
      snapshotFixture().organizationUnits[1],
      actor,
      now.toISOString(),
      "notification_review"
    );
    const activation = buildLaunchWorkOrderForUnitAction(
      { action: "activate_unit", organizationUnitId: "school_a", note: "Approved by launch owner." },
      snapshotFixture().organizationUnits[1],
      actor,
      now.toISOString()
    );

    expect(triage).toMatchObject({
      category: "review_triage",
      dueAt: "2026-06-15T12:00:00.000Z",
      priority: "urgent",
      sourceNotificationId: "notification_review",
      status: "open"
    });
    expect(activation).toMatchObject({
      category: "unit_activation",
      completedAt: now.toISOString(),
      description: "Approved by launch owner.",
      dueAt: now.toISOString(),
      priority: "high",
      status: "completed"
    });
  });

  it("builds unit action notifications, snapshot patches, and audit metadata", () => {
    const snapshot = {
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const targetUnit = snapshot.organizationUnits.find((item) => item.id === "school_a");

    if (!targetUnit) {
      throw new Error("Expected school fixture.");
    }

    const actionInput = {
      action: "create_capacity_plan" as const,
      note: "  Prepare staffing plan. ",
      organizationUnitId: targetUnit.id
    };
    const notification = buildDistrictLaunchUnitActionNotification({
      actionInput,
      actor,
      idFactory: () => "notification_capacity_unit",
      now: now.toISOString(),
      unit: targetUnit
    });
    const workOrder = buildLaunchWorkOrderForUnitAction(
      actionInput,
      targetUnit,
      actor,
      now.toISOString(),
      notification?.id
    );
    const patched = applyDistrictLaunchUnitActionSnapshotPatch({
      nextStatus: districtLaunchUnitActionNextStatus(actionInput.action),
      notification,
      now: now.toISOString(),
      snapshot,
      unitId: targetUnit.id,
      workOrder
    });

    expect(notification).toMatchObject({
      category: "billing",
      entityId: "school_a",
      entityType: "organization_unit",
      id: "notification_capacity_unit",
      message: "Prepare staffing plan.",
      title: "Capacity plan needed for School A"
    });
    expect(districtLaunchUnitActionNextStatus("pause_unit")).toBe("paused");
    expect(patched.adminNotifications[0]).toBe(notification);
    expect(patched.launchWorkOrders[0]).toBe(workOrder);
    expect(patched.organizationUnits.find((item) => item.id === "school_a")?.status).toBe("active");
    expect(
      districtLaunchUnitActionAuditMetadata({
        actionInput,
        nextStatus: undefined,
        notification,
        previousStatus: targetUnit.status,
        unit: targetUnit,
        workOrder
      })
    ).toEqual({
      action: "create_capacity_plan",
      nextStatus: "active",
      note: "Prepare staffing plan.",
      notificationId: "notification_capacity_unit",
      organizationUnitName: "School A",
      previousStatus: "active",
      workOrderId: workOrder.id
    });
    expect(
      districtLaunchWorkOrderCreatedAuditMetadata({
        actionInput,
        unit: targetUnit,
        workOrder
      })
    ).toEqual({
      action: "create_capacity_plan",
      category: "capacity_plan",
      organizationUnitId: "school_a",
      priority: "high",
      status: "open"
    });
  });

  it("runs district launch unit actions with scoped persistence and audit", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        ...snapshotFixture(),
        adminNotifications: [],
        approvals: [],
        classrooms: [],
        launchWorkOrders: [],
        reviewTasks: [],
        aiSafetyEvaluations: [],
        students: []
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runDistrictLaunchUnitActionWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        action: "pause_unit",
        note: "Pause until procurement signs off.",
        organizationUnitId: "school_a"
      }
    });

    expect(result.workOrder).toMatchObject({
      category: "unit_activation",
      status: "completed",
      sourceAction: "pause_unit"
    });
    expect(result.snapshot.organizationUnits.find((unit) => unit.id === "school_a")).toMatchObject({
      status: "paused"
    });
    expect(
      result.console.unitSummaries.some((unit) => unit.organizationUnitId === "school_a")
    ).toBe(true);
    expect(state.auditLog).toHaveLength(2);
    expect(state.auditLog[0]).toMatchObject({
      action: "district_launch.unit_action",
      entityId: "school_a",
      metadata: {
        action: "pause_unit",
        nextStatus: "paused"
      }
    });
    expect(state.auditLog[1]).toMatchObject({
      action: "launch.work_order.created",
      entityType: "launch_work_order"
    });
  });

  it("rejects malformed district launch unit action input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid district launch input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid district launch input");
    });

    await expect(
      runDistrictLaunchUnitActionWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          action: "delete_unit",
          note: "Invalid\u0000note",
          organizationUnitId: "../school_a"
        } as unknown as DistrictLaunchUnitActionInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("runs district launch unit actions from the authoritative base snapshot when file state is stale", async () => {
    const staleSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: [],
      organizationUnits: [snapshotFixture().organizationUnits[0]]
    } as EnterpriseSnapshot;
    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: staleSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runDistrictLaunchUnitActionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        action: "pause_unit",
        note: "Pause from authoritative launch console.",
        organizationUnitId: "school_b"
      }
    });

    expect(result.snapshot.organizationUnits.find((unit) => unit.id === "school_b")).toMatchObject({
      status: "paused"
    });
    expect(result.workOrder).toMatchObject({
      organizationUnitId: "school_b",
      sourceAction: "pause_unit"
    });
    expect(state.snapshot.organizationUnits.map((unit) => unit.id)).toEqual([
      "district",
      "school_a",
      "school_b"
    ]);
    expect(state.snapshot.launchWorkOrders[0]).toMatchObject({
      organizationUnitId: "school_b"
    });
  });

  it("persists production district launch unit actions through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production district launch unit action must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production district launch unit action must not update JSON state.");
    });
    const persistDistrictLaunchUnitActionToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => input.snapshot
    );

    const result = await runDistrictLaunchUnitActionWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistDistrictLaunchUnitActionToPostgres,
        updateState
      },
      request: {
        action: "pause_unit",
        note: "Pause production rollout until procurement evidence clears.",
        organizationUnitId: "school_b"
      }
    });

    expect(result.snapshot.organizationUnits.find((unit) => unit.id === "school_b")).toMatchObject({
      status: "paused"
    });
    expect(result.workOrder).toMatchObject({
      organizationUnitId: "school_b",
      sourceAction: "pause_unit"
    });
    expect(persistDistrictLaunchUnitActionToPostgres).toHaveBeenCalledTimes(1);
    expect(
      persistDistrictLaunchUnitActionToPostgres.mock.calls[0][0].auditLog.map(
        (entry) => entry.action
      )
    ).toEqual([
      "district_launch.unit_action",
      "launch.work_order.created"
    ]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production district launch unit actions", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production district launch unit action must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production district launch unit action must not update JSON state.");
    });

    await expect(
      runDistrictLaunchUnitActionWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistDistrictLaunchUnitActionToPostgres: vi.fn(),
          updateState
        },
        request: {
          action: "pause_unit",
          organizationUnitId: "school_b"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative district launch unit action requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    await expect(
      runDistrictLaunchUnitActionWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          action: "pause_unit",
          organizationUnitId: "school_b"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative district launch unit action persistence is required in production.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("builds approval gate work orders using requirement status and evidence", () => {
    const workOrder = buildLaunchApprovalRequirementWorkOrder({
      actor,
      now: now.toISOString(),
      notificationId: "notification_approval",
      requirement: requirement({ evidence: "Two blockers remain." }),
      snapshot: snapshotFixture()
    });

    expect(launchApprovalWorkOrderCategory(requirement({ id: "tenant_activation" }))).toBe("unit_activation");
    expect(workOrder).toMatchObject({
      category: "review_triage",
      dueAt: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "school_a",
      priority: "urgent",
      sourceApprovalRequirementId: "launch_blockers_clear",
      sourceNotificationId: "notification_approval",
      status: "open"
    });
    expect(workOrder.description).toContain("Evidence: Two blockers remain.");
  });

  it("plans and builds approval gate work-order batches", () => {
    const existingWorkOrder = buildLaunchApprovalRequirementWorkOrder({
      actor,
      now: now.toISOString(),
      notificationId: "notification_existing",
      requirement: requirement({ id: "requirement_existing" }),
      snapshot: snapshotFixture()
    });
    const planned = selectLaunchApprovalRequirementsForWorkOrders({
      existingWorkOrders: [existingWorkOrder],
      requirements: [
        requirement({ id: "requirement_existing" }),
        requirement({ id: "requirement_new", status: "required" }),
        requirement({ id: "requirement_met", status: "met" })
      ]
    });
    const artifacts = buildLaunchApprovalWorkOrderArtifacts({
      actor,
      notificationIdFactory: (item) => `notification_${item.id}`,
      now: now.toISOString(),
      requirements: planned.requirementsToCreate,
      snapshot: snapshotFixture()
    });
    const patched = applyLaunchWorkOrderCreationSnapshotPatch({
      notifications: artifacts.notifications,
      snapshot: {
        ...snapshotFixture(),
        adminNotifications: [],
        launchWorkOrders: []
      } as EnterpriseSnapshot,
      workOrders: artifacts.workOrders
    });

    expect(planned.skippedRequirementIds).toEqual(["requirement_existing"]);
    expect(planned.requirementsToCreate.map((item) => item.id)).toEqual(["requirement_new"]);
    expect(artifacts.notifications[0]).toMatchObject({
      category: "launch_readiness",
      entityId: artifacts.workOrders[0].id,
      entityType: "launch_work_order",
      id: "notification_requirement_new"
    });
    expect(patched.launchWorkOrders[0]).toBe(artifacts.workOrders[0]);
    expect(launchApprovalWorkOrdersCreatedAuditMetadata({
      approvalGateStatus: "approval_required",
      requirementsToCreate: planned.requirementsToCreate,
      skippedRequirementIds: planned.skippedRequirementIds,
      workOrders: artifacts.workOrders
    })).toEqual({
      approvalGateStatus: "approval_required",
      created: 1,
      requirementIds: "requirement_new",
      skipped: 1
    });
    expect(launchApprovalWorkOrderCreatedAuditMetadata(artifacts.workOrders[0])).toMatchObject({
      category: artifacts.workOrders[0].category,
      sourceApprovalRequirementId: "requirement_new",
      status: "open"
    });
  });

  it("runs launch approval work-order creation through injected enterprise dependencies", async () => {
    const snapshot = {
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const requirements = [
      requirement({ id: "requirement_blocked", status: "blocked" }),
      requirement({ id: "requirement_required", status: "required" }),
      requirement({ id: "requirement_met", status: "met" })
    ];
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot,
      updatedAt: now.toISOString()
    };

    const result = await runLaunchApprovalWorkOrderCreationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseLaunchEvidencePacket: (packetSnapshot, auditLog) => ({
          ...launchPacket(requirements),
          auditTrail: auditLog,
          tenantId: packetSnapshot.tenant.id,
          tenantName: packetSnapshot.tenant.name
        }),
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "Prepare launch approval packet."
      }
    });

    expect(result.workOrders).toHaveLength(2);
    expect(result.skippedRequirementIds).toEqual([]);
    expect(result.snapshot.launchWorkOrders).toHaveLength(2);
    expect(result.snapshot.adminNotifications).toHaveLength(2);
    expect(result.queue.total).toBe(2);
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "launch.approval_work_orders.created",
      "launch.work_order.created",
      "launch.work_order.created"
    ]);
    expect(state.auditLog[0]).toMatchObject({
      entityType: "enterprise",
      metadata: {
        approvalGateStatus: "blocked",
        created: 2,
        requirementIds: "requirement_blocked,requirement_required",
        skipped: 0
      }
    });
  });

  it("persists production launch approval work-order creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const requirements = [
      requirement({ id: "requirement_prod_blocked", status: "blocked" }),
      requirement({ id: "requirement_prod_required", status: "required" })
    ];
    const loadState = vi.fn(async () => {
      throw new Error("Production approval work-order creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production approval work-order creation must not update JSON state.");
    });
    const persistLaunchWorkOrderCreationToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => input.snapshot
    );

    const result = await runLaunchApprovalWorkOrderCreationWorkflow({
      actor,
      baseAuditLog: [],
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseLaunchEvidencePacket: (packetSnapshot, auditLog) => ({
          ...launchPacket(requirements),
          auditTrail: auditLog,
          tenantId: packetSnapshot.tenant.id,
          tenantName: packetSnapshot.tenant.name
        }),
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistLaunchWorkOrderCreationToPostgres,
        updateState
      },
      request: {
        note: "Prepare production launch approval packet."
      }
    });

    expect(result.workOrders).toHaveLength(2);
    expect(result.snapshot.launchWorkOrders).toHaveLength(2);
    expect(result.snapshot.adminNotifications).toHaveLength(2);
    expect(persistLaunchWorkOrderCreationToPostgres).toHaveBeenCalledTimes(1);
    expect(
      persistLaunchWorkOrderCreationToPostgres.mock.calls[0][0].auditLog.map(
        (entry) => entry.action
      )
    ).toEqual([
      "launch.approval_work_orders.created",
      "launch.work_order.created",
      "launch.work_order.created"
    ]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed launch approval work-order input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid approval work-order input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid approval work-order input");
    });

    await expect(
      runLaunchApprovalWorkOrderCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseLaunchEvidencePacket: vi.fn(),
          canManageAllLaunchWorkOrders: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          note: "Prepare approval packet.\u0007",
          tenantId: "tenant_injected"
        } as unknown as CreateLaunchApprovalWorkOrdersInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("creates launch approval work orders from the authoritative base snapshot when file state is stale", async () => {
    const existingWorkOrder = buildLaunchApprovalRequirementWorkOrder({
      actor,
      now: now.toISOString(),
      notificationId: "notification_existing",
      requirement: requirement({ id: "requirement_existing" }),
      snapshot: snapshotFixture()
    });
    const staleSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: []
    } as EnterpriseSnapshot;
    const baseSnapshot = {
      ...staleSnapshot,
      launchWorkOrders: [existingWorkOrder]
    } as EnterpriseSnapshot;
    const requirements = [
      requirement({ id: "requirement_existing", status: "blocked" }),
      requirement({ id: "requirement_new", status: "required" })
    ];
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: staleSnapshot,
      updatedAt: now.toISOString()
    };
    const launchEvidenceSnapshots: EnterpriseSnapshot[] = [];

    const result = await runLaunchApprovalWorkOrderCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        buildEnterpriseLaunchEvidencePacket: (packetSnapshot, auditLog) => {
          launchEvidenceSnapshots.push(packetSnapshot);

          return {
            ...launchPacket(requirements),
            auditTrail: auditLog,
            tenantId: packetSnapshot.tenant.id,
            tenantName: packetSnapshot.tenant.name
          };
        },
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "Prepare authoritative approval packet."
      }
    });

    expect(launchEvidenceSnapshots[0].launchWorkOrders).toEqual([existingWorkOrder]);
    expect(result.skippedRequirementIds).toEqual(["requirement_existing"]);
    expect(result.workOrders).toHaveLength(1);
    expect(result.workOrders[0]).toMatchObject({
      sourceApprovalRequirementId: "requirement_new"
    });
    expect(state.snapshot.launchWorkOrders.map((workOrder) => workOrder.sourceApprovalRequirementId)).toEqual([
      "requirement_new",
      "requirement_existing"
    ]);
  });

  it("builds policy remediation work orders from entity scope and severity", () => {
    const snapshot = snapshotFixture();
    const workOrder = buildPolicyViolationWorkOrder({
      actor,
      now: now.toISOString(),
      notificationId: "notification_policy",
      snapshot,
      violation: violation()
    });

    expect(policyViolationWorkOrderUnit(snapshot, actor, violation()).id).toBe("school_b");
    expect(workOrder).toMatchObject({
      category: "policy_remediation",
      dueAt: "2026-06-15T12:00:00.000Z",
      organizationUnitId: "school_b",
      organizationUnitName: "School B",
      priority: "urgent",
      sourceNotificationId: "notification_policy",
      sourcePolicyViolationId: "violation_1",
      status: "open"
    });
    expect(workOrder.description).toContain("Sensitive topic requires approval.");
  });

  it("plans and builds policy violation work-order batches", () => {
    const existingWorkOrder = buildPolicyViolationWorkOrder({
      actor,
      now: now.toISOString(),
      notificationId: "notification_existing_policy",
      snapshot: snapshotFixture(),
      violation: violation({ id: "violation_existing" })
    });
    const planned = selectPolicyViolationsForWorkOrders({
      existingWorkOrders: [existingWorkOrder],
      requestedViolationIds: new Set(["violation_existing", "violation_new"]),
      violations: [
        violation({ id: "violation_existing" }),
        violation({ id: "violation_new", severity: "warning" }),
        violation({ id: "violation_resolved", status: "resolved" })
      ]
    });
    const artifacts = buildPolicyViolationWorkOrderArtifacts({
      actor,
      notificationIdFactory: (item) => `notification_${item.id}`,
      now: now.toISOString(),
      snapshot: snapshotFixture(),
      violations: planned.violationsToCreate
    });

    expect(planned.skippedViolationIds).toEqual(["violation_existing"]);
    expect(planned.violationsToCreate.map((item) => item.id)).toEqual(["violation_new"]);
    expect(artifacts.notifications[0]).toMatchObject({
      category: "security",
      entityType: "launch_work_order",
      id: "notification_violation_new",
      severity: "warning"
    });
    expect(policyViolationWorkOrdersCreatedAuditMetadata({
      skippedViolationIds: planned.skippedViolationIds,
      violationsToCreate: planned.violationsToCreate,
      workOrders: artifacts.workOrders
    })).toEqual({
      created: 1,
      skipped: 1,
      violationIds: "violation_new"
    });
    expect(policyViolationWorkOrderCreatedAuditMetadata(artifacts.workOrders[0])).toMatchObject({
      category: "policy_remediation",
      sourcePolicyViolationId: "violation_new",
      status: "open"
    });
  });

  it("runs policy violation work-order creation through injected enterprise dependencies", async () => {
    const targetViolation = violation({ id: "violation_target" });
    const otherViolation = violation({
      id: "violation_other",
      severity: "warning"
    });
    const snapshot = {
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: [],
      policyViolations: [targetViolation, otherViolation]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot,
      updatedAt: now.toISOString()
    };

    const result = await runPolicyViolationWorkOrderCreationWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "Resolve policy evidence.",
        violationIds: [targetViolation.id]
      }
    });

    expect(result.workOrders).toHaveLength(1);
    expect(result.skippedViolationIds).toEqual([]);
    expect(result.workOrders[0]).toMatchObject({
      sourcePolicyViolationId: targetViolation.id,
      status: "open"
    });
    expect(result.snapshot.launchWorkOrders).toHaveLength(1);
    expect(result.snapshot.adminNotifications).toHaveLength(1);
    expect(result.queue.total).toBe(1);
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "policy.violation.work_orders.created",
      "launch.work_order.created"
    ]);
    expect(state.auditLog[0]).toMatchObject({
      entityType: "enterprise",
      metadata: {
        created: 1,
        skipped: 0,
        violationIds: targetViolation.id
      }
    });
  });

  it("persists production policy violation work-order creation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const targetViolation = violation({ id: "violation_prod_target" });
    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: [],
      policyViolations: [targetViolation]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production policy violation work-order creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production policy violation work-order creation must not update JSON state.");
    });
    const persistLaunchWorkOrderCreationToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => input.snapshot
    );

    const result = await runPolicyViolationWorkOrderCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistLaunchWorkOrderCreationToPostgres,
        updateState
      },
      request: {
        note: "Resolve production policy evidence.",
        violationIds: [targetViolation.id]
      }
    });

    expect(result.workOrders).toHaveLength(1);
    expect(result.snapshot.launchWorkOrders[0]).toMatchObject({
      sourcePolicyViolationId: targetViolation.id
    });
    expect(persistLaunchWorkOrderCreationToPostgres).toHaveBeenCalledTimes(1);
    expect(
      persistLaunchWorkOrderCreationToPostgres.mock.calls[0][0].auditLog.map(
        (entry) => entry.action
      )
    ).toEqual([
      "policy.violation.work_orders.created",
      "launch.work_order.created"
    ]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production launch work-order creation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...enterpriseSnapshot,
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: [],
      policyViolations: [violation({ id: "violation_prod_guard" })]
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production work-order creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production work-order creation must not update JSON state.");
    });

    await expect(
      runLaunchApprovalWorkOrderCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseLaunchEvidencePacket: vi.fn(),
          canManageAllLaunchWorkOrders: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistLaunchWorkOrderCreationToPostgres: vi.fn(),
          updateState
        },
        request: {
          note: "Prepare approval packet."
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative launch work-order approval creation requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    await expect(
      runPolicyViolationWorkOrderCreationWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          canManageAllLaunchWorkOrders: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          note: "Resolve policy violation.",
          violationIds: ["violation_prod_guard"]
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative launch work-order persistence is required before policy_violation work-order creation in production.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed policy violation work-order input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid policy violation work-order input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid policy violation work-order input");
    });

    await expect(
      runPolicyViolationWorkOrderCreationWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          canManageAllLaunchWorkOrders: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          updateState
        },
        request: {
          note: "Resolve policy violation.",
          violationIds: ["violation_valid", "../violation_escape"]
        } as unknown as CreatePolicyViolationWorkOrdersInput
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("creates policy violation work orders from the authoritative snapshot when file state is stale", async () => {
    const targetViolation = violation({ id: "violation_authoritative" });
    const staleSnapshot = {
      ...snapshotFixture(),
      adminNotifications: [],
      launchWorkOrders: [],
      policyViolations: []
    } as EnterpriseSnapshot;
    const baseSnapshot = {
      ...staleSnapshot,
      policyViolations: [targetViolation]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: staleSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runPolicyViolationWorkOrderCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        canManageAllLaunchWorkOrders: () => true,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "tenant"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "Resolve authoritative policy evidence.",
        violationIds: [targetViolation.id]
      }
    });

    expect(result.workOrders).toHaveLength(1);
    expect(result.workOrders[0]).toMatchObject({
      sourcePolicyViolationId: targetViolation.id,
      status: "open"
    });
    expect(state.snapshot.launchWorkOrders[0]).toMatchObject({
      sourcePolicyViolationId: targetViolation.id
    });
    expect(state.snapshot.policyViolations[0]).toMatchObject({
      id: targetViolation.id
    });
  });
});
