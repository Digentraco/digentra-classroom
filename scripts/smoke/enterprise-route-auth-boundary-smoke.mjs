import fs from "node:fs/promises";
import path from "node:path";
import { assert, printSmokeResult, rootDir } from "./enterprise-smoke-utils.mjs";

const resourceInput = {
  resourceType: "worksheet",
  subject: "science",
  gradeLevel: "Grade 4",
  difficulty: "easy",
  detailLevel: "standard",
  questionCount: 10,
  includeAnswerKey: true,
  visualStyle: "clean",
  colorMode: "black_white",
  topic: "The water cycle"
};

const envKeys = [
  "ALLOW_DEMO_GENERATION",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_STATE_BACKEND",
  "ENTERPRISE_STATE_FILE",
  "REQUIRE_ENTERPRISE_SESSION",
  "REQUIRE_SIGNED_ENTERPRISE_SESSION",
  "REQUIRE_TENANT_HEADER"
];

function applyStrictAuthEnv(stateFile) {
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));

  process.env.ALLOW_DEMO_GENERATION = "true";
  process.env.ENTERPRISE_SESSION_TOKEN_SECRET = "route-auth-boundary-smoke-secret-32chars";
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
      "x-digentra-request-id": `route_auth_boundary_${Date.now()}`,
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
  let response;

  response = {
    json(value) {
      payload = value;
      return response;
    },
    req: request,
    setHeader() {
      return response;
    },
    status(nextStatus) {
      statusCode = nextStatus;
      return response;
    }
  };

  await routeHandler(request, response);

  return {
    payload,
    status: statusCode
  };
}

async function registerRoutes() {
  const [
    { registerEnterpriseAiRoutes },
    { registerEnterpriseGovernanceRoutes },
    { registerEnterpriseIdentityAccessRoutes },
    { registerEnterpriseOverviewRoutes },
    { registerResourceGenerationRoutes }
  ] = await Promise.all([
    import("../../server/api/enterpriseAiRoutes.ts"),
    import("../../server/api/enterpriseGovernanceRoutes.ts"),
    import("../../server/api/enterpriseIdentityAccessRoutes.ts"),
    import("../../server/api/enterpriseOverviewRoutes.ts"),
    import("../../server/api/resourceGenerationRoutes.ts")
  ]);
  const harness = createRouteHarness();

  registerEnterpriseIdentityAccessRoutes(harness.app);
  registerEnterpriseGovernanceRoutes(harness.app);
  registerEnterpriseOverviewRoutes(harness.app);
  registerEnterpriseAiRoutes(harness.app);
  registerResourceGenerationRoutes(harness.app, { useDemoGeneration: false });

  return harness;
}

async function main() {
  await fs.mkdir(path.join(rootDir, "work"), { recursive: true });
  const stateFile = path.join(
    rootDir,
    "work",
    `enterprise-route-auth-boundary-smoke-${Date.now()}.json`
  );
  const restoreEnv = applyStrictAuthEnv(stateFile);

  try {
    const routes = await registerRoutes();

    const snapshotNoSession = await invoke(
      routes.handler("GET", "/api/enterprise/snapshot"),
      createEnterpriseRequest()
    );
    assert(
      snapshotNoSession.status === 401,
      `No-session snapshot expected 401, got ${snapshotNoSession.status}.`
    );

    const mutationNoSession = await invoke(
      routes.handler("POST", "/api/enterprise/workspace-mode"),
      createEnterpriseRequest({ body: { mode: "school" } })
    );
    assert(
      mutationNoSession.status === 401,
      `No-session workspace mutation expected 401, got ${mutationNoSession.status}.`
    );

    const resourceNoSession = await invoke(
      routes.handler("POST", "/api/generate-resource"),
      createEnterpriseRequest({ body: resourceInput })
    );
    assert(
      resourceNoSession.status === 401,
      `No-session resource generation expected 401 before model work, got ${resourceNoSession.status}.`
    );

    const webhookMissingTenant = await invoke(
      routes.handler("POST", "/api/enterprise/ai/webhooks/fal"),
      createRequest({
        body: {
          eventId: "evt_route_auth_boundary",
          eventType: "queue.completed",
          requestId: "fal_route_auth_boundary",
          status: "completed"
        },
        headers: {
          "x-digentra-ai-signature": "sha256=missing-tenant-first",
          "x-digentra-ai-timestamp": new Date().toISOString()
        }
      })
    );
    assert(
      webhookMissingTenant.status === 400,
      `fal webhook without tenant header expected 400, got ${webhookMissingTenant.status}.`
    );

    const demoSession = await invoke(
      routes.handler("POST", "/api/enterprise/auth/demo-session"),
      createEnterpriseRequest({
        body: {
          userId: "user_001",
          deviceName: "Enterprise Route Auth Boundary Smoke"
        },
        headers: { "x-digentra-client-platform": "native" }
      })
    );
    assert(demoSession.status === 201, `Demo session creation expected 201, got ${demoSession.status}.`);

    const sessionId = demoSession.payload?.auth?.session?.id;
    const sessionToken = demoSession.payload?.auth?.sessionToken;
    assert(sessionId, "Demo session response did not include a session id.");
    assert(sessionToken, "Demo session response did not include a signed session token.");

    const missingProof = await invoke(
      routes.handler("GET", "/api/enterprise/snapshot"),
      createEnterpriseRequest({
        headers: { "x-digentra-session-id": sessionId }
      })
    );
    assert(
      missingProof.status === 401,
      `Session without signed proof expected 401, got ${missingProof.status}.`
    );

    const invalidProof = await invoke(
      routes.handler("GET", "/api/enterprise/snapshot"),
      createEnterpriseRequest({
        headers: {
          "x-digentra-session-id": sessionId,
          "x-digentra-session-token": "dst1.invalid.invalid"
        }
      })
    );
    assert(
      invalidProof.status === 401,
      `Session with invalid signed proof expected 401, got ${invalidProof.status}.`
    );

    const signedProof = await invoke(
      routes.handler("GET", "/api/enterprise/snapshot"),
      createEnterpriseRequest({
        headers: {
          "x-digentra-session-id": sessionId,
          "x-digentra-session-token": sessionToken
        }
      })
    );
    assert(
      signedProof.status === 200,
      `Session with valid signed proof expected 200, got ${signedProof.status}.`
    );

    const conflictingActor = await invoke(
      routes.handler("GET", "/api/enterprise/snapshot"),
      createEnterpriseRequest({
        headers: {
          "x-digentra-session-id": sessionId,
          "x-digentra-session-token": sessionToken,
          "x-digentra-user-id": "teacher_001"
        }
      })
    );
    assert(
      conflictingActor.status === 401,
      `Conflicting actor header with valid proof expected 401, got ${conflictingActor.status}.`
    );

    printSmokeResult({
      conflictingActor: conflictingActor.status,
      invalidProof: invalidProof.status,
      missingProof: missingProof.status,
      mutationNoSession: mutationNoSession.status,
      resourceNoSession: resourceNoSession.status,
      sessionId,
      signedProof: signedProof.status,
      snapshotNoSession: snapshotNoSession.status,
      webhookMissingTenant: webhookMissingTenant.status
    });
  } finally {
    restoreEnv();
    await fs.rm(stateFile, { force: true }).catch(() => {});
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
