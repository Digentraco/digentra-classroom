import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseReportExport,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseRenewalReadinessInput,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runEnterpriseRenewalReadinessHardeningWorkflow,
  findNewReportExportId,
  renewalReadinessNote,
  renewalReportExportTypes,
  runRenewalReadinessWorkflow,
  type EnterpriseRenewalReadinessHardeningDependencies,
  type RenewalReadinessActor
} from "./enterpriseRenewalReadinessWorkflow";
import { buildEnterpriseRenewalEvidencePacket } from "./enterpriseRenewalEvidence";
import {
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseRiskRegister,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateFile(snapshot: EnterpriseSnapshot = clone(enterpriseSnapshot)): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-15T00:00:00.000Z"
  };
}

const actor: RenewalReadinessActor = {
  id: "user_001",
  name: "Aylin Demir",
  roles: ["owner"],
  tenantId: enterpriseSnapshot.tenant.id
};

describe("enterprise renewal readiness workflow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds default renewal notes and export type order", () => {
    expect(renewalReadinessNote({ actorName: "Aylin Demir", note: "  Custom note  " })).toBe(
      "Custom note"
    );
    expect(renewalReadinessNote({ actorName: "Aylin Demir" })).toBe(
      "Renewal evidence readiness hardened by Aylin Demir."
    );
    expect(renewalReportExportTypes()).toEqual([
      "renewal_evidence",
      "procurement_readiness",
      "trust_evidence"
    ]);
  });

  it("rejects malformed renewal readiness workflow input before state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const createEnterpriseReportExport = vi.fn(async () => clone(enterpriseSnapshot));
    const reviewTenantHealth = vi.fn(async () => clone(enterpriseSnapshot));
    const updateCustomerSuccessMilestone = vi.fn(async () => clone(enterpriseSnapshot));
    const updateLaunchWorkOrder = vi.fn(async () => clone(enterpriseSnapshot));

    await expect(
      runRenewalReadinessWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createEnterpriseReportExport,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        note: "Renewal hardening",
        request: {
          completeOpenWorkOrders: "yes",
          exportFormat: "xlsx",
          lmsIntegrationId: "../lms_unit",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseRenewalReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise renewal readiness hardening input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
  });

  it("rejects malformed renewal readiness workflow notes before state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const createEnterpriseReportExport = vi.fn(async () => clone(enterpriseSnapshot));
    const reviewTenantHealth = vi.fn(async () => clone(enterpriseSnapshot));
    const updateCustomerSuccessMilestone = vi.fn(async () => clone(enterpriseSnapshot));
    const updateLaunchWorkOrder = vi.fn(async () => clone(enterpriseSnapshot));

    await expect(
      runRenewalReadinessWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createEnterpriseReportExport,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        note: "Unsafe\u0000renewal note",
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise renewal readiness note input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant renewal workflow calls before child mutations", async () => {
    const crossTenantSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant renewal workflow scope rejected");
    });
    const loadState = vi.fn(async () => stateFile(crossTenantSnapshot));
    const createEnterpriseReportExport = vi.fn(async () => {
      throw new Error("createEnterpriseReportExport should not run for cross-tenant renewal workflow.");
    });
    const reviewTenantHealth = vi.fn(async () => {
      throw new Error("reviewTenantHealth should not run for cross-tenant renewal workflow.");
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant renewal workflow.");
    });
    const updateLaunchWorkOrder = vi.fn(async () => {
      throw new Error("updateLaunchWorkOrder should not run for cross-tenant renewal workflow.");
    });

    await expect(
      runRenewalReadinessWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createEnterpriseReportExport,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        note: "Renewal hardening",
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal workflow scope rejected");

    expect(loadState).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
  });

  it("rejects malformed top-level renewal readiness input before child workflows", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const createEnterpriseReportExport = vi.fn(async () => clone(enterpriseSnapshot));
    const reviewTenantHealth = vi.fn(async () => clone(enterpriseSnapshot));
    const updateCustomerSuccessMilestone = vi.fn(async () => clone(enterpriseSnapshot));
    const updateLaunchWorkOrder = vi.fn(async () => clone(enterpriseSnapshot));
    const hardenEnterpriseAdoptionReadiness = vi.fn(async () => {
      throw new Error("adoption readiness should not run for invalid renewal input");
    });
    const buildEnterpriseRenewalEvidencePacketSpy = vi.fn(buildEnterpriseRenewalEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);
    const buildEnterpriseRiskRegisterSpy = vi.fn(buildEnterpriseRiskRegister);

    await expect(
      runEnterpriseRenewalReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseRenewalEvidencePacket: buildEnterpriseRenewalEvidencePacketSpy,
          buildEnterpriseRiskRegister: buildEnterpriseRiskRegisterSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createEnterpriseReportExport,
          hardenEnterpriseAdoptionReadiness,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        request: {
          exportFormat: "xlsx",
          note: "Unsafe\u0000renewal note",
          publishAssignments: "later",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseRenewalReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise renewal readiness hardening input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(hardenEnterpriseAdoptionReadiness).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
    expect(buildEnterpriseRenewalEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegisterSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant top-level renewal hardening before adoption workflow", async () => {
    const crossTenantSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant renewal hardening scope rejected");
    });
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for base-snapshot cross-tenant renewal hardening.");
    });
    const createEnterpriseReportExport = vi.fn(async () => {
      throw new Error("createEnterpriseReportExport should not run for cross-tenant renewal hardening.");
    });
    const reviewTenantHealth = vi.fn(async () => {
      throw new Error("reviewTenantHealth should not run for cross-tenant renewal hardening.");
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant renewal hardening.");
    });
    const updateLaunchWorkOrder = vi.fn(async () => {
      throw new Error("updateLaunchWorkOrder should not run for cross-tenant renewal hardening.");
    });
    const hardenEnterpriseAdoptionReadiness = vi.fn(async () => {
      throw new Error("hardenEnterpriseAdoptionReadiness should not run for cross-tenant renewal hardening.");
    });
    const buildEnterpriseRenewalEvidencePacketSpy = vi.fn(buildEnterpriseRenewalEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);
    const buildEnterpriseRiskRegisterSpy = vi.fn(buildEnterpriseRiskRegister);

    await expect(
      runEnterpriseRenewalReadinessHardeningWorkflow({
        actor,
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseRenewalEvidencePacket: buildEnterpriseRenewalEvidencePacketSpy,
          buildEnterpriseRiskRegister: buildEnterpriseRiskRegisterSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createEnterpriseReportExport,
          hardenEnterpriseAdoptionReadiness,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal hardening scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(hardenEnterpriseAdoptionReadiness).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
    expect(buildEnterpriseRenewalEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegisterSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant renewal workflow base snapshots before state access", async () => {
    const crossTenantSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant renewal workflow baseline rejected");
    });
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant renewal workflow baseline.");
    });
    const createEnterpriseReportExport = vi.fn(async () => {
      throw new Error("createEnterpriseReportExport should not run for cross-tenant renewal workflow baseline.");
    });
    const reviewTenantHealth = vi.fn(async () => {
      throw new Error("reviewTenantHealth should not run for cross-tenant renewal workflow baseline.");
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant renewal workflow baseline.");
    });
    const updateLaunchWorkOrder = vi.fn(async () => {
      throw new Error("updateLaunchWorkOrder should not run for cross-tenant renewal workflow baseline.");
    });

    await expect(
      runRenewalReadinessWorkflow({
        actor,
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          createEnterpriseReportExport,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        note: "Renewal hardening",
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal workflow baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(loadState).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(reviewTenantHealth).not.toHaveBeenCalled();
    expect(createEnterpriseReportExport).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant renewal report export snapshots before report merging", async () => {
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: []
      },
      launchWorkOrders: [],
      reportExports: []
    };
    const crossTenantSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant renewal report export snapshot rejected");
      }
    });
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for renewal report export base snapshots.");
    });
    const createEnterpriseReportExport = vi.fn(async () => crossTenantSnapshot);
    const reviewTenantHealth = vi.fn(async () => baseSnapshot);
    const updateCustomerSuccessMilestone = vi.fn();
    const updateLaunchWorkOrder = vi.fn();

    await expect(
      runRenewalReadinessWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createEnterpriseReportExport,
          loadState,
          reviewTenantHealth,
          updateCustomerSuccessMilestone,
          updateLaunchWorkOrder
        },
        note: "Renewal hardening",
        request: {
          completeOpenWorkOrders: false,
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal report export snapshot rejected");

    expect(createEnterpriseReportExport).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
  });

  it("rejects cross-tenant adoption readiness snapshots before renewal workflow", async () => {
    const baseSnapshot = clone(enterpriseSnapshot);
    const crossTenantSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant renewal adoption snapshot rejected");
      }
    });
    const hardenEnterpriseAdoptionReadiness = vi.fn(async () => ({
      completedMilestoneIds: [],
      launchApproval: {} as never,
      launchEvidence: {} as never,
      procurementReadiness: {} as never,
      publishedAssignmentIds: [],
      skippedAssignmentIds: [],
      snapshot: crossTenantSnapshot,
      trustEvidence: {} as never
    } as never));
    const updateLaunchWorkOrder = vi.fn(async () => {
      throw new Error("updateLaunchWorkOrder should not run for cross-tenant renewal adoption snapshots.");
    });
    const buildEnterpriseRenewalEvidencePacketSpy = vi.fn(buildEnterpriseRenewalEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);
    const buildEnterpriseRiskRegisterSpy = vi.fn(buildEnterpriseRiskRegister);

    await expect(
      runEnterpriseRenewalReadinessHardeningWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseRenewalEvidencePacket: buildEnterpriseRenewalEvidencePacketSpy,
          buildEnterpriseRiskRegister: buildEnterpriseRiskRegisterSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createEnterpriseReportExport: vi.fn(),
          hardenEnterpriseAdoptionReadiness,
          loadState: vi.fn(async () => stateFile(baseSnapshot)),
          reviewTenantHealth: vi.fn(),
          updateCustomerSuccessMilestone: vi.fn(),
          updateLaunchWorkOrder
        },
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal adoption snapshot rejected");

    expect(hardenEnterpriseAdoptionReadiness).toHaveBeenCalledTimes(1);
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(buildEnterpriseRenewalEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegisterSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant renewal latest state before evidence packets", async () => {
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: []
      },
      launchWorkOrders: [],
      reportExports: []
    };
    const crossTenantLatestState = stateFile({
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    });
    const assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant renewal latest state rejected");
      }
    });
    const buildEnterpriseRenewalEvidencePacketSpy = vi.fn(buildEnterpriseRenewalEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);
    const buildEnterpriseRiskRegisterSpy = vi.fn(buildEnterpriseRiskRegister);

    await expect(
      runEnterpriseRenewalReadinessHardeningWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseRenewalEvidencePacket: buildEnterpriseRenewalEvidencePacketSpy,
          buildEnterpriseRiskRegister: buildEnterpriseRiskRegisterSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createEnterpriseReportExport: vi.fn(async () => baseSnapshot),
          hardenEnterpriseAdoptionReadiness: vi.fn(async () => ({
            completedMilestoneIds: [],
            launchApproval: {} as never,
            launchEvidence: {} as never,
            procurementReadiness: {} as never,
            publishedAssignmentIds: [],
            skippedAssignmentIds: [],
            snapshot: baseSnapshot,
            trustEvidence: {} as never
          } as never)),
          loadState: vi.fn(async () => crossTenantLatestState),
          reviewTenantHealth: vi.fn(async () => baseSnapshot),
          updateCustomerSuccessMilestone: vi.fn(),
          updateLaunchWorkOrder: vi.fn()
        },
        request: {
          completeOpenWorkOrders: false,
          exportFormat: "json"
        }
      })
    ).rejects.toThrow("cross-tenant renewal latest state rejected");

    expect(buildEnterpriseRenewalEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseRiskRegisterSpy).not.toHaveBeenCalled();
  });

  it("completes renewal work orders, milestone, health review, and report exports", async () => {
    let state = stateFile({
      ...clone(enterpriseSnapshot),
      reportExports: [
        {
          completedAt: "2026-06-14T00:00:00.000Z",
          createdAt: "2026-06-14T00:00:00.000Z",
          format: "json",
          id: "report_existing",
          periodEnd: "2026-06-14T00:00:00.000Z",
          periodStart: "2026-06-01T00:00:00.000Z",
          recordCount: 1,
          reportType: "renewal_evidence",
          requestedById: actor.id,
          requestedByName: actor.name,
          status: "completed",
          tenantId: enterpriseSnapshot.tenant.id
        }
      ],
      launchWorkOrders: [
        {
          ...clone(enterpriseSnapshot.launchWorkOrders[0]),
          id: "work_order_open",
          status: "open"
        },
        {
          ...clone(enterpriseSnapshot.launchWorkOrders[1]),
          id: "work_order_completed",
          status: "completed"
        }
      ]
    });
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => state);
    const updateLaunchWorkOrder = vi.fn(async (input) => {
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          launchWorkOrders: state.snapshot.launchWorkOrders.map((workOrder) =>
            workOrder.id === input.id ? { ...workOrder, status: input.status ?? workOrder.status } : workOrder
          )
        }
      };

      return state.snapshot;
    });
    const updateCustomerSuccessMilestone = vi.fn(async (input) => {
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          customerSuccessPlan: {
            ...state.snapshot.customerSuccessPlan,
            milestones: state.snapshot.customerSuccessPlan.milestones.map((milestone) =>
              milestone.id === input.id
                ? { ...milestone, status: input.status, note: input.note }
                : milestone
            )
          }
        }
      };

      return state.snapshot;
    });
    const reviewTenantHealth = vi.fn(async () => state.snapshot);
    const createEnterpriseReportExport = vi.fn(async (input) => {
      const exportRecord: EnterpriseReportExport = {
        completedAt: "2026-06-15T00:00:00.000Z",
        createdAt: "2026-06-15T00:00:00.000Z",
        format: input.format,
        id: `report_${input.reportType}`,
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-06-01T00:00:00.000Z",
        recordCount: 1,
        reportType: input.reportType,
        requestedById: actor.id,
        requestedByName: actor.name,
        status: "completed",
        tenantId: enterpriseSnapshot.tenant.id
      };
      state = {
        ...state,
        snapshot: {
          ...state.snapshot,
          reportExports: [exportRecord, ...state.snapshot.reportExports]
        }
      };

      return state.snapshot;
    });
    const result = await runRenewalReadinessWorkflow({
      actor,
      dependencies: {
        assertTenantScoped,
        createEnterpriseReportExport,
        loadState,
        reviewTenantHealth,
        updateCustomerSuccessMilestone,
        updateLaunchWorkOrder
      },
      note: "Renewal hardening",
      request: {
        exportFormat: "csv"
      }
    });

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, enterpriseSnapshot.tenant.id);
    expect(updateLaunchWorkOrder).toHaveBeenCalledTimes(1);
    expect(updateLaunchWorkOrder).toHaveBeenCalledWith(
      {
        id: "work_order_open",
        note: "Renewal hardening",
        status: "completed"
      },
      actor,
      expect.objectContaining({
        launchWorkOrders: expect.arrayContaining([
          expect.objectContaining({ id: "work_order_open" })
        ])
      })
    );
    expect(updateCustomerSuccessMilestone).toHaveBeenCalledWith(
      {
        id: "success_renewal_packet",
        note: "Renewal hardening",
        status: "completed"
      },
      actor,
      expect.objectContaining({
        customerSuccessPlan: expect.objectContaining({
          tenantId: enterpriseSnapshot.tenant.id
        })
      })
    );
    expect(reviewTenantHealth).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({
        tenant: expect.objectContaining({ id: enterpriseSnapshot.tenant.id })
      })
    );
    expect(createEnterpriseReportExport).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({
      completedMilestoneIds: ["success_renewal_packet"],
      completedWorkOrderIds: ["work_order_open"],
      reportExportIds: [
        "report_renewal_evidence",
        "report_procurement_readiness",
        "report_trust_evidence"
      ]
    });
  });

  it("finds only report exports created after the pre-export snapshot", () => {
    const beforeIds = new Set(["report_old"]);

    expect(
      findNewReportExportId({
        beforeIds,
        reportType: "renewal_evidence",
        snapshot: {
          ...clone(enterpriseSnapshot),
          reportExports: [
            {
              completedAt: "2026-06-15T00:00:00.000Z",
              createdAt: "2026-06-15T00:00:00.000Z",
              format: "json",
              id: "report_new",
              periodEnd: "2026-06-15T00:00:00.000Z",
              periodStart: "2026-06-01T00:00:00.000Z",
              recordCount: 1,
              reportType: "renewal_evidence",
              requestedById: actor.id,
              requestedByName: actor.name,
              status: "completed",
              tenantId: enterpriseSnapshot.tenant.id
            },
            {
              completedAt: "2026-06-14T00:00:00.000Z",
              createdAt: "2026-06-14T00:00:00.000Z",
              format: "json",
              id: "report_old",
              periodEnd: "2026-06-14T00:00:00.000Z",
              periodStart: "2026-06-01T00:00:00.000Z",
              recordCount: 1,
              reportType: "renewal_evidence",
              requestedById: actor.id,
              requestedByName: actor.name,
              status: "completed",
              tenantId: enterpriseSnapshot.tenant.id
            }
          ]
        }
      })
    ).toBe("report_new");
  });

  it("runs top-level renewal hardening with adoption defaults and evidence packets", async () => {
    let state = stateFile(clone(enterpriseSnapshot));
    let adoptionInput: HardenEnterpriseAdoptionReadinessInput | undefined;
    const adoptionResult = {
      completedMilestoneIds: [],
      launchApproval: {} as never,
      launchEvidence: {} as never,
      procurementReadiness: {} as never,
      publishedAssignmentIds: [],
      skippedAssignmentIds: [],
      snapshot: state.snapshot,
      trustEvidence: {} as never
    } as never;
    const dependencies: EnterpriseRenewalReadinessHardeningDependencies = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseRenewalEvidencePacket,
      buildEnterpriseRiskRegister,
      buildEnterpriseTrustEvidencePacket,
      createEnterpriseReportExport: async (input) => {
        const exportRecord: EnterpriseReportExport = {
          completedAt: "2026-06-15T00:00:00.000Z",
          createdAt: "2026-06-15T00:00:00.000Z",
          format: input.format,
          id: `report_top_${input.reportType}`,
          periodEnd: "2026-06-15T00:00:00.000Z",
          periodStart: "2026-06-01T00:00:00.000Z",
          recordCount: 1,
          reportType: input.reportType,
          requestedById: actor.id,
          requestedByName: actor.name,
          status: "completed",
          tenantId: enterpriseSnapshot.tenant.id
        };
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            reportExports: [exportRecord, ...state.snapshot.reportExports]
          }
        };

        return state.snapshot;
      },
      hardenEnterpriseAdoptionReadiness: async (input) => {
        adoptionInput = input;
        return adoptionResult;
      },
      loadState: async () => state,
      reviewTenantHealth: async () => undefined,
      updateCustomerSuccessMilestone: async (input) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            customerSuccessPlan: {
              ...state.snapshot.customerSuccessPlan,
              milestones: state.snapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          }
        };

        return state.snapshot;
      },
      updateLaunchWorkOrder: async () => undefined
    };

    const result = await runEnterpriseRenewalReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: {
        completeOpenWorkOrders: false,
        exportFormat: "json",
        note: "Renewal top-level note"
      }
    });

    expect(adoptionInput).toMatchObject({
      completeTeacherEnablement: true,
      note: "Renewal top-level note",
      publishAssignments: true
    });
    expect(adoptionInput).not.toHaveProperty("completeOpenWorkOrders");
    expect(adoptionInput).not.toHaveProperty("exportFormat");
    expect(result.adoptionReadiness).toBe(adoptionResult);
    expect(result.reportExportIds).toEqual([
      "report_top_renewal_evidence",
      "report_top_procurement_readiness",
      "report_top_trust_evidence"
    ]);
    expect(result.renewalEvidence.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(result.procurementReadiness.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(result.trustEvidence.tenantId).toBe(enterpriseSnapshot.tenant.id);
  });

  it("runs top-level renewal hardening from the authoritative base snapshot when file state is stale", async () => {
    const staleSnapshot = {
      ...clone(enterpriseSnapshot),
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: []
      },
      launchWorkOrders: [],
      reportExports: []
    };
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: [
          {
            ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[0]),
            id: "success_renewal_packet",
            status: "in_progress" as const
          }
        ]
      },
      launchWorkOrders: [
        {
          ...clone(enterpriseSnapshot.launchWorkOrders[0]),
          id: "work_order_renewal_unit",
          status: "open" as const
        }
      ],
      reportExports: []
    };
    let state = stateFile(staleSnapshot);
    const adoptionBaseSnapshots: EnterpriseSnapshot[] = [];
    const workOrderBaseSnapshots: EnterpriseSnapshot[] = [];
    const milestoneBaseSnapshots: EnterpriseSnapshot[] = [];
    const healthBaseSnapshots: EnterpriseSnapshot[] = [];
    const reportBaseSnapshots: EnterpriseSnapshot[] = [];
    const dependencies: EnterpriseRenewalReadinessHardeningDependencies = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseRenewalEvidencePacket,
      buildEnterpriseRiskRegister,
      buildEnterpriseTrustEvidencePacket,
      createEnterpriseReportExport: async (input, exportActor, base) => {
        const snapshot = base ?? state.snapshot;
        reportBaseSnapshots.push(clone(snapshot));
        const exportRecord: EnterpriseReportExport = {
          completedAt: "2026-06-15T00:00:00.000Z",
          createdAt: "2026-06-15T00:00:00.000Z",
          format: input.format,
          id: `report_authoritative_${input.reportType}`,
          periodEnd: "2026-06-15T00:00:00.000Z",
          periodStart: "2026-06-01T00:00:00.000Z",
          recordCount: 1,
          reportType: input.reportType,
          requestedById: exportActor.id,
          requestedByName: exportActor.name,
          status: "completed",
          tenantId: enterpriseSnapshot.tenant.id
        };
        state = {
          ...state,
          snapshot: {
            ...snapshot,
            reportExports: [exportRecord, ...snapshot.reportExports]
          }
        };

        return state.snapshot;
      },
      hardenEnterpriseAdoptionReadiness: async (_input, _adoptionActor, base) => {
        const snapshot = base ?? state.snapshot;
        adoptionBaseSnapshots.push(clone(snapshot));

        return {
          completedMilestoneIds: [],
          launchApproval: {} as never,
          launchEvidence: {} as never,
          procurementReadiness: {} as never,
          publishedAssignmentIds: [],
          skippedAssignmentIds: [],
          snapshot,
          trustEvidence: {} as never
        } as never;
      },
      loadState: async () => state,
      reviewTenantHealth: async (healthActor, base) => {
        const snapshot = base ?? state.snapshot;
        healthBaseSnapshots.push(clone(snapshot));
        state = {
          ...state,
          snapshot: {
            ...snapshot,
            tenantHealth: {
              ...snapshot.tenantHealth,
              reviewedByName: healthActor.name
            }
          }
        };

        return state.snapshot;
      },
      updateCustomerSuccessMilestone: async (input, _milestoneActor, base) => {
        const snapshot = base ?? state.snapshot;
        milestoneBaseSnapshots.push(clone(snapshot));
        state = {
          ...state,
          snapshot: {
            ...snapshot,
            customerSuccessPlan: {
              ...snapshot.customerSuccessPlan,
              milestones: snapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          }
        };

        return state.snapshot;
      },
      updateLaunchWorkOrder: async (input, _workOrderActor, base) => {
        const snapshot = base ?? state.snapshot;
        workOrderBaseSnapshots.push(clone(snapshot));
        state = {
          ...state,
          snapshot: {
            ...snapshot,
            launchWorkOrders: snapshot.launchWorkOrders.map((workOrder) =>
              workOrder.id === input.id
                ? { ...workOrder, status: input.status ?? workOrder.status, note: input.note }
                : workOrder
            )
          }
        };

        return state.snapshot;
      }
    };

    const result = await runEnterpriseRenewalReadinessHardeningWorkflow({
      actor,
      baseSnapshot,
      dependencies,
      request: {
        exportFormat: "json",
        note: "Renewal from authoritative postgres"
      }
    });

    expect(adoptionBaseSnapshots[0].launchWorkOrders).toEqual([
      expect.objectContaining({ id: "work_order_renewal_unit" })
    ]);
    expect(workOrderBaseSnapshots[0].customerSuccessPlan.milestones).toEqual([
      expect.objectContaining({ id: "success_renewal_packet" })
    ]);
    expect(milestoneBaseSnapshots[0].launchWorkOrders).toEqual([
      expect.objectContaining({ id: "work_order_renewal_unit", status: "completed" })
    ]);
    expect(healthBaseSnapshots[0].customerSuccessPlan.milestones).toEqual([
      expect.objectContaining({ id: "success_renewal_packet", status: "completed" })
    ]);
    expect(reportBaseSnapshots[1].reportExports.map((report) => report.id)).toEqual([
      "report_authoritative_renewal_evidence"
    ]);
    expect(result.completedWorkOrderIds).toEqual(["work_order_renewal_unit"]);
    expect(result.completedMilestoneIds).toEqual(["success_renewal_packet"]);
    expect(result.reportExportIds).toEqual([
      "report_authoritative_renewal_evidence",
      "report_authoritative_procurement_readiness",
      "report_authoritative_trust_evidence"
    ]);
    expect(result.snapshot.launchWorkOrders[0]).toMatchObject({
      id: "work_order_renewal_unit",
      status: "completed"
    });
    expect(result.snapshot.customerSuccessPlan.milestones[0]).toMatchObject({
      id: "success_renewal_packet",
      status: "completed"
    });
    expect(result.snapshot.tenantHealth.reviewedByName).toBe(actor.name);
    expect(result.snapshot.reportExports.map((report) => report.id)).toEqual([
      "report_authoritative_trust_evidence",
      "report_authoritative_procurement_readiness",
      "report_authoritative_renewal_evidence"
    ]);
  });

  it("builds production renewal evidence from PostgreSQL authority without final JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "tenant.health.reviewed",
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["owner"],
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId: enterpriseSnapshot.tenant.id,
        entityType: "enterprise",
        id: "audit_base_renewal",
        tenantId: enterpriseSnapshot.tenant.id
      }
    ];
    const baseSnapshot = {
      ...clone(enterpriseSnapshot),
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: [
          {
            ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[0]),
            id: "success_renewal_packet",
            status: "completed" as const
          }
        ]
      },
      launchWorkOrders: [],
      reportExports: []
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production renewal readiness must not load JSON state.");
    });
    const buildEnterpriseRenewalEvidencePacket = vi.fn((snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => ({
      tenantId: snapshot.tenant.id,
      auditEvidenceCount: auditLog.length
    } as never));
    const buildEnterpriseProcurementReadinessPacket = vi.fn((snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => ({
      tenantId: snapshot.tenant.id,
      auditEvidenceCount: auditLog.length
    } as never));
    const buildEnterpriseTrustEvidencePacket = vi.fn((snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) => ({
      tenantId: snapshot.tenant.id,
      auditEvidenceCount: auditLog.length
    } as never));
    const dependencies: EnterpriseRenewalReadinessHardeningDependencies = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseRenewalEvidencePacket,
      buildEnterpriseRiskRegister: vi.fn(() => ({ items: [] }) as never),
      buildEnterpriseTrustEvidencePacket,
      createEnterpriseReportExport: async (input, exportActor, base) => {
        const snapshot = base ?? baseSnapshot;
        const exportRecord: EnterpriseReportExport = {
          completedAt: "2026-06-15T00:00:00.000Z",
          createdAt: "2026-06-15T00:00:00.000Z",
          format: input.format,
          id: `report_production_${input.reportType}`,
          periodEnd: "2026-06-15T00:00:00.000Z",
          periodStart: "2026-06-01T00:00:00.000Z",
          recordCount: 1,
          reportType: input.reportType,
          requestedById: exportActor.id,
          requestedByName: exportActor.name,
          status: "completed",
          tenantId: enterpriseSnapshot.tenant.id
        };

        return {
          ...snapshot,
          reportExports: [exportRecord, ...snapshot.reportExports]
        };
      },
      hardenEnterpriseAdoptionReadiness: async (_input, _adoptionActor, base) => ({
        completedMilestoneIds: [],
        launchApproval: {} as never,
        launchEvidence: {} as never,
        procurementReadiness: {} as never,
        publishedAssignmentIds: [],
        skippedAssignmentIds: [],
        snapshot: base ?? baseSnapshot,
        trustEvidence: {} as never
      } as never),
      loadState,
      reviewTenantHealth: async (_healthActor, base) => base ?? baseSnapshot,
      updateCustomerSuccessMilestone: async () => {
        throw new Error("Renewal milestone should already be complete.");
      },
      updateLaunchWorkOrder: async () => {
        throw new Error("Renewal work orders should be skipped.");
      }
    };

    const result = await runEnterpriseRenewalReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies,
      request: {
        completeOpenWorkOrders: false,
        exportFormat: "json",
        note: "Production renewal evidence."
      }
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(buildEnterpriseRenewalEvidencePacket).toHaveBeenCalledWith(
      result.snapshot,
      baseAuditLog,
      undefined,
      dependencies.buildEnterpriseRiskRegister
    );
    expect(buildEnterpriseProcurementReadinessPacket).toHaveBeenCalledWith(
      result.snapshot,
      baseAuditLog
    );
    expect(buildEnterpriseTrustEvidencePacket).toHaveBeenCalledWith(
      result.snapshot,
      baseAuditLog
    );
    expect(result.reportExportIds).toEqual([
      "report_production_renewal_evidence",
      "report_production_procurement_readiness",
      "report_production_trust_evidence"
    ]);
  });

  it("requires PostgreSQL-backed base snapshots before production renewal readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    const loadState = vi.fn(async () => {
      throw new Error("Production renewal readiness must not load JSON state.");
    });
    const dependencies: EnterpriseRenewalReadinessHardeningDependencies = {
      assertTenantScoped: vi.fn(),
      buildEnterpriseProcurementReadinessPacket: vi.fn(() => ({} as never)),
      buildEnterpriseRenewalEvidencePacket: vi.fn(() => ({} as never)),
      buildEnterpriseRiskRegister: vi.fn(() => ({ items: [] }) as never),
      buildEnterpriseTrustEvidencePacket: vi.fn(() => ({} as never)),
      createEnterpriseReportExport: vi.fn(async () => clone(enterpriseSnapshot)),
      hardenEnterpriseAdoptionReadiness: vi.fn(async () => ({
        snapshot: clone(enterpriseSnapshot)
      }) as never),
      loadState,
      reviewTenantHealth: vi.fn(async () => clone(enterpriseSnapshot)),
      updateCustomerSuccessMilestone: vi.fn(async () => clone(enterpriseSnapshot)),
      updateLaunchWorkOrder: vi.fn(async () => clone(enterpriseSnapshot))
    };

    await expect(
      runEnterpriseRenewalReadinessHardeningWorkflow({
        actor,
        dependencies,
        request: {
          exportFormat: "json"
        }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative renewal readiness hardening requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(dependencies.hardenEnterpriseAdoptionReadiness).not.toHaveBeenCalled();
    expect(dependencies.createEnterpriseReportExport).not.toHaveBeenCalled();
  });
});
