import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerInvitationCreateWriteRoutes,
  type WorkerInvitationCreateAuthorizationError,
  type WorkerInvitationCreateWriteRoutesConfig,
  type WorkerInvitationCreateWriteRoutesContext
} from "./invitationCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestInvitationCreateRequestBody = {
  email: string;
  expiresInDays: number;
  name?: string;
  organizationUnitId?: string;
  roles: string[];
};

type TestEnterpriseInvitation = {
  email: string;
  expiresAt: string;
  id: string;
  invitedById: string;
  invitedByName: string;
  roles: string[];
  status: "pending";
  tenantId: string;
  tokenPreview: string;
};

type TestInvitationCreationResult = {
  replayed: boolean;
  responseBody: {
    result: {
      acceptanceCode: string;
      invitation: Omit<TestEnterpriseInvitation, "tokenPreview">;
    };
    success: true;
  };
  responseStatus: 201;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerInvitationCreateAuthorizationError["status"];

  constructor(status: WorkerInvitationCreateAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T17:40:00.000Z");

function invitationCreateWriteConfig(
  overrides: Partial<WorkerInvitationCreateWriteRoutesConfig> = {}
): WorkerInvitationCreateWriteRoutesConfig {
  return {
    invitationCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function requestBody(): TestInvitationCreateRequestBody {
  return {
    email: "new.teacher@northview.edu",
    expiresInDays: 7,
    name: "New Teacher",
    organizationUnitId: "ou_northview_math",
    roles: ["teacher", "reviewer"]
  };
}

function invitation(): TestEnterpriseInvitation {
  return {
    email: "new.teacher@northview.edu",
    expiresAt: "2026-07-12T17:40:00.000Z",
    id: "invitation_teacher_002",
    invitedById: "admin_northview_001",
    invitedByName: "Northview Admin",
    roles: ["teacher", "reviewer"],
    status: "pending",
    tenantId: "tenant_northview",
    tokenPreview: "INVITE****",
  };
}

function invitationCreationResult(
  replayed = false
): TestInvitationCreationResult {
  const { tokenPreview, ...publicInvitation } = invitation();

  return {
    replayed,
    responseBody: {
      result: {
        acceptanceCode: tokenPreview,
        invitation: publicInvitation
      },
      success: true
    },
    responseStatus: 201
  };
}

function createRouteHarness(input: {
  config?: WorkerInvitationCreateWriteRoutesConfig;
  env?: WorkerInvitationCreateWriteRoutesContext<WorkerInvitationCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerInvitationCreateWriteRoutesContext<WorkerInvitationCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? invitationCreateWriteConfig();
  const env = input.env ?? {
    ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "k".repeat(48),
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/invitations", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "invitation-create:unit:001",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerInvitationCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerInvitationCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_invitation_create_routes";
  }

  const context: WorkerInvitationCreateWriteRoutesContext<WorkerInvitationCreateWriteRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    header: vi.fn(),
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      post(
        path: string,
        handler: (
          c: WorkerInvitationCreateWriteRoutesContext<WorkerInvitationCreateWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerInvitationCreateWriteRoutes<
    WorkerInvitationCreateWriteRoutesConfig,
    TestDependencies,
    TestInvitationCreateRequestBody,
    TestInvitationCreationResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerInvitationCreateWriteRoutes<
    WorkerInvitationCreateWriteRoutesConfig,
    TestDependencies,
    TestInvitationCreateRequestBody,
    TestInvitationCreationResult
  >>[1] = {
    createInvitation: vi.fn(async () => invitationCreationResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerInvitationCreateWriteRoutes<
    WorkerInvitationCreateWriteRoutesConfig,
    TestDependencies,
    TestInvitationCreateRequestBody,
    TestInvitationCreationResult
  >(harness.app, options);

  return options;
}

describe("Worker invitation create write route", () => {
  it("fails closed when invitation creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationCreateWriteConfig({
        invitationCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createInvitation,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_invitation_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const createInvitation = vi.fn();
    const harness = createRouteHarness({
      config: invitationCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createInvitation,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const createInvitation = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createInvitation,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing invitation bodies", async () => {
    const inputFromRequest = vi.fn();
    const createInvitation = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/invitations", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      createInvitation,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("creates the invitation through the PostgreSQL write model boundary", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual(invitationCreationResult().responseBody);
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.createInvitation).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: requestBody(),
      recoveryEncryptionKey: "k".repeat(48),
      requestId: "req_invitation_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("marks exact PostgreSQL idempotency replays without rebuilding the response", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createInvitation: vi.fn(async () => invitationCreationResult(true))
    });

    const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);

    expect(response?.status).toBe(201);
    expect(harness.context.header).toHaveBeenCalledWith(
      "x-digentra-idempotency-replayed",
      "true"
    );
    await expect(response?.json()).resolves.toEqual(
      invitationCreationResult(true).responseBody
    );
  });

  it("preserves authorization errors from parsing and invitation creation", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/invitations")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      createInvitation: vi.fn(async () => {
        throw new TestRouteError(403, "invitation_email_domain_not_allowed");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/invitations")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(403);
    expect(writerBody).toEqual({
      error: "invitation_email_domain_not_allowed",
      success: false
    });
  });

  it("redacts unexpected invitation creation failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createInvitation: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes.get("/api/enterprise/invitations")?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "invitation_create_unavailable",
        requestId: "req_invitation_create_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("invitation_create_write_model_failed");
      expect(logged).toContain("req_invitation_create_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
