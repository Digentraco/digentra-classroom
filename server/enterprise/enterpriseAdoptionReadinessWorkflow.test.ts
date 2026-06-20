import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  Assignment,
  EnterpriseSnapshot,
  HardenEnterpriseAdoptionReadinessInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateStore";
import {
  completeAdoptionReadinessMilestones,
  hardenAdoptionReadinessLms,
  publishAdoptionReadinessAssignments,
  runEnterpriseAdoptionReadinessHardeningWorkflow,
  runAdoptionReadinessWorkflow,
  type EnterpriseAdoptionReadinessHardeningDependencies,
  type AdoptionReadinessWorkflowDependencies
} from "./enterpriseAdoptionReadinessWorkflow";
import {
  buildEnterpriseLaunchEvidencePacket,
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateWithAdoptionWork(): EnterpriseStateFile {
  const assignment: Assignment = {
    ...clone(enterpriseSnapshot.assignments[0]),
    approvalStatus: "pending",
    deliveryStatus: "not_ready",
    dueAt: "2026-12-01T00:00:00.000Z",
    id: "assignment_adoption_unit",
    resource: undefined,
    studentVisible: false
  };
  const snapshot: EnterpriseSnapshot = {
    ...clone(enterpriseSnapshot),
    assignments: [assignment],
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
    securityPolicy: {
      ...clone(enterpriseSnapshot.securityPolicy),
      allowStudentSelfAccess: false,
      requireApprovalBeforeSharing: true
    }
  };

  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-14T00:00:00.000Z"
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("enterprise adoption readiness workflow", () => {
  it("rejects malformed adoption readiness workflow input before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin" as const],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const hardenEnterpriseLmsReadiness = vi.fn(async () => undefined as never);
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateWithAdoptionWork());
    const updateAssignmentDelivery = vi.fn(async () => undefined);
    const updateCustomerSuccessMilestone = vi.fn(async () => undefined);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithAdoptionWork())
    );
    const updateTenantSecurityPolicy = vi.fn(async () => undefined);

    await expect(
      runAdoptionReadinessWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          hardenEnterpriseLmsReadiness,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateCustomerSuccessMilestone,
          updateState,
          updateTenantSecurityPolicy
        },
        note: "Adoption hardening",
        request: {
          lmsIntegrationId: "../lms_google",
          publishAssignments: "later",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseAdoptionReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise adoption readiness hardening input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
    expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled();
  });

  it("rejects malformed adoption readiness workflow notes before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin" as const],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const hardenEnterpriseLmsReadiness = vi.fn(async () => undefined as never);
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateWithAdoptionWork());
    const updateAssignmentDelivery = vi.fn(async () => undefined);
    const updateCustomerSuccessMilestone = vi.fn(async () => undefined);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithAdoptionWork())
    );
    const updateTenantSecurityPolicy = vi.fn(async () => undefined);

    await expect(
      runAdoptionReadinessWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          hardenEnterpriseLmsReadiness,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateCustomerSuccessMilestone,
          updateState,
          updateTenantSecurityPolicy
        },
        note: "Unsafe\u0000adoption note",
        request: {
          publishAssignments: false,
          syncAssignmentsToLms: false
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise adoption readiness note input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
    expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled();
  });

  it("rejects malformed adoption assignment publishing input before child mutations", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();
    const loadState = vi.fn(async () => stateWithAdoptionWork());
    const updateAssignmentDelivery = vi.fn(async () => undefined);
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid adoption publishing input.");
    });
    const updateTenantSecurityPolicy = vi.fn(async () => undefined);

    await expect(
      publishAdoptionReadinessAssignments({
        actor,
        baseSnapshot: stateWithAdoptionWork().snapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateState,
          updateTenantSecurityPolicy
        },
        note: "Adoption publishing",
        request: {
          publishAssignments: "later",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseAdoptionReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise adoption readiness hardening input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant adoption milestone helper calls before milestone mutation", async () => {
    const actor = {
      id: "admin_escape",
      name: "Admin Escape",
      tenantId: "tenant_escape"
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant adoption milestone scope rejected");
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant adoption milestones.");
    });

    await expect(
      completeAdoptionReadinessMilestones({
        actor,
        baseSnapshot: stateWithAdoptionWork().snapshot,
        dependencies: {
          assertTenantScoped,
          updateCustomerSuccessMilestone
        },
        note: "Adoption milestones ready",
        request: {
          completeTeacherEnablement: true
        }
      })
    ).rejects.toThrow("cross-tenant adoption milestone scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      enterpriseSnapshot.tenant.id
    );
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant adoption publishing helper calls before child mutations", async () => {
    const actor = {
      id: "admin_escape",
      name: "Admin Escape",
      tenantId: "tenant_escape"
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant adoption publishing scope rejected");
    });
    const createAuditLogEntry = vi.fn();
    const loadState = vi.fn(async () => stateWithAdoptionWork());
    const updateAssignmentDelivery = vi.fn(async () => undefined);
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for cross-tenant adoption publishing.");
    });
    const updateTenantSecurityPolicy = vi.fn(async () => undefined);

    await expect(
      publishAdoptionReadinessAssignments({
        actor,
        baseSnapshot: stateWithAdoptionWork().snapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateState,
          updateTenantSecurityPolicy
        },
        note: "Adoption publishing ready",
        request: {
          publishAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant adoption publishing scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      enterpriseSnapshot.tenant.id
    );
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant adoption LMS helper calls before LMS child hardening", async () => {
    const actor = {
      id: "admin_escape",
      name: "Admin Escape",
      tenantId: "tenant_escape"
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant adoption LMS scope rejected");
    });
    const hardenEnterpriseLmsReadiness = vi.fn(async () => {
      throw new Error("hardenEnterpriseLmsReadiness should not run for cross-tenant adoption LMS.");
    });
    const loadState = vi.fn(async () => stateWithAdoptionWork());

    await expect(
      hardenAdoptionReadinessLms({
        actor,
        baseSnapshot: stateWithAdoptionWork().snapshot,
        dependencies: {
          assertTenantScoped,
          hardenEnterpriseLmsReadiness,
          loadState
        },
        note: "Adoption LMS ready",
        request: {
          syncAssignmentsToLms: true
        }
      })
    ).rejects.toThrow("cross-tenant adoption LMS scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      enterpriseSnapshot.tenant.id
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled();
  });

  it("rejects malformed top-level adoption readiness input before child workflows", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const hardenEnterpriseLaunchApproval = vi.fn(async () => {
      throw new Error("launch approval should not run for invalid adoption input");
    });
    const hardenEnterpriseLmsReadiness = vi.fn(async () => undefined as never);
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateWithAdoptionWork());
    const updateAssignmentDelivery = vi.fn(async () => undefined);
    const updateCustomerSuccessMilestone = vi.fn(async () => undefined);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithAdoptionWork())
    );
    const updateTenantSecurityPolicy = vi.fn(async () => undefined);
    const buildEnterpriseLaunchEvidencePacketSpy = vi.fn(buildEnterpriseLaunchEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);

    await expect(
      runEnterpriseAdoptionReadinessHardeningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseLaunchEvidencePacket: buildEnterpriseLaunchEvidencePacketSpy,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createAuditLogEntry,
          hardenEnterpriseLaunchApproval,
          hardenEnterpriseLmsReadiness,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateCustomerSuccessMilestone,
          updateState,
          updateTenantSecurityPolicy
        },
        request: {
          note: "Unsafe\u0000adoption note",
          publishAssignments: "later",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseAdoptionReadinessInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise adoption readiness hardening input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchApproval).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
    expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled();
    expect(buildEnterpriseLaunchEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant adoption workflow base snapshots before state access", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const crossTenantSnapshot = {
      ...stateWithAdoptionWork().snapshot,
      tenant: {
        ...stateWithAdoptionWork().snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant adoption workflow baseline rejected");
    });
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant adoption workflow baseline.");
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant adoption workflow.");
    });
    const updateTenantSecurityPolicy = vi.fn();
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();
    const updateAssignmentDelivery = vi.fn();
    const hardenEnterpriseLmsReadiness = vi.fn();

    await expect(
      runAdoptionReadinessWorkflow({
        actor,
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          hardenEnterpriseLmsReadiness,
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery,
          updateCustomerSuccessMilestone,
          updateState,
          updateTenantSecurityPolicy
        },
        note: "Adoption ready",
        request: {
          publishAssignments: true
        }
      })
    ).rejects.toThrow("cross-tenant adoption workflow baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: enterpriseSnapshot.tenant.id }),
      "tenant_escape"
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(updateTenantSecurityPolicy).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
    expect(hardenEnterpriseLmsReadiness).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant top-level adoption hardening before launch approval", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const crossTenantSnapshot = {
      ...stateWithAdoptionWork().snapshot,
      tenant: {
        ...stateWithAdoptionWork().snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant adoption hardening baseline rejected");
    });
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant adoption hardening baseline.");
    });
    const hardenEnterpriseLaunchApproval = vi.fn(async () => {
      throw new Error("launch approval should not run for cross-tenant adoption hardening.");
    });
    const buildEnterpriseLaunchEvidencePacketSpy = vi.fn(buildEnterpriseLaunchEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);

    await expect(
      runEnterpriseAdoptionReadinessHardeningWorkflow({
        actor,
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseLaunchEvidencePacket: buildEnterpriseLaunchEvidencePacketSpy,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createAuditLogEntry: vi.fn(),
          hardenEnterpriseLaunchApproval,
          hardenEnterpriseLmsReadiness: vi.fn(),
          isConflictError: () => false,
          loadState,
          updateAssignmentDelivery: vi.fn(),
          updateCustomerSuccessMilestone: vi.fn(),
          updateState: vi.fn(),
          updateTenantSecurityPolicy: vi.fn()
        },
        request: {
          publishAssignments: false,
          syncAssignmentsToLms: false
        }
      })
    ).rejects.toThrow("cross-tenant adoption hardening baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: enterpriseSnapshot.tenant.id }),
      "tenant_escape"
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchApproval).not.toHaveBeenCalled();
    expect(buildEnterpriseLaunchEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch approval snapshots before adoption child workflow", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const crossTenantSnapshot = {
      ...stateWithAdoptionWork().snapshot,
      tenant: {
        ...stateWithAdoptionWork().snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const assertTenantScoped = vi.fn((_scopeActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant adoption launch approval snapshot rejected");
      }
    });
    const updateCustomerSuccessMilestone = vi.fn(async () => {
      throw new Error("updateCustomerSuccessMilestone should not run for cross-tenant launch approval snapshots.");
    });
    const buildEnterpriseLaunchEvidencePacketSpy = vi.fn(buildEnterpriseLaunchEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);

    await expect(
      runEnterpriseAdoptionReadinessHardeningWorkflow({
        actor,
        baseSnapshot: stateWithAdoptionWork().snapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseLaunchEvidencePacket: buildEnterpriseLaunchEvidencePacketSpy,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createAuditLogEntry: vi.fn(),
          hardenEnterpriseLaunchApproval: vi.fn(async () => ({
            launchEvidence: {} as never,
            procurementReadiness: {} as never,
            snapshot: crossTenantSnapshot,
            trustEvidence: {} as never
          } as never)),
          hardenEnterpriseLmsReadiness: vi.fn(),
          isConflictError: () => false,
          loadState: vi.fn(async () => stateWithAdoptionWork()),
          updateAssignmentDelivery: vi.fn(),
          updateCustomerSuccessMilestone,
          updateState: vi.fn(),
          updateTenantSecurityPolicy: vi.fn()
        },
        request: {
          publishAssignments: false,
          syncAssignmentsToLms: false
        }
      })
    ).rejects.toThrow("cross-tenant adoption launch approval snapshot rejected");

    expect(updateCustomerSuccessMilestone).not.toHaveBeenCalled();
    expect(buildEnterpriseLaunchEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant adoption latest state before evidence packets", async () => {
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const baseSnapshot = {
      ...stateWithAdoptionWork().snapshot,
      assignments: [],
      customerSuccessPlan: {
        ...stateWithAdoptionWork().snapshot.customerSuccessPlan,
        milestones: []
      },
      securityPolicy: {
        ...stateWithAdoptionWork().snapshot.securityPolicy,
        allowStudentSelfAccess: true
      }
    } as EnterpriseSnapshot;
    const crossTenantState = {
      ...stateWithAdoptionWork(),
      snapshot: {
        ...baseSnapshot,
        tenant: {
          ...baseSnapshot.tenant,
          id: "tenant_escape"
        }
      } as EnterpriseSnapshot
    };
    const assertTenantScoped = vi.fn((_scopeActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant adoption latest state rejected");
      }
    });
    const buildEnterpriseLaunchEvidencePacketSpy = vi.fn(buildEnterpriseLaunchEvidencePacket);
    const buildEnterpriseProcurementReadinessPacketSpy = vi.fn(buildEnterpriseProcurementReadinessPacket);
    const buildEnterpriseTrustEvidencePacketSpy = vi.fn(buildEnterpriseTrustEvidencePacket);

    await expect(
      runEnterpriseAdoptionReadinessHardeningWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseLaunchEvidencePacket: buildEnterpriseLaunchEvidencePacketSpy,
          buildEnterpriseProcurementReadinessPacket: buildEnterpriseProcurementReadinessPacketSpy,
          buildEnterpriseTrustEvidencePacket: buildEnterpriseTrustEvidencePacketSpy,
          createAuditLogEntry: vi.fn(),
          hardenEnterpriseLaunchApproval: vi.fn(async () => ({
            launchEvidence: {} as never,
            procurementReadiness: {} as never,
            snapshot: baseSnapshot,
            trustEvidence: {} as never
          } as never)),
          hardenEnterpriseLmsReadiness: vi.fn(),
          isConflictError: () => false,
          loadState: vi.fn(async () => crossTenantState),
          updateAssignmentDelivery: vi.fn(),
          updateCustomerSuccessMilestone: vi.fn(),
          updateState: vi.fn(),
          updateTenantSecurityPolicy: vi.fn()
        },
        request: {
          completeTeacherEnablement: false,
          publishAssignments: false,
          syncAssignmentsToLms: false
        }
      })
    ).rejects.toThrow("cross-tenant adoption latest state rejected");

    expect(buildEnterpriseLaunchEvidencePacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacketSpy).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacketSpy).not.toHaveBeenCalled();
  });

  it("coordinates milestones, assignment readiness, publishing, and LMS hardening", async () => {
    let state = stateWithAdoptionWork();
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const publishedAssignmentIds: string[] = [];
    const completedMilestoneIds: string[] = [];
    const dependencies: AdoptionReadinessWorkflowDependencies<typeof actor> = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      createAuditLogEntry: (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ) => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      }),
      hardenEnterpriseLmsReadiness: async () => ({
        completedChecklistItemIds: ["check_lms"],
        integrationId: "lms_google",
        lmsSyncQueue: {} as never,
        procurementReadiness: {} as never,
        retriedRunIds: ["run_retry"],
        snapshot: state.snapshot,
        syncedAssignmentIds: ["assignment_adoption_unit"],
        trustEvidence: {} as never
      }),
      isConflictError: () => false,
      loadState: async () => clone(state),
      updateAssignmentDelivery: async (input) => {
        publishedAssignmentIds.push(input.assignmentId);
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            assignments: state.snapshot.assignments.map((assignment) =>
              assignment.id === input.assignmentId
                ? { ...assignment, deliveryStatus: "delivered", studentVisible: true }
                : assignment
            )
          }
        };
        return state.snapshot;
      },
      updateCustomerSuccessMilestone: async (input) => {
        completedMilestoneIds.push(input.id);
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
      updateState: async (mutator) => {
        state = mutator(state);
        return clone(state);
      },
      updateTenantSecurityPolicy: async (policy) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            securityPolicy: {
              ...state.snapshot.securityPolicy,
              ...policy
            }
          }
        };
        return state.snapshot;
      }
    };

    const result = await runAdoptionReadinessWorkflow({
      actor,
      dependencies,
      note: "Adoption ready",
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        publishAssignments: true,
        syncAssignmentsToLms: true
      }
    });

    expect(result.completedMilestoneIds).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(completedMilestoneIds).toEqual(result.completedMilestoneIds);
    expect(result.publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(result.skippedAssignmentIds).toEqual([]);
    expect(result.lmsReadiness?.integrationId).toBe("lms_google");
    expect(state.snapshot.securityPolicy.allowStudentSelfAccess).toBe(true);
    expect(state.snapshot.assignments[0]).toMatchObject({
      approvalStatus: "approved",
      resource: {
        id: "assignment_adoption_unit_adoption_resource"
      }
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.adoption_prepared",
      entityId: "assignment_adoption_unit"
    });
  });

  it("runs top-level adoption hardening with launch approval and evidence packets", async () => {
    let state = stateWithAdoptionWork();
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const launchApprovalResult = {
      launchEvidence: {} as never,
      procurementReadiness: {} as never,
      snapshot: state.snapshot,
      trustEvidence: {} as never
    } as never;
    let launchApprovalInput: unknown;
    let launchApprovalNote: string | undefined;
    const dependencies: EnterpriseAdoptionReadinessHardeningDependencies<typeof actor> = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry: (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ) => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      }),
      hardenEnterpriseLaunchApproval: async (input) => {
        launchApprovalInput = input;
        launchApprovalNote = input.note;
        return launchApprovalResult;
      },
      hardenEnterpriseLmsReadiness: async () => undefined as never,
      isConflictError: () => false,
      loadState: async () => clone(state),
      updateAssignmentDelivery: async () => undefined,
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
      updateState: async (mutator) => {
        state = mutator(state);
        return clone(state);
      },
      updateTenantSecurityPolicy: async (policy) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            securityPolicy: {
              ...state.snapshot.securityPolicy,
              ...policy
            }
          }
        };
        return state.snapshot;
      }
    };

    const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        note: "Adoption top-level note",
        publishAssignments: false,
        syncAssignmentsToLms: false
      }
    });

    expect(launchApprovalNote).toBe("Adoption top-level note");
    expect(launchApprovalInput).toEqual({
      acknowledgeCriticalRisks: true,
      acknowledgeWarnings: true,
      activateBilling: undefined,
      note: "Adoption top-level note"
    });
    expect(launchApprovalInput).not.toHaveProperty("publishAssignments");
    expect(launchApprovalInput).not.toHaveProperty("completeTeacherEnablement");
    expect(launchApprovalInput).not.toHaveProperty("syncAssignmentsToLms");
    expect(result.launchApproval).toBe(launchApprovalResult);
    expect(result.launchEvidence).toBeDefined();
    expect(result.procurementReadiness.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(result.trustEvidence.tenantId).toBe(enterpriseSnapshot.tenant.id);
  });

  it("runs top-level adoption hardening from the authoritative base snapshot when file state is stale", async () => {
    let state = stateWithAdoptionWork();
    state = {
      ...state,
      snapshot: {
        ...state.snapshot,
        assignments: [],
        customerSuccessPlan: {
          ...state.snapshot.customerSuccessPlan,
          milestones: []
        },
        securityPolicy: {
          ...state.snapshot.securityPolicy,
          allowStudentSelfAccess: true
        }
      }
    };
    let workflowSnapshot = stateWithAdoptionWork().snapshot;
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const seenBaseSnapshots: EnterpriseSnapshot[] = [];
    const dependencies: EnterpriseAdoptionReadinessHardeningDependencies<typeof actor> = {
      assertTenantScoped: (scopeActor, tenantId) => {
        expect(scopeActor.tenantId).toBe(tenantId);
      },
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry: (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ) => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      }),
      hardenEnterpriseLaunchApproval: async (_input, _actor, baseSnapshot) => {
        seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
        return {
          launchEvidence: {} as never,
          procurementReadiness: {} as never,
          snapshot: workflowSnapshot,
          trustEvidence: {} as never
        } as never;
      },
      hardenEnterpriseLmsReadiness: async (_input, _actor, baseSnapshot) => {
        seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
        return {
          completedChecklistItemIds: [],
          integrationId: "lms_google",
          lmsSyncQueue: {} as never,
          procurementReadiness: {} as never,
          retriedRunIds: [],
          snapshot: workflowSnapshot,
          syncedAssignmentIds: [],
          trustEvidence: {} as never
        };
      },
      isConflictError: () => false,
      loadState: async () => clone(state),
      updateAssignmentDelivery: async (input, _actor, baseSnapshot) => {
        seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
        workflowSnapshot = {
          ...workflowSnapshot,
          assignments: workflowSnapshot.assignments.map((assignment) =>
            assignment.id === input.assignmentId
              ? { ...assignment, deliveryStatus: "delivered", studentVisible: true }
              : assignment
          )
        };
        return workflowSnapshot;
      },
      updateCustomerSuccessMilestone: async (input, _actor, baseSnapshot) => {
        seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
        workflowSnapshot = {
          ...workflowSnapshot,
          customerSuccessPlan: {
            ...workflowSnapshot.customerSuccessPlan,
            milestones: workflowSnapshot.customerSuccessPlan.milestones.map((milestone) =>
              milestone.id === input.id ? { ...milestone, status: input.status } : milestone
            )
          }
        };
        return workflowSnapshot;
      },
      updateState: async (mutator) => {
        state = mutator({
          ...state,
          snapshot: workflowSnapshot
        });
        workflowSnapshot = state.snapshot;
        return clone(state);
      },
      updateTenantSecurityPolicy: async (policy, _actor, baseSnapshot) => {
        seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
        workflowSnapshot = {
          ...workflowSnapshot,
          securityPolicy: {
            ...workflowSnapshot.securityPolicy,
            ...policy
          }
        };
        return workflowSnapshot;
      }
    };

    const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
      actor,
      baseSnapshot: workflowSnapshot,
      dependencies,
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        publishAssignments: true,
        syncAssignmentsToLms: true
      }
    });

    expect(result.completedMilestoneIds).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(result.publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(result.snapshot.securityPolicy.allowStudentSelfAccess).toBe(true);
    expect(result.snapshot.assignments[0]).toMatchObject({
      id: "assignment_adoption_unit",
      deliveryStatus: "delivered",
      studentVisible: true
    });
    expect(seenBaseSnapshots.length).toBeGreaterThan(3);
    expect(seenBaseSnapshots.every((snapshot) =>
      snapshot.assignments.some((assignment) => assignment.id === "assignment_adoption_unit")
    )).toBe(true);
  });

  it("hardens production adoption readiness through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let workflowSnapshot = stateWithAdoptionWork().snapshot;
    const baseAuditLog: EnterpriseStateFile["auditLog"] = [
      {
        action: "tenant.launch.signed_off",
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId: workflowSnapshot.tenant.id,
        entityType: "enterprise",
        id: "audit_adoption_base",
        metadata: {},
        tenantId: actor.tenantId
      }
    ];
    const loadState = vi.fn(async () => {
      throw new Error("Production adoption readiness must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production adoption readiness must not mutate JSON state.");
    });
    const persistAdoptionAssignmentPreparationToPostgres = vi.fn(
      async ({ auditLog, snapshot }) => {
        expect(auditLog).toEqual([
          expect.objectContaining({
            action: "assignment.adoption_prepared",
            entityId: "assignment_adoption_unit",
            tenantId: actor.tenantId
          })
        ]);
        expect(snapshot.assignments[0]).toMatchObject({
          approvalStatus: "approved",
          resource: {
            id: "assignment_adoption_unit_adoption_resource"
          }
        });
        workflowSnapshot = snapshot;
        return workflowSnapshot;
      }
    );
    const buildEnterpriseLaunchEvidencePacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot).toBe(workflowSnapshot);
      expect(auditLog).toEqual([
        expect.objectContaining({ action: "assignment.adoption_prepared" }),
        ...baseAuditLog
      ]);
      return { launchStatus: "signed_off" } as never;
    });

    const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot: workflowSnapshot,
      dependencies: {
        assertTenantScoped: (scopeActor, tenantId) => {
          expect(scopeActor.tenantId).toBe(tenantId);
        },
        buildEnterpriseLaunchEvidencePacket,
        buildEnterpriseProcurementReadinessPacket: (snapshot, auditLog) => {
          expect(snapshot).toBe(workflowSnapshot);
          expect(auditLog[0]).toMatchObject({ action: "assignment.adoption_prepared" });
          return { status: "ready", tenantId: snapshot.tenant.id } as never;
        },
        buildEnterpriseTrustEvidencePacket: (snapshot, auditLog) => {
          expect(snapshot).toBe(workflowSnapshot);
          expect(auditLog[0]).toMatchObject({ action: "assignment.adoption_prepared" });
          return { status: "ready", tenantId: snapshot.tenant.id } as never;
        },
        createAuditLogEntry: (
          auditActor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId,
          metadata
        ) => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["school_admin"],
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${entityId}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        hardenEnterpriseLaunchApproval: async (_input, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          return {
            launchEvidence: {} as never,
            procurementReadiness: {} as never,
            snapshot: workflowSnapshot,
            trustEvidence: {} as never
          } as never;
        },
        hardenEnterpriseLmsReadiness: vi.fn(async () => {
          throw new Error("Production adoption readiness should not call LMS readiness.");
        }),
        isConflictError: () => false,
        loadState,
        persistAdoptionAssignmentPreparationToPostgres,
        updateAssignmentDelivery: async (input, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            assignments: workflowSnapshot.assignments.map((assignment) =>
              assignment.id === input.assignmentId
                ? { ...assignment, deliveryStatus: "delivered", studentVisible: true }
                : assignment
            )
          };
          return workflowSnapshot;
        },
        updateCustomerSuccessMilestone: async (input, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            customerSuccessPlan: {
              ...workflowSnapshot.customerSuccessPlan,
              milestones: workflowSnapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          };
          return workflowSnapshot;
        },
        updateState,
        updateTenantSecurityPolicy: async (policy, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            securityPolicy: {
              ...workflowSnapshot.securityPolicy,
              ...policy
            }
          };
          return workflowSnapshot;
        }
      },
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        note: "Production adoption readiness",
        publishAssignments: true,
        syncAssignmentsToLms: false
      }
    });

    expect(result.completedMilestoneIds).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(result.publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(result.snapshot.assignments[0]).toMatchObject({
      deliveryStatus: "delivered",
      studentVisible: true
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAdoptionAssignmentPreparationToPostgres).toHaveBeenCalledTimes(1);
    expect(buildEnterpriseLaunchEvidencePacket).toHaveBeenCalledTimes(1);
  });

  it("hardens production adoption readiness with LMS sync through PostgreSQL authority", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    let workflowSnapshot = stateWithAdoptionWork().snapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production adoption LMS sync must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production adoption LMS sync must not mutate JSON state.");
    });
    const persistAdoptionAssignmentPreparationToPostgres = vi.fn(
      async ({ snapshot }) => {
        workflowSnapshot = snapshot;
        return workflowSnapshot;
      }
    );
    const hardenEnterpriseLaunchApproval = vi.fn(async (_input, _actor, baseSnapshot) => {
      expect(baseSnapshot).toBe(workflowSnapshot);
      return {
        launchEvidence: {} as never,
        procurementReadiness: {} as never,
        snapshot: workflowSnapshot,
        trustEvidence: {} as never
      } as never;
    });
    const hardenEnterpriseLmsReadiness = vi.fn(async (input, _actor, baseSnapshot) => {
      expect(input).toMatchObject({
        completeChecklist: true,
        retryFailedRuns: true,
        syncDeliveredAssignments: true
      });
      expect(baseSnapshot).toBe(workflowSnapshot);
      workflowSnapshot = {
        ...workflowSnapshot,
        assignments: workflowSnapshot.assignments.map((assignment) =>
          assignment.id === "assignment_adoption_unit"
            ? { ...assignment, lmsIntegrationId: input.integrationId, lmsSyncStatus: "synced" }
            : assignment
        )
      };
      return {
        completedChecklistItemIds: [],
        integrationId: input.integrationId as string,
        lmsSyncQueue: {} as never,
        procurementReadiness: {} as never,
        retriedRunIds: [],
        snapshot: workflowSnapshot,
        syncedAssignmentIds: ["assignment_adoption_unit"],
        trustEvidence: {} as never
      };
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );

    const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
      actor,
      baseSnapshot: workflowSnapshot,
      dependencies: {
        assertTenantScoped: (scopeActor, tenantId) => {
          expect(scopeActor.tenantId).toBe(tenantId);
        },
        buildEnterpriseLaunchEvidencePacket: vi.fn(() => ({} as never)),
        buildEnterpriseProcurementReadinessPacket: vi.fn(() => ({} as never)),
        buildEnterpriseTrustEvidencePacket: vi.fn(() => ({} as never)),
        createAuditLogEntry,
        hardenEnterpriseLaunchApproval,
        hardenEnterpriseLmsReadiness,
        isConflictError: () => false,
        loadState,
        persistAdoptionAssignmentPreparationToPostgres,
        updateAssignmentDelivery: async (input, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            assignments: workflowSnapshot.assignments.map((assignment) =>
              assignment.id === input.assignmentId
                ? { ...assignment, deliveryStatus: "delivered", studentVisible: true }
                : assignment
            )
          };
          return workflowSnapshot;
        },
        updateCustomerSuccessMilestone: async (input, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            customerSuccessPlan: {
              ...workflowSnapshot.customerSuccessPlan,
              milestones: workflowSnapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          };
          return workflowSnapshot;
        },
        updateState,
        updateTenantSecurityPolicy: async (policy, _actor, baseSnapshot) => {
          expect(baseSnapshot).toBe(workflowSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            securityPolicy: {
              ...workflowSnapshot.securityPolicy,
              ...policy
            }
          };
          return workflowSnapshot;
        }
      },
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        publishAssignments: true,
        syncAssignmentsToLms: true
      }
    });

    expect(result.lmsReadiness?.syncedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(result.snapshot.assignments[0]).toMatchObject({
      lmsSyncStatus: "synced"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchApproval).toHaveBeenCalledTimes(1);
    expect(hardenEnterpriseLmsReadiness).toHaveBeenCalledTimes(1);
    expect(persistAdoptionAssignmentPreparationToPostgres).toHaveBeenCalledTimes(1);
  });
});
