import { API_BASE_URL } from "@/config/appConfig";
import {
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary
} from "./enterpriseLocalReadModels";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import { localEnterpriseState } from "./enterpriseApiLocalState";
import { buildLocalProgressAnalytics } from "./enterpriseLocalLearningAnalytics";
import { buildLocalEnterpriseIncidentQueueSummary } from "./enterpriseLocalIncidentOperations";
import { buildLocalLaunchWorkOrderQueueSummary } from "./enterpriseLocalLaunchWorkOrders";
import {
  buildLocalReviewTaskQueueSummary,
  buildLocalUsageReport
} from "./enterpriseLocalReports";
import { parseEnterpriseResponse } from "./enterpriseApiResponse";
import {
  buildLocalEnterpriseProcurementReadinessPacket,
  buildLocalLaunchEvidencePacket,
  buildLocalRenewalEvidencePacket,
  buildLocalTrustEvidencePacket
} from "./enterpriseApiEvidencePackets";
import type {
  AuditIntegrityReport,
  AuditLogEntry,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseIncidentQueueSummary,
  EnterpriseProgressAnalytics,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRenewalEvidencePacket,
  EnterpriseReportPeriodInput,
  EnterpriseServiceHealthSummary,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket,
  EnterpriseUsageReport,
  LaunchEvidencePacket,
  LaunchReadinessReport,
  LaunchWorkOrderQueueSummary,
  ReviewTaskQueueSummary,
  UsageAnalytics
} from "./types";

export async function fetchEnterpriseAnalytics(): Promise<UsageAnalytics> {
  if (!API_BASE_URL) {
    return localEnterpriseState.snapshot.analytics;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/analytics`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<UsageAnalytics>(response, "analytics");
}

export async function fetchEnterpriseImplementationReadiness(): Promise<LaunchReadinessReport> {
  if (!API_BASE_URL) {
    return localEnterpriseState.snapshot.launchReadiness;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/implementation-readiness`,
    {
      headers: enterpriseHeaders(true)
    }
  );

  return parseEnterpriseResponse<LaunchReadinessReport>(response, "readiness");
}

export async function fetchEnterpriseServiceHealth(): Promise<EnterpriseServiceHealthSummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseServiceHealthSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/service-health`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseServiceHealthSummary>(response, "summary");
}

export async function fetchEnterpriseContinuity(): Promise<EnterpriseContinuitySummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseContinuitySummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/continuity`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseContinuitySummary>(response, "summary");
}

export async function fetchEnterpriseSupportSla(): Promise<EnterpriseSupportSlaSummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseSupportSlaSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/support-sla`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseSupportSlaSummary>(response, "summary");
}

export async function fetchEnterpriseAccessibility(): Promise<EnterpriseAccessibilitySummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseAccessibilitySummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/accessibility`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseAccessibilitySummary>(response, "summary");
}

export async function fetchEnterpriseProcurementReadiness(): Promise<EnterpriseProcurementReadinessPacket> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseProcurementReadinessPacket();
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/procurement-readiness`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseProcurementReadinessPacket>(response, "packet");
}

export async function fetchEnterpriseAuditLog(): Promise<AuditLogEntry[]> {
  if (!API_BASE_URL) {
    return localEnterpriseState.auditLog;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/audit-log`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<AuditLogEntry[]>(response, "auditLog");
}

export async function fetchEnterpriseAuditIntegrity(): Promise<AuditIntegrityReport> {
  if (!API_BASE_URL) {
    const sealedEntries = localEnterpriseState.auditLog.filter((entry) => entry.hash && entry.previousHash).length;

    return {
      checkedAt: new Date().toISOString(),
      valid: localEnterpriseState.auditLog.length === 0 || sealedEntries === localEnterpriseState.auditLog.length,
      totalEntries: localEnterpriseState.auditLog.length,
      sealedEntries,
      latestHash: localEnterpriseState.auditLog[0]?.hash
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/audit-log/integrity`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<AuditIntegrityReport>(response, "integrity");
}

export async function fetchEnterpriseReviewTaskQueue(): Promise<ReviewTaskQueueSummary> {
  if (!API_BASE_URL) {
    return buildLocalReviewTaskQueueSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/review-tasks`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<ReviewTaskQueueSummary>(response, "queue");
}

export async function fetchEnterpriseUsageReport(
  input?: EnterpriseReportPeriodInput
): Promise<EnterpriseUsageReport> {
  if (!API_BASE_URL) {
    return buildLocalUsageReport(localEnterpriseState.snapshot, localEnterpriseState.auditLog, input);
  }

  const params = new URLSearchParams();
  if (input?.periodStart) {
    params.set("periodStart", input.periodStart);
  }
  if (input?.periodEnd) {
    params.set("periodEnd", input.periodEnd);
  }

  const queryString = params.toString();
  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/reports/usage${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders(true)
    }
  );

  return parseEnterpriseResponse<EnterpriseUsageReport>(response, "report");
}

export async function fetchEnterpriseProgressAnalytics(): Promise<EnterpriseProgressAnalytics> {
  if (!API_BASE_URL) {
    return buildLocalProgressAnalytics(recomputeApprovalQueue(localEnterpriseState.snapshot));
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/progress-analytics`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseProgressAnalytics>(response, "progress");
}

export async function fetchEnterpriseRenewalEvidencePacket(
  input?: EnterpriseReportPeriodInput
): Promise<EnterpriseRenewalEvidencePacket> {
  if (!API_BASE_URL) {
    return buildLocalRenewalEvidencePacket(input);
  }

  const params = new URLSearchParams();
  if (input?.periodStart) {
    params.set("periodStart", input.periodStart);
  }
  if (input?.periodEnd) {
    params.set("periodEnd", input.periodEnd);
  }

  const queryString = params.toString();
  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/reports/renewal-evidence${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders(true)
    }
  );

  return parseEnterpriseResponse<EnterpriseRenewalEvidencePacket>(response, "packet");
}

export async function fetchEnterpriseLaunchEvidencePacket(): Promise<LaunchEvidencePacket> {
  if (!API_BASE_URL) {
    return buildLocalLaunchEvidencePacket();
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/implementation/launch-evidence`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<LaunchEvidencePacket>(response, "packet");
}

export async function fetchEnterpriseTrustEvidencePacket(): Promise<EnterpriseTrustEvidencePacket> {
  if (!API_BASE_URL) {
    return buildLocalTrustEvidencePacket();
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/reports/trust-evidence`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseTrustEvidencePacket>(response, "packet");
}

export async function fetchEnterpriseIncidentQueue(): Promise<EnterpriseIncidentQueueSummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseIncidentQueueSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/incidents`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseIncidentQueueSummary>(response, "queue");
}

export async function fetchEnterpriseLaunchWorkOrderQueue(): Promise<LaunchWorkOrderQueueSummary> {
  if (!API_BASE_URL) {
    return buildLocalLaunchWorkOrderQueueSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/launch-work-orders`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<LaunchWorkOrderQueueSummary>(response, "queue");
}
