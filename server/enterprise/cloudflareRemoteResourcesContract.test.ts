import { describe, expect, it } from "vitest";
import { checkSecretConfigContract } from "../../scripts/verify/cloudflare-remote-resources-contract.mjs";

type SecretContractResult = {
  details: {
    missingRuntimeGuardSourceTokens: string[];
    missingWorkerConfigSourceTokens: string[];
    missingWorkerWiringTokens: string[];
    runtimeGuardOwnershipValid: boolean;
    workerConfigOwnershipValid: boolean;
    violations?: string[];
  };
  name: string;
  status: "failed" | "passed";
};

function checkSecretOwnership(
  ...input: [unknown, unknown, string, string, string, string?]
): SecretContractResult {
  const args = input.length === 5
    ? [...input, responsePrimitivesSource]
    : input;
  return (checkSecretConfigContract as unknown as (
    ...args: unknown[]
  ) => SecretContractResult)(...args);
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
import { loadConfig, type ApiWorkerConfig } from "./api-worker/workerConfig";
import { hasForbiddenRuntimeBinding } from "./api-worker/runtimeGuards";
import { safeJson } from "./api-worker/responsePrimitives";
declare const aiOutboxDispatchQueueName: string;
declare function applyEnterpriseHeaders(...input: unknown[]): void;
declare function isAllowedHost(...input: unknown[]): boolean;
declare function requestIdFor(...input: unknown[]): string;
declare function retryQueueMessage(...input: unknown[]): void;
declare function scheduleRequestObservation(...input: unknown[]): void;
function retryQueueBatch(batch, delaySeconds, reason) {
  for (const message of batch.messages) {
    retryQueueMessage(message, delaySeconds);
  }
  console.error(JSON.stringify({ error: reason, queue: batch.queue }));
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
function createApiWorkerApp() {
  const app = { use(...input: unknown[]) { void input; } };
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
  return forbiddenRuntimeBindings.some((key) => runtimeEnv[key] !== undefined);
}
`;

const workerConfigSource = `
import { nonEmptyString } from "./requestPrimitives";
export type ApiWorkerBindings = { ENTERPRISE_METRICS_ACCESS_TOKEN?: string };
export type ApiWorkerConfig = { metricsAccessToken?: string };
export function loadConfig(env: ApiWorkerBindings): ApiWorkerConfig {
  return { metricsAccessToken: nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN) };
}
`;

const responsePrimitivesSource = `
export type WorkerSafeJsonStatus = 200 | 400 | 404 | 421 | 500 | 503;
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

describe("cloudflare remote-resource secret ownership", () => {
  it("accepts the canonical modular secret contract", () => {
    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource
    )).toMatchObject({
      name: "cloudflare-worker-secret-config-contract",
      status: "passed"
    });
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
      "finalizedEarlyResponse",
      "hasForbiddenRuntimeBinding",
      "loadConfig",
      "retryQueueBatch"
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
        "  return forbiddenRuntimeBindings.some",
        "  forbiddenRuntimeBindings.length = 0;\n  return forbiddenRuntimeBindings.some"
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
        "import { hasForbiddenRuntimeBinding }",
        "import type { hasForbiddenRuntimeBinding }"
      )
      .replace(
        "declare function retryQueueMessage",
        "function loadConfig() { return {}; }\nfunction hasForbiddenRuntimeBinding() { return false; }\ndeclare function retryQueueMessage"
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

  it("rejects callback parameters that shadow the captured runtime environment", () => {
    const shadowedGuardSource = runtimeGuardsSource.replace(
      ".some((key) => runtimeEnv[key] !== undefined)",
      ".some((runtimeEnv) => runtimeEnv[runtimeEnv] !== undefined)"
    );
    expect(shadowedGuardSource).toContain("(runtimeEnv) =>");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedGuardSource,
      workerConfigSource
    ).status).toBe("failed");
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

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedGuardSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects async forbidden-binding callbacks whose Promise result is always truthy", () => {
    const asyncGuardSource = runtimeGuardsSource.replace(
      ".some((key) =>",
      ".some(async (key) =>"
    );
    expect(asyncGuardSource).toContain(".some(async (key)");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      asyncGuardSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects a local undefined binding that changes guard comparison semantics", () => {
    const shadowedUndefinedSource = runtimeGuardsSource.replace(
      ".some((key) => runtimeEnv[key] !== undefined)",
      ".some((undefined) => runtimeEnv[undefined] !== undefined)"
    );
    expect(shadowedUndefinedSource).toContain(".some((undefined) =>");

    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      shadowedUndefinedSource,
      workerConfigSource
    ).status).toBe("failed");
  });

  it("rejects import aliases instead of the canonical owner bindings", () => {
    const aliasedWorkerSource = apiWorkerSource
      .replace(
        "import { loadConfig, type ApiWorkerConfig }",
        "import { loadConfig as configuredLoadConfig, type ApiWorkerConfig }"
      )
      .replace(
        "import { hasForbiddenRuntimeBinding }",
        "import { hasForbiddenRuntimeBinding as rejectsForbiddenRuntimeBinding }"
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
        "}\nfunction createApiWorkerApp()",
        "  if (false) { hasForbiddenRuntimeBinding(input.env); }\n}\nfunction createApiWorkerApp()"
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
        "}\nfunction createApiWorkerApp()",
        "  if (false) { loadConfig(input.env); }\n}\nfunction createApiWorkerApp()"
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
      "  return { metricsAccessToken:",
      "  if (true) { return { metricsAccessToken: undefined }; }\n  return { metricsAccessToken:"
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
      "nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN) }",
      "nonEmptyString(env.ENTERPRISE_METRICS_ACCESS_TOKEN), " +
        "...{ metricsAccessToken: undefined } }"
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
      "  return { metricsAccessToken:",
      "  delete env.ENTERPRISE_METRICS_ACCESS_TOKEN;\n  return { metricsAccessToken:"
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
      "  return { metricsAccessToken:",
      "  const alias = env;\n" +
        "  alias.ENTERPRISE_METRICS_ACCESS_TOKEN = \"public\";\n" +
        "  return { metricsAccessToken:"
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
      "  return { metricsAccessToken:",
      mutation + "  return { metricsAccessToken:"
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
      "Worker shell",
      `${apiWorkerSource}\nconst broken = ;`,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource
    ],
    [
      "runtime guard owner",
      apiWorkerSource,
      `${runtimeGuardsSource}\nconst broken = ;`,
      workerConfigSource,
      responsePrimitivesSource
    ],
    [
      "Worker config owner",
      apiWorkerSource,
      runtimeGuardsSource,
      `${workerConfigSource}\nconst broken = ;`,
      responsePrimitivesSource
    ],
    [
      "response primitive owner",
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      `${responsePrimitivesSource}\nconst broken = ;`
    ]
  ])("rejects syntax errors in the %s", (_surface, worker, guards, config, response) => {
    expect(checkSecretOwnership(
      apiConfig,
      edgeConfig,
      worker,
      guards,
      config,
      response
    ).status).toBe("failed");
  });
});
