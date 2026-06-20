import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  recordEnterprisePlanLimitEvent,
  type EnterprisePlanLimitWorkflowDependencies
} from "./enterprisePlanLimitWorkflow";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const actor = {
  id: "admin_unit",
  name: "Admin Unit",
  tenantId: "tenant_northview"
};

function stateFile(snapshot: EnterpriseSnapshot = clone(enterpriseSnapshot)): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      ...snapshot,
      planLimitEvents: []
    },
    updatedAt: "2026-06-15T12:00:00.000Z"
  };
}

function dependencies(
  stateRef: { state: EnterpriseStateFile },
  overrides: Partial<EnterprisePlanLimitWorkflowDependencies<typeof actor>> = {}
): EnterprisePlanLimitWorkflowDependencies<typeof actor> {
  return {
    createAuditLogEntry: vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["owner"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId,
        entityType,
        id: "audit_plan_limit_event",
        metadata,
        tenantId: auditActor.tenantId
      })
    ),
    updateState: vi.fn(async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }),
    ...overrides
  };
}

describe("enterprise plan limit workflow", () => {
  it("records valid plan limit events with audit evidence", async () => {
    const stateRef = { state: stateFile() };
    const workflowDependencies = dependencies(stateRef);

    const event = await recordEnterprisePlanLimitEvent({
      actor,
      dependencies: workflowDependencies,
      request: {
        metric: "organization_students",
        status: "warning",
        message: " Student limit approaching ",
        currentValue: 1100,
        limitValue: 1200,
        organizationUnitId: "org_school_northview_elementary"
      },
      snapshot: stateRef.state.snapshot
    });

    expect(event).toMatchObject({
      currentValue: 1100,
      limitValue: 1200,
      message: "Student limit approaching",
      metric: "organization_students",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      status: "warning",
      tenantId: "tenant_northview"
    });
    expect(stateRef.state.snapshot.planLimitEvents[0]).toEqual(event);
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "plan.limit.warning",
      entityId: event.id,
      entityType: "plan_limit",
      metadata: {
        currentValue: 1100,
        limitValue: 1200,
        metric: "organization_students",
        organizationUnitId: "org_school_northview_elementary",
        status: "warning"
      }
    });
  });

  it("rejects malformed plan limit event input before state mutation", async () => {
    const stateRef = { state: stateFile() };
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid plan limit input.");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      recordEnterprisePlanLimitEvent({
        actor,
        dependencies: dependencies(stateRef, {
          createAuditLogEntry,
          updateState
        }),
        request: {
          metric: "organization_students",
          status: "blocked",
          message: "unsafe\u0000message",
          currentValue: 20,
          limitValue: 10,
          organizationUnitId: "../org_escape\u0000"
        },
        snapshot: stateRef.state.snapshot
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise plan limit event input is invalid"),
      status: 400
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(stateRef.state.snapshot.planLimitEvents).toHaveLength(0);
  });
});
