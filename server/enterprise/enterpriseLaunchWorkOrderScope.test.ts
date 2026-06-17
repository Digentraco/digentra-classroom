import { describe, expect, it } from "vitest";
import type {
  EnterpriseSnapshot,
  LaunchWorkOrder,
  OrganizationUnit
} from "../../src/features/enterprise/types";
import type { LaunchWorkOrderScopeActor } from "./enterpriseLaunchWorkOrderScope";
import {
  canManageAllLaunchWorkOrders,
  isLaunchWorkOrderVisibleToActor,
  launchWorkOrderScopeIdsForActor,
  organizationScopeIds
} from "./enterpriseLaunchWorkOrderScope";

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
    type: "school",
    ...overrides
  };
}

function snapshot(organizationUnits: OrganizationUnit[]): EnterpriseSnapshot {
  return { organizationUnits } as EnterpriseSnapshot;
}

function workOrder(overrides: Partial<LaunchWorkOrder>): LaunchWorkOrder {
  return {
    category: "evidence_handoff",
    createdAt: "2026-06-14T00:00:00.000Z",
    description: "Unit test launch work order.",
    dueAt: "2026-06-21T00:00:00.000Z",
    id: "work_order",
    organizationUnitId: "school_a",
    organizationUnitName: "School A",
    priority: "normal",
    status: "open",
    tenantId: "tenant_unit",
    title: "Prepare launch evidence",
    ...overrides
  };
}

const district = unit({ id: "district", name: "District", type: "district" });
const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });
const schoolB = unit({ id: "school_b", name: "School B", parentId: district.id });
const archivedSchool = unit({
  id: "school_archived",
  name: "Archived School",
  parentId: district.id,
  status: "archived"
});
const scopeSnapshot = snapshot([district, schoolA, schoolB, archivedSchool]);

describe("enterprise launch work-order scope", () => {
  it("allows owners and actors without organization units to manage all launch work orders", () => {
    expect(canManageAllLaunchWorkOrders({ id: "owner", roles: ["owner"], organizationUnitId: schoolA.id })).toBe(
      true
    );
    expect(canManageAllLaunchWorkOrders({ id: "system", roles: ["school_admin"] })).toBe(true);
    expect(
      launchWorkOrderScopeIdsForActor(scopeSnapshot, {
        id: "owner",
        roles: ["owner"],
        organizationUnitId: schoolA.id
      })
    ).toBeUndefined();
  });

  it("scopes districts to active child schools and scopes schools to themselves", () => {
    expect([...organizationScopeIds(scopeSnapshot, district)].sort()).toEqual([
      district.id,
      schoolA.id,
      schoolB.id
    ]);
    expect([...organizationScopeIds(scopeSnapshot, schoolA)]).toEqual([schoolA.id]);
    expect(
      [...(launchWorkOrderScopeIdsForActor(scopeSnapshot, {
        id: "district_admin",
        roles: ["school_admin"],
        organizationUnitId: district.id
      }) ?? new Set<string>())].sort()
    ).toEqual([district.id, schoolA.id, schoolB.id]);
  });

  it("keeps launch work orders visible only to scoped actors or the assigned owner", () => {
    const schoolActor: LaunchWorkOrderScopeActor = {
      id: "school_admin",
      roles: ["school_admin"],
      organizationUnitId: schoolA.id
    };
    const unknownUnitActor: LaunchWorkOrderScopeActor = {
      id: "unknown_admin",
      roles: ["school_admin"],
      organizationUnitId: "missing_unit"
    };

    expect(isLaunchWorkOrderVisibleToActor(scopeSnapshot, schoolActor, workOrder({ organizationUnitId: schoolA.id }))).toBe(
      true
    );
    expect(isLaunchWorkOrderVisibleToActor(scopeSnapshot, schoolActor, workOrder({ organizationUnitId: schoolB.id }))).toBe(
      false
    );
    expect(
      isLaunchWorkOrderVisibleToActor(
        scopeSnapshot,
        schoolActor,
        workOrder({ organizationUnitId: schoolB.id, ownerUserId: schoolActor.id })
      )
    ).toBe(true);
    expect(
      isLaunchWorkOrderVisibleToActor(
        scopeSnapshot,
        unknownUnitActor,
        workOrder({ organizationUnitId: schoolA.id })
      )
    ).toBe(false);
    expect(
      isLaunchWorkOrderVisibleToActor(
        scopeSnapshot,
        unknownUnitActor,
        workOrder({ organizationUnitId: schoolA.id, ownerUserId: unknownUnitActor.id })
      )
    ).toBe(true);
  });
});
