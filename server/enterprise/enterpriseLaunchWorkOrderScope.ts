import type {
  EnterpriseRole,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  OrganizationUnit
} from "../../src/features/enterprise/types";

export interface LaunchWorkOrderScopeActor {
  id: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export function organizationScopeIds(
  snapshot: EnterpriseSnapshot,
  organizationUnit: OrganizationUnit
): Set<string> {
  if (organizationUnit.type !== "district") {
    return new Set([organizationUnit.id]);
  }

  return new Set([
    organizationUnit.id,
    ...snapshot.organizationUnits
      .filter((unit) => unit.parentId === organizationUnit.id && unit.status !== "archived")
      .map((unit) => unit.id)
  ]);
}

export function canManageAllLaunchWorkOrders(actor: LaunchWorkOrderScopeActor): boolean {
  return actor.roles.includes("owner") || !actor.organizationUnitId;
}

export function launchWorkOrderScopeIdsForActor(
  snapshot: EnterpriseSnapshot,
  actor: LaunchWorkOrderScopeActor
): Set<string> | undefined {
  if (canManageAllLaunchWorkOrders(actor)) {
    return undefined;
  }

  const actorUnit = snapshot.organizationUnits.find((unit) => unit.id === actor.organizationUnitId);

  return actorUnit ? organizationScopeIds(snapshot, actorUnit) : new Set<string>();
}

export function isLaunchWorkOrderVisibleToActor(
  snapshot: EnterpriseSnapshot,
  actor: LaunchWorkOrderScopeActor,
  workOrder: LaunchWorkOrder
): boolean {
  const scopeIds = launchWorkOrderScopeIdsForActor(snapshot, actor);

  return !scopeIds || scopeIds.has(workOrder.organizationUnitId) || workOrder.ownerUserId === actor.id;
}
