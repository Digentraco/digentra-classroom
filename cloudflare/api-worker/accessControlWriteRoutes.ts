import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAccessControlWriteRoutesConfig = {
  rolePermissionsWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  userRolesWriteModelEnabled: boolean;
};

export type WorkerAccessControlWriteRoutesContext<
  Config extends WorkerAccessControlWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerAccessControlWriteRoutesApp<
  Config extends WorkerAccessControlWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerAccessControlWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAccessControlWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAccessControlWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RolePermissionsWriteInput<
  Config extends WorkerAccessControlWriteRoutesConfig,
  Dependencies extends WorkerAccessControlWriteRoutesDependencies,
  RequestBody,
  Role
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  role: Role;
  tenantExternalKey: string;
};

type UserRolesWriteInput<
  Config extends WorkerAccessControlWriteRoutesConfig,
  Dependencies extends WorkerAccessControlWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
  userId: string;
};

export type WorkerAccessControlWriteRoutesOptions<
  Config extends WorkerAccessControlWriteRoutesConfig,
  Dependencies extends WorkerAccessControlWriteRoutesDependencies,
  Role,
  RolePermissionsRequestBody,
  RolePermission,
  UserRolesRequestBody,
  User
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAccessControlWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  rolePathParam(value: string | undefined): Role;
  rolePermissionsInputFromRequest(request: Request): Promise<RolePermissionsRequestBody>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateRolePermissions(
    input: RolePermissionsWriteInput<Config, Dependencies, RolePermissionsRequestBody, Role>
  ): Promise<RolePermission>;
  updateUserRoles(
    input: UserRolesWriteInput<Config, Dependencies, UserRolesRequestBody>
  ): Promise<User>;
  userRolesInputFromRequest(request: Request): Promise<UserRolesRequestBody>;
};

function guardAccessControlWriteRoute<
  Config extends WorkerAccessControlWriteRoutesConfig
>(input: {
  c: WorkerAccessControlWriteRoutesContext<Config>;
  disabledError: string;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: input.disabledError,
        success: false
      },
      503
    );
  }

  if (!input.c.get("config").tenantDataHyperdriveCacheDisabled) {
    return input.c.json(
      {
        error: "tenant_data_hyperdrive_cache_must_be_disabled",
        success: false
      },
      503
    );
  }

  if (!hyperdriveConfigured(input.c.env)) {
    return input.c.json(
      {
        error: "hyperdrive_binding_required",
        success: false
      },
      503
    );
  }

  const tenantExternalKey = validatedTenantExternalKey(input.c.req.raw);

  if (!tenantExternalKey) {
    return input.c.json(
      {
        error: "tenant_header_required",
        success: false
      },
      400
    );
  }

  return tenantExternalKey;
}

function authorizationErrorResponse(
  c: WorkerAccessControlWriteRoutesContext<WorkerAccessControlWriteRoutesConfig>,
  error: WorkerAccessControlWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAccessControlWriteRoutes<
  Config extends WorkerAccessControlWriteRoutesConfig,
  Dependencies extends WorkerAccessControlWriteRoutesDependencies,
  Role,
  RolePermissionsRequestBody,
  RolePermission,
  UserRolesRequestBody,
  User
>(
  app: WorkerAccessControlWriteRoutesApp<Config>,
  input: WorkerAccessControlWriteRoutesOptions<
    Config,
    Dependencies,
    Role,
    RolePermissionsRequestBody,
    RolePermission,
    UserRolesRequestBody,
    User
  >
): void {
  app.patch("/api/enterprise/access-control/roles/:role", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAccessControlWriteRoute({
      c,
      disabledError: "worker_role_permissions_write_model_route_disabled",
      enabled: config.rolePermissionsWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const role = input.rolePathParam(c.req.param("role"));
      const requestBody = await input.rolePermissionsInputFromRequest(c.req.raw);
      const rolePermission = await input.updateRolePermissions({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        role,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          rolePermission
        },
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "role_permissions_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "role_permissions_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.patch("/api/enterprise/access-control/users/:userId/roles", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAccessControlWriteRoute({
      c,
      disabledError: "worker_user_roles_write_model_route_disabled",
      enabled: config.userRolesWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const userId = input.pathParam(c.req.param("userId"));
      const requestBody = await input.userRolesInputFromRequest(c.req.raw);
      const user = await input.updateUserRoles({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult,
        userId
      });

      return c.json({
        result: {
          user
        },
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "user_roles_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "user_roles_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
