import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalAdoptionLmsReadinessInput,
  defaultLocalAdoptionReadinessNote,
  localAdoptionReadinessMilestoneIds,
  runLocalAdoptionReadinessHardening,
  selectLocalAdoptionAssignmentsToPrepare,
  selectLocalAdoptionAssignmentsToPublish,
  selectLocalAdoptionLmsIntegration,
  shouldRunLocalAdoptionLmsHardening
} from "./enterpriseLocalAdoptionReadiness";
import { buildLocalAdoptionAssignmentResource } from "./enterpriseLocalAssignmentReadiness";
import type {
  Assignment,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLmsReadinessResult,
  LaunchEvidencePacket,
  LmsIntegration
} from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    ...clone(enterpriseSnapshot.assignments[0]),
    approvalStatus: "pending",
    deliveryStatus: "not_ready",
    id: "assignment_adoption_unit",
    resource: undefined,
    studentVisible: false,
    ...overrides
  };
}

describe("enterprise local adoption readiness", () => {
  it("normalizes default notes and milestone selections", () => {
    expect(defaultLocalAdoptionReadinessNote(enterpriseSnapshot)).toBe(
      `Adoption readiness hardened by ${enterpriseSnapshot.user.name}.`
    );
    expect(Array.from(localAdoptionReadinessMilestoneIds({}))).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(Array.from(localAdoptionReadinessMilestoneIds({ completeTeacherEnablement: false }))).toEqual([
      "success_launch_gate"
    ]);
  });

  it("selects adoption assignments that need publishing and preparation", () => {
    const publishable = assignment();
    const delivered = assignment({
      deliveryStatus: "delivered",
      id: "assignment_delivered",
      studentVisible: true
    });
    const approvedWithResource = assignment({
      approvalStatus: "approved",
      id: "assignment_ready",
      resource: buildLocalAdoptionAssignmentResource(
        clone(enterpriseSnapshot),
        assignment({ id: "assignment_ready" }),
        "2026-06-18T13:00:00.000Z"
      ),
      studentVisible: false
    });

    const assignmentsToPublish = selectLocalAdoptionAssignmentsToPublish([
      publishable,
      delivered,
      approvedWithResource
    ]);

    expect(assignmentsToPublish.map((item) => item.id)).toEqual([
      "assignment_adoption_unit",
      "assignment_ready"
    ]);
    expect(
      selectLocalAdoptionAssignmentsToPrepare(
        assignmentsToPublish,
        new Date("2026-06-14T00:00:00.000Z").getTime()
      ).map((item) => item.id)
    ).toEqual([
      "assignment_adoption_unit"
    ]);
    expect(
      selectLocalAdoptionAssignmentsToPrepare(
        [approvedWithResource],
        new Date("2026-06-19T00:00:00.000Z").getTime()
      ).map((item) => item.id)
    ).toEqual(["assignment_ready"]);
  });

  it("selects the LMS integration and builds hardening input only when requested", () => {
    const connectedIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    ) as LmsIntegration;

    expect(
      selectLocalAdoptionLmsIntegration({
        integrations: enterpriseSnapshot.integrations
      })
    ).toEqual(connectedIntegration);
    expect(
      selectLocalAdoptionLmsIntegration({
        integrations: enterpriseSnapshot.integrations,
        lmsIntegrationId: connectedIntegration.id
      })
    ).toEqual(connectedIntegration);
    expect(
      shouldRunLocalAdoptionLmsHardening({
        connectedLmsIntegration: connectedIntegration,
        syncAssignmentsToLms: true
      })
    ).toBe(true);
    expect(
      shouldRunLocalAdoptionLmsHardening({
        connectedLmsIntegration: connectedIntegration,
        syncAssignmentsToLms: false
      })
    ).toBe(false);
    expect(
      buildLocalAdoptionLmsReadinessInput({
        connectedLmsIntegration: connectedIntegration,
        note: "Adoption hardening.",
        request: {}
      })
    ).toEqual({
      completeChecklist: true,
      integrationId: connectedIntegration.id,
      note: "Adoption hardening.",
      retryFailedRuns: true,
      syncDeliveredAssignments: true
    });
    expect(
      buildLocalAdoptionLmsReadinessInput({
        connectedLmsIntegration: connectedIntegration,
        note: "Adoption hardening.",
        request: {
          syncAssignmentsToLms: false
        }
      })
    ).toBeUndefined();
  });

  it("runs local adoption readiness through launch approval, milestones, publish, and LMS hardening", async () => {
    const connectedIntegration = enterpriseSnapshot.integrations.find(
      (integration) => integration.status === "connected"
    ) as LmsIntegration;
    let currentSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      assignments: [assignment()],
      customerSuccessPlan: {
        ...clone(enterpriseSnapshot.customerSuccessPlan),
        milestones: [
          {
            ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[0]),
            id: "success_launch_gate",
            status: "not_started"
          },
          {
            ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[1]),
            id: "success_teacher_enablement",
            status: "not_started"
          }
        ]
      },
      integrations: [connectedIntegration],
      securityPolicy: {
        ...clone(enterpriseSnapshot.securityPolicy),
        allowStudentSelfAccess: false
      }
    };
    const launchApproval = {
      snapshot: currentSnapshot
    } as HardenEnterpriseLaunchApprovalResult;
    const launchEvidence = {
      launchStatus: "signed_off"
    } as unknown as LaunchEvidencePacket;
    const procurementReadiness = {
      status: "ready"
    } as unknown as EnterpriseProcurementReadinessPacket;
    const trustEvidence = {
      status: "ready"
    } as unknown as EnterpriseTrustEvidencePacket;
    const lmsReadiness = {
      completedChecklistItemIds: ["check_lms"],
      integrationId: connectedIntegration.id,
      lmsSyncQueue: {} as never,
      procurementReadiness,
      retriedRunIds: ["run_retry"],
      snapshot: currentSnapshot,
      syncedAssignmentIds: ["assignment_adoption_unit"],
      trustEvidence
    } satisfies HardenEnterpriseLmsReadinessResult;
    const hardenLaunchApproval = vi.fn(async () => launchApproval);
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
    const updateTenantSecurityPolicy = vi.fn(async (policy) => {
      currentSnapshot = {
        ...currentSnapshot,
        securityPolicy: policy
      };
      return currentSnapshot;
    });
    const prepareAssignments = vi.fn((input: {
      assignmentsToPrepare: Assignment[];
      note: string;
    }) => {
      currentSnapshot = {
        ...currentSnapshot,
        assignments: currentSnapshot.assignments.map((item) =>
          input.assignmentsToPrepare.some((prepared) => prepared.id === item.id)
            ? {
                ...item,
                approvalStatus: "approved",
                deliveryStatus: "ready",
                resource: buildLocalAdoptionAssignmentResource(currentSnapshot, item, "2026-06-18T13:00:00.000Z")
              }
            : item
        )
      };
      return currentSnapshot;
    });
    const updateAssignmentDelivery = vi.fn(async (input) => {
      currentSnapshot = {
        ...currentSnapshot,
        assignments: currentSnapshot.assignments.map((item) =>
          item.id === input.assignmentId
            ? {
                ...item,
                deliveryStatus: "delivered",
                studentVisible: true
              }
            : item
        )
      };
      return currentSnapshot;
    });
    const hardenLmsReadiness = vi.fn(async () => lmsReadiness);

    const result = await runLocalAdoptionReadinessHardening({
      buildLaunchEvidence: () => launchEvidence,
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      getSnapshot: () => currentSnapshot,
      hardenLaunchApproval,
      hardenLmsReadiness,
      input: {
        completeTeacherEnablement: true,
        note: " Adoption ready. ",
        publishAssignments: true,
        syncAssignmentsToLms: true
      },
      isConflictError: () => false,
      prepareAssignments,
      updateAssignmentDelivery,
      updateCustomerSuccessMilestone,
      updateTenantSecurityPolicy
    });

    expect(hardenLaunchApproval).toHaveBeenCalledWith({
      completeTeacherEnablement: true,
      note: "Adoption ready.",
      publishAssignments: true,
      syncAssignmentsToLms: true
    });
    expect(result.completedMilestoneIds).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(updateTenantSecurityPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        allowStudentSelfAccess: true
      })
    );
    expect(prepareAssignments).toHaveBeenCalledWith({
      assignmentsToPrepare: [
        expect.objectContaining({
          id: "assignment_adoption_unit"
        })
      ],
      note: "Adoption ready."
    });
    expect(updateAssignmentDelivery).toHaveBeenCalledWith({
      assignmentId: "assignment_adoption_unit",
      action: "publish",
      note: "Adoption ready."
    });
    expect(hardenLmsReadiness).toHaveBeenCalledWith({
      completeChecklist: true,
      integrationId: connectedIntegration.id,
      note: "Adoption ready.",
      retryFailedRuns: true,
      syncDeliveredAssignments: true
    });
    expect(result).toMatchObject({
      completedMilestoneIds: [
        "success_launch_gate",
        "success_teacher_enablement"
      ],
      publishedAssignmentIds: ["assignment_adoption_unit"],
      skippedAssignmentIds: [],
      lmsReadiness,
      launchApproval
    });
    expect(result.launchEvidence).toBe(launchEvidence);
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
    expect(result.snapshot.assignments[0]).toMatchObject({
      deliveryStatus: "delivered",
      studentVisible: true
    });
  });

  it("skips publish and LMS hardening when adoption readiness flags disable them", async () => {
    const launchApproval = {
      snapshot: clone(enterpriseSnapshot)
    } as HardenEnterpriseLaunchApprovalResult;
    const hardenLmsReadiness = vi.fn();
    const updateAssignmentDelivery = vi.fn();

    const result = await runLocalAdoptionReadinessHardening({
      buildLaunchEvidence: () => ({}) as LaunchEvidencePacket,
      buildProcurementReadiness: () => ({}) as EnterpriseProcurementReadinessPacket,
      buildTrustEvidence: () => ({}) as EnterpriseTrustEvidencePacket,
      getSnapshot: () => clone(enterpriseSnapshot),
      hardenLaunchApproval: vi.fn(async () => launchApproval),
      hardenLmsReadiness,
      input: {
        completeTeacherEnablement: false,
        publishAssignments: false,
        syncAssignmentsToLms: false
      },
      isConflictError: () => false,
      prepareAssignments: vi.fn(),
      updateAssignmentDelivery,
      updateCustomerSuccessMilestone: vi.fn(async () => clone(enterpriseSnapshot)),
      updateTenantSecurityPolicy: vi.fn(async () => clone(enterpriseSnapshot))
    });

    expect(result.publishedAssignmentIds).toEqual([]);
    expect(result.skippedAssignmentIds).toEqual([]);
    expect(result.lmsReadiness).toBeUndefined();
    expect(hardenLmsReadiness).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });
});
