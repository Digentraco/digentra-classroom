import {
  API_BASE_URL,
  ENTERPRISE_ACTOR_ID
} from "@/config/appConfig";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalApprovalRequestCreation } from "./enterpriseLocalApprovalRequestCreation";
import { runLocalAdminNotificationUpdate } from "./enterpriseLocalAdminNotificationUpdate";
import { runLocalTenantHealthReview } from "./enterpriseLocalTenantHealthReview";
import { runLocalApprovalStatusUpdate } from "./enterpriseLocalApprovalStatus";
import {
  applySessionPolicyExceptionApproval,
  applySessionPolicyExceptionApprovalStatus
} from "./enterpriseSessionPolicyExceptionApprovals";
import { runLocalEnterpriseIncidentCreation } from "./enterpriseLocalIncidentCreation";
import { runLocalDataExportCreation } from "./enterpriseLocalDataExportCreation";
import {
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import { runLocalReportExport } from "./enterpriseLocalReportExports";
import { runLocalCustomerSuccessMilestoneUpdate } from "./enterpriseLocalCustomerSuccessMilestoneUpdate";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { buildLocalRiskRemediationPlanFromAudit } from "./enterpriseLocalRiskRemediationPlan";
import { runLocalEnterpriseIncidentUpdate } from "./enterpriseLocalIncidentUpdates";
import {
  runLocalLaunchSlaMonitor,
  runLocalLaunchWorkOrderSlaReview
} from "./enterpriseLocalLaunchWorkOrders";
import { buildLocalUsageReport } from "./enterpriseLocalReports";
import {
  parseEnterpriseResponse,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { fetchEnterpriseSnapshot } from "./enterpriseApiSnapshot";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import {
  buildUpdateAdminNotificationRequestBody,
  buildUpdateApprovalStatusRequestBody,
  buildUpdateCustomerSuccessMilestoneRequestBody
} from "./enterpriseOperationalStatusRequest";
import {
  buildLocalEnterpriseProcurementReadinessPacket,
  buildLocalLaunchEvidencePacket,
  buildLocalRenewalEvidencePacket,
  buildLocalTrustEvidencePacket
} from "./enterpriseApiEvidencePackets";
import type {
  ApprovalStatus,
  CreateApprovalRequestInput,
  CreateDataExportRequestInput,
  CreateEnterpriseIncidentInput,
  CreateEnterpriseReportExportInput,
  CreateSessionPolicyExceptionApprovalInput,
  EnterpriseIncidentMutationResult,
  EnterpriseSnapshot,
  LaunchSlaMonitorRunResult,
  LaunchWorkOrderSlaReviewResult,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput,
  UpdateAdminNotificationInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateEnterpriseIncidentInput,
  UpdateSessionPolicyExceptionApprovalInput,
  SessionPolicyExceptionApprovalResult
} from "./types";

async function parseMutationSnapshotOrRefresh(response: Response): Promise<EnterpriseSnapshot> {
  try {
    return await parseEnterpriseSnapshotResponse(response.clone());
  } catch (error) {
    if (!response.ok) {
      throw error;
    }
  }

  await parseEnterpriseResponse<Record<string, unknown>>(response, "result");
  return fetchEnterpriseSnapshot();
}

export async function reviewEnterpriseLaunchWorkOrderSla(
  input: ReviewLaunchWorkOrderSlaInput = {}
): Promise<LaunchWorkOrderSlaReviewResult> {
  if (!API_BASE_URL) {
    const result = runLocalLaunchWorkOrderSlaReview({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      queue: result.queue,
      reviewedAt: result.reviewedAt,
      eventsCreated: result.eventsCreated,
      notificationsCreated: result.notificationsCreated,
      escalated: result.escalated
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/launch-work-orders/sla-review`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<LaunchWorkOrderSlaReviewResult>(response, "result");
}

export async function runEnterpriseLaunchSlaMonitor(
  input: RunLaunchSlaMonitorInput = {},
  options: { signal?: AbortSignal } = {}
): Promise<LaunchSlaMonitorRunResult> {
  if (options.signal?.aborted) {
    const error = new Error("Launch SLA monitor request was cancelled.");
    error.name = "AbortError";
    throw error;
  }

  if (!API_BASE_URL) {
    const result = await runLocalLaunchSlaMonitor({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      queue: result.queue,
      digest: result.digest
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/launch-work-orders/sla-monitor`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    signal: options.signal,
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<LaunchSlaMonitorRunResult>(response, "result");
}

export async function createEnterpriseIncident(
  input: CreateEnterpriseIncidentInput
): Promise<EnterpriseIncidentMutationResult> {
  if (!API_BASE_URL) {
    const result = runLocalEnterpriseIncidentCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      incident: result.incident,
      queue: result.queue,
      workOrder: result.workOrder
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/incidents`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<EnterpriseIncidentMutationResult>(response, "result");
}

export async function updateEnterpriseIncident(
  input: UpdateEnterpriseIncidentInput
): Promise<EnterpriseIncidentMutationResult> {
  if (!API_BASE_URL) {
    const result = runLocalEnterpriseIncidentUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      incident: result.incident,
      queue: result.queue,
      workOrder: result.workOrder
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/incidents/${encodeURIComponent(input.id)}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<EnterpriseIncidentMutationResult>(response, "result");
}

export async function createEnterpriseReportExport(
  input: CreateEnterpriseReportExportInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalReportExport({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      builders: {
        buildUsageReport: (reportInput) =>
          buildLocalUsageReport(localEnterpriseState.snapshot, localEnterpriseState.auditLog, reportInput),
        buildRenewalEvidencePacket: buildLocalRenewalEvidencePacket,
        buildLaunchEvidencePacket: buildLocalLaunchEvidencePacket,
        buildTrustEvidencePacket: buildLocalTrustEvidencePacket,
        buildProcurementReadinessPacket: buildLocalEnterpriseProcurementReadinessPacket,
        buildRiskRegister: () => buildLocalEnterpriseRiskRegister(localEnterpriseState.snapshot),
        buildRiskRemediationPlanFromAudit: (riskRegister) =>
          buildLocalRiskRemediationPlanFromAudit({
            snapshot: localEnterpriseState.snapshot,
            register: riskRegister,
            auditLog: localEnterpriseState.auditLog,
            actorId: ENTERPRISE_ACTOR_ID
          })
      },
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/reports/exports`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("report-export")
    },
    body: JSON.stringify(input)
  });

  return parseMutationSnapshotOrRefresh(response);
}

export async function createEnterpriseDataExport(
  input: CreateDataExportRequestInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalDataExportCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/data-governance/exports`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("data-export")
    },
    body: JSON.stringify(input)
  });

  return parseMutationSnapshotOrRefresh(response);
}

export async function createEnterpriseApprovalRequest(
  input: CreateApprovalRequestInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalApprovalRequestCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/approvals`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function createEnterpriseSessionPolicyExceptionApproval(
  input: CreateSessionPolicyExceptionApprovalInput
): Promise<SessionPolicyExceptionApprovalResult> {
  if (!API_BASE_URL) {
    const result = applySessionPolicyExceptionApproval({
      actor: localEnterpriseState.snapshot.user,
      createAuditLogEntry: createLocalAuditLogEntry,
      reviewerNote: input.reviewerNote,
      sessionId: input.sessionId,
      snapshot: localEnterpriseState.snapshot
    });
    commitLocalEnterpriseState({
      snapshot: result.snapshot,
      auditLog: [...result.auditLog, ...localEnterpriseState.auditLog]
    });

    return {
      snapshot: localEnterpriseState.snapshot,
      approval: result.approval
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/sessions/${encodeURIComponent(input.sessionId)}/policy-exception-approvals`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify({ reviewerNote: input.reviewerNote })
    }
  );

  return parseEnterpriseResponse<SessionPolicyExceptionApprovalResult>(response, "result");
}

export async function updateEnterpriseSessionPolicyExceptionApproval(
  input: UpdateSessionPolicyExceptionApprovalInput
): Promise<SessionPolicyExceptionApprovalResult> {
  if (!API_BASE_URL) {
    const result = applySessionPolicyExceptionApprovalStatus({
      actor: localEnterpriseState.snapshot.user,
      approvalId: input.id,
      createAuditLogEntry: createLocalAuditLogEntry,
      reviewerNote: input.reviewerNote,
      snapshot: localEnterpriseState.snapshot,
      status: input.status
    });
    commitLocalEnterpriseState({
      snapshot: result.snapshot,
      auditLog: [...result.auditLog, ...localEnterpriseState.auditLog]
    });

    return {
      snapshot: localEnterpriseState.snapshot,
      approval: result.approval
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/session-policy-exceptions/${encodeURIComponent(input.id)}/status`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify({
        reviewerNote: input.reviewerNote,
        status: input.status
      })
    }
  );

  return parseEnterpriseResponse<SessionPolicyExceptionApprovalResult>(response, "result");
}

export async function updateEnterpriseAdminNotification(
  input: UpdateAdminNotificationInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalAdminNotificationUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/admin-notifications/${input.id}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateAdminNotificationRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function reviewEnterpriseTenantHealth(): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTenantHealthReview({
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/customer-success/health-review`, {
    method: "POST",
    headers: enterpriseHeaders(true)
  });

  return parseMutationSnapshotOrRefresh(response);
}

export async function updateEnterpriseCustomerSuccessMilestone(
  input: UpdateCustomerSuccessMilestoneInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalCustomerSuccessMilestoneUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/customer-success/milestones/${input.id}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateCustomerSuccessMilestoneRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function updateEnterpriseApprovalStatus(
  id: string,
  status: ApprovalStatus
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalApprovalStatusUpdate({
      id,
      status,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/approvals/${id}/status`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateApprovalStatusRequestBody(status))
  });

  return parseEnterpriseSnapshotResponse(response);
}
