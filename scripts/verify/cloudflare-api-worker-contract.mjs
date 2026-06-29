import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-api-worker-contract-report.json");
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const apiWorkerPath = path.join(rootDir, "cloudflare", "api-worker.ts");
const enterpriseApiContractPath = path.join(
  rootDir,
  "src",
  "features",
  "enterprise",
  "enterpriseApiContract.ts"
);
const apiWorkerQueuePath = path.join(rootDir, "cloudflare", "api-worker", "aiOutboxQueue.ts");
const apiWorkerSnapshotReadModelPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "snapshotReadModel.ts"
);
const apiWorkerTestPath = path.join(rootDir, "cloudflare", "api-worker.test.ts");
const apiWorkerQueueTestPath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "aiOutboxQueue.test.ts"
);
const packageJsonPath = path.join(rootDir, "package.json");
const serverApiDir = path.join(rootDir, "server", "api");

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

const expectedEnterpriseApiRouteCounts = {
  byMethod: {
    DELETE: 1,
    GET: 44,
    PATCH: 20,
    POST: 73,
    PUT: 3
  },
  missingWriteRoutes: 0,
  movedRoutes: 141,
  total: 141,
  workerDeclarations: 145,
  workerEffectiveRoutes: 148,
  workerOnlyRoutes: 7,
  workerByMethod: {
    DELETE: 1,
    GET: 44,
    PATCH: 20,
    POST: 73,
    PUT: 3
  }
};

const expectedWorkerApiRoutes = [
  "DELETE /api/enterprise/ai/media-assets/:id",
  "POST /api/generate-resource",
  "GET /api/enterprise/accessibility",
  "GET /api/enterprise/ai-safety/evaluations",
  "GET /api/enterprise/ai/budget",
  "GET /api/enterprise/ai/evaluation-regressions",
  "GET /api/enterprise/ai/jobs",
  "GET /api/enterprise/ai/jobs/:id",
  "GET /api/enterprise/ai/media-assets",
  "GET /api/enterprise/ai/media-assets/:id/access",
  "GET /api/enterprise/ai/model-configs",
  "GET /api/enterprise/ai/operations-evidence",
  "GET /api/enterprise/ai/outbox-events",
  "GET /api/enterprise/ai/policy-decisions",
  "GET /api/enterprise/ai/provider-credentials",
  "GET /api/enterprise/ai/provider-observability",
  "GET /api/enterprise/analytics",
  "GET /api/enterprise/audit-log",
  "GET /api/enterprise/audit-log/integrity",
  "GET /api/enterprise/continuity",
  "GET /api/enterprise/curriculum/coverage",
  "GET /api/enterprise/district-launch-console",
  "GET /api/enterprise/implementation-readiness",
  "GET /api/enterprise/implementation/launch-evidence",
  "GET /api/enterprise/incidents",
  "GET /api/enterprise/launch-work-orders",
  "GET /api/enterprise/legal-privacy",
  "GET /api/enterprise/lms-sync-queue",
  "GET /api/enterprise/procurement-readiness",
  "GET /api/enterprise/progress-analytics",
  "GET /api/enterprise/reports/renewal-evidence",
  "GET /api/enterprise/reports/trust-evidence",
  "GET /api/enterprise/reports/usage",
  "GET /api/enterprise/resources/generated",
  "GET /api/enterprise/review-tasks",
  "GET /api/enterprise/risk-register",
  "GET /api/enterprise/security/idp-directory-readiness",
  "GET /api/enterprise/security/sso-readiness",
  "GET /api/enterprise/service-health",
  "GET /api/enterprise/snapshot",
  "GET /api/enterprise/students/:studentId/assignments",
  "GET /api/enterprise/support-sla",
  "GET /api/enterprise/templates/:id/lineage",
  "GET /health",
  "GET /metrics",
  "GET /ready",
  "PATCH /api/enterprise/access-control/roles/:role",
  "PATCH /api/enterprise/access-control/users/:userId/roles",
  "PATCH /api/enterprise/roster/import-issues/:id",
  "PATCH /api/enterprise/admin-notifications/:id",
  "PATCH /api/enterprise/branding",
  "PATCH /api/enterprise/billing/plan",
  "PATCH /api/enterprise/compliance/policies/:id",
  "PATCH /api/enterprise/customer-success/milestones/:id",
  "PATCH /api/enterprise/export-policy",
  "PATCH /api/enterprise/incidents/:incidentId",
  "PATCH /api/enterprise/organization-units/:id",
  "PATCH /api/enterprise/security-policy",
  "PATCH /api/enterprise/sso",
  "PATCH /api/enterprise/templates/:id/governance",
  "PATCH /api/enterprise/implementation-checklist/:id",
  "PATCH /api/enterprise/data-governance/subject-requests/:id",
  "PATCH /api/enterprise/curriculum/standards/:id",
  "PATCH /api/enterprise/compliance/violations/:id/status",
  "PATCH /api/enterprise/launch-operations-policy",
  "PATCH /api/enterprise/launch-work-orders/:id",
  "POST /api/enterprise/compliance/violations/work-orders",
  "POST /api/enterprise/compliance/violations/:id/acknowledge",
  "POST /api/enterprise/data-governance/exports",
  "POST /api/enterprise/data-governance/retention-runs",
  "POST /api/enterprise/data-governance/subject-requests",
  "POST /api/enterprise/district-launch-console/actions",
  "POST /api/enterprise/implementation/activate",
  "POST /api/enterprise/implementation/sign-off",
  "POST /api/enterprise/implementation/launch-readiness-hardening",
  "POST /api/enterprise/implementation/launch-approval-hardening",
  "POST /api/enterprise/adoption/readiness-hardening",
  "POST /api/enterprise/renewal/readiness-hardening",
  "POST /api/enterprise/implementation/launch-approval/work-orders",
  "POST /api/enterprise/reports/exports",
  "POST /api/enterprise/customer-success/health-review",
  "POST /api/enterprise/classrooms",
  "POST /api/enterprise/curriculum/standards",
  "POST /api/enterprise/organization-units",
  "POST /api/enterprise/roster/imports",
  "POST /api/enterprise/roster/sync-jobs",
  "POST /api/enterprise/roster/sync-jobs/:id/run",
  "POST /api/enterprise/students",
  "POST /api/enterprise/teacher-seats",
  "POST /api/enterprise/templates",
  "POST /api/enterprise/templates/:id/assign",
  "POST /api/enterprise/templates/:id/use",
  "POST /api/enterprise/templates/:id/rollback",
  "POST /api/enterprise/templates/:id/versions",
  "POST /api/enterprise/workspace-mode",
  "POST /api/enterprise/incidents",
  "POST /api/enterprise/launch-work-orders/sla-monitor",
  "POST /api/enterprise/launch-work-orders/sla-review",
  "POST /api/enterprise/access-control/reviews/:id/complete",
  "POST /api/enterprise/access-control/reviews",
  "POST /api/enterprise/auth/accept-invitation",
  "POST /api/enterprise/auth/demo-session",
  "POST /api/enterprise/auth/sso-session",
  "POST /api/enterprise/users/:userId/deprovision",
  "POST /api/enterprise/invitations",
  "POST /api/enterprise/invitations/:id/revoke",
  "POST /api/enterprise/approvals",
  "POST /api/enterprise/approvals/:id/status",
  "POST /api/enterprise/ai/model-configs/:id/rollback",
  "POST /api/enterprise/ai/webhooks/fal",
  "PUT /api/enterprise/ai/provider-credentials",
  "PUT /api/enterprise/ai/model-configs",
  "POST /api/enterprise/ai/jobs",
  "POST /api/enterprise/ai/media-assets/:id/quarantine",
  "POST /api/enterprise/ai/outbox-events/dispatch",
  "POST /api/enterprise/ai/outbox-events/:id/retry",
  "POST /api/enterprise/assignments",
  "POST /api/enterprise/assignments/:id/delivery",
  "POST /api/enterprise/assignments/:id/lms-sync",
  "POST /api/enterprise/lms-sync-runs/:id/retry",
  "POST /api/enterprise/lms/readiness-hardening",
  "POST /api/enterprise/assignments/:id/submissions",
  "POST /api/enterprise/submissions/:id/review",
  "POST /api/enterprise/session-policy-exceptions/:id/status",
  "POST /api/enterprise/sessions/:id/policy-exception-approvals",
  "POST /api/enterprise/sessions/:id/revoke",
  "POST /api/enterprise/risk-register/remediation-plan",
  "POST /api/enterprise/security/access-review-hardening",
  "POST /api/enterprise/security/ai-safety-hardening",
  "POST /api/enterprise/security/data-governance-hardening",
  "POST /api/enterprise/security/idp-directory-hardening",
  "POST /api/enterprise/security/idp-directory-sync/events/:eventId/retry",
  "POST /api/enterprise/security/idp-directory-sync/webhook/:jobId",
  "POST /api/enterprise/security/idp-directory-sync",
  "POST /api/enterprise/security/idp-directory-sync/jobs",
  "POST /api/enterprise/security/idp-directory-sync/jobs/:jobId/run",
  "POST /api/enterprise/security/policy-readiness-hardening",
  "POST /api/enterprise/security/sso-hardening",
  "POST /api/enterprise/security/sso-claim-mappings",
  "POST /api/enterprise/security/sso-claims/evaluate",
  "PUT /api/enterprise/assignments/:id/rubric"
];

const expectedWorkerOnlyRoutes = [
  "GET /api/enterprise/health",
  "GET /api/healthz",
  "GET /api/readyz",
  "GET /healthz",
  "GET /readyz",
  "POST /api/enterprise/ai/outbox-events/:id/dispatch-result",
  "POST /api/enterprise/ai/outbox-events/claim"
];

const expectedWorkerMissingWriteRoutes = [];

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

function routeKey(route) {
  return `${route.method} ${route.path}`;
}

function sortUnique(values) {
  return [...new Set(values)].sort();
}

function routeMethodCounts(routes) {
  return routes.reduce((counts, route) => {
    counts[route.method] = (counts[route.method] ?? 0) + 1;
    return counts;
  }, {});
}

function countsMatch(actual, expected) {
  const methods = sortUnique([...Object.keys(actual), ...Object.keys(expected)]);

  return methods.every((method) => (actual[method] ?? 0) === (expected[method] ?? 0));
}

function listDiff(actual, expected) {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);

  return {
    added: actual.filter((item) => !expectedSet.has(item)),
    removed: expected.filter((item) => !actualSet.has(item))
  };
}

function duplicateValues(values) {
  const counts = new Map();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([value, count]) => ({ count, value }));
}

function parseEnterpriseApiContractRoutes(source) {
  return [...source.matchAll(/"method":\s*"(GET|POST|PATCH|PUT|DELETE)",[\s\S]*?"path":\s*"([^"]+)"/g)].map(
    (match) => ({
      method: match[1],
      path: match[2]
    })
  );
}

function collectExpressRoutes(sources) {
  return sources.flatMap(({ relativePath, source }) =>
    [...source.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g)].map((match) => ({
      file: relativePath,
      method: match[1].toUpperCase(),
      path: match[2]
    }))
  );
}

function collectHonoRoutes(source) {
  const constants = new Map(
    [...source.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*"([^"]+)";/g)].map((match) => [
      match[1],
      match[2]
    ])
  );
  const loopVariables = new Set();
  const loopRoutes = [];

  for (const match of source.matchAll(
    /for\s*\(\s*const\s+([A-Za-z_$][\w$]*)\s+of\s+\[([\s\S]*?)\]\s*\)\s*\{\s*app\.(get|post|put|patch|delete)\(\s*\1\b/g
  )) {
    const [, variableName, rawPaths, method] = match;
    loopVariables.add(variableName);

    for (const pathMatch of rawPaths.matchAll(/"([^"]+)"/g)) {
      loopRoutes.push({
        method: method.toUpperCase(),
        path: pathMatch[1]
      });
    }
  }

  const declarations = [...source.matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,\n]+)/g)].map(
    (match) => ({
      argument: match[2].trim(),
      method: match[1].toUpperCase()
    })
  );
  const directRoutes = [];
  const unresolvedArguments = [];

  for (const declaration of declarations) {
    const literal = declaration.argument.match(/^"([^"]+)"$/);

    if (literal) {
      directRoutes.push({
        method: declaration.method,
        path: literal[1]
      });
      continue;
    }

    if (constants.has(declaration.argument)) {
      directRoutes.push({
        method: declaration.method,
        path: constants.get(declaration.argument)
      });
      continue;
    }

    if (loopVariables.has(declaration.argument)) {
      continue;
    }

    unresolvedArguments.push(declaration);
  }

  return {
    declarations,
    routes: [...directRoutes, ...loopRoutes],
    unresolvedArguments
  };
}

async function readServerApiSources() {
  const entries = await fs.readdir(serverApiDir, { withFileTypes: true });
  const routeFiles = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.endsWith(".d.ts"))
    .sort();

  return Promise.all(
    routeFiles.map(async (name) => {
      const absolutePath = path.join(serverApiDir, name);

      return {
        absolutePath,
        relativePath: path.relative(rootDir, absolutePath),
        source: await fs.readFile(absolutePath, "utf8")
      };
    })
  );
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
    "ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL",
    "ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL",
    "ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL",
    "ENABLE_WORKER_ACCESSIBILITY_READ_MODEL",
    "ENABLE_WORKER_ANALYTICS_READ_MODEL",
    "ENABLE_WORKER_BRANDING_WRITE_MODEL",
    "ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL",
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
    "ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_CONTINUITY_READ_MODEL",
    "ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL",
    "ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL",
    "ENABLE_WORKER_GENERATE_RESOURCE_WRITE_MODEL",
    "ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL",
    "ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL",
    "ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL",
    "ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL",
    "ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_ADOPTION_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_RENEWAL_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL",
    "ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL",
    "ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL",
    "ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL",
    "ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL",
    "ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL",
    "ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL",
    "ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL",
    "ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL",
    "ENABLE_WORKER_RISK_REGISTER_READ_MODEL",
    "ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL",
    "ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL",
    "ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL",
    "ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL",
    "ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL",
    "ENABLE_WORKER_USER_ROLES_WRITE_MODEL",
    "ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL",
    "ENABLE_WORKER_SNAPSHOT_READ_MODEL",
    "ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_READINESS_READ_MODEL",
    "ENABLE_WORKER_SSO_WRITE_MODEL",
    "ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL",
    "ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL",
    "ENABLE_WORKER_SUPPORT_SLA_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "ENABLE_WORKER_USAGE_REPORT_READ_MODEL",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "REQUIRE_HYPERDRIVE",
    "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS",
    "WORKER_GENERATE_RESOURCE_TEXT_MODEL",
    "WORKER_GENERATE_RESOURCE_TEXT_PROVIDER"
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
    || productionVars.ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_BRANDING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL !== "false"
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
    || productionVars.ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RISK_REGISTER_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SNAPSHOT_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_READINESS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL !== "false"
    || productionVars.ENABLE_WORKER_USAGE_REPORT_READ_MODEL !== "false"
    || productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE !== "digentra-classroom-api"
    || productionVars.ENTERPRISE_METRICS_ACCESS_TOKEN !== undefined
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
      demoSessionWriteModelEnabled:
        productionVars.ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL,
      accessibilityReadModelEnabled: productionVars.ENABLE_WORKER_ACCESSIBILITY_READ_MODEL,
      analyticsReadModelEnabled: productionVars.ENABLE_WORKER_ANALYTICS_READ_MODEL,
      brandingWriteModelEnabled: productionVars.ENABLE_WORKER_BRANDING_WRITE_MODEL,
      compliancePolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL,
      customerSuccessMilestoneWriteModelEnabled:
        productionVars.ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL,
      tenantHealthReviewWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL,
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
      aiSafetyHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL,
      continuityReadModelEnabled: productionVars.ENABLE_WORKER_CONTINUITY_READ_MODEL,
      generatedResourcesReadModelEnabled:
        productionVars.ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL,
      incidentCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL,
      incidentQueueReadModelEnabled: productionVars.ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL,
      incidentUpdateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL,
      implementationReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL,
      districtLaunchConsoleReadModelEnabled:
        productionVars.ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL,
      launchEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL,
      launchReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL,
      launchApprovalHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL,
      launchApprovalWorkOrderWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL,
      launchWorkOrderSlaMonitorWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_MONITOR_WRITE_MODEL,
      launchWorkOrderSlaReviewWriteModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_SLA_REVIEW_WRITE_MODEL,
      launchWorkOrderQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL,
      legalPrivacyReadModelEnabled: productionVars.ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL,
      lmsSyncRetryWriteModelEnabled:
        productionVars.ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL,
      lmsReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL,
      lmsSyncQueueReadModelEnabled: productionVars.ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL,
      curriculumCoverageReadModelEnabled:
        productionVars.ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL,
      progressAnalyticsReadModelEnabled:
        productionVars.ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL,
      dataGovernanceHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL,
      policyReadinessHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL,
      procurementReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL,
      riskRegisterReadModelEnabled:
        productionVars.ENABLE_WORKER_RISK_REGISTER_READ_MODEL,
      riskRemediationPlanWriteModelEnabled:
        productionVars.ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL,
      reviewTaskQueueReadModelEnabled:
        productionVars.ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL,
      renewalEvidenceReadModelEnabled:
        productionVars.ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL,
      securityPolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL,
      tenantExportPolicyWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL,
      tenantPlanWriteModelEnabled:
        productionVars.ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL,
      workspaceModeWriteModelEnabled:
        productionVars.ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL,
      organizationUnitCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL,
      organizationUnitUpdateWriteModelEnabled:
        productionVars.ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL,
      classroomCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL,
      studentCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL,
      teacherSeatCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL,
      snapshotReadModelEnabled: productionVars.ENABLE_WORKER_SNAPSHOT_READ_MODEL,
      sessionTokenAudience: productionVars.ENTERPRISE_SESSION_TOKEN_AUDIENCE,
      metricsTokenInPlainVars: productionVars.ENTERPRISE_METRICS_ACCESS_TOKEN !== undefined,
      serviceHealthReadModelEnabled: productionVars.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      idpDirectoryHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL,
      idpDirectoryEventRetryWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL,
      idpDirectoryWebhookWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL,
      idpDirectorySyncJobRunWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL,
      idpDirectorySyncJobWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL,
      idpDirectorySyncWriteModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL,
      idpDirectoryReadinessReadModelEnabled:
        productionVars.ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL,
      invitationAcceptWriteModelEnabled:
        productionVars.ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL,
      invitationCreateWriteModelEnabled:
        productionVars.ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL,
      ssoClaimMappingWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL,
      ssoHardeningWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL,
      ssoReadinessReadModelEnabled: productionVars.ENABLE_WORKER_SSO_READINESS_READ_MODEL,
      ssoWriteModelEnabled: productionVars.ENABLE_WORKER_SSO_WRITE_MODEL,
      ssoClaimsEvaluationWriteModelEnabled:
        productionVars.ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL,
      userDeprovisionWriteModelEnabled:
        productionVars.ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL,
      studentAssignmentsReadModelEnabled:
        productionVars.ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL,
      supportSlaReadModelEnabled: productionVars.ENABLE_WORKER_SUPPORT_SLA_READ_MODEL,
      templateAssignmentWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL,
      templateGovernanceWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL,
      templateLineageReadModelEnabled: productionVars.ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL,
      templatePublishWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL,
      templateRollbackWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL,
      templateUseWriteModelEnabled: productionVars.ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL,
      templateVersionWriteModelEnabled:
        productionVars.ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL,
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
    "/health",
    "/ready",
    "/metrics",
    "/api/enterprise/health",
    "/api/enterprise/audit-log",
    "/api/enterprise/audit-log/integrity",
    "/api/enterprise/analytics",
    "/api/enterprise/snapshot",
    "/api/enterprise/risk-register",
    "/api/enterprise/implementation-readiness",
    "/api/enterprise/district-launch-console",
    "/api/enterprise/implementation/launch-evidence",
    "/api/enterprise/curriculum/coverage",
    "/api/enterprise/progress-analytics",
    "/api/enterprise/templates/:id/lineage",
    "/api/enterprise/students/:studentId/assignments",
    "/api/enterprise/reports/usage",
    "/api/enterprise/reports/renewal-evidence",
    "/api/enterprise/reports/trust-evidence",
    "/api/enterprise/security/idp-directory-readiness",
    "/api/enterprise/security/sso-readiness",
    "/api/enterprise/ai/budget",
    "/api/enterprise/ai/jobs",
    "/api/enterprise/ai/jobs/:id",
    "/api/enterprise/ai/webhooks/fal",
    "/api/enterprise/ai/media-assets",
    "/api/enterprise/ai/media-assets/:id",
    "/api/enterprise/ai/media-assets/:id/access",
    "/api/enterprise/ai/media-assets/:id/quarantine",
    "/api/enterprise/ai/model-configs",
    "/api/enterprise/ai/model-configs/:id/rollback",
    "/api/enterprise/ai/operations-evidence",
    "/api/enterprise/ai/outbox-events/dispatch",
    "/api/enterprise/ai/outbox-events/:id/retry",
    "/api/enterprise/ai/outbox-events/:id/dispatch-result",
    "createApiWorkerEntrypoint",
    "AI_OUTBOX_DISPATCH_QUEUE",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL",
    "ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER",
    "ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL",
    "ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL",
    "ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION",
    "ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL",
    "ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL",
    "FAL_WEBHOOK_SECRET",
    "verifyWorkerAiWebhookSignature",
    "sanitizeFalWebhookPayloadForPersistence",
    "processFalAiWebhookInPostgres",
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
    "/api/enterprise/branding",
    "/api/enterprise/export-policy",
    "ENABLE_WORKER_BRANDING_WRITE_MODEL",
    "schoolBrandingInputFromRequest",
    "schoolBrandingUpdateSql",
    "updateSchoolBrandingInPostgres",
    "worker_branding_write_model_route_disabled",
    "branding.updated",
    "branding_unavailable",
    "branding.manage",
    "ENABLE_WORKER_TENANT_EXPORT_POLICY_WRITE_MODEL",
    "tenantExportPolicyInputFromRequest",
    "tenantExportPolicyUpdateSql",
    "tenantExportPolicyFromRow",
    "updateTenantExportPolicyInPostgres",
    "worker_tenant_export_policy_write_model_route_disabled",
    "export.policy.updated",
    "tenant_export_policy_unavailable",
    "/api/enterprise/workspace-mode",
    "ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL",
    "workspaceModeInputFromRequest",
    "workspaceModeUserForUpdateSql",
    "workspaceModeUserUpdateSql",
    "updateWorkspaceModeInPostgres",
    "worker_workspace_mode_write_model_route_disabled",
    "workspace.mode.updated",
    "workspace_mode_unavailable",
    "workspace.manage",
    "ENABLE_WORKER_SECURITY_POLICY_WRITE_MODEL",
    "tenantSecurityPolicyInputFromRequest",
    "tenantSecurityPolicyForUpdateSql",
    "tenantSecurityPolicyUpdateSql",
    "updateTenantSecurityPolicyInPostgres",
    "worker_tenant_security_policy_write_model_route_disabled",
    "tenant.security.updated",
    "tenant_security_policy_unavailable",
    "security.manage",
    "ENABLE_WORKER_TENANT_PLAN_WRITE_MODEL",
    "tenantPlanInputFromRequest",
    "tenantPlanForUpdateSql",
    "tenantPlanUsageSql",
    "tenantPlanUpdateSql",
    "updateTenantPlanInPostgres",
    "worker_tenant_plan_write_model_route_disabled",
    "billing.plan.updated",
    "tenant_plan_unavailable",
    "billing.manage",
    "ENABLE_WORKER_ORGANIZATION_UNIT_CREATE_WRITE_MODEL",
    "organizationUnitDuplicateExternalKeySql",
    "organizationUnitInsertSql",
    "createOrganizationUnitInPostgres",
    "worker_organization_unit_create_write_model_route_disabled",
    "organization_unit.created",
    "organization_unit_create_unavailable",
    "ENABLE_WORKER_ORGANIZATION_UNIT_UPDATE_WRITE_MODEL",
    "organizationUnitUpdateInputFromRequest",
    "organizationUnitForUpdateSql",
    "organizationUnitParentSql",
    "organizationUnitUsageSql",
    "organizationUnitUpdateSql",
    "updateOrganizationUnitInPostgres",
    "worker_organization_unit_update_write_model_route_disabled",
    "organization_unit.updated",
    "organization_unit_update_unavailable",
    "workspace.manage",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "classroomCreateTeacherForUpdateSql",
    "classroomCreateInsertSql",
    "createClassroomInputFromRequest",
    "createClassroomInPostgres",
    "worker_classroom_create_write_model_route_disabled",
    "classroom.created",
    "classroom_create_unavailable",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "studentCreateClassroomForUpdateSql",
    "studentCreateActiveAssignmentsSql",
    "studentUserInsertSql",
    "studentClassroomCountUpdateSql",
    "createStudentInputFromRequest",
    "createStudentInPostgres",
    "student_classroom_organization_mismatch",
    "worker_student_create_write_model_route_disabled",
    "student.created",
    "student_create_unavailable",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "teacherSeatExistingUserForUpdateSql",
    "teacherSeatUserInsertSql",
    "createTeacherSeatInputFromRequest",
    "createTeacherSeatInPostgres",
    "worker_teacher_seat_create_write_model_route_disabled",
    "teacher.invited",
    "teacher_seat_create_unavailable",
    "roster.manage",
    "ENABLE_WORKER_COMPLIANCE_POLICY_WRITE_MODEL",
    "compliancePolicyRuleInputFromRequest",
    "compliancePolicyRuleForUpdateSql",
    "compliancePolicyOrganizationUnitCountSql",
    "updateCompliancePolicyRuleInPostgres",
    "worker_compliance_policy_write_model_route_disabled",
    "policy.rule.updated",
    "compliance_policy_unavailable",
    "ENABLE_WORKER_CUSTOMER_SUCCESS_MILESTONE_WRITE_MODEL",
    "customerSuccessMilestoneInputFromRequest",
    "validatedCustomerSuccessMilestoneId",
    "customerSuccessPlanForUpdateSql",
    "customerSuccessPlanFromRowForUpdate",
    "updateCustomerSuccessMilestoneInPostgres",
    "worker_customer_success_milestone_write_model_route_disabled",
    "success.milestone.updated",
    "customer_success_milestone_unavailable",
    "ENABLE_WORKER_TENANT_HEALTH_REVIEW_WRITE_MODEL",
    "tenantHealthForUpdateSql",
    "tenantHealthFromRowForUpdate",
    "reviewTenantHealthInPostgres",
    "worker_tenant_health_review_write_model_route_disabled",
    "tenant.health.reviewed",
    "tenant_health_review_unavailable",
    "/api/enterprise/sessions/:id/revoke",
    "/api/enterprise/sessions/:id/policy-exception-approvals",
    "/api/enterprise/session-policy-exceptions/:id/status",
    "/api/enterprise/approvals",
    "ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL",
    "approvalSubmissionTenantPolicySql",
    "workerPolicyDecisionInsertSql",
    "createApprovalSubmissionInPostgres",
    "ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL",
    "ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL",
    "ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL",
    "revokeEnterpriseSessionInPostgres",
    "createSessionPolicyExceptionApprovalInPostgres",
    "updateSessionPolicyExceptionStatusInPostgres",
    "enterpriseSessionRevokeSql",
    "sessionPolicyExceptionActiveApprovalForUpdateSql",
    "sessionPolicyExceptionApprovalForStatusForUpdateSql",
    "workerOperationalRecordUpsertSql",
    "session.revoked",
    "session.policy_exception.requested",
    "session.policy_exception.reviewed",
    "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
    "enterprise_session_required",
    "enterprise_session_invalid",
    "enterprise_permission_denied",
    "workerSessionTokenHash",
    "FROM enterprise_sessions",
    "record_type = 'role_permission'",
    "analytics.read",
    "approval.review",
    "approval.submit",
    "assignment.lms_sync",
    "audit.read",
    "implementation.manage",
    "resource.generate",
    "security.manage",
    "worker_template_assignment_write_model_route_disabled",
    "worker_template_rollback_write_model_route_disabled",
    "template_rollback_unavailable",
    "template.version.rollback",
    "worker_template_version_write_model_route_disabled",
    "SELECT set_config('app.tenant_id', $1, true)",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_ai_budget_ledger",
    "enterprise_ai_model_configs",
    "aiModelProviderUpsertSql",
    "aiModelConfigUpsertSql",
    "aiModelConfigReadbackSql",
    "aiModelConfigByIdForUpdateSql",
    "aiModelConfigPolicyRollbackUpdateSql",
    "aiModelConfigByIdReadbackSql",
    "worker_ai_model_config_policy_rollback_write_model_route_disabled",
    "ai_model_config_policy_rollback_unavailable",
    "modelPolicyRollback",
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
    "aiOutboxRetrySql",
    "aiOutboxEventsClaimSql",
    "aiOutboxDispatchSuccessSql",
    "aiOutboxDispatchFailureSql",
    "FOR UPDATE SKIP LOCKED",
    "events.status = 'processing'",
    "worker_ai_outbox_claim_write_model_route_disabled",
    "worker_ai_outbox_dispatch_write_model_route_disabled",
    "worker_ai_outbox_dispatch_queue_binding_required",
    "worker_ai_outbox_dispatch_result_write_model_route_disabled",
    "worker_ai_outbox_retry_write_model_route_disabled",
    "ai_outbox_event_not_claimable",
    "ai_outbox_event_not_retryable",
    "enterprise_policy_decisions",
    "enterprise_ai_provider_credentials",
    "aiProviderCredentialUpsertSql",
    "aiProviderCredentialPreviousForUpdateSql",
    "aiProviderCredentialDisablePreviousSql",
    "worker_ai_provider_credentials_write_model_route_disabled",
    "ai_provider_credentials_write_unavailable",
    "INSERT INTO enterprise_ai_provider_credentials",
    "metadata ? 'aiSafetyEvaluationId'",
    "record_type = 'analytics_snapshot'",
    "ENABLE_WORKER_RISK_REGISTER_READ_MODEL",
    "ENABLE_WORKER_RISK_REMEDIATION_PLAN_WRITE_MODEL",
    "riskRegisterTenantProfileSql",
    "riskRemediationTenantProfileForUpdateSql",
    "riskRegisterOperationalReadModelSql",
    "riskRegisterOperationalRecordTypes",
    "riskRemediationActiveAdminNotificationsForUpdateSql",
    "buildWorkerRiskRegister",
    "createRiskRemediationPlanInPostgres",
    "worker_risk_register_read_model_route_disabled",
    "worker_risk_remediation_plan_write_model_route_disabled",
    "risk_register_unavailable",
    "risk_remediation_plan_unavailable",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ssoClaimMappingInputFromRequest",
    "upsertSsoClaimMappingInPostgres",
    "worker_sso_claim_mapping_write_model_route_disabled",
    "sso.claim_mapping.upserted",
    "sso_claim_mapping_unavailable",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "hardenSsoReadinessInputFromRequest",
    "hardenSsoReadinessInPostgres",
    "worker_sso_hardening_write_model_route_disabled",
    "sso_hardening_write_model_rollback_failed",
    "sso_hardening_unavailable",
    "ENABLE_WORKER_SSO_CLAIMS_EVALUATION_WRITE_MODEL",
    "ssoClaimsTenantSettingsForUpdateSql",
    "ssoClaimsMappingsForUpdateSql",
    "evaluateSsoClaimsInputFromRequest",
    "evaluateSsoClaimsInPostgres",
    "worker_sso_claims_evaluation_write_model_route_disabled",
    "sso.claims.evaluated",
    "sso_claims_evaluation_unavailable",
    "ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL",
    "implementationReadinessReadModelSql",
    "implementationReadinessFromRow",
    "worker_implementation_readiness_read_model_route_disabled",
    "implementation_readiness_unavailable",
    "record_type = 'launch_readiness'",
    "ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL",
    "implementationChecklistItemForStatusForUpdateSql",
    "implementationChecklistItemFromOperationalRow",
    "worker_implementation_checklist_write_model_route_disabled",
    "implementation.step.updated",
    "implementation_checklist_unavailable",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL",
    "dataSubjectRequestCreateStudentForUpdateSql",
    "dataSubjectRequestCreateInputFromRequest",
    "createDataSubjectRequestInPostgres",
    "worker_data_subject_request_create_write_model_route_disabled",
    "data.subject_request.created",
    "data_subject_request_create_unavailable",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL",
    "dataSubjectRequestForStatusForUpdateSql",
    "dataSubjectRequestFromOperationalRow",
    "worker_data_subject_request_status_write_model_route_disabled",
    "data.subject_request.updated",
    "data_subject_request_status_unavailable",
    "ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL",
    "aiSafetyEvaluationsForHardeningForUpdateSql",
    "aiSafetyHardeningInputFromRequest",
    "hardenAiSafetyReadinessInPostgres",
    "worker_ai_safety_hardening_write_model_route_disabled",
    "ai_safety_hardening_write_model_rollback_failed",
    "ai_safety_hardening_unavailable",
    "ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL",
    "dataSubjectRequestsForHardeningForUpdateSql",
    "dataGovernanceHardeningInputFromRequest",
    "hardenDataGovernanceReadinessInPostgres",
    "worker_data_governance_hardening_write_model_route_disabled",
    "data_governance_hardening_write_model_rollback_failed",
    "data_governance_hardening_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "hardenIdpDirectoryReadinessInputFromRequest",
    "hardenIdpDirectoryReadinessInPostgres",
    "worker_idp_directory_hardening_write_model_route_disabled",
    "idp_directory_hardening_write_model_rollback_failed",
    "idp_directory_hardening_unavailable",
    "idp.directory_sync.run",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "idpDirectorySyncJobInputFromRequest",
    "upsertIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_write_model_route_disabled",
    "idp_directory_sync_job_write_model_rollback_failed",
    "idp_directory_sync_job_unavailable",
    "idp.directory_sync.scheduled",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "runIdpDirectorySyncJobInputFromRequest",
    "runIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_run_write_model_route_disabled",
    "idp_directory_sync_job_run_write_model_rollback_failed",
    "idp_directory_sync_job_run_unavailable",
    "idp.directory_event.queued",
    "/api/enterprise/security/idp-directory-sync/webhook/:jobId",
    "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY",
    "enterprise_idp_directory_webhook_secrets",
    "runIdpDirectoryWebhookInputFromRequest",
    "runIdpDirectoryWebhookInPostgres",
    "worker_idp_directory_webhook_write_model_route_disabled",
    "idp_directory_webhook_write_model_rollback_failed",
    "idp_directory_webhook_unavailable",
    "idp.directory_event.replay_ignored",
    "idp.directory_sync.webhook_received",
    "payload->>'webhookReplayKey' = $3",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "retryIdpDirectoryEventInputFromRequest",
    "runIdpDirectoryEventRetryInPostgres",
    "worker_idp_directory_event_retry_write_model_route_disabled",
    "idp_directory_event_retry_write_model_rollback_failed",
    "idp_directory_event_retry_unavailable",
    "idp.directory_event.retried",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "runIdpDirectorySyncInputFromRequest",
    "runIdpDirectorySyncInPostgres",
    "worker_idp_directory_sync_write_model_route_disabled",
    "idp_directory_sync_write_model_rollback_failed",
    "idp_directory_sync_unavailable",
    "ENABLE_WORKER_ROLE_PERMISSIONS_WRITE_MODEL",
    "rolePermissionForUpdateSql",
    "rolePermissionsInputFromRequest",
    "worker_role_permissions_write_model_route_disabled",
    "rbac.role_permissions.updated",
    "role_permissions_unavailable",
    "ENABLE_WORKER_USER_ROLES_WRITE_MODEL",
    "userRoleAccountForUpdateSql",
    "userRolesInputFromRequest",
    "worker_user_roles_write_model_route_disabled",
    "rbac.user_roles.updated",
    "user_roles_unavailable",
    "ENABLE_WORKER_USER_DEPROVISION_WRITE_MODEL",
    "userDeprovisionTargetForUpdateSql",
    "userDeprovisionInputFromRequest",
    "worker_user_deprovision_write_model_route_disabled",
    "teacher.deprovisioned",
    "user_deprovision_unavailable",
    "ENABLE_WORKER_ACCESS_REVIEW_CREATION_WRITE_MODEL",
    "accessReviewCountsSql",
    "accessReviewCreationInputFromRequest",
    "worker_access_review_creation_write_model_route_disabled",
    "access.review.created",
    "access_review_creation_unavailable",
    "ENABLE_WORKER_ACCESS_REVIEW_COMPLETION_WRITE_MODEL",
    "accessReviewForCompletionForUpdateSql",
    "accessReviewCompletionInputFromRequest",
    "worker_access_review_completion_write_model_route_disabled",
    "access.review.completed",
    "access_review_completion_unavailable",
    "ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL",
    "enterpriseInvitationForAcceptForUpdateSql",
    "acceptEnterpriseInvitationInputFromRequest",
    "worker_invitation_accept_write_model_route_disabled",
    "enterprise_invitation_accept_session_insert",
    "invitation.accepted",
    "session.created",
    "invitation_accept_unavailable",
    "ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL",
    "enterpriseInvitationCreateEmailLockSql",
    "createEnterpriseInvitationInputFromRequest",
    "worker_invitation_create_write_model_route_disabled",
    "invitation.created",
    "invitation_create_unavailable",
    "ENABLE_WORKER_INVITATION_REVOKE_WRITE_MODEL",
    "enterpriseInvitationForRevokeForUpdateSql",
    "emptyJsonObjectInputFromRequest",
    "worker_invitation_revoke_write_model_route_disabled",
    "invitation.revoked",
    "invitation_revoke_unavailable",
    "ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL",
    "runRosterImportInPostgres",
    "rosterImportRunForIdempotencyForUpdateSql",
    "worker_roster_import_write_model_route_disabled",
    "ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL",
    "rosterSyncJobRunOrganizationUnitsSql",
    "rosterSyncJobRunStaffSql",
    "rosterSyncJobRunClassroomsSql",
    "rosterSyncJobRunStudentsSql",
    "runRosterSyncJobInPostgres",
    "worker_roster_sync_job_run_write_model_route_disabled",
    "roster_sync_job_run_write_model_rollback_failed",
    "roster_sync_job_run_unavailable",
    "roster.import.applied",
    "roster.sync.run",
    "ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL",
    "curriculumStandardForUpdateSql",
    "curriculumStandardDuplicateCodeForUpdateSql",
    "curriculumStandardInputFromRequest",
    "worker_curriculum_standard_write_model_route_disabled",
    "curriculum.standard.updated",
    "curriculum_standard_unavailable",
    "ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL",
    "policyViolationForStatusForUpdateSql",
    "policyViolationStatusInputFromRequest",
    "worker_policy_violation_status_write_model_route_disabled",
    "worker_policy_violation_acknowledge_write_model_route_disabled",
    "ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL",
    "policyViolationsForWorkOrdersForUpdateSql",
    "policyViolationWorkOrdersInputFromRequest",
    "worker_policy_violation_work_order_write_model_route_disabled",
    "policy.violation.work_orders.created",
    "policy_violation_work_order_unavailable",
    "ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL",
    "policyReadinessHardeningInputFromRequest",
    "hardenPolicyReadinessInPostgres",
    "worker_policy_readiness_hardening_write_model_route_disabled",
    "policy_readiness_hardening_write_model_rollback_failed",
    "policy_readiness_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL",
    "launchReadinessHardeningInputFromRequest",
    "hardenLaunchReadinessInPostgres",
    "worker_launch_readiness_hardening_write_model_route_disabled",
    "launch.readiness.hardened",
    "launch_readiness_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL",
    "launchApprovalHardeningInputFromRequest",
    "hardenLaunchApprovalInPostgres",
    "worker_launch_approval_hardening_write_model_route_disabled",
    "launch.approval.hardened",
    "launch_approval_hardening_unavailable",
    "ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL",
    "launchApprovalWorkOrdersInputFromRequest",
    "worker_launch_approval_work_order_write_model_route_disabled",
    "launch.approval_work_orders.created",
    "launch_approval_work_order_unavailable",
    "ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL",
    "tenantLaunchActivationTenantProfileForUpdateSql",
    "tenantLaunchActivationInputFromRequest",
    "activateTenantLaunchInPostgres",
    "worker_tenant_launch_activation_write_model_route_disabled",
    "tenant.launch.activated",
    "tenant_launch_activation_unavailable",
    "ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL",
    "tenantLaunchSignOffInputFromRequest",
    "signOffTenantLaunchInPostgres",
    "worker_tenant_launch_sign_off_write_model_route_disabled",
    "tenant.launch.signed_off",
    "tenant_launch_sign_off_unavailable",
    "ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL",
    "districtLaunchUnitStatusUpdateSql",
    "districtLaunchUnitActionInputFromRequest",
    "worker_district_launch_unit_action_write_model_route_disabled",
    "district_launch.unit_action",
    "district_launch_unit_action_unavailable",
    "emptyJsonObjectInputFromRequest",
    "policy.violation.resolved",
    "policy.violation.acknowledged",
    "policy_violation_status_unavailable",
    "policy_violation_acknowledge_unavailable",
    "ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL",
    "districtLaunchOrganizationUnitsSql",
    "districtLaunchClassroomsSql",
    "buildWorkerDistrictLaunchConsole",
    "readDistrictLaunchConsoleFromPostgres",
    "worker_district_launch_console_read_model_route_disabled",
    "district_launch_console_unavailable",
    "ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL",
    "launchEvidenceTenantProfileSql",
    "launchEvidenceOperationalRecordTypes",
    "buildWorkerLaunchEvidencePacket",
    "readLaunchEvidenceFromPostgres",
    "worker_launch_evidence_read_model_route_disabled",
    "launch_evidence_unavailable",
    "report_export",
    "ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL",
    "ENABLE_WORKER_SNAPSHOT_READ_MODEL",
    "./api-worker/snapshotReadModel",
    "enterpriseSnapshotFromCoreAuthority",
    "readEnterpriseSnapshotCoreAuthorityFromPostgres",
    "worker_snapshot_read_model_failed",
    "worker_snapshot_read_model_unavailable",
    "worker_snapshot_read_model_route_disabled",
    "renewalEvidenceOperationalRecordTypes",
    "renewalEvidenceCustomerSuccessPlanSql",
    "buildWorkerRenewalEvidencePacket",
    "readRenewalEvidenceFromPostgres",
    "worker_renewal_evidence_read_model_route_disabled",
    "renewal_evidence_unavailable",
    "customer_success_plan",
    "ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL",
    "curriculumCoverageAssignmentsReadModelSql",
    "curriculumCoverageSubmissionRubricScoresReadModelSql",
    "curriculumCoverageCurriculumStandardsReadModelSql",
    "progressAnalyticsClassroomsReadModelSql",
    "progressAnalyticsStudentsReadModelSql",
    "progressAnalyticsAssignmentsReadModelSql",
    "progressAnalyticsSubmissionsReadModelSql",
    "progressAnalyticsCurriculumStandardsReadModelSql",
    "record_type = 'curriculum_standard'",
    "worker_progress_analytics_read_model_route_disabled",
    "progress_analytics_unavailable",
    "worker_curriculum_coverage_read_model_route_disabled",
    "curriculum_coverage_unavailable",
    "FROM enterprise_resources resources",
    "content->>'source' = 'runtime:generation'",
    "FROM enterprise_resource_templates templates",
    "FROM enterprise_assignments assignments",
    "template.assignment.created",
    "studentAssignmentsStudentReadModelSql",
    "studentAssignmentsReadModelSql",
    "FROM enterprise_users students",
    "assignments.settings->>'classroomId' = $2",
    "INSERT INTO enterprise_audit_log",
    "student.assignments.read",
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
    "record_type = 'sso_claim_mapping'",
    "ssoReadinessActiveStaffSessionsSql",
    "ssoReadinessAuditSignalsSql",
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
    "worker_generate_resource_write_model_route_disabled",
    "generateResourceInputFromRequest",
    "generateResourceInPostgres",
    "generatedResourceRuntimeInsertSql",
    "resource.generated",
    "worker_usage_report_read_model_route_disabled",
    "worker_student_assignments_read_model_route_disabled",
    "worker_template_lineage_read_model_route_disabled",
    "student_assignments_unavailable",
    "template_lineage_unavailable",
    "generated_resources_unavailable",
    "usage_report_unavailable",
    "worker_ai_budget_read_model_route_disabled",
    "worker_ai_evaluation_regressions_read_model_route_disabled",
    "worker_ai_job_submission_write_model_route_disabled",
    "worker_ai_jobs_read_model_route_disabled",
    "worker_ai_media_asset_access_read_model_route_disabled",
    "worker_ai_media_asset_lifecycle_write_model_route_disabled",
    "worker_ai_media_assets_read_model_route_disabled",
    "worker_ai_model_configs_write_model_route_disabled",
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
    "ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL",
    "worker_incident_create_write_model_route_disabled",
    "enterpriseIncidentCreateInputFromRequest",
    "createEnterpriseIncidentInPostgres",
    "incident.work_order.created",
    "incident.created",
    "worker_incident_queue_read_model_route_disabled",
    "ENABLE_WORKER_INCIDENT_UPDATE_WRITE_MODEL",
    "worker_incident_update_write_model_route_disabled",
    "incidentForUpdateSql",
    "updateEnterpriseIncidentInPostgres",
    "incident.runbook_step.updated",
    "incident.updated",
    "worker_launch_work_order_queue_read_model_route_disabled",
    "worker_launch_work_order_sla_monitor_write_model_route_disabled",
    "runLaunchSlaMonitorInPostgres",
    "launch_sla_digest",
    "launch.sla_monitor.run",
    "worker_launch_work_order_sla_review_write_model_route_disabled",
    "launchWorkOrderSlaReviewForUpdateSql",
    "reviewLaunchWorkOrderSlaInPostgres",
    "launch.work_order.sla_reviewed",
    "worker_support_sla_read_model_route_disabled",
    "worker_accessibility_read_model_route_disabled",
    "worker_ai_operations_evidence_read_model_route_disabled",
    "worker_legal_privacy_read_model_route_disabled",
    "worker_lms_sync_queue_read_model_route_disabled",
    "worker_policy_readiness_hardening_write_model_route_disabled",
    "worker_procurement_readiness_read_model_route_disabled",
    "worker_risk_register_read_model_route_disabled",
    "worker_implementation_readiness_read_model_route_disabled",
    "worker_review_task_queue_read_model_route_disabled",
    "ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL",
    "worker_approval_status_write_model_route_disabled",
    "approvalRequestForStatusForUpdateSql",
    "approvalReviewTasksForUpdateSql",
    "approvalTemplateStatusUpdateSql",
    "updateApprovalStatusInPostgres",
    "permission: \"approval.review\"",
    "approval_resource_governance_blocked",
    "approval.status.updated",
    "worker_idp_directory_readiness_read_model_route_disabled",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "hardenIdpDirectoryReadinessInputFromRequest",
    "hardenIdpDirectoryReadinessInPostgres",
    "worker_idp_directory_hardening_write_model_route_disabled",
    "idp_directory_hardening_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "idpDirectorySyncJobInputFromRequest",
    "upsertIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_write_model_route_disabled",
    "idp_directory_sync_job_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "runIdpDirectorySyncJobInputFromRequest",
    "runIdpDirectorySyncJobInPostgres",
    "worker_idp_directory_sync_job_run_write_model_route_disabled",
    "idp_directory_sync_job_run_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "retryIdpDirectoryEventInputFromRequest",
    "runIdpDirectoryEventRetryInPostgres",
    "worker_idp_directory_event_retry_write_model_route_disabled",
    "idp_directory_event_retry_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "runIdpDirectorySyncInputFromRequest",
    "runIdpDirectorySyncInPostgres",
    "worker_idp_directory_sync_write_model_route_disabled",
    "idp_directory_sync_unavailable",
    "worker_sso_readiness_read_model_route_disabled",
    "ENABLE_WORKER_SSO_WRITE_MODEL",
    "worker_sso_write_model_route_disabled",
    "sso_configuration_write_model_failed",
    "sso_configuration_unavailable",
    "sso.updated",
    "ENABLE_WORKER_SSO_SESSION_WRITE_MODEL",
    "worker_sso_session_write_model_route_disabled",
    "createSsoSessionInputFromRequest",
    "resolveWorkerSsoSessionInput",
    "verifyWorkerSsoJwt",
    "ENTERPRISE_SSO_JWKS_JSON",
    "ssoSessionTenantProfileForUpdateSql",
    "createEnterpriseSsoSessionInPostgres",
    "enterpriseSsoSessionUserUpsertSql",
    "enterpriseSsoSessionInsertSql",
    "sso_session_write_model_rollback_failed",
    "session.blocked",
    "session.created",
    "sso.claims.evaluated",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ssoClaimMappingInputFromRequest",
    "upsertSsoClaimMappingInPostgres",
    "worker_sso_claim_mapping_write_model_route_disabled",
    "sso_claim_mapping_write_model_rollback_failed",
    "sso_claim_mapping_unavailable",
    "sso.claim_mapping.upserted",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "hardenSsoReadinessInputFromRequest",
    "hardenSsoReadinessInPostgres",
    "worker_sso_hardening_write_model_route_disabled",
    "sso_hardening_write_model_rollback_failed",
    "sso_hardening_unavailable",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "worker_template_governance_write_model_route_disabled",
    "templateGovernanceTemplateForUpdateSql",
    "templateGovernanceTemplateUpdateSql",
    "updateTemplateGovernanceInPostgres",
    "permission: \"template.publish\"",
    "template.governance.updated",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "worker_template_publish_write_model_route_disabled",
    "templatePublishApprovalForUpdateSql",
    "templatePublishInsertSql",
    "publishTemplateFromApprovalInPostgres",
    "template.published",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "worker_template_use_write_model_route_disabled",
    "templateUseTemplateUpdateSql",
    "recordTemplateUseInPostgres",
    "permission: \"resource.generate\"",
    "template.used",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "worker_template_assignment_write_model_route_disabled",
    "createTemplateAssignmentInPostgres",
    "templateAssignmentResourceInsertSql",
    "templateAssignmentInsertSql",
    "permission: \"assignment.create\"",
    "template.assignment.created",
    "assignment.created",
    "ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL",
    "worker_assignment_create_write_model_route_disabled",
    "createAssignmentInPostgres",
    "assignmentCreationInputFromRequest",
    "templateAssignmentClassroomForUpdateSql",
    "templateAssignmentResourceInsertSql",
    "templateAssignmentInsertSql",
    "permission: \"assignment.create\"",
    "assignment.created",
    "ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL",
    "worker_assignment_delivery_write_model_route_disabled",
    "assignmentDeliveryAssignmentForUpdateSql",
    "assignmentDeliveryUpdateSql",
    "updateAssignmentDeliveryInPostgres",
    "permission: \"assignment.create\"",
    "assignment.delivery.updated",
    "ENABLE_WORKER_ASSIGNMENT_LMS_SYNC_WRITE_MODEL",
    "worker_assignment_lms_sync_write_model_route_disabled",
    "assignmentLmsSyncAssignmentForUpdateSql",
    "assignmentLmsSyncUpdateSql",
    "syncAssignmentToLmsInPostgres",
    "permission: \"assignment.lms_sync\"",
    "assignment.lms_synced",
    "lms_sync_run",
    "ENABLE_WORKER_LMS_SYNC_RETRY_WRITE_MODEL",
    "worker_lms_sync_retry_write_model_route_disabled",
    "lmsSyncRunForRetryForUpdateSql",
    "retryLmsSyncRunInPostgres",
    "assignment.lms_sync.retry",
    "lms_sync_run_retry_limit_reached",
    "ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL",
    "worker_lms_readiness_hardening_write_model_route_disabled",
    "lmsReadinessRetryableRunsForUpdateSql",
    "hardenLmsReadinessInPostgres",
    "lms.readiness_hardened",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "worker_assignment_rubric_write_model_route_disabled",
    "assignmentRubricAssignmentForUpdateSql",
    "assignmentRubricUpdateSql",
    "upsertAssignmentRubricInPostgres",
    "permission: \"assignment.review\"",
    "assignment.rubric.updated",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_WRITE_MODEL",
    "worker_assignment_submission_write_model_route_disabled",
    "assignmentSubmissionAssignmentForUpdateSql",
    "assignmentSubmissionStudentForUpdateSql",
    "assignmentSubmissionInsertSql",
    "assignmentSubmissionAssignmentUpdateSql",
    "createAssignmentSubmissionInPostgres",
    "permission: \"student.access\"",
    "assignment.submission.created",
    "ENABLE_WORKER_ASSIGNMENT_SUBMISSION_REVIEW_WRITE_MODEL",
    "worker_assignment_submission_review_write_model_route_disabled",
    "assignmentSubmissionReviewForUpdateSql",
    "assignmentSubmissionReviewUpdateSql",
    "reviewAssignmentSubmissionInPostgres",
    "permission: \"assignment.review\"",
    "assignment.submission.reviewed",
    "enterprise_assignments",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "worker_template_rollback_write_model_route_disabled",
    "rollbackTemplateVersionInPostgres",
    "template_rollback_unavailable",
    "template.version.rollback",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "worker_template_version_write_model_route_disabled",
    "templateVersionTemplateUpdateSql",
    "createTemplateVersionInPostgres",
    "template.version.created",
    "worker_trust_evidence_read_model_route_disabled",
    "ENTERPRISE_METRICS_ACCESS_TOKEN",
    "metrics_access_token_not_configured",
    "WWW-Authenticate",
    "SELECT 1::int AS ok",
    "worker_database_readiness_unavailable",
    "ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL",
    "ENABLE_WORKER_SSO_READINESS_READ_MODEL",
    "ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL",
    "ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ASSIGNMENT_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_GOVERNANCE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL",
    "ENABLE_WORKER_TEMPLATE_PUBLISH_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_ROLLBACK_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_USE_WRITE_MODEL",
    "ENABLE_WORKER_TEMPLATE_VERSION_WRITE_MODEL",
    "ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL",
    "ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL",
    "FROM enterprise_operational_records",
    "idp_directory_sync_job",
    "enterprise.read",
    "student.access",
    "assignment.review",
    "reports.export",
    "idp_directory_readiness_unavailable",
    "trust_evidence_unavailable",
    "sso_readiness_unavailable",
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

function checkApiWorkerRouteInventory(apiWorkerSource, enterpriseApiContractSource, serverApiSources) {
  const canonicalRoutes = parseEnterpriseApiContractRoutes(enterpriseApiContractSource);
  const serverRoutes = collectExpressRoutes(serverApiSources);
  const workerInventory = collectHonoRoutes(apiWorkerSource);
  const workerRoutes = workerInventory.routes;
  const serverKeys = sortUnique(serverRoutes.map(routeKey));
  const canonicalKeys = sortUnique(canonicalRoutes.map(routeKey));
  const workerKeys = sortUnique(workerRoutes.map(routeKey));
  const serverRouteDiff = listDiff(serverKeys, canonicalKeys);
  const canonicalSet = new Set(canonicalKeys);
  const workerSet = new Set(workerKeys);
  const movedRoutes = canonicalKeys.filter((key) => workerSet.has(key));
  const missingRoutes = canonicalKeys.filter((key) => !workerSet.has(key));
  const missingReadRoutes = missingRoutes.filter((key) => key.startsWith("GET "));
  const missingWriteRoutes = missingRoutes.filter((key) => !key.startsWith("GET "));
  const workerOnlyRoutes = workerKeys.filter((key) => !canonicalSet.has(key));
  const workerRouteDiff = listDiff(movedRoutes, expectedWorkerApiRoutes);
  const workerOnlyRouteDiff = listDiff(workerOnlyRoutes, expectedWorkerOnlyRoutes);
  const missingWriteDiff = listDiff(missingWriteRoutes, expectedWorkerMissingWriteRoutes);
  const canonicalByMethod = routeMethodCounts(canonicalRoutes);
  const movedByMethod = routeMethodCounts(
    movedRoutes.map((key) => {
      const [method, ...routeParts] = key.split(" ");

      return {
        method,
        path: routeParts.join(" ")
      };
    })
  );
  const duplicateCanonicalRoutes = duplicateValues(canonicalRoutes.map(routeKey));
  const duplicateServerRoutes = duplicateValues(serverRoutes.map(routeKey));
  const duplicateWorkerRoutes = duplicateValues(workerRoutes.map(routeKey));
  const serverByMethod = routeMethodCounts(
    serverKeys.map((key) => {
      const [method, ...routeParts] = key.split(" ");

      return {
        method,
        path: routeParts.join(" ")
      };
    })
  );
  const failures = {
    canonicalCountDrift: canonicalRoutes.length !== expectedEnterpriseApiRouteCounts.total,
    canonicalMethodDrift: !countsMatch(canonicalByMethod, expectedEnterpriseApiRouteCounts.byMethod),
    duplicateCanonicalRoutes,
    duplicateServerRoutes,
    duplicateWorkerRoutes,
    serverRoutesAdded: serverRouteDiff.added,
    serverRoutesRemoved: serverRouteDiff.removed,
    missingReadRoutes,
    missingWriteCountDrift:
      missingWriteRoutes.length !== expectedEnterpriseApiRouteCounts.missingWriteRoutes,
    missingWriteRoutesAdded: missingWriteDiff.added,
    missingWriteRoutesRemoved: missingWriteDiff.removed,
    movedCountDrift: movedRoutes.length !== expectedEnterpriseApiRouteCounts.movedRoutes,
    movedMethodDrift: !countsMatch(movedByMethod, expectedEnterpriseApiRouteCounts.workerByMethod),
    unresolvedWorkerRouteArguments: workerInventory.unresolvedArguments,
    workerDeclarationCountDrift:
      workerInventory.declarations.length !== expectedEnterpriseApiRouteCounts.workerDeclarations,
    workerEffectiveRouteCountDrift:
      workerRoutes.length !== expectedEnterpriseApiRouteCounts.workerEffectiveRoutes,
    workerOnlyCountDrift: workerOnlyRoutes.length !== expectedEnterpriseApiRouteCounts.workerOnlyRoutes,
    workerOnlyRoutesAdded: workerOnlyRouteDiff.added,
    workerOnlyRoutesRemoved: workerOnlyRouteDiff.removed,
    workerRoutesAdded: workerRouteDiff.added,
    workerRoutesRemoved: workerRouteDiff.removed
  };
  const hasFailure =
    failures.canonicalCountDrift ||
    failures.canonicalMethodDrift ||
    failures.duplicateCanonicalRoutes.length > 0 ||
    failures.duplicateServerRoutes.length > 0 ||
    failures.duplicateWorkerRoutes.length > 0 ||
    failures.serverRoutesAdded.length > 0 ||
    failures.serverRoutesRemoved.length > 0 ||
    failures.missingReadRoutes.length > 0 ||
    failures.missingWriteCountDrift ||
    failures.missingWriteRoutesAdded.length > 0 ||
    failures.missingWriteRoutesRemoved.length > 0 ||
    failures.movedCountDrift ||
    failures.movedMethodDrift ||
    failures.unresolvedWorkerRouteArguments.length > 0 ||
    failures.workerDeclarationCountDrift ||
    failures.workerEffectiveRouteCountDrift ||
    failures.workerOnlyCountDrift ||
    failures.workerOnlyRoutesAdded.length > 0 ||
    failures.workerOnlyRoutesRemoved.length > 0 ||
    failures.workerRoutesAdded.length > 0 ||
    failures.workerRoutesRemoved.length > 0;
  const details = {
    canonicalByMethod,
    canonicalRoutes: canonicalRoutes.length,
    missingReadRoutes,
    missingWriteRoutes,
    missingWrites: missingWriteRoutes.length,
    movedByMethod,
    movedRoutes: movedRoutes.length,
    serverByMethod,
    serverContractRoutesAdded: serverRouteDiff.added,
    serverContractRoutesRemoved: serverRouteDiff.removed,
    serverSourceFiles: serverApiSources.length,
    serverSourceRoutes: serverKeys.length,
    workerDeclarations: workerInventory.declarations.length,
    workerEffectiveRoutes: workerRoutes.length,
    workerOnlyRouteList: workerOnlyRoutes,
    workerOnlyRoutes: workerOnlyRoutes.length
  };

  if (hasFailure) {
    return failed("cloudflare-api-worker-route-inventory", {
      ...details,
      failures
    });
  }

  return passed("cloudflare-api-worker-route-inventory", details);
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

function checkApiWorkerSnapshotBoundary(apiWorkerSource, snapshotSource) {
  const requiredWorkerFragments = [
    "./api-worker/snapshotReadModel",
    "enterpriseSnapshotFromCoreAuthority",
    "readEnterpriseSnapshotCoreAuthorityFromPostgres",
    "const snapshot = enterpriseSnapshotFromCoreAuthority(snapshotAuthority)",
    "createAuthorizationError",
    "sessionTokenHash: workerSessionTokenHash",
    "tenantExternalKeyToUuid: workerLegacyIdToUuid"
  ];
  const requiredSnapshotFragments = [
    "export function enterpriseSnapshotFromCoreAuthority",
    "export const snapshotTenantCoreReadModelSql",
    "export const snapshotOrganizationUnitsCoreReadModelSql",
    "export const snapshotUsersCoreReadModelSql",
    "export const snapshotSessionsCoreReadModelSql",
    "export const snapshotClassroomsCoreReadModelSql",
    "export const snapshotInvitationsCoreReadModelSql",
    "export const snapshotAccessReviewsCoreReadModelSql",
    "export const snapshotResourcesCoreReadModelSql",
    "export const snapshotTemplatesCoreReadModelSql",
    "export const snapshotAssignmentsCoreReadModelSql",
    "export const snapshotStudentSubmissionsCoreReadModelSql",
    "export const snapshotApprovalsOperationalReadModelSql",
    "export const snapshotAnalyticsOperationalReadModelSql",
    "export const snapshotCurriculumStandardsOperationalReadModelSql",
    "export const snapshotLmsSyncRunsOperationalReadModelSql",
    "export const snapshotSsoClaimMappingsOperationalReadModelSql",
    "export const snapshotIdpDirectoryOperationalReadModelSql",
    "export const snapshotRosterOperationalReadModelSql",
    "export const snapshotOperationsEvidenceOperationalReadModelSql",
    "export const snapshotComplianceEvidenceOperationalReadModelSql",
    "export const snapshotDataGovernanceBillingOperationalReadModelSql",
    "export const snapshotRolePermissionsOperationalReadModelSql",
    "export const snapshotPolicyViolationsOperationalReadModelSql",
    "export const snapshotCompliancePoliciesOperationalReadModelSql",
    "export const snapshotIntegrationsCoreReadModelSql",
    "export const snapshotAiSafetyEvaluationsCoreReadModelSql",
    "export const snapshotPolicyDecisionsCoreReadModelSql",
    "FROM enterprise_tenants",
    "FROM enterprise_organization_units unit",
    "FROM enterprise_users users",
    "FROM enterprise_sessions sessions",
    "FROM enterprise_classrooms classrooms",
    "FROM enterprise_invitations invitations",
    "FROM enterprise_access_reviews reviews",
    "FROM enterprise_resources resources",
    "FROM enterprise_resource_templates templates",
    "FROM enterprise_assignments assignments",
    "FROM enterprise_student_submissions submissions",
    "FROM enterprise_operational_records",
    "FROM enterprise_integrations",
    "FROM enterprise_ai_generation_jobs jobs",
    "FROM enterprise_policy_decisions decisions",
    "snapshotCurrentUserFromUserRows",
    "snapshot_current_user_authority_missing",
    "snapshot_current_user_role_authority_mismatch",
    "userExternalKey",
    "record_type = 'approval_request'",
    "record_type = 'analytics_snapshot'",
    "record_type = 'curriculum_standard'",
    "record_type = 'lms_sync_run'",
    "record_type = 'sso_claim_mapping'",
    "record_type = ANY($2::text[])",
    "snapshotIdpDirectoryOperationalRecordTypes",
    "idp_directory_sync_run",
    "idp_directory_sync_job",
    "idp_directory_event",
    "snapshotRosterOperationalRecordTypes",
    "roster_import_run",
    "roster_sync_job",
    "roster_sync_run",
    "roster_import_issue",
    "snapshotOperationsEvidenceOperationalRecordTypes",
    "service_health_check",
    "continuity_backup",
    "restore_drill",
    "snapshotComplianceEvidenceOperationalRecordTypes",
    "legal_document",
    "support_case",
    "accessibility_artifact",
    "snapshotDataGovernanceBillingOperationalRecordTypes",
    "plan_usage_snapshot",
    "plan_limit_event",
    "data_export",
    "report_export",
    "data_retention_run",
    "data_subject_request",
    "record_type = 'role_permission'",
    "record_type = 'policy_violation'",
    "record_type = 'compliance_policy'",
    "metadata ? 'aiSafetyEvaluationId'",
    "integration_type = 'lms'",
    "owners.external_key AS owner_external_key",
    "requesters.external_key AS requested_by_external_key",
    "actors.external_key AS actor_external_key",
    "resources.external_key AS resource_external_key",
    "assignments.external_key AS assignment_external_key",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "has_created_by_reference",
    "has_reviewer_reference",
    "SELECT set_config('app.tenant_id', $1, true)",
    "permission: \"enterprise.read\"",
    "snapshot_tenant_core_authority_invalid",
    "snapshotBrandingFromTenantRow",
    "snapshotExportPolicyFromTenantRow",
    "snapshotLaunchOperationsPolicyFromTenantRow",
    "snapshotSecurityPolicyFromTenantRow",
    "snapshotSsoFromTenantRow",
    "snapshot_tenant_branding",
    "snapshot_tenant_export_policy",
    "snapshot_tenant_launch_operations_policy",
    "snapshot_tenant_security_policy",
    "snapshot_tenant_sso",
    "snapshot_sso_provider",
    "snapshot_security_policy_data_retention_days",
    "snapshot_organization_unit_core_authority_missing",
    "snapshot_organization_unit_core_authority_invalid",
    "snapshot_root_user_authority_missing",
    "snapshotOrganizationUnitsFromRows",
    "snapshotRootUserFromUserRows",
    "snapshotTeacherSeatsFromUserRows",
    "snapshotStudentAccountsFromUserRows",
    "snapshotSessionsFromRows",
    "snapshotClassroomsFromRows",
    "snapshotInvitationsFromRows",
    "snapshotAccessReviewsFromRows",
    "snapshotResourcesFromRows",
    "snapshotTemplatesFromRows",
    "snapshotAssignmentsFromRows",
    "snapshotStudentSubmissionsFromRows",
    "snapshotApprovalsFromRows",
    "snapshotAnalyticsFromRows",
    "snapshotCurriculumStandardsFromRows",
    "snapshotLmsSyncRunsFromRows",
    "snapshotSsoClaimMappingsFromRows",
    "snapshotIdpDirectoryCollectionsFromRows",
    "snapshotRosterCollectionsFromRows",
    "snapshotOperationsEvidenceCollectionsFromRows",
    "snapshotComplianceEvidenceCollectionsFromRows",
    "snapshotDataGovernanceBillingCollectionsFromRows",
    "snapshotOperationalWorkflowCollectionsFromRows",
    "snapshotOperationalWorkflowReadModelSql",
    "admin_notification",
    "enterprise_incident",
    "launch_work_order",
    "review_task",
    "session_policy_exception_approval",
    "snapshotImplementationLifecycleCollectionsFromRows",
    "snapshotImplementationLifecycleReadModelSql",
    "implementation_checklist_item",
    "implementation_summary",
    "launch_readiness",
    "launch_sla_digest",
    "tenant_health",
    "customer_success_plan",
    "snapshotRolePermissionsFromRows",
    "snapshotPolicyViolationsFromRows",
    "snapshotCompliancePoliciesFromRows",
    "snapshotIntegrationsFromRows",
    "snapshotAiSafetyEvaluationsFromRows",
    "snapshotPolicyDecisionsFromRows",
    "snapshot_classroom_teacher_id",
    "snapshot_invitation_inviter_id",
    "snapshot_access_review_reviewer_id",
    "snapshot_resource_subject",
    "snapshot_template_owner_id",
    "snapshot_template_resource_type",
    "snapshot_assignment_resource_authority_missing",
    "snapshot_assignment_delivery_readiness",
    "snapshot_assignment_student_completion_rate",
    "snapshot_submission_assignment_authority_missing",
    "snapshot_submission_student_id",
    "snapshot_submission_score_authority_invalid",
    "snapshot_approval_external_key_authority_mismatch",
    "snapshot_approval_resource_type",
    "snapshot_analytics_singleton_authority_missing",
    "snapshot_analytics_tenant_authority_mismatch",
    "snapshot_analytics_resources_generated_this_month",
    "snapshot_analytics_resource_type",
    "snapshot_curriculum_standard_collection_authority_missing",
    "snapshot_curriculum_standard_external_key_authority_mismatch",
    "snapshot_curriculum_standard_tenant_authority_mismatch",
    "snapshot_curriculum_standard_subject",
    "snapshot_lms_sync_run_external_key_authority_mismatch",
    "snapshot_lms_sync_run_status_authority_mismatch",
    "snapshot_lms_sync_run_lifecycle_authority_invalid",
    "snapshot_lms_sync_run_attempt_authority_invalid",
    "snapshot_sso_claim_mapping_external_key_authority_mismatch",
    "snapshot_sso_claim_mapping_tenant_authority_mismatch",
    "snapshot_sso_claim_mapping_claim_key_authority_missing",
    "snapshot_sso_claim_mapping_temporal_authority_invalid",
    "snapshot_idp_directory_sync_job_secret_authority_invalid",
    "snapshot_idp_directory_sync_job_status_authority_mismatch",
    "snapshot_idp_directory_sync_run_lifecycle_authority_invalid",
    "snapshot_idp_directory_event_user_count_authority_mismatch",
    "snapshot_idp_directory_event_attempt_authority_invalid",
    "snapshot_idp_directory_event_lifecycle_authority_invalid",
    "snapshot_roster_payload_secret_authority_invalid",
    "snapshot_roster_import_run_lifecycle_authority_invalid",
    "snapshot_roster_import_run_summary_authority_mismatch",
    "snapshot_roster_sync_job_lifecycle_authority_invalid",
    "snapshot_roster_sync_run_lifecycle_authority_invalid",
    "snapshot_roster_import_issue_lifecycle_authority_invalid",
    "snapshot_service_health_check_lifecycle_authority_invalid",
    "snapshot_continuity_backup_lifecycle_authority_invalid",
    "snapshot_continuity_backup_temporal_authority_invalid",
    "snapshot_restore_drill_lifecycle_authority_invalid",
    "snapshot_restore_drill_temporal_authority_invalid",
    "snapshot_legal_document_lifecycle_authority_invalid",
    "snapshot_legal_document_temporal_authority_invalid",
    "snapshot_support_case_lifecycle_authority_invalid",
    "snapshot_support_case_temporal_authority_invalid",
    "snapshot_accessibility_artifact_lifecycle_authority_invalid",
    "snapshot_plan_usage_singleton_authority_missing",
    "snapshot_plan_usage_limit_authority_invalid",
    "snapshot_plan_limit_event_lifecycle_authority_invalid",
    "snapshot_data_export_lifecycle_authority_invalid",
    "snapshot_report_export_temporal_authority_invalid",
    "snapshot_retention_run_lifecycle_authority_invalid",
    "snapshot_data_subject_request_lifecycle_authority_invalid",
    "snapshot_admin_notification_lifecycle_authority_invalid",
    "snapshot_enterprise_incident_lifecycle_authority_invalid",
    "snapshot_launch_work_order_lifecycle_authority_invalid",
    "snapshot_review_task_lifecycle_authority_invalid",
    "snapshot_session_policy_exception_approval_lifecycle_authority_invalid",
    "snapshot_implementation_summary_collection_authority_invalid",
    "snapshot_launch_readiness_counter_authority_invalid",
    "snapshot_launch_sla_digest_lifecycle_authority_invalid",
    "snapshot_tenant_health_lifecycle_authority_invalid",
    "snapshot_customer_success_plan_lifecycle_authority_invalid",
    "snapshot_role_permission_external_key_authority_mismatch",
    "snapshot_role_permission_permissions_authority_invalid",
    "snapshot_role_permission_matrix_authority_invalid",
    "snapshot_policy_violation_external_key_authority_mismatch",
    "snapshot_policy_violation_decision_authority_mismatch",
    "snapshot_policy_violation_lifecycle_authority_invalid",
    "snapshot_compliance_policy_external_key_authority_mismatch",
    "snapshot_compliance_policy_version_authority_invalid",
    "snapshot_compliance_policy_collection_authority_missing",
    "snapshot_operational_record_payload_digest_authority_invalid",
    "snapshot_integration_status_authority_mismatch",
    "snapshot_integration_name",
    "snapshot_ai_safety_status",
    "snapshot_ai_safety_flag",
    "snapshot_ai_safety_requester_id",
    "snapshot_policy_decision_allowed_effect_authority_mismatch",
    "snapshot_policy_decision_approval_effect_authority_mismatch",
    "snapshot_policy_decision_actor_id",
    "snapshot_read_model_rollback_failed",
    "snapshot_read_model_client_end_failed",
    "createAuthorizationError(401, \"enterprise_session_required\")",
    "readSessionAuthority",
    "assertTokenMatchesSessionAuthority",
    "assertPermission"
  ];
  const forbiddenWorkerFragments = [
    "const snapshotTenantCoreReadModelSql",
    "function snapshotTenantCoreRowFromQueryRow",
    "function snapshotOrganizationUnitRowsFromQueryRows"
  ];
  const missingWorkerFragments = requiredWorkerFragments.filter(
    (fragment) => !apiWorkerSource.includes(fragment)
  );
  const missingSnapshotFragments = requiredSnapshotFragments.filter(
    (fragment) => !snapshotSource.includes(fragment)
  );
  const unsafeWorkerFragments = forbiddenWorkerFragments.filter((fragment) =>
    apiWorkerSource.includes(fragment)
  );

  if (
    missingWorkerFragments.length ||
    missingSnapshotFragments.length ||
    unsafeWorkerFragments.length
  ) {
    return failed("cloudflare-api-worker-snapshot-boundary", {
      missingSnapshotFragments,
      missingWorkerFragments,
      unsafeWorkerFragments
    });
  }

  return passed("cloudflare-api-worker-snapshot-boundary", {
    boundary: path.relative(rootDir, apiWorkerSnapshotReadModelPath)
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
    "worker_curriculum_coverage_read_model_route_disabled",
    "worker_progress_analytics_read_model_route_disabled",
    "worker_risk_register_read_model_route_disabled",
    "worker_risk_remediation_plan_write_model_route_disabled",
    "worker_implementation_readiness_read_model_route_disabled",
    "worker_usage_report_read_model_route_disabled",
    "worker_generate_resource_write_model_route_disabled",
    "persists generated resources through the Worker sync write model",
    "requires a configured Worker resource generation executor",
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
    "worker_launch_work_order_sla_monitor_write_model_route_disabled",
    "keeps launch SLA monitor writes disabled by default",
    "runs launch SLA monitor review and digest writes in one tenant-scoped transaction",
    "rolls back launch SLA monitors when digest persistence fails",
    "worker_launch_work_order_sla_review_write_model_route_disabled",
    "keeps launch work-order SLA review writes disabled by default",
    "reviews launch work-order SLA in a tenant-scoped transaction with audit evidence",
    "rolls back launch work-order SLA reviews when persistence fails",
    "worker_support_sla_read_model_route_disabled",
    "worker_accessibility_read_model_route_disabled",
    "worker_branding_write_model_route_disabled",
    "keeps branding writes disabled by default",
    "validates branding bodies before opening PostgreSQL",
    "requires branding.manage before branding writes can persist",
    "updates branding settings with sealed audit evidence",
    "rolls back branding writes when tenant settings persistence fails",
    "worker_tenant_export_policy_write_model_route_disabled",
    "keeps tenant export policy writes disabled by default",
    "validates tenant export policy bodies before opening PostgreSQL",
    "requires branding.manage before tenant export policy writes can persist",
    "updates tenant export policies with sealed audit evidence",
    "rolls back tenant export policy writes when tenant persistence fails",
    "simulated tenant export policy update failure",
    "worker_tenant_security_policy_write_model_route_disabled",
    "keeps tenant security policy writes disabled by default",
    "validates tenant security policy bodies before opening PostgreSQL",
    "requires security.manage before tenant security policy writes can persist",
    "updates tenant security policy settings with sealed audit evidence",
    "rolls back tenant security policy writes when tenant settings persistence fails",
    "worker_tenant_plan_write_model_route_disabled",
    "keeps tenant plan writes disabled by default",
    "validates tenant plan bodies before opening PostgreSQL",
    "requires billing.manage before tenant plan writes can persist",
    "rejects tenant plan updates below live PostgreSQL usage",
    "updates tenant plan settings with sealed audit evidence",
    "rolls back tenant plan writes when tenant persistence fails",
    "worker_organization_unit_update_write_model_route_disabled",
    "keeps organization unit update writes disabled by default",
    "validates organization unit update bodies before opening PostgreSQL",
    "requires workspace.manage before organization unit update writes can persist",
    "rejects organization unit updates below live PostgreSQL usage",
    "updates organization units with sealed audit evidence",
    "rolls back organization unit update writes when organization unit persistence fails",
    "simulated organization unit update failure",
    "worker_compliance_policy_write_model_route_disabled",
    "keeps compliance policy writes disabled by default",
    "validates compliance policy bodies before opening PostgreSQL",
    "requires security.manage before compliance policy writes can persist",
    "rejects compliance policy updates for unknown organization units",
    "updates compliance policy rules with sealed audit evidence",
    "rolls back compliance policy writes when persistence fails",
    "worker_customer_success_milestone_write_model_route_disabled",
    "keeps customer success milestone writes disabled by default",
    "validates customer success milestone bodies before opening PostgreSQL",
    "requires implementation.manage before customer success milestone writes can persist",
    "rejects missing customer success milestones before persistence",
    "rejects malformed customer success plan payloads before persistence",
    "updates customer success milestones with sealed audit evidence",
    "rolls back customer success milestone writes when persistence fails",
    "simulated customer success milestone operational update failure",
    "worker_ai_operations_evidence_read_model_route_disabled",
    "worker_legal_privacy_read_model_route_disabled",
    "worker_lms_sync_queue_read_model_route_disabled",
    "worker_procurement_readiness_read_model_route_disabled",
    "worker_review_task_queue_read_model_route_disabled",
    "worker_sso_readiness_read_model_route_disabled",
    "worker_student_assignments_read_model_route_disabled",
    "worker_classroom_create_write_model_route_disabled",
    "keeps Worker classroom creation disabled by default in production config",
    "rejects Worker classroom creation when tenant Hyperdrive query cache is not disabled",
    "rejects invalid Worker classroom creation bodies before opening PostgreSQL",
    "requires a runtime session before Worker classroom creation opens a transaction",
    "rejects Worker classroom creation without roster.manage permission",
    "rejects Worker classroom creation when the teacher seat is missing",
    "rejects Worker classroom creation for archived organization units",
    "creates Worker classrooms through Hyperdrive with teacher and organization locks plus sealed audit",
    "rolls back Worker classroom creation when classroom persistence fails",
    "failClassroomCreateInsert",
    "classroomCreateTeacherRows",
    "worker_student_create_write_model_route_disabled",
    "keeps Worker student creation disabled by default in production config",
    "rejects Worker student creation when tenant Hyperdrive query cache is not disabled",
    "rejects invalid Worker student creation bodies before opening PostgreSQL",
    "requires a runtime session before Worker student creation opens a transaction",
    "rejects Worker student creation without roster.manage permission",
    "rejects Worker student creation when the classroom is missing",
    "rejects Worker student creation when the requested organization unit does not match the classroom",
    "rejects Worker student creation when live plan usage capacity is exhausted",
    "creates Worker students through Hyperdrive with role insert, classroom count, and sealed audit",
    "rolls back Worker student creation when account persistence fails",
    "failStudentCreateInsert",
    "studentClassroomRows",
    "keeps Worker invitation creation disabled by default in production config",
    "rejects invalid Worker invitation creation bodies before opening PostgreSQL",
    "rejects Worker invitation creation for disallowed email domains inside the PostgreSQL transaction",
    "rejects duplicate Worker invitation creation inside the PostgreSQL transaction",
    "rejects Worker invitation creation for active staff conflicts inside the PostgreSQL transaction",
    "creates Worker invitations through Hyperdrive with staff seat upsert and sealed audit",
    "rolls back Worker invitation creation when invitation persistence fails",
    "failInvitationCreateInsert",
    "invitationCreateStaffRows",
    "keeps Worker SSO session creation disabled by default in production config",
    "requires signed SSO JWT proof before Worker SSO session creation opens PostgreSQL in production",
    "rejects invalid Worker SSO session bodies before opening PostgreSQL",
    "creates Worker SSO sessions from verified JWT identity with DB token hash, cookie, snapshot, and sealed audit",
    "commits blocked Worker SSO session attempts to audit without creating users or sessions",
    "rolls back Worker SSO session creation when session persistence fails",
    "failSsoSessionInsert",
    "ssoSessionStaffRows",
    "worker_session_revoke_write_model_route_disabled",
    "revokes enterprise sessions through Hyperdrive with active-session authority and sealed audit",
    "rejects non-active Worker session revoke requests without mutating or auditing",
    "rolls back Worker session revoke when audit sealing fails",
    "worker_session_policy_exception_approval_write_model_route_disabled",
    "creates Worker session policy exception approvals through Hyperdrive with operational evidence and sealed audit",
    "rejects duplicate active Worker session policy exception approvals without mutating or auditing",
    "rolls back Worker session policy exception approvals when operational persistence fails",
    "worker_session_policy_exception_status_write_model_route_disabled",
    "reviews Worker session policy exception statuses through Hyperdrive with operational evidence and sealed audit",
    "rejects already reviewed Worker session policy exceptions without mutating or auditing",
    "rolls back Worker session policy exception status reviews when operational persistence fails",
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
    "worker_template_assignment_write_model_route_disabled",
    "keeps Worker template assignment writes disabled by default",
    "rejects secret-shaped Worker template assignment bodies before PostgreSQL",
    "requires assignment.create before Worker template assignment writes can persist",
    "rejects Worker template assignment for teachers outside their classroom",
    "creates Worker template assignments through Hyperdrive with resource, assignment, template, policy, and sealed audit",
    "rolls back Worker template assignment writes when assignment persistence fails",
    "simulated template assignment insert failure",
    "worker_template_rollback_write_model_route_disabled",
    "template_rollback_unavailable",
    "template.version.rollback",
    "rolls back Worker template versions through Hyperdrive with sealed audit",
    "rejects invalid Worker template rollback bodies before opening PostgreSQL",
    "simulated template rollback update failure",
    "worker_template_version_write_model_route_disabled",
    "creates Worker template versions through Hyperdrive with operational records and sealed audit",
    "SELECT set_config('app.tenant_id', $1, true)",
    "payload_sha256",
    "canonical-json-sha256-v1",
    "enterprise_ai_budget_ledger",
    "enterprise_ai_model_configs",
    "worker_ai_model_config_policy_rollback_write_model_route_disabled",
    "ai_model_config_policy_rollback_unavailable",
    "simulated AI model config policy rollback failure",
    "rolls back Worker AI model config policies through Hyperdrive with security authority",
    "rejects secret-shaped Worker AI model config rollback policy payloads before PostgreSQL",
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
    "aiProviderCredentialRow",
    "worker_ai_provider_credentials_write_model_route_disabled",
    "ai_provider_credentials_write_unavailable",
    "simulated AI provider credential write failure",
    "rotates Worker AI provider credentials atomically inside one PostgreSQL transaction",
    "rejects raw secret-shaped Worker AI provider credential payloads before PostgreSQL",
    "metadata ? 'aiSafetyEvaluationId'",
    "record_type = 'analytics_snapshot'",
    "record_type = 'curriculum_standard'",
    "risk_register_unavailable",
    "risk_remediation_plan_unavailable",
    "simulated risk remediation audit insert failure",
    "creates Worker risk remediation plans through tenant-scoped Hyperdrive transactions",
    "rolls back Worker risk remediation plans when audit persistence fails",
    "worker_sso_claim_mapping_write_model_route_disabled",
    "simulated SSO claim mapping audit insert failure",
    "upserts SSO claim mappings through tenant-scoped Hyperdrive transactions",
    "rolls back SSO claim mapping writes when audit persistence fails",
    "worker_sso_hardening_write_model_route_disabled",
    "simulated SSO hardening audit insert failure",
    "upserts SSO readiness hardening through tenant-scoped Hyperdrive transactions",
    "rolls back SSO readiness hardening when audit persistence fails",
    "worker_sso_claims_evaluation_write_model_route_disabled",
    "simulated SSO claims evaluation audit insert failure",
    "evaluates SSO claims through tenant-scoped Hyperdrive transactions",
    "rolls back SSO claims evaluation when audit persistence fails",
    "simulated risk register operational read-model failure",
    "riskRegisterOperationalRows",
    "implementation_readiness_unavailable",
    "simulated implementation readiness read-model failure",
    "implementationReadinessRows",
    "worker_district_launch_console_read_model_route_disabled",
    "district_launch_console_unavailable",
    "simulated district launch organization-unit read-model failure",
    "districtLaunchOrganizationUnitRows",
    "districtLaunchClassroomRows",
    "worker_launch_evidence_read_model_route_disabled",
    "launch_evidence_unavailable",
    "simulated launch evidence operational read-model failure",
    "launchEvidenceOperationalRows",
    "launchEvidenceTenantProfileRows",
    "worker_renewal_evidence_read_model_route_disabled",
    "renewal_evidence_unavailable",
    "simulated renewal evidence operational read-model failure",
    "renewalEvidenceOperationalRows",
    "renewalEvidenceCustomerSuccessPlanRows",
    "requires enterprise.read permission before enterprise snapshot hydration can proceed",
    "rolls back enterprise snapshot core hydration when PostgreSQL tenant authority is missing",
    "rolls back enterprise snapshot tenant settings hydration when PostgreSQL SSO authority is malformed",
    "rolls back enterprise snapshot core hydration when PostgreSQL root user authority is missing",
    "rolls back enterprise snapshot current-user hydration when PostgreSQL user authority is missing",
    "rolls back enterprise snapshot IdP directory hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot roster hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot operations evidence hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot compliance evidence hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot data governance billing hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot operational workflow hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot implementation lifecycle hydration when PostgreSQL payload authority is malformed",
    "snapshotTenantCoreRows",
    "snapshotOrganizationUnitRows",
    "snapshotUserRows",
    "snapshotSessionRows",
    "snapshotClassroomRows",
    "snapshotInvitationRows",
    "snapshotAccessReviewRows",
    "snapshotResourceRows",
    "snapshotTemplateRows",
    "snapshotAssignmentRows",
    "snapshotStudentSubmissionRows",
    "snapshotIntegrationRows",
    "snapshotAiSafetyEvaluationRows",
    "snapshotAnalyticsRows",
    "snapshotCurriculumStandardRows",
    "snapshotLmsSyncRunRows",
    "snapshotSsoClaimMappingRows",
    "snapshotIdpDirectoryRows",
    "snapshotRosterRows",
    "snapshotOperationsEvidenceRows",
    "snapshotComplianceEvidenceRows",
    "snapshotDataGovernanceBillingRows",
    "snapshotOperationalWorkflowRows",
    "snapshotImplementationLifecycleRows",
    "snapshotPolicyDecisionRows",
    "snapshotRolePermissionRows",
    "snapshotPolicyViolationRows",
    "snapshotCompliancePolicyRows",
    "rolls back enterprise snapshot AI safety hydration when PostgreSQL evaluation authority is malformed",
    "rolls back enterprise snapshot policy decision hydration when PostgreSQL effect authority conflicts",
    "rolls back enterprise snapshot compliance-policy hydration when PostgreSQL version authority is malformed",
    "rolls back enterprise snapshot policy-violation hydration when PostgreSQL decision authority conflicts",
    "rolls back enterprise snapshot role-permission hydration when PostgreSQL matrix authority is incomplete",
    "rolls back enterprise snapshot roster hydration when PostgreSQL classroom authority is malformed",
    "rolls back enterprise snapshot access hydration when PostgreSQL reviewer authority is malformed",
    "rolls back enterprise snapshot resource hydration when PostgreSQL resource authority is malformed",
    "rolls back enterprise snapshot template hydration when PostgreSQL template owner authority is malformed",
    "rolls back enterprise snapshot assignment hydration when PostgreSQL resource authority is missing",
    "rolls back enterprise snapshot assignment hydration when PostgreSQL readiness authority is malformed",
    "rolls back enterprise snapshot submission hydration when PostgreSQL student authority is missing",
    "rolls back enterprise snapshot submission hydration when PostgreSQL score authority is malformed",
    "rolls back enterprise snapshot integration hydration when PostgreSQL status authority conflicts with config",
    "rolls back enterprise snapshot analytics hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot curriculum standard hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot LMS sync hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot SSO claim mapping hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot IdP directory hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot roster hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot operations evidence hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot compliance evidence hydration when PostgreSQL payload authority is malformed",
    "rolls back enterprise snapshot data governance billing hydration when PostgreSQL payload authority is malformed",
    "permissionAllowed: false",
    "worker_snapshot_read_model_route_disabled",
    "returns the enterprise snapshot from the PostgreSQL hydrator without leaking internal authority",
    "not.toHaveProperty(\"actor\")",
    "not.toHaveProperty(\"rootUser\")",
    "not.toHaveProperty(\"resources\")",
    "curriculum_coverage_unavailable",
    "simulated curriculum coverage assignment read-model failure",
    "rolls back Worker curriculum coverage when assignment standards are malformed",
    "SELECT assignments.external_key, assignments.settings",
    "progress_analytics_unavailable",
    "simulated progress analytics assignment read-model failure",
    "FROM enterprise_resources resources",
    "content->>'source' = 'runtime:generation'",
    "record_type = 'plan_usage_snapshot'",
    "record_type = 'plan_limit_event'",
    "record_type = 'policy_violation'",
    "COUNT(*)::int AS open_policy_violations",
    "invalid_query_parameter",
    "record_type = 'enterprise_incident'",
    "keeps the incident update write model disabled in production by default",
    "validates incident update bodies before opening PostgreSQL",
    "requires implementation.manage before incident updates can persist",
    "updates incidents in a tenant-scoped transaction with digest and audit evidence",
    "rolls back incident updates when persistence fails",
    "simulated incident update operational update failure",
    "record_type = 'launch_work_order'",
    "record_type = 'review_task'",
    "FROM enterprise_organization_units unit",
    "launchOperationsPolicy",
    "ai_provider_failover_evidence",
    "record_type = 'lms_sync_run'",
    "record_type = 'service_health_check'",
    "record_type = 'sso_claim_mapping'",
    "FROM enterprise_users students",
    "student_assignments_scope_denied",
    "student.assignments.read",
    "simulated student assignments audit insert failure",
    "ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL",
    "worker_implementation_checklist_write_model_route_disabled",
    "implementation.step.updated",
    "implementation_checklist_unavailable",
    "keeps Worker implementation checklist updates disabled by default in production config",
    "rejects invalid Worker implementation checklist path ids before opening PostgreSQL",
    "updates Worker implementation checklist items through Hyperdrive with sealed audit",
    "rolls back Worker implementation checklist updates when operational persistence fails",
    "simulated implementation checklist operational update failure",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_CREATE_WRITE_MODEL",
    "worker_data_subject_request_create_write_model_route_disabled",
    "data.subject_request.created",
    "data_subject_request_create_unavailable",
    "keeps Worker data subject request creation disabled by default in production config",
    "rejects invalid Worker data subject request creation bodies before opening PostgreSQL",
    "creates Worker data subject requests through Hyperdrive with sealed audit",
    "rolls back Worker data subject request creation when operational persistence fails",
    "rolls back Worker data subject request creation when audit persistence fails",
    "simulated data subject request create operational insert failure",
    "simulated data subject request create audit insert failure",
    "ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL",
    "worker_data_subject_request_status_write_model_route_disabled",
    "data.subject_request.updated",
    "data_subject_request_status_unavailable",
    "ENABLE_WORKER_DATA_GOVERNANCE_HARDENING_WRITE_MODEL",
    "worker_data_governance_hardening_write_model_route_disabled",
    "data_governance_hardening_unavailable",
    "keeps Worker data governance hardening disabled by default in production config",
    "rejects invalid Worker data governance hardening bodies before opening PostgreSQL",
    "hardens Worker data governance readiness through Hyperdrive with sealed audit and evidence",
    "rolls back Worker data governance hardening when operational persistence fails",
    "rolls back Worker data governance hardening when evidence hydration fails",
    "simulated data governance hardening operational update failure",
    "simulated data governance hardening evidence select failure",
    "ENABLE_WORKER_IDP_DIRECTORY_HARDENING_WRITE_MODEL",
    "worker_idp_directory_hardening_write_model_route_disabled",
    "idp_directory_hardening_unavailable",
    "keeps Worker IdP directory hardening disabled by default in production config",
    "rejects invalid Worker IdP directory hardening bodies before opening PostgreSQL",
    "hardens Worker IdP directory readiness through Hyperdrive with sealed audit and evidence",
    "rolls back Worker IdP directory hardening when operational persistence fails",
    "rolls back Worker IdP directory hardening when evidence hydration fails",
    "simulated IdP directory hardening operational insert failure",
    "simulated IdP directory hardening evidence select failure",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_WRITE_MODEL",
    "worker_idp_directory_sync_job_write_model_route_disabled",
    "idp_directory_sync_job_unavailable",
    "keeps Worker IdP directory sync job upsert disabled by default in production config",
    "rejects invalid Worker IdP directory sync job bodies before opening PostgreSQL",
    "requires a runtime session before Worker IdP directory sync job upsert opens PostgreSQL",
    "upserts Worker IdP directory sync jobs through PostgreSQL without persisting raw webhook secrets",
    "updates Worker IdP directory sync jobs by locking the existing PostgreSQL operational row",
    "rolls back Worker IdP directory sync job upsert when operational persistence fails",
    "simulated IdP directory sync job operational insert failure",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL",
    "worker_idp_directory_sync_job_run_write_model_route_disabled",
    "idp_directory_sync_job_run_unavailable",
    "keeps Worker IdP directory sync job runs disabled by default in production config",
    "rejects invalid Worker IdP directory sync job run bodies before opening PostgreSQL",
    "requires a runtime session before Worker IdP directory sync job run opens PostgreSQL",
    "runs Worker IdP directory sync jobs through PostgreSQL event lifecycle atomically",
    "returns retrying Worker IdP directory sync job events for blocked runs without rollback",
    "rolls back Worker IdP directory sync job runs when event persistence fails",
    "simulated IdP directory sync job run event operational insert failure",
    "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    "worker_idp_directory_webhook_write_model_route_disabled",
    "idp_directory_webhook_unavailable",
    "keeps Worker IdP directory webhooks disabled by default in production config",
    "requires an explicit tenant header before Worker IdP directory webhooks open PostgreSQL",
    "rejects missing Worker IdP directory webhook signed headers before opening PostgreSQL",
    "requires the Worker IdP directory webhook encryption key before opening PostgreSQL",
    "rejects invalid Worker IdP directory webhook signatures without mutating rows",
    "processes signed Worker IdP directory webhooks through PostgreSQL without snapshots",
    "replays completed Worker IdP directory webhook events idempotently",
    "rolls back Worker IdP directory webhooks when event persistence fails",
    "simulated IdP directory webhook event operational insert failure",
    "ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL",
    "worker_idp_directory_event_retry_write_model_route_disabled",
    "idp_directory_event_retry_unavailable",
    "keeps Worker IdP directory event retries disabled by default in production config",
    "rejects invalid Worker IdP directory event retry path ids before opening PostgreSQL",
    "requires a runtime session before Worker IdP directory event retry opens PostgreSQL",
    "retries Worker IdP directory events through PostgreSQL lifecycle atomically",
    "dead-letters exhausted Worker IdP directory event retries without rollback",
    "rejects completed Worker IdP directory event retries without mutating rows",
    "rolls back Worker IdP directory event retries when event persistence fails",
    "simulated IdP directory event retry operational insert failure",
    "ENABLE_WORKER_IDP_DIRECTORY_SYNC_WRITE_MODEL",
    "worker_idp_directory_sync_write_model_route_disabled",
    "idp_directory_sync_unavailable",
    "keeps Worker IdP directory sync disabled by default in production config",
    "rejects invalid Worker IdP directory sync bodies before opening PostgreSQL",
    "requires a runtime session before Worker IdP directory sync opens PostgreSQL",
    "runs Worker IdP directory sync apply through PostgreSQL with staff, session, and audit writes",
    "rolls back Worker IdP directory sync when operational persistence fails",
    "simulated IdP directory sync operational insert failure",
    "ENABLE_WORKER_AI_SAFETY_HARDENING_WRITE_MODEL",
    "worker_ai_safety_hardening_write_model_route_disabled",
    "ai_safety_hardening_unavailable",
    "keeps Worker AI safety hardening disabled by default in production config",
    "rejects invalid Worker AI safety hardening bodies before opening PostgreSQL",
    "hardens Worker AI safety readiness through Hyperdrive with sealed audit and evidence",
    "rolls back Worker AI safety hardening when job persistence fails",
    "rolls back Worker AI safety hardening when evidence hydration fails",
    "simulated AI safety hardening job update failure",
    "simulated AI safety hardening evidence select failure",
    "keeps Worker data subject request status updates disabled by default in production config",
    "rejects invalid Worker data subject request path ids before opening PostgreSQL",
    "updates Worker data subject request statuses through Hyperdrive with sealed audit",
    "rolls back Worker data subject request status updates when operational persistence fails",
    "simulated data subject request status operational update failure",
    "keeps Worker role permission updates disabled by default in production config",
    "rejects invalid Worker role permission bodies before opening PostgreSQL",
    "rejects invalid Worker role permission path roles before opening PostgreSQL",
    "rejects locked Worker role permissions inside the PostgreSQL transaction",
    "updates Worker role permissions through Hyperdrive with sealed audit",
    "rolls back Worker role permission updates when operational persistence fails",
    "simulated role permissions operational update failure",
    "keeps Worker user deprovisioning disabled by default in production config",
    "rejects invalid Worker user deprovision bodies before opening PostgreSQL",
    "blocks Worker self deprovisioning inside the PostgreSQL transaction",
    "deprovisions Worker teacher users through Hyperdrive with session revocation and sealed audit",
    "rolls back Worker user deprovisioning when session revocation fails",
    "userDeprovisionTargetRows",
    "failUserDeprovisionSessionRevoke",
    "keeps Worker curriculum standard updates disabled by default in production config",
    "rejects invalid Worker curriculum standard bodies before opening PostgreSQL",
    "rejects invalid Worker curriculum standard path ids before opening PostgreSQL",
    "rejects duplicate Worker curriculum standard codes inside the PostgreSQL transaction",
    "updates Worker curriculum standards through Hyperdrive with sealed audit",
    "rolls back Worker curriculum standard updates when operational persistence fails",
    "simulated curriculum standard operational update failure",
    "ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL",
    "ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL",
    "ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL",
    "worker_policy_violation_work_order_write_model_route_disabled",
    "policy.violation.work_orders.created",
    "policy_violation_work_order_unavailable",
    "keeps Worker policy violation work-order creation disabled by default in production config",
    "rejects invalid Worker policy violation work-order bodies before opening PostgreSQL",
    "creates Worker policy violation work orders through Hyperdrive with sealed audit and snapshot response",
    "rolls back Worker policy violation work-order creation when persistence fails",
    "simulated policy violation work-order operational insert failure",
    "keeps Worker policy readiness hardening disabled by default in production config",
    "rejects invalid Worker policy readiness hardening bodies before opening PostgreSQL",
    "hardens Worker policy readiness through one PostgreSQL transaction",
    "rolls back Worker policy readiness hardening when persistence fails",
    "keeps Worker launch readiness hardening disabled by default in production config",
    "rejects invalid Worker launch readiness hardening bodies before opening PostgreSQL",
    "hardens Worker launch readiness through one PostgreSQL transaction",
    "rolls back Worker launch readiness hardening when persistence fails",
    "keeps Worker launch approval hardening disabled by default in production config",
    "rejects invalid Worker launch approval hardening bodies before opening PostgreSQL",
    "hardens Worker launch approval through one PostgreSQL transaction",
    "rolls back Worker launch approval hardening when persistence fails",
    "ENABLE_WORKER_LAUNCH_APPROVAL_WORK_ORDER_WRITE_MODEL",
    "worker_launch_approval_work_order_write_model_route_disabled",
    "launch.approval_work_orders.created",
    "launch_approval_work_order_unavailable",
    "keeps Worker launch approval work-order creation disabled by default in production config",
    "rejects invalid Worker launch approval work-order bodies before opening PostgreSQL",
    "creates Worker launch approval work orders through Hyperdrive with sealed audit and snapshot response",
    "rolls back Worker launch approval work-order creation when persistence fails",
    "simulated launch approval work-order operational insert failure",
    "ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL",
    "worker_tenant_launch_activation_write_model_route_disabled",
    "tenant.launch.activated",
    "tenant_launch_activation_unavailable",
    "keeps Worker tenant launch activation disabled by default in production config",
    "rejects invalid Worker tenant launch activation bodies before opening PostgreSQL",
    "activates Worker tenant launch through Hyperdrive with committed audit and snapshot response",
    "commits Worker tenant launch blocked-gate audit before returning conflict",
    "rolls back Worker tenant launch activation when persistence fails",
    "simulated tenant launch activation update failure",
    "ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL",
    "worker_tenant_launch_sign_off_write_model_route_disabled",
    "tenant.launch.signed_off",
    "tenant_launch_sign_off_unavailable",
    "keeps Worker tenant launch sign-off disabled by default in production config",
    "rejects invalid Worker tenant launch sign-off bodies before opening PostgreSQL",
    "signs off Worker tenant launch through Hyperdrive with sealed audit and launch evidence response",
    "rejects Worker tenant launch sign-off warning acknowledgement before persistence",
    "rolls back Worker tenant launch sign-off when audit persistence fails",
    "simulated tenant launch sign-off audit insert failure",
    "ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL",
    "worker_district_launch_unit_action_write_model_route_disabled",
    "district_launch.unit_action",
    "district_launch_unit_action_unavailable",
    "keeps Worker district launch unit actions disabled by default in production config",
    "rejects invalid Worker district launch unit action bodies before PostgreSQL",
    "applies Worker district launch unit actions through Hyperdrive with sealed audit, snapshot, and console response",
    "rolls back Worker district launch unit actions when operational persistence fails",
    "simulated district launch unit action operational insert failure",
    "worker_policy_violation_status_write_model_route_disabled",
    "policy.violation.resolved",
    "policy_violation_status_unavailable",
    "keeps Worker policy violation status updates disabled by default in production config",
    "rejects invalid Worker policy violation path ids before opening PostgreSQL",
    "updates Worker policy violation statuses through Hyperdrive with sealed audit",
    "rolls back Worker policy violation status updates when operational persistence fails",
    "simulated policy violation status operational update failure",
    "ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL",
    "worker_roster_import_write_model_route_disabled",
    "roster.import.idempotent_replay",
    "roster_import_unavailable",
    "keeps Worker roster imports disabled by default in production config",
    "rejects invalid Worker roster import bodies before opening PostgreSQL",
    "applies Worker roster imports through PostgreSQL with entity writes and sealed audit",
    "blocks Worker roster imports without entity writes when validation fails",
    "replays idempotent Worker roster imports without duplicate entity writes",
    "rolls back Worker roster imports when operational persistence fails",
    "simulated roster import operational update failure",
    "ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL",
    "worker_roster_import_issue_status_write_model_route_disabled",
    "roster.import_issue.updated",
    "roster_import_issue_status_unavailable",
    "keeps Worker roster import issue status updates disabled by default in production config",
    "rejects invalid Worker roster import issue path ids before opening PostgreSQL",
    "updates Worker roster import issue statuses through Hyperdrive with sealed audit",
    "rolls back Worker roster import issue status updates when operational persistence fails",
    "simulated roster import issue status operational update failure",
    "ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL",
    "worker_admin_notification_status_write_model_route_disabled",
    "admin.notification.updated",
    "admin_notification_status_unavailable",
    "keeps Worker admin notification status updates disabled by default in production config",
    "rejects invalid Worker admin notification path ids before opening PostgreSQL",
    "updates Worker admin notification statuses through Hyperdrive with sealed audit",
    "rolls back Worker admin notification status updates when operational persistence fails",
    "simulated admin notification status operational update failure",
    "ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL",
    "worker_approval_submission_write_model_route_disabled",
    "approval.submitted",
    "approval_submission_unavailable",
    "keeps Worker approval submissions disabled by default in production config",
    "creates Worker approval submissions through Hyperdrive with policy decision and sealed audit",
    "rejects template version Worker approval submissions without template authority fields",
    "rolls back Worker approval submissions when operational persistence fails",
    "simulated approval submission operational insert failure",
    "keeps Worker approval status reviews disabled by default in production config",
    "reviews Worker approval statuses through Hyperdrive with completed review task and sealed audit",
    "rejects blocked resource Worker approval status approvals without mutating or auditing",
    "publishes Worker template version approvals in the same PostgreSQL transaction",
    "rolls back Worker approval status reviews when operational persistence fails",
    "simulated approval status operational update failure",
    "worker_approval_status_write_model_route_disabled",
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
    "sso_readiness_unavailable",
    "student_assignments_unavailable",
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
    enterpriseApiContractSource,
    apiWorkerQueueSource,
    apiWorkerSnapshotReadModelSource,
    apiWorkerTestSource,
    apiWorkerQueueTestSource,
    packageJsonSource
  ] =
    await Promise.all([
      fs.readFile(wranglerApiConfigPath, "utf8"),
      fs.readFile(apiWorkerPath, "utf8"),
      fs.readFile(enterpriseApiContractPath, "utf8"),
      fs.readFile(apiWorkerQueuePath, "utf8"),
      fs.readFile(apiWorkerSnapshotReadModelPath, "utf8"),
      fs.readFile(apiWorkerTestPath, "utf8"),
      fs.readFile(apiWorkerQueueTestPath, "utf8"),
      fs.readFile(packageJsonPath, "utf8")
    ]);
  const serverApiSources = await readServerApiSources();
  const config = JSON.parse(stripJsonComments(wranglerSource));
  const packageJson = JSON.parse(packageJsonSource);
  const checks = [
    checkWranglerApiConfig(config),
    checkApiWorkerSource(apiWorkerSource),
    checkApiWorkerRouteInventory(apiWorkerSource, enterpriseApiContractSource, serverApiSources),
    checkApiWorkerQueueBoundary(apiWorkerSource, apiWorkerQueueSource, apiWorkerQueueTestSource),
    checkApiWorkerSnapshotBoundary(apiWorkerSource, apiWorkerSnapshotReadModelSource),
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
