import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRiskRegisterRoutesConfig = {
  riskRegisterReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRiskRegisterRoutesContext<Config extends WorkerRiskRegisterRoutesConfig> = {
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

export type WorkerRiskRegisterRoutesApp<Config extends WorkerRiskRegisterRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerRiskRegisterRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRiskRegisterAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerRiskRegisterRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export type WorkerRiskRegisterRoutesOptions<
  Config extends WorkerRiskRegisterRoutesConfig,
  Dependencies extends WorkerRiskRegisterRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerRiskRegisterAuthorizationError | undefined;
  now(): Date;
  readRiskRegister(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    generatedAt: Date;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

export function registerWorkerRiskRegisterRoutes<
  Config extends WorkerRiskRegisterRoutesConfig,
  Dependencies extends WorkerRiskRegisterRoutesDependencies
>(
  app: WorkerRiskRegisterRoutesApp<Config>,
  input: WorkerRiskRegisterRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/risk-register", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");

    if (!config.riskRegisterReadModelEnabled) {
      return c.json(
        {
          error: "worker_risk_register_read_model_route_disabled",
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
      const now = input.now();
      const register = await input.readRiskRegister({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: now,
        now,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        register,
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
          error: "risk_register_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "risk_register_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
