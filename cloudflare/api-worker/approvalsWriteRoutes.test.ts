import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerApprovalsWriteRoutes,
  type WorkerApprovalsWriteAuthorizationError,
  type WorkerApprovalsWriteRoutesConfig,
  type WorkerApprovalsWriteRoutesContext
} from "./approvalsWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T20:45:00.000Z");

function approvalsWriteConfig(
  overrides: Partial<WorkerApprovalsWriteRoutesConfig> = {}
): WorkerApprovalsWriteRoutesConfig {
  return {
    approvalStatusWriteModelEnabled: true,
    approvalSubmissionWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerApprovalsWriteRoutesConfig;
  env?: WorkerApprovalsWriteRoutesContext<WorkerApprovalsWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerApprovalsWriteRoutesContext<WorkerApprovalsWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? approvalsWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "approval_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/approvals", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerApprovalsWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerApprovalsWriteRoutesConfig | string {
    return key === "config" ? config : "req_approvals_write_routes";
  }

  const context: WorkerApprovalsWriteRoutesContext<WorkerApprovalsWriteRoutesConfig> = {
    env,
    req: {
      raw: request,
      param(name) {
        return params[name];
      }
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      post(
        path: string,
        handler: (
          c: WorkerApprovalsWriteRoutesContext<WorkerApprovalsWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerApprovalsWriteRoutes<
    WorkerApprovalsWriteRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerApprovalsWriteRoutes<
    WorkerApprovalsWriteRoutesConfig,
    TestDependencies
  >>[1] = {
    approvalStatusFromRequest: vi.fn(async () => ({ status: "approved" })),
    approvalSubmissionFromRequest: vi.fn(async () => ({ resourceId: "template_001" })),
    createApprovalSubmission: vi.fn(async () => ({ id: "approval_submission_001" })),
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateApprovalStatus: vi.fn(async () => ({ id: "approval_status_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerApprovalsWriteRoutes<WorkerApprovalsWriteRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker approvals write routes", () => {
  it("fails closed when approval submissions are disabled", async () => {
    const approvalSubmissionFromRequest = vi.fn();
    const createApprovalSubmission = vi.fn();
    const harness = createRouteHarness({
      config: approvalsWriteConfig({
        approvalSubmissionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      approvalSubmissionFromRequest,
      createApprovalSubmission
    });

    const response = await harness.routes.get("/api/enterprise/approvals")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_approval_submission_write_model_route_disabled",
      success: false
    });
    expect(approvalSubmissionFromRequest).not.toHaveBeenCalled();
    expect(createApprovalSubmission).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before approval status bodies are parsed", async () => {
    const approvalStatusFromRequest = vi.fn();
    const updateApprovalStatus = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/approvals/approval_001/status", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      approvalStatusFromRequest,
      updateApprovalStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/approvals/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(approvalStatusFromRequest).not.toHaveBeenCalled();
    expect(updateApprovalStatus).not.toHaveBeenCalled();
  });

  it("creates approval submissions from the delegated parser and writer", async () => {
    const requestBody = {
      resourceId: "template_001",
      resourceType: "template"
    };
    const approvalSubmissionFromRequest = vi.fn(async () => requestBody);
    const createApprovalSubmission = vi.fn(async () => ({ id: "approval_template_001" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      approvalSubmissionFromRequest,
      createApprovalSubmission
    });

    const response = await harness.routes.get("/api/enterprise/approvals")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: {
        approval: {
          id: "approval_template_001"
        }
      },
      success: true
    });
    expect(approvalSubmissionFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createApprovalSubmission).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: approvalsWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_approvals_write_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("updates approval statuses with sanitized approval ids", async () => {
    const approvalStatusFromRequest = vi.fn(async () => ({ status: "rejected" }));
    const updateApprovalStatus = vi.fn(async () => ({ id: "approval_status_rejected" }));
    const pathParam = vi.fn(() => "approval_clean");
    const harness = createRouteHarness({
      params: {
        id: " approval_clean "
      },
      request: new Request("https://api.digentra.example/api/enterprise/approvals/approval_clean/status", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      approvalStatusFromRequest,
      pathParam,
      updateApprovalStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/approvals/:id/status")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        approval: {
          id: "approval_status_rejected"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" approval_clean ");
    expect(approvalStatusFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateApprovalStatus).toHaveBeenCalledWith({
      approvalId: "approval_clean",
      audience: "digentra-classroom-api",
      config: approvalsWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_approvals_write_routes",
      status: "rejected",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerApprovalsWriteAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createApprovalSubmission: vi.fn(async () => {
        throw new Error("simulated approval failure");
      }),
      isAuthorizationError: () => authorizationError
    });

    const response = await harness.routes.get("/api/enterprise/approvals")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated approval failure");
  });
});
