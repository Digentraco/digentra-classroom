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
  formatDatabaseCompletionProgress,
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
        "server/enterprise/authorization.test.ts",
        "server/enterprise/enterprisePostgresReadModels.test.ts",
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
        ".github/workflows/enterprise-readiness.yml",
        "Dockerfile.api",
        "docs/enterprise-deployment.md",
        "docs/enterprise-security-baseline.md",
        "server/db/migrations/113_idp_directory_webhook_secret_authority.sql",
        "server/db/migrations/114_idp_directory_webhook_secret_grant_reconciliation.sql",
        "server/db/migrations/115_backup_role_rls_policy_reconciliation.sql",
        "server/db/production-role-bootstrap.sql",
        "server/enterprise/enterprisePostgresReadModels.ts",
        "scripts/verify/enterprise-database-promotion-evidence-contract.mjs",
        "wrangler.api.jsonc"
      ])
    );
    expect(sourceContracts.map((contract) => contract.file)).toEqual(
      expect.arrayContaining([
        "package.json",
        "scripts/e2e/enterprise-ui-read-model-smoke.mjs",
        "server/db/config.ts",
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
  });
});
