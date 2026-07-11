import fs from "node:fs/promises";
import path from "node:path";
import { inspectFullHistoryCheckoutConfiguration } from "./enterprise-documentation-architecture-contract.mjs";

const rootDir = process.cwd();
const docPath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
const packagePath = path.join(rootDir, "package.json");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");
const enterpriseReadinessWorkflowPath = path.join(
  rootDir,
  ".github",
  "workflows",
  "enterprise-readiness.yml"
);
const reportPath = path.join(rootDir, "work", "enterprise-security-baseline-contract-report.json");

const docRequiredTokens = [
  "Enterprise Delivery Ledger and Security Baseline",
  "Last reviewed: 2026-07-02.",
  "Update Rule",
  "Active Resume Protocol",
  "`git status --short`",
  "`git log --oneline -8`",
  "`npm run verify:enterprise-continuity-ledger`",
  "`npm run verify:enterprise-documentation-architecture`",
  "docs/enterprise-change-log/README.md",
  "docs/enterprise-documentation-architecture.md",
  "Newest user request wins",
  "Current Enterprise Sequence",
  "Recent Enterprise Completion Log",
  "`709832e`",
  "P0 production AI runtime path",
  "assertProductionGovernedAiRuntime",
  "PostgreSQL-governed AI generation is required in enterprise production.",
  "`6663ec1`",
  "P0 AI provider runtime credentials",
  "resolveEnterpriseAiProviderRuntimeCredential",
  "runtime-only request credentials",
  "safe secret-ref preview",
  "`c4c3af9`",
  "P0 frontend/mobile SSO callback exchange",
  "EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL",
  "Backend session exchange completed",
  "spoofed callback `session_id`/`actor_id` values are not reused as runtime session or actor authority",
  "`2802c97`",
  "`9894c83`",
  "`a792e87`",
  "`5d23156`",
  "`a26d205`",
  "`88581b9`",
  "`3b6d93d`",
  "`d905662`",
  "Release Gates",
  "npm run verify:enterprise-security-baseline",
  "npm run smoke:enterprise",
  "npm run verify:enterprise-api-lifecycle",
  "npm run verify:enterprise-route-auth",
  "npm run verify:enterprise-http-security-headers",
  "npm run verify:enterprise-observability-privacy",
  "npm run smoke:enterprise-route-auth-boundary",
  "npm run smoke:enterprise-route-matrix",
  "npm run smoke:enterprise-route-validation-matrix",
  "npm run verify:enterprise-route-side-effect-policy",
  "npm run sso:live-evidence:template",
  "npm run verify:enterprise-sso-live-evidence",
  "npm run verify:enterprise-sso-live-evidence:env",
  "npm run db:session-authority-live-evidence:template",
  "npm run verify:enterprise-session-authority-live-evidence",
  "npm run verify:enterprise-session-authority-live-evidence:env",
  "npm run verify:enterprise-production-database-parity",
  "npm run db:credential-isolation-live-evidence:template",
  "npm run verify:enterprise-database-credential-isolation-live-evidence",
  "npm run verify:enterprise-database-credential-isolation-live-evidence:env",
  "npm run response:redaction-evidence:template",
  "npm run verify:enterprise-live-response-redaction",
  "npm run verify:enterprise-live-response-redaction:env",
  "npm run verify:enterprise-observability-evidence",
  "npm run verify:enterprise-observability-evidence:env",
  "npm run verify:enterprise-runtime-e2e-evidence",
  "npm run verify:enterprise-runtime-e2e-evidence:env",
  "npm run verify:enterprise-access-control-ui",
  "npm run verify:enterprise-frontend-auth-gating",
  "npm run verify:enterprise-frontend-auth-gating:env",
  "npm run verify:enterprise-roster-management-ui",
  "npm run verify:enterprise-security-settings-ui",
  "npm run verify:enterprise-assignment-management-ui",
  "npm run verify:enterprise-data-governance-ui",
  "npm run verify:enterprise-reports-ui",
  "npm run verify:enterprise-billing-ui",
  "npm run verify:enterprise-cross-workflow-ui",
  "npm run test:e2e:enterprise-ui-cross-workflow",
  "npm run verify:enterprise-role-journey-ui",
  "npm run test:e2e:enterprise-role-journey",
  "npm run verify:enterprise-session-tenant-operation-ui",
  "npm run test:e2e:enterprise-session-tenant-operation",
  "npm run test:e2e:enterprise-worker-runtime",
  "npm run verify:enterprise-district-launch-ui",
  "npm run verify:enterprise-compliance-policy-ui",
  "npm run verify:enterprise-admin-command-center-ui",
  "npm run verify:enterprise-object-auth",
  "npm run verify:enterprise-webhook-replay",
  "npm run verify:enterprise-integration-allowlist",
  "npm run verify:enterprise-outbox-webhook-signing",
  "npm run verify:enterprise-distributed-rate-limit",
  "npm run verify:enterprise-ai-provider-resilience",
  "npm run verify:enterprise-ai-worker",
  "npm run verify:enterprise-ai-provider-observability",
  "npm run verify:enterprise-ai-eval-failover",
  "npm run verify:enterprise-ai-ops-evidence-archive",
  "npm run verify:enterprise-ai-ops-evidence-access",
  "npm run verify:enterprise-provider-credential-rotation",
  "npm run verify:enterprise-idempotency-keys",
  "npm run verify:enterprise-database-completion",
  "npm run verify:enterprise-database-provider-recovery-evidence",
  "npm run verify:enterprise-backup-key-custody",
  "npm run verify:enterprise-backup-key-custody:env",
  "npm run db:auth-key-custody-evidence:template",
  "npm run verify:enterprise-auth-key-custody",
  "npm run verify:enterprise-auth-key-custody:env",
  "npm run verify:enterprise-kms-keyring",
  "npm run db:kms-keyring-live-evidence:template",
  "npm run db:kms-keyring-live-evidence:collect:aws",
  "npm run verify:enterprise-kms-keyring-live-evidence",
  "npm run verify:enterprise-kms-keyring-live-evidence:env",
  "KMS keyring live evidence",
  "8 production AWS KMS keys",
  "Enterprise KMS keyring",
  "classroom-prod-db-backup",
  "npm run verify:enterprise-database-promotion-evidence",
  "npm run verify:enterprise-db",
  "npm run verify:enterprise-local-postgres-compose",
  "npm run scan:security",
  "npm run verify:enterprise-secops-provenance",
  "npm run verify:enterprise-sast-sarif",
  "npm run verify:enterprise-security-scanner-cli",
  "npm run verify:enterprise-signed-artifacts",
  "npm run verify:enterprise-tabletop-incident-drill",
  "npm run verify:enterprise-production-runbooks",
  "npm run verify:enterprise-continuity-ledger",
  "npm run smoke:cloudflare-edge-preview",
  "npm run smoke:cloudflare-api-worker-preview",
  "npm run smoke:cloudflare-api-worker-http-harness",
  "npm run verify:cloudflare-deployment",
  "npm run verify:cloudflare-api-worker",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run verify:cloudflare-remote-resources",
  "npm run verify:cloudflare-remote-resources:env",
  "npm run deploy:cloudflare-api:dry-run",
  "npm run cloudflare:approval-evidence:template",
  "npm run verify:cloudflare-approval-evidence:env",
  "npm run verify:cloudflare-protected-deployment",
  "npm run verify:cloudflare-live-edge-evidence",
  "npm run verify:cloudflare-live-edge-evidence:env",
  "npm run verify:enterprise",
  "npm run verify:enterprise:postgres",
  "npm run verify:enterprise:production-release",
  "Protected production release gate",
  "protectedReleaseGate",
  "signed-artifact-evidence-not-required",
  "skipped-check-not-allowed:",
  "npm run db:archive-ai-ops-evidence",
  "npm run db:prune-idempotency",
  "OWASP Baseline",
  "OWASP Top 10:2025",
  "A01:2025 - Broken Access Control",
  "A10:2025 - Mishandling of Exceptional Conditions",
  "OWASP API Security Top 10 2023",
  "API1:2023 - Broken Object Level Authorization",
  "API10:2023 - Unsafe Consumption of APIs",
  "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
  "ENTERPRISE_AI_WORKER_TENANTS",
  "start:ai-worker",
  "AI_PROVIDER_TIMEOUT_MS",
  "Backend API lifecycle",
  "OWASP Mobile Top 10 2024",
  "M1:2024 - Improper Credential Usage",
  "M10:2024 - Insufficient Cryptography",
  "OWASP Top 10 for Large Language Model Applications 2025",
  "LLM01:2025 - Prompt Injection",
  "LLM10:2025 - Unbounded Consumption",
  "OWASP Top 10 for Agentic Applications 2026",
  "ASI01:2026 - Agent Goal Hijack",
  "ASI10:2026 - Rogue Agents",
  "OWASP Top 10 CI/CD Security Risks",
  "CICD-SEC-1 - Insufficient Flow Control Mechanisms",
  "CICD-SEC-10 - Insufficient Logging and Visibility",
  "OWASP Smart Contract Top 10 : 2026",
  "out-of-scope trigger",
  "Database and data plane",
  "Database promotion evidence gate",
  "database promotion evidence packet",
  "Backup key custody evidence",
  "KMS-backed backup key custody",
  "Auth key custody evidence",
  "Clerk JWT template `digentra-classroom-api`",
  "Production database parity",
  "managed PostgreSQL secrets, verified TLS, and role-isolated evidence",
  "Database runtime readiness",
  "Local PostgreSQL compose",
  "dev-only, localhost-bound, and cannot carry production database or provider secrets",
  "PostgreSQL database credential isolation live evidence",
  "Database readiness response redaction",
  "Enterprise smoke evidence gate",
  "Backend and AI operations",
  "Backend route auth boundary smoke",
  "Backend HTTP security headers",
  "Backend observability privacy",
  "spoofable identity headers",
  "Content-Security-Policy",
  "Cache-Control: no-store",
  "strict signed-session denial",
  "Backend SSO live IdP/JWKS evidence",
  "Backend live response redaction evidence",
  "Web/mobile runtime E2E evidence",
  "Backend integration allowlist",
  "Backend distributed rate limiting",
  "Backend provider resilience",
  "Backend provider observability",
  "Backend AI eval failover",
  "Backend AI ops evidence archive",
  "Backend AI ops evidence access",
  "Web access control action review",
  "Web roster management hardening",
  "idempotency-keyed roster imports",
  "Web security settings hardening",
  "retryable identity controls",
  "Web assignment management hardening",
  "retryable LMS and delivery actions",
  "Web data governance hardening",
  "retryable export, retention, and DSR actions",
  "Web enterprise reports hardening",
  "retryable report and renewal evidence exports",
  "Web billing plan hardening",
  "retryable billing plan updates",
  "Web cross-workflow resilience sweep",
  "responsive, keyboard, and network failure",
  "Web role journey coverage",
  "launch owner, teacher, school admin, and district admin",
  "Web session, tenant, and long-running operation resilience",
  "session recovery, tenant-scoped workspace switching, and long-running admin operation",
  "Web auth denial and operation cancellation hardening",
  "cross-tenant denial UX, expired-session auth handoff, and long-running cancellation",
  "Web SSO handoff tenant audit timeout tuning",
  "production SSO provider handoff, tenant switch audit trail, and launch timeout policy tuning",
  "Backend launch SLA monitor timeout enforcement",
  "server-side launch SLA monitor timeout, failed digest evidence, and 503 route handling",
  "Web SSO callback account persistence",
  "production IdP callback and error screens plus multi-tenant account picker persistence",
  "Web SSO step-up access review handoff",
  "production IdP step-up/MFA recovery states and account access review handoff coverage",
  "Web IdP device trust access review evidence",
  "IdP device-trust and session re-auth policy evidence plus access review evidence export handoff coverage",
  "Web session risk device revocation queue",
  "production session risk scoring, device revocation queue, and IdP policy exception review coverage",
  "Session policy exception approval workflow",
  "security-owner approval workflow, anomaly notifications, audit evidence, and PostgreSQL operational records for session policy exceptions",
  "Mobile high-risk session recovery",
  "mobile high-risk session recovery contract, policy exception expiry fail-closed behavior, privileged anomaly owner routing",
  "Web policy exception expiry review E2E",
  "screenshot-backed SSO access review coverage for expired device trust exceptions, mobile recovery evidence",
  "Web mobile auth recovery handoff E2E",
  "mobile viewport expired-session SSO handoff coverage with compact recovery banner layout",
  "Web district launch queue hardening",
  "Web compliance policy remediation queue",
  "Web admin command center hardening",
  "keyboard/focus recovery",
  "AI evaluation regression",
  "AI operations evidence archival",
  "AI operations evidence access",
  "provider failover policy",
  "cost anomaly alerts",
  "model policy rollback",
  "Web frontend",
  "Frontend verified-session route gating",
  "protected enterprise routes render auth-required state",
  "Web HttpOnly session cookie boundary",
  "__Host-digentra-enterprise-session-token",
  "SameSite=Strict",
  "verify:enterprise-web-session-cookie",
  "Mobile",
	  "Mobile production hardening",
	  "Mobile native secure session storage",
	  "Mobile native network transport",
	  "native storage policy",
	  "nativeSecureSessionStorageReview",
	  "SecureStore Android backup exclusion",
	  "production auth flow",
	  "network failure states",
	  "networkTransportReview",
	  "store release evidence",
	  "verify:mobile-release",
	  "MOBILE_STORE_RELEASE_EVIDENCE_PATH",
	  "digentra-mobile-store-release-evidence-v1",
	  "machine-readable store release evidence manifest",
	  "Cloudflare production",
  "Cloudflare production hardening",
  "Cloudflare protected production deployment evidence",
  "Cloudflare live edge evidence",
  "WAF/rate-limit policy",
  "Worker preview smoke",
  "Hyperdrive decision record",
  "deployment provenance",
  "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
  "CI/CD, SecOps, and production",
  "CI/CD SecOps provenance",
  "SAST/SARIF code scanning",
  "signed deployment artifact enforcement",
  "CI/CD continuity ledger",
  "cold-context resume protocol",
  "SBOM/dependency evidence",
  "secret scan",
  "artifact provenance",
  "Next Enterprise Backlog"
];

const packageRequiredScripts = new Map([
  [
    "scan:security",
    "node scripts/verify/enterprise-security-scanner-cli-contract.mjs"
  ],
  [
    "smoke:enterprise",
    "node scripts/smoke/enterprise-readiness-smoke.mjs"
  ],
  [
    "verify:enterprise-api-lifecycle",
    "node scripts/verify/enterprise-api-lifecycle-contract.mjs"
  ],
  [
    "verify:legacy-express-retirement",
    "node scripts/verify/enterprise-legacy-express-retirement-contract.mjs"
  ],
  [
    "verify:cloudflare-api-worker",
    "node scripts/verify/cloudflare-api-worker-contract.mjs"
  ],
  [
    "verify:cloudflare-hyperdrive-live",
    "node scripts/verify/cloudflare-hyperdrive-live-contract.mjs"
  ],
  [
    "deploy:cloudflare-api:dry-run",
    "CLOUDFLARE_ENV=production wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run"
  ],
  [
    "verify:enterprise-route-auth",
    "node scripts/verify/enterprise-route-auth-coverage.mjs"
  ],
  [
    "verify:enterprise-http-security-headers",
    "node scripts/verify/enterprise-http-security-headers-contract.mjs"
  ],
  [
    "verify:enterprise-observability-privacy",
    "node scripts/verify/enterprise-observability-privacy-contract.mjs"
  ],
  [
    "smoke:enterprise-route-auth-boundary",
    "node --import tsx scripts/smoke/enterprise-route-auth-boundary-smoke.mjs"
  ],
  [
    "smoke:enterprise-route-matrix",
    "node scripts/smoke/enterprise-route-matrix-http-smoke.mjs"
  ],
  [
    "smoke:enterprise-route-validation-matrix",
    "node --import tsx scripts/smoke/enterprise-route-validation-matrix-smoke.mjs"
  ],
  [
    "verify:enterprise-route-side-effect-policy",
    "node scripts/verify/enterprise-route-side-effect-policy-contract.mjs"
  ],
  [
    "sso:live-evidence:template",
    "node --import tsx scripts/deploy/write-enterprise-sso-live-evidence-template.mjs"
  ],
  [
    "verify:enterprise-sso-live-evidence",
    "node --import tsx scripts/verify/enterprise-sso-live-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-sso-live-evidence:env",
    "node --import tsx scripts/verify/enterprise-sso-live-evidence-contract.mjs --current-env"
  ],
  [
    "db:session-authority-live-evidence:template",
    "node scripts/db/write-session-authority-live-evidence-template.mjs"
  ],
  [
    "verify:enterprise-session-authority-live-evidence",
    "node scripts/verify/enterprise-session-authority-live-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-session-authority-live-evidence:env",
    "node scripts/verify/enterprise-session-authority-live-evidence-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-production-database-parity",
    "node scripts/verify/enterprise-production-database-parity-contract.mjs"
  ],
  [
    "db:credential-isolation-live-evidence:template",
    "node scripts/db/write-database-credential-isolation-evidence-template.mjs"
  ],
  [
    "verify:enterprise-database-credential-isolation-live-evidence",
    "node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-database-credential-isolation-live-evidence:env",
    "node scripts/verify/enterprise-database-credential-isolation-evidence-contract.mjs --current-env"
  ],
  [
    "response:redaction-evidence:template",
    "node scripts/deploy/write-enterprise-live-response-redaction-evidence-template.mjs"
  ],
  [
    "verify:enterprise-live-response-redaction",
    "node scripts/verify/enterprise-live-response-redaction-contract.mjs"
  ],
  [
    "verify:enterprise-live-response-redaction:env",
    "node scripts/verify/enterprise-live-response-redaction-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-observability-evidence",
    "node scripts/verify/enterprise-observability-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-observability-evidence:env",
    "node scripts/verify/enterprise-observability-evidence-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-runtime-e2e-evidence",
    "node scripts/verify/enterprise-runtime-e2e-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-runtime-e2e-evidence:env",
    "node scripts/verify/enterprise-runtime-e2e-evidence-contract.mjs --current-env"
  ],
  [
    "test:e2e:enterprise-worker-runtime",
    "node scripts/e2e/enterprise-worker-runtime-browser-smoke.mjs"
  ],
  [
    "verify:enterprise-security-baseline",
    "node scripts/verify/enterprise-security-baseline-contract.mjs"
  ],
  [
    "verify:enterprise-continuity-ledger",
    "node scripts/verify/enterprise-continuity-ledger-contract.mjs"
  ],
  [
    "verify:enterprise-documentation-architecture",
    "node scripts/verify/enterprise-documentation-architecture-contract.mjs"
  ],
  [
    "smoke:cloudflare-edge-preview",
    "node --import tsx scripts/smoke/cloudflare-edge-preview-smoke.ts"
  ],
  [
    "smoke:cloudflare-api-worker-preview",
    "node --import tsx scripts/smoke/cloudflare-api-worker-preview-smoke.ts"
  ],
  [
    "smoke:cloudflare-api-worker-http-harness",
    "node scripts/smoke/cloudflare-api-worker-http-harness-smoke.mjs"
  ],
  [
    "verify:cloudflare-deployment",
    "node scripts/verify/cloudflare-deployment-contract.mjs"
  ],
  [
    "cloudflare:approval-evidence:template",
    "node scripts/deploy/write-cloudflare-approval-evidence-template.mjs"
  ],
  [
    "verify:cloudflare-approval-evidence:env",
    "node scripts/verify/cloudflare-approval-evidence-contract.mjs"
  ],
  [
    "verify:cloudflare-protected-deployment",
    "node scripts/verify/cloudflare-protected-deployment-contract.mjs"
  ],
  [
    "verify:cloudflare-live-edge-evidence",
    "node scripts/verify/cloudflare-live-edge-evidence-contract.mjs"
  ],
  [
    "verify:cloudflare-live-edge-evidence:env",
    "node scripts/verify/cloudflare-live-edge-evidence-contract.mjs --current-env"
  ],
  [
    "verify:cloudflare-remote-resources",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs"
  ],
  [
    "verify:cloudflare-remote-resources:env",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-access-control-ui",
    "node scripts/verify/enterprise-access-control-ui-contract.mjs"
  ],
  [
    "verify:enterprise-frontend-auth-gating",
    "node --import tsx scripts/verify/enterprise-frontend-auth-gating-contract.mjs"
  ],
  [
    "verify:enterprise-frontend-auth-gating:env",
    "node --import tsx scripts/verify/enterprise-frontend-auth-gating-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-roster-management-ui",
    "node scripts/verify/enterprise-roster-management-ui-contract.mjs"
  ],
  [
    "verify:enterprise-security-settings-ui",
    "node scripts/verify/enterprise-security-settings-ui-contract.mjs"
  ],
  [
    "verify:enterprise-assignment-management-ui",
    "node scripts/verify/enterprise-assignment-management-ui-contract.mjs"
  ],
  [
    "verify:enterprise-data-governance-ui",
    "node scripts/verify/enterprise-data-governance-ui-contract.mjs"
  ],
  [
    "verify:enterprise-reports-ui",
    "node scripts/verify/enterprise-reports-ui-contract.mjs"
  ],
  [
    "verify:enterprise-billing-ui",
    "node scripts/verify/enterprise-billing-ui-contract.mjs"
  ],
  [
    "verify:enterprise-cross-workflow-ui",
    "node scripts/verify/enterprise-cross-workflow-ui-contract.mjs"
  ],
  [
    "verify:enterprise-role-journey-ui",
    "node scripts/verify/enterprise-role-journey-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-role-journey",
    "node scripts/e2e/enterprise-role-journey-sweep.mjs"
  ],
  [
    "verify:enterprise-session-tenant-operation-ui",
    "node scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-session-tenant-operation",
    "node scripts/e2e/enterprise-session-tenant-operation-sweep.mjs"
  ],
  [
    "verify:enterprise-district-launch-ui",
    "node scripts/verify/enterprise-district-launch-ui-contract.mjs"
  ],
  [
    "verify:enterprise-compliance-policy-ui",
    "node scripts/verify/enterprise-compliance-policy-ui-contract.mjs"
  ],
  [
    "verify:enterprise-admin-command-center-ui",
    "node scripts/verify/enterprise-admin-command-center-ui-contract.mjs"
  ],
  [
    "verify:enterprise-object-auth",
    "node scripts/verify/enterprise-object-authorization-contract.mjs"
  ],
  [
    "verify:enterprise-webhook-replay",
    "node scripts/verify/enterprise-webhook-replay-contract.mjs"
  ],
  [
    "verify:enterprise-integration-allowlist",
    "node scripts/verify/enterprise-integration-allowlist-contract.mjs"
  ],
  [
    "verify:enterprise-outbox-webhook-signing",
    "node scripts/verify/enterprise-outbox-webhook-signing-contract.mjs"
  ],
  [
    "verify:enterprise-distributed-rate-limit",
    "node scripts/verify/enterprise-distributed-rate-limit-contract.mjs"
  ],
  [
    "verify:enterprise-ai-provider-resilience",
    "node scripts/verify/enterprise-ai-provider-resilience-contract.mjs"
  ],
  [
    "verify:enterprise-ai-worker",
    "node scripts/verify/enterprise-ai-worker-contract.mjs"
  ],
  [
    "start:ai-worker",
    "node dist/server/ai/enterpriseAiWorker.js"
  ],
  [
    "verify:enterprise-ai-provider-observability",
    "node scripts/verify/enterprise-ai-provider-observability-contract.mjs"
  ],
  [
    "verify:enterprise-ai-eval-failover",
    "node scripts/verify/enterprise-ai-eval-failover-contract.mjs"
  ],
  [
    "verify:enterprise-ai-ops-evidence-archive",
    "node scripts/verify/enterprise-ai-ops-evidence-archive-contract.mjs"
  ],
  [
    "verify:enterprise-ai-ops-evidence-access",
    "node scripts/verify/enterprise-ai-ops-evidence-access-contract.mjs"
  ],
  [
    "verify:enterprise-provider-credential-rotation",
    "node scripts/verify/enterprise-provider-credential-rotation-contract.mjs"
  ],
  [
    "verify:enterprise-idempotency-keys",
    "node scripts/verify/enterprise-idempotency-keys-contract.mjs"
  ],
  [
    "verify:enterprise-database-completion",
    "node scripts/verify/enterprise-database-completion-contract.mjs"
  ],
  [
    "verify:enterprise-local-postgres-compose",
    "node scripts/verify/enterprise-local-postgres-compose-contract.mjs"
  ],
  [
    "verify:enterprise-database-provider-recovery-evidence",
    "node scripts/verify/enterprise-database-provider-recovery-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-backup-key-custody",
    "node scripts/verify/enterprise-backup-key-custody-contract.mjs"
  ],
  [
    "verify:enterprise-backup-key-custody:env",
    "node scripts/verify/enterprise-backup-key-custody-contract.mjs --current-env"
  ],
  [
    "db:auth-key-custody-evidence:template",
    "node scripts/db/write-auth-key-custody-evidence-template.mjs"
  ],
  [
    "verify:enterprise-auth-key-custody",
    "node scripts/verify/enterprise-auth-key-custody-contract.mjs"
  ],
  [
    "verify:enterprise-auth-key-custody:env",
    "node scripts/verify/enterprise-auth-key-custody-contract.mjs --current-env"
  ],
  [
    "verify:enterprise-kms-keyring",
    "node scripts/verify/enterprise-kms-keyring-contract.mjs"
  ],
  [
    "db:kms-keyring-live-evidence:template",
    "node scripts/db/write-kms-keyring-live-evidence-template.mjs"
  ],
  [
    "db:kms-keyring-live-evidence:collect:aws",
    "node scripts/db/collect-aws-kms-keyring-live-evidence.mjs"
  ],
  [
    "verify:enterprise-kms-keyring-live-evidence",
    "node scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-kms-keyring-live-evidence:env",
    "node scripts/verify/enterprise-kms-keyring-live-evidence-contract.mjs --current-env"
  ],
	  [
	    "verify:enterprise-database-promotion-evidence",
	    "node scripts/verify/enterprise-database-promotion-evidence-contract.mjs"
	  ],
	  [
	    "verify:mobile-release",
	    "node scripts/verify/mobile-release-contract.mjs"
	  ],
  [
    "verify:enterprise:production-release",
    "ENTERPRISE_STATE_BACKEND=file npm run test:unit && ENTERPRISE_STATE_BACKEND=file npm run smoke:enterprise && ENTERPRISE_STATE_BACKEND=postgres node scripts/verify/enterprise-production-readiness.mjs --include-postgres --include-audit --protected-release"
  ],
  [
    "verify:enterprise-secops-provenance",
    "node scripts/verify/enterprise-secops-provenance-contract.mjs"
  ],
  [
    "verify:enterprise-sast-sarif",
    "node scripts/verify/enterprise-sast-sarif-contract.mjs"
  ],
  [
    "verify:enterprise-security-scanner-cli",
    "node scripts/verify/enterprise-security-scanner-cli-contract.mjs"
  ],
  [
    "verify:enterprise-signed-artifacts",
    "node scripts/verify/enterprise-signed-artifacts-contract.mjs"
  ],
  [
    "verify:enterprise-tabletop-incident-drill",
    "node scripts/verify/enterprise-tabletop-incident-drill-contract.mjs"
  ],
  [
    "verify:enterprise-production-runbooks",
    "node scripts/verify/enterprise-production-runbooks-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [doc, packageJson, readiness, deploymentDoc, enterpriseReadinessWorkflow] =
    await Promise.all([
      readText(docPath),
      readText(packagePath),
      readText(readinessPath),
      readText(deploymentDocPath),
      readText(enterpriseReadinessWorkflowPath)
    ]);

  const results = [];

  pushResult(results, "baseline-doc-exists", "Enterprise security baseline document exists", Boolean(doc), {
    path: docPath
  });

  if (doc) {
    const missing = missingTokens(doc, docRequiredTokens);

    pushResult(
      results,
      "baseline-doc-required-content",
      "Enterprise security baseline documents continuity, gates, OWASP, and platform scope",
      missing.length === 0,
      { missing }
    );
  }

  let parsedPackage;

  if (packageJson) {
    parsedPackage = JSON.parse(packageJson);
  }

  for (const [scriptName, expectedCommand] of packageRequiredScripts) {
    const actualCommand = parsedPackage?.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      {
        actualCommand,
        expectedCommand
      }
    );
  }

  pushResult(
    results,
    "production-readiness-requires-baseline",
    "Production readiness gate runs the enterprise security baseline contract",
    Boolean(
      readiness?.includes("verify:enterprise-security-baseline") &&
        readiness.includes("enterprise-security-baseline")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-sast-sarif",
    "Production readiness gate runs the enterprise SAST SARIF code scanning contract",
    Boolean(
      readiness?.includes("verify:enterprise-sast-sarif") &&
        readiness?.includes("enterprise-sast-sarif") &&
        readiness?.includes("Enterprise SAST SARIF generation and code scanning upload evidence")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-security-scanner-cli",
    "Production readiness gate runs Semgrep, Gitleaks, and OSV scanner CLIs",
    Boolean(
      readiness?.includes("scan:security") &&
        readiness?.includes("enterprise-security-scanner-cli") &&
        readiness?.includes("Enterprise security scanner CLI gate for Semgrep, Gitleaks, and OSV")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-signed-artifacts",
    "Production readiness gate runs the signed deployment artifact evidence contract",
    Boolean(
      readiness?.includes("verify:enterprise-signed-artifacts") &&
        readiness?.includes("enterprise-signed-artifacts") &&
        readiness?.includes("Enterprise signed deployment artifact evidence and attestation policy")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-protected-release-semantics",
    "Protected production release gate requires live PostgreSQL, audit, promotion evidence, signed artifact evidence, current-env evidence, live edge/runtime E2E, and mobile store evidence without skipped promotion-critical checks",
    Boolean(
      readiness?.includes("buildProtectedReleaseGate") &&
        readiness.includes("protectedReleaseGate") &&
        readiness.includes("protectedReleaseRequiredCheckNames") &&
        readiness.includes("enterprise-production-config-env") &&
        readiness.includes("signed-artifact-evidence-not-required") &&
        readiness.includes("skipped-check-not-allowed:") &&
        readiness.includes("--protected-release")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "enterprise-readiness-workflow-has-daily-live-db-schedule",
    "Enterprise readiness workflow runs the live PostgreSQL gate on a daily schedule",
    Boolean(
      enterpriseReadinessWorkflow?.includes("schedule:") &&
        enterpriseReadinessWorkflow.includes('cron: "17 3 * * *"')
    ),
    {
      path: enterpriseReadinessWorkflowPath
    }
  );

  {
    const checkoutEvidence = inspectFullHistoryCheckoutConfiguration(
      enterpriseReadinessWorkflow ?? ""
    );
    pushResult(
      results,
      "enterprise-readiness-workflow-fetches-full-git-history",
      "Every enterprise readiness checkout fetches full Git history for migration and append-only evidence",
      checkoutEvidence.valid,
      {
        ...checkoutEvidence,
        path: enterpriseReadinessWorkflowPath
      }
    );
  }

  pushResult(
    results,
    "enterprise-readiness-workflow-runs-live-db-verifier",
    "Enterprise readiness workflow runs db:verify:live as a visible CI gate",
    Boolean(
        enterpriseReadinessWorkflow?.includes("Run live PostgreSQL verifier") &&
        enterpriseReadinessWorkflow.includes("npm run db:verify:live") &&
        enterpriseReadinessWorkflow.includes("DATABASE_MIGRATION_URL=") &&
        enterpriseReadinessWorkflow.includes("DATABASE_RESTORE_URL=") &&
        enterpriseReadinessWorkflow.includes("DATABASE_RESTORE_ADMIN_URL=") &&
        enterpriseReadinessWorkflow.includes("DATABASE_ROLE_DRILL_URL=") &&
        enterpriseReadinessWorkflow.includes('REQUIRE_DB_ROLE_DRILL: "true"') &&
        enterpriseReadinessWorkflow.includes("ENTERPRISE_STATE_BACKEND: postgres")
    ),
    {
      path: enterpriseReadinessWorkflowPath
    }
  );

  {
    const liveVerifierIndex = enterpriseReadinessWorkflow?.indexOf("npm run db:verify:live") ?? -1;
    const postgresReleaseGateIndex =
      enterpriseReadinessWorkflow?.indexOf(
        "node scripts/verify/enterprise-production-readiness.mjs --include-postgres"
      ) ?? -1;

    pushResult(
      results,
      "enterprise-readiness-workflow-orders-live-db-before-release-gate",
      "Enterprise readiness workflow runs live PostgreSQL verification before release promotion checks",
      liveVerifierIndex >= 0 && postgresReleaseGateIndex >= 0 && liveVerifierIndex < postgresReleaseGateIndex,
      {
        liveVerifierIndex,
        path: enterpriseReadinessWorkflowPath,
        postgresReleaseGateIndex
      }
    );
  }

  {
    const productionDatabaseReleaseIndex =
      enterpriseReadinessWorkflow?.indexOf("production-database-release-evidence:") ?? -1;
    const cloudflareDeployIndex =
      enterpriseReadinessWorkflow?.indexOf("cloudflare-protected-deployment:") ?? -1;

    pushResult(
      results,
      "enterprise-readiness-prod-deploy-needs-database-release-evidence",
      "Protected production deploy jobs require live production PostgreSQL readiness, backup, restore, archive, and promotion evidence before deploying traffic",
      Boolean(
        productionDatabaseReleaseIndex >= 0 &&
          cloudflareDeployIndex > productionDatabaseReleaseIndex &&
          enterpriseReadinessWorkflow?.includes("environment: database-production") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_MIGRATION_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_BACKUP_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_RESTORE_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_RESTORE_ADMIN_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_ROLE_DRILL_URL") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_DATABASE_BACKUP_ENCRYPTION_KEY") &&
          enterpriseReadinessWorkflow.includes("secrets.PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON") &&
          enterpriseReadinessWorkflow.includes("Verify live production PostgreSQL readiness") &&
          enterpriseReadinessWorkflow.includes("Run enterprise unit regression suite") &&
          enterpriseReadinessWorkflow.includes("Run enterprise smoke evidence") &&
          enterpriseReadinessWorkflow.includes("Run production PostgreSQL readiness gate") &&
          enterpriseReadinessWorkflow.includes(
            "node scripts/verify/enterprise-production-readiness.mjs --include-postgres"
          ) &&
          enterpriseReadinessWorkflow.includes("Create encrypted production PostgreSQL backup evidence") &&
          enterpriseReadinessWorkflow.includes("Run encrypted production PostgreSQL restore drill evidence") &&
          enterpriseReadinessWorkflow.includes("Materialize production backup key custody evidence") &&
          enterpriseReadinessWorkflow.includes("Verify production backup key custody evidence") &&
          enterpriseReadinessWorkflow.includes("Verify production database promotion evidence packet") &&
          enterpriseReadinessWorkflow.includes("- production-database-release-evidence")
      ),
      {
        cloudflareDeployIndex,
        path: enterpriseReadinessWorkflowPath,
        productionDatabaseReleaseIndex
      }
    );
  }

  pushResult(
    results,
    "production-readiness-requires-api-lifecycle",
    "Production readiness gate runs the enterprise API graceful shutdown and readiness drain contract",
    Boolean(
      readiness?.includes("verify:enterprise-api-lifecycle") &&
        readiness.includes("enterprise-api-lifecycle") &&
        readiness.includes("Enterprise API graceful shutdown and readiness drain")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-legacy-express-retirement",
    "Production readiness gate runs the legacy Express production retirement contract",
    Boolean(
      readiness?.includes("verify:legacy-express-retirement") &&
        readiness.includes("legacy-express-retirement") &&
        readiness.includes("Legacy Express production retirement and deletion-progress contract")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-route-auth",
    "Production readiness gate runs the enterprise route auth static contract",
    Boolean(
      readiness?.includes("verify:enterprise-route-auth") &&
        readiness.includes("enterprise-route-auth")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-http-security-headers",
    "Production readiness gate runs the enterprise HTTP security headers contract",
    Boolean(
      readiness?.includes("verify:enterprise-http-security-headers") &&
        readiness.includes("enterprise-http-security-headers") &&
        readiness.includes("Enterprise HTTP security headers and cache policy")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-observability-privacy",
    "Production readiness gate runs the enterprise observability privacy contract",
    Boolean(
      readiness?.includes("verify:enterprise-observability-privacy") &&
        readiness.includes("enterprise-observability-privacy") &&
        readiness.includes("Enterprise observability privacy and spoofed identity log hygiene")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-route-auth-boundary-smoke",
    "Production readiness gate runs the signed-session route auth boundary smoke",
    Boolean(
      readiness?.includes("smoke:enterprise-route-auth-boundary") &&
        readiness.includes("enterprise-route-auth-boundary-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-route-matrix-http-smoke",
    "Production readiness gate runs the full enterprise API route matrix HTTP fail-closed smoke",
    Boolean(
      readiness?.includes("smoke:enterprise-route-matrix") &&
        readiness.includes("enterprise-route-matrix-http-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-route-validation-matrix-smoke",
    "Production readiness gate runs the enterprise mutating route validation matrix smoke",
    Boolean(
      readiness?.includes("smoke:enterprise-route-validation-matrix") &&
        readiness.includes("enterprise-route-validation-matrix-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-enterprise-smoke-evidence",
    "Production readiness gate validates fresh enterprise smoke evidence",
    Boolean(
      readiness?.includes("enterprise-readiness-report.json") &&
        readiness.includes("Run npm run smoke:enterprise before production readiness")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-sso-live-evidence",
    "Production readiness gate runs static and current-env enterprise SSO live IdP/JWKS evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-sso-live-evidence") &&
        readiness.includes("verify:enterprise-sso-live-evidence:env") &&
        readiness.includes("enterprise-sso-live-evidence") &&
        readiness.includes("enterprise-sso-live-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-session-authority-live-evidence",
    "Production readiness gate runs static and current-env PostgreSQL session authority evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-session-authority-live-evidence") &&
        readiness.includes("verify:enterprise-session-authority-live-evidence:env") &&
        readiness.includes("enterprise-session-authority-live-evidence") &&
        readiness.includes("enterprise-session-authority-live-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-production-database-parity",
    "Production readiness gate runs the production managed-PostgreSQL parity contract",
    Boolean(
      readiness?.includes("verify:enterprise-production-database-parity") &&
        readiness.includes("enterprise-production-database-parity")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-database-credential-isolation-live-evidence",
    "Production readiness gate runs static and current-env PostgreSQL database credential isolation evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-database-credential-isolation-live-evidence") &&
        readiness.includes("verify:enterprise-database-credential-isolation-live-evidence:env") &&
        readiness.includes("enterprise-database-credential-isolation-live-evidence") &&
        readiness.includes("enterprise-database-credential-isolation-live-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-live-response-redaction",
    "Production readiness gate runs static and current-env enterprise live response redaction evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-live-response-redaction") &&
        readiness.includes("verify:enterprise-live-response-redaction:env") &&
        readiness.includes("enterprise-live-response-redaction") &&
        readiness.includes("enterprise-live-response-redaction-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-observability-evidence",
    "Production readiness gate runs static and current-env production observability evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-observability-evidence") &&
        readiness.includes("verify:enterprise-observability-evidence:env") &&
        readiness.includes("enterprise-observability-evidence") &&
        readiness.includes("enterprise-observability-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-runtime-e2e-evidence",
    "Production readiness gate runs static and current-env web/mobile runtime E2E evidence contracts",
    Boolean(
      readiness?.includes("verify:enterprise-runtime-e2e-evidence") &&
        readiness.includes("verify:enterprise-runtime-e2e-evidence:env") &&
        readiness.includes("enterprise-runtime-e2e-evidence") &&
        readiness.includes("enterprise-runtime-e2e-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-access-control-ui",
    "Production readiness gate runs the Access Control UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-access-control-ui") &&
        readiness.includes("enterprise-access-control-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-frontend-auth-gating",
    "Production readiness gate runs the frontend verified-session route gating contract",
    Boolean(
      readiness?.includes("verify:enterprise-frontend-auth-gating") &&
        readiness.includes("verify:enterprise-frontend-auth-gating:env") &&
        readiness.includes("enterprise-frontend-auth-gating") &&
        readiness.includes("enterprise-frontend-auth-gating-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-roster-management-ui",
    "Production readiness gate runs the Roster Management UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-roster-management-ui") &&
        readiness.includes("enterprise-roster-management-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-security-settings-ui",
    "Production readiness gate runs the Security Settings UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-security-settings-ui") &&
        readiness.includes("enterprise-security-settings-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-assignment-management-ui",
    "Production readiness gate runs the Assignment Management UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-assignment-management-ui") &&
        readiness.includes("enterprise-assignment-management-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-data-governance-ui",
    "Production readiness gate runs the Data Governance UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-data-governance-ui") &&
        readiness.includes("enterprise-data-governance-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-reports-ui",
    "Production readiness gate runs the Reports UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-reports-ui") &&
        readiness.includes("enterprise-reports-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-billing-ui",
    "Production readiness gate runs the Billing UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-billing-ui") &&
        readiness.includes("enterprise-billing-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cross-workflow-ui",
    "Production readiness gate runs the cross-workflow UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-cross-workflow-ui") &&
        readiness.includes("enterprise-cross-workflow-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-role-journey-ui",
    "Production readiness gate runs the role journey UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-role-journey-ui") &&
        readiness.includes("enterprise-role-journey-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-session-tenant-operation-ui",
    "Production readiness gate runs the session, tenant, and operation UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-session-tenant-operation-ui") &&
        readiness.includes("enterprise-session-tenant-operation-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-district-launch-ui",
    "Production readiness gate runs the District Launch UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-district-launch-ui") &&
        readiness.includes("enterprise-district-launch-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-compliance-policy-ui",
    "Production readiness gate runs the Compliance Policy UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-compliance-policy-ui") &&
        readiness.includes("enterprise-compliance-policy-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-admin-command-center-ui",
    "Production readiness gate runs the Admin Command Center UI contract",
    Boolean(
      readiness?.includes("verify:enterprise-admin-command-center-ui") &&
        readiness.includes("enterprise-admin-command-center-ui")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-object-auth",
    "Production readiness gate runs the object-level authorization contract",
    Boolean(
      readiness?.includes("verify:enterprise-object-auth") &&
        readiness.includes("enterprise-object-auth")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-webhook-replay",
    "Production readiness gate runs the webhook replay contract",
    Boolean(
      readiness?.includes("verify:enterprise-webhook-replay") &&
        readiness.includes("enterprise-webhook-replay")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-integration-allowlist",
    "Production readiness gate runs the integration allowlist contract",
    Boolean(
      readiness?.includes("verify:enterprise-integration-allowlist") &&
        readiness.includes("enterprise-integration-allowlist")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-outbox-webhook-signing",
    "Production readiness gate runs the outbox webhook signing contract",
    Boolean(
      readiness?.includes("verify:enterprise-outbox-webhook-signing") &&
        readiness.includes("enterprise-outbox-webhook-signing") &&
        readiness.includes("Enterprise AI outbox webhook signing")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-distributed-rate-limit",
    "Production readiness gate runs the distributed rate-limit contract",
    Boolean(
      readiness?.includes("verify:enterprise-distributed-rate-limit") &&
        readiness.includes("enterprise-distributed-rate-limit")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-provider-resilience",
    "Production readiness gate runs the AI provider resilience contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-provider-resilience") &&
        readiness.includes("enterprise-ai-provider-resilience")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-ai-worker",
    "Production readiness gate runs the AI worker process and dispatch contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-worker") &&
        readiness.includes("enterprise-ai-worker") &&
        readiness.includes("Enterprise AI worker provider polling and outbox dispatch")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-provider-observability",
    "Production readiness gate runs the AI provider observability contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-provider-observability") &&
        readiness.includes("enterprise-ai-provider-observability")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-ai-eval-failover",
    "Production readiness gate runs the AI evaluation failover contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-eval-failover") &&
        readiness.includes("enterprise-ai-eval-failover")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-ai-ops-evidence-archive",
    "Production readiness gate runs the AI operations evidence archive contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-ops-evidence-archive") &&
        readiness.includes("enterprise-ai-ops-evidence-archive")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-ai-ops-evidence-access",
    "Production readiness gate runs the AI operations evidence access contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-ops-evidence-access") &&
        readiness.includes("enterprise-ai-ops-evidence-access")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-provider-credential-rotation",
    "Production readiness gate runs the provider credential rotation contract",
    Boolean(
      readiness?.includes("verify:enterprise-provider-credential-rotation") &&
        readiness.includes("enterprise-provider-credential-rotation")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-idempotency-keys",
    "Production readiness gate runs the API idempotency key contract",
    Boolean(
      readiness?.includes("verify:enterprise-idempotency-keys") &&
        readiness.includes("enterprise-idempotency-keys")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-route-side-effect-policy",
    "Production readiness gate runs the mutating route side-effect/idempotency/outbox policy contract",
    Boolean(
      readiness?.includes("verify:enterprise-route-side-effect-policy") &&
        readiness.includes("enterprise-route-side-effect-policy")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-database-promotion-evidence",
    "Production readiness gate runs the database promotion evidence contract",
    Boolean(
      readiness?.includes("verify:enterprise-database-promotion-evidence") &&
        readiness.includes("enterprise-database-promotion-evidence") &&
        readiness.includes("generated-provider-recovery-evidence-valid")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-local-postgres-compose",
    "Production readiness gate runs the local PostgreSQL compose dev-only contract",
    Boolean(
      readiness?.includes("verify:enterprise-local-postgres-compose") &&
        readiness.includes("enterprise-local-postgres-compose")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-secops-provenance",
    "Production readiness gate runs the SecOps provenance contract",
    Boolean(
      readiness?.includes("verify:enterprise-secops-provenance") &&
        readiness.includes("enterprise-secops-provenance")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-tabletop-incident-drill",
    "Production readiness gate runs the tabletop incident drill evidence contract",
    Boolean(
      readiness?.includes("verify:enterprise-tabletop-incident-drill") &&
        readiness.includes("enterprise-tabletop-incident-drill")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-production-runbooks",
    "Production readiness gate runs the formal production runbook catalog contract",
    Boolean(
      readiness?.includes("verify:enterprise-production-runbooks") &&
        readiness.includes("enterprise-production-runbooks") &&
        readiness.includes("Enterprise production deploy, rollback, restore, incident, secret rotation, AI outage, and tenant isolation runbooks")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-continuity-ledger",
    "Production readiness gate runs the enterprise continuity ledger contract",
    Boolean(
      readiness?.includes("verify:enterprise-continuity-ledger") &&
        readiness.includes("enterprise-continuity-ledger")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-preview-smoke",
    "Production readiness gate runs the Cloudflare edge preview smoke",
    Boolean(
      readiness?.includes("smoke:cloudflare-edge-preview") &&
        readiness.includes("cloudflare-edge-preview-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-api-worker-preview-smoke",
    "Production readiness gate runs the Cloudflare API Worker preview smoke",
    Boolean(
      readiness?.includes("smoke:cloudflare-api-worker-preview") &&
        readiness.includes("cloudflare-api-worker-preview-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-api-worker-http-harness-smoke",
    "Production readiness gate runs the Cloudflare API Worker HTTP harness smoke",
    Boolean(
      readiness?.includes("smoke:cloudflare-api-worker-http-harness") &&
        readiness.includes("cloudflare-api-worker-http-harness-smoke")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-enterprise-worker-runtime-browser-e2e",
    "Production readiness gate runs browser E2E against the Cloudflare API Worker runtime",
    Boolean(
      readiness?.includes("test:e2e:enterprise-worker-runtime") &&
        readiness.includes("enterprise-worker-runtime-browser-e2e")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-deployment",
    "Production readiness gate runs the Cloudflare deployment contract",
    Boolean(
      readiness?.includes("verify:cloudflare-deployment") &&
        readiness.includes("cloudflare-deployment")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-protected-deployment",
    "Production readiness gate runs the protected Cloudflare deployment evidence contract",
    Boolean(
      readiness?.includes("verify:cloudflare-protected-deployment") &&
        readiness.includes("cloudflare-protected-deployment") &&
        readiness.includes("Cloudflare protected production deployment evidence")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-live-edge-evidence",
    "Production readiness gate runs static and current-env Cloudflare live edge evidence contracts",
    Boolean(
      readiness?.includes("verify:cloudflare-live-edge-evidence") &&
        readiness.includes("verify:cloudflare-live-edge-evidence:env") &&
        readiness.includes("cloudflare-live-edge-evidence") &&
        readiness.includes("cloudflare-live-edge-evidence-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "production-readiness-requires-cloudflare-remote-resources",
    "Production readiness gate runs static and current-env Cloudflare remote resource inventory contracts",
    Boolean(
      readiness?.includes("verify:cloudflare-remote-resources") &&
        readiness.includes("verify:cloudflare-remote-resources:env") &&
        readiness.includes("cloudflare-remote-resources") &&
        readiness.includes("cloudflare-remote-resources-env")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "deployment-doc-links-baseline",
    "Enterprise deployment runbook references the baseline gate",
    Boolean(
      deploymentDoc?.includes("docs/enterprise-security-baseline.md") &&
        deploymentDoc.includes("verify:enterprise-security-baseline")
    ),
    {
      path: deploymentDocPath
    }
  );

  pushResult(
    results,
    "deployment-doc-links-continuity-ledger",
    "Enterprise deployment runbook references the continuity ledger gate",
    Boolean(
      deploymentDoc?.includes("verify:enterprise-continuity-ledger") &&
        deploymentDoc.includes("cold-context resume") &&
        deploymentDoc.includes("protocol")
    ),
    {
      path: deploymentDocPath
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
