import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { Client } from "pg";
import type { QueryResultRow } from "pg";

type HyperdriveBinding = {
  connectionString: string;
};

type ApiWorkerBindings = {
  ALLOWED_ORIGINS?: string;
  API_WORKER_ALLOWED_HOSTS?: string;
  API_WORKER_DEPLOYMENT_ID?: string;
  API_WORKER_FRAME_ANCESTORS?: string;
  API_WORKER_HSTS_MAX_AGE?: string;
  API_WORKER_RELEASE_CHANNEL?: string;
  API_WORKER_SECURITY_POLICY_ID?: string;
  APP_ENV?: string;
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA?: string;
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL?: string;
  HYPERDRIVE?: HyperdriveBinding;
  REQUIRE_HYPERDRIVE?: string;
};

type ApiWorkerVariables = {
  config: ApiWorkerConfig;
  requestId: string;
  startedAt: number;
};

type ApiWorkerConfig = {
  allowedHosts: Set<string>;
  allowedOrigins: Set<string>;
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  releaseChannel: string;
  requireHyperdrive: boolean;
  securityPolicyId: string;
  serviceHealthReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike;
};

type PostgresQueryResult = {
  rows: QueryResultRow[];
};

type PostgresClientLike = {
  connect(): Promise<unknown>;
  end(): Promise<void>;
  query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult>;
};

type ServiceHealthStatus = "operational" | "degraded" | "down" | "maintenance";

type ServiceHealthRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type ServiceHealthCheck = {
  action?: string;
  category: string;
  checkedAt: string;
  evidence: string[];
  id: string;
  latencyMs: number;
  name: string;
  ownerRole: string;
  status: ServiceHealthStatus;
  tenantId: string;
  uptimePercent: number;
};

const serviceName = "digentra-classroom-api";
const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";
const tenantExternalKeyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const serviceHealthStatuses = new Set<ServiceHealthStatus>([
  "operational",
  "degraded",
  "down",
  "maintenance"
]);
const serviceHealthReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'service_health_check'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const forbiddenRuntimeBindings = [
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

const defaultCorsHeaders = [
  "Authorization",
  "Content-Type",
  "X-Digentra-Actor-Id",
  "X-Digentra-Request-Id",
  "X-Digentra-Session-Id",
  "X-Digentra-Tenant-Id"
];

const defaultApiWorkerDependencies: ApiWorkerDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike {
    return new Client({
      connectionString
    });
  }
};

function boolEnabled(value: string | undefined, fallback: boolean): boolean {
  if (!value?.trim()) {
    return fallback;
  }

  return ["1", "true", "yes", "on", "required"].includes(value.trim().toLowerCase());
}

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function headerValue(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback;
}

function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {
  const isProduction = env.APP_ENV?.trim() === "production";
  const securityPolicyId = env.API_WORKER_SECURITY_POLICY_ID?.trim();

  if (isProduction && !securityPolicyId) {
    throw new Error("API_WORKER_SECURITY_POLICY_ID is required for production API Workers.");
  }

  return {
    allowedHosts: new Set(parseList(env.API_WORKER_ALLOWED_HOSTS)),
    allowedOrigins: new Set(parseList(env.ALLOWED_ORIGINS)),
    deploymentId: headerValue(env.API_WORKER_DEPLOYMENT_ID, "local-preview"),
    frameAncestors: headerValue(env.API_WORKER_FRAME_ANCESTORS, "'none'"),
    hstsMaxAge: headerValue(env.API_WORKER_HSTS_MAX_AGE, "63072000"),
    isProduction,
    releaseChannel: headerValue(env.API_WORKER_RELEASE_CHANNEL, "local"),
    requireHyperdrive: boolEnabled(env.REQUIRE_HYPERDRIVE, isProduction),
    securityPolicyId: securityPolicyId || securityPolicyFallback,
    serviceHealthReadModelEnabled: boolEnabled(
      env.ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL,
      false
    ),
    tenantDataHyperdriveCacheDisabled: boolEnabled(
      env.DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA,
      true
    )
  };
}

function requestIdFor(request: Request): string {
  return request.headers.get("X-Digentra-Request-Id") ?? crypto.randomUUID();
}

function isAllowedHost(request: Request, config: ApiWorkerConfig): boolean {
  if (config.allowedHosts.size === 0) {
    return !config.isProduction;
  }

  return config.allowedHosts.has(new URL(request.url).host);
}

function hasForbiddenRuntimeBinding(env: ApiWorkerBindings): boolean {
  const runtimeEnv = env as Record<string, unknown>;

  return forbiddenRuntimeBindings.some((key) => runtimeEnv[key] !== undefined);
}

function hyperdriveConfigured(env: ApiWorkerBindings): boolean {
  return Boolean(env.HYPERDRIVE?.connectionString?.trim());
}

function uuidFromHex(hex: string): string {
  const normalized = hex.slice(0, 32).padEnd(32, "0").split("");

  normalized[12] = "5";
  normalized[16] = ((parseInt(normalized[16] ?? "0", 16) & 0x3) | 0x8).toString(16);

  const value = normalized.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32)
  ].join("-");
}

async function workerLegacyIdToUuid(scope: string, legacyId: string | undefined): Promise<string> {
  const input = new TextEncoder().encode(`digentra-classroom:${scope}:${legacyId || "missing"}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return uuidFromHex(hex);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

function isoTimestamp(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

function safeErrorType(error: unknown): string {
  return error instanceof Error && error.name ? error.name : typeof error;
}

function serviceHealthStatus(value: unknown, fallback: unknown): ServiceHealthStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && serviceHealthStatuses.has(candidate as ServiceHealthStatus)
    ? (candidate as ServiceHealthStatus)
    : "operational";
}

function serviceHealthPriority(status: ServiceHealthStatus): number {
  if (status === "down") {
    return 4;
  }

  if (status === "degraded") {
    return 3;
  }

  if (status === "maintenance") {
    return 2;
  }

  return 1;
}

function roundServiceMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

function checkFromServiceHealthRow(
  row: ServiceHealthRow,
  tenantExternalKey: string
): ServiceHealthCheck {
  const payload = isRecord(row.payload) ? row.payload : {};
  const status = serviceHealthStatus(payload.status, row.status);
  const name = nonEmptyString(payload.name) ?? row.title ?? row.external_key;

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "down"
        ? "Open an incident and route ownership to operations."
        : status === "degraded"
          ? "Monitor service health and attach remediation evidence if degradation persists."
          : undefined),
    category: nonEmptyString(payload.category) ?? "core_api",
    checkedAt:
      isoTimestamp(payload.checkedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    latencyMs: nonNegativeInteger(payload.latencyMs, 0),
    name,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "owner",
    status,
    tenantId: tenantExternalKey,
    uptimePercent: boundedNumber(payload.uptimePercent, 99.9, 0, 100)
  };
}

function serviceHealthRowFromQueryRow(row: QueryResultRow): ServiceHealthRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_service",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

function buildServiceHealthSummary(checks: ServiceHealthCheck[], tenantExternalKey: string) {
  const sortedChecks = [...checks].sort((first, second) => {
    const priority = serviceHealthPriority(second.status) - serviceHealthPriority(first.status);

    return priority || first.name.localeCompare(second.name);
  });
  const operational = sortedChecks.filter((check) => check.status === "operational").length;
  const degraded = sortedChecks.filter((check) => check.status === "degraded").length;
  const down = sortedChecks.filter((check) => check.status === "down").length;
  const maintenance = sortedChecks.filter((check) => check.status === "maintenance").length;
  const averageUptimePercent = sortedChecks.length
    ? roundServiceMetric(
        sortedChecks.reduce((sum, check) => sum + check.uptimePercent, 0) / sortedChecks.length
      )
    : 100;
  const latencyValues = sortedChecks.map((check) => check.latencyMs).sort((a, b) => a - b);
  const p95Index = latencyValues.length
    ? Math.max(0, Math.ceil(latencyValues.length * 0.95) - 1)
    : 0;
  const status: ServiceHealthStatus =
    down > 0 ? "down" : degraded > 0 ? "degraded" : maintenance > 0 ? "maintenance" : "operational";

  return {
    averageUptimePercent,
    checks: sortedChecks,
    degraded,
    down,
    generatedAt: new Date().toISOString(),
    maintenance,
    operational,
    p95LatencyMs: latencyValues[p95Index] ?? 0,
    recommendedActions: sortedChecks
      .filter((check) => check.status !== "operational")
      .map((check) => check.action ?? `Review ${check.name} health evidence.`)
      .slice(0, 6),
    servicesTotal: sortedChecks.length,
    status,
    tenantId: tenantExternalKey
  };
}

async function readServiceHealthSummaryFromPostgres(input: {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  tenantExternalKey: string;
}) {
  const tenantUuid = await workerLegacyIdToUuid("enterprise_tenant", input.tenantExternalKey);
  const client = input.createPostgresClient(input.connectionString);
  let inTransaction = false;

  try {
    await client.connect();
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
    const result = await client.query(serviceHealthReadModelSql, [tenantUuid]);
    await client.query("COMMIT");
    inTransaction = false;

    return buildServiceHealthSummary(
      result.rows.map((row) =>
        checkFromServiceHealthRow(serviceHealthRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  } catch (error) {
    if (inTransaction) {
      await client.query("ROLLBACK").catch((rollbackError: unknown) => {
        console.error(
          JSON.stringify({
            error: "service_health_read_model_rollback_failed",
            errorType: safeErrorType(rollbackError),
            service: serviceName
          })
        );
      });
    }

    throw error;
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "service_health_read_model_client_end_failed",
          errorType: safeErrorType(endError),
          service: serviceName
        })
      );
    });
  }
}

function validatedTenantExternalKey(request: Request): string | undefined {
  const tenantExternalKey = request.headers.get("X-Digentra-Tenant-Id")?.trim();

  return tenantExternalKey && tenantExternalKeyPattern.test(tenantExternalKey)
    ? tenantExternalKey
    : undefined;
}

function applyEnterpriseHeaders(response: Response, config: ApiWorkerConfig, requestId: string): void {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Content-Security-Policy", `frame-ancestors ${config.frameAncestors}`);
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Digentra-Edge", "cloudflare-workers");
  response.headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  response.headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  response.headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  response.headers.set("X-Digentra-Request-Id", requestId);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");

  if (config.isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      `max-age=${config.hstsMaxAge}; includeSubDomains; preload`
    );
  }
}

function safeJson(
  body: Record<string, unknown>,
  status: 200 | 400 | 404 | 421 | 500 | 503
): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    },
    status
  });
}

function scheduleRequestObservation(input: {
  config: ApiWorkerConfig;
  context: WorkerContext;
  path: string;
  requestId: string;
  startedAt: number;
  status: number;
}) {
  input.context.waitUntil(
    Promise.resolve().then(() => {
      console.info(
        JSON.stringify({
          durationMs: Math.max(0, Date.now() - input.startedAt),
          path: input.path,
          releaseChannel: input.config.releaseChannel,
          requestId: input.requestId,
          service: serviceName,
          status: input.status
        })
      );
    })
  );
}

function finalizedEarlyResponse(
  response: Response,
  input: {
    config: ApiWorkerConfig;
    context: WorkerContext;
    request: Request;
    requestId: string;
    startedAt: number;
  }
): Response {
  applyEnterpriseHeaders(response, input.config, input.requestId);
  scheduleRequestObservation({
    config: input.config,
    context: input.context,
    path: new URL(input.request.url).pathname,
    requestId: input.requestId,
    startedAt: input.startedAt,
    status: response.status
  });

  return response;
}

function createApiWorkerApp(dependencies: ApiWorkerDependencies = defaultApiWorkerDependencies) {
  const app = new Hono<{
    Bindings: ApiWorkerBindings;
    Variables: ApiWorkerVariables;
  }>();

  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"]
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: "same-origin",
      crossOriginResourcePolicy: "same-site",
      originAgentCluster: "?1",
      permissionsPolicy: {
        camera: false,
        geolocation: false,
        microphone: false
      },
      referrerPolicy: "strict-origin-when-cross-origin",
      strictTransportSecurity: false,
      xContentTypeOptions: "nosniff",
      xFrameOptions: "DENY",
      xPermittedCrossDomainPolicies: "none",
      xXssProtection: "0"
    })
  );

  app.use("*", async (c, next) => {
    const config = loadConfig(c.env);
    const requestId = requestIdFor(c.req.raw);
    const startedAt = Date.now();

    c.set("config", config);
    c.set("requestId", requestId);
    c.set("startedAt", startedAt);

    if (!isAllowedHost(c.req.raw, config)) {
      return finalizedEarlyResponse(
        safeJson(
          {
            error: "host_not_allowed",
            success: false
          },
          421
        ),
        {
          config,
          context: c.executionCtx,
          request: c.req.raw,
          requestId,
          startedAt
        }
      );
    }

    if (hasForbiddenRuntimeBinding(c.env)) {
      return finalizedEarlyResponse(
        safeJson(
          {
            error: "forbidden_worker_secret_binding",
            success: false
          },
          503
        ),
        {
          config,
          context: c.executionCtx,
          request: c.req.raw,
          requestId,
          startedAt
        }
      );
    }

    await next();

    applyEnterpriseHeaders(c.res, config, requestId);
    scheduleRequestObservation({
      config,
      context: c.executionCtx,
      path: new URL(c.req.url).pathname,
      requestId,
      startedAt,
      status: c.res.status
    });
  });

  app.use(
    "*",
    cors({
      allowHeaders: defaultCorsHeaders,
      allowMethods: ["GET", "HEAD", "OPTIONS"],
      credentials: true,
      exposeHeaders: [
        "X-Digentra-Edge",
        "X-Digentra-Edge-Deployment",
        "X-Digentra-Edge-Release-Channel",
        "X-Digentra-Edge-Security-Policy",
        "X-Digentra-Request-Id"
      ],
      maxAge: 600,
      origin: (origin, c) => {
        const config = c.get("config") as ApiWorkerConfig | undefined;

        if (!origin || !config?.allowedOrigins.has(origin)) {
          return null;
        }

        return origin;
      }
    })
  );

  const healthPaths = ["/healthz", "/api/healthz", "/api/enterprise/health"];

  for (const path of healthPaths) {
    app.get(path, (c) => {
      const config = c.get("config");

      return c.json({
        edge: "cloudflare-workers",
        hyperdriveConfigured: hyperdriveConfigured(c.env),
        ok: true,
        releaseChannel: config.releaseChannel,
        runtime: "cloudflare-workers",
        service: serviceName,
        tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
      });
    });
  }

  const readinessPaths = ["/readyz", "/api/readyz"];

  for (const path of readinessPaths) {
    app.get(path, (c) => {
      const config = c.get("config");
      const hasHyperdrive = hyperdriveConfigured(c.env);

      if (config.requireHyperdrive && !hasHyperdrive) {
        return c.json(
          {
            error: "hyperdrive_binding_required",
            ok: false,
            service: serviceName
          },
          503
        );
      }

      if (!config.tenantDataHyperdriveCacheDisabled) {
        return c.json(
          {
            error: "tenant_data_hyperdrive_cache_must_be_disabled",
            ok: false,
            service: serviceName
          },
          503
        );
      }

      return c.json({
        hyperdriveConfigured: hasHyperdrive,
        ok: true,
        service: serviceName,
        tenantDataQueryCache: "disabled"
      });
    });
  }

  app.get("/api/enterprise/service-health", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.serviceHealthReadModelEnabled) {
      return c.json(
        {
          error: "worker_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (config.isProduction) {
      return c.json(
        {
          error: "worker_read_model_auth_not_migrated",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const summary = await readServiceHealthSummaryFromPostgres({
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: dependencies.createPostgresClient,
        tenantExternalKey
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          error: "service_health_read_model_failed",
          errorType: safeErrorType(error),
          requestId,
          service: serviceName
        })
      );

      return c.json(
        {
          error: "service_health_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.notFound((c) => {
    return c.json(
      {
        error: "route_not_found",
        success: false
      },
      404
    );
  });

  app.onError((error, c) => {
    const requestId = c.get("requestId") ?? requestIdFor(c.req.raw);

    console.error(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
        requestId,
        service: serviceName
      })
    );

    return c.json(
      {
        error: "internal_error",
        requestId,
        success: false
      },
      500
    );
  });

  return app;
}

const app = createApiWorkerApp();

export { createApiWorkerApp };
export type { ApiWorkerBindings, PostgresClientLike };
export default app;
