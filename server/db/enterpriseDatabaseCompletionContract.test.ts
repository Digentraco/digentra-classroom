import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  apiBoundaryBehaviorTestFiles,
  databaseCompletionBehaviorTestFiles,
  databaseCompletionChildEnv,
  databaseCompletionChildTimeoutMs,
  databaseCompletionLocalPostgresPackageScriptEvidence,
  databaseCompletionNamedBehaviorEvidence,
  databaseCompletionPackageScriptEvidence,
  databaseOperationsEvidenceBehaviorTestFiles,
  dataGovernancePrivacyBehaviorTestFiles,
  frontendCredentialRedactionBehaviorTestFiles,
  frontendIdpWebhookSecretRedactionBehaviorTestFiles,
  mobileReleaseBehaviorTestFiles,
  observabilityEvidenceBehaviorTestFiles,
  releaseSecurityBehaviorTestFiles,
  requiredFiles,
  routeSecretRedactionBehaviorTestFiles,
  runtimeE2eEvidenceBehaviorTestFiles,
  secopsEvidenceBehaviorTestFiles,
  sourceContracts,
  sourceContractTokenEvidence,
  formatDatabaseCompletionProgress,
  evaluateLocalPostgresProfileIsolation,
  localPostgresProfileIsolationEvidence,
  spawnSyncWithCompletionTimeout
} from "../../scripts/verify/enterprise-database-completion-contract.mjs";

function sourceContract(name: string) {
  const contract = sourceContracts
    .flatMap((entry) => entry.checks)
    .find((check) => check.name === name);

  expect(contract, `missing source contract ${name}`).toBeDefined();

  return contract!;
}

describe("enterprise database completion contract", () => {
  it("bounds child process runners with an executable fail-fast timeout", () => {
    expect(
      databaseCompletionChildTimeoutMs({
        ...process.env,
        ENTERPRISE_DATABASE_COMPLETION_CHILD_TIMEOUT_MS: "45000"
      })
    ).toBe(45_000);
    expect(
      databaseCompletionChildTimeoutMs({
        ...process.env,
        ENTERPRISE_DATABASE_COMPLETION_CHILD_TIMEOUT_MS: "50"
      })
    ).toBe(20 * 60 * 1000);

    const { result, timedOut, timeoutMs } = spawnSyncWithCompletionTimeout(
      process.execPath,
      ["-e", "setTimeout(() => {}, 1000)"],
      {
        encoding: "utf8",
        env: process.env,
        timeoutMsForTest: 50
      }
    );

    expect(timeoutMs).toBe(50);
    expect(timedOut).toBe(true);
    expect(result.signal).toBe("SIGTERM");
  });

  it("loads safe env-file values for database completion child processes", () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), "digentra-db-completion-env-"));
    const envFile = path.join(tempDir, ".env.completion-test");

    try {
      writeFileSync(
        envFile,
        [
          "DATABASE_URL=postgres://localhost:5432/filedb",
          "ENTERPRISE_STATE_BACKEND=file",
          "PATH=/tmp/evil-path",
          "npm_config_registry=https://evil.example.test"
        ].join("\n")
      );

      const env = databaseCompletionChildEnv(
        {
          CI: "true",
          ENTERPRISE_STATE_BACKEND: "postgres"
        },
        {
          ENTERPRISE_DATABASE_COMPLETION_ENV_FILE: envFile,
          NODE_ENV: "test",
          PATH: "/usr/bin"
        }
      );

      expect(env.DATABASE_URL).toBe("postgres://localhost:5432/filedb");
      expect(env.ENTERPRISE_STATE_BACKEND).toBe("postgres");
      expect(env.CI).toBe("true");
      expect(env.PATH).toBe("/usr/bin");
      expect(env.npm_config_registry).toBeUndefined();
    } finally {
      rmSync(tempDir, { force: true, recursive: true });
    }
  });

  it("executes local PostgreSQL profile isolation and rejects retained production authority fixtures", () => {
    expect(localPostgresProfileIsolationEvidence()).toEqual({
      enabledEvidenceRequirements: [],
      mismatchedProfile: [],
      retainedProductionAuthority: [],
      valid: true
    });

    expect(
      evaluateLocalPostgresProfileIsolation({
        APP_ENV: "production",
        CLOUDFLARE_API_TOKEN: "fixture-production-token",
        CLOUDFLARE_ENV: "production",
        DEPLOYMENT_TARGET: "cloudflare-production",
        IS_ENTERPRISE_PRODUCTION_BUILD: "true",
        MOBILE_RELEASE_CHANNEL: "production",
        REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
      })
    ).toMatchObject({
      enabledEvidenceRequirements: ["REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE"],
      mismatchedProfile: [
        "APP_ENV",
        "CLOUDFLARE_ENV",
        "DEPLOYMENT_TARGET",
        "IS_ENTERPRISE_PRODUCTION_BUILD",
        "MOBILE_RELEASE_CHANNEL"
      ],
      retainedProductionAuthority: ["CLOUDFLARE_API_TOKEN"],
      valid: false
    });
  });

  it("requires env-file loading for standalone PostgreSQL UI smoke scripts", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
    const script = packageJson.scripts["test:e2e:enterprise-ui:postgres"];

    expect(script).toContain("scripts/dev/run-with-env-file.mjs");
    expect(script).toContain("--require DATABASE_URL");
    expect(script).toContain("scripts/e2e/enterprise-ui-read-model-smoke.mjs");
    expect(script).toContain("--require-postgres");
    expect(script).toContain("--prepare-postgres");
  });

  it("emits bounded progress lines for database completion child processes", () => {
    expect(
      formatDatabaseCompletionProgress({
        durationMs: 25,
        exitCode: 0,
        label: "npm:verify:enterprise-api-lifecycle",
        phase: "pass",
        signal: undefined,
        timedOut: false,
        timeoutMs: 30_000
      })
    ).toBe(
      "[enterprise-database-completion] pass npm:verify:enterprise-api-lifecycle durationMs=25 timeoutMs=30000 exitCode=0"
    );

    const progressLines: string[] = [];
    const { result, timedOut } = spawnSyncWithCompletionTimeout(
      process.execPath,
      ["-e", "process.exit(0)"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          ENTERPRISE_DATABASE_COMPLETION_PROGRESS: "true"
        },
        progressLabel: "fixture-child",
        progressLogger: (line: string) => progressLines.push(line),
        timeoutMsForTest: 1_000
      }
    );

    expect(result.status).toBe(0);
    expect(timedOut).toBe(false);
    expect(progressLines[0]).toBe(
      "[enterprise-database-completion] start fixture-child timeoutMs=1000"
    );
    expect(progressLines.at(-1)).toContain("[enterprise-database-completion] pass fixture-child");
    expect(progressLines.at(-1)).toContain("exitCode=0");
  });

  it("binds critical completion evidence to executable behavior-test groups", () => {
    const behaviorGroups = {
      apiBoundary: apiBoundaryBehaviorTestFiles,
      critical: databaseCompletionBehaviorTestFiles,
      dataGovernancePrivacy: dataGovernancePrivacyBehaviorTestFiles,
      databaseOperations: databaseOperationsEvidenceBehaviorTestFiles,
      frontendCredentialRedaction: frontendCredentialRedactionBehaviorTestFiles,
      frontendIdpWebhookSecretRedaction: frontendIdpWebhookSecretRedactionBehaviorTestFiles,
      mobileRelease: mobileReleaseBehaviorTestFiles,
      observabilityEvidence: observabilityEvidenceBehaviorTestFiles,
      releaseSecurity: releaseSecurityBehaviorTestFiles,
      routeSecretRedaction: routeSecretRedactionBehaviorTestFiles,
      runtimeE2eEvidence: runtimeE2eEvidenceBehaviorTestFiles,
      secopsEvidence: secopsEvidenceBehaviorTestFiles
    };

    expect(behaviorGroups.critical).toEqual(
      expect.arrayContaining([
        "server/db/verifyEnterpriseDatabase.test.ts",
        "server/db/enterpriseIdentityAuthRaceVerifier.test.ts",
        "server/db/enterpriseIdentityAuthRaceContract.test.ts",
        "server/enterprise/authorization.test.ts",
        "server/enterprise/enterprisePostgresReadModels.test.ts",
        "server/enterprise/enterpriseE2eChildProcessLifecycle.test.ts",
        "server/enterprise/enterpriseNodeRuntimeContract.test.ts",
        "server/enterprise/enterpriseSessionAuthority.test.ts",
        "server/enterprise/enterpriseSessionTokens.test.ts"
      ])
    );
    expect(behaviorGroups.apiBoundary).toEqual(
      expect.arrayContaining([
        "server/api/enterpriseRouteAuthCoverage.test.ts",
        "server/enterprise/enterpriseHttpSecurityHeadersContract.test.ts",
        "server/enterprise/enterpriseSessionCookies.test.ts",
        "src/features/resource-generation/parseGeneratedResource.test.ts"
      ])
    );
    expect(behaviorGroups.databaseOperations).toEqual(
      expect.arrayContaining([
        "server/db/databasePromotionEvidence.test.ts",
        "server/db/enterpriseProductionReadinessReport.test.ts",
        "server/db/logicalBackupSafety.test.ts",
        "server/db/logicalRestoreDrillSafety.test.ts"
      ])
    );
    expect(behaviorGroups.releaseSecurity).toEqual(
      expect.arrayContaining([
        "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
        "server/enterprise/cloudflareProtectedDeploymentContract.test.ts",
        "src/features/enterprise/enterpriseApiRuntime.test.ts"
      ])
    );

    for (const [groupName, testFiles] of Object.entries(behaviorGroups)) {
      expect(testFiles.length, `${groupName} must keep behavior evidence`).toBeGreaterThan(0);
      expect(new Set(testFiles).size, `${groupName} must not duplicate test files`).toBe(
        testFiles.length
      );
    }
  });

  it("binds UI, API, Cloudflare, observability, and AI gates to package-script runners", () => {
    expect(databaseCompletionPackageScriptEvidence).toMatchObject({
      cloudflareApiWorker: "verify:cloudflare-api-worker",
      enterpriseAccessControlUi: "verify:enterprise-access-control-ui",
      enterpriseAiEvalFailover: "verify:enterprise-ai-eval-failover",
      enterpriseAiOpsEvidenceAccess: "verify:enterprise-ai-ops-evidence-access",
      enterpriseAiOpsEvidenceArchive: "verify:enterprise-ai-ops-evidence-archive",
      enterpriseAiProviderObservability: "verify:enterprise-ai-provider-observability",
      enterpriseAiProviderResilience: "verify:enterprise-ai-provider-resilience",
      enterpriseAiWorker: "verify:enterprise-ai-worker",
      enterpriseApiLifecycle: "verify:enterprise-api-lifecycle",
      enterpriseDistributedRateLimit: "verify:enterprise-distributed-rate-limit",
      enterpriseHttpSecurityHeaders: "verify:enterprise-http-security-headers",
      enterpriseIdentityAuthRace: "verify:enterprise-identity-auth-race",
      enterpriseNodeRuntime: "verify:enterprise-node-runtime",
      enterpriseObjectAuthorization: "verify:enterprise-object-auth",
      enterpriseObservabilityEvidence: "verify:enterprise-observability-evidence",
      enterpriseObservabilityPrivacy: "verify:enterprise-observability-privacy",
      enterpriseOutboxWebhookSigning: "verify:enterprise-outbox-webhook-signing",
      enterpriseRouteAuthCoverage: "verify:enterprise-route-auth",
      enterpriseSecuritySettingsUi: "verify:enterprise-security-settings-ui",
      enterpriseWebSessionCookie: "verify:enterprise-web-session-cookie",
      enterpriseWebhookReplay: "verify:enterprise-webhook-replay",
      enterpriseWorkerRuntimeBrowser: "test:e2e:enterprise-worker-runtime",
      webUiReadModelSmoke: "test:e2e:enterprise-ui"
    });
    expect(databaseCompletionLocalPostgresPackageScriptEvidence).toEqual({
      webUiPostgresReadModelSmoke: "test:e2e:enterprise-ui:postgres"
    });

    const scripts = [
      ...Object.values(databaseCompletionPackageScriptEvidence),
      ...Object.values(databaseCompletionLocalPostgresPackageScriptEvidence)
    ];

    expect(new Set(scripts).size).toBe(scripts.length);
  });

  it("binds high-risk regressions to named behavior tests instead of source-string checks", () => {
    expect(databaseCompletionNamedBehaviorEvidence).toMatchObject({
      cloudflareLiveEdgeRouteBinding: {
        testFile: "server/enterprise/cloudflareLiveEdgeEvidenceContract.test.ts",
        testName: "rejects live edge observations that are not bound to the production route host"
      },
      postgresReadModelCrossTenant: {
        testFile: "server/enterprise/enterprisePostgresReadModels.test.ts",
        testName: "fails closed when a cross-tenant session user fixture loses user authority"
      },
      runtimeHttpsEnforcement: {
        testFile: "src/features/enterprise/enterpriseApiRuntime.test.ts",
        testName: "fails closed before sending non-HTTPS production enterprise requests"
      },
      signedArtifactVerifier: {
        testFile: "server/enterprise/enterpriseSignedArtifactsContract.test.ts",
        testName: "rejects self-asserted attestation booleans without verifier output"
      },
      ssoSessionTransaction: {
        testFile: "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
        testName:
          "writes production SSO sessions through PostgreSQL identity authority without JSON mutation"
      }
    });
  });

  it("keeps required production artifacts and source contracts as structured verifier input", () => {
    expect(requiredFiles).toEqual(
      expect.arrayContaining([
        ".node-version",
        ".github/workflows/enterprise-readiness.yml",
        "Dockerfile.api",
        "docs/enterprise-deployment.md",
        "docs/enterprise-security-baseline.md",
        "server/db/migrations/113_idp_directory_webhook_secret_authority.sql",
        "server/db/migrations/114_idp_directory_webhook_secret_grant_reconciliation.sql",
        "server/db/migrations/115_backup_role_rls_policy_reconciliation.sql",
        "server/db/migrations/116_invitation_acceptance_code_digest.sql",
        "server/db/migrations/117_invitation_creation_credential_recovery.sql",
        "server/db/migrations/118_revoke_legacy_pending_invitation_credentials.sql",
        "server/db/migrations/119_runtime_role_user_roles_row_lock_grant.sql",
        "server/db/migrations/120_repair_legacy_pending_invitation_credential_revocation.sql",
        "server/db/migrations/121_api_idempotency_lease_generation.sql",
        "server/db/migrations/122_sso_session_credential_recovery.sql",
        "server/db/ssoSessionCredentialRecoveryMigration.test.ts",
        "server/db/enterpriseIdentityAuthRaceVerifier.ts",
        "server/db/enterpriseIdentityAuthRaceVerifier.test.ts",
        "server/db/enterpriseIdentityAuthRaceContract.test.ts",
        "server/db/production-role-bootstrap.sql",
        "server/enterprise/enterprisePostgresReadModels.ts",
        "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
        "scripts/verify/checks/enterprise-identity-auth-race.mjs",
        "scripts/verify/enterprise-identity-auth-race-contract.mjs",
        "scripts/e2e/enterprise-child-process-lifecycle.mjs",
        "scripts/verify/enterprise-node-runtime-contract.mjs",
        "scripts/verify/checks/enterprise-identity-auth-race.mjs",
        "scripts/verify/enterprise-identity-auth-race-contract.mjs",
        "wrangler.api.jsonc"
      ])
    );
    expect(sourceContracts.map((contract) => contract.file)).toEqual(
      expect.arrayContaining([
        "package.json",
        "scripts/e2e/enterprise-child-process-lifecycle.mjs",
        "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
        "scripts/verify/enterprise-node-runtime-contract.mjs",
        "server/db/config.ts",
        "server/db/migrations/116_invitation_acceptance_code_digest.sql",
        "server/db/migrations/117_invitation_creation_credential_recovery.sql",
        "server/db/migrations/118_revoke_legacy_pending_invitation_credentials.sql",
        "server/db/migrations/119_runtime_role_user_roles_row_lock_grant.sql",
        "server/db/migrations/120_repair_legacy_pending_invitation_credential_revocation.sql",
        "server/db/migrations/121_api_idempotency_lease_generation.sql",
        "server/db/migrations/122_sso_session_credential_recovery.sql",
        "server/enterprise/enterprisePostgresReadModels.ts",
        "docs/enterprise-security-baseline.md"
      ])
    );
    expect(sourceContract("database-completion-gate-command").tokens).toEqual(
      expect.arrayContaining([
        "\"verify:enterprise-db\": \"npm run db:verify && npm run verify:enterprise-database-completion\"",
        "\"deploy:cloudflare-api:dry-run\": \"CLOUDFLARE_ENV=production wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run\""
      ])
    );
    expect(sourceContract("postgres-ui-read-model-smoke-persistent-evidence-artifact").tokens)
      .toEqual(expect.arrayContaining(["enterprise-ui-read-model-smoke-postgres-report.json"]));

    expect(sourceContract("legacy-pending-invitation-force-rls-repair").tokens).toEqual(
      expect.arrayContaining([
        "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
        "UPDATE enterprise_invitations",
        "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY",
        "EXCEPTION",
        "WHEN OTHERS THEN",
        "RAISE"
      ])
    );
    expect(sourceContract("api-idempotency-lease-generation-fencing").tokens).toEqual(
      expect.arrayContaining([
        "ADD COLUMN lease_generation BIGINT NOT NULL DEFAULT 1",
        "enterprise_api_idempotency_keys_lease_generation_check",
        "CHECK (lease_generation > 0) NOT VALID",
        "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_lease_generation_check"
      ])
    );
    expect(sourceContract("invitation-creation-credential-recovery-custody").tokens).toEqual(
      expect.arrayContaining([
        "operation_key = 'enterprise.invitations.create'",
        "recovery_purpose = 'invitation_acceptance_code'"
      ])
    );
    expect(sourceContract("invitation-creation-credential-recovery-custody").forbiddenTokens)
      .toEqual(
        expect.arrayContaining([
          "operation_key = 'enterprise.invitations.accept'",
          "recovery_purpose = 'invitation_session_token'"
        ])
      );
    expect(sourceContract("sso-session-credential-recovery-custody").tokens).toEqual(
      expect.arrayContaining([
        "enterprise_api_idempotency_keys_recovery_custody_check_v2",
        "operation_key = 'enterprise.invitations.accept'",
        "operation_key = 'enterprise.sso.sessions.create'",
        "recovery_purpose = 'invitation_session_token'",
        "recovery_purpose = 'sso_session_token'"
      ])
    );
  });

  it("fails closed when Node runtime or E2E child-process ownership tokens drift", () => {
    const nodeRuntimeContract = sourceContract("enterprise-node-runtime-authority");
    const nodeRuntimeFixture = nodeRuntimeContract.tokens.join("\n");

    expect(sourceContractTokenEvidence(nodeRuntimeFixture, nodeRuntimeContract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });
    expect(
      sourceContractTokenEvidence(
        nodeRuntimeFixture.replace("runtime-version-mismatch", "runtime-version-warning"),
        nodeRuntimeContract
      )
    ).toMatchObject({
      missing: ["runtime-version-mismatch"],
      valid: false
    });

    const lifecycleContract = sourceContract("enterprise-e2e-child-process-lifecycle-authority");
    const lifecycleFixture = lifecycleContract.tokens.join("\n");

    expect(sourceContractTokenEvidence(lifecycleFixture, lifecycleContract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });
    expect(
      sourceContractTokenEvidence(`${lifecycleFixture}\nchild.killed`, lifecycleContract)
    ).toMatchObject({
      forbidden: ["child.killed"],
      valid: false
    });
    expect(
      sourceContractTokenEvidence(
        lifecycleFixture.replace(
          "const controller = new AbortController();",
          "const controller = undefined;"
        ),
        lifecycleContract
      )
    ).toMatchObject({
      missing: ["const controller = new AbortController();"],
      valid: false
    });
    expect(
      sourceContractTokenEvidence(
        lifecycleFixture.replace(
          "child.once(\"close\", finish)",
          "finish()"
        ),
        lifecycleContract
      )
    ).toMatchObject({
      missing: ["child.once(\"close\", finish)"],
      valid: false
    });

    for (const name of [
      "read-model",
      "cross-workflow",
      "role-journey",
      "session-tenant-operation",
      "worker-runtime"
    ]) {
      const contract = sourceContract(`enterprise-e2e-${name}-child-process-ownership`);
      const canonicalFixture = contract.tokens.join("\n");

      expect(sourceContractTokenEvidence(canonicalFixture, contract), name).toMatchObject({
        forbidden: [],
        missing: [],
        valid: true
      });
      expect(
        sourceContractTokenEvidence(`${canonicalFixture}\nasync function waitForUrl(`, contract),
        name
      ).toMatchObject({
        forbidden: ["async function waitForUrl("],
        valid: false
      });
      expect(
        sourceContractTokenEvidence(
          canonicalFixture.replace("stopChildProcessTree", "stopProcess"),
          contract
        ),
        name
      ).toMatchObject({
        missing: ["stopChildProcessTree"],
        valid: false
      });
    }
  });

  it("keeps the real Node runtime and E2E harness sources behind their ownership contracts", () => {
    const ownedContractNames = new Set([
      "enterprise-node-runtime-authority",
      "enterprise-e2e-child-process-lifecycle-authority",
      "enterprise-e2e-read-model-child-process-ownership",
      "enterprise-e2e-cross-workflow-child-process-ownership",
      "enterprise-e2e-role-journey-child-process-ownership",
      "enterprise-e2e-session-tenant-operation-child-process-ownership",
      "enterprise-e2e-worker-runtime-child-process-ownership"
    ]);
    const ownedContracts = sourceContracts.flatMap((entry) =>
      entry.checks
        .filter((check) => ownedContractNames.has(check.name))
        .map((check) => ({ check, file: entry.file }))
    );

    expect(ownedContracts).toHaveLength(ownedContractNames.size);

    for (const contract of ownedContracts) {
      const source = readFileSync(contract.file, "utf8");
      expect(
        sourceContractTokenEvidence(source, contract.check),
        `${contract.check.name} -> ${contract.file}`
      ).toMatchObject({
        forbidden: [],
        missing: [],
        valid: true
      });
    }
  });

  it("fails closed when the invitation-code migration omits hashing or its validated DB constraint", () => {
    const contract = sourceContract("invitation-acceptance-code-digest-authority");
    expect(contract.tokens).toEqual(expect.arrayContaining([
      "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
      "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY"
    ]));
    expect(contract.forbiddenTokens).toContain("-- migrate:no-transaction");
    const canonicalFixture = contract.tokens.join("\n");

    expect(sourceContractTokenEvidence(canonicalFixture, contract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });

    const rawCredentialFixture = canonicalFixture.replace(
      "encode(digest(upper(btrim(token_preview)), 'sha256'), 'hex')",
      "SET token_preview = btrim(token_preview)"
    );
    expect(sourceContractTokenEvidence(rawCredentialFixture, contract)).toMatchObject({
      forbidden: ["SET token_preview = btrim(token_preview)"],
      missing: ["encode(digest(upper(btrim(token_preview)), 'sha256'), 'hex')"],
      valid: false
    });

    const unvalidatedConstraintFixture = canonicalFixture.replace(
      "VALIDATE CONSTRAINT enterprise_invitations_token_preview_digest_check",
      "-- validation removed"
    );
    expect(sourceContractTokenEvidence(unvalidatedConstraintFixture, contract)).toMatchObject({
      missing: ["VALIDATE CONSTRAINT enterprise_invitations_token_preview_digest_check"],
      valid: false
    });

    const rlsHiddenBackfillFixture = canonicalFixture.replace(
      "ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY",
      "-- owner remains subject to forced RLS"
    );
    expect(sourceContractTokenEvidence(rlsHiddenBackfillFixture, contract)).toMatchObject({
      missing: ["ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY"],
      valid: false
    });

    const rlsNotRestoredFixture = canonicalFixture.replace(
      "ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY",
      "-- forced RLS restoration removed"
    );
    expect(sourceContractTokenEvidence(rlsNotRestoredFixture, contract)).toMatchObject({
      missing: ["ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY"],
      valid: false
    });

    const nonAtomicFixture = `${canonicalFixture}\n-- migrate:no-transaction`;
    expect(sourceContractTokenEvidence(nonAtomicFixture, contract)).toMatchObject({
      forbidden: ["-- migrate:no-transaction"],
      valid: false
    });
  });

  it("fails closed when the append-only legacy invitation cutover leaves pending credentials usable", () => {
    const contract = sourceContract("legacy-pending-invitation-credential-revocation");
    expect(contract.tokens).toEqual(expect.arrayContaining([
      "UPDATE enterprise_invitations",
      "status = 'revoked'",
      "legacy_acceptance_code_entropy_cutover",
      "'credentialReissueRequired', true",
      "statement_timestamp()",
      "WHERE status = 'pending'"
    ]));
    expect(contract.forbiddenTokens).toEqual(expect.arrayContaining([
      "-- migrate:no-transaction",
      "SET status = 'pending'",
      "'credentialReissueRequired', false"
    ]));
    const canonicalFixture = contract.tokens.join("\n");

    expect(sourceContractTokenEvidence(canonicalFixture, contract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });

    const pendingCredentialRemainsUsableFixture = canonicalFixture.replace(
      "WHERE status = 'pending'",
      "WHERE status = 'already-revoked'"
    );
    expect(
      sourceContractTokenEvidence(pendingCredentialRemainsUsableFixture, contract)
    ).toMatchObject({
      missing: ["WHERE status = 'pending'"],
      valid: false
    });

    const appClockFixture = canonicalFixture.replace(
      "revoked_at = COALESCE(revoked_at, statement_timestamp())",
      "revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP_FROM_APPLICATION)"
    );
    expect(sourceContractTokenEvidence(appClockFixture, contract)).toMatchObject({
      missing: ["revoked_at = COALESCE(revoked_at, statement_timestamp())"],
      valid: false
    });

    const reversibleFixture = `${canonicalFixture}\nSET status = 'pending'`;
    expect(sourceContractTokenEvidence(reversibleFixture, contract)).toMatchObject({
      forbidden: ["SET status = 'pending'"],
      valid: false
    });

    const unsafeReissueFixture = canonicalFixture.replace(
      "'credentialReissueRequired', true",
      "'credentialReissueRequired', false"
    );
    expect(sourceContractTokenEvidence(unsafeReissueFixture, contract)).toMatchObject({
      forbidden: ["'credentialReissueRequired', false"],
      missing: ["'credentialReissueRequired', true"],
      valid: false
    });
  });

  it("fails closed when the runtime role cannot take user-role row locks", () => {
    const migrationContract = sourceContract("runtime-role-user-roles-row-lock-grant");
    const exactGrant =
      "GRANT UPDATE ON TABLE public.enterprise_user_roles TO digentra_app";
    expect(migrationContract.tokens).toEqual(expect.arrayContaining([
      "to_regrole('digentra_app')",
      "to_regclass('public.enterprise_user_roles')",
      exactGrant,
      "SELECT ... FOR UPDATE"
    ]));
    expect(migrationContract.forbiddenTokens).toEqual(expect.arrayContaining([
      "GRANT ALL",
      "BYPASSRLS",
      "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES",
      "REVOKE UPDATE ON TABLE public.enterprise_user_roles FROM digentra_app"
    ]));
    const canonicalMigrationFixture = migrationContract.tokens.join("\n");

    expect(sourceContractTokenEvidence(canonicalMigrationFixture, migrationContract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });

    const noRowLockGrantFixture = canonicalMigrationFixture.replace(
      exactGrant,
      "GRANT SELECT ON TABLE public.enterprise_user_roles TO digentra_app"
    );
    expect(sourceContractTokenEvidence(noRowLockGrantFixture, migrationContract)).toMatchObject({
      missing: [exactGrant],
      valid: false
    });

    const broadGrantFixture = `${canonicalMigrationFixture}\nGRANT ALL`;
    expect(sourceContractTokenEvidence(broadGrantFixture, migrationContract)).toMatchObject({
      forbidden: ["GRANT ALL"],
      valid: false
    });

    const bootstrapContract = sourceContract("production-role-separation");
    const bootstrapGrant =
      "enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]";
    expect(bootstrapContract.tokens).toContain(bootstrapGrant);
    const bootstrapFixture = bootstrapContract.tokens.join("\n");
    const staleBootstrapFixture = bootstrapFixture.replace(
      bootstrapGrant,
      "enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'DELETE']::TEXT[]"
    );
    expect(sourceContractTokenEvidence(staleBootstrapFixture, bootstrapContract)).toMatchObject({
      missing: [bootstrapGrant],
      valid: false
    });
  });

  it("fails closed when PostgreSQL-authoritative identity writers lose delta or base-snapshot custody", () => {
    const contractNames = [
      "sso-session-repository-postgres-authoritative-writer",
      "invitation-repository-postgres-authoritative-writer",
      "session-revocation-repository-postgres-authoritative-writer",
      "user-deprovisioning-repository-postgres-authoritative-writer"
    ];

    for (const name of contractNames) {
      const contract = sourceContract(name);
      expect(contract.tokens, `${name} must require delta persistence`).toContain(
        "persistEnterpriseIdentityMutationDeltaToPostgres"
      );
      expect(contract.tokens, `${name} must require the pre-mutation authority`).toContain(
        "previousSnapshot: requiredIdentityMutationBaseSnapshot("
      );
      expect(contract.forbiddenTokens, `${name} must reject whole-snapshot identity mirroring`)
        .toContain("mirrorEnterpriseIdentityStateToPostgres");

      const canonicalFixture = contract.tokens.join("\n");
      expect(sourceContractTokenEvidence(canonicalFixture, contract)).toMatchObject({
        forbidden: [],
        missing: [],
        valid: true
      });

      const wholeSnapshotFixture = canonicalFixture.replace(
        "persistEnterpriseIdentityMutationDeltaToPostgres",
        "mirrorEnterpriseIdentityStateToPostgres"
      );
      expect(sourceContractTokenEvidence(wholeSnapshotFixture, contract)).toMatchObject({
        forbidden: ["mirrorEnterpriseIdentityStateToPostgres"],
        missing: ["persistEnterpriseIdentityMutationDeltaToPostgres"],
        valid: false
      });

      const noBaseSnapshotFixture = canonicalFixture.replace(
        "previousSnapshot: requiredIdentityMutationBaseSnapshot(",
        "previousSnapshot: snapshot,"
      );
      expect(sourceContractTokenEvidence(noBaseSnapshotFixture, contract)).toMatchObject({
        missing: ["previousSnapshot: requiredIdentityMutationBaseSnapshot("],
        valid: false
      });
    }

    const testContract = sourceContract(
      "sso-session-repository-postgres-authoritative-writer-tests"
    );
    expect(testContract.tokens).toEqual(expect.arrayContaining([
      "persistEnterpriseIdentityMutationDeltaToPostgres",
      "expect(persistEnterpriseIdentityMutationDeltaToPostgres).toHaveBeenCalledWith(",
      "previousSnapshot: baseSnapshot,",
      "client: transactionClient,"
    ]));
    expect(testContract.forbiddenTokens).toContain(
      "expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith("
    );
  });

  it("fails closed when identity auth responses bypass browser/native credential custody", () => {
    const contract = sourceContract("identity-access-route-response-secret-redaction");

    expect(contract.tokens).toEqual(expect.arrayContaining([
      "function enterpriseAuthResponseForClient(",
      "const custody = enterpriseSessionCredentialCustodyForClient(request);",
      "return enterpriseSessionResponseForClient(",
      "auth: enterpriseAuthResponseForClient(request, response, auth)"
    ]));
    expect(contract.forbiddenTokens).toContain(
      "auth: sanitizeEnterpriseAuthResultSecrets(auth)"
    );

    const canonicalFixture = contract.tokens.join("\n");
    expect(sourceContractTokenEvidence(canonicalFixture, contract)).toMatchObject({
      forbidden: [],
      missing: [],
      valid: true
    });

    const bypassFixture = canonicalFixture.replace(
      "auth: enterpriseAuthResponseForClient(request, response, auth)",
      "auth: sanitizeEnterpriseAuthResultSecrets(auth)"
    );
    expect(sourceContractTokenEvidence(bypassFixture, contract)).toMatchObject({
      forbidden: ["auth: sanitizeEnterpriseAuthResultSecrets(auth)"],
      missing: ["auth: enterpriseAuthResponseForClient(request, response, auth)"],
      valid: false
    });
  });
});
