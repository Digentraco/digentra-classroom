import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeInvitationAcceptCredentialCustodySources,
  analyzeInvitationAcceptCredentialCustodyTypeOwnership,
  invitationAcceptCredentialCustodyFiles,
  readInvitationAcceptCredentialCustodySources
} from "../../scripts/verify/cloudflare-api-worker/checks/invitation-accept-credential-custody.mjs";

const rootDir = process.cwd();
const sources = readInvitationAcceptCredentialCustodySources(rootDir);

function mutate(
  file: string,
  before: string,
  after: string,
  replaceAllOccurrences = false
) {
  const normalized = path.normalize(file).replaceAll("\\", "/");
  const source = sources[normalized];

  if (!source?.includes(before)) {
    throw new Error(`Invitation acceptance custody fixture anchor is missing: ${file}: ${before}`);
  }

  return {
    ...sources,
    [normalized]: replaceAllOccurrences
      ? source.replaceAll(before, after)
      : source.replace(before, after)
  };
}

describe("Cloudflare API Worker invitation acceptance credential custody contract", () => {
  it("keeps AST and TypeChecker ownership green for the exact-once runtime chain", () => {
    expect(analyzeInvitationAcceptCredentialCustodySources(sources)).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });

    const ownership = analyzeInvitationAcceptCredentialCustodyTypeOwnership(rootDir);
    expect(ownership.diagnostics).toEqual([]);
    expect(ownership.valid).toBe(true);
    expect(ownership.checks).toHaveLength(10);
    expect(ownership.checks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.checks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual(expect.arrayContaining([
        invitationAcceptCredentialCustodyFiles.clientRetry,
        invitationAcceptCredentialCustodyFiles.workerHelper,
        invitationAcceptCredentialCustodyFiles.nodeHelper,
        invitationAcceptCredentialCustodyFiles.nodeAuthority,
        invitationAcceptCredentialCustodyFiles.nodeRepository,
        invitationAcceptCredentialCustodyFiles.workerTransaction,
        invitationAcceptCredentialCustodyFiles.sharedContract
      ]));
  }, 15_000);

  function expectNegativeFixture(
    code: string,
    file: string,
    before: string,
    after: string,
    replaceAllOccurrences = false
  ) {
    const result = analyzeInvitationAcceptCredentialCustodySources(
      mutate(file, before, after, replaceAllOccurrences)
    );

    expect(result.valid).toBe(false);
    expect(result.violations).toContain(code);
  }

  it("rejects client retry fingerprint custody removal", () => {
    expectNegativeFixture(
      "client_accept_retry_fingerprint_custody_missing",
      invitationAcceptCredentialCustodyFiles.clientRetry,
      "subtle.digest(\"SHA-256\", new TextEncoder().encode(canonical))",
      "subtle.digest(\"SHA-1\", new TextEncoder().encode(canonical))"
    );
  });

  it("rejects client retry settlement policy removal", () => {
    expectNegativeFixture(
      "client_accept_retry_settlement_policy_missing",
      invitationAcceptCredentialCustodyFiles.clientRetry,
      "error.status >= 500",
      "error.status >= 600"
    );
  });

  it("rejects client retry lease decoupling", () => {
    expectNegativeFixture(
      "client_accept_retry_lease_not_bound_end_to_end",
      invitationAcceptCredentialCustodyFiles.clientApi,
      "`${API_BASE_URL}/api/enterprise/auth/accept-invitation`, {\n      method: \"POST\",\n      headers: {\n        ...enterpriseHeaders(true),\n        \"Idempotency-Key\": lease.idempotencyKey",
      "`${API_BASE_URL}/api/enterprise/auth/accept-invitation`, {\n      method: \"POST\",\n      headers: {\n        ...enterpriseHeaders(true),\n        \"Idempotency-Key\": enterpriseIdempotencyKey(\"invitation-accept\")"
    );
  });

  it("rejects node completion outside its persistence transaction", () => {
    expectNegativeFixture(
      "node_accept_completion_outside_persistence_transaction",
      invitationAcceptCredentialCustodyFiles.nodeHelper,
      "afterPersist: async ({ client, session, sessionToken, tenantId }) => {",
      "afterPersistDetached: async ({ client, session, sessionToken, tenantId }) => {"
    );
  });

  it("rejects node completion response credential leakage", () => {
    expectNegativeFixture(
      "node_accept_completion_body_not_secret_free",
      invitationAcceptCredentialCustodyFiles.nodeHelper,
      "responseBody: safeResponse,",
      "responseBody: { ...safeResponse, sessionToken },"
    );
  });

  it("rejects stale node replay snapshots in the helper", () => {
    expectNegativeFixture(
      "node_accept_fresh_replay_snapshot_missing",
      invitationAcceptCredentialCustodyFiles.nodeHelper,
      "baseSnapshot: replaySnapshot,\n      invitationId:",
      "baseSnapshot: input.baseSnapshot,\n      invitationId:"
    );
  });

  it("rejects stale node replay snapshots at the route", () => {
    expectNegativeFixture(
      "node_accept_fresh_replay_snapshot_missing",
      invitationAcceptCredentialCustodyFiles.nodeRoute,
      "loadReplaySnapshot: getEnterpriseAuthoritativeSnapshot,\n        request,\n        requestBody: parsed.data as AcceptEnterpriseInvitationInput,",
      "loadReplaySnapshot: async () => snapshot,\n        request,\n        requestBody: parsed.data as AcceptEnterpriseInvitationInput,"
    );
  });

  it("rejects loss of database-clock authority", () => {
    expectNegativeFixture(
      "node_accept_database_clock_authority_missing",
      invitationAcceptCredentialCustodyFiles.nodeAuthority,
      "sessions.expires_at > statement_timestamp()",
      "sessions.expires_at > $5::timestamptz"
    );
  });

  it("rejects node route recovery custody substitution", () => {
    expectNegativeFixture(
      "node_accept_route_custody_owner_missing",
      invitationAcceptCredentialCustodyFiles.nodeRoute,
      "validateRecoveredSessionCredential:\n          validateEnterpriseInvitationRecoveredSessionCredential",
      "validateRecoveredSessionCredential:\n          validateRecoveredSessionWithoutDatabaseAuthority"
    );
  });

  it("rejects Worker recovery AAD removal", () => {
    expectNegativeFixture(
      "worker_accept_recovery_aad_missing",
      invitationAcceptCredentialCustodyFiles.workerHelper,
      "additionalData: enterpriseInvitationAcceptanceIdempotencyAdditionalData(context),",
      "additionalData: \"\","
    );
  });

  it("rejects Worker completion response credential leakage", () => {
    expectNegativeFixture(
      "worker_accept_completion_body_not_secret_free",
      invitationAcceptCredentialCustodyFiles.workerHelper,
      "responseBody: safeResponse,",
      "responseBody: { ...safeResponse, sessionToken: accepted.sessionToken },"
    );
  });

  it("rejects Worker committed-denial terminalization loss", () => {
    expectNegativeFixture(
      "worker_accept_committed_denial_terminalization_missing",
      invitationAcceptCredentialCustodyFiles.workerHelper,
      "leaseGeneration: claim.leaseGeneration,\n        recordId: claim.recordId,",
      "leaseGeneration: \"stale-generation\",\n        recordId: claim.recordId,"
    );
  });

  it("rejects Worker invalid-code committed-denial contract loss", () => {
    expectNegativeFixture(
      "worker_accept_committed_denial_contract_missing",
      invitationAcceptCredentialCustodyFiles.workerModel,
      "throw new WorkerPostgresCommittedTransactionError(\n      dependencies.createAuthorizationError(403, \"invitation_code_invalid\")",
      "throw new DetachedCommittedTransactionError(\n      dependencies.createAuthorizationError(403, \"invitation_code_invalid\")"
    );
  });

  it("rejects Worker expired-invitation committed-denial contract loss", () => {
    expectNegativeFixture(
      "worker_accept_committed_denial_contract_missing",
      invitationAcceptCredentialCustodyFiles.workerModel,
      "throw new WorkerPostgresCommittedTransactionError(\n            dependencies.createAuthorizationError(409, \"invitation_expired\")",
      "throw new DetachedCommittedTransactionError(\n            dependencies.createAuthorizationError(409, \"invitation_expired\")"
    );
  });

  it("rejects Worker terminal failure owner substitution", () => {
    expectNegativeFixture(
      "worker_accept_failure_owner_binding_missing",
      invitationAcceptCredentialCustodyFiles.workerEntrypoint,
      "completeWorkerIdempotencyKey,\n  failWorkerIdempotencyKey,\n  createAuthorizationError",
      "completeWorkerIdempotencyKey,\n  failWorkerIdempotencyKey: detachedFailureMarker,\n  createAuthorizationError"
    );
  });

  it("rejects Worker idempotency outside the PostgreSQL transaction", () => {
    expectNegativeFixture(
      "worker_accept_idempotency_outside_postgres_transaction",
      invitationAcceptCredentialCustodyFiles.workerModel,
      "runWorkerInvitationAcceptIdempotency({",
      "runDetachedWorkerInvitationAcceptIdempotency({"
    );
  });

  it("rejects the legacy Worker credential reissue path", () => {
    expectNegativeFixture(
      "legacy_worker_credential_reissue_path_present",
      invitationAcceptCredentialCustodyFiles.workerModel,
      "invitation_accept_replay_session_unavailable",
      "session.credential_reissued"
    );
  });

  it("rejects Worker route recovery custody substitution", () => {
    expectNegativeFixture(
      "worker_accept_route_custody_owner_missing",
      invitationAcceptCredentialCustodyFiles.workerRoute,
      "recoveryEncryptionKey:\n          c.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY",
      "recoveryEncryptionKey:\n          c.env.ENTERPRISE_INVITATION_RECOVERY_DISABLED"
    );
  });

  it("rejects Worker recovery configuration guard removal", () => {
    expectNegativeFixture(
      "worker_accept_recovery_config_guard_missing",
      invitationAcceptCredentialCustodyFiles.workerConfig,
      "invitationCreateWriteModelEnabled || invitationAcceptWriteModelEnabled",
      "invitationCreateWriteModelEnabled"
    );
  });

  it("rejects the exact safe response contract loss", () => {
    expectNegativeFixture(
      "acceptance_exact_safe_response_contract_missing",
      invitationAcceptCredentialCustodyFiles.sharedContract,
      "sessionId: boundedAuthorityId",
      "sessionId: boundedAuthorityId, sessionToken: boundedAuthorityId"
    );
  });

  it("rejects the database recovery contract loss", () => {
    expectNegativeFixture(
      "acceptance_database_recovery_contract_missing",
      invitationAcceptCredentialCustodyFiles.migration,
      "recovery_purpose = 'invitation_session_token'",
      "recovery_purpose = 'invitation_session_token_disabled'",
      true
    );
  });
});
