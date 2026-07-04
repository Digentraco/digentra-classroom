import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAccessControlWriteRoutes,
  type WorkerAccessControlWriteAuthorizationError,
  type WorkerAccessControlWriteRoutesConfig,
  type WorkerAccessControlWriteRoutesContext
} from "./accessControlWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRolePermissionsInput = {
  permissions: string[];
};

type TestRolePermission = {
  permissions: string[];
  role: string;
};

type TestUserRolesInput = {
  roles: string[];
};

type TestUser = {
  id: string;
  roles: string[];
  tenantId: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T07:10:00.000Z");

function accessControlWriteConfig(
  overrides: Partial<WorkerAccessControlWriteRoutesConfig> = {}
): WorkerAccessControlWriteRoutesConfig {
  return {
    rolePermissionsWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    userRolesWriteModelEnabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAccessControlWriteRoutesConfig;
  env?: WorkerAccessControlWriteRoutesContext<WorkerAccessControlWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAccessControlWriteRoutesContext<WorkerAccessControlWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? accessControlWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    role: "teacher",
    userId: "teacher_northview_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/access-control/roles/teacher", {
      body: JSON.stringify({ permissions: ["enterprise.read", "assignment.create"] }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "PATCH"
    });

  function getContextValue(key: "config"): WorkerAccessControlWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAccessControlWriteRoutesConfig | string {
    return key === "config" ? config : "req_access_control_write_routes";
  }

  const context: WorkerAccessControlWriteRoutesContext<WorkerAccessControlWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerAccessControlWriteRoutesContext<WorkerAccessControlWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function rolePermissionsInput(): TestRolePermissionsInput {
  return {
    permissions: ["enterprise.read", "assignment.create"]
  };
}

function userRolesInput(): TestUserRolesInput {
  return {
    roles: ["teacher", "curriculum_lead"]
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerAccessControlWriteRoutes<
    WorkerAccessControlWriteRoutesConfig,
    TestDependencies,
    string,
    TestRolePermissionsInput,
    TestRolePermission,
    TestUserRolesInput,
    TestUser
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAccessControlWriteRoutes<
    WorkerAccessControlWriteRoutesConfig,
    TestDependencies,
    string,
    TestRolePermissionsInput,
    TestRolePermission,
    TestUserRolesInput,
    TestUser
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    rolePathParam: vi.fn((value) => value?.trim() ?? ""),
    rolePermissionsInputFromRequest: vi.fn(async () => rolePermissionsInput()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateRolePermissions: vi.fn(async () => ({
      permissions: ["enterprise.read", "assignment.create"],
      role: "teacher"
    })),
    updateUserRoles: vi.fn(async () => ({
      id: "teacher_northview_001",
      roles: ["teacher", "curriculum_lead"],
      tenantId: "tenant_northview"
    })),
    userRolesInputFromRequest: vi.fn(async () => userRolesInput())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAccessControlWriteRoutes<
    WorkerAccessControlWriteRoutesConfig,
    TestDependencies,
    string,
    TestRolePermissionsInput,
    TestRolePermission,
    TestUserRolesInput,
    TestUser
  >(harness.app, options);

  return options;
}

describe("Worker access-control write routes", () => {
  it("fails closed when role permission writes are disabled", async () => {
    const rolePermissionsInputFromRequest = vi.fn();
    const updateRolePermissions = vi.fn();
    const harness = createRouteHarness({
      config: accessControlWriteConfig({
        rolePermissionsWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_role_permissions_write_model_route_disabled",
      success: false
    });
    expect(rolePermissionsInputFromRequest).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing role permission bodies", async () => {
    const rolePermissionsInputFromRequest = vi.fn();
    const updateRolePermissions = vi.fn();
    const harness = createRouteHarness({
      config: accessControlWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(rolePermissionsInputFromRequest).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing role permission bodies", async () => {
    const rolePermissionsInputFromRequest = vi.fn();
    const updateRolePermissions = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(rolePermissionsInputFromRequest).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing role permission bodies", async () => {
    const rolePermissionsInputFromRequest = vi.fn();
    const updateRolePermissions = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/roles/teacher",
        {
          body: JSON.stringify({ permissions: ["enterprise.read"] }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(rolePermissionsInputFromRequest).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it("preserves delegated role path authorization errors", async () => {
    const authorizationError: WorkerAccessControlWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const rolePermissionsInputFromRequest = vi.fn();
    const rolePathParam = vi.fn(() => {
      throw new Error("raw invalid role");
    });
    const updateRolePermissions = vi.fn();
    const harness = createRouteHarness({
      params: {
        role: "super_admin"
      }
    });
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      rolePathParam,
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("raw invalid role");
    expect(rolePathParam).toHaveBeenCalledWith("super_admin");
    expect(rolePermissionsInputFromRequest).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it("updates role permissions through the delegated write model", async () => {
    const requestBody = rolePermissionsInput();
    const rolePermissionsInputFromRequest = vi.fn(async () => requestBody);
    const rolePathParam = vi.fn(() => "teacher");
    const updateRolePermissions = vi.fn(async () => ({
      permissions: ["enterprise.read", "assignment.create"],
      role: "teacher"
    }));
    const harness = createRouteHarness({
      params: {
        role: " teacher "
      }
    });
    const options = registerHarnessRoutes(harness, {
      rolePathParam,
      rolePermissionsInputFromRequest,
      updateRolePermissions
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        rolePermission: {
          permissions: ["enterprise.read", "assignment.create"],
          role: "teacher"
        }
      },
      success: true
    });
    expect(rolePathParam).toHaveBeenCalledWith(" teacher ");
    expect(rolePermissionsInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateRolePermissions).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: accessControlWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_access_control_write_routes",
      role: "teacher",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("redacts unexpected role permission failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateRolePermissions: vi.fn(async () => {
        throw new TypeError("postgres://tenant-password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/roles/:role")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "role_permissions_unavailable",
      requestId: "req_access_control_write_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant-password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "role_permissions_write_model_failed",
        errorType: "TypeError",
        requestId: "req_access_control_write_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });

  it("fails closed when user role writes are disabled", async () => {
    const updateUserRoles = vi.fn();
    const userRolesInputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: accessControlWriteConfig({
        userRolesWriteModelEnabled: false
      }),
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/users/teacher_northview_001/roles",
        {
          body: JSON.stringify({ roles: ["teacher"] }),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      updateUserRoles,
      userRolesInputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/users/:userId/roles")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_user_roles_write_model_route_disabled",
      success: false
    });
    expect(userRolesInputFromRequest).not.toHaveBeenCalled();
    expect(updateUserRoles).not.toHaveBeenCalled();
  });

  it("preserves delegated user path authorization errors", async () => {
    const authorizationError: WorkerAccessControlWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const pathParam = vi.fn(() => {
      throw new Error("raw invalid user id");
    });
    const updateUserRoles = vi.fn();
    const userRolesInputFromRequest = vi.fn();
    const harness = createRouteHarness({
      params: {
        userId: "../teacher"
      },
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/users/../teacher/roles",
        {
          body: JSON.stringify({ roles: ["teacher"] }),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      pathParam,
      updateUserRoles,
      userRolesInputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/users/:userId/roles")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("raw invalid user id");
    expect(pathParam).toHaveBeenCalledWith("../teacher");
    expect(userRolesInputFromRequest).not.toHaveBeenCalled();
    expect(updateUserRoles).not.toHaveBeenCalled();
  });

  it("updates user roles through the delegated write model", async () => {
    const requestBody = userRolesInput();
    const pathParam = vi.fn(() => "teacher_northview_001");
    const updateUserRoles = vi.fn(async () => ({
      id: "teacher_northview_001",
      roles: ["teacher", "curriculum_lead"],
      tenantId: "tenant_northview"
    }));
    const userRolesInputFromRequest = vi.fn(async () => requestBody);
    const harness = createRouteHarness({
      params: {
        userId: " teacher_northview_001 "
      },
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/users/teacher_northview_001/roles",
        {
          body: JSON.stringify({ roles: ["teacher", "curriculum_lead"] }),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "PATCH"
        }
      )
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      updateUserRoles,
      userRolesInputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/users/:userId/roles")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        user: {
          id: "teacher_northview_001",
          roles: ["teacher", "curriculum_lead"],
          tenantId: "tenant_northview"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" teacher_northview_001 ");
    expect(userRolesInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateUserRoles).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: accessControlWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_access_control_write_routes",
      tenantExternalKey: "tenant_northview",
      userId: "teacher_northview_001"
    });
  });

  it("preserves delegated user-role authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAccessControlWriteAuthorizationError = {
      code: "tenant_owner_role_required",
      status: 409
    };
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/users/user_admin/roles",
        {
          body: JSON.stringify({ roles: ["school_admin"] }),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateUserRoles: vi.fn(async () => {
        throw new Error("simulated tenant owner role failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/users/:userId/roles")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "tenant_owner_role_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated tenant owner role failure");
  });

  it("redacts unexpected user-role failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/access-control/users/teacher_northview_001/roles",
        {
          body: JSON.stringify({ roles: ["teacher"] }),
          headers: {
            "Content-Type": "application/json",
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      updateUserRoles: vi.fn(async () => {
        throw new TypeError("postgres://tenant-password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/access-control/users/:userId/roles")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "user_roles_unavailable",
      requestId: "req_access_control_write_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant-password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "user_roles_write_model_failed",
        errorType: "TypeError",
        requestId: "req_access_control_write_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
