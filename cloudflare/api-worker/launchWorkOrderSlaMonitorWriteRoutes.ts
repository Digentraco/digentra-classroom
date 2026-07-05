import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig = {
  launchWorkOrderSlaMonitorWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerLaunchWorkOrderSlaMonitorWriteRoutesApp<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerLaunchWorkOrderSlaMonitorWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchWorkOrderSlaMonitorWriteInput<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesDependencies,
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
};

export type WorkerLaunchWorkOrderSlaMonitorWriteRoutesOptions<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesDependencies,
  RequestBody,
  MonitorResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError | undefined;
  now(): Date;
  runLaunchSlaMonitor(
    input: LaunchWorkOrderSlaMonitorWriteInput<Config, Dependencies, RequestBody>
  ): Promise<MonitorResult>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLaunchWorkOrderSlaMonitorWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLaunchWorkOrderSlaMonitorWriteRoute<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig
>(
  c: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<Config>
): WorkerLaunchWorkOrderSlaMonitorWriteGuardResult {
  const config = c.get("config");

  if (!config.launchWorkOrderSlaMonitorWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_launch_work_order_sla_monitor_write_model_route_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!config.tenantDataHyperdriveCacheDisabled) {
    return {
      response: c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!hyperdriveConfigured(c.env)) {
    return {
      response: c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

  if (!tenantExternalKey) {
    return {
      response: c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      ),
      status: "blocked"
    };
  }

  return {
    status: "allowed",
    tenantExternalKey
  };
}

function authorizationErrorResponse(
  c: WorkerLaunchWorkOrderSlaMonitorWriteRoutesContext<WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig>,
  error: WorkerLaunchWorkOrderSlaMonitorWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchWorkOrderSlaMonitorWriteRoutes<
  Config extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaMonitorWriteRoutesDependencies,
  RequestBody,
  MonitorResult
>(
  app: WorkerLaunchWorkOrderSlaMonitorWriteRoutesApp<Config>,
  input: WorkerLaunchWorkOrderSlaMonitorWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    MonitorResult
  >
): void {
  app.post("/api/enterprise/launch-work-orders/sla-monitor", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchWorkOrderSlaMonitorWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.runLaunchSlaMonitor({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "launch_sla_monitor_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_sla_monitor_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
