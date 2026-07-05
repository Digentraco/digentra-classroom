import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSsoHardeningWriteRoutesConfig = {
  sessionTokenAudience: string;
  ssoHardeningWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSsoHardeningWriteRoutesContext<
  Config extends WorkerSsoHardeningWriteRoutesConfig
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

export type WorkerSsoHardeningWriteRoutesApp<
  Config extends WorkerSsoHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSsoHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSsoHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerSsoHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SsoHardeningWriteInput<
  Config extends WorkerSsoHardeningWriteRoutesConfig,
  Dependencies extends WorkerSsoHardeningWriteRoutesDependencies,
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

export type WorkerSsoHardeningWriteRoutesOptions<
  Config extends WorkerSsoHardeningWriteRoutesConfig,
  Dependencies extends WorkerSsoHardeningWriteRoutesDependencies,
  RequestBody,
  SsoHardeningResult
> = {
  dependencies: Dependencies;
  hardenSsoReadiness(
    input: SsoHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<SsoHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerSsoHardeningWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerSsoHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardSsoHardeningWriteRoute<
  Config extends WorkerSsoHardeningWriteRoutesConfig
>(
  c: WorkerSsoHardeningWriteRoutesContext<Config>
): WorkerSsoHardeningGuardResult {
  const config = c.get("config");

  if (!config.ssoHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_sso_hardening_write_model_route_disabled",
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
  c: WorkerSsoHardeningWriteRoutesContext<WorkerSsoHardeningWriteRoutesConfig>,
  error: WorkerSsoHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSsoHardeningWriteRoutes<
  Config extends WorkerSsoHardeningWriteRoutesConfig,
  Dependencies extends WorkerSsoHardeningWriteRoutesDependencies,
  RequestBody,
  SsoHardeningResult
>(
  app: WorkerSsoHardeningWriteRoutesApp<Config>,
  input: WorkerSsoHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    SsoHardeningResult
  >
): void {
  app.post("/api/enterprise/security/sso-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSsoHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.hardenSsoReadiness({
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
          error: "sso_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
