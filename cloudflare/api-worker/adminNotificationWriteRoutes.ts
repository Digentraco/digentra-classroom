import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAdminNotificationWriteRoutesConfig = {
  adminNotificationStatusWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAdminNotificationWriteRoutesContext<
  Config extends WorkerAdminNotificationWriteRoutesConfig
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

export type WorkerAdminNotificationWriteRoutesApp<
  Config extends WorkerAdminNotificationWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerAdminNotificationWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAdminNotificationWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAdminNotificationWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AdminNotificationWriteInput<
  Config extends WorkerAdminNotificationWriteRoutesConfig,
  Dependencies extends WorkerAdminNotificationWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  notificationId: string;
  now: Date;
  request: Request;
  requestId: string;
  status: unknown;
  tenantExternalKey: string;
};

export type WorkerAdminNotificationStatusInput = {
  status: unknown;
};

export type WorkerAdminNotificationWriteRoutesOptions<
  Config extends WorkerAdminNotificationWriteRoutesConfig,
  Dependencies extends WorkerAdminNotificationWriteRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAdminNotificationWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  statusInputFromRequest(request: Request): Promise<WorkerAdminNotificationStatusInput>;
  updateAdminNotificationStatus(
    input: AdminNotificationWriteInput<Config, Dependencies>
  ): Promise<unknown>;
};

function guardAdminNotificationWriteRoute<
  Config extends WorkerAdminNotificationWriteRoutesConfig
>(input: {
  c: WorkerAdminNotificationWriteRoutesContext<Config>;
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
  c: WorkerAdminNotificationWriteRoutesContext<WorkerAdminNotificationWriteRoutesConfig>,
  error: WorkerAdminNotificationWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAdminNotificationWriteRoutes<
  Config extends WorkerAdminNotificationWriteRoutesConfig,
  Dependencies extends WorkerAdminNotificationWriteRoutesDependencies
>(
  app: WorkerAdminNotificationWriteRoutesApp<Config>,
  input: WorkerAdminNotificationWriteRoutesOptions<Config, Dependencies>
): void {
  app.patch("/api/enterprise/admin-notifications/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAdminNotificationWriteRoute({
      c,
      disabledError: "worker_admin_notification_status_write_model_route_disabled",
      enabled: config.adminNotificationStatusWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.statusInputFromRequest(c.req.raw);
      const notification = await input.updateAdminNotificationStatus({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        notificationId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        requestId,
        status: requestBody.status,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          notification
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
          error: "admin_notification_status_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "admin_notification_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
