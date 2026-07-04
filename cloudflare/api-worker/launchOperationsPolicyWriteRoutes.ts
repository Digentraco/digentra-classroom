import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchOperationsPolicyWriteRoutesConfig = {
  launchOperationsPolicyWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchOperationsPolicyWriteRoutesContext<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig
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

export type WorkerLaunchOperationsPolicyWriteRoutesApp<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerLaunchOperationsPolicyWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchOperationsPolicyWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerLaunchOperationsPolicyWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchOperationsPolicyWriteInput<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig,
  Dependencies extends WorkerLaunchOperationsPolicyWriteRoutesDependencies,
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

export type WorkerLaunchOperationsPolicyWriteRoutesOptions<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig,
  Dependencies extends WorkerLaunchOperationsPolicyWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerLaunchOperationsPolicyWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateLaunchOperationsPolicy(
    input: LaunchOperationsPolicyWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardLaunchOperationsPolicyWriteRoute<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig
>(input: {
  c: WorkerLaunchOperationsPolicyWriteRoutesContext<Config>;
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
  c: WorkerLaunchOperationsPolicyWriteRoutesContext<WorkerLaunchOperationsPolicyWriteRoutesConfig>,
  error: WorkerLaunchOperationsPolicyWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchOperationsPolicyWriteRoutes<
  Config extends WorkerLaunchOperationsPolicyWriteRoutesConfig,
  Dependencies extends WorkerLaunchOperationsPolicyWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerLaunchOperationsPolicyWriteRoutesApp<Config>,
  input: WorkerLaunchOperationsPolicyWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/launch-operations-policy", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchOperationsPolicyWriteRoute({
      c,
      disabledError: "worker_launch_operations_policy_write_model_route_disabled",
      enabled: config.launchOperationsPolicyWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const launchOperationsPolicy = await input.updateLaunchOperationsPolicy({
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
          launchOperationsPolicy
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
          error: "launch_operations_policy_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_operations_policy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
