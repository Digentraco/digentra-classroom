import fs from "node:fs/promises";
import path from "node:path";
import edgeRouter from "../../cloudflare/edge-router";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "cloudflare-edge-preview-smoke-report.json");

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_ORIGIN: "https://api-origin.digentra.example",
  APP_ENV: "production",
  EDGE_ALLOWED_HOSTS: "app.digentra.example,admin.digentra.example",
  EDGE_DEPLOYMENT_ID: "local-preview-sha",
  EDGE_FRAME_ANCESTORS: "'none'",
  EDGE_HSTS_MAX_AGE: "63072000",
  EDGE_RELEASE_CHANNEL: "production-preview",
  EDGE_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  REQUIRE_TENANT_HEADER: "true",
  WEB_ORIGIN: "https://web-origin.digentra.example"
};

const context = {
  waitUntil(_promise: Promise<unknown>) {
    return undefined;
  }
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

async function withFetchMock<T>(
  fetchMock: typeof fetch,
  fn: () => Promise<T>
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;

  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function parseJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const checks = await Promise.all([
    runCheck("cloudflare-edge-healthz-preview", async () => {
      let originCalled = false;
      const response = await withFetchMock(
        (async () => {
          originCalled = true;
          return new Response("unexpected", { status: 500 });
        }) as typeof fetch,
        () =>
          edgeRouter.fetch(
            new Request("https://app.digentra.example/healthz"),
            env,
            context
          )
      );
      const body = await parseJson(response);

      assert(response.status === 200, "healthz should return 200.");
      assert(body.ok === true, "healthz should report ok.");
      assert(!originCalled, "healthz should not call the origin.");
      assert(
        response.headers.get("X-Digentra-Edge-Deployment") === env.EDGE_DEPLOYMENT_ID,
        "healthz should include edge deployment provenance."
      );
      assert(
        response.headers.get("X-Digentra-Edge-Security-Policy") ===
          env.EDGE_SECURITY_POLICY_ID,
        "healthz should include edge security policy provenance."
      );

      return {
        deployment: response.headers.get("X-Digentra-Edge-Deployment"),
        securityPolicy: response.headers.get("X-Digentra-Edge-Security-Policy")
      };
    }),
    runCheck("cloudflare-edge-host-allowlist-preview", async () => {
      let originCalled = false;
      const response = await withFetchMock(
        (async () => {
          originCalled = true;
          return new Response("unexpected", { status: 500 });
        }) as typeof fetch,
        () =>
          edgeRouter.fetch(
            new Request("https://unknown.digentra.example/healthz"),
            env,
            context
          )
      );
      const body = await parseJson(response);

      assert(response.status === 421, "unknown host should fail with 421.");
      assert(body.error === "host_not_allowed", "unknown host should use safe error code.");
      assert(!originCalled, "unknown host should not call the origin.");
    }),
    runCheck("cloudflare-edge-cors-preview", async () => {
      let originCalled = false;
      const response = await withFetchMock(
        (async () => {
          originCalled = true;
          return new Response("unexpected", { status: 500 });
        }) as typeof fetch,
        () =>
          edgeRouter.fetch(
            new Request("https://app.digentra.example/api/enterprise/snapshot", {
              headers: {
                "Access-Control-Request-Headers":
                  "authorization,x-digentra-tenant-id",
                Origin: "https://app.digentra.example"
              },
              method: "OPTIONS"
            }),
            env,
            context
          )
      );

      assert(response.status === 204, "approved preflight should return 204.");
      assert(
        response.headers.get("Access-Control-Allow-Origin") ===
          "https://app.digentra.example",
        "approved preflight should echo the approved origin."
      );
      assert(!originCalled, "preflight should not call the origin.");
    }),
    runCheck("cloudflare-edge-tenant-header-preview", async () => {
      let originCalled = false;
      const response = await withFetchMock(
        (async () => {
          originCalled = true;
          return new Response("unexpected", { status: 500 });
        }) as typeof fetch,
        () =>
          edgeRouter.fetch(
            new Request("https://app.digentra.example/api/enterprise/snapshot", {
              headers: {
                Origin: "https://app.digentra.example"
              }
            }),
            env,
            context
          )
      );
      const body = await parseJson(response);

      assert(response.status === 400, "enterprise API without tenant should fail.");
      assert(body.error === "tenant_header_required", "tenant failure should use safe error code.");
      assert(!originCalled, "tenant failure should not call the origin.");
    }),
    runCheck("cloudflare-edge-api-proxy-preview", async () => {
      let upstreamRequest: Request | undefined;
      const response = await withFetchMock(
        (async (request: Request) => {
          upstreamRequest = request;
          return new Response("accepted", { status: 202 });
        }) as typeof fetch,
        () =>
          edgeRouter.fetch(
            new Request("https://app.digentra.example/api/enterprise/snapshot?view=full", {
              headers: {
                Origin: "https://app.digentra.example",
                "X-Digentra-Tenant-Id": "tenant_northview"
              }
            }),
            env,
            context
          )
      );

      assert(response.status === 202, "proxied API request should return upstream status.");
      assert(upstreamRequest, "proxied API request should call upstream.");
      assert(
        upstreamRequest.url ===
          "https://api-origin.digentra.example/api/enterprise/snapshot?view=full",
        "proxied API request should target API origin."
      );
      assert(
        upstreamRequest.headers.get("X-Digentra-Edge-Deployment") === env.EDGE_DEPLOYMENT_ID,
        "upstream request should include deployment provenance."
      );
      assert(
        upstreamRequest.headers.get("X-Digentra-Edge-Release-Channel") ===
          env.EDGE_RELEASE_CHANNEL,
        "upstream request should include release channel provenance."
      );
      assert(
        upstreamRequest.headers.get("X-Digentra-Edge-Security-Policy") ===
          env.EDGE_SECURITY_POLICY_ID,
        "upstream request should include security policy provenance."
      );

      return {
        upstreamUrl: upstreamRequest.url
      };
    })
  ]);

  const failed = checks.filter((check) => check.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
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
