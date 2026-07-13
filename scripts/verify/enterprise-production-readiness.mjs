import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const reportPath = path.join(rootDir, "work", "enterprise-production-readiness-report.json");
const enterpriseSmokeReportPath = path.join(rootDir, "work", "enterprise-readiness-report.json");
const includeAudit = process.argv.includes("--include-audit");
const includePostgres =
  process.argv.includes("--include-postgres") || process.argv.includes("--postgres-live");
const protectedRelease = process.argv.includes("--protected-release");
const heartbeatIntervalMs = Math.max(
  Number(process.env.ENTERPRISE_READINESS_HEARTBEAT_INTERVAL_MS ?? 60_000),
  5_000
);

const staticRuntimeContractEnv = {
  ENTERPRISE_STATE_BACKEND: "file"
};

const protectedReleaseProductionEnv = {
  APP_ENV: "production",
  DEPLOYMENT_TARGET: "cloudflare-production",
  MOBILE_RELEASE_CHANNEL: "production",
  REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE: "true"
};

const postgresProfileStaticCheckEnv = {
  APP_ENV: "development",
  CLOUDFLARE_ENV: "local",
  DEPLOYMENT_TARGET: "local",
  ENTERPRISE_STATE_BACKEND: "file",
  MOBILE_RELEASE_CHANNEL: "development",
  REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "false",
  REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "false"
};

const baseChecks = [
  {
    command: ["run", "smoke:enterprise"],
    evidenceReport: "enterprise-smoke",
    name: "enterprise-smoke",
    required: true,
    title: "Enterprise smoke gates"
  },
  {
    command: ["run", "typecheck"],
    name: "typecheck",
    required: true,
    title: "TypeScript type safety"
  },
  {
    command: ["run", "lint"],
    name: "lint",
    required: true,
    title: "ESLint code quality"
  },
  {
    command: ["run", "verify:enterprise-sast-sarif"],
    name: "enterprise-sast-sarif",
    required: true,
    title: "Enterprise SAST SARIF generation and code scanning upload evidence"
  },
  {
    command: ["run", "scan:security"],
    name: "enterprise-security-scanner-cli",
    required: true,
    title: "Enterprise security scanner CLI gate for Semgrep, Gitleaks, and OSV"
  },
  {
    command: ["run", "verify:enterprise-signed-artifacts"],
    name: "enterprise-signed-artifacts",
    required: true,
    title: "Enterprise signed deployment artifact evidence and attestation policy"
  },
  {
    command: ["run", "verify:enterprise-api-contract"],
    name: "enterprise-api-contract",
    required: true,
    title: "Enterprise API contract coverage"
  },
  {
    command: ["run", "verify:enterprise-api-lifecycle"],
    name: "enterprise-api-lifecycle",
    required: true,
    title: "Enterprise API graceful shutdown and readiness drain"
  },
  {
    command: ["run", "verify:legacy-express-retirement"],
    name: "legacy-express-retirement",
    required: true,
    title: "Legacy Express production retirement and deletion-progress contract"
  },
  {
    command: ["run", "verify:enterprise-route-auth"],
    name: "enterprise-route-auth",
    required: true,
    title: "Enterprise API authorization coverage"
  },
  {
    command: ["run", "verify:enterprise-web-session-cookie"],
    name: "enterprise-web-session-cookie",
    required: true,
    title: "Enterprise web HttpOnly session cookie boundary"
  },
  {
    command: ["run", "verify:enterprise-http-security-headers"],
    name: "enterprise-http-security-headers",
    required: true,
    title: "Enterprise HTTP security headers and cache policy"
  },
  {
    command: ["run", "verify:enterprise-observability-privacy"],
    name: "enterprise-observability-privacy",
    required: true,
    title: "Enterprise observability privacy and spoofed identity log hygiene"
  },
  {
    command: ["run", "verify:enterprise-observability-evidence"],
    name: "enterprise-observability-evidence",
    required: true,
    title: "Enterprise production observability export, dashboard, alert, SLO, and runbook evidence"
  },
  {
    command: ["run", "smoke:enterprise-route-auth-boundary"],
    name: "enterprise-route-auth-boundary-smoke",
    required: true,
    title: "Enterprise signed-session route authorization boundary smoke"
  },
  {
    command: ["run", "smoke:enterprise-route-matrix"],
    name: "enterprise-route-matrix-http-smoke",
    required: true,
    title: "Enterprise API route matrix HTTP fail-closed smoke"
  },
  {
    command: ["run", "smoke:enterprise-route-validation-matrix"],
    name: "enterprise-route-validation-matrix-smoke",
    required: true,
    title: "Enterprise API mutating route validation matrix smoke"
  },
  {
    command: ["run", "verify:enterprise-route-side-effect-policy"],
    name: "enterprise-route-side-effect-policy",
    required: true,
    title: "Enterprise API mutating route side-effect, idempotency, and outbox classification"
  },
  {
    command: ["run", "verify:enterprise-access-control-ui"],
    name: "enterprise-access-control-ui",
    required: true,
    title: "Access Control UI destructive-action review, recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-frontend-auth-gating"],
    name: "enterprise-frontend-auth-gating",
    required: true,
    title: "Enterprise frontend verified-session route gating"
  },
  {
    command: ["run", "verify:enterprise-roster-management-ui"],
    name: "enterprise-roster-management-ui",
    required: true,
    title: "Roster Management UI recovery, idempotent import, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-security-settings-ui"],
    name: "enterprise-security-settings-ui",
    required: true,
    title: "Security Settings UI recovery, identity controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-assignment-management-ui"],
    name: "enterprise-assignment-management-ui",
    required: true,
    title: "Assignment Management UI recovery, LMS sync, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-data-governance-ui"],
    name: "enterprise-data-governance-ui",
    required: true,
    title: "Data Governance UI recovery, privacy controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-reports-ui"],
    name: "enterprise-reports-ui",
    required: true,
    title: "Enterprise Reports UI recovery, export controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-billing-ui"],
    name: "enterprise-billing-ui",
    required: true,
    title: "Billing UI recovery, plan controls, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-cross-workflow-ui"],
    name: "enterprise-cross-workflow-ui",
    required: true,
    title: "Cross-workflow UI responsive, keyboard, and network recovery sweep"
  },
  {
    command: ["run", "verify:enterprise-role-journey-ui"],
    name: "enterprise-role-journey-ui",
    required: true,
    title: "Role-based enterprise journey E2E coverage"
  },
  {
    command: ["run", "verify:enterprise-session-tenant-operation-ui"],
    name: "enterprise-session-tenant-operation-ui",
    required: true,
    title: "Session, tenant, and long-running operation UI resilience"
  },
  {
    command: ["run", "verify:enterprise-district-launch-ui"],
    name: "enterprise-district-launch-ui",
    required: true,
    title: "District Launch UI pagination, retry recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-compliance-policy-ui"],
    name: "enterprise-compliance-policy-ui",
    required: true,
    title: "Compliance Policy UI remediation queue, retry recovery, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-admin-command-center-ui"],
    name: "enterprise-admin-command-center-ui",
    required: true,
    title: "Admin Command Center recovery, accessibility, and screenshot coverage"
  },
  {
    command: ["run", "verify:enterprise-object-auth"],
    name: "enterprise-object-auth",
    required: true,
    title: "Enterprise object-level authorization coverage"
  },
  {
    command: ["run", "verify:enterprise-webhook-replay"],
    name: "enterprise-webhook-replay",
    required: true,
    title: "Enterprise webhook replay defense"
  },
  {
    command: ["run", "verify:enterprise-integration-allowlist"],
    name: "enterprise-integration-allowlist",
    required: true,
    title: "Enterprise outbound integration allowlist"
  },
  {
    command: ["run", "verify:enterprise-outbox-webhook-signing"],
    name: "enterprise-outbox-webhook-signing",
    required: true,
    title: "Enterprise AI outbox webhook signing"
  },
  {
    command: ["run", "verify:enterprise-distributed-rate-limit"],
    name: "enterprise-distributed-rate-limit",
    required: true,
    title: "Enterprise distributed origin rate limiting"
  },
  {
    command: ["run", "verify:enterprise-ai-provider-resilience"],
    name: "enterprise-ai-provider-resilience",
    required: true,
    title: "Enterprise AI provider timeout, circuit-breaker, and redaction"
  },
  {
    command: ["run", "verify:enterprise-ai-worker"],
    name: "enterprise-ai-worker",
    required: true,
    title: "Enterprise AI worker provider polling and outbox dispatch"
  },
  {
    command: ["run", "verify:enterprise-ai-provider-observability"],
    name: "enterprise-ai-provider-observability",
    required: true,
    title: "Enterprise AI provider SLA, cost anomaly, and model rollback controls"
  },
  {
    command: ["run", "verify:enterprise-ai-eval-failover"],
    name: "enterprise-ai-eval-failover",
    required: true,
    title: "Enterprise AI evaluation regression, provider failover, and incident playbooks"
  },
  {
    command: ["run", "verify:enterprise-ai-ops-evidence-archive"],
    name: "enterprise-ai-ops-evidence-archive",
    required: true,
    title: "Enterprise AI operations evidence archive"
  },
  {
    command: ["run", "verify:enterprise-ai-ops-evidence-access"],
    name: "enterprise-ai-ops-evidence-access",
    required: true,
    title: "Enterprise AI operations evidence access and export filters"
  },
  {
    command: ["run", "verify:enterprise-provider-credential-rotation"],
    name: "enterprise-provider-credential-rotation",
    required: true,
    title: "Enterprise AI provider credential rotation"
  },
  {
    command: ["run", "verify:enterprise-sso-live-evidence"],
    name: "enterprise-sso-live-evidence",
    required: true,
    title: "Enterprise SSO live IdP/JWKS evidence contract"
  },
  {
    command: ["run", "verify:enterprise-session-authority-live-evidence"],
    name: "enterprise-session-authority-live-evidence",
    required: true,
    title: "Enterprise PostgreSQL session authority live evidence contract"
  },
  {
    command: ["run", "verify:enterprise-production-database-parity"],
    name: "enterprise-production-database-parity",
    required: true,
    title: "Enterprise production database managed-PostgreSQL parity contract"
  },
  {
    command: ["run", "verify:enterprise-database-credential-isolation-live-evidence"],
    name: "enterprise-database-credential-isolation-live-evidence",
    required: true,
    title: "Enterprise PostgreSQL database credential isolation live evidence contract"
  },
  {
    command: ["run", "verify:enterprise-live-response-redaction"],
    name: "enterprise-live-response-redaction",
    required: true,
    title: "Enterprise live response redaction evidence contract"
  },
  {
    command: ["run", "verify:enterprise-runtime-e2e-evidence"],
    name: "enterprise-runtime-e2e-evidence",
    required: true,
    title: "Enterprise web and mobile runtime E2E evidence contract"
  },
  {
    command: ["run", "verify:enterprise-idempotency-keys"],
    name: "enterprise-idempotency-keys",
    required: true,
    title: "Enterprise API idempotency keys"
  },
  {
    command: ["run", "verify:enterprise-db"],
    env: {
      ENTERPRISE_STATE_BACKEND: "postgres"
    },
    name: "enterprise-db",
    required: true,
    timeoutMs: Number(
      process.env.ENTERPRISE_DB_READINESS_CHECK_TIMEOUT_MS ??
        process.env.ENTERPRISE_DATABASE_COMPLETION_CHILD_TIMEOUT_MS ??
        20 * 60 * 1000
    ),
    title: "Enterprise database readiness static contract"
  },
  {
    command: ["run", "verify:enterprise-local-postgres-compose"],
    name: "enterprise-local-postgres-compose",
    required: true,
    title: "Enterprise local PostgreSQL compose dev-only boundary"
  },
  {
    command: ["run", "verify:enterprise-security-baseline"],
    name: "enterprise-security-baseline",
    required: true,
    title: "Enterprise security baseline and delivery ledger"
  },
  {
    command: ["run", "verify:enterprise-continuity-ledger"],
    name: "enterprise-continuity-ledger",
    required: true,
    title: "Enterprise continuity ledger and cold-context resume protocol"
  },
  {
    command: ["run", "verify:enterprise-secops-provenance"],
    name: "enterprise-secops-provenance",
    required: true,
    title: "Enterprise SecOps provenance, secret hygiene, SBOM, and release artifact evidence"
  },
  {
    command: ["run", "verify:enterprise-tabletop-incident-drill"],
    name: "enterprise-tabletop-incident-drill",
    required: true,
    title: "Enterprise tabletop incident drill and operational evidence"
  },
  {
    command: ["run", "verify:enterprise-production-runbooks"],
    name: "enterprise-production-runbooks",
    required: true,
    title: "Enterprise production deploy, rollback, restore, incident, secret rotation, AI outage, and tenant isolation runbooks"
  },
  {
    command: ["run", "verify:enterprise-production-config"],
    env: staticRuntimeContractEnv,
    name: "enterprise-production-config",
    required: true,
    title: "Enterprise production configuration contract"
  },
  {
    command: ["run", "smoke:cloudflare-edge-preview"],
    name: "cloudflare-edge-preview-smoke",
    required: true,
    title: "Cloudflare Worker edge preview smoke"
  },
  {
    command: ["run", "smoke:cloudflare-api-worker-preview"],
    name: "cloudflare-api-worker-preview-smoke",
    required: true,
    title: "Cloudflare API Worker preview smoke"
  },
  {
    command: ["run", "smoke:cloudflare-api-worker-http-harness"],
    name: "cloudflare-api-worker-http-harness-smoke",
    required: true,
    title: "Cloudflare API Worker HTTP harness smoke"
  },
  {
    command: ["run", "test:e2e:enterprise-worker-runtime"],
    name: "enterprise-worker-runtime-browser-e2e",
    required: true,
    title: "Enterprise browser E2E against Cloudflare API Worker runtime"
  },
  {
    command: ["run", "verify:cloudflare-api-worker"],
    name: "cloudflare-api-worker",
    required: true,
    title: "Cloudflare API Worker Hyperdrive and Hono contract"
  },
  {
    command: ["run", "verify:cloudflare-api-worker-domain-ownership:analyze"],
    name: "cloudflare-api-worker-domain-ownership",
    required: true,
    title: "Cloudflare API Worker route, runtime, domain, database, test, and verifier ownership contract"
  },
  {
    command: ["run", "verify:cloudflare-deployment"],
    name: "cloudflare-deployment",
    required: true,
    title: "Cloudflare edge deployment contract"
  },
  {
    command: ["run", "verify:cloudflare-protected-deployment"],
    name: "cloudflare-protected-deployment",
    required: true,
    title: "Cloudflare protected production deployment evidence"
  },
  {
    command: ["run", "verify:cloudflare-live-edge-evidence"],
    name: "cloudflare-live-edge-evidence",
    required: true,
    title: "Cloudflare live edge DNS, TLS, WAF, and Worker evidence contract"
  },
  {
    command: ["run", "verify:cloudflare-remote-resources"],
    name: "cloudflare-remote-resources",
    required: true,
    title: "Cloudflare remote Worker, Queue, DLQ, and Hyperdrive inventory contract"
  },
  {
    command: ["run", "verify:mobile-release"],
    name: "mobile-release",
    required: true,
    title: "Expo mobile release contract"
  }
];

const ssoLiveEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-sso-live-evidence:env"],
  name: "enterprise-sso-live-evidence-env",
  required: true,
  title: "Enterprise SSO current-environment IdP/JWKS evidence"
};

const sessionAuthorityLiveEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-session-authority-live-evidence:env"],
  name: "enterprise-session-authority-live-evidence-env",
  required: true,
  title: "Enterprise current-environment PostgreSQL session authority evidence"
};

const databaseCredentialIsolationEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-database-credential-isolation-live-evidence:env"],
  name: "enterprise-database-credential-isolation-live-evidence-env",
  required: true,
  title: "Enterprise current-environment PostgreSQL database credential isolation evidence"
};

const backupKeyCustodyEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-backup-key-custody:env"],
  name: "enterprise-backup-key-custody-evidence-env",
  required: true,
  title: "Enterprise current-environment backup key custody, rotation, and recovery evidence"
};

const authKeyCustodyEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-auth-key-custody:env"],
  name: "enterprise-auth-key-custody-evidence-env",
  required: true,
  title: "Enterprise current-environment Clerk JWT and auth secret custody evidence"
};

const kmsKeyringLiveEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-kms-keyring-live-evidence:env"],
  name: "enterprise-kms-keyring-live-evidence-env",
  required: true,
  title: "Enterprise current-environment KMS keyring live provider evidence"
};

const liveResponseRedactionEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-live-response-redaction:env"],
  name: "enterprise-live-response-redaction-env",
  required: true,
  title: "Enterprise current-environment live response redaction evidence"
};

const observabilityEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-observability-evidence:env"],
  name: "enterprise-observability-evidence-env",
  required: true,
  title: "Enterprise current-environment production observability evidence"
};

const cloudflareLiveEdgeEvidenceEnvCheck = {
  command: ["run", "verify:cloudflare-live-edge-evidence:env"],
  name: "cloudflare-live-edge-evidence-env",
  required: true,
  title: "Cloudflare current-environment live edge evidence"
};

const cloudflareRemoteResourcesEnvCheck = {
  command: ["run", "verify:cloudflare-remote-resources:env"],
  name: "cloudflare-remote-resources-env",
  required: true,
  title: "Cloudflare current-environment Worker, Queue, DLQ, and Hyperdrive inventory evidence"
};

const runtimeE2eEvidenceEnvCheck = {
  command: ["run", "verify:enterprise-runtime-e2e-evidence:env"],
  name: "enterprise-runtime-e2e-evidence-env",
  required: true,
  title: "Enterprise current-environment web and mobile runtime E2E evidence"
};

const frontendAuthGatingEnvCheck = {
  command: ["run", "verify:enterprise-frontend-auth-gating:env"],
  name: "enterprise-frontend-auth-gating-env",
  required: true,
  title: "Enterprise current-environment frontend auth gate and Clerk public config"
};

const productionConfigCurrentEnvCheck = {
  command: ["run", "verify:enterprise-production-config:env"],
  name: "enterprise-production-config-env",
  required: true,
  title: "Enterprise current-environment production secret and runtime config"
};

const promotionEvidenceCheck = {
  command: ["run", "verify:enterprise-database-promotion-evidence"],
  name: "enterprise-database-promotion-evidence",
  required: true,
  title: "Enterprise database promotion evidence packet"
};

const auditCheck = {
  command: ["run", "audit"],
  name: "npm-audit",
  required: true,
  title: "Dependency vulnerability audit"
};

const protectedReleaseCheckEnvByName = new Map([
  [
    "enterprise-signed-artifacts",
    {
      REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true"
    }
  ],
  [
    "enterprise-production-config-env",
    {
      REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE: "true",
      REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_FRONTEND_AUTH_GATING_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE: "true",
      REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS: "true",
      REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "true",
      REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-sso-live-evidence-env",
    {
      REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-session-authority-live-evidence-env",
    {
      REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE: "true",
      REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true"
    }
  ],
  [
    "enterprise-database-credential-isolation-live-evidence-env",
    {
      REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-backup-key-custody-evidence-env",
    {
      REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-kms-keyring-live-evidence-env",
    {
      REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-live-response-redaction-env",
    {
      REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE: "true"
    }
  ],
  [
    "cloudflare-live-edge-evidence-env",
    {
      REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-observability-evidence-env",
    {
      REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-runtime-e2e-evidence-env",
    {
      REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE: "true"
    }
  ],
  [
    "mobile-release",
    {
      REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE: "true"
    }
  ],
  [
    "enterprise-route-side-effect-policy",
    {
      ENTERPRISE_ROUTE_SIDE_EFFECT_POLICY_STRICT: "true"
    }
  ]
]);

const protectedReleaseProductionEnvCheckNames = new Set([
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
  "enterprise-frontend-auth-gating-env",
  "mobile-release"
]);

const postgresCheckEnv = {
  ENTERPRISE_STATE_BACKEND: "postgres"
};

const postgresChecks = [
  {
    command: ["run", "db:verify:live"],
    env: postgresCheckEnv,
    name: "enterprise-db-live",
    required: true,
    title: "Live PostgreSQL migration, restore, and import readiness"
  },
  {
    command: ["run", "db:restore-drill", "--", "--require-encrypted-backup"],
    env: postgresCheckEnv,
    name: "enterprise-db-logical-restore-drill",
    required: true,
    title: "PostgreSQL logical backup restore drill"
  },
  {
    command: ["run", "db:archive-ops-evidence"],
    env: postgresCheckEnv,
    name: "enterprise-db-operations-evidence-archive",
    required: true,
    title: "PostgreSQL database operations evidence archive"
  },
  {
    command: ["run", "db:archive-ai-ops-evidence"],
    env: postgresCheckEnv,
    name: "enterprise-ai-ops-evidence-archive-postgres",
    required: true,
    title: "PostgreSQL AI operations evidence archive"
  },
  {
    command: ["run", "smoke:enterprise-ai-provider-governance"],
    env: postgresCheckEnv,
    name: "enterprise-ai-provider-governance-postgres-smoke",
    required: true,
    title: "PostgreSQL AI provider governance smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-ledger"],
    env: postgresCheckEnv,
    name: "enterprise-ai-ledger-postgres-smoke",
    required: true,
    title: "PostgreSQL AI job ledger smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-policy-preflight"],
    env: postgresCheckEnv,
    name: "enterprise-ai-policy-preflight-postgres-smoke",
    required: true,
    title: "PostgreSQL AI policy preflight smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-media-storage"],
    env: postgresCheckEnv,
    name: "enterprise-ai-media-storage-postgres-smoke",
    required: true,
    title: "PostgreSQL AI media storage lifecycle smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-outbox-dispatcher"],
    env: postgresCheckEnv,
    name: "enterprise-ai-outbox-dispatcher-postgres-smoke",
    required: true,
    title: "PostgreSQL AI outbox dispatcher smoke"
  },
  {
    command: ["run", "smoke:enterprise-ai-operations-console"],
    env: postgresCheckEnv,
    name: "enterprise-ai-operations-postgres-smoke",
    required: true,
    title: "PostgreSQL AI operations console smoke"
  },
  {
    command: ["run", "test:e2e:enterprise-ui:postgres"],
    env: postgresCheckEnv,
    name: "enterprise-ui-postgres-e2e",
    required: true,
    title: "PostgreSQL enterprise web UI E2E smoke"
  }
];

const requiredDatabasePromotionCheckNames = [
  "postgres-live-env",
  "enterprise-db-live",
  "enterprise-db-logical-restore-drill",
  "enterprise-db-operations-evidence-archive",
  "enterprise-ai-ops-evidence-archive-postgres",
  "enterprise-ui-postgres-e2e"
];

const protectedReleaseRequiredCheckNames = [
  ...requiredDatabasePromotionCheckNames,
  "enterprise-database-promotion-evidence",
  "npm-audit",
  "enterprise-signed-artifacts",
  "legacy-express-retirement",
  "enterprise-route-side-effect-policy",
  "enterprise-ai-worker",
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
  "enterprise-frontend-auth-gating-env",
  "mobile-release"
];

const requiredDatabasePromotionEvidenceCheckNames = [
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

function excerpt(value, limit = 4_000) {
  if (!value) {
    return "";
  }

  return value.length > limit ? value.slice(-limit) : value;
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

export function shouldRequireSsoLiveEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireSessionAuthorityLiveEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireDatabaseCredentialIsolationEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireLiveResponseRedactionEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireObservabilityEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function shouldRequireCloudflareLiveEdgeEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    ) ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production"
  );
}

export function shouldRequireCloudflareRemoteResourcesEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    ) ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production"
  );
}

export function shouldRequireRuntimeE2eEvidenceEnvCheck(env = process.env) {
  return (
    envFlagEnabled(env.REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function shouldRequireFrontendAuthGatingEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_FRONTEND_AUTH_GATING_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    ) ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function shouldRequireBackupKeyCustodyEvidenceEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireAuthKeyCustodyEvidenceEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireKmsKeyringLiveEvidenceEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    )
  );
}

export function shouldRequireProductionConfigCurrentEnvCheck(env = process.env, options = {}) {
  return (
    options.protectedRelease === true ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS) ||
    envFlagEnabled(env.REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE) ||
    envFlagEnabled(env.REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    ["production", "cloudflare-production"].includes(
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() ?? ""
    ) ||
    env.MOBILE_RELEASE_CHANNEL?.trim().toLowerCase() === "production"
  );
}

export function buildProductionReadinessChecks(env = process.env, options = {}) {
  const readinessEnv =
    options.protectedRelease === true
      ? {
          ...env,
          ...protectedReleaseProductionEnv
        }
      : env;

  return [
    ...baseChecks,
    ...(shouldRequireProductionConfigCurrentEnvCheck(readinessEnv, options)
      ? [productionConfigCurrentEnvCheck]
      : []),
    ...(shouldRequireSsoLiveEvidenceEnvCheck(readinessEnv) ? [ssoLiveEvidenceEnvCheck] : []),
    ...(shouldRequireSessionAuthorityLiveEvidenceEnvCheck(readinessEnv)
      ? [sessionAuthorityLiveEvidenceEnvCheck]
      : []),
    ...(shouldRequireDatabaseCredentialIsolationEvidenceEnvCheck(readinessEnv)
      ? [databaseCredentialIsolationEvidenceEnvCheck]
      : []),
    ...(shouldRequireBackupKeyCustodyEvidenceEnvCheck(readinessEnv, options)
      ? [backupKeyCustodyEvidenceEnvCheck]
      : []),
    ...(shouldRequireAuthKeyCustodyEvidenceEnvCheck(readinessEnv, options)
      ? [authKeyCustodyEvidenceEnvCheck]
      : []),
    ...(shouldRequireKmsKeyringLiveEvidenceEnvCheck(readinessEnv, options)
      ? [kmsKeyringLiveEvidenceEnvCheck]
      : []),
    ...(shouldRequireLiveResponseRedactionEvidenceEnvCheck(readinessEnv)
      ? [liveResponseRedactionEvidenceEnvCheck]
      : []),
    ...(shouldRequireObservabilityEvidenceEnvCheck(readinessEnv)
      ? [observabilityEvidenceEnvCheck]
      : []),
    ...(shouldRequireCloudflareLiveEdgeEvidenceEnvCheck(readinessEnv)
      ? [cloudflareLiveEdgeEvidenceEnvCheck]
      : []),
    ...(shouldRequireCloudflareRemoteResourcesEnvCheck(readinessEnv, options)
      ? [cloudflareRemoteResourcesEnvCheck]
      : []),
    ...(shouldRequireRuntimeE2eEvidenceEnvCheck(readinessEnv)
      ? [runtimeE2eEvidenceEnvCheck]
      : []),
    ...(shouldRequireFrontendAuthGatingEnvCheck(readinessEnv, options)
      ? [frontendAuthGatingEnvCheck]
      : [])
  ];
}

function promotionEvidenceCheckItems(result) {
  if (Array.isArray(result?.parsedResult?.checks)) {
    return result.parsedResult.checks;
  }

  if (Array.isArray(result?.parsedResult?.results)) {
    return result.parsedResult.results;
  }

  return [];
}

export function buildPromotionEvidenceSemanticGate(result) {
  if (!result) {
    return {
      failedChecks: [],
      missingChecks: requiredDatabasePromotionEvidenceCheckNames,
      status: "not-run"
    };
  }

  if (result.status !== "passed") {
    return {
      childStatus: result.status,
      failedChecks: [],
      missingChecks: requiredDatabasePromotionEvidenceCheckNames,
      status: "child-check-not-passed"
    };
  }

  if (!result.parsedResult || typeof result.parsedResult !== "object") {
    return {
      failedChecks: [],
      missingChecks: requiredDatabasePromotionEvidenceCheckNames,
      status: "missing-parsed-result"
    };
  }

  const checks = promotionEvidenceCheckItems(result);
  const checkStatusByName = new Map(
    checks
      .filter((check) => typeof check?.name === "string" && check.name.trim())
      .map((check) => [check.name, check.status])
  );
  const missingChecks = requiredDatabasePromotionEvidenceCheckNames.filter(
    (name) => !checkStatusByName.has(name)
  );
  const failedChecks = requiredDatabasePromotionEvidenceCheckNames
    .filter((name) => checkStatusByName.has(name) && checkStatusByName.get(name) !== "passed")
    .map((name) => ({
      name,
      status: checkStatusByName.get(name)
    }));
  const reportPath =
    typeof result.parsedResult.reportPath === "string" ? result.parsedResult.reportPath : "";
  const normalizedReportPath = reportPath.replace(/\\/gu, "/");
  const reportPathValid = normalizedReportPath.endsWith(
    "work/enterprise-database-promotion-evidence-report.json"
  );

  if (result.parsedResult.ok !== true) {
    return {
      failedChecks,
      missingChecks,
      reportOk: result.parsedResult.ok,
      reportPath,
      reportPathValid,
      status: "report-not-ok"
    };
  }

  if (!reportPathValid) {
    return {
      failedChecks,
      missingChecks,
      reportPath,
      reportPathValid,
      status: "invalid-report-path"
    };
  }

  if (missingChecks.length) {
    return {
      failedChecks,
      missingChecks,
      reportPath,
      reportPathValid,
      status: "missing-required-evidence-checks"
    };
  }

  if (failedChecks.length) {
    return {
      failedChecks,
      missingChecks,
      reportPath,
      reportPathValid,
      status: "failed-required-evidence-checks"
    };
  }

  return {
    failedChecks,
    missingChecks,
    reportPath,
    reportPathValid,
    status: "valid"
  };
}

function extractLastJsonObject(output) {
  const starts = [];

  for (let index = output.indexOf("{"); index !== -1; index = output.indexOf("{", index + 1)) {
    starts.push(index);
  }

  for (const start of starts.reverse()) {
    try {
      return JSON.parse(output.slice(start).trim());
    } catch {
      // Keep scanning backward; npm banners and command output may contain braces.
    }
  }

  return undefined;
}

function emitProgress(event, details = {}) {
  console.log(
    JSON.stringify({
      ...details,
      event,
      generatedAt: new Date().toISOString()
    })
  );
}

function beginCheckGroup(check) {
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log(`::group::enterprise-readiness:${check.name}`);
  }

  emitProgress("enterprise-readiness-check-start", {
    command:
      check.evidenceReport === "enterprise-smoke"
        ? "evidence"
        : [npmCommand, ...check.command].join(" "),
    name: check.name,
    required: check.required,
    title: check.title
  });
}

function endCheckGroup() {
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log("::endgroup::");
  }
}

async function runCheckWithProgress(check) {
  beginCheckGroup(check);

  try {
    const result = await runCheck(check);
    emitProgress("enterprise-readiness-check-result", {
      durationMs: result.durationMs,
      exitCode: result.exitCode,
      name: result.name,
      signal: result.signal,
      status: result.status
    });
    return result;
  } finally {
    endCheckGroup();
  }
}

async function runEnterpriseSmokeEvidenceCheck(check) {
  const startedAt = Date.now();

  try {
    const report = JSON.parse(await fs.readFile(enterpriseSmokeReportPath, "utf8"));
    const generatedAtMs = Date.parse(report.generatedAt ?? "");
    const maxAgeMinutes = Math.max(
      Number(process.env.ENTERPRISE_SMOKE_REPORT_MAX_AGE_MINUTES ?? 15),
      1
    );
    const ageMs = Number.isFinite(generatedAtMs) ? Date.now() - generatedAtMs : Infinity;
    const gates = Array.isArray(report.gates) ? report.gates : [];
    const failedGates = gates.filter((gate) => gate.status !== "passed");
    const passed =
      report.ok === true &&
      gates.length >= 45 &&
      failedGates.length === 0 &&
      Number.isFinite(generatedAtMs) &&
      ageMs >= 0 &&
      ageMs <= maxAgeMinutes * 60_000;

    return {
      command: "evidence:work/enterprise-readiness-report.json",
      durationMs: Date.now() - startedAt,
      exitCode: passed ? 0 : 1,
      name: check.name,
      parsedResult: {
        ok: report.ok,
        reportPath: report.reportPath,
        checks: gates.map((gate) => ({
          durationMs: gate.durationMs,
          name: gate.name,
          script: gate.script,
          status: gate.status
        }))
      },
      required: check.required,
      reason: passed
        ? `Fresh enterprise smoke evidence is ${Math.round(ageMs / 1000)} seconds old.`
        : `Run npm run smoke:enterprise before production readiness; evidence must be ok, include at least 45 gates, have zero failed gates, and be no older than ${maxAgeMinutes} minutes.`,
      signal: null,
      status: passed ? "passed" : "failed",
      stderrExcerpt: failedGates
        .map((gate) => gate.stderrExcerpt)
        .filter(Boolean)
        .join("\n\n"),
      stdoutExcerpt: "",
      title: check.title
    };
  } catch (error) {
    return {
      command: "evidence:work/enterprise-readiness-report.json",
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      exitCode: 1,
      name: check.name,
      required: check.required,
      signal: null,
      status: "failed",
      stderrExcerpt: error instanceof Error ? (error.stack ?? error.message) : String(error),
      stdoutExcerpt: "",
      title: check.title
    };
  }
}

function runCheck(check) {
  if (check.evidenceReport === "enterprise-smoke") {
    return runEnterpriseSmokeEvidenceCheck(check);
  }

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const timeoutMs = Number(
      check.timeoutMs ?? process.env.ENTERPRISE_READINESS_CHECK_TIMEOUT_MS ?? 20 * 60 * 1000
    );
    const checkEnv =
      includePostgres &&
      check.env !== postgresCheckEnv &&
      check.name !== promotionEvidenceCheck.name
        ? {
            ...postgresProfileStaticCheckEnv,
            ...(check.env ?? {})
          }
        : (check.env ?? {});
    const protectedReleaseEnv =
      protectedRelease && protectedReleaseProductionEnvCheckNames.has(check.name)
      ? {
          ...protectedReleaseProductionEnv,
          ...(protectedReleaseCheckEnvByName.get(check.name) ?? {})
        }
      : protectedRelease
        ? (protectedReleaseCheckEnvByName.get(check.name) ?? {})
        : {};
    const child = spawn(npmCommand, check.command, {
      cwd: rootDir,
      detached: process.platform !== "win32",
      env: {
        ...process.env,
        ...checkEnv,
        ...protectedReleaseEnv,
        FORCE_COLOR: "0"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let spawnError;
    let timedOut = false;
    const heartbeat = setInterval(() => {
      emitProgress("enterprise-readiness-check-heartbeat", {
        elapsedMs: Date.now() - startedAt,
        name: check.name,
        timeoutMs
      });
    }, heartbeatIntervalMs);
    heartbeat.unref?.();

    const signalChild = (signal) => {
      if (process.platform !== "win32" && Number.isInteger(child.pid)) {
        try {
          process.kill(-child.pid, signal);
          return;
        } catch (error) {
          if (error?.code !== "ESRCH") {
            child.kill(signal);
          }
          return;
        }
      }

      child.kill(signal);
    };

    const timeout = setTimeout(() => {
      timedOut = true;
      signalChild("SIGTERM");
      setTimeout(() => {
        if (child.exitCode === null) {
          signalChild("SIGKILL");
        }
      }, 2_000).unref();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      spawnError = error;
    });

    child.on("close", (code, signal) => {
      clearTimeout(timeout);
      clearInterval(heartbeat);
      const passed = code === 0 && !spawnError && !timedOut;

      resolve({
        command: [npmCommand, ...check.command].join(" "),
        durationMs: Date.now() - startedAt,
        ...(Object.keys(checkEnv).length ? { envKeys: Object.keys(checkEnv).sort() } : {}),
        exitCode: code,
        name: check.name,
        parsedResult: extractLastJsonObject(stdout),
        required: check.required,
        signal,
        status: passed ? "passed" : "failed",
        stderrExcerpt: excerpt(stderr),
        stdoutExcerpt: excerpt(stdout),
        title: check.title,
        ...(timedOut ? { error: `Readiness check timed out after ${timeoutMs}ms.` } : {}),
        ...(spawnError ? { error: spawnError.message } : {})
      });
    });
  });
}

export function createEnvironmentCheckResult(env = process.env) {
  const hasDatabaseUrl = Boolean(env.DATABASE_URL?.trim());
  const hasBackupUrl = Boolean(env.DATABASE_BACKUP_URL?.trim());
  const hasBackupEncryptionKey = Boolean(env.DATABASE_BACKUP_ENCRYPTION_KEY?.trim());
  const hasBackupRetentionDays = Boolean(env.DATABASE_BACKUP_RETENTION_DAYS?.trim());
  const hasEnterpriseStateBackend =
    env.ENTERPRISE_STATE_BACKEND?.trim().toLowerCase() === "postgres";
  const hasOperationsEvidenceMaxAgeMinutes = Boolean(
    env.DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES?.trim()
  );
  const hasPitrEnabled = ["1", "true", "yes", "enabled", "require", "required"].includes(
    env.DATABASE_PITR_ENABLED?.trim().toLowerCase() ?? ""
  );
  const hasWalArchiveEnabled = ["1", "true", "yes", "enabled", "require", "required"].includes(
    env.DATABASE_WAL_ARCHIVE_ENABLED?.trim().toLowerCase() ?? ""
  );
  const hasPitrRpoMinutes = Boolean(env.DATABASE_PITR_RPO_MINUTES?.trim());
  const hasPitrRtoMinutes = Boolean(env.DATABASE_PITR_RTO_MINUTES?.trim());
  const hasRestoreAdminUrl = Boolean(env.DATABASE_RESTORE_ADMIN_URL?.trim());
  const hasRestoreUrl = Boolean(env.DATABASE_RESTORE_URL?.trim());
  const hasRestoreDrillCadenceDays = Boolean(
    env.DATABASE_RESTORE_DRILL_CADENCE_DAYS?.trim()
  );
  const hasDbConnectionTimeout = Boolean(env.DB_CONNECTION_TIMEOUT_MS?.trim());
  const hasDbIdleTimeout = Boolean(env.DB_IDLE_TIMEOUT_MS?.trim());
  const hasDbStatementTimeout = Boolean(env.DB_STATEMENT_TIMEOUT_MS?.trim());
  const hasDbLockTimeout = Boolean(env.DB_LOCK_TIMEOUT_MS?.trim());
  const hasDbIdleInTransactionTimeout = Boolean(
    env.DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?.trim()
  );
  const hasDbMigrationStatementTimeout = Boolean(
    env.DB_MIGRATION_STATEMENT_TIMEOUT_MS?.trim()
  );
  const hasDbMigrationLockTimeout = Boolean(env.DB_MIGRATION_LOCK_TIMEOUT_MS?.trim());
  const hasDbMigrationIdleInTransactionTimeout = Boolean(
    env.DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS?.trim()
  );
  const hasDbPoolMax = Boolean(env.DB_POOL_MAX?.trim());
  const hasRoleDrillUrl = Boolean(env.DATABASE_ROLE_DRILL_URL?.trim());
  const requiresRoleDrill = ["1", "true", "yes", "require", "required"].includes(
    env.REQUIRE_DB_ROLE_DRILL?.trim().toLowerCase() ?? ""
  );
  const hasMobileStoreReleaseEvidencePath = Boolean(
    env.MOBILE_STORE_RELEASE_EVIDENCE_PATH?.trim()
  );
  const requiresMobileStoreReleaseEvidence = [
    "1",
    "true",
    "yes",
    "require",
    "required"
  ].includes(env.REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE?.trim().toLowerCase() ?? "");
  const missing = [
    hasDatabaseUrl ? undefined : "DATABASE_URL",
    hasBackupUrl ? undefined : "DATABASE_BACKUP_URL",
    hasBackupEncryptionKey ? undefined : "DATABASE_BACKUP_ENCRYPTION_KEY",
    hasPitrEnabled ? undefined : "DATABASE_PITR_ENABLED",
    hasWalArchiveEnabled ? undefined : "DATABASE_WAL_ARCHIVE_ENABLED",
    hasPitrRpoMinutes ? undefined : "DATABASE_PITR_RPO_MINUTES",
    hasPitrRtoMinutes ? undefined : "DATABASE_PITR_RTO_MINUTES",
    hasBackupRetentionDays ? undefined : "DATABASE_BACKUP_RETENTION_DAYS",
    hasOperationsEvidenceMaxAgeMinutes
      ? undefined
      : "DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES",
    hasRestoreUrl ? undefined : "DATABASE_RESTORE_URL",
    hasRestoreAdminUrl ? undefined : "DATABASE_RESTORE_ADMIN_URL",
    hasRestoreDrillCadenceDays ? undefined : "DATABASE_RESTORE_DRILL_CADENCE_DAYS",
    hasRoleDrillUrl ? undefined : "DATABASE_ROLE_DRILL_URL",
    hasDbConnectionTimeout ? undefined : "DB_CONNECTION_TIMEOUT_MS",
    hasDbIdleTimeout ? undefined : "DB_IDLE_TIMEOUT_MS",
    hasDbStatementTimeout ? undefined : "DB_STATEMENT_TIMEOUT_MS",
    hasDbLockTimeout ? undefined : "DB_LOCK_TIMEOUT_MS",
    hasDbIdleInTransactionTimeout ? undefined : "DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    hasDbMigrationStatementTimeout ? undefined : "DB_MIGRATION_STATEMENT_TIMEOUT_MS",
    hasDbMigrationLockTimeout ? undefined : "DB_MIGRATION_LOCK_TIMEOUT_MS",
    hasDbMigrationIdleInTransactionTimeout
      ? undefined
      : "DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS",
    hasDbPoolMax ? undefined : "DB_POOL_MAX",
    hasEnterpriseStateBackend ? undefined : "ENTERPRISE_STATE_BACKEND=postgres",
    hasMobileStoreReleaseEvidencePath ? undefined : "MOBILE_STORE_RELEASE_EVIDENCE_PATH",
    requiresRoleDrill ? undefined : "REQUIRE_DB_ROLE_DRILL",
    requiresMobileStoreReleaseEvidence ? undefined : "REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE"
  ].filter(Boolean);

  return {
    command: "APP_ENV=production MOBILE_RELEASE_CHANNEL=production ENTERPRISE_STATE_BACKEND=postgres DATABASE_URL=<set> DATABASE_BACKUP_URL=<set> DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DATABASE_RESTORE_URL=<set> DATABASE_RESTORE_ADMIN_URL=<set> DATABASE_ROLE_DRILL_URL=<set> MOBILE_STORE_RELEASE_EVIDENCE_PATH=work/mobile-store-release-evidence.json DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 REQUIRE_DB_ROLE_DRILL=true REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE=true npm run verify:enterprise:postgres",
    durationMs: 0,
    name: "postgres-live-env",
    reason: missing.length
      ? `${missing.join(", ")} required for live PostgreSQL readiness checks.`
      : "PostgreSQL authority backend, runtime, timeout policy, PITR/WAL policy, encrypted backup, restore, restore-admin, role-drill URLs, and mobile store release evidence are configured for live readiness checks.",
    required: true,
    status: missing.length === 0 ? "passed" : "failed",
    title: "PostgreSQL live readiness environment"
  };
}

function createSkippedPostgresCheckResult(check) {
  return {
    command: [npmCommand, ...check.command].join(" "),
    durationMs: 0,
    name: check.name,
    reason: "Skipped because PostgreSQL live readiness environment variables are missing.",
    required: false,
    status: "skipped",
    title: check.title
  };
}

export function buildDatabasePromotionEligibility(results, options = {}) {
  const postgresProfile = Boolean(options.includePostgres);
  const resultByName = new Map(results.map((result) => [result.name, result]));
  const missingChecks = postgresProfile
    ? requiredDatabasePromotionCheckNames.filter(
        (name) => resultByName.get(name)?.status !== "passed"
      )
    : requiredDatabasePromotionCheckNames;
  const promotionEvidenceResult = resultByName.get(promotionEvidenceCheck.name);
  const promotionEvidenceGate = buildPromotionEvidenceSemanticGate(promotionEvidenceResult);
  const promotionEvidencePassed = promotionEvidenceGate.status === "valid";
  const livePostgresPrerequisitesPassed = postgresProfile && missingChecks.length === 0;
  const blockers = [];

  if (!postgresProfile) {
    blockers.push("live-postgres-profile-required");
  }

  for (const name of missingChecks) {
    blockers.push(`required-check-not-passed:${name}`);
  }

  if (!promotionEvidencePassed) {
    blockers.push(
      promotionEvidenceResult
        ? promotionEvidenceResult.status === "passed"
          ? `promotion-evidence-semantic-${promotionEvidenceGate.status}`
          : `promotion-evidence-${promotionEvidenceResult.status}`
        : "promotion-evidence-not-run"
    );
  }

  const status = livePostgresPrerequisitesPassed && promotionEvidencePassed
    ? "approved"
    : livePostgresPrerequisitesPassed && !promotionEvidenceResult
      ? "evidence-pending"
      : "not-eligible";

  return {
    blockers,
    databasePromotionApproved: status === "approved",
    livePostgresPrerequisitesPassed,
    missingChecks,
    profile: postgresProfile ? "postgres-live" : "file-backed-local",
    promotionEvidenceGate,
    promotionEvidencePassed,
    requiredChecks: requiredDatabasePromotionCheckNames,
    status
  };
}

export function buildProtectedReleaseGate(results, options = {}) {
  const resultByName = new Map(results.map((result) => [result.name, result]));
  const requiredMissingOrFailed = protectedReleaseRequiredCheckNames
    .map((name) => ({
      name,
      status: resultByName.get(name)?.status ?? "missing"
    }))
    .filter((check) => check.status !== "passed");
  const skippedChecks = results
    .filter((result) => result.status === "skipped")
    .map((result) => result.name)
    .sort();
  const databasePromotionEligibility = buildDatabasePromotionEligibility(results, {
    includePostgres: options.includePostgres
  });
  const signedArtifactResult = resultByName.get("enterprise-signed-artifacts");
  const signedArtifactEvidenceRequired =
    signedArtifactResult?.parsedResult?.signedArtifactEvidenceRequired === true;
  const signedArtifactSkippedCount =
    signedArtifactResult?.parsedResult?.summary?.skipped ??
    signedArtifactResult?.parsedResult?.checks?.filter?.((check) => check.status === "skipped")
      ?.length ??
    0;
  const blockers = [];

  if (options.protectedRelease !== true) {
    blockers.push("protected-release-profile-required");
  }

  if (options.includeAudit !== true) {
    blockers.push("npm-audit-profile-required");
  }

  if (options.includePostgres !== true) {
    blockers.push("live-postgres-profile-required");
  }

  if (!databasePromotionEligibility.databasePromotionApproved) {
    blockers.push("database-promotion-not-approved");
  }

  for (const check of requiredMissingOrFailed) {
    blockers.push(`required-check-not-passed:${check.name}:${check.status}`);
  }

  for (const name of skippedChecks) {
    blockers.push(`skipped-check-not-allowed:${name}`);
  }

  if (!signedArtifactEvidenceRequired) {
    blockers.push("signed-artifact-evidence-not-required");
  }

  if (signedArtifactSkippedCount > 0) {
    blockers.push("signed-artifact-skipped-checks");
  }

  return {
    blockers,
    databasePromotionApproved: databasePromotionEligibility.databasePromotionApproved,
    releaseApproved: blockers.length === 0,
    requiredChecks: protectedReleaseRequiredCheckNames,
    signedArtifactEvidenceRequired,
    signedArtifactSkippedCount,
    skippedChecks,
    status: blockers.length === 0 ? "approved" : "blocked"
  };
}

export function createReadinessReport(
  results,
  {
    includeAudit: reportIncludeAudit = includeAudit,
    includePostgres: reportIncludePostgres = includePostgres,
    protectedRelease: reportProtectedRelease = protectedRelease
  } = {}
) {
  const failedRequired = results.filter(
    (result) => result.required && result.status !== "passed"
  );
  const databasePromotionEligibility = buildDatabasePromotionEligibility(results, {
    includePostgres: reportIncludePostgres
  });
  const protectedReleaseGate = reportProtectedRelease
    ? buildProtectedReleaseGate(results, {
        includeAudit: reportIncludeAudit,
        includePostgres: reportIncludePostgres,
        protectedRelease: reportProtectedRelease
      })
    : undefined;
  const protectedReleaseBlocked = Boolean(
    protectedReleaseGate && protectedReleaseGate.status !== "approved"
  );

  return {
    databasePromotionEligibility,
    generatedAt: new Date().toISOString(),
    includeAudit: reportIncludeAudit,
    includePostgres: reportIncludePostgres,
    ok: failedRequired.length === 0 && !protectedReleaseBlocked,
    protectedRelease: reportProtectedRelease,
    ...(protectedReleaseGate ? { protectedReleaseGate } : {}),
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-production-readiness.mjs"
    }),
    reportPath,
    results,
    summary: {
      failedRequired: failedRequired.length,
      passed: results.filter((result) => result.status === "passed").length,
      skipped: results.filter((result) => result.status === "skipped").length,
      total: results.length
    }
  };
}

async function writeReadinessReport(report) {
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const checkSelectionEnv =
    includePostgres && !protectedRelease
      ? {
          ...process.env,
          ...postgresProfileStaticCheckEnv
        }
      : process.env;
  const checks = buildProductionReadinessChecks(checkSelectionEnv, { protectedRelease });
  const results = [];
  let shouldRunChecks = true;

  if (includePostgres) {
    const envResult = createEnvironmentCheckResult();
    results.push(envResult);

    if (envResult.status === "passed") {
      checks.push(...postgresChecks);
    } else {
      shouldRunChecks = false;
      results.push(...postgresChecks.map(createSkippedPostgresCheckResult));
    }
  }

  if (includeAudit) {
    checks.push(auditCheck);
  }

  if (shouldRunChecks) {
    for (const check of checks) {
      results.push(await runCheckWithProgress(check));
    }
  }

  if (!includeAudit) {
    results.push({
      command: `${npmCommand} run audit`,
      durationMs: 0,
      name: auditCheck.name,
      reason: "Run npm run verify:enterprise:audit when registry access is available.",
      required: false,
      status: "skipped",
      title: auditCheck.title
    });
  }

  let report = createReadinessReport(results);

  if (shouldRunChecks && report.ok && includePostgres && protectedRelease) {
    await writeReadinessReport(report);
    results.push(await runCheckWithProgress(promotionEvidenceCheck));
    report = createReadinessReport(results);
  } else if (shouldRunChecks && report.ok) {
    results.push({
      command: `${npmCommand} run verify:enterprise-database-promotion-evidence`,
      durationMs: 0,
      name: promotionEvidenceCheck.name,
      reason: includePostgres
        ? "Skipped for non-protected PostgreSQL readiness. Protected production release runs promotion evidence with the reviewed live evidence packet."
        : "Skipped for local file-backed readiness. Run npm run verify:enterprise:postgres with live PostgreSQL evidence for release promotion.",
      required: false,
      status: "skipped",
      title: promotionEvidenceCheck.title
    });
    report = createReadinessReport(results);
  }

  await writeReadinessReport(report);

  console.log(
    JSON.stringify(
      {
        databasePromotionEligibility: report.databasePromotionEligibility,
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
          durationMs: result.durationMs,
          name: result.name,
          status: result.status
        }))
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
