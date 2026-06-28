import { API_BASE_URL } from "@/config/appConfig";
import { runLocalEnterpriseUserDeprovisioning } from "./enterpriseLocalUserDeprovisioning";
import { runLocalTenantPlanUpdate } from "./enterpriseLocalTenantPlanUpdate";
import {
  runLocalOrganizationUnitCreation,
  runLocalOrganizationUnitUpdate
} from "./enterpriseLocalOrganizationUnits";
import { runLocalUserRolesUpdate } from "./enterpriseLocalUserRolesUpdate";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  runLocalSchoolBrandingUpdate,
  runLocalWorkspaceModeUpdate
} from "./enterpriseLocalSettingsUpdates";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  parseEnterpriseResultWithSnapshot,
  parseEnterpriseJsonPayload,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateUserRolesRequestBody } from "./enterpriseRbacRequest";
import { buildDeprovisionEnterpriseUserRequestBody } from "./enterpriseUserDeprovisioningRequest";
import { buildUpdateWorkspaceModeRequestBody } from "./enterpriseWorkspaceRequest";
import type { EnterpriseOrganizationUnitMutationWireResult } from "./enterpriseOrganizationUnitMutationResult";
import {
  hydrateEnterpriseWorkspaceModeMutationResult,
  type EnterpriseWorkspaceModeMutationWireResult
} from "./enterpriseWorkspaceModeMutationResult";
import type {
  CreateOrganizationUnitInput,
  DeprovisionEnterpriseUserInput,
  DeprovisionEnterpriseUserResult,
  EnterpriseSnapshot,
  OrganizationUnit,
  UpdateOrganizationUnitInput,
  UpdateSchoolBrandingInput,
  UpdateTenantPlanInput,
  UpdateUserRolesInput,
  WorkspaceMode
} from "./types";

export async function updateEnterpriseSchoolBranding(
  input: UpdateSchoolBrandingInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalSchoolBrandingUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/branding`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function updateEnterpriseWorkspaceMode(
  mode: WorkspaceMode,
  previousSnapshot: EnterpriseSnapshot = localEnterpriseState.snapshot
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalWorkspaceModeUpdate({
      input: mode,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/workspace-mode`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateWorkspaceModeRequestBody(mode))
  });
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      `Enterprise workspace-mode update failed with status ${response.status}.`,
      { status: response.status }
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  if (payload.result && typeof payload.result === "object" && !Array.isArray(payload.result)) {
    return hydrateEnterpriseWorkspaceModeMutationResult(
      previousSnapshot,
      payload.result as EnterpriseWorkspaceModeMutationWireResult
    ).snapshot;
  }

  throw new EnterpriseApiError(
    "Enterprise workspace-mode update response did not include a valid result.",
    { status: response.status }
  );
}

export async function updateEnterpriseTenantPlan(
  input: UpdateTenantPlanInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTenantPlanUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/billing/plan`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function createEnterpriseOrganizationUnit(
  input: CreateOrganizationUnitInput
): Promise<EnterpriseSnapshot | EnterpriseOrganizationUnitMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalOrganizationUnitCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/organization-units`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Organization unit creation failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("organizationUnit" in result)
  ) {
    throw new EnterpriseApiError(
      `Organization unit creation failed with status ${response.status}.`
    );
  }

  return {
    organizationUnit: (result as { organizationUnit: OrganizationUnit }).organizationUnit
  };
}

export async function updateEnterpriseOrganizationUnit(
  input: UpdateOrganizationUnitInput
): Promise<EnterpriseSnapshot | EnterpriseOrganizationUnitMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalOrganizationUnitUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const { id, ...body } = input;
  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/organization-units/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(body)
    }
  );
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Organization unit update failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("organizationUnit" in result)
  ) {
    throw new EnterpriseApiError(
      `Organization unit update failed with status ${response.status}.`
    );
  }

  return {
    organizationUnit: (result as { organizationUnit: OrganizationUnit }).organizationUnit
  };
}

export async function updateEnterpriseUserRoles(
  input: UpdateUserRolesInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalUserRolesUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/access-control/users/${input.userId}/roles`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateUserRolesRequestBody(input))
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}

export async function deprovisionEnterpriseUser(
  input: DeprovisionEnterpriseUserInput
): Promise<DeprovisionEnterpriseUserResult> {
  if (!API_BASE_URL) {
    const result = runLocalEnterpriseUserDeprovisioning({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      userId: result.userId,
      userType: result.userType,
      revokedSessionIds: result.revokedSessionIds,
      affectedAssignmentIds: result.affectedAssignmentIds,
      notificationId: result.notificationId
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/users/${encodeURIComponent(input.userId)}/deprovision`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildDeprovisionEnterpriseUserRequestBody(input))
    }
  );

  return parseEnterpriseResultWithSnapshot<DeprovisionEnterpriseUserResult>(response, {
    normalizeSnapshot: withEnterpriseSnapshotDefaults
  });
}
