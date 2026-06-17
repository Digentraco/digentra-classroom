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
    });
    const reviewTenantHealth = vi.fn(async () => undefined);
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
      actor
    );
    expect(updateCustomerSuccessMilestone).toHaveBeenCalledWith(
      {
        id: "success_renewal_packet",
        note: "Renewal hardening",
        status: "completed"
      },
      actor
    );
    expect(reviewTenantHealth).toHaveBeenCalledWith(actor);
    expect(createEnterpriseReportExport).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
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
});
