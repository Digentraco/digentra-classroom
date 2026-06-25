import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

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
  tenantDataHyperdriveCacheDisabled: boolean;
};

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
};

const serviceName = "digentra-classroom-api";
const securityPolicyFallback = "digentra-cloudflare-enterprise-security-2026-06-19";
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

export type { ApiWorkerBindings };
export default app;
