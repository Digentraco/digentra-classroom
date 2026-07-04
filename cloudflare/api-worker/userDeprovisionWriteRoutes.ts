import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerUserDeprovisionWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  userDeprovisionWriteModelEnabled: boolean;
};

export type WorkerUserDeprovisionWriteRoutesContext<
  Config extends WorkerUserDeprovisionWriteRoutesConfig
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

export type WorkerUserDeprovisionWriteRoutesApp<
  Config extends WorkerUserDeprovisionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerUserDeprovisionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerUserDeprovisionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerUserDeprovisionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type UserDeprovisionWriteInput<
  Config extends WorkerUserDeprovisionWriteRoutesConfig,
  Dependencies extends WorkerUserDeprovisionWriteRoutesDependencies,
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

export type WorkerUserDeprovisionWriteRoutesOptions<
  Config extends WorkerUserDeprovisionWriteRoutesConfig,
  Dependencies extends WorkerUserDeprovisionWriteRoutesDependencies,
  RequestBody,
  Result
> = {
  dependencies: Dependencies;
  deprovisionUser(
    input: UserDeprovisionWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerUserDeprovisionWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardUserDeprovisionWriteRoute<
  Config extends WorkerUserDeprovisionWriteRoutesConfig
>(input: {
  c: WorkerUserDeprovisionWriteRoutesContext<Config>;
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
  c: WorkerUserDeprovisionWriteRoutesContext<WorkerUserDeprovisionWriteRoutesConfig>,
  error: WorkerUserDeprovisionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerUserDeprovisionWriteRoutes<
  Config extends WorkerUserDeprovisionWriteRoutesConfig,
  Dependencies extends WorkerUserDeprovisionWriteRoutesDependencies,
  RequestBody,
  Result
>(
  app: WorkerUserDeprovisionWriteRoutesApp<Config>,
  input: WorkerUserDeprovisionWriteRoutesOptions<Config, Dependencies, RequestBody, Result>
): void {
  app.post("/api/enterprise/users/:userId/deprovision", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardUserDeprovisionWriteRoute({
      c,
      disabledError: "worker_user_deprovision_write_model_route_disabled",
      enabled: config.userDeprovisionWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const userId = input.pathParam(c.req.param("userId"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.deprovisionUser({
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
          error: "user_deprovision_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "user_deprovision_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
