import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerQueueReadRoutesConfig = {
  launchWorkOrderQueueReadModelEnabled: boolean;
  lmsSyncQueueReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerQueueReadRoutesContext<Config extends WorkerQueueReadRoutesConfig> = {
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

export type WorkerQueueReadRoutesApp<Config extends WorkerQueueReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerQueueReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerQueueReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerQueueReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type QueueReadInput<
  Config extends WorkerQueueReadRoutesConfig,
  Dependencies extends WorkerQueueReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerQueueReadRoutesOptions<
  Config extends WorkerQueueReadRoutesConfig,
  Dependencies extends WorkerQueueReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerQueueReadAuthorizationError | undefined;
  now(): Date;
  readLaunchWorkOrderQueue(input: QueueReadInput<Config, Dependencies>): Promise<unknown>;
  readLmsSyncQueue(input: QueueReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardQueueReadRoute<Config extends WorkerQueueReadRoutesConfig>(input: {
  c: WorkerQueueReadRoutesContext<Config>;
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
  c: WorkerQueueReadRoutesContext<WorkerQueueReadRoutesConfig>,
  error: WorkerQueueReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerQueueReadRoutes<
  Config extends WorkerQueueReadRoutesConfig,
  Dependencies extends WorkerQueueReadRoutesDependencies
>(
  app: WorkerQueueReadRoutesApp<Config>,
  input: WorkerQueueReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/lms-sync-queue", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardQueueReadRoute({
      c,
      disabledError: "worker_lms_sync_queue_read_model_route_disabled",
      enabled: config.lmsSyncQueueReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const queue = await input.readLmsSyncQueue({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "lms_sync_queue_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "lms_sync_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/launch-work-orders", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardQueueReadRoute({
      c,
      disabledError: "worker_launch_work_order_queue_read_model_route_disabled",
      enabled: config.launchWorkOrderQueueReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const queue = await input.readLaunchWorkOrderQueue({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "launch_work_order_queue_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_work_order_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
