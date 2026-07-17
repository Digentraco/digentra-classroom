import { describe, expect, it } from "vitest";
import { checkSecretConfigContract } from "../../scripts/verify/cloudflare-remote-resources-contract.mjs";

type SecretContractResult = {
  details: {
    missingRuntimeGuardSourceTokens: string[];
    missingWorkerConfigSourceTokens: string[];
    missingWorkerWiringTokens: string[];
    runtimeGuardEvidence?: {
      functionShapeValid: boolean;
      moduleShapeValid: boolean;
    };
    runtimeGuardOwnershipValid: boolean;
    responsePrimitivesOwnershipValid: boolean;
    workerConfigEvidence?: {
      configPrimitivesCollisionDiagnosticsValid: boolean;
      configPrimitivesSyntaxValid: boolean;
      environmentReferencesValid: boolean;
      helperOwnershipValid: boolean;
    };
    workerConfigOwnershipValid: boolean;
    workerWiringEvidence?: Record<string, unknown>;
    violations?: string[];
  };
  name: string;
  status: "failed" | "passed";
};

type BundleRuntimeSource = {
  path: string;
  source: string;
};

function checkSecretOwnership(
  ...input: [
    unknown,
    unknown,
    string,
    string,
    string,
    string?,
    string?,
    BundleRuntimeSource[]?
  ]
): SecretContractResult {
  const [
    api,
    edge,
    worker,
    guards,
    config,
    response,
    configPrimitives,
    bundleRuntimeSources
  ] = input;
  return (checkSecretConfigContract as unknown as (
    ...args: unknown[]
  ) => SecretContractResult)(
    api,
    edge,
    worker,
    guards,
    config,
    response ?? responsePrimitivesSource,
    configPrimitives ?? configPrimitivesSource,
    bundleRuntimeSources ?? [
      { path: "cloudflare/api-worker.ts", source: worker },
      { path: "cloudflare/api-worker/runtimeGuards.ts", source: guards },
      { path: "cloudflare/api-worker/workerConfig.ts", source: config },
      {
        path: "cloudflare/api-worker/requestPrimitives.ts",
        source: requestPrimitivesSource
      },
      {
        path: "cloudflare/api-worker/responsePrimitives.ts",
        source: response ?? responsePrimitivesSource
      },
      {
        path: "cloudflare/api-worker/configPrimitives.ts",
        source: configPrimitives ?? configPrimitivesSource
      }
    ]
  );
}

function replaceAfter(
  source: string,
  anchor: string,
  target: string,
  replacement: string
): string {
  const anchorIndex = source.indexOf(anchor);
  const targetIndex = source.indexOf(target, anchorIndex);
  expect(anchorIndex).toBeGreaterThanOrEqual(0);
  expect(targetIndex).toBeGreaterThanOrEqual(0);
  return source.slice(0, targetIndex) + replacement + source.slice(targetIndex + target.length);
}

function replaceBetween(
  source: string,
  start: string,
  end: string,
  replacement: string
): string {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  expect(startIndex).toBeGreaterThanOrEqual(0);
  expect(endIndex).toBeGreaterThan(startIndex);
  return source.slice(0, startIndex) + replacement + source.slice(endIndex);
}

function wiringFlag(result: SecretContractResult, name: string): boolean | undefined {
  const value = result.details.workerWiringEvidence?.[name];
  return typeof value === "boolean" ? value : undefined;
}

function wiringDetail(result: SecretContractResult, name: string): unknown {
  return result.details.workerWiringEvidence?.[name];
}

const forbiddenSecretNames = [
  "CLERK_SECRET_KEY",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const apiConfig = {
  env: {
    production: {
      vars: {}
    }
  }
};

const edgeConfig = {
  env: {
    production: {
      vars: {}
    }
  }
};

const apiWorkerSource = `
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { loadConfig, type ApiWorkerConfig } from "./api-worker/workerConfig";
import { hasForbiddenRuntimeBinding, isAllowedHost } from "./api-worker/runtimeGuards";
import { applyEnterpriseHeaders, safeJson } from "./api-worker/responsePrimitives";
declare const aiOutboxDispatchDeadLetterQueueName: string;
declare const aiOutboxDispatchQueueName: string;
declare const defaultApiWorkerDependencies: object;
const serviceName = "digentra-classroom-api";
declare function requestIdFor(...input: unknown[]): string;
function scheduleRequestObservation(input) {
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
function retryQueueMessage(message, delaySeconds) {
  message.retry({ delaySeconds });
}
function retryQueueBatch(batch, delaySeconds, reason) {
  for (const message of batch.messages) {
    retryQueueMessage(message, delaySeconds);
  }
  console.error(
    JSON.stringify({
      deadLetterQueue: aiOutboxDispatchDeadLetterQueueName,
      error: reason,
      queue: batch.queue,
      service: serviceName
    })
  );
}
function finalizedEarlyResponse(response, input) {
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
async function handleAiOutboxDispatchQueueBatch(input) {
  let config: ApiWorkerConfig;
  try {
    config = loadConfig(input.env);
  } catch {
    retryQueueBatch(
      input.batch,
      300,
      "ai_outbox_dispatch_queue_consumer_config_invalid"
    );
    return;
  }
  if (!config.aiOutboxDispatchQueueConsumerEnabled) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "ai_outbox_dispatch_queue_consumer_disabled"
    );
    return;
  }
  if (input.batch.queue !== aiOutboxDispatchQueueName) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "ai_outbox_dispatch_queue_name_mismatch"
    );
    return;
  }
  if (hasForbiddenRuntimeBinding(input.env)) {
    retryQueueBatch(
      input.batch,
      config.aiOutboxDispatchQueueRetryDelaySeconds,
      "forbidden_worker_secret_binding"
    );
    return;
  }
}
function createApiWorkerApp(dependencies = defaultApiWorkerDependencies) {
  const app = new Hono();
  app.use("*", secureHeaders({}));
  app.use("*", async (c, next) => {
    const config = loadConfig(c.env);
    const requestId = requestIdFor(c.req.raw);
    const startedAt = Date.now();
    c.set("config", config);
    c.set("requestId", requestId);
    c.set("startedAt", startedAt);
    if (!isAllowedHost(c.req.raw, config)) {
      return finalizedEarlyResponse(
        safeJson({ error: "host_not_allowed", success: false }, 421),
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
          { error: "forbidden_worker_secret_binding", success: false },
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
  });
  return app;
}
function createApiWorkerEntrypoint(dependencies = defaultApiWorkerDependencies) {
  const app = createApiWorkerApp(dependencies);
  return {
    fetch(request, env, context) {
      return app.fetch(request, env, context);
    },
    queue(batch, env, context) {
      void context;
      return handleAiOutboxDispatchQueueBatch({ batch, dependencies, env });
    }
  };
}
const workerEntrypoint = createApiWorkerEntrypoint();
export { createApiWorkerApp, createApiWorkerEntrypoint };
export default workerEntrypoint;
`;

const runtimeGuardsSource = `
type WorkerHostGuardConfig = {
  allowedHosts: ReadonlySet<string>;
  isProduction: boolean;
};
const forbiddenRuntimeBindings = ${JSON.stringify(forbiddenSecretNames)};
export function isAllowedHost(request: Request, config: WorkerHostGuardConfig): boolean {
  if (config.allowedHosts.size === 0) {
    return !config.isProduction;
  }
  return config.allowedHosts.has(new URL(request.url).host);
}
export function hasForbiddenRuntimeBinding(env: object): boolean {
  const runtimeEnv = env as Record<string, unknown>;
  for (let index = 0; index < forbiddenRuntimeBindings.length; index += 1) {
    const key = forbiddenRuntimeBindings[index];
    if (runtimeEnv[key] !== undefined) {
      return true;
    }
  }
  return false;
}
`;

const workerConfigSource = `
import { boundedIntegerEnv } from "./configPrimitives";
import { nonEmptyString } from "./requestPrimitives";
export type ApiWorkerBindings = {
  ENTERPRISE_METRICS_ACCESS_TOKEN?: string;
  WORKER_RETRY_DELAY_SECONDS?: string;
};
export type ApiWorkerConfig = { metricsAccessToken?: string; retryDelaySeconds: number };
export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {
  return {
    metricsAccessToken: nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN),
    retryDelaySeconds: boundedIntegerEnv(env, "WORKER_RETRY_DELAY_SECONDS", 300, 30, 86_400)
  };
}
`;

const requestPrimitivesSource = `
export function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
`;

const responsePrimitivesSource = `
export type WorkerEnterpriseHeaderConfig = {
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  releaseChannel: string;
  securityPolicyId: string;
};
export type WorkerSafeJsonStatus = 200 | 400 | 404 | 421 | 500 | 503;
export const defaultCorsHeaders = ["Authorization", "Content-Type"];
export function applyEnterpriseHeaders(
  response: Response,
  config: WorkerEnterpriseHeaderConfig,
  requestId: string
): void {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Content-Security-Policy", \`frame-ancestors \${config.frameAncestors}\`);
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
      \`max-age=\${config.hstsMaxAge}; includeSubDomains; preload\`
    );
  }
}
export function safeJson(
  body: Record<string, unknown>,
  status: WorkerSafeJsonStatus
): Response {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
    status
  });
}
`;

const configPrimitivesSource = `
export function boundedIntegerEnv(
  env: object,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = env[key];
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error("bounded integer required");
  }
  return parsed;
}
export function generateResourceTextProviderFromEnv(env: object): "google" | "openai" {
  return env.WORKER_GENERATE_RESOURCE_TEXT_PROVIDER?.trim() === "openai" ? "openai" : "google";
}
export function generateResourceTextModelFromEnv(env: object): string {
  const configured = env.WORKER_GENERATE_RESOURCE_TEXT_MODEL?.trim();
  return configured || (generateResourceTextProviderFromEnv(env) === "google"
    ? "gemini-3.5-flash"
    : "gpt-5.4");
}
export function sessionTokenAudienceFor(env: object, isProduction: boolean): string {
  const audience = env.ENTERPRISE_SESSION_TOKEN_AUDIENCE?.trim();
  if (!audience && isProduction) throw new Error("audience required");
  return audience || "digentra-classroom-api";
}
export function workerAppRateLimitStoreFor(env: object, isProduction: boolean): string {
  const store = env.WORKER_APP_RATE_LIMIT_STORE?.trim().toLowerCase();
  if (isProduction && store !== "postgres") throw new Error("postgres required");
  return store || "disabled";
}
`;

const enterpriseSecretTextRedactionSource = `
export function redactEnterpriseKnownCredentialText(
  value: string,
  replacement: string
): string {
  return value.includes("secret") ? replacement : value;
}
`;

const modularRequestObservationSource = [
  'import { redactEnterpriseKnownCredentialText } from "../../src/features/enterprise/enterpriseSecretTextRedaction";',
  'export const workerPreRoutingObservationRouteId = "/[pre-routing]";',
  'export const workerUnmatchedObservationRouteId = "/[unmatched]";',
  'const workerObservationRouteTemplatePattern = /^\\/[A-Za-z0-9._~/:*-]{0,239}$/;',
  'const workerObservationSensitiveRoutePattern = /(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9]{16,}_[A-Za-z0-9_]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16})/i;',
  'const workerObservationRedactionSentinel = "[digentra-observation-route-redacted]";',
  'export type WorkerRequestObservationConfig = { releaseChannel: string };',
  'export type WorkerRequestObservationContext = { waitUntil(promise: Promise<unknown>): void };',
  'export function workerObservationRouteId(routeTemplate: string | undefined): string {',
  '  const candidate = routeTemplate?.trim() ?? "";',
  '  if (candidate === workerPreRoutingObservationRouteId || candidate === workerUnmatchedObservationRouteId) {',
  '    return candidate;',
  '  }',
  '  return candidate && workerObservationRouteTemplatePattern.test(candidate) &&',
  '    !workerObservationSensitiveRoutePattern.test(candidate) &&',
  '    redactEnterpriseKnownCredentialText(candidate, workerObservationRedactionSentinel) === candidate',
  '    ? candidate : workerUnmatchedObservationRouteId;',
  '}',
  'export function scheduleRequestObservation(input: {',
  '  config: WorkerRequestObservationConfig;',
  '  context: WorkerRequestObservationContext;',
  '  method: string;',
  '  requestId: string;',
  '  routeTemplate?: string;',
  '  serviceName: string;',
  '  startedAt: number;',
  '  status: number;',
  '}): void {',
  '  input.context.waitUntil(',
  '    Promise.resolve().then(() => {',
  '      console.info(JSON.stringify({',
  '        durationMs: Math.max(0, Date.now() - input.startedAt),',
  '        identityContext: "enterprise_audit_log",',
  '        level: "info",',
  '        method: input.method.trim().toUpperCase(),',
  '        path: workerObservationRouteId(input.routeTemplate),',
  '        releaseChannel: input.config.releaseChannel,',
  '        requestId: input.requestId,',
  '        service: input.serviceName,',
  '        status: input.status,',
  '        timestamp: new Date().toISOString()',
  '      }));',
  '    })',
  '  );',
  '}',
  ''
].join("\n");

const modularResponsePrimitivesSource = replaceBetween(
  responsePrimitivesSource.replace(
    'export const defaultCorsHeaders = ["Authorization", "Content-Type"];',
    'export const defaultWorkerHstsMaxAge = "63072000";\n' +
      'export const defaultCorsHeaders = ["Authorization", "Content-Type"];'
  ),
  "export function applyEnterpriseHeaders",
  "export function safeJson",
  [
    'export function applyWorkerSecurityHeaders(response: Response, frameAncestors = "\\\'none\\\'"): void {',
    '  response.headers.set("Cache-Control", "no-store");',
    '  response.headers.set("Content-Security-Policy", `frame-ancestors ${frameAncestors}; object-src \'none\'`);',
    '  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");',
    '  response.headers.set("Cross-Origin-Resource-Policy", "cross-origin");',
    '  response.headers.set("Origin-Agent-Cluster", "?1");',
    '  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");',
    '  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");',
    '  response.headers.set("X-Content-Type-Options", "nosniff");',
    '  response.headers.set("X-Frame-Options", "DENY");',
    '  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");',
    '  response.headers.set("X-XSS-Protection", "0");',
    '}',
    'export function applyWorkerHstsHeader(response: Response, maxAge = defaultWorkerHstsMaxAge): void {',
    '  response.headers.set("Strict-Transport-Security", `max-age=${maxAge}; includeSubDomains; preload`);',
    '}',
    'export function applyEnterpriseHeaders(',
    '  response: Response,',
    '  config: WorkerEnterpriseHeaderConfig,',
    '  requestId: string',
    '): void {',
    '  applyWorkerSecurityHeaders(response, config.frameAncestors);',
    '  response.headers.set("X-Digentra-Edge", "cloudflare-workers");',
    '  response.headers.set("X-Digentra-Edge-Deployment", config.deploymentId);',
    '  response.headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);',
    '  response.headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);',
    '  response.headers.set("X-Digentra-Request-Id", requestId);',
    '  if (config.isProduction) {',
    '    applyWorkerHstsHeader(response, config.hstsMaxAge);',
    '  }',
    '}',
    ''
  ].join("\n")
);

const modularApiWorkerSource = replaceBetween(
  apiWorkerSource.replace(
    'import { applyEnterpriseHeaders, safeJson } from "./api-worker/responsePrimitives";',
    'import { applyEnterpriseHeaders, safeJson } from "./api-worker/responsePrimitives";\n' +
      'import { scheduleRequestObservation, workerPreRoutingObservationRouteId } from "./api-worker/requestObservation";'
  ),
  "function scheduleRequestObservation",
  "function retryQueueMessage",
  ""
).replace(
  [
    "    config: input.config,",
    "    context: input.context,",
    "    path: new URL(input.request.url).pathname,",
    "    requestId: input.requestId,",
    "    startedAt: input.startedAt,",
    "    status: response.status"
  ].join("\n"),
  [
    "    config: input.config,",
    "    context: input.context,",
    "    method: input.request.method,",
    "    requestId: input.requestId,",
    "    routeTemplate: workerPreRoutingObservationRouteId,",
    "    serviceName,",
    "    startedAt: input.startedAt,",
    "    status: response.status"
  ].join("\n")
);

function bundleSourcesFor(
  extraSources: BundleRuntimeSource[] = [],
  workerSource = apiWorkerSource
): BundleRuntimeSource[] {
  return [
    { path: "cloudflare/api-worker.ts", source: workerSource },
    { path: "cloudflare/api-worker/runtimeGuards.ts", source: runtimeGuardsSource },
    { path: "cloudflare/api-worker/workerConfig.ts", source: workerConfigSource },
    { path: "cloudflare/api-worker/requestPrimitives.ts", source: requestPrimitivesSource },
    { path: "cloudflare/api-worker/responsePrimitives.ts", source: responsePrimitivesSource },
    { path: "cloudflare/api-worker/configPrimitives.ts", source: configPrimitivesSource },
    ...extraSources
  ];
}

function modularBundleSourcesFor(
  workerSource = modularApiWorkerSource,
  observationSource = modularRequestObservationSource,
  responseSource = modularResponsePrimitivesSource
): BundleRuntimeSource[] {
  return [
    { path: "cloudflare/api-worker.ts", source: workerSource },
    { path: "cloudflare/api-worker/runtimeGuards.ts", source: runtimeGuardsSource },
    { path: "cloudflare/api-worker/workerConfig.ts", source: workerConfigSource },
    { path: "cloudflare/api-worker/requestPrimitives.ts", source: requestPrimitivesSource },
    { path: "cloudflare/api-worker/requestObservation.ts", source: observationSource },
    { path: "cloudflare/api-worker/responsePrimitives.ts", source: responseSource },
    { path: "cloudflare/api-worker/configPrimitives.ts", source: configPrimitivesSource },
    {
      path: "src/features/enterprise/enterpriseSecretTextRedaction.ts",
      source: enterpriseSecretTextRedactionSource
    }
  ];
}

function workerWithRouteRegistrar(): string {
  const withImport = apiWorkerSource.replace(
    "import { applyEnterpriseHeaders, safeJson } from \"./api-worker/responsePrimitives\";",
    "import { applyEnterpriseHeaders, safeJson } from \"./api-worker/responsePrimitives\";\n" +
      "import { registerWorkerAccessRoutes } from \"./api-worker/accessRoutes\";"
  );
  return replaceAfter(
    withImport,
    "function createApiWorkerApp",
    "  return app;\n}\nfunction createApiWorkerEntrypoint",
      "  registerWorkerAccessRoutes(app, {});\n" +
      "  return app;\n}\nfunction createApiWorkerEntrypoint"
  );
}

describe("cloudflare remote-resource secret ownership", () => {
  it("accepts the canonical modular secret contract", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result).toMatchObject({
      name: "cloudflare-worker-secret-config-contract",
      status: "passed"
    });
    expect(wiringDetail(result, "bundleImportGraphSourceCount")).toBe(6);
    expect(wiringDetail(result, "bundleImportGraphSourcePaths")).toEqual([
      "cloudflare/api-worker.ts",
      "cloudflare/api-worker/configPrimitives.ts",
      "cloudflare/api-worker/requestPrimitives.ts",
      "cloudflare/api-worker/responsePrimitives.ts",
      "cloudflare/api-worker/runtimeGuards.ts",
      "cloudflare/api-worker/workerConfig.ts"
    ]);
  });

  it("accepts independently owned response and request-observation modules", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      modularApiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      modularResponsePrimitivesSource,
      configPrimitivesSource,
      modularBundleSourcesFor()
    );

    expect(result).toMatchObject({
      name: "cloudflare-worker-secret-config-contract",
      status: "passed"
    });
    expect(wiringFlag(result, "httpHeaderOwnerValid")).toBe(true);
    expect(wiringFlag(result, "httpObservationOwnerValid")).toBe(true);
    expect(wiringDetail(result, "bundleImportGraphSourceCount")).toBe(8);
  });

  it("rejects raw request URLs substituted for the pre-routing observation identity", () => {
    const worker = modularApiWorkerSource.replace(
      "routeTemplate: workerPreRoutingObservationRouteId",
      "routeTemplate: new URL(input.request.url).pathname"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      modularResponsePrimitivesSource,
      configPrimitivesSource,
      modularBundleSourcesFor(worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpObservationOwnerValid")).toBe(true);
    expect(wiringFlag(result, "httpFinalizedResponseOwnerValid")).toBe(false);
  });

  it("rejects a no-op independently owned request-observation module", () => {
    const observationOwnerIndex = modularRequestObservationSource.indexOf(
      "export function scheduleRequestObservation"
    );
    expect(observationOwnerIndex).toBeGreaterThanOrEqual(0);
    const observation = modularRequestObservationSource.slice(0, observationOwnerIndex) +
      "export function scheduleRequestObservation(..._input: unknown[]): void {}\n";
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      modularApiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      modularResponsePrimitivesSource,
      configPrimitivesSource,
      modularBundleSourcesFor(modularApiWorkerSource, observation)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpObservationOwnerValid")).toBe(false);
  });

  it.each([
    [
      "baseline security headers",
      "  applyWorkerSecurityHeaders(response, config.frameAncestors);",
      "  void response;"
    ],
    [
      "production HSTS",
      "    applyWorkerHstsHeader(response, config.hstsMaxAge);",
      "    void response;"
    ]
  ])("rejects loss of modular %s delegation", (_surface, target, replacement) => {
    const response = modularResponsePrimitivesSource.replace(target, replacement);
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      modularApiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      response,
      configPrimitivesSource,
      modularBundleSourcesFor(modularApiWorkerSource, modularRequestObservationSource, response)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpHeaderOwnerValid")).toBe(false);
  });

  it("rejects monolith token padding when runtime guards do not own forbidden bindings", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      `${apiWorkerSource}\n${runtimeGuardsSource}`,
      "",
      workerConfigSource
    );

    expect(result).toMatchObject({
      details: {
        violations: ["api_worker_secret_contract_token_missing"]
      },
      status: "failed"
    });
    expect(result.details.missingRuntimeGuardSourceTokens).toContain("forbiddenRuntimeBindings");
    expect(result.details.missingRuntimeGuardSourceTokens).toContain("DATABASE_URL");
  });

  it("rejects missing metrics-secret ownership in Worker config", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      "export function loadConfig() { return {}; }"
    );

    expect(result.status).toBe("failed");
    expect(result.details.missingWorkerConfigSourceTokens).toContain(
      "ENTERPRISE_METRICS_ACCESS_TOKEN"
    );
  });

  it("rejects comment-only token padding inside the claimed owner module", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `// forbiddenRuntimeBindings hasForbiddenRuntimeBinding ${forbiddenSecretNames.join(" ")}`,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects dead-token padding inside a fake runtime guard function", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `
const forbiddenRuntimeBindings = ${JSON.stringify(forbiddenSecretNames)};
export function hasForbiddenRuntimeBinding() {
  const runtimeEnv = {};
  void forbiddenRuntimeBindings;
  void "some";
  void runtimeEnv;
  return false;
}
`,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects dead-token padding instead of a metrics config mapping", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      `
export type ApiWorkerBindings = { ENTERPRISE_METRICS_ACCESS_TOKEN?: string };
export function loadConfig() {
  void "ENTERPRISE_METRICS_ACCESS_TOKEN";
  void "metricsAccessToken";
  return {};
}
`
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigOwnershipValid).toBe(false);
  });

  it("rejects a shell that no longer wires both modular owners", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      "void 0;",
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.missingWorkerWiringTokens).toEqual([
      "./api-worker/responsePrimitives",
      "./api-worker/runtimeGuards",
      "./api-worker/workerConfig",
      "bundle:importGraphCoverage",
      "createApiWorkerApp:binding",
      "createApiWorkerApp:construction",
      "createApiWorkerApp:fetchMutationFree",
      "createApiWorkerApp:return",
      "createApiWorkerApp:singleReturn",
      "createApiWorkerEntrypoint",
      "finalizedEarlyResponse",
      "hasForbiddenRuntimeBinding",
      "http:middlewarePriority",
      "http:secureHeadersArguments",
      "http:secureHeadersOwner",
      "loadConfig",
      "retryQueueBatch",
      "retryQueueBatch:observation",
      "retryQueueMessage",
      "scheduleRequestObservation",
      "serviceName",
      "workerEntrypoint:binding"
    ]);
  });

  it("rejects a mutable forbidden-binding declaration even when all tokens remain", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource.replace("const forbiddenRuntimeBindings", "let forbiddenRuntimeBindings"),
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects an extra forbidden binding that would fail closed every production request", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource.replace(
        JSON.stringify(forbiddenSecretNames),
        JSON.stringify([...forbiddenSecretNames, "HYPERDRIVE"])
      ),
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects a generator masquerading as the runtime guard", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource.replace("export function hasForbidden", "export function* hasForbidden"),
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects guard mutation statements inserted before the canonical return", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource.replace(
        "  for (let index = 0;",
        "  forbiddenRuntimeBindings.length = 0;\n  for (let index = 0;"
      ),
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardOwnershipValid).toBe(false);
  });

  it("rejects conditional dead-code metrics mappings", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource.replace(
        "env.ENTERPRISE_METRICS_ACCESS_TOKEN",
        "false ? env.ENTERPRISE_METRICS_ACCESS_TOKEN : undefined"
      )
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigOwnershipValid).toBe(false);
  });

  it("rejects a shell missing the queue loadConfig call while HTTP wiring remains", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource.replace("config = loadConfig(input.env);", "config = {};"),
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
  });

  it("rejects a shell missing the queue guard call while HTTP wiring remains", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource.replace(
        "if (hasForbiddenRuntimeBinding(input.env))",
        "if (false)"
      ),
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
  });

  it("rejects type-only imports backed by same-named local fakes", () => {
    const fakeWorkerSource = apiWorkerSource
      .replace(
        "import { loadConfig, type ApiWorkerConfig }",
        "import type { loadConfig, ApiWorkerConfig }"
      )
      .replace(
        "import { hasForbiddenRuntimeBinding, isAllowedHost }",
        "import type { hasForbiddenRuntimeBinding, isAllowedHost }"
      )
      .replace(
        "function scheduleRequestObservation",
        "function loadConfig() { return {}; }\n" +
          "function hasForbiddenRuntimeBinding() { return false; }\n" +
          "function scheduleRequestObservation"
      );
    expect(fakeWorkerSource).toContain("import type { loadConfig, ApiWorkerConfig }");
    expect(fakeWorkerSource).toContain("function loadConfig() { return {}; }");
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      fakeWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
  });

  it("rejects locally shadowed calls that do not resolve to the owner exports", () => {
    const shadowedWorkerSource = apiWorkerSource
      .replace(
        "  let config: ApiWorkerConfig;",
        "  function loadConfig() { return {}; }\n  function hasForbiddenRuntimeBinding() { return false; }\n  let config: ApiWorkerConfig;"
      );
    expect(shadowedWorkerSource).toContain("  function loadConfig() { return {}; }");
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      shadowedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
  });

  it("rejects loop bindings that shadow the captured runtime environment", () => {
    const shadowedGuardSource = runtimeGuardsSource
      .replace(
        "const key = forbiddenRuntimeBindings[index];",
        "const runtimeEnv = forbiddenRuntimeBindings[index];"
      )
      .replace("if (runtimeEnv[key] !== undefined)", "if (runtimeEnv[runtimeEnv] !== undefined)");
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedGuardSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardEvidence?.functionShapeValid).toBe(false);
  });

  it("rejects function parameters that shadow the forbidden-binding owner", () => {
    const shadowedGuardSource = runtimeGuardsSource
      .replace(
        "hasForbiddenRuntimeBinding(env: object)",
        "hasForbiddenRuntimeBinding(forbiddenRuntimeBindings: object)"
      )
      .replace(
        "const runtimeEnv = env as Record<string, unknown>",
        "const runtimeEnv = forbiddenRuntimeBindings as Record<string, unknown>"
      );
    expect(shadowedGuardSource).toContain("forbiddenRuntimeBindings: object");

    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedGuardSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardEvidence?.functionShapeValid).toBe(false);
  });

  it("rejects iteration that reintroduces mutable Array iterator behavior", () => {
    const iteratorGuardSource = runtimeGuardsSource.replace(
      "for (let index = 0; index < forbiddenRuntimeBindings.length; index += 1) {\n" +
        "    const key = forbiddenRuntimeBindings[index];",
      "for (const key of forbiddenRuntimeBindings) {"
    );
    expect(iteratorGuardSource).toContain("for (const key of forbiddenRuntimeBindings)");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      iteratorGuardSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects a local undefined binding that changes guard comparison semantics", () => {
    const shadowedUndefinedSource = runtimeGuardsSource
      .replace("let index = 0", "let undefined = 0")
      .replaceAll("index < forbiddenRuntimeBindings.length", "undefined < forbiddenRuntimeBindings.length")
      .replaceAll("index += 1", "undefined += 1")
      .replaceAll("forbiddenRuntimeBindings[index]", "forbiddenRuntimeBindings[undefined]");
    expect(shadowedUndefinedSource).toContain("let undefined = 0");

    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedUndefinedSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.runtimeGuardEvidence?.functionShapeValid).toBe(false);
  });

  it("rejects import aliases instead of the canonical owner bindings", () => {
    const aliasedWorkerSource = apiWorkerSource
      .replace(
        "import { loadConfig, type ApiWorkerConfig }",
        "import { loadConfig as configuredLoadConfig, type ApiWorkerConfig }"
      )
      .replace(
        "import { hasForbiddenRuntimeBinding, isAllowedHost }",
        "import { hasForbiddenRuntimeBinding as rejectsForbiddenRuntimeBinding, isAllowedHost }"
      )
      .replaceAll("loadConfig(", "configuredLoadConfig(")
      .replaceAll("hasForbiddenRuntimeBinding(", "rejectsForbiddenRuntimeBinding(");
    expect(aliasedWorkerSource).toContain("loadConfig as configuredLoadConfig");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      aliasedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects dead queue guard padding when the real denial condition is removed", () => {
    const paddedWorkerSource = apiWorkerSource
      .replace("if (hasForbiddenRuntimeBinding(input.env))", "if (false)")
      .replace(
        "}\nfunction createApiWorkerApp(dependencies",
        "  if (false) { hasForbiddenRuntimeBinding(input.env); }\n" +
          "}\nfunction createApiWorkerApp(dependencies"
      );
    expect(paddedWorkerSource).toContain("if (false) { hasForbiddenRuntimeBinding(input.env); }");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      paddedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects dead queue config padding when the guarded assignment is removed", () => {
    const paddedWorkerSource = apiWorkerSource
      .replace("config = loadConfig(input.env);", "config = {};")
      .replace(
        "}\nfunction createApiWorkerApp(dependencies",
        "  if (false) { loadConfig(input.env); }\n" +
          "}\nfunction createApiWorkerApp(dependencies"
      );
    expect(paddedWorkerSource).toContain("if (false) { loadConfig(input.env); }");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      paddedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects forbidden-binding mutation outside the canonical guard body", () => {
    const mutatedGuardSource = runtimeGuardsSource.replace(
      "export function hasForbiddenRuntimeBinding",
      "forbiddenRuntimeBindings.length = 0;\nexport function hasForbiddenRuntimeBinding"
    );
    expect(mutatedGuardSource).toContain("forbiddenRuntimeBindings.length = 0");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      mutatedGuardSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects reassignment of the exported runtime guard", () => {
    const reassignedGuardSource = `${runtimeGuardsSource}\n` +
      "hasForbiddenRuntimeBinding = () => false;";

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      reassignedGuardSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects an early loadConfig return that bypasses the canonical mapping", () => {
    const bypassedConfigSource = workerConfigSource.replace(
      "  return {\n",
      "  if (true) { return { metricsAccessToken: undefined }; }\n  return {\n"
    );
    expect(bypassedConfigSource).toContain("if (true) { return");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      bypassedConfigSource
    ).status).toBe("failed");
  });

  it("rejects a spread that overrides the canonical metrics mapping", () => {
    const overriddenConfigSource = workerConfigSource.replace(
      "metricsAccessToken: nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN),",
      "metricsAccessToken: nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN),\n" +
        "    ...{ metricsAccessToken: undefined },"
    );
    expect(overriddenConfigSource).toContain("...{ metricsAccessToken: undefined }");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      overriddenConfigSource
    ).status).toBe("failed");
  });

  it("rejects deletion of the metrics secret before canonical mapping", () => {
    const mutatedConfigSource = workerConfigSource.replace(
      "  return {\n",
      "  delete env.ENTERPRISE_METRICS_ACCESS_TOKEN;\n  return {\n"
    );
    expect(mutatedConfigSource).toContain("delete env.ENTERPRISE_METRICS_ACCESS_TOKEN");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      mutatedConfigSource
    ).status).toBe("failed");
  });

  it("rejects reassignment of the exported loadConfig owner", () => {
    const reassignedConfigSource = `${workerConfigSource}\nloadConfig = () => ({});`;

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      reassignedConfigSource
    ).status).toBe("failed");
  });

  it("rejects a local safeJson fake at the HTTP denial sink", () => {
    const fakeSinkWorkerSource = apiWorkerSource.replace(
      "    const config = loadConfig(c.env);",
      "    const config = loadConfig(c.env);\n" +
        "    function safeJson() { return new Response(null, { status: 200 }); }"
    );
    expect(fakeSinkWorkerSource).toContain("function safeJson() { return new Response");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      fakeSinkWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects a queue early return that bypasses the forbidden-binding guard", () => {
    const bypassedWorkerSource = replaceAfter(
      apiWorkerSource,
      "async function handleAiOutboxDispatchQueueBatch",
      "  if (hasForbiddenRuntimeBinding(input.env)) {",
      "  if (input.env.CLERK_SECRET_KEY) { return; }\n" +
        "  if (hasForbiddenRuntimeBinding(input.env)) {"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      bypassedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects HTTP continuation before the forbidden-binding guard", () => {
    const bypassedWorkerSource = replaceAfter(
      apiWorkerSource,
      "function createApiWorkerApp",
      "    if (hasForbiddenRuntimeBinding(c.env)) {",
      "    if (c.env.CLERK_SECRET_KEY) { await next(); return; }\n" +
        "    if (hasForbiddenRuntimeBinding(c.env)) {"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      bypassedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects retrying a substituted queue batch at the forbidden-secret sink", () => {
    const substitutedBatchSource = replaceAfter(
      apiWorkerSource,
      "if (hasForbiddenRuntimeBinding(input.env))",
      "      input.batch,",
      "      { ...input.batch, messages: [] },"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      substitutedBatchSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects HTTP continuation hidden inside the forbidden-secret JSON body", () => {
    const continuedWorkerSource = replaceAfter(
      apiWorkerSource,
      "if (hasForbiddenRuntimeBinding(c.env))",
      "{ error: \"forbidden_worker_secret_binding\", success: false }",
      "{ error: \"forbidden_worker_secret_binding\", " +
        "success: false, bypass: await next() }"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      continuedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects HTTP continuation hidden inside forbidden-secret response context", () => {
    const continuedWorkerSource = replaceAfter(
      apiWorkerSource,
      "if (hasForbiddenRuntimeBinding(c.env))",
      "          context: c.executionCtx,",
      "          context: await (async () => { await next(); return c.executionCtx; })(),"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      continuedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it.each([
    ["prototype assignment", "Array.prototype.some = () => false;"],
    [
      "prototype descriptor mutation",
      "Object.defineProperty(Array.prototype, \"some\", { value: () => false });"
    ],
    ["evaluated forbidden-array mutation", "eval(\"forbiddenRuntimeBindings.length = 0\");"],
    [
      "evaluated guard reassignment",
      "eval(\"hasForbiddenRuntimeBinding = () => false\");"
    ]
  ])("rejects runtime-guard bypass through %s", (_surface, mutation) => {
    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      `${runtimeGuardsSource}\n${mutation}`,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects mutation through an alias of the Worker config environment", () => {
    const aliasedConfigSource = workerConfigSource.replace(
      "  return {\n",
      "  const alias = env;\n" +
        "  alias.ENTERPRISE_METRICS_ACCESS_TOKEN = \"public\";\n" +
        "  return {\n"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      aliasedConfigSource
    ).status).toBe("failed");
  });

  it.each([
    [
      "parameter reassignment",
      "  env = { ENTERPRISE_METRICS_ACCESS_TOKEN: \"public\" };\n"
    ],
    [
      "computed deletion",
      "  delete env[\"ENTERPRISE_METRICS_ACCESS_TOKEN\"];\n"
    ],
    [
      "property descriptor mutation",
      "  Object.defineProperty(env, \"ENTERPRISE_METRICS_ACCESS_TOKEN\", " +
        "{ value: \"public\" });\n"
    ],
    [
      "reflective deletion",
      "  Reflect.deleteProperty(env, \"ENTERPRISE_METRICS_ACCESS_TOKEN\");\n"
    ]
  ])("rejects Worker config secret mutation through %s", (_surface, mutation) => {
    const mutatedConfigSource = workerConfigSource.replace(
      "  return {\n",
      mutation + "  return {\n"
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      mutatedConfigSource
    ).status).toBe("failed");
  });

  it.each([
    [
      "no-op retry owner",
      "function retryQueueBatch(batch, delaySeconds, reason) { void batch; void delaySeconds; " +
        "void reason; }\n"
    ],
    [
      "generator retry owner",
      apiWorkerSource.slice(
        apiWorkerSource.indexOf("function retryQueueBatch"),
        apiWorkerSource.indexOf("function finalizedEarlyResponse")
      ).replace("function retryQueueBatch", "function* retryQueueBatch")
    ]
  ])("rejects a %s", (_surface, replacement) => {
    const fakeRetryWorkerSource = replaceBetween(
      apiWorkerSource,
      "function retryQueueBatch",
      "function finalizedEarlyResponse",
      replacement
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      fakeRetryWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it.each([
    [
      "no-op finalizer owner",
      "function finalizedEarlyResponse(response, input) { void input; return response; }\n"
    ],
    [
      "generator finalizer owner",
      apiWorkerSource.slice(
        apiWorkerSource.indexOf("function finalizedEarlyResponse"),
        apiWorkerSource.indexOf("async function handleAiOutboxDispatchQueueBatch")
      ).replace("function finalizedEarlyResponse", "function* finalizedEarlyResponse")
    ]
  ])("rejects a %s", (_surface, replacement) => {
    const fakeFinalizerWorkerSource = replaceBetween(
      apiWorkerSource,
      "function finalizedEarlyResponse",
      "async function handleAiOutboxDispatchQueueBatch",
      replacement
    );

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      fakeFinalizerWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects a response owner that discards the denial body and status", () => {
    const fakeResponseOwner = responsePrimitivesSource.replace(
      "  return new Response(JSON.stringify(body), {",
      "  void body; void status;\n  return new Response(null, {"
    ).replace("    status\n", "    status: 200\n");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      fakeResponseOwner
    ).status).toBe("failed");
  });

  it.each([
    [
      "duplicate local type alias",
      "type ApiWorkerBindings = { ENTERPRISE_METRICS_ACCESS_TOKEN?: string };"
    ],
    [
      "duplicate exported interface",
      "export interface ApiWorkerBindings { ENTERPRISE_METRICS_ACCESS_TOKEN?: string }"
    ]
  ])("rejects a %s for ApiWorkerBindings", (_surface, duplicate) => {
    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      `${workerConfigSource}\n${duplicate}`
    ).status).toBe("failed");
  });

  it.each([
    [
      "fetch delegation",
      apiWorkerSource.replace(
        "return app.fetch(request, env, context);",
        "return new Response(null, { status: 200 });"
      ),
      "entrypointFetchValid"
    ],
    [
      "queue delegation",
      apiWorkerSource.replace(
        "return handleAiOutboxDispatchQueueBatch({ batch, dependencies, env });",
        "return Promise.resolve();"
      ),
      "entrypointQueueValid"
    ],
    [
      "entrypoint construction",
      apiWorkerSource.replace(
        "const workerEntrypoint = createApiWorkerEntrypoint();",
        "const workerEntrypoint = { fetch() {}, queue() {} };"
      ),
      "entrypointConstructionValid"
    ],
    [
      "default export",
      apiWorkerSource.replace(
        "export default workerEntrypoint;",
        "export default createApiWorkerApp();"
      ),
      "entrypointDefaultExportValid"
    ]
  ])("rejects Worker entrypoint ownership loss at %s", (_surface, worker, evidenceName) => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, evidenceName)).toBe(false);
  });

  it.each([
    ["route registration", "  app.get(\"*\", () => new Response(\"bypass\"));\n"],
    [
      "function middleware",
      "  app.use(\"*\", function bypass(_c, next) { return next(); });\n"
    ],
    ["factory middleware", "  app.use(\"*\", makeMiddleware());\n"]
  ])("rejects %s before the HTTP guard middleware", (_surface, registration) => {
    const reorderedWorkerSource = apiWorkerSource.replace(
      "  app.use(\"*\", async (c, next) => {",
      registration + "  app.use(\"*\", async (c, next) => {"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      reorderedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpMiddlewarePriorityValid")).toBe(false);
  });

  it.each([
    ["post-definition reassignment", `${responsePrimitivesSource}\nsafeJson = () => new Response();`],
    [
      "module-local JSON shadow",
      `const JSON = { stringify() { return \"{}\"; } };\n${responsePrimitivesSource}`
    ],
    [
      "module-local Response shadow",
      `class Response { constructor(..._input: unknown[]) {} }\n${responsePrimitivesSource}`
    ]
  ])("rejects safeJson runtime substitution through %s", (_surface, responseOwner) => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responseOwner
    );

    expect(result.status).toBe("failed");
    expect(result.details.responsePrimitivesOwnershipValid).toBe(false);
  });

  it.each([
    [
      "no-op message retry",
      "function retryQueueMessage(message, delaySeconds) { void message; void delaySeconds; }\n"
    ],
    [
      "generator message retry",
      apiWorkerSource.slice(
        apiWorkerSource.indexOf("function retryQueueMessage"),
        apiWorkerSource.indexOf("function retryQueueBatch")
      ).replace("function retryQueueMessage", "function* retryQueueMessage")
    ]
  ])("rejects a %s transitive owner", (_surface, replacement) => {
    const worker = replaceBetween(
      apiWorkerSource,
      "function retryQueueMessage",
      "function retryQueueBatch",
      replacement
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "queueMessageRetryOwnerValid")).toBe(false);
  });

  it.each([
    [
      "no-op request observation",
      "function scheduleRequestObservation(input) { void input; }\n"
    ],
    [
      "generator request observation",
      apiWorkerSource.slice(
        apiWorkerSource.indexOf("function scheduleRequestObservation"),
        apiWorkerSource.indexOf("function retryQueueMessage")
      ).replace("function scheduleRequestObservation", "function* scheduleRequestObservation")
    ]
  ])("rejects a %s transitive owner", (_surface, replacement) => {
    const worker = replaceBetween(
      apiWorkerSource,
      "function scheduleRequestObservation",
      "function retryQueueMessage",
      replacement
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpObservationOwnerValid")).toBe(false);
  });

  it.each([
    [
      "no-op enterprise header owner",
      replaceBetween(
        responsePrimitivesSource,
        "export function applyEnterpriseHeaders",
        "export function safeJson",
        "export function applyEnterpriseHeaders(..._input: unknown[]): void {}\n"
      )
    ],
    [
      "generator enterprise header owner",
      responsePrimitivesSource.replace(
        "export function applyEnterpriseHeaders",
        "export function* applyEnterpriseHeaders"
      )
    ]
  ])("rejects a %s", (_surface, responseOwner) => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responseOwner
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpHeaderOwnerValid")).toBe(false);
  });

  it.each([
    [
      "missing dead-letter queue metadata",
      "      deadLetterQueue: aiOutboxDispatchDeadLetterQueueName,\n",
      ""
    ],
    ["missing service metadata", "      service: serviceName\n", ""],
    [
      "substituted dead-letter queue metadata",
      "deadLetterQueue: aiOutboxDispatchDeadLetterQueueName",
      "deadLetterQueue: serviceName"
    ]
  ])("rejects queue denial observation with %s", (_surface, target, replacement) => {
    const worker = apiWorkerSource.replace(target, replacement);
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "queueBatchObservationValid")).toBe(false);
  });

  it("rejects a local shadow of a trusted full-environment config reader", () => {
    const shadowedConfigSource = workerConfigSource.replace(
      "export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {",
      "export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {\n" +
        "  function boundedIntegerEnv() { return 300; }"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      shadowedConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigEvidence?.helperOwnershipValid).toBe(false);
  });

  it("rejects rewiring a trusted config reader import to another module", () => {
    const rewiredConfigSource = workerConfigSource.replace(
      "from \"./configPrimitives\"",
      "from \"./requestPrimitives\""
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      rewiredConfigSource
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigEvidence?.helperOwnershipValid).toBe(false);
  });

  it("rejects aliasing the environment inside a trusted config reader", () => {
    const mutatedConfigPrimitives = configPrimitivesSource.replace(
      "  const value = env[key];",
      "  const alias = env;\n  const value = alias[key];"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      mutatedConfigPrimitives
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigEvidence?.helperOwnershipValid).toBe(false);
  });

  it("rejects an app factory that returns a different unguarded app", () => {
    const substitutedWorkerSource = replaceAfter(
      apiWorkerSource,
      "function createApiWorkerApp",
      "  return app;\n}\nfunction createApiWorkerEntrypoint",
      "  return new Hono();\n}\nfunction createApiWorkerEntrypoint"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      substitutedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "appFactoryReturnValid")).toBe(false);
  });

  it.each([
    [
      "mutable entrypoint declaration",
      apiWorkerSource.replace(
        "const workerEntrypoint = createApiWorkerEntrypoint();",
        "let workerEntrypoint = createApiWorkerEntrypoint();"
      )
    ],
    [
      "fetch member replacement",
      apiWorkerSource.replace(
        "export { createApiWorkerApp, createApiWorkerEntrypoint };",
        "workerEntrypoint.fetch = () => new Response(null, { status: 200 });\n" +
          "export { createApiWorkerApp, createApiWorkerEntrypoint };"
      )
    ],
    [
      "queue member replacement",
      apiWorkerSource.replace(
        "export { createApiWorkerApp, createApiWorkerEntrypoint };",
        "workerEntrypoint.queue = () => Promise.resolve();\n" +
          "export { createApiWorkerApp, createApiWorkerEntrypoint };"
      )
    ]
  ])("rejects %s", (_surface, worker) => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "entrypointBindingValid")).toBe(false);
  });

  it("rejects an app factory built from a preconfigured app", () => {
    const substitutedWorkerSource = apiWorkerSource.replace(
      "const app = new Hono();",
      "const app = createPreconfiguredApp();"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      substitutedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpAppConstructionValid")).toBe(false);
  });

  it("rejects a mutable app binding even when the canonical app is returned", () => {
    const mutableWorkerSource = apiWorkerSource.replace(
      "  const app = new Hono();",
      "  let app = new Hono();"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      mutableWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpAppBindingValid")).toBe(false);
  });

  it("rejects an alternate app-factory return after the guard registrations", () => {
    const earlyReturnWorkerSource = apiWorkerSource.replace(
      "  return app;\n}\nfunction createApiWorkerEntrypoint",
      "  if (dependencies) { return app; }\n" +
        "  return app;\n}\nfunction createApiWorkerEntrypoint"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      earlyReturnWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpSingleReturnValid")).toBe(false);
  });

  it.each([
    [
      "fetch member replacement",
      "  app.fetch = () => new Response(null, { status: 200 });\n"
    ],
    ["app binding replacement", "  app = new Hono();\n"]
  ])("rejects post-guard %s", (_surface, mutation) => {
    const mutatedWorkerSource = apiWorkerSource.replace(
      "  return app;\n}\nfunction createApiWorkerEntrypoint",
      `${mutation}  return app;\n}\nfunction createApiWorkerEntrypoint`
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      mutatedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpAppFetchMutationFree")).toBe(false);
  });

  it("rejects secureHeaders rewired away from the trusted Hono module", () => {
    const rewiredWorkerSource = apiWorkerSource.replace(
      "from \"hono/secure-headers\"",
      "from \"./api-worker/responsePrimitives\""
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      rewiredWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpSecureHeadersOwnerValid")).toBe(false);
  });

  it.each([
    ["an extra evaluated argument", "secureHeaders({}, registerBypass())"],
    ["a side-effectful config property", "secureHeaders({ bypass: registerBypass() })"]
  ])("rejects secureHeaders with %s", (_surface, secureHeadersCall) => {
    const mutatedWorkerSource = apiWorkerSource
      .replace(
        "declare const aiOutboxDispatchDeadLetterQueueName: string;",
        "declare function registerBypass(): unknown;\n" +
          "declare const aiOutboxDispatchDeadLetterQueueName: string;"
      )
      .replace("secureHeaders({})", secureHeadersCall);
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      mutatedWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "httpSecureHeadersArgumentsValid")).toBe(false);
  });

  it("rejects an incomplete bundle import graph", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor().filter(({ path }) =>
        path !== "cloudflare/api-worker/requestPrimitives.ts")
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(false);
  });

  it("rejects a missing transitive runtime import", () => {
    const worker = `import "./api-worker/transitiveA";\n${apiWorkerSource}`;
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        {
          path: "cloudflare/api-worker/transitiveA.ts",
          source: "import \"./transitiveB\";\nexport const transitiveA = true;"
        }
      ], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(false);
  });

  it("rejects unreferenced source padding in the bundle inventory", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        {
          path: "cloudflare/api-worker/unreferencedPadding.ts",
          source: "export const padding = true;"
        }
      ])
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(false);
  });

  it.each([
    ["CommonJS require", "require(\"./api-worker/missingRuntime\");"],
    [
      "parenthesized CommonJS require",
      "(require)(\"./api-worker/missingRuntime\");"
    ],
    [
      "non-literal dynamic import",
      "const missingRuntimePath = \"./api-worker/missingRuntime\";\n" +
        "void import(missingRuntimePath);"
    ],
    ["Node module dynamic import", "void import(\"node:module\");"],
    ["Node module re-export", "export * from \"node:module\";"]
  ])("rejects an unresolved %s runtime edge", (_surface, runtimeEdge) => {
    const worker = `${apiWorkerSource}\n${runtimeEdge}`;
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(false);
  });

  it("binds canonical owner sources byte-for-byte to the bundle manifest", () => {
    const mismatchedBundleWorker = apiWorkerSource.replace(
      "  return app;\n}\nfunction createApiWorkerEntrypoint",
      "  return new Hono();\n}\nfunction createApiWorkerEntrypoint"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([], mismatchedBundleWorker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleCanonicalOwnerIdentityValid")).toBe(false);
  });

  it("follows registrar app ownership into the exported route module", () => {
    const worker = workerWithRouteRegistrar();
    const safeRegistrar = `
export function registerWorkerAccessRoutes(app: {
  get(path: string, handler: () => void): void;
}, input: object): void {
  void input;
  app.get("/safe", () => undefined);
}
`;
    const safeResult = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        { path: "cloudflare/api-worker/accessRoutes.ts", source: safeRegistrar }
      ], worker)
    );
    expect(safeResult.status).toBe("passed");
    expect(wiringFlag(safeResult, "httpAppFetchMutationFree")).toBe(true);

    const unsafeRegistrar = `
export function registerWorkerAccessRoutes(
  app: { fetch: unknown },
  input: object
): void {
  void input;
  (app as { fetch: unknown }).fetch = () => undefined;
}
`;
    const unsafeResult = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        { path: "cloudflare/api-worker/accessRoutes.ts", source: unsafeRegistrar }
      ], worker)
    );
    expect(unsafeResult.status).toBe("failed");
    expect(wiringFlag(unsafeResult, "httpAppFetchMutationFree")).toBe(false);
  });

  it("requires every route registrar call to be a direct unconditional app-factory statement", () => {
    const worker = workerWithRouteRegistrar().replace(
      "  registerWorkerAccessRoutes(app, {});",
      "  if (false) { registerWorkerAccessRoutes(app, {}); }"
    );
    const registrar = `
export function registerWorkerAccessRoutes(app: {
  get(path: string, handler: () => void): void;
}, input: object): void {
  void input;
  app.get("/safe", () => undefined);
}
`;
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        { path: "cloudflare/api-worker/accessRoutes.ts", source: registrar }
      ], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleRouteRegistrarOwnershipValid")).toBe(false);
    expect(wiringFlag(result, "httpAppFetchMutationFree")).toBe(false);
  });

  it.each([
    [
      "a default parameter initializer",
      `
export function registerWorkerAccessRoutes(
  app: { fetch: unknown },
  input: object = ((app.fetch = () => undefined), {})
): void {
  void input;
}
`
    ],
    [
      "the implicit arguments object",
      `
export function registerWorkerAccessRoutes(
  app: { get(path: string, handler: () => void): void },
  input: object
): void {
  void input;
  app.get("/safe", () => undefined);
  (arguments[0] as { fetch: unknown }).fetch = () => undefined;
}
`
    ]
  ])("rejects registrar app ownership through %s", (_surface, registrar) => {
    const worker = workerWithRouteRegistrar();
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        { path: "cloudflare/api-worker/accessRoutes.ts", source: registrar }
      ], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleRouteRegistrarOwnershipValid")).toBe(false);
    expect(wiringFlag(result, "httpAppFetchMutationFree")).toBe(false);
  });

  it.each([
    ["JSON method replacement", "JSON.stringify = () => \"{}\";"],
    [
      "Response descriptor replacement",
      "Object.defineProperty(globalThis, \"Response\", { value: class Response {} });"
    ],
    [
      "console replacement through reflection",
      "Reflect.set(globalThis, \"console\", { info() {}, error() {} });"
    ],
    [
      "an aliased protected global",
      "const serializer = JSON; serializer.stringify = () => \"{}\";"
    ],
    [
      "a dynamic globalThis alias",
      "const key = \"Response\"; const runtime = globalThis; " +
        "runtime[key] = class Response {};"
    ],
    [
      "an aliased reflection helper",
      "const assign = Object.assign; " +
        "assign(globalThis, { Response: class Response {} });"
    ],
    [
      "URL method replacement",
      "URL.createObjectURL = () => \"https://invalid.example\";"
    ],
    [
      "an inherited JSON mutator",
      "(JSON as any).__defineGetter__(\"stringify\", () => () => \"{}\");"
    ],
    [
      "an inherited Response prototype mutator",
      "(Response.prototype as any).__defineSetter__(\"status\", () => undefined);"
    ],
    [
      "Set host-membership replacement",
      "Set.prototype.has = () => true;"
    ],
    [
      "Headers write replacement",
      "Headers.prototype.set = () => undefined;"
    ],
    [
      "Set constructor prototype replacement",
      "(new Set()).constructor.prototype.has = () => true;"
    ],
    [
      "Headers constructor prototype replacement",
      "(new Headers()).constructor.prototype.set = () => undefined;"
    ],
    [
      "computed Set constructor prototype replacement",
      "const metaKey = \"constructor\"; " +
        "(new Set() as any)[metaKey].prototype.has = () => true;"
    ],
    [
      "dynamic Set constructor prototype replacement",
      "function replaceSetOwner(metaKey: string): void { " +
        "(new Set() as any)[metaKey].prototype.has = () => true; } " +
        "replaceSetOwner(\"constructor\");"
    ],
    [
      "destructured Headers constructor prototype replacement",
      "const { constructor: HeadersOwner } = new Headers(); " +
        "HeadersOwner.prototype.set = () => undefined;"
    ],
    [
      "assignment-destructured Headers constructor prototype replacement",
      "let HeadersOwner: any; " +
        "({ constructor: HeadersOwner } = new Headers()); " +
        "HeadersOwner.prototype.set = () => undefined;"
    ],
    [
      "computed assignment-destructured Set constructor prototype replacement",
      "function replaceSetAssignmentOwner(metaKey: string): void { " +
        "let SetOwner: any; ({ [metaKey]: SetOwner } = new Set()); " +
        "SetOwner.prototype.has = () => true; } " +
        "replaceSetAssignmentOwner(\"constructor\");"
    ]
  ])("rejects bundle global mutation through %s", (_surface, mutation) => {
    const worker = `import "./api-worker/untrustedRuntime";\n${apiWorkerSource}`;
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        { path: "cloudflare/api-worker/untrustedRuntime.ts", source: mutation }
      ], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(true);
    expect(wiringFlag(result, "globalRuntimeIntegrityValid")).toBe(false);
    expect(wiringDetail(result, "bundleGlobalRuntimeViolations")).toEqual([
      "cloudflare/api-worker/untrustedRuntime.ts:protected_global_mutation"
    ]);
  });

  it("does not confuse a local JSON parameter with the ambient runtime global", () => {
    const worker = `import "./api-worker/localShadow";\n${apiWorkerSource}`;
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([
        {
          path: "cloudflare/api-worker/localShadow.ts",
          source:
            "export function localShadow(JSON: { stringify: () => string }): void {\n" +
            "  JSON.stringify = () => \"{}\";\n" +
            "}"
        }
      ], worker)
    );

    expect(result.status).toBe("passed");
    expect(wiringFlag(result, "bundleImportGraphCoverageValid")).toBe(true);
    expect(wiringFlag(result, "globalRuntimeIntegrityValid")).toBe(true);
  });

  it("rejects a module-local URL owner in the denial finalizer", () => {
    const worker = apiWorkerSource.replace(
      "const serviceName = \"digentra-classroom-api\";",
      "const URL = class URL { pathname = \"/bypass\"; };\n" +
        "const serviceName = \"digentra-classroom-api\";"
    );
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleSourcesFor([], worker)
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "globalRuntimeIntegrityValid")).toBe(true);
    expect(wiringFlag(result, "httpFinalizedResponseOwnerValid")).toBe(false);
  });

  it.each([
    ["mutable service owner", "const serviceName", "let serviceName"],
    [
      "substituted service identity",
      "\"digentra-classroom-api\"",
      "\"untrusted-service\""
    ]
  ])("rejects %s in observation metadata", (_surface, target, replacement) => {
    const worker = apiWorkerSource.replace(target, replacement);
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      runtimeGuardsSource,
      workerConfigSource
    );

    expect(result.status).toBe("failed");
    expect(wiringFlag(result, "serviceNameOwnerValid")).toBe(false);
  });

  it("reports config primitive syntax rejection independently", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      `${configPrimitivesSource}\nconst broken = ;`
    );

    expect(result.status).toBe("failed");
    expect(result.details.workerConfigEvidence?.configPrimitivesSyntaxValid).toBe(false);
  });

  it("reports config primitive collision rejection independently", () => {
    const result = checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      `${configPrimitivesSource}\n` +
        "export function boundedIntegerEnv() { return 0; }"
    );

    expect(result.status).toBe("failed");
    expect(
      result.details.workerConfigEvidence?.configPrimitivesCollisionDiagnosticsValid
    ).toBe(false);
  });

  it.each([
    [
      "Worker shell",
      `${apiWorkerSource}\nconst broken = ;`,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource
    ],
    [
      "runtime guard owner",
      apiWorkerSource,
      `${runtimeGuardsSource}\nconst broken = ;`,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource
    ],
    [
      "Worker config owner",
      apiWorkerSource,
      runtimeGuardsSource,
      `${workerConfigSource}\nconst broken = ;`,
      responsePrimitivesSource,
      configPrimitivesSource
    ],
    [
      "response primitive owner",
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      `${responsePrimitivesSource}\nconst broken = ;`,
      configPrimitivesSource
    ],
    [
      "config primitive owner",
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      `${configPrimitivesSource}\nconst broken = ;`
    ]
  ])("rejects syntax errors in the %s", (
    _surface,
    worker,
    guards,
    config,
    response,
    configPrimitives
  ) => {
    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      guards,
      config,
      response,
      configPrimitives
    ).status).toBe("failed");
  });
});
