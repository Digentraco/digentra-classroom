import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSsoConfigurationWriteRoutesConfig = {
  sessionTokenAudience: string;
  ssoWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSsoConfigurationWriteRoutesContext<
  Config extends WorkerSsoConfigurationWriteRoutesConfig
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

export type WorkerSsoConfigurationWriteRoutesApp<
  Config extends WorkerSsoConfigurationWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerSsoConfigurationWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSsoConfigurationWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSsoConfigurationWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SsoConfigurationWriteInput<
  Config extends WorkerSsoConfigurationWriteRoutesConfig,
  Dependencies extends WorkerSsoConfigurationWriteRoutesDependencies,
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

export type WorkerSsoConfigurationWriteRoutesOptions<
  Config extends WorkerSsoConfigurationWriteRoutesConfig,
  Dependencies extends WorkerSsoConfigurationWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerSsoConfigurationWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateSsoConfiguration(
    input: SsoConfigurationWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardSsoConfigurationWriteRoute<
  Config extends WorkerSsoConfigurationWriteRoutesConfig
>(input: {
  c: WorkerSsoConfigurationWriteRoutesContext<Config>;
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
  c: WorkerSsoConfigurationWriteRoutesContext<WorkerSsoConfigurationWriteRoutesConfig>,
  error: WorkerSsoConfigurationWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSsoConfigurationWriteRoutes<
  Config extends WorkerSsoConfigurationWriteRoutesConfig,
  Dependencies extends WorkerSsoConfigurationWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerSsoConfigurationWriteRoutesApp<Config>,
  input: WorkerSsoConfigurationWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/sso", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSsoConfigurationWriteRoute({
      c,
      disabledError: "worker_sso_write_model_route_disabled",
      enabled: config.ssoWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const sso = await input.updateSsoConfiguration({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          sso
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
          error: "sso_configuration_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_configuration_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
