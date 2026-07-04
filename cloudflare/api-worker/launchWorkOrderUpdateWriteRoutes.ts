import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchWorkOrderUpdateWriteRoutesConfig = {
  launchWorkOrderUpdateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchWorkOrderUpdateWriteRoutesContext<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig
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

export type WorkerLaunchWorkOrderUpdateWriteRoutesApp<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerLaunchWorkOrderUpdateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchWorkOrderUpdateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerLaunchWorkOrderUpdateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchWorkOrderUpdateWriteInput<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderUpdateWriteRoutesDependencies,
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
  workOrderId: string;
};

export type WorkerLaunchWorkOrderUpdateWriteRoutesOptions<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderUpdateWriteRoutesDependencies,
  RequestBody,
  WorkOrder
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchWorkOrderUpdateWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateLaunchWorkOrder(
    input: LaunchWorkOrderUpdateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<WorkOrder>;
};

function guardLaunchWorkOrderUpdateWriteRoute<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig
>(input: {
  c: WorkerLaunchWorkOrderUpdateWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_launch_work_order_update_write_model_route_disabled",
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
  c: WorkerLaunchWorkOrderUpdateWriteRoutesContext<WorkerLaunchWorkOrderUpdateWriteRoutesConfig>,
  error: WorkerLaunchWorkOrderUpdateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchWorkOrderUpdateWriteRoutes<
  Config extends WorkerLaunchWorkOrderUpdateWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderUpdateWriteRoutesDependencies,
  RequestBody,
  WorkOrder
>(
  app: WorkerLaunchWorkOrderUpdateWriteRoutesApp<Config>,
  input: WorkerLaunchWorkOrderUpdateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    WorkOrder
  >
): void {
  app.patch("/api/enterprise/launch-work-orders/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchWorkOrderUpdateWriteRoute({
      c,
      enabled: config.launchWorkOrderUpdateWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const workOrderId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const workOrder = await input.updateLaunchWorkOrder({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult,
        workOrderId
      });

      return c.json({
        result: {
          workOrder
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
          error: "launch_work_order_update_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_work_order_update_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
