import { describe, expect, it } from "vitest";
import type { AuditLogEntry } from "@/features/enterprise/types";
import {
  accessibilityTone,
  aiSafetyTone,
  auditMatchesFilter,
  continuityTone,
  formatShortDate,
  healthTone,
  launchApprovalTone,
  launchRequirementTone,
  notificationTone,
  procurementTone,
  reviewTaskTone,
  serviceHealthTone,
  trustEvidenceTone,
  workOrderTone
} from "./adminCommandCenterViewModel";

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"]
): AuditLogEntry {
  return {
    id: `audit_${action}`,
    tenantId: "tenant_northview",
    actorId: "user_owner",
    actorName: "Owner",
    actorRoles: ["owner"],
    action,
    entityType,
    createdAt: "2026-06-16T12:00:00.000Z"
  };
}

describe("admin command center view model", () => {
  it("matches audit rows to command center filters", () => {
    expect(auditMatchesFilter(auditEntry("roster.sync.run", "roster_sync"), "roster")).toBe(true);
    expect(auditMatchesFilter(auditEntry("policy.violation.resolved", "policy_violation"), "policy")).toBe(true);
    expect(auditMatchesFilter(auditEntry("session.blocked", "session"), "security")).toBe(true);
    expect(auditMatchesFilter(auditEntry("report.export.requested", "report_export"), "exports")).toBe(true);
    expect(auditMatchesFilter(auditEntry("tenant.health.reviewed", "tenant_health"), "roster")).toBe(false);
    expect(auditMatchesFilter(auditEntry("tenant.health.reviewed", "tenant_health"), "all")).toBe(true);
  });

  it("maps enterprise health and readiness states to stable status tones", () => {
    expect(notificationTone("critical")).toBe("danger");
    expect(notificationTone("warning")).toBe("warning");
    expect(reviewTaskTone("overdue", "normal")).toBe("danger");
    expect(reviewTaskTone("open", "high")).toBe("warning");
    expect(aiSafetyTone("blocked", "low")).toBe("danger");
    expect(aiSafetyTone("cleared", "low")).toBe("success");
    expect(healthTone("healthy")).toBe("success");
    expect(healthTone("watch")).toBe("warning");
    expect(serviceHealthTone("maintenance")).toBe("warning");
    expect(serviceHealthTone("down")).toBe("danger");
    expect(continuityTone("ready")).toBe("success");
    expect(accessibilityTone("blocked")).toBe("danger");
    expect(procurementTone("needs_attention")).toBe("warning");
    expect(workOrderTone("completed")).toBe("success");
    expect(launchApprovalTone("approval_required")).toBe("warning");
    expect(launchRequirementTone("required")).toBe("warning");
    expect(trustEvidenceTone("blocked")).toBe("danger");
  });

  it("formats missing and provided dates for compact admin rows", () => {
    expect(formatShortDate()).toBe("Not set");
    expect(formatShortDate("2026-06-16T12:00:00.000Z")).not.toBe("Not set");
  });
});
