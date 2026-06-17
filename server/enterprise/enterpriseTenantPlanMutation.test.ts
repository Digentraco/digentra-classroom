import { describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  TeacherSeat,
  UpdateTenantPlanInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  normalizedTenantPlanBillingEmail,
  runTenantPlanUpdateWorkflow,
  tenantPlanUpdatedAuditMetadata
} from "./enterpriseTenantPlanMutation";

const now = "2026-06-15T12:00:00.000Z";

const actor = {
  id: "admin_unit",
  name: "Admin Unit",
  tenantId: "tenant_unit"
};

function planInput(overrides: Partial<UpdateTenantPlanInput> = {}): UpdateTenantPlanInput {
  return {
    billingEmail: " Billing@School.Example ",
    billingStatus: "active",
    plan: "district",
    renewalAt: "2027-06-15T00:00:00.000Z",
    seatLimit: 10,
    studentLimit: 100,
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: now,
    name: "Teacher Unit",
    organizationUnitId: "school_unit",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function stateFile(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      invitations: [],
      organizationUnits: [
        {
          id: "school_unit",
          name: "Northview School",
          studentLimit: 100,
          teacherSeatLimit: 10
        }
      ],
      planLimitEvents: [],
      students: [],
      teachers: [teacher()],
      tenant: {
        billingStatus: "trialing",
        id: "tenant_unit",
        name: "Northview District",
        plan: "school",
        seatLimit: 5,
        studentLimit: 50
      },
      user: {
        email: "owner@school.example",
        id: "owner_unit"
      },
      ...overrides
    } as EnterpriseSnapshot,
    updatedAt: now
  };
}

function dependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["owner"],
        createdAt: now,
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
  };
}

describe("enterprise tenant plan mutation", () => {
  it("normalizes billing email and builds plan audit metadata", () => {
    const input = planInput();

    expect(normalizedTenantPlanBillingEmail(input)).toBe("billing@school.example");
    expect(tenantPlanUpdatedAuditMetadata(input)).toEqual({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      renewalAt: "2027-06-15T00:00:00.000Z",
      seatLimit: 10,
      studentLimit: 100
    });
  });

  it("updates tenant plan and records billing audit", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);

    const result = await runTenantPlanUpdateWorkflow({
      actor,
      dependencies: deps,
      request: planInput()
    });

    expect(result.tenant).toMatchObject({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "district",
      renewalAt: "2027-06-15T00:00:00.000Z",
      seatLimit: 10,
      studentLimit: 100
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "billing.plan.updated",
      entityId: "tenant-plan",
      metadata: {
        billingEmail: "billing@school.example",
        plan: "district",
        seatLimit: 10,
        studentLimit: 100
      }
    });
  });

  it("updates tenant plan from the authoritative base snapshot when file state is stale", async () => {
    const tenant = stateFile().snapshot.tenant;
    const stateRef = {
      state: stateFile({
        teachers: [],
        tenant: {
          ...tenant,
          id: "tenant_stale_file",
          name: "Stale District",
          seatLimit: 1,
          studentLimit: 10
        }
      })
    };
    const baseSnapshot = stateFile({
      teachers: [teacher(), teacher({ id: "teacher_two", email: "teacher2@school.example" })],
      tenant: {
        ...tenant,
        id: "tenant_unit",
        seatLimit: 5,
        studentLimit: 50
      }
    }).snapshot;

    const result = await runTenantPlanUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: dependencies(stateRef),
      request: planInput({
        seatLimit: 3
      })
    });

    expect(result.tenant).toMatchObject({
      id: "tenant_unit",
      billingEmail: "billing@school.example",
      billingStatus: "active",
      seatLimit: 3
    });
    expect(stateRef.state.snapshot.tenant.id).toBe("tenant_unit");
    expect(stateRef.state.snapshot.teachers).toHaveLength(2);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "billing.plan.updated",
      entityId: "tenant-plan"
    });
  });

  it("records a plan limit event when requested limits are below current usage", async () => {
    const stateRef = { state: stateFile() };

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: dependencies(stateRef),
        request: planInput({
          seatLimit: 1
        })
      })
    ).rejects.toThrow("Seat limit cannot be set below current usage (2).");

    expect(stateRef.state.snapshot.planLimitEvents).toHaveLength(1);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "plan.limit.blocked",
      entityType: "plan_limit"
    });
  });

  it("rechecks live usage before writing tenant plan audit", async () => {
    const stateRef = { state: stateFile() };
    const deps = dependencies(stateRef);
    deps.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          teachers: [
            ...stateRef.state.snapshot.teachers,
            teacher({
              email: "teacher2@school.example",
              id: "teacher_two"
            })
          ]
        } as EnterpriseSnapshot
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    await expect(
      runTenantPlanUpdateWorkflow({
        actor,
        dependencies: deps,
        request: planInput({
          seatLimit: 2
        })
      })
    ).rejects.toThrow("Seat limit cannot be set below current usage (3).");

    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.snapshot.tenant.seatLimit).toBe(5);
  });
});
