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
import { parseEnterpriseResponse } from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { runEnterpriseIdentityProviderDirectorySync } from "./enterpriseApiIdentityRoster";
import { buildLocalEnterpriseProcurementReadinessPacket } from "./enterpriseApiEvidencePackets";
import type {
  EnterpriseIdpDirectoryReadinessSummary,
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

  return parseEnterpriseResponse<HardenEnterpriseSsoResult>(response, "result");
}
