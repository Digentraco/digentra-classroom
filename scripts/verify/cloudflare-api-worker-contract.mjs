import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-api-worker-contract-report.json");
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const apiWorkerPath = path.join(rootDir, "cloudflare", "api-worker.ts");
const apiWorkerQueuePath = path.join(rootDir, "cloudflare", "api-worker", "aiOutboxQueue.ts");
const apiWorkerTestPath = path.join(rootDir, "cloudflare", "api-worker.test.ts");
const apiWorkerQueueTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxQueue.test.ts"
);
const packageJsonPath = path.join(rootDir, "package.json");

const forbiddenWorkerSecrets = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function hasOnlyHttpsOrigins(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .every((item) => {
      try {
        return new URL(item).protocol === "https:";
      } catch {
        return false;
      }
    });
}

function collectEnvVars(config, envName) {
  return config.env?.[envName]?.vars ?? {};
}

function collectHyperdriveBindings(config, envName) {
  return config.env?.[envName]?.hyperdrive ?? config.hyperdrive ?? [];
}

function collectQueueBindings(config, envName) {
  return config.env?.[envName]?.queues ?? config.queues ?? {
    consumers: [],
    producers: []
  };
}

function checkWranglerApiConfig(config) {
  const productionVars = collectEnvVars(config, "production");
  const stagingVars = collectEnvVars(config, "staging");
  const localVars = collectEnvVars(config, "local");
  const productionHyperdrive = collectHyperdriveBindings(config, "production");
  const productionQueues = collectQueueBindings(config, "production");
  const compatibilityDate = String(config.compatibility_date ?? "");
  const compatibilityDateOk = /^\d{4}-\d{2}-\d{2}$/.test(compatibilityDate)
    && compatibilityDate >= "2026-06-25";
  const flags = new Set(config.compatibility_flags ?? []);
  const allVars = [
    config.vars ?? {},
    productionVars,
    stagingVars,
    localVars
  ].flatMap((vars) => Object.keys(vars));
  const forbiddenVars = allVars.filter((key) => forbiddenWorkerSecrets.includes(key));
  const requiredProductionVars = [
    "ALLOWED_ORIGINS",
    "API_WORKER_ALLOWED_HOSTS",
    "API_WORKER_DEPLOYMENT_ID",
    "API_WORKER_FRAME_ANCESTORS",
    "API_WORKER_HSTS_MAX_AGE",
    "API_WORKER_RELEASE_CHANNEL",
    "API_WORKER_SECURITY_POLICY_ID",
    "APP_ENV",
    "DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA",
    "ENABLE_WORKER_AUDIT_LOG_READ_MODEL",
    "ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL",
    "ENABLE_WORKER_ACCESSIBILITY_READ_MODEL",
    "ENABLE_WORKER_ANALYTICS_READ_MODEL",
    "ENABLE_WORKER_AI_BUDGET_READ_MODEL",
    "ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL",
    "ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL",
    "ENABLE_WORKER_AI_JOBS_READ_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL",
    "ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL",
    "ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL",
    "ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION",
    "ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL",
    "ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL",
    "ENABLE_WORKER_CONTINUITY_READ_MODEL",
    "ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL",
    "ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL",
    "ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL",
    "ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL",
    "ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL",
    "ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL",
    "ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL",
    "ENABLE_WORKER_SUPPORT_SLA_READ_MODEL",
    "ENABLE_WORKER_USAGE_REPORT_READ_MODEL",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "REQUIRE_HYPERDRIVE",
    "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS"
  ];
  const missingProductionVars = requiredProductionVars.filter((key) => !productionVars[key]);
  const productionHasHyperdrive = productionHyperdrive.some(
    (binding) => binding?.binding === "HYPERDRIVE" && typeof binding.id === "string" && binding.id.trim()
  );
  const productionHasAiOutboxDispatchProducer = productionQueues.producers?.some(
    (binding) =>
      binding?.binding === "AI_OUTBOX_DISPATCH_QUEUE" &&
      binding.queue === "digentra-classroom-ai-outbox-dispatch"
  );
  const productionHasAiOutboxDispatchConsumer = productionQueues.consumers?.some(
    (consumer) =>
      consumer?.queue === "digentra-classroom-ai-outbox-dispatch" &&
      consumer.dead_letter_queue === "digentra-classroom-ai-outbox-dispatch-dlq" &&
      Number(consumer.max_batch_size) === 10 &&
      Number(consumer.max_batch_timeout) === 5 &&
      Number(consumer.max_retries) === 5 &&
      Number(consumer.retry_delay) === 300
  );
  if (
    config.main !== "cloudflare/api-worker.ts"
    || !compatibilityDateOk
    || !flags.has("nodejs_compat")
    || config.observability?.enabled !== true
    || Number(config.observability?.head_sampling_rate) <= 0
    || Number(config.observability?.head_sampling_rate) > 1
    || missingProductionVars.length
    || forbiddenVars.length
    || productionVars.APP_ENV !== "production"
    || productionVars.REQUIRE_HYPERDRIVE !== "true"
    || productionVars.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA !== "true"
    || productionVars.ENABLE_WORKER_AUDIT_LOG_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_BUDGET_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_JOBS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_USAGE_REPORT_READ_MODEL !== "false"
    || productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE !== "digentra-classroom-api"
    || productionVars.WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS !== "300"
    || !hasOnlyHttpsOrigins(productionVars.ALLOWED_ORIGINS)
    || !productionHasHyperdrive
    || !productionHasAiOutboxDispatchProducer
    || !productionHasAiOutboxDispatchConsumer
  ) {
    return failed("cloudflare-api-wrangler-config", {
      compatibilityDate,
      forbiddenVars,
      flags: [...flags],
      main: config.main,
      missingProductionVars,
      productionHasHyperdrive,
      productionHasAiOutboxDispatchConsumer,
      productionHasAiOutboxDispatchProducer,
      productionOriginsOk: hasOnlyHttpsOrigins(productionVars.ALLOWED_ORIGINS),
      auditLogReadModelEnabled:
        productionVars.ENABLE_WORKER_AUDIT_LOG_READ_MODEL,
      auditLogIntegrityReadModelEnabled:
        productionVars.ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL,
      accessibilityReadModelEnabled: productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL,
      analyticsReadModelEnabled: productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL,
      aiBudgetReadModelEnabled: productionVars.ENABLE_WORKER_AI_BUDGET_READ_MODEL,
      aiEvaluationRegressionsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL,
      aiJobSubmissionWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL,
      aiJobsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_JOBS_READ_MODEL,
      aiMediaAssetAccessReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL,
      aiMediaAssetLifecycleWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL,
      aiMediaAssetsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL,
      aiModelConfigsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL,
      aiOperationsEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL,
      aiOutboxClaimQueueEnqueueEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE,
      aiOutboxClaimWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL,
      aiOutboxDispatchQueueConsumerEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER,
      aiOutboxDispatchResultWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL,
      aiOutboxEventsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL,
      aiPolicyDecisionsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL,
      aiProviderDispatchExecutionEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION,
      aiProviderCredentialsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL,
      aiProviderObservabilityReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL,
      aiSafetyEvaluationsReadModelEnabled:
        productionVars.ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL,
      continuityReadModelEnabled: productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL,
      generatedResourcesReadModelEnabled:
        productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL,
      incidentQueueReadModelEnabled: productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL,
      launchWorkOrderQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      legalPrivacyReadModelEnabled: productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL,
      lmsSyncQueueReadModelEnabled: productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL,
      procurementReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL,
      reviewTaskQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      sessionTokenAudience: productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE,
      serviceHealthReadModelEnabled: productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      supportSlaReadModelEnabled: productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL,
      tenantDataCacheDisabled: productionVars.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA,
      usageReportReadModelEnabled: productionVars.ENABLE_WORKER_USAGE_REPORT_READ_MODEL,
      workerAiOutboxDispatchQueueRetryDelaySeconds:
        productionVars.WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS
    });
  }

  return passed("cloudflare-api-wrangler-config", {
    compatibilityDate,
    productionHosts: productionVars.API_WORKER_ALLOWED_HOSTS,
    productionHyperdriveBindings: productionHyperdrive.map((binding) => binding.binding),
    productionQueueConsumers: productionQueues.consumers?.map((consumer) => consumer.queue) ?? [],
    productionQueueProducers: productionQueues.producers?.map((producer) => producer.binding) ?? []
  });
}

function checkApiWorkerSource(source) {
  const requiredFragments = [
    "new Hono",
    "hono/cors",
    "hono/secure-headers",
    "HYPERDRIVE",
    "connectionString",
    "forbidden_worker_secret_binding",
    "DATABASE_URL",
    "tenant_data_hyperdrive_cache_must_be_disabled",
    "DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA",
    "c.executionCtx",
    "waitUntil",
    "/api/enterprise/health",
    "/api/enterprise/audit-log",
    "/api/enterprise/audit-log/integrity",
    "/api/enterprise/analytics",
    "/api/enterprise/reports/usage",
    "/api/enterprise/ai/budget",
    "/api/enterprise/ai/jobs",
    "/api/enterprise/ai/jobs/:id",
    "/api/enterprise/ai/media-assets",
    "/api/enterprise/ai/media-assets/:id",
    "/api/enterprise/ai/media-assets/:id/access",
    "/api/enterprise/ai/media-assets/:id/quarantine",
    "/api/enterprise/ai/model-configs",
    "/api/enterprise/ai/operations-evidence",
    "/api/enterprise/ai/outbox-events/:id/dispatch-result",
    "createApiWorkerEntrypoint",
    "AI_OUTBOX_DISPATCH_QUEUE",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER",
    "ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION",
    "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS",
    "ai_outbox_dispatch_queue_consumer_disabled",
    "ai_outbox_dispatch_queue_message_rejected",
    "ai_outbox_dispatch_queue_consumer_failed",
    "ai_outbox_claim_queue_enqueue_failed",
    "worker_ai_outbox_claim_queue_enqueue_binding_required",
    "queuedDispatchMessages",
    "enqueueAiOutboxDispatchQueueMessages",
    "recordAiOutboxDispatchResultFromQueueInPostgres",
    "aiOutboxDispatchQueueProviderNotConfigured",
    "message.ack",
    "message.retry",
    "/api/enterprise/ai/outbox-events",
    "/api/enterprise/ai/policy-decisions",
    "/api/enterprise/ai/provider-credentials",
    "/api/enterprise/ai/provider-observability",
    "/api/enterprise/ai/evaluation-regressions",
    "/api/enterprise/ai-safety/evaluations",
    "/api/enterprise/incidents",
    "/api/enterprise/launch-work-orders",
    "/api/enterprise/lms-sync-queue",
    "/api/enterprise/procurement-readiness",
    "/api/enterprise/review-tasks",
    "/api/enterprise/service-health",
    "/api/enterprise/continuity",
    "/api/enterprise/support-sla",
    "/api/enterprise/accessibility",
    "/api/enterprise/legal-privacy",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "enterprise_session_required",
    "enterprise_session_invalid",
    "enterprise_permission_denied",
    "workerSessionTokenHash",
    "FROM enterprise_sessions",
    "record_type = 'role_permission'",
    "analytics.read",
    "approval.review",
    "assignment.lms_sync",
    "audit.read",
    "implementation.manage",
    "resource.generate",
    "security.manage",
    "SELECT set_config('app.tenant_id', $1, true)",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_ai_budget_ledger",
    "enterprise_ai_model_configs",
    "jobs.created_at >= now() - ($2::int * interval '1 hour')",
    "configs.provider_key",
    "configs.modality",
    "enterprise_ai_generation_jobs",
    "INSERT INTO enterprise_ai_generation_jobs",
    "enterprise_api_idempotency_keys",
    "ai.generation.queued",
    "aiJobSubmissionOperationKey",
    "AND jobs.id::text = $2",
    "enterprise_media_assets",
    "AND assets.id::text = $2",
    "UPDATE enterprise_media_assets assets",
    "ai.media_asset.quarantined",
    "ai.media_asset.deleted",
    "enterprise_outbox_events",
    "aiOutboxEventsClaimSql",
    "aiOutboxDispatchSuccessSql",
    "aiOutboxDispatchFailureSql",
    "FOR UPDATE SKIP LOCKED",
    "events.status = 'processing'",
    "worker_ai_outbox_claim_write_model_route_disabled",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "ai_outbox_event_not_claimable",
    "enterprise_policy_decisions",
    "enterprise_ai_provider_credentials",
    "metadata ? 'aiSafetyEvaluationId'",
    "record_type = 'analytics_snapshot'",
    "FROM enterprise_resources resources",
    "content->>'source' = 'runtime:generation'",
    "record_type = 'plan_usage_snapshot'",
    "record_type = 'plan_limit_event'",
    "record_type = 'policy_violation'",
    "usageReportOpenPolicyViolationsCountSql",
    "COUNT(*)::int AS open_policy_violations",
    "occurred_at >= $2::timestamptz",
    "record_type = 'enterprise_incident'",
    "record_type = 'launch_work_order'",
    "record_type = 'review_task'",
    "FROM enterprise_organization_units unit",
    "settings.launchOperationsPolicy",
    "user_organization_unit_external_key",
    "ai_provider_failover_evidence",
    "record_type = 'lms_sync_run'",
    "record_type = 'service_health_check'",
    "record_type = ANY($2::text[])",
    "record_type = 'support_case'",
    "record_type = 'accessibility_artifact'",
    "record_type = 'legal_document'",
    "FROM enterprise_audit_log audit",
    "FROM enterprise_users users",
    "auditLogEntriesFromRows",
    "auditLogReadModelSql",
    "procurementTenantProfileSql",
    "continuity_backup",
    "restore_drill",
    "worker_audit_log_read_model_route_disabled",
    "worker_audit_log_integrity_read_model_route_disabled",
    "worker_analytics_read_model_route_disabled",
    "worker_generated_resources_read_model_route_disabled",
    "worker_usage_report_read_model_route_disabled",
    "generated_resources_unavailable",
    "usage_report_unavailable",
    "worker_ai_budget_read_model_route_disabled",
    "worker_ai_evaluation_regressions_read_model_route_disabled",
    "worker_ai_job_submission_write_model_route_disabled",
    "worker_ai_jobs_read_model_route_disabled",
    "worker_ai_media_asset_access_read_model_route_disabled",
    "worker_ai_media_asset_lifecycle_write_model_route_disabled",
    "worker_ai_media_assets_read_model_route_disabled",
    "invalid_path_parameter",
    "worker_ai_model_configs_read_model_route_disabled",
    "worker_ai_outbox_claim_write_model_route_disabled",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "worker_ai_outbox_events_read_model_route_disabled",
    "worker_ai_policy_decisions_read_model_route_disabled",
    "worker_ai_provider_credentials_read_model_route_disabled",
    "worker_ai_provider_observability_read_model_route_disabled",
    "worker_ai_safety_evaluations_read_model_route_disabled",
    "worker_continuity_read_model_route_disabled",
    "worker_incident_queue_read_model_route_disabled",
    "worker_launch_work_order_queue_read_model_route_disabled",
    "worker_support_sla_read_model_route_disabled",
    "worker_accessibility_read_model_route_disabled",
    "worker_ai_operations_evidence_read_model_route_disabled",
    "worker_legal_privacy_read_model_route_disabled",
    "worker_lms_sync_queue_read_model_route_disabled",
    "worker_procurement_readiness_read_model_route_disabled",
    "worker_review_task_queue_read_model_route_disabled",
    "FROM enterprise_operational_records",
    "audit_log_unavailable",
    "host_not_allowed",
    "Strict-Transport-Security"
  ];
  const missingFragments = requiredFragments.filter((fragment) => !source.includes(fragment));
  const unsafeFragments = [
    "process.env.DATABASE_URL",
    "passThroughOnException",
    "ctx.passThroughOnException"
  ].filter((fragment) => source.includes(fragment));

  if (missingFragments.length || unsafeFragments.length) {
    return failed("cloudflare-api-worker-source", {
      missingFragments,
      unsafeFragments
    });
  }

  return passed("cloudflare-api-worker-source", {
    readOnlyEndpoint: "/api/enterprise/health"
  });
}

function checkApiWorkerQueueBoundary(apiWorkerSource, queueSource, queueTestSource) {
  const requiredWorkerFragments = [
    "./api-worker/aiOutboxQueue",
    "aiOutboxDispatchQueueMessageFromBody",
    "type QueueBatchLike",
    "type QueueMessageLike"
  ];
  const requiredQueueFragments = [
    "export type QueueBindingLike",
    "sendBatch(",
    "export type AiOutboxDispatchQueueMessage",
    "export const aiOutboxDispatchQueueName",
    "aiOutboxDispatchQueueMessageFromEvent",
    "enqueueAiOutboxDispatchQueueMessages",
    "digentra-classroom-ai-outbox-dispatch",
    "digentra-classroom-ai-outbox-dispatch-dlq",
    "worker_ai_provider_dispatch_executor_not_configured",
    "AiOutboxDispatchQueueValidationError",
    "assertNoQueueSecretFields",
    "aiOutboxDispatchQueueMessageFromBody"
  ];
  const requiredQueueTestFragments = [
    "AI outbox dispatch Queue contract",
    "accepts only the Cloudflare Queue message fields needed by the consumer",
    "rejects secret-shaped fields anywhere in the Queue payload",
    "rejects future claim timestamps and invalid attempts",
    "converts claimed outbox events into minimal Queue messages",
    "sends claimed outbox events through Cloudflare Queue sendBatch"
  ];
  const forbiddenWorkerFragments = [
    "function aiOutboxDispatchQueueValidationError",
    "const aiOutboxDispatchQueueEventTypePattern",
    "const aiOutboxDispatchQueueName = \"digentra-classroom-ai-outbox-dispatch\""
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingQueueFragments = requiredQueueFragments.filter(
    (fragment) => !queueSource.includes(fragment)
  );
  const missingQueueTestFragments = requiredQueueTestFragments.filter(
    (fragment) => !queueTestSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingQueueFragments.length ||
    missingQueueTestFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-queue-boundary", {
      missingQueueFragments,
      missingQueueTestFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-queue-boundary", {
    boundary: path.relative(rootDir, apiWorkerQueuePath),
    tests: path.relative(rootDir, apiWorkerQueueTestPath)
  });
}

function checkApiWorkerTests(source) {
  const requiredFragments = [
    "forbidden_worker_secret_binding",
    "hyperdrive_binding_required",
    "tenant_data_hyperdrive_cache_must_be_disabled",
    "worker_read_model_route_disabled",
    "worker_audit_log_read_model_route_disabled",
    "worker_audit_log_integrity_read_model_route_disabled",
    "worker_analytics_read_model_route_disabled",
    "worker_usage_report_read_model_route_disabled",
    "worker_ai_budget_read_model_route_disabled",
    "worker_ai_evaluation_regressions_read_model_route_disabled",
    "worker_ai_job_submission_write_model_route_disabled",
    "worker_ai_jobs_read_model_route_disabled",
    "worker_ai_media_asset_access_read_model_route_disabled",
    "worker_ai_media_asset_lifecycle_write_model_route_disabled",
    "worker_ai_media_assets_read_model_route_disabled",
    "worker_ai_model_configs_read_model_route_disabled",
    "worker_ai_outbox_events_read_model_route_disabled",
    "worker_ai_policy_decisions_read_model_route_disabled",
    "worker_ai_provider_credentials_read_model_route_disabled",
    "worker_ai_provider_observability_read_model_route_disabled",
    "worker_ai_safety_evaluations_read_model_route_disabled",
    "worker_continuity_read_model_route_disabled",
    "worker_incident_queue_read_model_route_disabled",
    "worker_launch_work_order_queue_read_model_route_disabled",
    "worker_support_sla_read_model_route_disabled",
    "worker_accessibility_read_model_route_disabled",
    "worker_ai_operations_evidence_read_model_route_disabled",
    "worker_legal_privacy_read_model_route_disabled",
    "worker_lms_sync_queue_read_model_route_disabled",
    "worker_procurement_readiness_read_model_route_disabled",
    "worker_review_task_queue_read_model_route_disabled",
    "enterprise_session_required",
    "enterprise_session_invalid",
    "enterprise_permission_denied",
    "FROM enterprise_sessions",
    "record_type = 'role_permission'",
    "analytics.read",
    "approval.review",
    "assignment.lms_sync",
    "audit.read",
    "implementation.manage",
    "resource.generate",
    "security.manage",
    "SELECT set_config('app.tenant_id', $1, true)",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_ai_budget_ledger",
    "enterprise_ai_model_configs",
    "jobs.created_at >= now() - ($2::int * interval '1 hour')",
    "configs.provider_key",
    "configs.modality",
    "enterprise_ai_generation_jobs",
    "INSERT INTO enterprise_ai_generation_jobs",
    "enterprise_api_idempotency_keys",
    "ai.generation.queued",
    "AND jobs.id::text = $2",
    "enterprise_media_assets",
    "AND assets.id::text = $2",
    "UPDATE enterprise_media_assets assets",
    "ai.media_asset.quarantined",
    "ai.media_asset.deleted",
    "enterprise_outbox_events",
    "createApiWorkerEntrypoint",
    "digentra-classroom-ai-outbox-dispatch",
    "requires the Cloudflare Queue binding before claim mutation when claim enqueue is enabled",
    "enqueues claimed AI outbox events into the Cloudflare Queue producer binding",
    "returns Queue unavailable when enqueue fails after a successful claim commit",
    "queuedDispatchMessages",
    "ai_outbox_dispatch_queue_consumer_disabled",
    "worker_ai_provider_dispatch_executor_not_configured",
    "records AI outbox dispatch queue provider gaps as PostgreSQL retry transitions",
    "rolls back AI outbox dispatch queue database failures and retries the Queue message",
    "rejects invalid AI outbox dispatch queue messages before opening PostgreSQL",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "ai_outbox_dispatch_result_unavailable",
    "simulated AI outbox dispatch result failure",
    "enterprise_policy_decisions",
    "enterprise_ai_provider_credentials",
    "metadata ? 'aiSafetyEvaluationId'",
    "record_type = 'analytics_snapshot'",
    "FROM enterprise_resources resources",
    "content->>'source' = 'runtime:generation'",
    "record_type = 'plan_usage_snapshot'",
    "record_type = 'plan_limit_event'",
    "record_type = 'policy_violation'",
    "COUNT(*)::int AS open_policy_violations",
    "invalid_query_parameter",
    "record_type = 'enterprise_incident'",
    "record_type = 'launch_work_order'",
    "record_type = 'review_task'",
    "FROM enterprise_organization_units unit",
    "launchOperationsPolicy",
    "ai_provider_failover_evidence",
    "record_type = 'lms_sync_run'",
    "record_type = 'service_health_check'",
    "record_type = 'support_case'",
    "record_type = 'accessibility_artifact'",
    "record_type = 'legal_document'",
    "FROM enterprise_audit_log audit",
    "FROM enterprise_users users",
    "audit_log_unavailable",
    "audit_log_integrity_unavailable",
    "generated_resources_unavailable",
    "usage_report_unavailable",
    "ai_evaluation_regressions_unavailable",
    "ai_job_unavailable",
    "ai_jobs_unavailable",
    "ai_media_asset_access_unavailable",
    "ai_media_asset_lifecycle_unavailable",
    "ai_media_assets_unavailable",
    "ai_policy_decisions_unavailable",
    "ai_outbox_dispatch_result_unavailable",
    "ai_outbox_events_unavailable",
    "ai_provider_credentials_unavailable",
    "procurement_readiness_unavailable",
    "continuity_backup",
    "restore_drill",
    "ROLLBACK",
    "host_not_allowed",
    "waitUntil"
  ];
  const missingFragments = requiredFragments.filter((fragment) => !source.includes(fragment));

  if (missingFragments.length) {
    return failed("cloudflare-api-worker-tests", {
      missingFragments
    });
  }

  return passed("cloudflare-api-worker-tests");
}

function checkPackageScripts(packageJson) {
  const scripts = packageJson.scripts ?? {};
  const requiredScripts = [
    "dev:cloudflare-api",
    "deploy:cloudflare-api:dry-run",
    "verify:cloudflare-api-worker"
  ];
  const missingScripts = requiredScripts.filter((script) => !scripts[script]);
  const requiredDeps = ["hono", "pg"];
  const missingDeps = requiredDeps.filter((dep) => !packageJson.dependencies?.[dep]);

  if (missingScripts.length || missingDeps.length || !packageJson.devDependencies?.wrangler) {
    return failed("cloudflare-api-package-scripts", {
      missingDeps,
      missingScripts,
      wranglerConfigured: Boolean(packageJson.devDependencies?.wrangler)
    });
  }

  return passed("cloudflare-api-package-scripts");
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    wranglerSource,
    apiWorkerSource,
    apiWorkerQueueSource,
    apiWorkerTestSource,
    apiWorkerQueueTestSource,
    packageJsonSource
  ] =
    await Promise.all([
      fs.readFile(wranglerApiConfigPath, "utf8"),
      fs.readFile(apiWorkerPath, "utf8"),
      fs.readFile(apiWorkerQueuePath, "utf8"),
      fs.readFile(apiWorkerTestPath, "utf8"),
      fs.readFile(apiWorkerQueueTestPath, "utf8"),
      fs.readFile(packageJsonPath, "utf8")
    ]);
  const config = JSON.parse(stripJsonComments(wranglerSource));
  const packageJson = JSON.parse(packageJsonSource);
  const checks = [
    checkWranglerApiConfig(config),
    checkApiWorkerSource(apiWorkerSource),
    checkApiWorkerQueueBoundary(apiWorkerSource, apiWorkerQueueSource, apiWorkerQueueTestSource),
    checkApiWorkerTests(apiWorkerTestSource),
    checkPackageScripts(packageJson)
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    },
    checks
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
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
  process.exit(1);
});
