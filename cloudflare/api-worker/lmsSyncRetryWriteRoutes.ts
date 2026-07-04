import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLmsSyncRetryWriteRoutesConfig = {
  lmsSyncRetryWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLmsSyncRetryWriteRoutesContext<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig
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

export type WorkerLmsSyncRetryWriteRoutesApp<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLmsSyncRetryWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLmsSyncRetryWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerLmsSyncRetryWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LmsSyncRetryWriteInput<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig,
  Dependencies extends WorkerLmsSyncRetryWriteRoutesDependencies,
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
  runId: string;
  tenantExternalKey: string;
};

export type WorkerLmsSyncRetryWriteRoutesOptions<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig,
  Dependencies extends WorkerLmsSyncRetryWriteRoutesDependencies,
  RequestBody,
  LmsSyncRetryResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerLmsSyncRetryWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  retryLmsSyncRun(
    input: LmsSyncRetryWriteInput<Config, Dependencies, RequestBody>
  ): Promise<LmsSyncRetryResult>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLmsSyncRetryGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLmsSyncRetryWriteRoute<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig
>(
  c: WorkerLmsSyncRetryWriteRoutesContext<Config>
): WorkerLmsSyncRetryGuardResult {
  const config = c.get("config");

  if (!config.lmsSyncRetryWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_lms_sync_retry_write_model_route_disabled",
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
  c: WorkerLmsSyncRetryWriteRoutesContext<WorkerLmsSyncRetryWriteRoutesConfig>,
  error: WorkerLmsSyncRetryWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLmsSyncRetryWriteRoutes<
  Config extends WorkerLmsSyncRetryWriteRoutesConfig,
  Dependencies extends WorkerLmsSyncRetryWriteRoutesDependencies,
  RequestBody,
  LmsSyncRetryResult
>(
  app: WorkerLmsSyncRetryWriteRoutesApp<Config>,
  input: WorkerLmsSyncRetryWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    LmsSyncRetryResult
  >
): void {
  app.post("/api/enterprise/lms-sync-runs/:id/retry", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLmsSyncRetryWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const runId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.retryLmsSyncRun({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        runId,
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
          error: "lms_sync_retry_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "lms_sync_retry_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
