import fs from "node:fs/promises";
import path from "node:path";
import {
  assert,
  printSmokeResult,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const contractPath = path.join(rootDir, "src/features/enterprise/enterpriseApiContract.ts");
const reportPath = path.join(rootDir, "work", "enterprise-route-matrix-http-smoke-report.json");
const secretSentinel = "route-matrix-session-secret-32chars-minimum";

const paramValues = {
  eventId: "evt_route_matrix",
  id: "route_matrix_id",
  incidentId: "inc_route_matrix",
  jobId: "job_route_matrix",
  role: "owner",
  studentId: "student_route_matrix",
  userId: "user_001"
};

const unsafeResponsePatterns = [
  { name: "html_error_document", pattern: /<!doctype html|<html[\s>]/i },
  { name: "stack_trace", pattern: /\n\s*at\s+[\w.$<>\[\]-]+[\s(]/ },
  { name: "session_secret", pattern: new RegExp(secretSentinel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) },
  { name: "environment_secret_name", pattern: /OPENAI_API_KEY|GEMINI_API_KEY|FAL_KEY|DATABASE_URL|ENTERPRISE_SESSION_TOKEN_SECRET/ },
  { name: "openai_secret_shape", pattern: /sk-[A-Za-z0-9_-]{16,}/ }
];
const publicProbeUnsafeResponsePatterns = unsafeResponsePatterns.filter(
  ({ name }) => name !== "environment_secret_name"
);

function parseContract(source) {
  const match = source.match(/export const ENTERPRISE_API_ENDPOINTS = ([\s\S]*?) as const;/);

  if (!match) {
    throw new Error("Could not parse ENTERPRISE_API_ENDPOINTS from generated contract.");
  }

  return JSON.parse(match[1]);
}

async function readEndpoints() {
  const endpoints = parseContract(await fs.readFile(contractPath, "utf8"));
  assert(endpoints.length > 0, "Enterprise API contract did not expose any endpoints.");
  return endpoints;
}

function materializePath(routePath) {
  return routePath.replace(/:([A-Za-z0-9_]+)/g, (_segment, name) => {
    const value = paramValues[name] ?? `route_matrix_${name}`;
    return encodeURIComponent(value);
  });
}

function requestBodyFor(method) {
  if (method === "GET" || method === "DELETE") {
    return undefined;
  }

  return "{}";
}

function responseLeaks(body, endpoint) {
  const patterns = isPublicOperationsProbe(endpoint)
    ? publicProbeUnsafeResponsePatterns
    : unsafeResponsePatterns;

  return patterns
    .filter(({ pattern }) => pattern.test(body))
    .map(({ name }) => name);
}

function isPublicOperationsProbe(endpoint) {
  return endpoint.tag === "Operations" && endpoint.serverOnlyReason?.includes("Operations probe");
}

async function smokeRequest(baseUrl, endpoint, scenario) {
  const pathname = materializePath(endpoint.path);
  const response = await fetch(`${baseUrl}${pathname}`, {
    body: requestBodyFor(endpoint.method),
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-digentra-request-id": `route_matrix_${scenario.name}_${Date.now()}`,
      ...(scenario.headers ?? {})
    },
    method: endpoint.method
  });
  const body = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  const leaks = responseLeaks(body, endpoint);
  const result = {
    bodyPreview: body.slice(0, 240),
    contentType,
    method: endpoint.method,
    operationId: endpoint.operationId,
    path: endpoint.path,
    scenario: scenario.name,
    source: endpoint.source,
    status: response.status,
    tag: endpoint.tag,
    urlPath: pathname
  };

  if (leaks.length) {
    return {
      ...result,
      failure: `Unsafe response body leaked ${leaks.join(", ")}.`
    };
  }

  if (response.status === 404) {
    return {
      ...result,
      failure: "Generated contract route did not resolve over HTTP."
    };
  }

  if (response.status >= 500) {
    return {
      ...result,
      failure: "Route returned an unsafe server error for an unauthenticated request."
    };
  }

  if (isPublicOperationsProbe(endpoint)) {
    return result;
  }

  if (response.status < 400) {
    return {
      ...result,
      failure: "Route opened without a verified enterprise session."
    };
  }

  return result;
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      output[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );

  return output;
}

function summarize(results, endpoints) {
  const byMethod = {};
  const byStatus = {};
  const byScenario = {};

  for (const endpoint of endpoints) {
    byMethod[endpoint.method] = (byMethod[endpoint.method] ?? 0) + 1;
  }

  for (const result of results) {
    const statusKey = String(result.status);
    byStatus[statusKey] = (byStatus[statusKey] ?? 0) + 1;
    byScenario[result.scenario] = (byScenario[result.scenario] ?? 0) + 1;
  }

  return {
    byMethod,
    byScenario,
    byStatus,
    endpointCount: endpoints.length,
    requestCount: results.length
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const endpoints = await readEndpoints();
  const scenarios = [
    {
      headers: {},
      name: "anonymous-no-tenant-or-session"
    },
    {
      headers: {
        "x-digentra-tenant-id": "tenant_northview",
        "x-digentra-user-id": "user_001"
      },
      name: "spoofed-tenant-actor-without-session-proof"
    }
  ];
  const matrix = endpoints.flatMap((endpoint) =>
    scenarios.map((scenario) => ({ endpoint, scenario }))
  );
  const api = await startEnterpriseApi({
    env: {
      ALLOW_DEMO_GENERATION: "true",
      ENTERPRISE_SESSION_TOKEN_SECRET: secretSentinel,
      ENTERPRISE_STATE_BACKEND: "file",
      RATE_LIMIT_MAX: "10000",
      REQUIRE_ENTERPRISE_SESSION: "true",
      REQUIRE_SIGNED_ENTERPRISE_SESSION: "true",
      REQUIRE_TENANT_HEADER: "true"
    },
    label: "enterprise-route-matrix-http-smoke"
  });

  try {
    assert(
      api.runtime === "legacy",
      `Enterprise route matrix smoke must run against the legacy Express regression harness while Express retirement is in progress; got ${api.runtime}.`
    );

    const results = await mapWithConcurrency(matrix, 8, ({ endpoint, scenario }) =>
      smokeRequest(api.baseUrl, endpoint, scenario)
    );
    const failures = results.filter((result) => result.failure);
    const report = {
      apiRuntime: api.runtime,
      generatedAt: new Date().toISOString(),
      ok: failures.length === 0,
      failures,
      results,
      summary: summarize(results, endpoints)
    };

    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

    assert(
      failures.length === 0,
      `${failures.length} enterprise API routes failed HTTP auth matrix smoke. See ${path.relative(
        rootDir,
        reportPath
      )}.`
    );

    printSmokeResult({
      report: path.relative(rootDir, reportPath),
      runtime: api.runtime,
      ...report.summary
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
