import { API_BASE_URL, ENTERPRISE_ACTOR_ID } from "@/config/appConfig";
import {
  commitLocalEnterpriseAuditLog,
  commitLocalEnterpriseSnapshot,
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  configureEnterpriseSessionBootstrap,
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey,
  persistRuntimeEnterpriseSessionId,
  persistRuntimeEnterpriseSessionToken
} from "./enterpriseApiRuntime";
import {
  parseEnterpriseContractResponse,
  parseEnterpriseJsonPayload,
  parseEnterpriseResponse,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import {
  enterpriseInvitationCreationResponse,
  enterpriseInvitationCreationSafeResponse,
  parseEnterpriseInvitationCreationResponse,
  type EnterpriseInvitationCreationResponse
} from "./enterpriseInvitationCredentialRecoveryContract";
import {
  createEnterpriseInvitationCreateRetryCustody,
  enterpriseInvitationCreateRequestFingerprint
} from "./enterpriseInvitationCreateRetryCustody";
import {
  createEnterpriseInvitationAcceptRetryCustody,
  enterpriseInvitationAcceptRequestFingerprint
} from "./enterpriseInvitationAcceptRetryCustody";
import { createEnterpriseInvitationRetryLeaseStorage } from "./enterpriseInvitationRetryLeaseStorage";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildEnterpriseDemoSessionRequestBody } from "./enterpriseAuthRequest";
import {
  LocalDemoSessionBlockedError,
  runLocalDemoSession
} from "./enterpriseLocalDemoSession";
import {
  buildLocalEnterpriseSsoReadinessSummary
} from "./enterpriseLocalIdentityReadiness";
import {
  LocalInvitationSessionBlockedError,
  runLocalInvitationAcceptance
} from "./enterpriseLocalInvitationAcceptance";
import { runLocalInvitationCreation } from "./enterpriseLocalInvitationCreation";
import { runLocalInvitationRevocation } from "./enterpriseLocalInvitationRevocation";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { runLocalSessionRevocation } from "./enterpriseLocalSessions";
import { runLocalSsoClaimMappingUpsert } from "./enterpriseLocalSsoClaimMapping";
import {
  runLocalSsoClaimsEvaluation,
  runLocalSsoUpdate
} from "./enterpriseLocalSsoSecurityUpdates";
import {
  hydrateEnterpriseSsoClaimMappingMutationResult,
  hydrateEnterpriseSsoMutationResult
} from "./enterpriseSsoMutationResult";
import {
  LocalEnterpriseSessionBlockedError,
  runLocalEnterpriseSsoSession
} from "./enterpriseLocalSsoSessions";
import type { EnterpriseSsoCallbackExchangeInput } from "./enterpriseSsoCallbackState";
import type {
  AcceptEnterpriseInvitationInput,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseInvitationInput,
  CreateEnterpriseSsoSessionInput,
  EnterpriseAuthResult,
  EnterpriseSnapshot,
  EnterpriseSsoReadinessSummary,
  EvaluateSsoClaimsInput,
  SsoClaimMapping,
  SsoClaimsEvaluation,
  UpdateSsoInput,
  UpsertSsoClaimMappingInput
} from "./types";

const enterpriseInvitationRetryLeaseStorage =
  createEnterpriseInvitationRetryLeaseStorage();
const enterpriseInvitationCreateRetryCustody =
  createEnterpriseInvitationCreateRetryCustody({
    createKey: () => enterpriseIdempotencyKey("invitation-create"),
    fingerprint: enterpriseInvitationCreateRequestFingerprint,
    storage: enterpriseInvitationRetryLeaseStorage
  });
const enterpriseInvitationAcceptRetryCustody =
  createEnterpriseInvitationAcceptRetryCustody({
    createKey: () => enterpriseIdempotencyKey("invitation-accept"),
    fingerprint: enterpriseInvitationAcceptRequestFingerprint,
    storage: enterpriseInvitationRetryLeaseStorage
  });

configureEnterpriseSessionBootstrap(async () => {
  const response = await globalThis.fetch(`${API_BASE_URL}/api/enterprise/auth/demo-session`, {
    credentials: "include",
    method: "POST",
    headers: enterpriseHeaders(true, { includeSession: false }),
    body: JSON.stringify(buildEnterpriseDemoSessionRequestBody({
      userId: ENTERPRISE_ACTOR_ID,
      deviceName: "Digentra Classroom Web Preview"
    }))
  });
  const auth = await parseEnterpriseResponse<EnterpriseAuthResult>(response, "auth");
  persistRuntimeEnterpriseSessionId(auth.session.id);
  persistRuntimeEnterpriseSessionToken(auth.sessionToken);
  commitLocalEnterpriseSnapshot(withEnterpriseSnapshotDefaults(auth.snapshot));
  return auth.session.id;
});

function persistEnterpriseAuthRuntime(auth: EnterpriseAuthResult): EnterpriseAuthResult {
  persistRuntimeEnterpriseSessionId(auth.session.id);
  persistRuntimeEnterpriseSessionToken(auth.sessionToken);
  return auth;
}

function browserCookieCredentials(): RequestCredentials | undefined {
  return typeof window !== "undefined" && typeof document !== "undefined"
    ? "include"
    : undefined;
}

export async function fetchEnterpriseSsoReadiness(): Promise<EnterpriseSsoReadinessSummary> {
  if (!API_BASE_URL) {
    return buildLocalEnterpriseSsoReadinessSummary({
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog
    });
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/sso-readiness`, {
    headers: enterpriseHeaders(true)
  });

  return parseEnterpriseResponse<EnterpriseSsoReadinessSummary>(response, "summary");
}

export async function updateEnterpriseSso(input: UpdateSsoInput): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalSsoUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/sso`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `SSO update failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("sso" in result)
  ) {
    throw new EnterpriseApiError(`SSO update failed with status ${response.status}.`);
  }

  return hydrateEnterpriseSsoMutationResult(
    localEnterpriseState.snapshot,
    result as { sso: EnterpriseSnapshot["sso"] }
  );
}

export async function upsertEnterpriseSsoClaimMapping(
  input: UpsertSsoClaimMappingInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalSsoClaimMappingUpsert({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/sso-claim-mappings`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response) as {
    result?: {
      mapping?: SsoClaimMapping;
      snapshot?: EnterpriseSnapshot;
    };
    snapshot?: EnterpriseSnapshot;
    success?: boolean;
  };

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      `Enterprise SSO claim mapping upsert failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot);
  }

  if (payload.result?.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.result.snapshot);
  }

  if (payload.result?.mapping) {
    return hydrateEnterpriseSsoClaimMappingMutationResult(
      localEnterpriseState.snapshot,
      { mapping: payload.result.mapping }
    );
  }

  throw new EnterpriseApiError("Enterprise SSO claim mapping response did not include a snapshot or mapping.");
}

export async function evaluateEnterpriseSsoClaims(
  input: EvaluateSsoClaimsInput
): Promise<SsoClaimsEvaluation> {
  if (!API_BASE_URL) {
    const result = runLocalSsoClaimsEvaluation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseAuditLog(result.auditLog);

    return result.evaluation;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/security/sso-claims/evaluate`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<SsoClaimsEvaluation>(response, "evaluation");
}

export async function createEnterpriseInvitation(
  input: CreateEnterpriseInvitationInput
): Promise<EnterpriseInvitationCreationResponse["result"]> {
  return enterpriseInvitationCreateRetryCustody.run(input, async (lease) => {
    if (!API_BASE_URL) {
      const result = runLocalInvitationCreation({
        input,
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog,
        createAuditLogEntry: createLocalAuditLogEntry
      });
      commitLocalEnterpriseState(result);

      return enterpriseInvitationCreationResponse({
        acceptanceCode: result.invitation.tokenPreview,
        safeResponse: enterpriseInvitationCreationSafeResponse(result.invitation)
      }).result;
    }

    const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/invitations`, {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": lease.idempotencyKey
      },
      body: JSON.stringify(input)
    });

    const payload = await parseEnterpriseContractResponse(response, {
      failureMessagePrefix: "Enterprise invitation creation",
      parse: parseEnterpriseInvitationCreationResponse
    });
    return payload.result;
  });
}

export async function revokeEnterpriseInvitation(
  invitationId: string
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalInvitationRevocation({
      invitationId,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/invitations/${invitationId}/revoke`,
    {
      method: "POST",
      headers: enterpriseHeaders(true)
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}

export async function acceptEnterpriseInvitation(
  input: AcceptEnterpriseInvitationInput
): Promise<EnterpriseAuthResult> {
  return enterpriseInvitationAcceptRetryCustody.run(input, async (lease) => {
    if (!API_BASE_URL) {
      try {
        const result = runLocalInvitationAcceptance({
          input,
          snapshot: localEnterpriseState.snapshot,
          auditLog: localEnterpriseState.auditLog,
          createAuditLogEntry: createLocalAuditLogEntry
        });
        commitLocalEnterpriseState(result);

        return {
          snapshot: result.snapshot,
          session: result.session
        };
      } catch (error) {
        if (error instanceof LocalInvitationSessionBlockedError) {
          commitLocalEnterpriseState({
            snapshot: error.snapshot,
            auditLog: error.auditLog
          });
        }

        throw error;
      }
    }

    const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/auth/accept-invitation`, {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": lease.idempotencyKey
      },
      body: JSON.stringify(input)
    });

    return persistEnterpriseAuthRuntime(
      await parseEnterpriseResponse<EnterpriseAuthResult>(response, "auth")
    );
  });
}

export async function createEnterpriseDemoSession(
  input: CreateEnterpriseDemoSessionInput
): Promise<EnterpriseAuthResult> {
  if (!API_BASE_URL) {
    try {
      const result = runLocalDemoSession({
        input,
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog,
        createAuditLogEntry: createLocalAuditLogEntry
      });
      commitLocalEnterpriseState(result);

      return {
        snapshot: result.snapshot,
        session: result.session
      };
    } catch (error) {
      if (error instanceof LocalDemoSessionBlockedError) {
        commitLocalEnterpriseState({
          snapshot: error.snapshot,
          auditLog: error.auditLog
        });
      }

      throw error;
    }
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/auth/demo-session`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return persistEnterpriseAuthRuntime(
    await parseEnterpriseResponse<EnterpriseAuthResult>(response, "auth")
  );
}

export async function createEnterpriseSsoSession(
  input: CreateEnterpriseSsoSessionInput
): Promise<EnterpriseAuthResult> {
  if (!API_BASE_URL) {
    try {
      const result = runLocalEnterpriseSsoSession({
        input,
        snapshot: localEnterpriseState.snapshot,
        auditLog: localEnterpriseState.auditLog,
        createAuditLogEntry: createLocalAuditLogEntry
      });
      commitLocalEnterpriseState(result);

      return {
        snapshot: result.snapshot,
        session: result.session,
        ssoEvaluation: result.ssoEvaluation
      };
    } catch (error) {
      if (error instanceof LocalEnterpriseSessionBlockedError) {
        commitLocalEnterpriseState({
          snapshot: error.snapshot,
          auditLog: error.auditLog
        });
      }

      throw error;
    }
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/auth/sso-session`, {
    method: "POST",
    headers: enterpriseHeaders(true, { includeSession: false }),
    body: JSON.stringify(input)
  });

  const auth = await parseEnterpriseResponse<EnterpriseAuthResult>(response, "auth");
  persistEnterpriseAuthRuntime(auth);
  commitLocalEnterpriseSnapshot(withEnterpriseSnapshotDefaults(auth.snapshot));
  return auth;
}

export async function exchangeEnterpriseSsoCallbackSession(
  input: EnterpriseSsoCallbackExchangeInput
): Promise<EnterpriseAuthResult> {
  if (!API_BASE_URL) {
    throw new Error("Backend SSO session exchange requires API base URL.");
  }

  const headers = new Headers(enterpriseHeaders(true, { includeSession: false }));
  headers.set("x-digentra-tenant-id", input.tenantId);

  if (input.requestId) {
    headers.set("x-digentra-request-id", input.requestId);
  }

  const response = await globalThis.fetch(`${API_BASE_URL}/api/enterprise/auth/sso-session`, {
    credentials: browserCookieCredentials(),
    method: "POST",
    headers,
    body: JSON.stringify({
      claims: input.claims ?? {},
      deviceName: input.deviceName,
      email: input.email,
      idToken: input.idToken,
      name: input.name
    })
  });

  const auth = await parseEnterpriseResponse<EnterpriseAuthResult>(response, "auth");
  persistEnterpriseAuthRuntime(auth);
  commitLocalEnterpriseSnapshot(withEnterpriseSnapshotDefaults(auth.snapshot));
  return auth;
}

export async function revokeEnterpriseSession(sessionId: string): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalSessionRevocation({
      sessionId,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/sessions/${sessionId}/revoke`,
    {
      method: "POST",
      headers: enterpriseHeaders(true)
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}
