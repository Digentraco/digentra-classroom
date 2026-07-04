import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAnalyticsRoutesConfig = {
  analyticsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAnalyticsRoutesContext<Config extends WorkerAnalyticsRoutesConfig> = {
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

export type WorkerAnalyticsRoutesApp<Config extends WorkerAnalyticsRoutesConfig> = {
  get(path: string, handler: (c: WorkerAnalyticsRoutesContext<Config>) => Response | Promise<Response>): unknown;
};

export type WorkerAnalyticsAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAnalyticsRoutesOptions<
  Config extends WorkerAnalyticsRoutesConfig,
  Dependencies extends WorkerAnalyticsRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAnalyticsAuthorizationError | undefined;
  now(): Date;
  readAnalytics(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

export type WorkerAnalyticsRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export function registerWorkerAnalyticsRoutes<
  Config extends WorkerAnalyticsRoutesConfig,
  Dependencies extends WorkerAnalyticsRoutesDependencies
>(
  app: WorkerAnalyticsRoutesApp<Config>,
  input: WorkerAnalyticsRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/analytics", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.analyticsReadModelEnabled) {
      return c.json(
        {
          error: "worker_analytics_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const analytics = await input.readAnalytics({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        analytics,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return c.json(
          {
            error: authorizationError.code,
            success: false
          },
          authorizationError.status
        );
      }

      console.error(
        JSON.stringify({
          error: "analytics_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "analytics_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
