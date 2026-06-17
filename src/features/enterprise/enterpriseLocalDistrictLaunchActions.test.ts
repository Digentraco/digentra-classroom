import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalDistrictLaunchUnitAction } from "./enterpriseLocalDistrictLaunchActions";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T14:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local district launch actions", () => {
  it("activates a unit, creates a completed work order, and records launch audit evidence", () => {
    const result = runLocalDistrictLaunchUnitAction({
      input: {
        organizationUnitId: "org_district_northview",
        action: "activate_unit",
        note: "District launch owner approved activation."
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const unit = result.snapshot.organizationUnits.find((item) => item.id === "org_district_northview");

    expect(unit).toMatchObject({
      status: "active",
      updatedAt: now
    });
    expect(result.workOrder).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      organizationUnitId: "org_district_northview",
      category: "unit_activation",
      title: "Activate Northview District for rollout",
      description: "District launch owner approved activation.",
      priority: "high",
      status: "completed",
      completedAt: now,
      createdAt: now,
      updatedAt: now
    });
    expect(result.snapshot.launchWorkOrders[0]).toStrictEqual(result.workOrder);
    expect(result.snapshot.adminNotifications).toHaveLength(enterpriseSnapshot.adminNotifications.length);
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "district_launch.unit_action",
      "launch.work_order.created"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityType: "organization_unit",
      entityId: "org_district_northview",
      metadata: {
        action: "activate_unit",
        organizationUnitName: "Northview District",
        previousStatus: "implementation",
        nextStatus: "active",
        note: "District launch owner approved activation.",
        notificationId: null,
        workOrderId: result.workOrder?.id
      }
    });
    expect(result.console.unitSummaries.some((summary) =>
      summary.organizationUnitId === "org_district_northview"
    )).toBe(true);
  });

  it("creates capacity-plan notifications and open work orders without changing unit status", () => {
    const result = runLocalDistrictLaunchUnitAction({
      input: {
        organizationUnitId: "org_school_northview_middle",
        action: "create_capacity_plan"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });
    const notification = result.snapshot.adminNotifications[0];
    const unit = result.snapshot.organizationUnits.find((item) => item.id === "org_school_northview_middle");

    expect(unit).toMatchObject({
      status: "implementation",
      updatedAt: "2026-06-12T10:00:00.000Z"
    });
    expect(notification).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      category: "billing",
      severity: "warning",
      status: "unread",
      title: "Capacity plan needed for Northview Middle School",
      message: "Northview Middle School needs a launch capacity plan before district rollout can proceed.",
      entityType: "organization_unit",
      entityId: "org_school_northview_middle",
      createdAt: now
    });
    expect(result.workOrder).toMatchObject({
      organizationUnitId: "org_school_northview_middle",
      category: "capacity_plan",
      title: "Create rollout capacity plan for Northview Middle School",
      priority: "high",
      status: "open",
      sourceNotificationId: notification.id
    });
    expect(result.auditLog[0].metadata).toMatchObject({
      action: "create_capacity_plan",
      previousStatus: "implementation",
      nextStatus: "implementation",
      notificationId: notification.id,
      workOrderId: result.workOrder?.id
    });
  });

  it("rejects missing organization units", () => {
    expect(() =>
      runLocalDistrictLaunchUnitAction({
        input: {
          organizationUnitId: "missing_unit",
          action: "activate_unit"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalDistrictLaunchUnitAction({
        input: {
          organizationUnitId: "missing_unit",
          action: "activate_unit"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Organization unit was not found.");
  });
});
