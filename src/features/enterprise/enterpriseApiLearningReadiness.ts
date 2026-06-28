import { API_BASE_URL } from "@/config/appConfig";
import { buildLocalLmsSyncQueueSummary } from "./enterpriseLocalReadModels";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalLmsReadinessHardening } from "./enterpriseLocalLmsReadiness";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseAuditLog,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import { buildLocalCurriculumCoverageReport } from "./enterpriseLocalLearningAnalytics";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  parseEnterpriseResponse,
  parseEnterpriseResultWithSnapshot
} from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import {
  retryEnterpriseLmsSyncRun,
  syncEnterpriseAssignmentToLms
} from "./enterpriseApiLearning";
import { updateEnterpriseImplementationChecklistItem } from "./enterpriseApiImplementation";
import {
  hydrateEnterpriseAssignmentLmsSyncMutationResult
} from "./enterpriseAssignmentLmsSyncMutationResult";
import {
  buildLocalEnterpriseProcurementReadinessPacket,
  buildLocalTrustEvidencePacket
} from "./enterpriseApiEvidencePackets";
import type {
  CurriculumCoverageReport,
  HardenEnterpriseLmsReadinessInput,
  HardenEnterpriseLmsReadinessResult,
  LmsSyncQueueSummary
} from "./types";

export async function fetchEnterpriseLmsSyncQueue(): Promise<LmsSyncQueueSummary> {
  if (!API_BASE_URL) {
    return buildLocalLmsSyncQueueSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/lms-sync-queue`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<LmsSyncQueueSummary>(response, "queue");
}

export async function hardenEnterpriseLmsReadiness(
  input: HardenEnterpriseLmsReadinessInput = {}
): Promise<HardenEnterpriseLmsReadinessResult> {
  if (!API_BASE_URL) {
    return runLocalLmsReadinessHardening({
      buildLmsSyncQueue: buildLocalLmsSyncQueueSummary,
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      buildTrustEvidence: buildLocalTrustEvidencePacket,
      getSnapshot: () => localEnterpriseState.snapshot,
      input,
      recordReadinessAudit: ({ metadata, snapshot }) => {
        commitLocalEnterpriseAuditLog([
          createLocalAuditLogEntry(
            "lms.readiness_hardened",
            "enterprise",
            snapshot.tenant.id,
            metadata
          ),
          ...localEnterpriseState.auditLog
        ]);
      },
      retryLmsSyncRun: async (request) => {
        const result = await retryEnterpriseLmsSyncRun(request);

        return "lmsSyncRun" in result
          ? hydrateEnterpriseAssignmentLmsSyncMutationResult(
              localEnterpriseState.snapshot,
              result
            ).snapshot
          : result;
      },
      syncAssignmentToLms: async (request) => {
        const result = await syncEnterpriseAssignmentToLms(request);

        return "lmsSyncRun" in result
          ? hydrateEnterpriseAssignmentLmsSyncMutationResult(
              localEnterpriseState.snapshot,
              result
            ).snapshot
          : result;
      },
      updateImplementationChecklistItem: updateEnterpriseImplementationChecklistItem
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/lms/readiness-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResultWithSnapshot<HardenEnterpriseLmsReadinessResult>(response, {
    failureMessagePrefix: "LMS readiness hardening",
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}

export async function fetchCurriculumCoverageReport(): Promise<CurriculumCoverageReport> {
  if (!API_BASE_URL) {
    return buildLocalCurriculumCoverageReport(recomputeApprovalQueue(localEnterpriseState.snapshot));
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/curriculum/coverage`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<CurriculumCoverageReport>(response, "coverage");
}
