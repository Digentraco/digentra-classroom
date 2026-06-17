import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalRenewalAdoptionReadinessInput,
  defaultLocalRenewalReadinessNote,
  findNewLocalRenewalReportExportId,
  localRenewalReportExportTypes,
  runLocalRenewalReadinessHardening,
  selectLocalRenewalMilestone,
  selectLocalRenewalOpenWorkOrders
} from "./enterpriseLocalRenewalReadiness";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseReportExport,
  EnterpriseRenewalEvidencePacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAdoptionReadinessResult
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function reportExport(overrides: Partial<EnterpriseReportExport>): EnterpriseReportExport {
  return {
    completedAt: "2026-06-18T12:00:00.000Z",
    createdAt: "2026-06-18T12:00:00.000Z",
    format: "json",
    id: "report_default",
    periodEnd: "2026-06-18T12:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    recordCount: 1,
    reportType: "renewal_evidence",
    requestedById: enterpriseSnapshot.user.id,
    requestedByName: enterpriseSnapshot.user.name,
    status: "completed",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

describe("enterprise local renewal readiness", () => {
  it("normalizes the default note and adoption hardening input", () => {
    const adoptionInput = buildLocalRenewalAdoptionReadinessInput(
      {
        completeOpenWorkOrders: false,
        exportFormat: "csv",
        syncAssignmentsToLms: false
      },
      "Renewal hardening."
    );

    expect(defaultLocalRenewalReadinessNote(enterpriseSnapshot)).toBe(
      `Renewal evidence readiness hardened by ${enterpriseSnapshot.user.name}.`
    );
    expect(adoptionInput).toEqual({
      completeTeacherEnablement: true,
      note: "Renewal hardening.",
      publishAssignments: true,
      syncAssignmentsToLms: false
    });
    expect("completeOpenWorkOrders" in adoptionInput).toBe(false);
    expect("exportFormat" in adoptionInput).toBe(false);
  });

  it("selects open launch work orders and the renewal packet milestone", () => {
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      launchWorkOrders: [
        {
          ...enterpriseSnapshot.launchWorkOrders[0],
          id: "work_order_open",
          status: "open"
        },
        {
          ...enterpriseSnapshot.launchWorkOrders[0],
          id: "work_order_completed",
          status: "completed"
        }
      ]
    } satisfies EnterpriseSnapshot;

    expect(selectLocalRenewalOpenWorkOrders(snapshot.launchWorkOrders).map((item) => item.id)).toEqual([
      "work_order_open"
    ]);
    expect(selectLocalRenewalMilestone(snapshot)).toMatchObject({
      id: "success_renewal_packet"
    });
  });

  it("keeps renewal report export order and finds only newly created exports", () => {
    const beforeIds = new Set(["report_old"]);
    const snapshot = {
      ...cloneEnterpriseSnapshot(),
      reportExports: [
        reportExport({
          id: "report_new",
          reportType: "renewal_evidence"
        }),
        reportExport({
          id: "report_old",
          reportType: "renewal_evidence"
        }),
        reportExport({
          id: "report_wrong_type",
          reportType: "trust_evidence"
        })
      ]
    };

    expect(localRenewalReportExportTypes()).toEqual([
      "renewal_evidence",
      "procurement_readiness",
      "trust_evidence"
    ]);
    expect(
      findNewLocalRenewalReportExportId({
        beforeIds,
        reportType: "renewal_evidence",
        snapshot
      })
    ).toBe("report_new");
    expect(
      findNewLocalRenewalReportExportId({
        beforeIds,
        reportType: "procurement_readiness",
        snapshot
      })
    ).toBeUndefined();
  });

  it("runs local renewal readiness through adoption, work orders, milestone, health, and exports", async () => {
    const openWorkOrder = {
      ...enterpriseSnapshot.launchWorkOrders[0],
      id: "work_order_open",
      status: "open"
    } satisfies EnterpriseSnapshot["launchWorkOrders"][number];
    const completedWorkOrder = {
      ...enterpriseSnapshot.launchWorkOrders[0],
      id: "work_order_done",
      status: "completed"
    } satisfies EnterpriseSnapshot["launchWorkOrders"][number];
    let currentSnapshot: EnterpriseSnapshot = {
      ...cloneEnterpriseSnapshot(),
      launchWorkOrders: [openWorkOrder, completedWorkOrder],
      reportExports: [
        reportExport({
          id: "report_existing",
          reportType: "renewal_evidence"
        })
      ],
      customerSuccessPlan: {
        ...cloneEnterpriseSnapshot().customerSuccessPlan,
        milestones: cloneEnterpriseSnapshot().customerSuccessPlan.milestones.map((milestone) =>
          milestone.id === "success_renewal_packet"
            ? {
                ...milestone,
                status: "not_started"
              }
            : milestone
        )
      }
    };
    const adoptionReadiness = {
      completedMilestoneIds: [],
      launchApproval: {} as never,
      launchEvidence: {} as never,
      procurementReadiness: {} as never,
      publishedAssignmentIds: [],
      skippedAssignmentIds: [],
      snapshot: currentSnapshot,
      trustEvidence: {} as never
    } satisfies HardenEnterpriseAdoptionReadinessResult;
    const renewalEvidence = {
      readinessStatus: "ready"
    } as unknown as EnterpriseRenewalEvidencePacket;
    const procurementReadiness = {
      status: "ready"
    } as unknown as EnterpriseProcurementReadinessPacket;
    const trustEvidence = {
      status: "ready"
    } as unknown as EnterpriseTrustEvidencePacket;
    const hardenAdoptionReadiness = vi.fn(async () => adoptionReadiness);
    const updateLaunchWorkOrder = vi.fn(async (input) => {
      currentSnapshot = {
        ...currentSnapshot,
        launchWorkOrders: currentSnapshot.launchWorkOrders.map((workOrder) =>
          workOrder.id === input.id
            ? {
                ...workOrder,
                status: input.status ?? workOrder.status
              }
            : workOrder
        )
      };
      return currentSnapshot;
    });
    const updateCustomerSuccessMilestone = vi.fn(async (input) => {
      currentSnapshot = {
        ...currentSnapshot,
        customerSuccessPlan: {
          ...currentSnapshot.customerSuccessPlan,
          milestones: currentSnapshot.customerSuccessPlan.milestones.map((milestone) =>
            milestone.id === input.id
              ? {
                  ...milestone,
                  note: input.note,
                  status: input.status
                }
              : milestone
          )
        }
      };
      return currentSnapshot;
    });
    const reviewTenantHealth = vi.fn(async () => undefined);
    const createReportExport = vi.fn(async (input) => {
      const exportRecord = reportExport({
        format: input.format,
        id: `report_${input.reportType}`,
        reportType: input.reportType
      });
      currentSnapshot = {
        ...currentSnapshot,
        reportExports: [exportRecord, ...currentSnapshot.reportExports]
      };
      return currentSnapshot;
    });

    const result = await runLocalRenewalReadinessHardening({
      buildProcurementReadiness: () => procurementReadiness,
      buildRenewalEvidence: () => renewalEvidence,
      buildTrustEvidence: () => trustEvidence,
      createReportExport,
      getSnapshot: () => currentSnapshot,
      hardenAdoptionReadiness,
      input: {
        exportFormat: "csv",
        note: " Renewal packet ready. ",
        syncAssignmentsToLms: false
      },
      reviewTenantHealth,
      updateCustomerSuccessMilestone,
      updateLaunchWorkOrder
    });

    expect(hardenAdoptionReadiness).toHaveBeenCalledWith({
      completeTeacherEnablement: true,
      note: "Renewal packet ready.",
      publishAssignments: true,
      syncAssignmentsToLms: false
    });
    expect(updateLaunchWorkOrder).toHaveBeenCalledWith({
      id: "work_order_open",
      note: "Renewal packet ready.",
      status: "completed"
    });
    expect(updateCustomerSuccessMilestone).toHaveBeenCalledWith({
      id: "success_renewal_packet",
      note: "Renewal packet ready.",
      status: "completed"
    });
    expect(reviewTenantHealth).toHaveBeenCalledTimes(1);
    expect(createReportExport).toHaveBeenCalledTimes(3);
    expect(createReportExport).toHaveBeenNthCalledWith(1, {
      format: "csv",
      reportType: "renewal_evidence"
    });
    expect(result).toMatchObject({
      completedMilestoneIds: ["success_renewal_packet"],
      completedWorkOrderIds: ["work_order_open"],
      reportExportIds: [
        "report_renewal_evidence",
        "report_procurement_readiness",
        "report_trust_evidence"
      ],
      adoptionReadiness
    });
    expect(result.renewalEvidence).toBe(renewalEvidence);
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
  });

  it("honors renewal skip flags while still creating export artifacts", async () => {
    const currentSnapshot = cloneEnterpriseSnapshot();
    const createReportExport = vi.fn(async (input) => ({
      ...currentSnapshot,
      reportExports: [
        reportExport({
          id: `report_${input.reportType}`,
          reportType: input.reportType
        }),
        ...currentSnapshot.reportExports
      ]
    }));

    const result = await runLocalRenewalReadinessHardening({
      buildProcurementReadiness: () => ({}) as EnterpriseProcurementReadinessPacket,
      buildRenewalEvidence: () => ({}) as EnterpriseRenewalEvidencePacket,
      buildTrustEvidence: () => ({}) as EnterpriseTrustEvidencePacket,
      createReportExport,
      getSnapshot: () => currentSnapshot,
      hardenAdoptionReadiness: vi.fn(async () => ({
        completedMilestoneIds: [],
        launchApproval: {} as never,
        launchEvidence: {} as never,
        procurementReadiness: {} as never,
        publishedAssignmentIds: [],
        skippedAssignmentIds: [],
        snapshot: currentSnapshot,
        trustEvidence: {} as never
      })),
      input: {
        completeOpenWorkOrders: false
      },
      reviewTenantHealth: vi.fn(async () => undefined),
      updateCustomerSuccessMilestone: vi.fn(async () => currentSnapshot),
      updateLaunchWorkOrder: vi.fn(async () => currentSnapshot)
    });

    expect(result.completedWorkOrderIds).toEqual([]);
    expect(result.reportExportIds).toEqual([
      "report_renewal_evidence",
      "report_procurement_readiness",
      "report_trust_evidence"
    ]);
  });
});
