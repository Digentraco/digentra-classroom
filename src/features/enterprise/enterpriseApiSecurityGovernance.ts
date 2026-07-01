import { API_BASE_URL, ENTERPRISE_ACTOR_ID } from "@/config/appConfig";
import {
  buildLocalAiSafetyEvaluationSummary,
  buildLocalEnterpriseLegalPrivacySummary
} from "./enterpriseLocalReadModels";
import { runLocalAiSafetyHardening } from "./enterpriseLocalAiSafetyHardening";
import { runLocalAccessReviewCompletion } from "./enterpriseLocalAccessReviewCompletion";
import { runLocalLaunchOperationsPolicyUpdate } from "./enterpriseLocalLaunchOperationsPolicyUpdate";
import { runLocalTenantSecurityPolicyUpdate } from "./enterpriseLocalTenantSecurityPolicyUpdate";
import { runLocalRolePermissionsUpdate } from "./enterpriseLocalRolePermissions";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import { runLocalAccessReviewCreation } from "./enterpriseLocalAccessReviewCreation";
import { runLocalExportPolicyUpdate } from "./enterpriseLocalSettingsUpdates";
import { runLocalPolicyViolationStatusUpdate } from "./enterpriseLocalPolicyViolationStatusUpdate";
import { runLocalPolicyReadinessHardening } from "./enterpriseLocalPolicyReadiness";
import { runLocalAccessReviewReadinessHardening } from "./enterpriseLocalAccessReviewReadiness";
import { runLocalDataRetention } from "./enterpriseLocalDataRetentionRun";
import { runLocalDataGovernanceHardening } from "./enterpriseLocalDataSubjectRequests";
import { runLocalCompliancePolicyRuleUpdate } from "./enterpriseLocalCompliancePolicyRuleUpdate";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { runLocalRiskRemediationPlanCreation } from "./enterpriseLocalRiskRemediationPlan";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { runLocalPolicyViolationWorkOrderCreation } from "./enterpriseLocalLaunchWorkOrders";
import {
  parseEnterpriseJsonPayload,
  parseEnterpriseResultWithSnapshot,
  parseEnterpriseResponse,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { buildCompleteAccessReviewRequestBody } from "./enterpriseAccessReviewRequest";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateCompliancePolicyRuleRequestBody } from "./enterpriseCompliancePolicyRequest";
import { buildUpdateRolePermissionsRequestBody } from "./enterpriseRbacRequest";
import { buildUpdateTenantSecurityPolicyRequestBody } from "./enterpriseSecurityPolicyRequest";
import {
  buildLocalEnterpriseProcurementReadinessPacket,
  buildLocalTrustEvidencePacket
} from "./enterpriseApiEvidencePackets";
import { updateEnterpriseLaunchWorkOrder } from "./enterpriseApiLaunchWorkOrders";
import { fetchEnterpriseSnapshot } from "./enterpriseApiSnapshot";
import type {
  AccessReview,
  AccessReviewResult,
  AiSafetyEvaluationSummary,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  CreatePolicyViolationWorkOrdersInput,
  CreateRiskRemediationPlanInput,
  CreateRiskRemediationPlanResult,
  EnterpriseLegalPrivacySummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRiskRegister,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAccessReviewInput,
  HardenEnterpriseAccessReviewResult,
  HardenEnterpriseAiSafetyInput,
  HardenEnterpriseAiSafetyResult,
  HardenEnterpriseDataGovernanceInput,
  HardenEnterpriseDataGovernanceResult,
  HardenEnterprisePolicyReadinessInput,
  HardenEnterprisePolicyReadinessResult,
  PolicyViolationWorkOrderResult,
  RunDataRetentionInput,
  UpdateCompliancePolicyRuleInput,
  UpdateLaunchOperationsPolicyInput,
  UpdatePolicyViolationStatusInput,
  UpdateRolePermissionsInput,
  UpdateTenantExportPolicyInput,
  UpdateTenantSecurityInput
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

export async function fetchEnterpriseRiskRegister(): Promise<EnterpriseRiskRegister> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseRiskRegister(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/risk-register`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseRiskRegister>(response, "register");
}

export async function fetchEnterpriseLegalPrivacy(): Promise<EnterpriseLegalPrivacySummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseLegalPrivacySummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/legal-privacy`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseLegalPrivacySummary>(response, "summary");
}

export async function createEnterpriseRiskRemediationPlan(
  input: CreateRiskRemediationPlanInput = {}
): Promise<CreateRiskRemediationPlanResult> {
  if (!API_BASE_URL) {
    const register = buildLocalEnterpriseRiskRegister(localEnterpriseState.snapshot);
    const result = runLocalRiskRemediationPlanCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      register,
      actorId: ENTERPRISE_ACTOR_ID,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      register: buildLocalEnterpriseRiskRegister(result.snapshot),
      plan: result.plan
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/risk-register/remediation-plan`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const result = await parseEnterpriseResponse<Partial<CreateRiskRemediationPlanResult>>(
    response,
    "result"
  );

  if (!result.plan) {
    throw new EnterpriseApiError("Risk remediation response did not include a plan.", {
      code: "risk_remediation_plan_missing"
    });
  }

  return {
    snapshot: result.snapshot ?? await fetchEnterpriseSnapshot(),
    register: result.register ?? await fetchEnterpriseRiskRegister(),
    plan: result.plan
  };
}

export async function fetchEnterpriseAiSafetyEvaluations(): Promise<AiSafetyEvaluationSummary> {
  if (!API_BASE_URL) {
    return buildLocalAiSafetyEvaluationSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/ai-safety/evaluations`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<AiSafetyEvaluationSummary>(response, "summary");
}

function defaultLocalAiSafetyReviewNote() {
  return `AI safety evaluations reviewed by ${localEnterpriseState.snapshot.user.name}; flagged classroom resources were cleared for procurement evidence.`;
}

export async function hardenEnterpriseAiSafetyReadiness(
  input: HardenEnterpriseAiSafetyInput = {}
): Promise<HardenEnterpriseAiSafetyResult> {
  if (!API_BASE_URL) {
    const result = runLocalAiSafetyHardening({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      defaultReviewNote: defaultLocalAiSafetyReviewNote(),
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      reviewedEvaluationIds: result.reviewedEvaluationIds,
      aiSafetySummary: buildLocalAiSafetyEvaluationSummary(localEnterpriseState.snapshot),
      procurementReadiness: buildLocalEnterpriseProcurementReadinessPacket(),
      trustEvidence: buildLocalTrustEvidencePacket()
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/ai-safety-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseAiSafetyResult>(response, {
    failureMessagePrefix: "AI safety hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function createEnterprisePolicyViolationWorkOrders(
  input: CreatePolicyViolationWorkOrdersInput = {}
): Promise<PolicyViolationWorkOrderResult> {
  if (!API_BASE_URL) {
    const result = runLocalPolicyViolationWorkOrderCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      queue: result.queue,
      workOrders: result.workOrders,
      skippedViolationIds: result.skippedViolationIds
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/compliance/violations/work-orders`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<PolicyViolationWorkOrderResult>(response, "result");
}

export async function hardenEnterprisePolicyReadiness(
  input: HardenEnterprisePolicyReadinessInput = {}
): Promise<HardenEnterprisePolicyReadinessResult> {
  if (!API_BASE_URL) {
    return runLocalPolicyReadinessHardening({
      actorName: localEnterpriseState.snapshot.user.name,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      createPolicyViolationWorkOrders: createEnterprisePolicyViolationWorkOrders,
      input,
      updateLaunchWorkOrder: updateEnterpriseLaunchWorkOrder,
      updatePolicyViolationStatus: updateEnterprisePolicyViolationStatus
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/policy-readiness-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterprisePolicyReadinessResult>(response, {
    failureMessagePrefix: "Policy readiness hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function updateEnterpriseExportPolicy(
  input: UpdateTenantExportPolicyInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalExportPolicyUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/export-policy`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function updateEnterpriseLaunchOperationsPolicy(
  input: UpdateLaunchOperationsPolicyInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalLaunchOperationsPolicyUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/launch-operations-policy`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function updateEnterpriseSecurityPolicy(
  input: UpdateTenantSecurityInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTenantSecurityPolicyUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security-policy`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateTenantSecurityPolicyRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function runEnterpriseDataRetention(
  input: RunDataRetentionInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalDataRetention({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/data-governance/retention-runs`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("data-retention")
    },
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function hardenEnterpriseDataGovernanceReadiness(
  input: HardenEnterpriseDataGovernanceInput
): Promise<HardenEnterpriseDataGovernanceResult> {
  if (!API_BASE_URL) {
    const result = runLocalDataGovernanceHardening({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      updatedRequestIds: result.updatedRequestIds,
      openDataSubjectRequests: result.openDataSubjectRequests,
      procurementReadiness: buildLocalEnterpriseProcurementReadinessPacket(),
      trustEvidence: buildLocalTrustEvidencePacket()
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/data-governance-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseDataGovernanceResult>(response, {
    failureMessagePrefix: "Data governance hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function updateEnterpriseCompliancePolicyRule(
  input: UpdateCompliancePolicyRuleInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalCompliancePolicyRuleUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/compliance/policies/${input.id}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateCompliancePolicyRuleRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function acknowledgeEnterprisePolicyViolation(
  violationId: string
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalPolicyViolationStatusUpdate({
      violationId,
      input: { status: "acknowledged" },
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/compliance/violations/${violationId}/acknowledge`,
    {
      method: "POST",
      headers: enterpriseHeaders(true)
    }
  );

  return parseMutationSnapshotOrRefresh(response);
}

export async function updateEnterprisePolicyViolationStatus(
  violationId: string,
  input: UpdatePolicyViolationStatusInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalPolicyViolationStatusUpdate({
      violationId,
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/compliance/violations/${violationId}/status`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(input)
    }
  );

  return parseMutationSnapshotOrRefresh(response);
}

export async function updateEnterpriseRolePermissions(
  input: UpdateRolePermissionsInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalRolePermissionsUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/access-control/roles/${input.role}`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateRolePermissionsRequestBody(input))
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}

export async function createEnterpriseAccessReview(
  input: CreateAccessReviewInput = {}
): Promise<AccessReviewResult> {
  if (!API_BASE_URL) {
    const result = runLocalAccessReviewCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return { snapshot: result.snapshot, review: result.review };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/access-control/reviews`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });
  const review = await parseEnterpriseResponse<AccessReview>(response, "review");
  const payload = await fetchEnterpriseSnapshot();

  return { snapshot: payload, review };
}

export async function completeEnterpriseAccessReview(
  input: CompleteAccessReviewInput
): Promise<AccessReviewResult> {
  if (!API_BASE_URL) {
    const result = runLocalAccessReviewCompletion({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      review: result.review
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/access-control/reviews/${encodeURIComponent(input.id)}/complete`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildCompleteAccessReviewRequestBody(input))
    }
  );
  const review = await parseEnterpriseResponse<AccessReview>(response, "review");
  const snapshot = await fetchEnterpriseSnapshot();

  return { snapshot, review };
}

export async function hardenEnterpriseAccessReviewReadiness(
  input: HardenEnterpriseAccessReviewInput = {}
): Promise<HardenEnterpriseAccessReviewResult> {
  if (!API_BASE_URL) {
    return runLocalAccessReviewReadinessHardening({
      actorName: localEnterpriseState.snapshot.user.name,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      completeAccessReview: completeEnterpriseAccessReview,
      createAccessReview: createEnterpriseAccessReview,
      input,
      snapshot: localEnterpriseState.snapshot
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/access-review-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || !payload?.success || !payload.snapshot || !payload.review) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Access review hardening failed with status ${response.status}.`
    );
  }

  return {
    snapshot: withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot),
    review: payload.review as AccessReview,
    createdReview: Boolean(payload.createdReview),
    completedReview: Boolean(payload.completedReview),
    procurementReadiness: payload.procurementReadiness as EnterpriseProcurementReadinessPacket,
    trustEvidence: payload.trustEvidence as EnterpriseTrustEvidencePacket
  };
}
