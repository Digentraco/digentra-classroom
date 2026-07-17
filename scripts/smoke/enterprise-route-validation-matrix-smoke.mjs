import fs from "node:fs/promises";
import path from "node:path";
import { assert, printSmokeResult, rootDir } from "./enterprise-smoke-utils.mjs";

const contractPath = path.join(rootDir, "src/features/enterprise/enterpriseApiContract.ts");
const reportPath = path.join(rootDir, "work", "enterprise-route-validation-matrix-report.json");
const secretSentinel = "route-validation-session-secret-32chars";
const routePattern = /app\.(get|post|patch|put|delete)\(\s*["`]([^"`]+)["`]/g;
const mutatingMethods = new Set(["PATCH", "POST", "PUT"]);
const envKeys = [
  "ALLOW_DEMO_GENERATION",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_STATE_BACKEND",
  "ENTERPRISE_STATE_FILE",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_SIGNED_ENTERPRISE_SESSION",
  "REQUIRE_TENANT_HEADER"
];

const validParamValues = {
  eventId: "evt_route_validation",
  id: "route_validation_id",
  incidentId: "inc_route_validation",
  jobId: "job_route_validation",
  role: "owner",
  studentId: "student_route_validation",
  userId: "user_001"
};

function applyStrictAuthEnv(stateFile) {
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));

  process.env.ALLOW_DEMO_GENERATION = "true";
  process.env.ENTERPRISE_SESSION_TOKEN_SECRET = secretSentinel;
  process.env.ENTERPRISE_STATE_BACKEND = "file";
  process.env.ENTERPRISE_STATE_FILE = stateFile;
  process.env.REQUIRE_ENTERPRISE_SESSION = "true";
  process.env.REQUIRE_SIGNED_ENTERPRISE_SESSION = "true";
  process.env.REQUIRE_TENANT_HEADER = "true";

  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };
}

function parseContract(source) {
  const match = source.match(/export const ENTERPRISE_API_ENDPOINTS = ([\s\S]*?) as const;/);

  if (!match) {
    throw new Error("Could not parse ENTERPRISE_API_ENDPOINTS from generated contract.");
  }

  return JSON.parse(match[1]);
}

function routeParamNames(routePath) {
  return [...routePath.matchAll(/:([A-Za-z0-9_]+)/g)].map((match) => match[1]);
}

function validParamsFor(routePath) {
  return Object.fromEntries(
    routeParamNames(routePath).map((name) => [name, validParamValues[name] ?? `route_validation_${name}`])
  );
}

function invalidParamsFor(routePath) {
  return Object.fromEntries(routeParamNames(routePath).map((name) => [name, `bad\n${name}`]));
}

function invalidBody() {
  return {
    "__proto__": {
      polluted: true
    },
    routeValidationMatrixUnexpectedField: true
  };
}

function createRouteHarness() {
  const handlers = new Map();
  const register = (method) => (routePath, routeHandler) => {
    handlers.set(`${method} ${routePath}`, routeHandler);
  };

  return {
    app: {
      delete: register("DELETE"),
      get: register("GET"),
      patch: register("PATCH"),
      post: register("POST"),
      put: register("PUT")
    },
    handler(method, routePath) {
      const routeHandler = handlers.get(`${method} ${routePath}`);

      if (!routeHandler) {
        throw new Error(`${method} ${routePath} was not registered.`);
      }

      return routeHandler;
    }
  };
}

function createRequest(input = {}) {
  const headers = Object.fromEntries(
    Object.entries({
      "content-type": "application/json",
      "x-digentra-request-id": `route_validation_${Date.now()}`,
      ...(input.headers ?? {})
    }).map(([key, value]) => [key.toLowerCase(), String(value)])
  );

  return {
    body: input.body,
    header(name) {
      return headers[name.toLowerCase()];
    },
    ip: "127.0.0.1",
    params: input.params ?? {},
    query: input.query ?? {}
  };
}

function createEnterpriseRequest(input = {}) {
  return createRequest({
    ...input,
    headers: {
      "x-digentra-tenant-id": "tenant_northview",
      "x-digentra-user-id": "user_001",
      ...(input.headers ?? {})
    }
  });
}

async function invoke(routeHandler, request) {
  let statusCode = 200;
  let payload;
  const response = {
    clearCookie() {
      return response;
    },
    cookie() {
      return response;
    },
    json(value) {
      payload = value;
      return response;
    },
    req: request,
    send(value) {
      payload = value;
      return response;
    },
    setHeader() {
      return response;
    },
    status(nextStatus) {
      statusCode = nextStatus;
      return response;
    }
  };

  try {
    await routeHandler(request, response);
  } catch (error) {
    if (Number.isInteger(error?.status)) {
      statusCode = error.status;
      payload = {
        error: error.message,
        success: false
      };
    } else {
      throw error;
    }
  }

  return {
    payload,
    status: statusCode
  };
}

async function registerRoutes() {
  const [
    { registerEnterpriseAiRoutes },
    { registerEnterpriseDataGovernanceRoutes },
    { registerEnterpriseGovernanceRoutes },
    { registerEnterpriseIdentityAccessRoutes },
    { registerEnterpriseLaunchOperationsRoutes },
    { registerEnterpriseLearningOperationsRoutes },
    { registerEnterpriseOverviewRoutes },
    { registerEnterpriseRosterRoutes },
    { registerEnterpriseTemplateRoutes },
    { registerResourceGenerationRoutes }
  ] = await Promise.all([
    import("../../server/api/enterpriseAiRoutes.ts"),
    import("../../server/api/enterpriseDataGovernanceRoutes.ts"),
    import("../../server/api/enterpriseGovernanceRoutes.ts"),
    import("../../server/api/enterpriseIdentityAccessRoutes.ts"),
    import("../../server/api/enterpriseLaunchOperationsRoutes.ts"),
    import("../../server/api/enterpriseLearningOperationsRoutes.ts"),
    import("../../server/api/enterpriseOverviewRoutes.ts"),
    import("../../server/api/enterpriseRosterRoutes.ts"),
    import("../../server/api/enterpriseTemplateRoutes.ts"),
    import("../../server/api/resourceGenerationRoutes.ts")
  ]);
  const harness = createRouteHarness();

  registerEnterpriseIdentityAccessRoutes(harness.app);
  registerEnterpriseGovernanceRoutes(harness.app);
  registerEnterpriseOverviewRoutes(harness.app);
  registerEnterpriseDataGovernanceRoutes(harness.app);
  registerEnterpriseLearningOperationsRoutes(harness.app);
  registerEnterpriseLaunchOperationsRoutes(harness.app);
  registerEnterpriseRosterRoutes(harness.app);
  registerEnterpriseTemplateRoutes(harness.app);
  registerEnterpriseAiRoutes(harness.app);
  registerResourceGenerationRoutes(harness.app, { useDemoGeneration: false });

  return harness;
}

async function routeSourceBlock(endpoint) {
  const source = await fs.readFile(path.join(rootDir, endpoint.source), "utf8");
  const matches = [...source.matchAll(routePattern)];
  const routeIndex = matches.findIndex(
    (match) => match[1].toUpperCase() === endpoint.method && match[2] === endpoint.path
  );

  if (routeIndex < 0) {
    throw new Error(`Could not find route source block for ${endpoint.method} ${endpoint.path}.`);
  }

  return source.slice(
    matches[routeIndex].index,
    routeIndex + 1 < matches.length ? matches[routeIndex + 1].index : source.length
  );
}

async function routeValidationEvidence(endpoint) {
  const block = await routeSourceBlock(endpoint);
  const paramNames = routeParamNames(endpoint.path);

  return {
    bodyAccess: /request\.body|\bbody\b/.test(block),
    routeParamNames: paramNames,
    sourceHasBodySafeParse: /safeParse\s*\(/.test(block),
    sourceHasRouteParamValidation: paramNames.length === 0 || /routeParam\s*\(/.test(block)
  };
}

function authorizedHeaders(session) {
  return {
    "x-digentra-session-id": session.sessionId,
    "x-digentra-session-token": session.sessionToken
  };
}

async function createSignedSession(routes) {
  const demoSession = await invoke(
    routes.handler("POST", "/api/enterprise/auth/demo-session"),
    createEnterpriseRequest({
      body: {
        deviceName: "Enterprise Route Validation Matrix",
        userId: "user_001"
      },
      headers: { "x-digentra-client-platform": "native" }
    })
  );

  assert(demoSession.status === 201, `Demo session creation expected 201, got ${demoSession.status}.`);
  assert(demoSession.payload?.auth?.session?.id, "Demo session response did not include a session id.");
  assert(demoSession.payload?.auth?.sessionToken, "Demo session response did not include a session token.");

  return {
    sessionId: demoSession.payload.auth.session.id,
    sessionToken: demoSession.payload.auth.sessionToken
  };
}

async function main() {
  await fs.mkdir(path.join(rootDir, "work"), { recursive: true });
  const stateFile = path.join(
    rootDir,
    "work",
    `enterprise-route-validation-matrix-${Date.now()}.json`
  );
  const restoreEnv = applyStrictAuthEnv(stateFile);

  try {
    const [endpoints, routes] = await Promise.all([
      fs.readFile(contractPath, "utf8").then(parseContract),
      registerRoutes()
    ]);
    const session = await createSignedSession(routes);
    const mutatingEndpoints = endpoints.filter((endpoint) => mutatingMethods.has(endpoint.method));
    const results = [];

    for (const endpoint of mutatingEndpoints) {
      const evidence = await routeValidationEvidence(endpoint);
      const bodyResult = await invoke(
        routes.handler(endpoint.method, endpoint.path),
        createEnterpriseRequest({
          body: invalidBody(),
          headers: authorizedHeaders(session),
          params: validParamsFor(endpoint.path)
        })
      );
      const bodyStatusValid = bodyResult.status === 400;
      const paramResult = evidence.routeParamNames.length
        ? await invoke(
            routes.handler(endpoint.method, endpoint.path),
            createEnterpriseRequest({
              body: invalidBody(),
              headers: authorizedHeaders(session),
              params: invalidParamsFor(endpoint.path)
            })
          )
        : undefined;
      const paramStatusValid = !paramResult || paramResult.status === 400;

      results.push({
        bodyStatus: bodyResult.status,
        method: endpoint.method,
        operationId: endpoint.operationId,
        paramStatus: paramResult?.status,
        path: endpoint.path,
        source: endpoint.source,
        tag: endpoint.tag,
        ...evidence,
        failures: [
          ...(evidence.bodyAccess && !evidence.sourceHasBodySafeParse
            ? ["body_schema_safe_parse_missing"]
            : []),
          ...(evidence.routeParamNames.length > 0 && !evidence.sourceHasRouteParamValidation
            ? ["route_param_validation_missing"]
            : []),
          ...(bodyStatusValid ? [] : ["invalid_body_did_not_return_400"]),
          ...(paramStatusValid ? [] : ["invalid_param_did_not_return_400"])
        ]
      });
    }

    const failures = results.filter((result) => result.failures.length > 0);
    const report = {
      generatedAt: new Date().toISOString(),
      ok: failures.length === 0,
      failures,
      reportPath,
      results,
      summary: {
        bodySafeParseRoutes: results.filter((result) => result.sourceHasBodySafeParse).length,
        invalidBody400: results.filter((result) => result.bodyStatus === 400).length,
        invalidParam400: results.filter((result) => result.paramStatus === 400).length,
        mutatingRouteCount: mutatingEndpoints.length,
        paramValidatedRoutes: results.filter((result) => result.sourceHasRouteParamValidation).length
      }
    };

    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

    assert(
      failures.length === 0,
      `${failures.length} enterprise mutating routes failed validation matrix smoke. See ${path.relative(
        rootDir,
        reportPath
      )}.`
    );

    printSmokeResult({
      report: path.relative(rootDir, reportPath),
      ...report.summary
    });
  } finally {
    restoreEnv();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
