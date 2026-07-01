import fs from "node:fs/promises";
import path from "node:path";
import apiWorker, { type ApiWorkerBindings } from "../../cloudflare/api-worker";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-api-worker-preview-smoke-report.json");

const baseEnv: ApiWorkerBindings = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_WORKER_ALLOWED_HOSTS: "api.digentra.example",
  API_WORKER_DEPLOYMENT_ID: "api-worker-local-preview-sha",
  API_WORKER_FRAME_ANCESTORS: "'none'",
  API_WORKER_HSTS_MAX_AGE: "63072000",
  API_WORKER_RELEASE_CHANNEL: "production-preview",
  API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  APP_ENV: "production",
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
  ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true",
  WORKER_APP_RATE_LIMIT_MAX: "120",
  WORKER_APP_RATE_LIMIT_REQUIRED: "true",
  WORKER_APP_RATE_LIMIT_STORE: "postgres",
  WORKER_APP_RATE_LIMIT_WINDOW_MS: "60000"
};

type Check = {
  details?: Record<string, unknown>;
  name: string;
  status: "passed" | "failed";
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function context() {
  const pending: Promise<unknown>[] = [];

  return {
    passThroughOnException() {
      return undefined;
    },
    pending,
    props: {},
    waitUntil(promise: Promise<unknown>) {
      pending.push(promise);
    }
  };
}

async function runCheck(name: string, fn: () => Promise<Record<string, unknown> | void>): Promise<Check> {
  try {
    const details = (await fn()) ?? {};

    return {
      details,
      name,
      status: "passed"
    };
  } catch (error) {
    return {
      details: {
        error: error instanceof Error ? error.message : String(error)
      },
      name,
      status: "failed"
    };
  }
}

async function parseJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

async function fetchApiWorker(
  pathName: string,
  env: ApiWorkerBindings = baseEnv,
  init: RequestInit = {}
) {
  const executionContext = context();
  const headers = new Headers(init.headers);
  headers.set("X-Digentra-Request-Id", `api-worker-preview-${pathName.replaceAll("/", "-")}`);
  const response = await apiWorker.fetch(
    new Request(`https://api.digentra.example${pathName}`, {
      ...init,
      headers
    }),
    env,
    executionContext
  );

  return {
    body: await parseJson(response),
    executionContext,
    response
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const checks = await Promise.all([
    runCheck("cloudflare-api-worker-health-preview", async () => {
      const { body, executionContext, response } = await fetchApiWorker("/api/enterprise/health", baseEnv, {
        headers: {
          Origin: "https://app.digentra.example"
        }
      });

      assert(response.status === 200, "API Worker health should return 200.");
      assert(body.ok === true, "API Worker health should report ok.");
      assert(body.edge === "cloudflare-workers", "API Worker health should prove Worker runtime.");
      assert(body.runtime === "cloudflare-workers", "API Worker health should not be Express.");
      assert(
        response.headers.get("Access-Control-Allow-Origin") === "https://app.digentra.example",
        "API Worker health should apply Worker CORS."
      );
      assert(
        response.headers.get("X-Digentra-Edge-Deployment") === baseEnv.API_WORKER_DEPLOYMENT_ID,
        "API Worker health should include deployment provenance."
      );
      assert(executionContext.pending.length >= 1, "API Worker should schedule request observation.");

      return {
        deployment: response.headers.get("X-Digentra-Edge-Deployment"),
        runtime: body.runtime
      };
    }),
    runCheck("cloudflare-api-worker-host-allowlist-preview", async () => {
      const response = await apiWorker.fetch(
        new Request("https://evil.digentra.example/api/enterprise/health", {
          headers: {
            "X-Digentra-Request-Id": "api-worker-preview-host-allowlist"
          }
        }),
        baseEnv,
        context()
      );
      const body = await parseJson(response);

      assert(response.status === 421, "Unknown API host should fail with 421.");
      assert(body.error === "host_not_allowed", "Unknown API host should use safe error code.");
    }),
    runCheck("cloudflare-api-worker-forbidden-secret-binding-preview", async () => {
      const response = await apiWorker.fetch(
        new Request("https://api.digentra.example/api/enterprise/health", {
          headers: {
            "X-Digentra-Request-Id": "api-worker-preview-forbidden-secret-binding"
          }
        }),
        {
          ...baseEnv,
          DATABASE_URL: "postgres://digentra_app:secret@db.example/digentra_classroom"
        } as ApiWorkerBindings,
        context()
      );
      const body = await parseJson(response);
      const serialized = JSON.stringify(body);

      assert(response.status === 503, "Raw database URL binding should fail closed.");
      assert(body.error === "forbidden_worker_secret_binding", "Raw database URL should be rejected.");
      assert(!serialized.includes("postgres://"), "Raw database URL must not leak in response.");
      assert(!serialized.includes("digentra_app:secret"), "Raw database credential must not leak in response.");
      assert(!serialized.includes("db.example"), "Raw database host must not leak in response.");
    }),
    runCheck("cloudflare-api-worker-hyperdrive-required-preview", async () => {
      const response = await apiWorker.fetch(
        new Request("https://api.digentra.example/readyz", {
          headers: {
            "X-Digentra-Request-Id": "api-worker-preview-hyperdrive-required"
          }
        }),
        {
          ...baseEnv,
          HYPERDRIVE: undefined
        },
        context()
      );
      const body = await parseJson(response);

      assert(response.status === 503, "Missing Hyperdrive should fail readiness.");
      assert(body.error === "hyperdrive_binding_required", "Missing Hyperdrive should use safe error code.");
      assert(!JSON.stringify(body).includes("postgres://"), "Readiness failure must not leak connection strings.");
    }),
    runCheck("cloudflare-api-worker-tenant-cache-guard-preview", async () => {
      const response = await apiWorker.fetch(
        new Request("https://api.digentra.example/readyz", {
          headers: {
            "X-Digentra-Request-Id": "api-worker-preview-tenant-cache-guard"
          }
        }),
        {
          ...baseEnv,
          DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
        },
        context()
      );
      const body = await parseJson(response);

      assert(response.status === 503, "Tenant-data Hyperdrive cache should fail readiness.");
      assert(
        body.error === "tenant_data_hyperdrive_cache_must_be_disabled",
        "Tenant-data cache guard should use safe error code."
      );
    })
  ]);

  const failed = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    runtime: "cloudflare-api-worker",
    summary: {
      failed: failed.length,
      passed: checks.length - failed.length,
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
  process.exitCode = 1;
});
