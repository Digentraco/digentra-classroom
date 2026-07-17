import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeInvitationCredentialCustodySources,
  analyzeInvitationCredentialCustodyTypeOwnership,
  invitationCredentialCustodyFiles,
  readInvitationCredentialCustodySources
} from "../../scripts/verify/cloudflare-api-worker/checks/invitation-create-credential-custody.mjs";

const rootDir = process.cwd();
const sources = readInvitationCredentialCustodySources(rootDir);

function mutate(file: string, before: string, after: string) {
  const source = sources[file];

  if (!source?.includes(before)) {
    throw new Error(`Invitation credential fixture anchor is missing in ${file}: ${before}`);
  }

  return {
    ...sources,
    [file]: source.replace(before, after)
  };
}

describe("Cloudflare API Worker invitation credential custody contract", () => {
  it("keeps AST and TypeChecker ownership green for the real runtime chain", () => {
    expect(analyzeInvitationCredentialCustodySources(sources)).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });
    const ownership = analyzeInvitationCredentialCustodyTypeOwnership(rootDir);

    expect(ownership.valid).toBe(true);
    expect(ownership.checks).toHaveLength(6);
    expect(ownership.checks.every((check: { valid: boolean }) => check.valid)).toBe(true);
    expect(ownership.checks.map((check: { resolvedOwner?: string }) => check.resolvedOwner))
      .toEqual(expect.arrayContaining([
        invitationCredentialCustodyFiles.clientRetry,
        invitationCredentialCustodyFiles.workerHelper,
        invitationCredentialCustodyFiles.nodeHelper,
        invitationCredentialCustodyFiles.nodeRepository,
        invitationCredentialCustodyFiles.sharedContract
      ]));
  }, 15_000);

  it.each([
    [
      "client_retry_fingerprint_custody_missing",
      "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
      "subtle.digest(\"SHA-256\", new TextEncoder().encode(canonical))",
      "subtle.digest(\"SHA-1\", new TextEncoder().encode(canonical))"
    ],
    [
      "client_retry_settlement_policy_missing",
      "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
      "error.status >= 500",
      "error.status >= 600"
    ],
    [
      "client_retry_lease_not_bound_end_to_end",
      "src/features/enterprise/enterpriseApiAuth.ts",
      "\"Idempotency-Key\": lease.idempotencyKey",
      "\"Idempotency-Key\": enterpriseIdempotencyKey(\"invitation-create\")"
    ],
    [
      "client_retry_lease_not_bound_end_to_end",
      "src/features/enterprise/enterpriseApiAuth.ts",
      "enterpriseInvitationCreateRetryCustody.run(input, async (lease) => {",
      "enterpriseInvitationCreateRetryCustody.run({ ...input, email: \"other@example.test\" }, async (lease) => {"
    ],
    [
      "client_retry_fingerprint_custody_missing",
      "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
      "const inFlightByFingerprint = new Map<string, Promise<unknown>>();",
      "const inFlightByFingerprint = new WeakMap<object, Promise<unknown>>();"
    ],
    [
      "client_retry_settlement_policy_missing",
      "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
      "return canonicalInFlight as Promise<Result>;",
      "return Promise.reject(new Error(\"duplicate invitation create\"));"
    ],
    [
      "worker_recovery_aad_missing",
      "cloudflare/api-worker/invitationCreateIdempotency.ts",
      "additionalData: invitationCredentialRecoveryAdditionalData(context),",
      "additionalData: \"\","
    ],
    [
      "worker_completion_body_not_secret_free",
      "cloudflare/api-worker/invitationCreateIdempotency.ts",
      "responseBody: safeResponse,",
      "responseBody: { result: { acceptanceCode: created.acceptanceCode } },"
    ],
    [
      "worker_idempotency_outside_postgres_transaction",
      "cloudflare/api-worker/invitationWriteModel.ts",
      "return withWorkerPostgresTransaction({",
      "return withoutWorkerPostgresTransaction({"
    ],
    [
      "worker_replay_authority_incomplete",
      "cloudflare/api-worker/invitationWriteModel.ts",
      "replayAuthority.status !== \"pending\" ||",
      "false ||"
    ],
    [
      "worker_route_response_shape_reconstructed",
      "cloudflare/api-worker/invitationCreateWriteRoutes.ts",
      "return c.json(result.responseBody, result.responseStatus);",
      "return c.json({ ...result.responseBody, snapshot: {} }, result.responseStatus);"
    ],
    [
      "node_completion_outside_after_persist_transaction",
      "server/enterprise/enterpriseInvitationCreateIdempotency.ts",
      "afterPersist: async ({ client, snapshot, tenantId }) => {",
      "afterPersistDetached: async ({ client, snapshot, tenantId }) => {"
    ],
    [
      "node_fresh_replay_snapshot_missing",
      "server/enterprise/enterpriseInvitationCreateIdempotency.ts",
      "baseSnapshot: replaySnapshot,\n      safeResponse",
      "baseSnapshot: input.baseSnapshot,\n      safeResponse"
    ],
    [
      "node_fresh_replay_snapshot_missing",
      "server/api/enterpriseIdentityAccessRoutes.ts",
      "loadReplaySnapshot: getEnterpriseAuthoritativeSnapshot,\n        request,\n        requestBody: parsed.data,",
      "loadReplaySnapshot: async () => snapshot,\n        request,\n        requestBody: parsed.data,"
    ],
    [
      "node_route_idempotency_owner_missing",
      "server/api/enterpriseIdentityAccessRoutes.ts",
      "const result = await runEnterpriseInvitationCreateIdempotency({",
      "const result = await runDetachedInvitationCreateIdempotency({"
    ],
    [
      "node_route_response_shape_reconstructed",
      "server/api/enterpriseIdentityAccessRoutes.ts",
      "response.status(201).json(result.responseBody);",
      "response.status(201).json({ ...result.responseBody, snapshot: {} });"
    ]
  ])("rejects the %s negative fixture in %s at %s", (code, file, before, after) => {
    const result = analyzeInvitationCredentialCustodySources(
      mutate(path.normalize(file).replaceAll("\\", "/"), before, after)
    );

    expect(result.valid).toBe(false);
    expect(result.violations).toContain(code);
  });
});
