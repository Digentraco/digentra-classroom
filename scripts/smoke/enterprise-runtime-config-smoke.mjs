import { spawn } from "node:child_process";
import {
  assert,
  printSmokeResult,
  request,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const allowedOrigin = "https://school.example";
const blockedOrigin = "https://untrusted.example";
const metricsAccessToken = "smoke_metrics_token_12345678901234567890";

function runProductionBootFailure() {
  return new Promise((resolve, reject) => {
    const child = spawn(npmCommand, ["run", "legacy:api:once"], {
      cwd: rootDir,
      env: {
        ...process.env,
        ALLOW_DEMO_GENERATION: "true",
        ALLOW_ROLE_OVERRIDE: "true",
        CORS_ALLOWED_ORIGINS: "*",
        DATABASE_BACKUP_URL: "",
        DATABASE_MIGRATION_URL: "",
        DATABASE_RESTORE_URL: "",
        DATABASE_URL: "",
        ENTERPRISE_STATE_BACKEND: "file",
        NODE_ENV: "production",
        OPENAI_API_KEY: "",
        PORT: "8787"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let output = "";
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Production server did not fail fast for invalid config."));
    }, 5_000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({ code, output });
    });
  });
}

async function main() {
  const failure = await runProductionBootFailure();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const legacyProductionStartRetired = failure.output.includes(
    "Legacy Express API production start is retired; deploy the Cloudflare API Worker instead."
  );

  assert(failure.code !== 0, "Invalid production config should fail at boot.");
  if (legacyProductionStartRetired) {
    printSmokeResult({
      invalidProductionBoot: "failed_closed",
      legacyExpressProductionStart: "retired",
      productionRuntimeBoot: "skipped_legacy_express_retired"
    });
    return;
  }

  assert(
    failure.output.includes("OPENAI_API_KEY is required in production."),
    "Production config should require OPENAI_API_KEY."
  );
  assert(
    failure.output.includes("ALLOW_DEMO_GENERATION must be false in production."),
    "Production config should disable demo generation."
  );
  assert(
    failure.output.includes("ALLOW_ROLE_OVERRIDE must be false in production."),
    "Production config should disable role override."
  );
  assert(
    failure.output.includes("CORS_ALLOWED_ORIGINS cannot include * in production."),
    "Production config should reject wildcard CORS."
  );

  if (!databaseUrl) {
    printSmokeResult({
      invalidProductionBoot: "failed_closed",
      productionRuntimeBoot: "skipped_without_database_url"
    });
    return;
  }

  const api = await startEnterpriseApi({
    env: {
      AI_DEFAULT_IMAGE_PROVIDER: "openai",
      AI_DEFAULT_MEDIA_PROVIDER: "fal",
      AI_DEFAULT_MODEL3D_PROVIDER: "fal",
      AI_DEFAULT_MULTIMODAL_PROVIDER: "fal",
      AI_DEFAULT_TEXT_PROVIDER: "google",
      AI_DEFAULT_VIDEO_PROVIDER: "fal",
      ALLOW_DEMO_GENERATION: "false",
      ALLOW_ROLE_OVERRIDE: "false",
      CORS_ALLOWED_ORIGINS: allowedOrigin,
      DATABASE_PRODUCT_DATABASE_NAME: "digentra_classroom",
      DATABASE_URL: databaseUrl,
      ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET: "smoke_outbox_secret_12345678901234567890",
      ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "https://webhooks.digentra.example/ai-outbox",
      ENTERPRISE_AI_WORKER_ENABLED: "true",
      ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "true",
      ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS: "60",
      ENTERPRISE_AI_WORKER_TENANTS: "tenant_northview",
      ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
      ENTERPRISE_SESSION_TOKEN_SECRET: "smoke_session_secret_12345678901234567890",
      ENTERPRISE_SSO_JWKS_JSON: "{\"keys\":[]}",
      ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
      ENTERPRISE_SSO_JWT_ISSUER: "https://idp.smoke.example",
      ENTERPRISE_SSO_JWT_TENANT_CLAIM: "digentra_tenant_id",
      ENTERPRISE_EVIDENCE_TENANT_ID: "tenant_northview",
      ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "https://integrations.digentra.example",
      ENTERPRISE_METRICS_ACCESS_TOKEN: metricsAccessToken,
      ENTERPRISE_RUNTIME_TENANT_ID: "tenant_northview",
      ENTERPRISE_STATE_BACKEND: "postgres",
      FAL_KEY: "smoke_fal_key",
      GEMINI_API_KEY: "smoke_gemini_key",
      GEMINI_TEXT_MODEL: "gemini-3.5-flash",
      NODE_ENV: "production",
      OPENAI_API_KEY: "smoke_openai_key",
      OPENAI_IMAGE_MODEL: "gpt-image-2",
      RATE_LIMIT_STORE: "postgres",
      REQUIRE_ENTERPRISE_SESSION: "true",
      REQUIRE_ENTERPRISE_SSO_JWT: "true",
      REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true",
      REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true",
      REQUIRE_SIGNED_ENTERPRISE_SESSION: "true",
      REQUIRE_TENANT_HEADER: "true"
    },
    label: "enterprise-runtime-config"
  });
  const demoSessionGuard = {
    withTenant: 0,
    withoutTenant: 0
  };

  try {
    const allowed = await fetch(`${api.baseUrl}/health`, {
      headers: {
        origin: allowedOrigin
      }
    });
    const blocked = await fetch(`${api.baseUrl}/health`, {
      headers: {
        origin: blockedOrigin
      }
    });
    const ready = await fetch(`${api.baseUrl}/ready`, {
      headers: {
        origin: allowedOrigin
      }
    });
    const readyPayload = await ready.json();
    const metrics = await fetch(`${api.baseUrl}/metrics`, {
      headers: {
        authorization: `Bearer ${metricsAccessToken}`,
        origin: allowedOrigin
      }
    });
    const metricsPayload = await metrics.json();
    const demoSessionWithoutTenant = await fetch(`${api.baseUrl}/api/enterprise/auth/demo-session`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-digentra-request-id": "runtime_config_demo_missing_tenant"
      },
      body: JSON.stringify({
        deviceName: "Production Runtime Smoke",
        userId: "user_001"
      })
    });
    const demoSessionWithoutTenantPayload = await demoSessionWithoutTenant.json();
    const demoSessionWithTenant = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        deviceName: "Production Runtime Smoke",
        userId: "user_001"
      },
      requestPrefix: "runtime_config_demo_disabled"
    });
    demoSessionGuard.withTenant = demoSessionWithTenant.status;
    demoSessionGuard.withoutTenant = demoSessionWithoutTenant.status;

    assert(allowed.ok, "Allowed-origin health request should succeed.");
    assert(blocked.ok, "Blocked-origin health request should still reach health.");
    assert(ready.status === 200, `Readiness endpoint expected 200, got ${ready.status}.`);
    assert(readyPayload.ok === true, "Readiness endpoint should report ok.");
    assert(
      ["runtime-config", "rate-limit", "observability", "enterprise-state"].every((name) =>
        readyPayload.checks?.some((check) => check.name === name && check.status === "pass")
      ),
      "Readiness endpoint should report runtime, rate-limit, observability, and state checks."
    );
    assert(
      readyPayload.checks?.some((check) => check.name === "database" && ["pass", "skip"].includes(check.status)),
      "Readiness endpoint should report database posture."
    );
    assert(metrics.status === 200, `Metrics endpoint expected 200, got ${metrics.status}.`);
    assert(metricsPayload.http?.totalRequests >= 2, "Metrics endpoint should expose HTTP request totals.");
    assert(
      metricsPayload.http?.byStatusClass?.["2xx"] >= 2,
      "Metrics endpoint should expose 2xx request counts."
    );
    assert(
      metricsPayload.database?.name === "database",
      "Metrics endpoint should expose database readiness posture."
    );
    assert(
      demoSessionWithoutTenant.status === 400,
      `Production demo session without tenant expected 400, got ${demoSessionWithoutTenant.status}.`
    );
    assert(
      demoSessionWithoutTenantPayload.errorInfo?.message === "Tenant header is required for enterprise requests.",
      "Production auth bootstrap should require an explicit tenant header."
    );
    assert(
      demoSessionWithTenant.status === 403,
      `Production demo session with tenant expected 403, got ${demoSessionWithTenant.status}.`
    );
    assert(
      demoSessionWithTenant.payload.errorInfo?.message === "Demo session creation is disabled.",
      "Production auth bootstrap should disable demo session creation."
    );
    assert(
      allowed.headers.get("access-control-allow-origin") === allowedOrigin,
      "Allowed origin should receive CORS allow-origin header."
    );
    assert(
      !blocked.headers.get("access-control-allow-origin"),
      "Blocked origin should not receive CORS allow-origin header."
    );
    assert(
      allowed.headers.get("strict-transport-security") ===
        "max-age=63072000; includeSubDomains; preload",
      "Production responses should include HSTS."
    );
    assert(
      allowed.headers.get("x-frame-options") === "DENY",
      "Responses should deny framing."
    );
    assert(
      allowed.headers.get("x-content-type-options") === "nosniff",
      "Responses should disable content sniffing."
    );
    assert(
      allowed.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"),
      "Responses should include API-safe CSP."
    );
    assert(
      allowed.headers.get("cache-control") === "no-store",
      "Responses should disable shared HTTP caching."
    );
    assert(
      allowed.headers.get("origin-agent-cluster") === "?1",
      "Responses should opt into origin agent isolation."
    );
    assert(
      allowed.headers.get("x-permitted-cross-domain-policies") === "none",
      "Responses should deny cross-domain policy files."
    );
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }

  printSmokeResult([
    {
      bootFailure: failure.code,
      name: "productionConfigGuard",
      status: "passed"
    },
    {
      allowedOrigin,
      blockedOrigin,
      hsts: "enabled",
      name: "productionCorsAllowlist",
      observability: "metrics-ready",
      readiness: "ok",
      status: "passed"
    },
    {
      demoWithTenant: demoSessionGuard.withTenant,
      demoWithoutTenant: demoSessionGuard.withoutTenant,
      name: "productionDemoSessionGuard",
      status: "passed"
    }
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
