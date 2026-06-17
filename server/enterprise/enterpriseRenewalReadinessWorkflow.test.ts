import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseReportExport,
  HardenEnterpriseAdoptionReadinessInput,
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
});
