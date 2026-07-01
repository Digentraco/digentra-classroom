import fs from "node:fs/promises";
import path from "node:path";
import {
  assert,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const reportPath = path.join(rootDir, "work", "cloudflare-api-worker-http-harness-smoke-report.json");
const webOrigin = "http://127.0.0.1:19006";

async function jsonRequest(baseUrl, pathName, options = {}) {
  const response = await fetch(`${baseUrl}${pathName}`, {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "origin": webOrigin,
      "x-digentra-request-id": `api_worker_http_harness_${Date.now()}`,
      "x-digentra-tenant-id": "tenant_northview",
      ...(options.headers ?? {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json().catch(() => ({}));

  return {
    headers: response.headers,
    payload,
    status: response.status
  };
}

async function runCheck(name, fn) {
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

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const api = await startEnterpriseApi({
    env: {
      CORS_ALLOWED_ORIGINS: webOrigin,
      ENTERPRISE_E2E_API_RUNTIME: "worker"
    },
    label: "cloudflare-api-worker-http-harness"
  });

  const checks = [];

  try {
    checks.push(await runCheck("worker-http-harness-runtime", async () => {
      assert(api.runtime === "worker", "Enterprise API harness should report Worker runtime.");
      assert(
        api.output().includes("digentra_cloudflare_api_worker_http_bridge_ready"),
        "Worker HTTP bridge should emit ready provenance."
      );

      return {
        baseUrl: api.baseUrl,
        port: api.port,
        runtime: api.runtime
      };
    }));

    checks.push(await runCheck("worker-http-harness-health", async () => {
      const response = await jsonRequest(api.baseUrl, "/api/enterprise/health");

      assert(response.status === 200, "Worker HTTP harness health should return 200.");
      assert(response.payload.ok === true, "Worker HTTP harness health should report ok.");
      assert(
        response.payload.runtime === "cloudflare-workers",
        "Worker HTTP harness should execute the Cloudflare API Worker runtime."
      );
      assert(
        response.headers.get("Access-Control-Allow-Origin") === webOrigin,
        "Worker HTTP harness should apply API Worker CORS."
      );
      assert(
        response.headers.get("X-Digentra-Edge") === "cloudflare-workers",
        "Worker HTTP harness should apply API Worker enterprise headers."
      );

      return {
        runtime: response.payload.runtime
      };
    }));

    checks.push(await runCheck("worker-http-harness-readiness", async () => {
      const response = await jsonRequest(api.baseUrl, "/readyz");

      assert(response.status === 200, "Local Worker HTTP harness readiness should return 200.");
      assert(response.payload.ok === true, "Local Worker HTTP harness readiness should report ok.");
      assert(
        response.payload.hyperdriveConfigured === false,
        "Local Worker HTTP harness should not require a fake Hyperdrive binding."
      );
    }));

    checks.push(await runCheck("worker-http-harness-tenant-route-fail-closed", async () => {
      const response = await jsonRequest(api.baseUrl, "/api/enterprise/snapshot");

      assert(response.status === 503, "Disabled tenant-data Worker routes should fail closed.");
      assert(
        response.headers.get("Access-Control-Allow-Origin") === webOrigin,
        "Disabled tenant-data Worker route should preserve API Worker CORS."
      );
      assert(
        response.payload.error === "worker_snapshot_read_model_route_disabled",
        "Disabled tenant-data Worker route should use a safe error code."
      );
    }));

    checks.push(await runCheck("worker-http-harness-legacy-client-cors-preflight", async () => {
      const response = await fetch(`${api.baseUrl}/api/enterprise/snapshot`, {
        headers: {
          "access-control-request-headers":
            "x-digentra-request-id,x-digentra-role,x-digentra-tenant-id,x-digentra-user-id",
          "access-control-request-method": "GET",
          origin: webOrigin
        },
        method: "OPTIONS"
      });
      const allowedHeaders = response.headers.get("Access-Control-Allow-Headers") ?? "";

      assert(response.status === 204, "Worker CORS preflight should succeed for legacy client headers.");
      assert(
        response.headers.get("Access-Control-Allow-Origin") === webOrigin,
        "Worker CORS preflight should echo the allowed origin."
      );
      assert(
        allowedHeaders.includes("X-Digentra-User-Id") &&
          allowedHeaders.includes("X-Digentra-Role"),
        "Worker CORS preflight should allow legacy client identity headers while migration is active."
      );
    }));
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }

  const failed = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    runtime: "cloudflare-api-worker-http-harness",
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
