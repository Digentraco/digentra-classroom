import { API_BASE_URL } from "@/config/appConfig";
import {
  buildLocalEnterpriseIdpDirectoryReadinessSummary,
  buildLocalEnterpriseSsoReadinessSummary,
  runLocalIdpDirectoryReadinessHardening,
  runLocalSsoReadinessHardening
} from "./enterpriseLocalIdentityReadiness";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  parseEnterpriseJsonPayload,
  parseEnterpriseResponse
} from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { runEnterpriseIdentityProviderDirectorySync } from "./enterpriseApiIdentityRoster";
import { buildLocalEnterpriseProcurementReadinessPacket } from "./enterpriseApiEvidencePackets";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  hydrateEnterpriseSsoHardeningMutationResult,
  type EnterpriseSsoHardeningMutationWireResult
} from "./enterpriseSsoMutationResult";
import type {
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseSnapshot,
  HardenEnterpriseIdpDirectoryInput,
  HardenEnterpriseIdpDirectoryResult,
  HardenEnterpriseSsoInput,
  HardenEnterpriseSsoResult
} from "./types";

export async function fetchEnterpriseIdpDirectoryReadiness(): Promise<EnterpriseIdpDirectoryReadinessSummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseIdpDirectoryReadinessSummary(localEnterpriseState.snapshot);
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/idp-directory-readiness`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseIdpDirectoryReadinessSummary>(response, "summary");
}

export async function hardenEnterpriseIdpDirectoryReadiness(
  input: HardenEnterpriseIdpDirectoryInput = {}
): Promise<HardenEnterpriseIdpDirectoryResult> {
  if (!API_BASE_URL) {
    return runLocalIdpDirectoryReadinessHardening({
      buildProcurementReadiness: buildLocalEnterpriseProcurementReadinessPacket,
      getSnapshot: () => localEnterpriseState.snapshot,
      input,
      runDirectorySync: runEnterpriseIdentityProviderDirectorySync
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/idp-directory-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<HardenEnterpriseIdpDirectoryResult>(response, "result");
}

export async function hardenEnterpriseSsoReadiness(
  input: HardenEnterpriseSsoInput = {}
): Promise<HardenEnterpriseSsoResult> {
  if (!API_BASE_URL) {
    const result = runLocalSsoReadinessHardening({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      ssoReadiness: buildLocalEnterpriseSsoReadinessSummary({
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog
      }),
      procurementReadiness: buildLocalEnterpriseProcurementReadinessPacket()
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/sso-hardening`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response) as {
    error?: unknown;
    result?: Partial<HardenEnterpriseSsoResult> &
      Partial<EnterpriseSsoHardeningMutationWireResult>;
    success?: boolean;
  };
  const result = payload.result;

  if (!response.ok || payload.success !== true || !result) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Enterprise SSO hardening failed with status ${response.status}.`,
      { status: response.status }
    );
  }

  if (result.snapshot) {
    const snapshot = withEnterpriseSnapshotDefaults(result.snapshot as EnterpriseSnapshot);

    return {
      snapshot,
      ssoReadiness: result.ssoReadiness ??
        buildLocalEnterpriseSsoReadinessSummary({
          snapshot,
          auditLog: localEnterpriseState.auditLog
        }),
      procurementReadiness: result.procurementReadiness ??
        buildLocalEnterpriseProcurementReadinessPacket()
    };
  }

  if (result.sso && Array.isArray(result.mappings)) {
    const snapshot = withEnterpriseSnapshotDefaults(
      hydrateEnterpriseSsoHardeningMutationResult(
        localEnterpriseState.snapshot,
        result as EnterpriseSsoHardeningMutationWireResult
      )
    );

    return {
      snapshot,
      ssoReadiness: result.ssoReadiness ??
        buildLocalEnterpriseSsoReadinessSummary({
          snapshot,
          auditLog: localEnterpriseState.auditLog
        }),
      procurementReadiness: result.procurementReadiness ??
        buildLocalEnterpriseProcurementReadinessPacket()
    };
  }

  throw new EnterpriseApiError("Enterprise SSO hardening response did not include a snapshot or mutation result.");
}
