import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDistrictLaunchReadRoutesConfig = {
  districtLaunchConsoleReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDistrictLaunchReadRoutesContext<
  Config extends WorkerDistrictLaunchReadRoutesConfig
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

export type WorkerDistrictLaunchReadRoutesApp<
  Config extends WorkerDistrictLaunchReadRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerDistrictLaunchReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDistrictLaunchReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerDistrictLaunchReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export type WorkerDistrictLaunchReadRoutesOptions<
  Config extends WorkerDistrictLaunchReadRoutesConfig,
  Dependencies extends WorkerDistrictLaunchReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerDistrictLaunchReadAuthorizationError | undefined;
  now(): Date;
  readDistrictLaunchConsole(input: {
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

function guardDistrictLaunchReadRoute<Config extends WorkerDistrictLaunchReadRoutesConfig>(input: {
  c: WorkerDistrictLaunchReadRoutesContext<Config>;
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
  c: WorkerDistrictLaunchReadRoutesContext<WorkerDistrictLaunchReadRoutesConfig>,
  error: WorkerDistrictLaunchReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDistrictLaunchReadRoutes<
  Config extends WorkerDistrictLaunchReadRoutesConfig,
  Dependencies extends WorkerDistrictLaunchReadRoutesDependencies
>(
  app: WorkerDistrictLaunchReadRoutesApp<Config>,
  input: WorkerDistrictLaunchReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/district-launch-console", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDistrictLaunchReadRoute({
      c,
      disabledError: "worker_district_launch_console_read_model_route_disabled",
      enabled: config.districtLaunchConsoleReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const districtConsole = await input.readDistrictLaunchConsole({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: input.now(),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        console: districtConsole,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "district_launch_console_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "district_launch_console_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
