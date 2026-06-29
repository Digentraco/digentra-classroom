import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  databaseCompletionChildTimeoutMs,
  spawnSyncWithCompletionTimeout
} from "../../scripts/verify/enterprise-database-completion-contract.mjs";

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

  it("runs the web UI read-model smoke as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"database-completion-web-ui-read-model-smoke-e2e\"");
    expect(source).toContain("webUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs enterprise smoke utility process lifecycle coverage as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("server/enterprise/enterpriseSmokeUtilsProcessLifecycle.test.ts");
    expect(source).toContain(
      "\"database-completion-enterprise-smoke-utils-process-lifecycle\""
    );
    expect(source).toContain(
      "behaviorTestRun.testFiles.includes(\"server/enterprise/enterpriseSmokeUtilsProcessLifecycle.test.ts\")"
    );
  });

  it("runs enterprise object authorization verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-object-auth\")");
    expect(source).toContain("\"database-completion-enterprise-object-auth\"");
    expect(source).toContain("enterpriseObjectAuthorizationRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-object-auth\"");
  });

  it("runs runtime E2E evidence artifact integrity as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("server/enterprise/enterpriseRuntimeE2eEvidenceContract.test.ts");
    expect(source).toContain("\"database-completion-runtime-e2e-evidence-behavior-tests\"");
    expect(source).toContain("runtimeE2eEvidenceBehaviorTestRun.exitCode === 0");
    expect(source).toContain("runtimeE2eEvidenceBehaviorTestFiles.every");
  });

  it("runs observability evidence artifact integrity as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("server/enterprise/enterpriseObservabilityEvidenceContract.test.ts");
    expect(source).toContain("\"database-completion-observability-evidence-behavior-tests\"");
    expect(source).toContain("observabilityEvidenceBehaviorTestRun.exitCode === 0");
    expect(source).toContain("observabilityEvidenceBehaviorTestFiles.every");
  });

  it("runs database credential isolation live evidence as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("server/db/databaseCredentialIsolationEvidenceContract.test.ts");
    expect(source).toContain(
      "\"database-completion-database-credential-isolation-live-evidence-behavior-coverage\""
    );
    expect(source).toContain("verify:enterprise-database-credential-isolation-live-evidence");
    expect(source).toContain("verify:enterprise-database-credential-isolation-live-evidence:env");
  });

  it("runs the web UI cross-workflow recovery smoke as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui-cross-workflow\")");
    expect(source).toContain("\"database-completion-web-ui-cross-workflow-e2e\"");
    expect(source).toContain("webUiCrossWorkflowRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui-cross-workflow\"");
  });

  it("runs the web UI role-journey smoke as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-role-journey\")");
    expect(source).toContain("\"database-completion-web-ui-role-journey-e2e\"");
    expect(source).toContain("webUiRoleJourneyRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-role-journey\"");
  });

  it("runs the web UI session and tenant operation smoke as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-session-tenant-operation\")");
    expect(source).toContain("\"database-completion-web-ui-session-tenant-operation-e2e\"");
    expect(source).toContain("webUiSessionTenantOperationRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-session-tenant-operation\"");
  });

  it("runs the PostgreSQL web UI read-model smoke through local PostgreSQL env evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScriptWithLocalPostgresEnv(\"test:e2e:enterprise-ui:postgres\")");
    expect(source).toContain("\"database-completion-web-ui-postgres-read-model-smoke-e2e\"");
    expect(source).toContain("webUiPostgresReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui:postgres\"");
    expect(source).toContain("scripts/dev/run-with-local-postgres-env.mjs");
  });

  it("runs Access Control UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-access-control-ui\")");
    expect(source).toContain("\"database-completion-enterprise-access-control-ui\"");
    expect(source).toContain("enterpriseAccessControlUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-access-control-ui\"");
  });

  it("requires the Access Control UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-access-control-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"access-control-ui-read-model-smoke-e2e\"");
    expect(source).toContain("accessControlUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Roster Management UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-roster-management-ui\")");
    expect(source).toContain("\"database-completion-enterprise-roster-management-ui\"");
    expect(source).toContain("enterpriseRosterManagementUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-roster-management-ui\"");
  });

  it("requires the Roster Management UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-roster-management-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"roster-management-ui-read-model-smoke-e2e\"");
    expect(source).toContain("rosterManagementUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Data Governance UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-data-governance-ui\")");
    expect(source).toContain("\"database-completion-enterprise-data-governance-ui\"");
    expect(source).toContain("enterpriseDataGovernanceUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-data-governance-ui\"");
  });

  it("requires the Data Governance UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-data-governance-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"data-governance-ui-read-model-smoke-e2e\"");
    expect(source).toContain("dataGovernanceUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Compliance Policy UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-compliance-policy-ui\")");
    expect(source).toContain("\"database-completion-enterprise-compliance-policy-ui\"");
    expect(source).toContain("enterpriseCompliancePolicyUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-compliance-policy-ui\"");
  });

  it("requires the Compliance Policy UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-compliance-policy-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"compliance-policy-ui-read-model-smoke-e2e\"");
    expect(source).toContain("compliancePolicyUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Admin Command Center UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-admin-command-center-ui\")");
    expect(source).toContain("\"database-completion-enterprise-admin-command-center-ui\"");
    expect(source).toContain("enterpriseAdminCommandCenterUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-admin-command-center-ui\"");
  });

  it("requires the Admin Command Center UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-admin-command-center-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"admin-command-center-ui-read-model-smoke-e2e\"");
    expect(source).toContain("adminCommandCenterUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Assignment Management UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-assignment-management-ui\")");
    expect(source).toContain("\"database-completion-enterprise-assignment-management-ui\"");
    expect(source).toContain("enterpriseAssignmentManagementUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-assignment-management-ui\"");
  });

  it("requires the Assignment Management UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-assignment-management-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"assignment-management-ui-read-model-smoke-e2e\"");
    expect(source).toContain("assignmentManagementUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Reports UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-reports-ui\")");
    expect(source).toContain("\"database-completion-enterprise-reports-ui\"");
    expect(source).toContain("enterpriseReportsUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-reports-ui\"");
  });

  it("requires the Reports UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-reports-ui-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"reports-ui-read-model-smoke-e2e\"");
    expect(source).toContain("reportsUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Billing UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-billing-ui\")");
    expect(source).toContain("\"database-completion-enterprise-billing-ui\"");
    expect(source).toContain("enterpriseBillingUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-billing-ui\"");
  });

  it("requires the Billing UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-billing-ui-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"billing-ui-read-model-smoke-e2e\"");
    expect(source).toContain("billingUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs District Launch UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-district-launch-ui\")");
    expect(source).toContain("\"database-completion-enterprise-district-launch-ui\"");
    expect(source).toContain("enterpriseDistrictLaunchUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-district-launch-ui\"");
  });

  it("requires the District Launch UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-district-launch-ui-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"district-launch-ui-read-model-smoke-e2e\"");
    expect(source).toContain("districtLaunchUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs Cross-workflow UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-cross-workflow-ui\")");
    expect(source).toContain("\"database-completion-enterprise-cross-workflow-ui\"");
    expect(source).toContain("enterpriseCrossWorkflowUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-cross-workflow-ui\"");
  });

  it("requires the Cross-workflow UI verifier to execute the cross-workflow E2E sweep", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-cross-workflow-ui-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui-cross-workflow\")");
    expect(source).toContain("\"cross-workflow-ui-sweep-e2e\"");
    expect(source).toContain("crossWorkflowUiSweepRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui-cross-workflow\"");
  });

  it("runs Role Journey UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-role-journey-ui\")");
    expect(source).toContain("\"database-completion-enterprise-role-journey-ui\"");
    expect(source).toContain("enterpriseRoleJourneyUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-role-journey-ui\"");
  });

  it("requires the Role Journey UI verifier to execute the role-journey E2E sweep", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-role-journey-ui-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-role-journey\")");
    expect(source).toContain("\"role-journey-ui-sweep-e2e\"");
    expect(source).toContain("roleJourneyUiSweepRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-role-journey\"");
  });

  it("runs Session/Tenant Operation UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-session-tenant-operation-ui\")");
    expect(source).toContain("\"database-completion-enterprise-session-tenant-operation-ui\"");
    expect(source).toContain("enterpriseSessionTenantOperationUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-session-tenant-operation-ui\"");
  });

  it("requires the Session/Tenant Operation UI verifier to execute the session and tenant E2E sweep", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-session-tenant-operation\")");
    expect(source).toContain("\"session-tenant-operation-ui-sweep-e2e\"");
    expect(source).toContain("sessionTenantOperationUiSweepRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-session-tenant-operation\"");
  });

  it("runs Security Settings UI verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-security-settings-ui\")");
    expect(source).toContain("\"database-completion-enterprise-security-settings-ui\"");
    expect(source).toContain("enterpriseSecuritySettingsUiRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-security-settings-ui\"");
  });

  it("requires the Security Settings UI verifier to execute the read-model smoke E2E", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-security-settings-ui-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"security-settings-ui-read-model-smoke-e2e\"");
    expect(source).toContain("securitySettingsUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });

  it("runs the enterprise route authorization coverage verifier as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-route-auth\")");
    expect(source).toContain("\"database-completion-enterprise-route-auth-coverage\"");
    expect(source).toContain("enterpriseRouteAuthCoverageRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-route-auth\"");
  });

  it("runs webhook replay verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-webhook-replay\")");
    expect(source).toContain("\"database-completion-enterprise-webhook-replay\"");
    expect(source).toContain("enterpriseWebhookReplayRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-webhook-replay\"");
  });

  it("requires the webhook replay verifier to execute webhook replay behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-webhook-replay-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(webhookReplayBehaviorTestFiles)");
    expect(source).toContain("\"webhook-replay-behavior-tests\"");
    expect(source).toContain("webhookReplayBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
    expect(source).toContain("\"server/enterprise/enterpriseIdpDirectoryEvents.test.ts\"");
    expect(source).toContain("\"server/enterprise/enterpriseIdpDirectoryEventLifecycle.test.ts\"");
  });

  it("runs idempotency key verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-idempotency-keys\")");
    expect(source).toContain("\"database-completion-enterprise-idempotency-keys\"");
    expect(source).toContain("enterpriseIdempotencyKeysRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-idempotency-keys\"");
  });

  it("requires the idempotency key verifier to execute API and workflow behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-idempotency-keys-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(idempotencyKeyBehaviorTestFiles)");
    expect(source).toContain("\"idempotency-key-behavior-tests\"");
    expect(source).toContain("idempotencyKeyBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/enterprise/enterpriseApiIdempotency.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
    expect(source).toContain("\"server/enterprise/enterpriseRosterImport.test.ts\"");
    expect(source).toContain("\"src/features/enterprise/enterpriseLocalRosterImport.test.ts\"");
    expect(source).toContain("\"server/db/pruneApiIdempotencyKeys.test.ts\"");
  });

  it("runs provider credential rotation verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-provider-credential-rotation\")");
    expect(source).toContain("\"database-completion-enterprise-provider-credential-rotation\"");
    expect(source).toContain("enterpriseProviderCredentialRotationRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-provider-credential-rotation\"");
  });

  it("requires the provider credential rotation verifier to execute repository, route, and client behavior tests", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-provider-credential-rotation-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain(
      "runVitestBehaviorTests(providerCredentialRotationBehaviorTestFiles)"
    );
    expect(source).toContain("\"provider-credential-rotation-behavior-tests\"");
    expect(source).toContain("providerCredentialRotationBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/ai/aiJobRepository.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
    expect(source).toContain("\"src/features/enterprise/enterpriseApiAiJobs.test.ts\"");
  });

  it("requires database completion to execute frontend and AI Operations UI redaction tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("frontendCredentialRedactionBehaviorTestFiles");
    expect(source).toContain("\"src/features/enterprise/enterpriseApiAiJobs.test.ts\"");
    expect(source).toContain("\"src/features/enterprise/enterpriseUiSecretRedaction.test.ts\"");
    expect(source).toContain("\"database-completion-frontend-credential-redaction-behavior-tests\"");
  });

  it("runs integration allowlist verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-integration-allowlist\")");
    expect(source).toContain("\"database-completion-enterprise-integration-allowlist\"");
    expect(source).toContain("enterpriseIntegrationAllowlistRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-integration-allowlist\"");
  });

  it("requires the integration allowlist verifier to execute outbound integration behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-integration-allowlist-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(integrationAllowlistBehaviorTestFiles)");
    expect(source).toContain("\"integration-allowlist-behavior-tests\"");
    expect(source).toContain("integrationAllowlistBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/enterprise/enterpriseIntegrationAllowlist.test.ts\"");
    expect(source).toContain("\"server/ai/aiJobPipeline.test.ts\"");
    expect(source).toContain("\"server/ai/aiOutboxHttpDelivery.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
  });

  it("runs web transport and observability privacy verifiers as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-web-session-cookie\")");
    expect(source).toContain("runPackageScript(\"verify:enterprise-http-security-headers\")");
    expect(source).toContain("runPackageScript(\"verify:enterprise-observability-privacy\")");
    expect(source).toContain("runPackageScript(\"verify:enterprise-observability-evidence\")");
    expect(source).toContain("\"database-completion-enterprise-web-session-cookie\"");
    expect(source).toContain("\"database-completion-enterprise-http-security-headers\"");
    expect(source).toContain("\"database-completion-enterprise-observability-privacy\"");
    expect(source).toContain("\"database-completion-enterprise-observability-evidence\"");
    expect(source).toContain("enterpriseWebSessionCookieRun.exitCode === 0");
    expect(source).toContain("enterpriseHttpSecurityHeadersRun.exitCode === 0");
    expect(source).toContain("enterpriseObservabilityPrivacyRun.exitCode === 0");
    expect(source).toContain("enterpriseObservabilityEvidenceRun.exitCode === 0");
  });

  it("requires the web session cookie verifier to execute runtime cookie and session behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-web-session-cookie-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(webSessionCookieBehaviorTestFiles)");
    expect(source).toContain("\"web-session-cookie-behavior-tests\"");
    expect(source).toContain("webSessionCookieBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/enterprise/enterpriseSessionCookies.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseIdentityAccessRoutes.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseIdentityAccessRoutes.supertest.test.ts\"");
    expect(source).toContain("\"server/enterprise/authorization.test.ts\"");
    expect(source).toContain("\"src/features/enterprise/enterpriseApiRuntime.test.ts\"");
  });

  it("requires the database promotion evidence verifier to execute backup and restore behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-promotion-evidence-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(databasePromotionEvidenceBehaviorTestFiles)");
    expect(source).toContain("\"database-promotion-evidence-behavior-tests\"");
    expect(source).toContain("databasePromotionEvidenceBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/db/databasePromotionEvidence.test.ts\"");
    expect(source).toContain("\"server/db/enterpriseProductionReadinessReport.test.ts\"");
    expect(source).toContain("\"server/db/databaseOperationsEvidenceArchive.test.ts\"");
    expect(source).toContain("\"server/db/logicalBackupSafety.test.ts\"");
    expect(source).toContain("\"server/db/logicalRestoreDrillSafety.test.ts\"");
  });

  it("requires CI to generate database evidence and keeps final promotion in the protected job", () => {
    const workflow = readFileSync(
      new URL("../../.github/workflows/enterprise-readiness.yml", import.meta.url),
      "utf8"
    );
    const promotionContract = readFileSync(
      new URL("../../scripts/verify/enterprise-database-promotion-evidence-contract.mjs", import.meta.url),
      "utf8"
    );

    for (const token of [
      "Run encrypted PostgreSQL backup evidence",
      "npm run db:backup:encrypted",
      "Run encrypted PostgreSQL restore drill evidence",
      "npm run db:restore-drill -- --require-encrypted-backup",
      "Archive database operations evidence",
      "npm run db:archive-ops-evidence",
      "Archive AI operations evidence",
      "npm run db:archive-ai-ops-evidence",
      "Verify production database promotion evidence packet",
      "npm run verify:enterprise-database-promotion-evidence"
    ]) {
      expect(workflow).toContain(token);
      expect(promotionContract).toContain(token);
    }
  });

  it("requires session authority live-evidence builder behavior in the completion gate", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain(
      "\"server/enterprise/enterpriseSessionAuthorityEvidenceBuilder.test.ts\""
    );
    expect(source).toContain(
      "\"database-completion-session-authority-live-evidence-builder-behavior-coverage\""
    );
  });

  it("runs AI provider resilience verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-ai-provider-resilience\")");
    expect(source).toContain("\"database-completion-enterprise-ai-provider-resilience\"");
    expect(source).toContain("enterpriseAiProviderResilienceRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-ai-provider-resilience\"");
  });

  it("requires the AI provider resilience verifier to execute provider behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-ai-provider-resilience-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(aiProviderResilienceBehaviorTestFiles)");
    expect(source).toContain("\"ai-provider-resilience-behavior-tests\"");
    expect(source).toContain("aiProviderResilienceBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/ai/providers/providerResilience.test.ts\"");
    expect(source).toContain("\"server/ai/providers/googleProvider.test.ts\"");
    expect(source).toContain("\"server/ai/providers/openaiProvider.test.ts\"");
    expect(source).toContain("\"server/ai/providers/falProvider.test.ts\"");
    expect(source).toContain("\"server/ai/callModel.test.ts\"");
    expect(source).toContain("\"server/ai/aiJobRepository.test.ts\"");
  });

  it("runs AI provider observability verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-ai-provider-observability\")");
    expect(source).toContain("\"database-completion-enterprise-ai-provider-observability\"");
    expect(source).toContain("enterpriseAiProviderObservabilityRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-ai-provider-observability\"");
  });

  it("requires the AI provider observability verifier to execute provider telemetry behavior tests", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-ai-provider-observability-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(aiProviderObservabilityBehaviorTestFiles)");
    expect(source).toContain("\"ai-provider-observability-behavior-tests\"");
    expect(source).toContain("aiProviderObservabilityBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/ai/aiProviderObservability.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
  });

  it("runs AI eval failover verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-ai-eval-failover\")");
    expect(source).toContain("\"database-completion-enterprise-ai-eval-failover\"");
    expect(source).toContain("enterpriseAiEvalFailoverRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-ai-eval-failover\"");
  });

  it("requires the AI eval failover verifier to execute regression and failover behavior tests", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-ai-eval-failover-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(aiEvalFailoverBehaviorTestFiles)");
    expect(source).toContain("\"ai-eval-failover-behavior-tests\"");
    expect(source).toContain("aiEvalFailoverBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/ai/aiEvaluationRegression.test.ts\"");
    expect(source).toContain("\"server/ai/aiJobPipeline.test.ts\"");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
    expect(source).toContain("\"server/enterprise/enterpriseIncidentRunbook.test.ts\"");
  });

  it("runs AI operations evidence archive verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-ai-ops-evidence-archive\")");
    expect(source).toContain("\"database-completion-enterprise-ai-ops-evidence-archive\"");
    expect(source).toContain("enterpriseAiOpsEvidenceArchiveRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-ai-ops-evidence-archive\"");
  });

  it("requires the AI operations evidence archive verifier to execute archival behavior tests", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-ai-ops-evidence-archive-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(aiOpsEvidenceArchiveBehaviorTestFiles)");
    expect(source).toContain("\"ai-ops-evidence-archive-behavior-tests\"");
    expect(source).toContain("aiOpsEvidenceArchiveBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/db/archiveAiOperationsEvidence.test.ts\"");
    expect(source).toContain("\"server/db/enterpriseEvidenceTenant.test.ts\"");
    expect(source).toContain("\"server/db/verifyEnterpriseDatabase.test.ts\"");
  });

  it("runs AI operations evidence access verification as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"verify:enterprise-ai-ops-evidence-access\")");
    expect(source).toContain("\"database-completion-enterprise-ai-ops-evidence-access\"");
    expect(source).toContain("enterpriseAiOpsEvidenceAccessRun.exitCode === 0");
    expect(source).toContain("\"verify:enterprise-ai-ops-evidence-access\"");
  });

  it("requires the AI operations evidence access verifier to execute route and export behavior tests", () => {
    const source = readFileSync(
      new URL(
        "../../scripts/verify/enterprise-ai-ops-evidence-access-contract.mjs",
        import.meta.url
      ),
      "utf8"
    );

    expect(source).toContain("runVitestBehaviorTests(aiOpsEvidenceAccessBehaviorTestFiles)");
    expect(source).toContain("\"ai-ops-evidence-access-behavior-tests\"");
    expect(source).toContain("aiOpsEvidenceAccessBehaviorTestRun.exitCode === 0");
    expect(source).toContain("\"server/api/enterpriseAiRoutes.test.ts\"");
    expect(source).toContain("\"server/ai/aiOperationsEvidenceExport.test.ts\"");
  });
});
