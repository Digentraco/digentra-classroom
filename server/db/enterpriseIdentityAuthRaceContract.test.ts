import { describe, expect, it } from "vitest";
import {
  analyzeEnterpriseIdentityAuthRaceSources,
  analyzeEnterpriseIdentityAuthRaceTypeOwnership,
  enterpriseIdentityAuthRaceFiles,
  readEnterpriseIdentityAuthRaceSources
} from "../../scripts/verify/checks/enterprise-identity-auth-race.mjs";

const rootDir = process.cwd();

function canonicalSources() {
  return readEnterpriseIdentityAuthRaceSources(rootDir);
}

function replaceRequired(
  sources: Record<string, string>,
  file: string,
  search: string,
  replacement: string
) {
  const source = sources[file];
  expect(source, `missing fixture source ${file}`).toBeDefined();
  expect(source).toContain(search);

  return {
    ...sources,
    [file]: source.replace(search, replacement)
  };
}

describe("enterprise identity auth race ownership contract", () => {
  it("binds the lock-observed PostgreSQL race to its canonical writer and role-separated pools", () => {
    expect(analyzeEnterpriseIdentityAuthRaceSources(canonicalSources())).toEqual({
      missingFiles: [],
      valid: true,
      violations: []
    });

    const ownership = analyzeEnterpriseIdentityAuthRaceTypeOwnership(rootDir);

    expect(ownership.diagnostics).toEqual([]);
    expect(ownership.valid).toBe(true);
    expect(ownership.checks).toHaveLength(7);
    expect(ownership.checks.every((check: { valid: boolean }) => check.valid)).toBe(true);
  }, 15_000);

  it.each([
    [
      "runtime_writer_call_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "persistEnterpriseIdentityMutationDeltaToPostgres({",
      "persistEnterpriseIdentityMutationDeltaToMemory({"
    ],
    [
      "runtime_pool_connection_count_invalid",
      enterpriseIdentityAuthRaceFiles.runtime,
      "const auth = await input.runtimePool.connect();",
      "const auth = await input.fixturePool.connect();"
    ],
    [
      "postgres_lock_observation_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "FROM pg_stat_activity",
      "FROM pg_stat_database"
    ],
    [
      "postgres_lock_wait_type_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "wait_event_type === \"Lock\"",
      "wait_event_type === \"ClientRead\""
    ],
    [
      "race_cleanup_not_finally_owned",
      enterpriseIdentityAuthRaceFiles.runtime,
      "await cleanupRaceFixture(input);",
      "void input;"
    ],
    [
      "conflict_status_contract_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "scenario.authErrorStatus !== 409",
      "scenario.authErrorStatus !== 500"
    ],
    [
      "required_race_scenarios_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "  \"invitation_accept_after_deprovision\",\n  \"invitation_create_after_role_revoke\"\n];",
      "  \"invitation_accept_after_deprovision\"\n];"
    ],
    [
      "invitation_create_authorization_revalidation_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "verifyEnterpriseInvitationCreateAuthorizationInTransaction({",
      "skipEnterpriseInvitationCreateAuthorization({"
    ],
    [
      "role_race_transaction_protocol_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "DELETE FROM enterprise_user_roles\n        WHERE tenant_id = $1 AND user_id = $2 AND role = 'owner'",
      "SELECT role FROM enterprise_user_roles\n        WHERE tenant_id = $1 AND user_id = $2 AND role = 'owner'"
    ],
    [
      "role_race_post_authority_evidence_missing",
      enterpriseIdentityAuthRaceFiles.runtime,
      "scenario.roleCount !== 0",
      "scenario.roleCount !== 1"
    ],
    [
      "fixture_pool_authority_invalid",
      enterpriseIdentityAuthRaceFiles.integration,
      "const fixturePool = createPostgresPool(loadDatabaseRoleDrillConfig());",
      "const fixturePool = createPostgresPool(loadDatabaseMigrationConfig());"
    ],
    [
      "runtime_pool_authority_invalid",
      enterpriseIdentityAuthRaceFiles.integration,
      "runtimePool: getPostgresPool()",
      "runtimePool: fixturePool"
    ],
    [
      "invitation_revoke_digest_preservation_missing",
      enterpriseIdentityAuthRaceFiles.writer,
      "WHEN $10 = 'revoked' THEN enterprise_invitations.token_preview",
      "WHEN $10 = 'revoked' THEN $11"
    ],
    [
      "fixture_pool_cleanup_missing",
      enterpriseIdentityAuthRaceFiles.integration,
      "await fixturePool.end();",
      "void fixturePool;"
    ]
  ])("rejects the %s negative fixture", (violation, file, search, replacement) => {
    const result = analyzeEnterpriseIdentityAuthRaceSources(
      replaceRequired(canonicalSources(), file, search, replacement)
    );

    expect(result.valid).toBe(false);
    expect(result.violations).toContain(violation);
  });
});
