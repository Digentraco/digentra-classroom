import { describe, expect, it } from "vitest";
import {
  buildLocalRiskRemediationPlan,
  buildLocalRiskRemediationPlanFromAudit,
  localRiskNotificationCategory,
  localRiskNotificationEntityType,
  localRiskNotificationKey,
  runLocalRiskRemediationPlanCreation,
  selectLocalRiskRemediationItems
} from "./enterpriseLocalRiskRemediationPlan";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AdminNotification,
  AuditLogEntry,
  EnterpriseRiskItem,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T17:00:00.000Z";
const actorId = "enterprise_actor_test";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(metadata?: AuditLogEntry["metadata"]): AuditLogEntry {
  return {
    id: "audit_risk_plan",
    tenantId: enterpriseSnapshot.tenant.id,
    actorId,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action: "risk.remediation_plan.created",
    entityType: "enterprise",
    entityId: enterpriseSnapshot.tenant.id,
    createdAt: now,
    metadata
  };
}

function createAuditLogEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

function notificationForRisk(risk: EnterpriseRiskItem): AdminNotification {
  const category = localRiskNotificationCategory(risk.category);
  const entityType = localRiskNotificationEntityType(risk.entityType);

  return {
    id: "notification_matching_risk",
    tenantId: enterpriseSnapshot.tenant.id,
    category,
    severity: risk.severity,
    status: "unread",
    title: `Risk remediation: ${risk.title}`,
    message: risk.recommendedAction,
    entityType,
    entityId: risk.entityId ?? risk.id,
    createdAt: now
  };
}

describe("enterprise local risk remediation plan", () => {
  it("selects requested risks and caps remediation candidates", () => {
    const register = buildLocalEnterpriseRiskRegister(snapshot());
    const requested = register.items.slice(0, 2);
    const selected = selectLocalRiskRemediationItems(register, {
      riskIds: requested.map((risk) => risk.id)
    });

    expect(selected.map((risk) => risk.id)).toEqual(requested.map((risk) => risk.id));
    expect(
      selectLocalRiskRemediationItems(
        {
          ...register,
          items: Array.from({ length: 20 }, (_, index) => ({
            ...register.items[0],
            id: `risk_${index}`,
            status: "open"
          }))
        },
        {}
      )
    ).toHaveLength(12);
  });

  it("builds a counted plan with notification links, deduped recommendations, and deterministic metadata", () => {
    const baseSnapshot = snapshot();
    const register = buildLocalEnterpriseRiskRegister(baseSnapshot);
    const risk = register.items[0];
    const notification = notificationForRisk(risk);
    const plan = buildLocalRiskRemediationPlan({
      snapshot: baseSnapshot,
      selectedRisks: [risk, { ...risk, id: "risk_duplicate_action" }],
      notifications: [notification],
      existingNotifications: [],
      actorId,
      now,
      note: "  Review with district leadership.  "
    });

    expect(plan).toMatchObject({
      tenantId: baseSnapshot.tenant.id,
      generatedAt: now,
      createdById: actorId,
      createdByName: baseSnapshot.user.name,
      selectedRiskCount: 2,
      notificationsCreated: 1,
      note: "Review with district leadership."
    });
    expect(plan.critical + plan.warning + plan.info).toBe(2);
    expect(plan.actions[0]).toMatchObject({
      riskId: risk.id,
      notificationId: "notification_matching_risk",
      recommendedAction: risk.recommendedAction
    });
    expect(new Set(plan.recommendedSequence).size).toBe(plan.recommendedSequence.length);
  });

  it("reconstructs the latest plan from audit evidence", () => {
    const baseSnapshot = snapshot();
    const register = buildLocalEnterpriseRiskRegister(baseSnapshot);
    const plan = buildLocalRiskRemediationPlanFromAudit({
      snapshot: baseSnapshot,
      register,
      auditLog: [auditEntry({ selectedRiskCount: 3 })],
      actorId,
      now
    });

    expect(plan).toMatchObject({
      selectedRiskCount: 3,
      generatedAt: now,
      createdById: actorId,
      note: "Latest remediation plan reconstructed from audit evidence."
    });
    expect(plan?.actions).toHaveLength(3);
  });

  it("does not reconstruct a plan without audit evidence", () => {
    expect(
      buildLocalRiskRemediationPlanFromAudit({
        snapshot: snapshot(),
        register: buildLocalEnterpriseRiskRegister(snapshot()),
        auditLog: [],
        actorId,
        now
      })
    ).toBeUndefined();
  });

  it("produces stable notification keys for dedupe", () => {
    expect(
      localRiskNotificationKey({
        category: "policy",
        entityType: "policy_violation",
        entityId: "violation_1",
        title: "Risk remediation: policy"
      })
    ).toBe("policy:policy_violation:violation_1:Risk remediation: policy");
  });

  it("runs risk remediation plan creation with notification dedupe, snapshot update, and audit evidence", () => {
    const baseSnapshot = snapshot();
    const register = buildLocalEnterpriseRiskRegister(baseSnapshot);
    const risk = register.items[0];
    const result = runLocalRiskRemediationPlanCreation({
      input: {
        riskIds: [risk.id],
        note: "Escalate with owner."
      },
      snapshot: baseSnapshot,
      auditLog: [],
      register,
      actorId,
      now,
      notificationIdForRisk: (item) => `notification_${item.id}`,
      createAuditLogEntry
    });

    expect(result.selectedRisks.map((item) => item.id)).toEqual([risk.id]);
    expect(result.notifications).toEqual([
      expect.objectContaining({
        id: `notification_${risk.id}`,
        entityId: risk.entityId ?? risk.id,
        message: risk.recommendedAction,
        status: "unread"
      })
    ]);
    expect(result.snapshot.adminNotifications[0]).toEqual(result.notifications[0]);
    expect(result.plan).toMatchObject({
      selectedRiskCount: 1,
      notificationsCreated: 1,
      note: "Escalate with owner."
    });
    expect(result.plan.actions[0]?.notificationId).toBe(`notification_${risk.id}`);
    expect(result.auditLog[0]).toMatchObject({
      action: "risk.remediation_plan.created",
      entityType: "enterprise",
      entityId: baseSnapshot.tenant.id,
      metadata: {
        selectedRiskCount: 1,
        notificationsCreated: 1,
        notifyOwners: true
      }
    });
  });

  it("does not create duplicate or disabled owner notifications during plan creation", () => {
    const baseSnapshot = snapshot();
    const register = buildLocalEnterpriseRiskRegister(baseSnapshot);
    const risk = register.items[0];
    const existingNotification = notificationForRisk(risk);
    const deduped = runLocalRiskRemediationPlanCreation({
      input: {
        riskIds: [risk.id]
      },
      snapshot: {
        ...baseSnapshot,
        adminNotifications: [existingNotification]
      },
      auditLog: [],
      register,
      actorId,
      now,
      notificationIdForRisk: (item) => `notification_${item.id}`,
      createAuditLogEntry
    });
    const disabled = runLocalRiskRemediationPlanCreation({
      input: {
        riskIds: [risk.id],
        notifyOwners: false
      },
      snapshot: baseSnapshot,
      auditLog: [],
      register,
      actorId,
      now,
      notificationIdForRisk: (item) => `notification_${item.id}`,
      createAuditLogEntry
    });

    expect(deduped.notifications).toEqual([]);
    expect(deduped.snapshot.adminNotifications).toEqual([existingNotification]);
    expect(deduped.plan.actions[0]?.notificationId).toBe(existingNotification.id);
    expect(deduped.auditLog[0]?.metadata).toMatchObject({
      notificationsCreated: 0,
      notifyOwners: true
    });
    expect(disabled.notifications).toEqual([]);
    expect(disabled.snapshot.adminNotifications).toEqual(baseSnapshot.adminNotifications);
    expect(disabled.auditLog[0]?.metadata).toMatchObject({
      notificationsCreated: 0,
      notifyOwners: false
    });
  });
});
