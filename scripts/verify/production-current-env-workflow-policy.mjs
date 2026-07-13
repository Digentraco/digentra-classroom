import { parse as parseYaml } from "yaml";

export const productionCurrentEnvWorkflowCheckName =
  "production-current-env-secret-manager-workflow-guard";

export const productionCurrentEnvWorkflowJobs = [
  "cloudflare-protected-deployment"
];

const requiredSecretRefs = new Map([
  ["CLOUDFLARE_API_TOKEN", "secrets.CLOUDFLARE_API_TOKEN"],
  ["DATABASE_BACKUP_ENCRYPTION_KEY", "secrets.PRODUCTION_DATABASE_BACKUP_ENCRYPTION_KEY"],
  ["DATABASE_BACKUP_URL", "secrets.PRODUCTION_DATABASE_BACKUP_URL"],
  ["DATABASE_MIGRATION_URL", "secrets.PRODUCTION_DATABASE_MIGRATION_URL"],
  ["DATABASE_RESTORE_ADMIN_URL", "secrets.PRODUCTION_DATABASE_RESTORE_ADMIN_URL"],
  ["DATABASE_RESTORE_URL", "secrets.PRODUCTION_DATABASE_RESTORE_URL"],
  ["DATABASE_ROLE_DRILL_URL", "secrets.PRODUCTION_DATABASE_ROLE_DRILL_URL"],
  ["DATABASE_SSL_CA_CERT", "secrets.PRODUCTION_DATABASE_SSL_CA_CERT"],
  ["DATABASE_URL", "secrets.PRODUCTION_DATABASE_URL"],
  ["CLERK_SECRET_KEY", "secrets.CLERK_SECRET_KEY"],
  ["CLERK_WEBHOOK_SECRET", "secrets.CLERK_WEBHOOK_SECRET"],
  ["ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET", "secrets.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET"],
  ["ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_JSON", "secrets.PRODUCTION_KMS_KEYRING_LIVE_EVIDENCE_JSON"],
  ["ENTERPRISE_METRICS_ACCESS_TOKEN", "secrets.ENTERPRISE_METRICS_ACCESS_TOKEN"],
  ["ENTERPRISE_SESSION_TOKEN_SECRET", "secrets.ENTERPRISE_SESSION_TOKEN_SECRET"],
  ["ENTERPRISE_SSO_JWT_PUBLIC_KEY", "secrets.ENTERPRISE_SSO_JWT_PUBLIC_KEY"],
  ["ENTERPRISE_SSO_JWKS_JSON", "secrets.ENTERPRISE_SSO_JWKS_JSON"],
  ["ENTERPRISE_SSO_LIVE_EVIDENCE_JWT", "secrets.ENTERPRISE_SSO_LIVE_EVIDENCE_JWT"],
  ["FAL_KEY", "secrets.FAL_KEY"],
  ["GEMINI_API_KEY", "secrets.GEMINI_API_KEY"],
  ["OPENAI_API_KEY", "secrets.OPENAI_API_KEY"]
]);

const requiredVarRefs = new Map([
  ["CLOUDFLARE_REQUIRED_REVIEWER_COUNT", "vars.CLOUDFLARE_REVIEWER_COUNT"],
  ["CLOUDFLARE_ROUTE_HOST", "vars.CLOUDFLARE_ROUTE_HOST"],
  ["CLOUDFLARE_ROUTE_PATTERN", "vars.CLOUDFLARE_ROUTE_PATTERN"],
  ["CLOUDFLARE_WORKER_NAME", "vars.CLOUDFLARE_WORKER_NAME"],
  ["CLOUDFLARE_ZONE_ID", "vars.CLOUDFLARE_ZONE_ID"],
  ["CLOUDFLARE_ZONE_ID_SHA256", "vars.CLOUDFLARE_ZONE_ID_SHA256"],
  ["CLOUDFLARE_ZONE_NAME", "vars.CLOUDFLARE_ZONE_NAME"],
  ["CORS_ALLOWED_ORIGINS", "vars.DIGENTRA_CLASSROOM_CORS_ALLOWED_ORIGINS"],
  ["ENTERPRISE_AI_OUTBOX_WEBHOOK_URL", "vars.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL"],
  ["ENTERPRISE_AI_WORKER_TENANTS", "vars.ENTERPRISE_AI_WORKER_TENANTS"],
  ["ENTERPRISE_INTEGRATION_ALLOWED_HOSTS", "vars.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS"],
  ["ENTERPRISE_RUNTIME_TENANT_ID", "vars.ENTERPRISE_RUNTIME_TENANT_ID"],
  ["ENTERPRISE_SSO_JWT_AUDIENCE", "vars.ENTERPRISE_SSO_JWT_AUDIENCE"],
  ["ENTERPRISE_SSO_JWT_ISSUER", "vars.ENTERPRISE_SSO_JWT_ISSUER"],
  ["ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID", "vars.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID"],
  ["CLERK_JWKS_URL", "vars.DIGENTRA_CLASSROOM_CLERK_JWKS_URL"],
  ["CLERK_JWT_ISSUER", "vars.DIGENTRA_CLASSROOM_CLERK_JWT_ISSUER"],
  ["EXPO_PUBLIC_API_BASE_URL", "vars.DIGENTRA_CLASSROOM_API_BASE_URL"],
  ["EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", "vars.DIGENTRA_CLASSROOM_CLERK_PUBLISHABLE_KEY"],
  ["EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL", "vars.DIGENTRA_CLASSROOM_SSO_HANDOFF_URL"]
]);

const requiredLiterals = new Map([
  ["AI_DEFAULT_IMAGE_PROVIDER", "openai"],
  ["AI_DEFAULT_MEDIA_PROVIDER", "fal"],
  ["AI_DEFAULT_MODEL3D_PROVIDER", "fal"],
  ["AI_DEFAULT_MULTIMODAL_PROVIDER", "fal"],
  ["AI_DEFAULT_TEXT_PROVIDER", "google"],
  ["AI_DEFAULT_VIDEO_PROVIDER", "fal"],
  ["AI_PROVIDER_BULKHEAD_MAX_CONCURRENT", "20"],
  ["AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD", "5"],
  ["AI_PROVIDER_CIRCUIT_OPEN_MS", "30000"],
  ["AI_PROVIDER_CIRCUIT_WINDOW_MS", "60000"],
  ["AI_PROVIDER_FAILOVER_ENABLED", "true"],
  ["AI_PROVIDER_FAILOVER_MAX_ATTEMPTS", "2"],
  ["AI_PROVIDER_ORDER", "google,openai,fal"],
  ["AI_PROVIDER_RETRY_BACKOFF_MS", "250"],
  ["AI_PROVIDER_RETRY_MAX_ATTEMPTS", "2"],
  ["AI_PROVIDER_TIMEOUT_MS", "60000"],
  ["APP_ENV", "production"],
  ["CLERK_JWT_AUDIENCE", "digentra-classroom-api"],
  ["CLOUDFLARE_ENV", "production"],
  ["CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH", "work/cloudflare-live-edge-evidence.json"],
  [
    "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
    "work/cloudflare-protected-deployment-evidence.json"
  ],
  ["DATABASE_BACKUP_RETENTION_DAYS", "35"],
  ["DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES", "60"],
  ["DATABASE_PITR_ENABLED", "true"],
  ["DATABASE_PITR_RPO_MINUTES", "15"],
  ["DATABASE_PITR_RTO_MINUTES", "30"],
  ["DATABASE_PRODUCT_DATABASE_NAME", "digentra_classroom"],
  ["DATABASE_RESTORE_DRILL_CADENCE_DAYS", "30"],
  ["DATABASE_SSL", "true"],
  ["DATABASE_SSL_REJECT_UNAUTHORIZED", "true"],
  ["DATABASE_WAL_ARCHIVE_ENABLED", "true"],
  ["DB_CONNECTION_TIMEOUT_MS", "5000"],
  ["DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "60000"],
  ["DB_IDLE_TIMEOUT_MS", "30000"],
  ["DB_LOCK_TIMEOUT_MS", "5000"],
  ["DB_BACKUP_ROLE", "digentra_backup"],
  ["DB_MIGRATION_ROLE", "digentra_migrator"],
  ["DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS", "60000"],
  ["DB_MIGRATION_LOCK_TIMEOUT_MS", "5000"],
  ["DB_MIGRATION_STATEMENT_TIMEOUT_MS", "300000"],
  ["DB_OWNER_ROLE", "digentra_owner"],
  ["DB_POOL_MAX", "20"],
  ["DB_RESTORE_ROLE", "digentra_restore"],
  ["DB_RUNTIME_ROLE", "digentra_app"],
  ["DB_STATEMENT_TIMEOUT_MS", "30000"],
  ["DEPLOYMENT_TARGET", "cloudflare-production"],
  ["ENTERPRISE_AUTH_PROVIDER", "clerk"],
  ["ENTERPRISE_AI_WORKER_ENABLED", "true"],
  ["ENTERPRISE_AI_WORKER_INTERVAL_MS", "15000"],
  ["ENTERPRISE_AI_WORKER_JOB_LIMIT", "25"],
  ["ENTERPRISE_AI_WORKER_OUTBOX_LIMIT", "50"],
  ["ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS", "true"],
  ["ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS", "60"],
  ["ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS", "300"],
  ["ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH", "work/enterprise-live-response-redaction-evidence.json"],
  ["ENTERPRISE_OBSERVABILITY_EVIDENCE_PATH", "work/enterprise-observability-evidence.json"],
  ["ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH", "work/enterprise-runtime-e2e-evidence.json"],
  [
    "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH",
    "work/enterprise-database-credential-isolation-evidence.json"
  ],
  [
    "ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_PATH",
    "work/enterprise-kms-keyring-live-evidence.json"
  ],
  [
    "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH",
    "work/enterprise-session-authority-live-evidence.json"
  ],
  ["ENTERPRISE_SESSION_TOKEN_AUDIENCE", "digentra-classroom-api"],
  ["ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH", "work/enterprise-signed-artifacts-evidence.json"],
  ["ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS", "RS256"],
  ["ENTERPRISE_SSO_JWT_TENANT_CLAIM", "digentra_tenant_id"],
  ["ENTERPRISE_STATE_BACKEND", "postgres"],
  ["FAL_MODEL3D_MODEL", "fal-ai/hunyuan3d-v21"],
  ["FAL_MULTIMODAL_MODEL", "fal-ai/any-llm"],
  ["FAL_VIDEO_MODEL", "fal-ai/veo3"],
  ["GEMINI_TEXT_MODEL", "gemini-3.5-flash"],
  ["LAUNCH_SLA_MONITOR_TIMEOUT_MS", "45000"],
  ["MOBILE_RELEASE_CHANNEL", "production"],
  ["NODE_ENV", "production"],
  ["OPENAI_IMAGE_MODEL", "gpt-image-2"],
  ["OPENAI_MODEL", "gpt-5.4"],
  ["RATE_LIMIT_STORE", "postgres"],
  ["REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE", "true"],
  ["REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE", "true"],
  ["REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE", "true"],
  ["REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS", "true"],
  ["REQUIRE_DB_ROLE_DRILL", "true"],
  ["REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_FRONTEND_AUTH_GATING_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_OBSERVABILITY_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_SESSION", "true"],
  ["REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE", "true"],
  ["REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS", "true"],
  ["REQUIRE_ENTERPRISE_SSO_JWT", "true"],
  ["REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM", "true"],
  ["REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE", "true"],
  ["REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH", "true"],
  ["REQUIRE_SIGNED_ENTERPRISE_SESSION", "true"],
  ["REQUIRE_TENANT_HEADER", "true"]
]);

function stringValue(value) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function effectiveEnv(job, step) {
  return {
    ...(isRecord(job?.env) ? job.env : {}),
    ...(isRecord(step?.env) ? step.env : {})
  };
}

function envIncludesReference(env, key, reference) {
  return stringValue(env[key]).includes(reference);
}

function envEquals(env, key, expected) {
  return stringValue(env[key]) === expected;
}

export function validateProductionCurrentEnvWorkflowSource(workflowSource) {
  const workflow = parseYaml(workflowSource);
  const jobs = isRecord(workflow?.jobs) ? workflow.jobs : {};
  const missingJobs = [];
  const missingCurrentEnvSteps = [];
  const missingSecretMappings = [];
  const missingVarMappings = [];
  const missingLiteralMappings = [];

  for (const jobName of productionCurrentEnvWorkflowJobs) {
    const job = jobs[jobName];

    if (!isRecord(job)) {
      missingJobs.push(jobName);
      continue;
    }

    const currentEnvStep = Array.isArray(job.steps)
      ? job.steps.find((step) =>
          isRecord(step) &&
          stringValue(step.run).includes("npm run verify:enterprise-production-config:env")
        )
      : undefined;

    if (!currentEnvStep) {
      missingCurrentEnvSteps.push(jobName);
      continue;
    }

    const env = effectiveEnv(job, currentEnvStep);

    for (const [key, reference] of requiredSecretRefs) {
      if (!envIncludesReference(env, key, reference)) {
        missingSecretMappings.push(`${jobName}:${key}->${reference}`);
      }
    }

    for (const [key, reference] of requiredVarRefs) {
      if (!envIncludesReference(env, key, reference)) {
        missingVarMappings.push(`${jobName}:${key}->${reference}`);
      }
    }

    for (const [key, expected] of requiredLiterals) {
      if (!envEquals(env, key, expected)) {
        missingLiteralMappings.push(`${jobName}:${key}=${expected}`);
      }
    }
  }

  return {
    missingCurrentEnvSteps,
    missingJobs,
    missingLiteralMappings,
    missingSecretMappings,
    missingVarMappings,
    valid:
      missingJobs.length === 0 &&
      missingCurrentEnvSteps.length === 0 &&
      missingSecretMappings.length === 0 &&
      missingVarMappings.length === 0 &&
      missingLiteralMappings.length === 0
  };
}
