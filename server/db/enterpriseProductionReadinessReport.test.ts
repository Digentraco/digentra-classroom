import { describe, expect, it } from "vitest";
import {
  buildDatabasePromotionEligibility,
  buildProtectedReleaseGate,
  buildProductionReadinessChecks,
  createReadinessReport,
  createEnvironmentCheckResult,
  shouldRequireAuthKeyCustodyEvidenceEnvCheck,
  shouldRequireBackupKeyCustodyEvidenceEnvCheck,
  shouldRequireCloudflareLiveEdgeEvidenceEnvCheck,
  shouldRequireFrontendAuthGatingEnvCheck,
  shouldRequireKmsKeyringLiveEvidenceEnvCheck,
  shouldRequireLiveResponseRedactionEvidenceEnvCheck,
  shouldRequireObservabilityEvidenceEnvCheck,
  shouldRequireProductionConfigCurrentEnvCheck,
  shouldRequireRuntimeE2eEvidenceEnvCheck,
  shouldRequireSsoLiveEvidenceEnvCheck
} from "../../scripts/verify/enterprise-production-readiness.mjs";

const requiredDatabasePromotionChecks = [
  "postgres-live-env",
  "enterprise-db-live",
  "enterprise-db-logical-restore-drill",
  "enterprise-db-operations-evidence-archive",
  "enterprise-ai-ops-evidence-archive-postgres",
  "enterprise-ui-postgres-e2e"
];

function passedDatabasePromotionPrerequisites() {
  return requiredDatabasePromotionChecks.map((name) => ({
    name,
    status: "passed"
  }));
}

const requiredDatabasePromotionEvidenceChecks = [
  "generated-database-readiness-report-valid",
  "generated-database-completion-report-valid",
  "generated-production-readiness-report-valid",
  "generated-database-operations-archive-valid",
  "generated-encrypted-backup-manifest-valid",
  "generated-provider-recovery-evidence-valid",
  "generated-restore-drill-report-valid",
  "generated-backup-restore-artifact-link-valid",
  "generated-encrypted-backup-artifact-integrity-valid",
  "generated-restore-drill-cadence-valid",
  "generated-ai-operations-archive-valid",
  "generated-evidence-artifact-digests-valid",
  "generated-evidence-artifact-freshness-valid",
  "generated-evidence-artifact-provenance-valid",
  "generated-promotion-evidence-history-valid"
];

function passedDatabasePromotionEvidenceResult() {
  return {
    name: "enterprise-database-promotion-evidence",
    parsedResult: {
      checks: requiredDatabasePromotionEvidenceChecks.map((name) => ({
        name,
        status: "passed"
      })),
      ok: true,
      reportPath:
        "/workspace/digentra-classroom/work/enterprise-database-promotion-evidence-report.json"
    },
    status: "passed"
  };
}

describe("enterprise production readiness database promotion eligibility", () => {
  it("does not approve database promotion for local file-backed readiness", () => {
    const eligibility = buildDatabasePromotionEligibility(
      [
        {
          name: "enterprise-database-promotion-evidence",
          status: "skipped"
        }
      ],
      { includePostgres: false }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      livePostgresPrerequisitesPassed: false,
      profile: "file-backed-local",
      promotionEvidencePassed: false,
      status: "not-eligible"
    });
    expect(eligibility.blockers).toContain("live-postgres-profile-required");
    expect(eligibility.blockers).toContain("promotion-evidence-skipped");
  });

  it("does not approve database promotion for local readiness even when evidence is syntactically valid", () => {
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        passedDatabasePromotionEvidenceResult()
      ],
      { includePostgres: false }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      livePostgresPrerequisitesPassed: false,
      profile: "file-backed-local",
      promotionEvidenceGate: {
        status: "valid"
      },
      promotionEvidencePassed: true,
      status: "not-eligible"
    });
    expect(eligibility.blockers).toContain("live-postgres-profile-required");
  });

  it("marks live PostgreSQL prerequisites as evidence-pending before promotion evidence runs", () => {
    const eligibility = buildDatabasePromotionEligibility(
      passedDatabasePromotionPrerequisites(),
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      livePostgresPrerequisitesPassed: true,
      missingChecks: [],
      profile: "postgres-live",
      promotionEvidencePassed: false,
      status: "evidence-pending"
    });
    expect(eligibility.blockers).toEqual(["promotion-evidence-not-run"]);
  });

  it("approves database promotion only after live prerequisites and promotion evidence pass", () => {
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        passedDatabasePromotionEvidenceResult()
      ],
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      blockers: [],
      databasePromotionApproved: true,
      livePostgresPrerequisitesPassed: true,
      missingChecks: [],
      profile: "postgres-live",
      promotionEvidenceGate: {
        failedChecks: [],
        missingChecks: [],
        status: "valid"
      },
      promotionEvidencePassed: true,
      status: "approved"
    });
  });

  it("keeps promotion blocked when the promotion evidence packet fails", () => {
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        {
          name: "enterprise-database-promotion-evidence",
          status: "failed"
        }
      ],
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      livePostgresPrerequisitesPassed: true,
      missingChecks: [],
      promotionEvidencePassed: false,
      status: "not-eligible"
    });
    expect(eligibility.blockers).toEqual(["promotion-evidence-failed"]);
  });

  it("keeps promotion blocked when a passed evidence process omits restore proof checks", () => {
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        {
          ...passedDatabasePromotionEvidenceResult(),
          parsedResult: {
            checks: [
              {
                name: "generated-database-readiness-report-valid",
                status: "passed"
              }
            ],
            ok: true,
            reportPath:
              "/workspace/digentra-classroom/work/enterprise-database-promotion-evidence-report.json"
          }
        }
      ],
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      promotionEvidenceGate: {
        missingChecks: expect.arrayContaining([
          "generated-restore-drill-report-valid",
          "generated-backup-restore-artifact-link-valid",
          "generated-encrypted-backup-artifact-integrity-valid",
          "generated-restore-drill-cadence-valid"
        ]),
        status: "missing-required-evidence-checks"
      },
      promotionEvidencePassed: false,
      status: "not-eligible"
    });
    expect(eligibility.blockers).toEqual([
      "promotion-evidence-semantic-missing-required-evidence-checks"
    ]);
  });

  it("keeps promotion blocked when provider recovery evidence is missing", () => {
    const evidenceWithoutProviderRecovery = requiredDatabasePromotionEvidenceChecks
      .filter((name) => name !== "generated-provider-recovery-evidence-valid")
      .map((name) => ({
        name,
        status: "passed"
      }));
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        {
          name: "enterprise-database-promotion-evidence",
          parsedResult: {
            checks: evidenceWithoutProviderRecovery,
            ok: true,
            reportPath:
              "/workspace/digentra-classroom/work/enterprise-database-promotion-evidence-report.json"
          },
          status: "passed"
        }
      ],
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      promotionEvidenceGate: {
        missingChecks: ["generated-provider-recovery-evidence-valid"],
        status: "missing-required-evidence-checks"
      },
      status: "not-eligible"
    });
  });

  it("keeps promotion blocked when restore evidence is present but failed", () => {
    const passedEvidence = passedDatabasePromotionEvidenceResult();
    const eligibility = buildDatabasePromotionEligibility(
      [
        ...passedDatabasePromotionPrerequisites(),
        {
          ...passedEvidence,
          parsedResult: {
            ...passedEvidence.parsedResult,
            checks: passedEvidence.parsedResult.checks.map((check) =>
              check.name === "generated-restore-drill-report-valid"
                ? {
                    ...check,
                    status: "failed"
                  }
                : check
            )
          }
        }
      ],
      { includePostgres: true }
    );

    expect(eligibility).toMatchObject({
      databasePromotionApproved: false,
      promotionEvidenceGate: {
        failedChecks: [
          {
            name: "generated-restore-drill-report-valid",
            status: "failed"
          }
        ],
        status: "failed-required-evidence-checks"
      },
      promotionEvidencePassed: false,
      status: "not-eligible"
    });
    expect(eligibility.blockers).toEqual([
      "promotion-evidence-semantic-failed-required-evidence-checks"
    ]);
  });
});

describe("enterprise production readiness SSO live evidence gating", () => {
  it("does not require current-env SSO evidence for local development profiles", () => {
    const env = {
      APP_ENV: "development",
      CLOUDFLARE_ENV: "local",
      DEPLOYMENT_TARGET: "local",
      NODE_ENV: "test",
      REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "false"
    } as NodeJS.ProcessEnv;

    expect(shouldRequireSsoLiveEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireLiveResponseRedactionEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireObservabilityEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireCloudflareLiveEdgeEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireRuntimeE2eEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireFrontendAuthGatingEnvCheck(env)).toBe(false);
    expect(shouldRequireBackupKeyCustodyEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireAuthKeyCustodyEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireKmsKeyringLiveEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireProductionConfigCurrentEnvCheck(env)).toBe(false);
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-sso-live-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-live-response-redaction-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-observability-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "cloudflare-live-edge-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-runtime-e2e-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-frontend-auth-gating-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-backup-key-custody-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-auth-key-custody-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-kms-keyring-live-evidence-env"
    );
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).not.toContain(
      "enterprise-production-config-env"
    );
  });

  it("requires current-env SSO, live response, observability, Cloudflare edge, and runtime E2E evidence for production and explicit cutover profiles", () => {
    for (const env of [
      { APP_ENV: "production", NODE_ENV: "test" },
      { CLOUDFLARE_ENV: "production", NODE_ENV: "test" },
      { DEPLOYMENT_TARGET: "cloudflare-production", NODE_ENV: "test" },
      {
        REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE: "true",
        NODE_ENV: "test",
        REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE: "true",
        REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE: "true",
        REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE: "true",
        REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE: "true",
        REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE: "true",
        REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "true"
      }
    ] satisfies NodeJS.ProcessEnv[]) {
      expect(shouldRequireSsoLiveEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireLiveResponseRedactionEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireObservabilityEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireCloudflareLiveEdgeEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireRuntimeE2eEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireFrontendAuthGatingEnvCheck(env)).toBe(true);
      expect(shouldRequireBackupKeyCustodyEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireAuthKeyCustodyEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireKmsKeyringLiveEvidenceEnvCheck(env)).toBe(true);
      expect(shouldRequireProductionConfigCurrentEnvCheck(env)).toBe(true);
      expect(buildProductionReadinessChecks(env).map((check) => check.name)).toEqual(
        expect.arrayContaining([
          "enterprise-production-config-env",
          "enterprise-sso-live-evidence",
          "enterprise-sso-live-evidence-env",
          "enterprise-live-response-redaction",
          "enterprise-live-response-redaction-env",
          "enterprise-observability-evidence",
          "enterprise-observability-evidence-env",
          "enterprise-runtime-e2e-evidence",
          "enterprise-runtime-e2e-evidence-env",
          "enterprise-frontend-auth-gating-env",
          "enterprise-backup-key-custody-evidence-env",
          "enterprise-auth-key-custody-evidence-env",
          "enterprise-kms-keyring-live-evidence-env",
          "cloudflare-live-edge-evidence",
          "cloudflare-live-edge-evidence-env"
        ])
      );
    }
  });

  it("requires runtime E2E evidence for mobile production channel without widening SSO or Cloudflare gates", () => {
    const env = {
      MOBILE_RELEASE_CHANNEL: "production",
      NODE_ENV: "test"
    } as NodeJS.ProcessEnv;

    expect(shouldRequireSsoLiveEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireLiveResponseRedactionEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireObservabilityEvidenceEnvCheck(env)).toBe(true);
    expect(shouldRequireCloudflareLiveEdgeEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireRuntimeE2eEvidenceEnvCheck(env)).toBe(true);
    expect(shouldRequireFrontendAuthGatingEnvCheck(env)).toBe(true);
    expect(shouldRequireBackupKeyCustodyEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireAuthKeyCustodyEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireKmsKeyringLiveEvidenceEnvCheck(env)).toBe(false);
    expect(shouldRequireProductionConfigCurrentEnvCheck(env)).toBe(true);
    expect(buildProductionReadinessChecks(env).map((check) => check.name)).toEqual(
      expect.arrayContaining([
        "enterprise-production-config-env",
        "enterprise-observability-evidence",
        "enterprise-observability-evidence-env",
        "enterprise-runtime-e2e-evidence",
        "enterprise-runtime-e2e-evidence-env",
        "enterprise-frontend-auth-gating-env"
      ])
    );
  });
});

describe("enterprise protected production release gate", () => {
  const protectedReleaseEvidenceCheckNames = [
    "enterprise-production-config-env",
    "enterprise-sso-live-evidence-env",
    "enterprise-session-authority-live-evidence-env",
    "enterprise-database-credential-isolation-live-evidence-env",
    "enterprise-backup-key-custody-evidence-env",
    "enterprise-auth-key-custody-evidence-env",
    "enterprise-kms-keyring-live-evidence-env",
    "enterprise-live-response-redaction-env",
    "enterprise-observability-evidence-env",
    "cloudflare-live-edge-evidence-env",
    "cloudflare-remote-resources-env",
    "enterprise-runtime-e2e-evidence-env",
    "enterprise-frontend-auth-gating-env"
  ];

  function passedProtectedReleaseResults() {
    return [
      ...passedDatabasePromotionPrerequisites(),
      passedDatabasePromotionEvidenceResult(),
      {
        name: "npm-audit",
        status: "passed"
      },
      {
        name: "enterprise-signed-artifacts",
        parsedResult: {
          ok: true,
          signedArtifactEvidenceRequired: true,
          summary: {
            skipped: 0
          }
        },
        status: "passed"
      },
      {
        name: "legacy-express-retirement",
        status: "passed"
      },
      {
        name: "enterprise-route-side-effect-policy",
        status: "passed"
      },
      {
        name: "enterprise-ai-worker",
        status: "passed"
      },
      {
        name: "mobile-release",
        status: "passed"
      },
      ...protectedReleaseEvidenceCheckNames.map((name) => ({
        name,
        status: "passed"
      }))
    ];
  }

  it("includes current-env production evidence checks when protected release is requested", () => {
    const checkNames = buildProductionReadinessChecks(
      {
        APP_ENV: "development",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv,
      { protectedRelease: true }
    ).map((check) => check.name);

    expect(checkNames).toEqual(
      expect.arrayContaining([
        "enterprise-production-config-env",
        "enterprise-sso-live-evidence-env",
        "enterprise-session-authority-live-evidence-env",
        "enterprise-database-credential-isolation-live-evidence-env",
        "enterprise-backup-key-custody-evidence-env",
        "enterprise-auth-key-custody-evidence-env",
        "enterprise-kms-keyring-live-evidence-env",
        "enterprise-live-response-redaction-env",
        "enterprise-observability-evidence-env",
        "cloudflare-live-edge-evidence-env",
        "cloudflare-remote-resources-env",
        "enterprise-runtime-e2e-evidence-env",
        "enterprise-frontend-auth-gating-env"
      ])
    );
  });

  it("blocks protected production release when evidence is local, skipped, or file-backed", () => {
    const report = createReadinessReport(
      [
        {
          name: "enterprise-database-promotion-evidence",
          status: "skipped"
        },
        {
          name: "npm-audit",
          status: "skipped"
        },
        {
          name: "enterprise-signed-artifacts",
          parsedResult: {
            ok: true,
            signedArtifactEvidenceRequired: false,
            summary: {
              skipped: 1
            }
          },
          status: "passed"
        }
      ],
      {
        includeAudit: false,
        includePostgres: false,
        protectedRelease: true
      }
    );

    expect(report.ok).toBe(false);
    expect(report.protectedReleaseGate).toMatchObject({
      releaseApproved: false,
      status: "blocked"
    });
    expect(report.protectedReleaseGate?.blockers).toEqual(
      expect.arrayContaining([
        "npm-audit-profile-required",
        "live-postgres-profile-required",
        "database-promotion-not-approved",
        "signed-artifact-evidence-not-required",
        "signed-artifact-skipped-checks",
        "skipped-check-not-allowed:enterprise-database-promotion-evidence",
        "skipped-check-not-allowed:npm-audit"
      ])
    );
  });

  it("approves protected production release only when live promotion, audit, signed artifacts, current-env evidence, and mobile evidence pass", () => {
    const results = passedProtectedReleaseResults();
    const gate = buildProtectedReleaseGate(results, {
      includeAudit: true,
      includePostgres: true,
      protectedRelease: true
    });
    const report = createReadinessReport(results, {
      includeAudit: true,
      includePostgres: true,
      protectedRelease: true
    });

    expect(gate).toMatchObject({
      blockers: [],
      databasePromotionApproved: true,
      releaseApproved: true,
      signedArtifactEvidenceRequired: true,
      signedArtifactSkippedCount: 0,
      status: "approved"
    });
    expect(report.ok).toBe(true);
    expect(report.protectedReleaseGate?.releaseApproved).toBe(true);
  });
});

describe("enterprise production readiness live environment gate", () => {
  function completeLiveEnvironment(): NodeJS.ProcessEnv {
    return {
      DATABASE_BACKUP_ENCRYPTION_KEY: "secret-ref",
      DATABASE_BACKUP_RETENTION_DAYS: "35",
      DATABASE_BACKUP_URL: "postgres://backup.example/digentra",
      DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES: "60",
      DATABASE_PITR_ENABLED: "true",
      DATABASE_PITR_RPO_MINUTES: "15",
      DATABASE_PITR_RTO_MINUTES: "30",
      DATABASE_RESTORE_DRILL_CADENCE_DAYS: "30",
      DATABASE_RESTORE_ADMIN_URL: "postgres://restore-admin.example/postgres",
      DATABASE_RESTORE_URL: "postgres://restore.example/digentra",
      DATABASE_ROLE_DRILL_URL: "postgres://role-drill.example/digentra",
      DATABASE_URL: "postgres://app.example/digentra",
      DATABASE_WAL_ARCHIVE_ENABLED: "true",
      DB_CONNECTION_TIMEOUT_MS: "5000",
      DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS: "60000",
      DB_IDLE_TIMEOUT_MS: "30000",
      DB_LOCK_TIMEOUT_MS: "5000",
      DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS: "60000",
      DB_MIGRATION_LOCK_TIMEOUT_MS: "5000",
      DB_MIGRATION_STATEMENT_TIMEOUT_MS: "300000",
      DB_POOL_MAX: "20",
      DB_STATEMENT_TIMEOUT_MS: "30000",
      ENTERPRISE_STATE_BACKEND: "postgres",
      MOBILE_STORE_RELEASE_EVIDENCE_PATH: "work/mobile-store-release-evidence.json",
      NODE_ENV: "test",
      REQUIRE_DB_ROLE_DRILL: "true",
      REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
    };
  }

  it("requires mobile store release evidence for live production readiness", () => {
    const env = completeLiveEnvironment();

    delete env.MOBILE_STORE_RELEASE_EVIDENCE_PATH;
    delete env.REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE;

    const result = createEnvironmentCheckResult(env);

    expect(result.status).toBe("failed");
    expect(result.reason).toContain("MOBILE_STORE_RELEASE_EVIDENCE_PATH");
    expect(result.reason).toContain("REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE");
  });

  it("passes when live PostgreSQL and mobile store evidence inputs are present", () => {
    const result = createEnvironmentCheckResult(completeLiveEnvironment());

    expect(result.status).toBe("passed");
    expect(result.reason).toContain("mobile store release evidence");
    expect(result.command).toContain("MOBILE_STORE_RELEASE_EVIDENCE_PATH");
    expect(result.command).toContain("REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE=true");
  });
});
