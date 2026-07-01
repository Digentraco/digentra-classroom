import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  LaunchApprovalGateRequirement,
  LaunchEvidencePacket,
  LaunchWorkOrder,
  OrganizationUnit,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function unit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-20T00:00:00.000Z",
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

function requirement(
  overrides: Partial<LaunchApprovalGateRequirement>
): LaunchApprovalGateRequirement {
  return {
    id: "launch_blockers_clear",
    label: "Launch blockers clear",
    message: "Clear launch blockers.",
    ownerRole: "school_admin",
    status: "blocked",
    ...overrides
  };
}

function launchPacket(
  requirements: LaunchApprovalGateRequirement[]
): LaunchEvidencePacket {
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
    createdAt: "2026-06-20T00:00:00.000Z",
    decisionId: "decision_1",
    entityId: "school_a",
    entityType: "organization_unit",
    id: "violation_repo_target",
    reasons: ["Sensitive topic requires approval."],
    severity: "critical",
    status: "open",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function launchWorkOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    category: "policy_remediation",
    createdAt: "2026-06-20T00:00:00.000Z",
    description: "Resolve launch policy evidence before production rollout.",
    dueAt: "2026-06-21T00:00:00.000Z",
    id: "launch_work_order_repo_update",
    organizationUnitId: "school_a",
    organizationUnitName: "School A",
    priority: "urgent",
    status: "open",
    tenantId: "tenant_unit",
    title: "Resolve launch policy evidence",
    ...overrides
  };
}

function launchWorkOrderSnapshot(
  policyViolations: PolicyViolation[] = [],
  launchWorkOrders: LaunchWorkOrder[] = []
): EnterpriseSnapshot {
  const district = unit({ id: "district", name: "District", type: "district" });
  const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });

  return {
    ...clone(enterpriseSnapshot),
    adminNotifications: [],
    launchWorkOrders,
    organizationUnits: [district, schoolA],
    policyViolations,
    tenant: { ...enterpriseSnapshot.tenant, id: "tenant_unit", name: "Unit Tenant" },
    user: {
      ...enterpriseSnapshot.user,
      id: "owner",
      name: "Owner"
    }
  } as EnterpriseSnapshot;
}

describe("enterprise repository launch work-order PostgreSQL authority", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production launch approval and policy violation work-order creation through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const targetViolation = violation();
    const approvalSnapshot = launchWorkOrderSnapshot();
    const policySnapshot = launchWorkOrderSnapshot([targetViolation]);
    const launchRequirements = [
      requirement({ id: "requirement_repo_blocked", status: "blocked" }),
      requirement({ id: "requirement_repo_required", status: "required" })
    ];
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production launch work-order creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch work-order creation must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error(
        "Production launch work-order creation must not use operational mirror fallback."
      );
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterpriseEvidenceBuilders", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseEvidenceBuilders")>();

      return {
        ...original,
        buildEnterpriseLaunchEvidencePacket: vi.fn(
          (snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => ({
            ...launchPacket(launchRequirements),
            auditTrail: auditLog,
            tenantId: snapshot.tenant.id,
            tenantName: snapshot.tenant.name
          })
        )
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const {
      createLaunchApprovalWorkOrders,
      createPolicyViolationWorkOrders
    } = await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };

    const approval = await createLaunchApprovalWorkOrders(
      {
        note: "Production approval work orders"
      },
      actor,
      approvalSnapshot
    );
    const policy = await createPolicyViolationWorkOrders(
      {
        note: "Production policy remediation",
        violationIds: [targetViolation.id]
      },
      actor,
      policySnapshot
    );

    expect(approval.workOrders).toHaveLength(2);
    expect(policy.workOrders).toHaveLength(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(2);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[0][0].launchWorkOrders.map(
        (workOrder) => workOrder.sourceApprovalRequirementId
      )
    ).toEqual(["requirement_repo_blocked", "requirement_repo_required"]);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[0][1].map(
        (entry) => entry.action
      )
    ).toEqual([
      "launch.approval_work_orders.created",
      "launch.work_order.created",
      "launch.work_order.created"
    ]);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[1][0].launchWorkOrders[0]
    ).toMatchObject({
      sourcePolicyViolationId: targetViolation.id
    });
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[1][1].map(
        (entry) => entry.action
      )
    ).toEqual([
      "policy.violation.work_orders.created",
      "launch.work_order.created"
    ]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("writes production district launch unit actions through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const baseSnapshot = launchWorkOrderSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production district launch unit action must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production district launch unit action must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error(
        "Production district launch unit action must not use operational mirror fallback."
      );
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const { applyDistrictLaunchUnitAction } = await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };

    const result = await applyDistrictLaunchUnitAction(
      {
        action: "pause_unit",
        note: "Pause production launch until readiness evidence clears.",
        organizationUnitId: "school_a"
      },
      actor,
      baseSnapshot
    );

    expect(result.snapshot.organizationUnits.find((unit) => unit.id === "school_a")).toMatchObject({
      status: "paused"
    });
    expect(result.workOrder).toMatchObject({
      organizationUnitId: "school_a",
      sourceAction: "pause_unit"
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        launchWorkOrders: [
          expect.objectContaining({
            organizationUnitId: "school_a",
            sourceAction: "pause_unit"
          })
        ],
        tenant: expect.objectContaining({ id: "tenant_unit" })
      }),
      [
        expect.objectContaining({
          action: "district_launch.unit_action",
          entityType: "organization_unit"
        }),
        expect.objectContaining({
          action: "launch.work_order.created",
          entityType: "launch_work_order"
        })
      ]
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });

  it("writes production launch work-order updates and policy violation status updates through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const linkedViolation = violation({ id: "violation_linked_update" });
    const statusViolation = violation({ id: "violation_status_update" });
    const linkedWorkOrder = launchWorkOrder({
      id: "launch_work_order_linked_update",
      sourcePolicyViolationId: linkedViolation.id
    });
    const workOrderSnapshot = launchWorkOrderSnapshot(
      [linkedViolation],
      [linkedWorkOrder]
    );
    const policySnapshot = launchWorkOrderSnapshot([statusViolation]);
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production launch work-order child updates must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch work-order child updates must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const persistEnterpriseOperationalCollectionDeltaToPostgres = vi.fn(
      async (input: { snapshot: EnterpriseSnapshot }) => input.snapshot
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error(
        "Production launch work-order child updates must not use operational result mirror fallback."
      );
    });
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error(
        "Production launch work-order child updates must not use operational snapshot mirror fallback."
      );
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres,
        persistEnterpriseOperationalCollectionDeltaToPostgres
      };
    });

    const { updateLaunchWorkOrder, updatePolicyViolationStatus } =
      await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };

    const workOrderResult = await updateLaunchWorkOrder(
      {
        id: linkedWorkOrder.id,
        note: "Resolved with production launch evidence.",
        status: "completed"
      },
      actor,
      workOrderSnapshot
    );
    const policyResult = await updatePolicyViolationStatus(
      statusViolation.id,
      {
        resolutionNote: "Production policy evidence attached.",
        status: "resolved"
      },
      actor,
      policySnapshot
    );

    expect(workOrderResult.launchWorkOrders[0]).toMatchObject({
      completedAt: "2026-06-20T12:00:00.000Z",
      id: linkedWorkOrder.id,
      status: "completed"
    });
    expect(workOrderResult.policyViolations[0]).toMatchObject({
      id: linkedViolation.id,
      status: "resolved"
    });
    expect(policyResult.policyViolations[0]).toMatchObject({
      id: statusViolation.id,
      resolutionNote: "Production policy evidence attached.",
      status: "resolved"
    });
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "launch.work_order.updated",
          entityType: "launch_work_order"
        }),
        expect.objectContaining({
          action: "policy.violation.resolved",
          entityType: "policy_violation"
        })
      ],
      collections: [
        { field: "launchWorkOrders", recordType: "launch_work_order" },
        { field: "policyViolations", recordType: "policy_violation" },
        { field: "adminNotifications", recordType: "admin_notification" }
      ],
      previousSnapshot: workOrderSnapshot,
      snapshot: expect.objectContaining({
        launchWorkOrders: [
          expect.objectContaining({
            id: linkedWorkOrder.id,
            status: "completed"
          })
        ],
        policyViolations: [
          expect.objectContaining({
            id: linkedViolation.id,
            status: "resolved"
          })
        ]
      })
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls[0][1].map(
        (entry) => entry.action
      )
    ).toEqual(["policy.violation.resolved"]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("hardens production policy readiness through PostgreSQL child writers without final mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const targetViolation = violation({ id: "violation_policy_readiness_parent" });
    const baseSnapshot = launchWorkOrderSnapshot([targetViolation]);
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production policy readiness parent must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production policy readiness parent must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const persistEnterpriseOperationalCollectionDeltaToPostgres = vi.fn(
      async (input: { snapshot: EnterpriseSnapshot }) => input.snapshot
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error(
        "Production policy readiness parent must not use operational result mirror fallback."
      );
    });
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error(
        "Production policy readiness parent must not use operational snapshot mirror fallback."
      );
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_policy_readiness_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres,
        persistEnterpriseOperationalCollectionDeltaToPostgres
      };
    });

    const { hardenEnterprisePolicyReadiness } = await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };

    const result = await hardenEnterprisePolicyReadiness(
      { note: "Policy readiness evidence complete." },
      actor,
      baseSnapshot
    );

    expect(result.createdWorkOrderIds).toHaveLength(1);
    expect(result.completedWorkOrderIds).toEqual(result.createdWorkOrderIds);
    expect(result.resolvedViolationIds).toEqual([targetViolation.id]);
    expect(result.openPolicyViolations).toBe(0);
    expect(result.snapshot.policyViolations[0]).toMatchObject({
      id: targetViolation.id,
      resolutionNote: expect.stringContaining("Policy readiness evidence complete."),
      status: "resolved"
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls.map((call) =>
        call[1].map((entry) => entry.action)
      )
    ).toEqual([["policy.violation.work_orders.created", "launch.work_order.created"]]);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "launch.work_order.updated",
          entityType: "launch_work_order"
        }),
        expect.objectContaining({
          action: "policy.violation.resolved",
          entityType: "policy_violation"
        })
      ],
      collections: [
        { field: "launchWorkOrders", recordType: "launch_work_order" },
        { field: "policyViolations", recordType: "policy_violation" },
        { field: "adminNotifications", recordType: "admin_notification" }
      ],
      previousSnapshot: expect.objectContaining({
        policyViolations: [expect.objectContaining({ id: targetViolation.id })]
      }),
      snapshot: expect.objectContaining({
        policyViolations: [
          expect.objectContaining({
            id: targetViolation.id,
            status: "resolved"
          })
        ]
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });

  it("writes production tenant launch activation and sign-off through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const seedSnapshot = launchWorkOrderSnapshot();
    const baseSnapshot = {
      ...seedSnapshot,
      customerSuccessPlan: {
        ...seedSnapshot.customerSuccessPlan,
        lifecycleStage: "implementation",
        updatedAt: "2026-06-20T00:00:00.000Z"
      },
      launchReadiness: {
        blockers: 0,
        checks: [],
        completedRequiredSteps: 1,
        generatedAt: "2026-06-20T00:00:00.000Z",
        ready: true,
        requiredSteps: 1,
        warnings: 0
      },
      tenant: {
        ...seedSnapshot.tenant,
        status: "implementation"
      }
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production tenant launch lifecycle must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant launch lifecycle must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error(
        "Production tenant launch lifecycle must not use operational snapshot mirror fallback."
      );
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_launch_lifecycle_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });
    vi.doMock("./enterpriseEvidenceBuilders", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseEvidenceBuilders")>();

      return {
        ...original,
        buildEnterpriseLaunchEvidencePacket: (
          snapshot: EnterpriseSnapshot,
          auditLog: AuditLogEntry[]
        ): LaunchEvidencePacket =>
          ({
            approvalGate: {
              criticalRisks: 0,
              launchBlockers: 0,
              recommendedActions: [],
              remediationActions: 0,
              requiredApproverRoles: ["owner"],
              requirements: [],
              status: "clear",
              warnings: 0
            },
            auditTrail: auditLog,
            customerSuccessHandoff: {
              lifecycleStage: snapshot.customerSuccessPlan.lifecycleStage
            },
            launchReadiness: snapshot.launchReadiness,
            launchStatus: "ready_for_signoff",
            ownerSignOff: auditLog.some(
              (entry) => entry.action === "tenant.launch.signed_off"
            )
              ? {
                  criticalRisksAcknowledged: true,
                  required: true,
                  signedOffAt: "2026-06-20T12:00:00.000Z",
                  signedOffById: "owner",
                  signedOffByName: "Owner",
                  status: "signed_off",
                  warningsAcknowledged: true
                }
              : {
                  criticalRisksAcknowledged: false,
                  required: true,
                  status: "ready",
                  warningsAcknowledged: false
                },
            tenantId: "tenant_unit"
          }) as unknown as LaunchEvidencePacket,
        buildEnterpriseRiskRegister: () => ({
          critical: 0,
          generatedAt: "2026-06-20T12:00:00.000Z",
          info: 0,
          items: [],
          open: 0,
          resolved: 0,
          tenantId: "tenant_unit",
          topRisks: [],
          total: 0,
          warning: 0,
          watch: 0
        })
      };
    });
    vi.doMock("./enterpriseRiskRemediation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRiskRemediation")>();

      return {
        ...original,
        buildRiskRemediationPlanFromAudit: () => undefined
      };
    });

    const { activateTenantLaunch, signOffTenantLaunch } =
      await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };

    const activatedSnapshot = await activateTenantLaunch(
      actor,
      { acknowledgeWarnings: true },
      baseSnapshot
    );
    const signOffPacket = await signOffTenantLaunch(
      {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        note: "Production launch approved."
      },
      actor,
      activatedSnapshot
    );

    expect(activatedSnapshot.tenant.status).toBe("active");
    expect(signOffPacket.ownerSignOff.status).toBe("signed_off");
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(2);
    expect(
      mirrorEnterpriseOperationalStateToPostgres.mock.calls.map((call) =>
        call[1].map((entry) => entry.action)
      )
    ).toEqual([
      ["tenant.launch.activated"],
      ["tenant.launch.signed_off"]
    ]);
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
