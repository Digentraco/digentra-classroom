import type {
  AuditLogEntry,
  CustomerSuccessMilestoneStatus,
  EnterpriseAccessibilityReadinessStatus,
  EnterpriseContinuityStatus,
  EnterpriseLegalPrivacyStatus,
  EnterpriseProcurementReadinessStatus,
  EnterpriseReportFormat,
  EnterpriseServiceHealthStatus,
  EnterpriseSupportSlaReadinessStatus,
  LaunchWorkOrderStatus,
  TenantHealthSignalStatus,
  TenantHealthStatus
} from "@/features/enterprise/types";

export type AuditFilter = "all" | "roster" | "policy" | "security" | "exports";
export type WorkOrderFilter = "visible" | "mine" | "unassigned" | "blocked";
export type StatusTone = "neutral" | "success" | "warning" | "danger";

export const auditFilters: AuditFilter[] = ["all", "roster", "policy", "security", "exports"];
export const workOrderFilters: WorkOrderFilter[] = ["visible", "mine", "unassigned", "blocked"];
export const exportFormats: EnterpriseReportFormat[] = ["json", "csv"];

export function auditMatchesFilter(entry: AuditLogEntry, filter: AuditFilter) {
  if (filter === "all") {
    return true;
  }

  const action = entry.action;
  const entityType = entry.entityType;

  if (filter === "roster") {
    return action.startsWith("roster.") || ["teacher", "classroom", "student"].includes(entityType);
  }

  if (filter === "policy") {
    return action.startsWith("policy.") || action.startsWith("approval.") || action.startsWith("ai.safety.");
  }

  if (filter === "security") {
    return action.includes("security") || action.includes("sso") || action.startsWith("session.");
  }

  return action.includes("export") || entityType.includes("export") || action.includes("report");
}

export function notificationTone(severity: "info" | "warning" | "critical"): StatusTone {
  if (severity === "critical") {
    return "danger";
  }

  return severity === "warning" ? "warning" : "neutral";
}

export function reviewTaskTone(status: string, priority: string): StatusTone {
  if (status === "overdue" || priority === "urgent") {
    return "danger";
  }

  if (priority === "high" || status === "in_progress") {
    return "warning";
  }

  return status === "completed" ? "success" : "neutral";
}

export function aiSafetyTone(status: string, riskLevel: string): StatusTone {
  if (status === "blocked" || riskLevel === "high") {
    return "danger";
  }

  if (status === "needs_review" || riskLevel === "medium") {
    return "warning";
  }

  return "success";
}

export function riskSeverityTone(severity: string): StatusTone {
  if (severity === "critical") {
    return "danger";
  }

  return severity === "warning" ? "warning" : "neutral";
}

export function healthTone(status: TenantHealthStatus): StatusTone {
  if (status === "healthy") {
    return "success";
  }

  return status === "watch" ? "warning" : "danger";
}

export function serviceHealthTone(status: EnterpriseServiceHealthStatus): StatusTone {
  if (status === "operational") {
    return "success";
  }

  if (status === "degraded" || status === "maintenance") {
    return "warning";
  }

  return "danger";
}

export function continuityTone(status: EnterpriseContinuityStatus): StatusTone {
  if (status === "ready") {
    return "success";
  }

  return status === "needs_attention" ? "warning" : "danger";
}

export function legalPrivacyTone(status: EnterpriseLegalPrivacyStatus): StatusTone {
  if (status === "ready") {
    return "success";
  }

  return status === "needs_attention" ? "warning" : "danger";
}

export function supportSlaTone(status: EnterpriseSupportSlaReadinessStatus): StatusTone {
  if (status === "ready") {
    return "success";
  }

  return status === "needs_attention" ? "warning" : "danger";
}

export function accessibilityTone(status: EnterpriseAccessibilityReadinessStatus): StatusTone {
  if (status === "ready") {
    return "success";
  }

  return status === "needs_attention" ? "warning" : "danger";
}

export function procurementTone(status: EnterpriseProcurementReadinessStatus): StatusTone {
  if (status === "ready") {
    return "success";
  }

  return status === "needs_attention" ? "warning" : "danger";
}

export function signalTone(status: TenantHealthSignalStatus): StatusTone {
  if (status === "positive") {
    return "success";
  }

  return status === "watch" ? "warning" : "danger";
}

export function milestoneTone(status: CustomerSuccessMilestoneStatus): StatusTone {
  if (status === "completed") {
    return "success";
  }

  if (status === "blocked") {
    return "danger";
  }

  return status === "in_progress" ? "warning" : "neutral";
}

export function workOrderTone(status: LaunchWorkOrderStatus): StatusTone {
  if (status === "blocked") {
    return "danger";
  }

  if (status === "open") {
    return "warning";
  }

  return status === "completed" ? "success" : "neutral";
}

export function launchCheckTone(status: string): StatusTone {
  if (status === "blocked") {
    return "danger";
  }

  return status === "warning" ? "warning" : "success";
}

export function launchApprovalTone(status?: string): StatusTone {
  if (status === "blocked") {
    return "danger";
  }

  return status === "approval_required" ? "warning" : "success";
}

export function launchRequirementTone(status: string): StatusTone {
  if (status === "blocked") {
    return "danger";
  }

  return status === "required" ? "warning" : "success";
}

export function trustEvidenceTone(status?: string): StatusTone {
  if (status === "blocked") {
    return "danger";
  }

  return status === "needs_attention" ? "warning" : "success";
}

export function formatShortDate(value?: string) {
  if (!value) {
    return "Not set";
  }

  return new Date(value).toLocaleDateString();
}
