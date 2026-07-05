import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDataRetentionRunWriteRoutesConfig = {
  dataRetentionRunWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDataRetentionRunWriteRoutesContext<
  Config extends WorkerDataRetentionRunWriteRoutesConfig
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

export type WorkerDataRetentionRunWriteRoutesApp<
  Config extends WorkerDataRetentionRunWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDataRetentionRunWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDataRetentionRunWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerDataRetentionRunWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DataRetentionRunWriteInput<
  Config extends WorkerDataRetentionRunWriteRoutesConfig,
  Dependencies extends WorkerDataRetentionRunWriteRoutesDependencies,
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

export type WorkerDataRetentionRunWriteRoutesOptions<
  Config extends WorkerDataRetentionRunWriteRoutesConfig,
  Dependencies extends WorkerDataRetentionRunWriteRoutesDependencies,
  RequestBody,
  RetentionRun
> = {
  createDataRetentionRun(
    input: DataRetentionRunWriteInput<Config, Dependencies, RequestBody>
  ): Promise<RetentionRun>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerDataRetentionRunWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDataRetentionRunGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardDataRetentionRunWriteRoute<
  Config extends WorkerDataRetentionRunWriteRoutesConfig
>(
  c: WorkerDataRetentionRunWriteRoutesContext<Config>
): WorkerDataRetentionRunGuardResult {
  const config = c.get("config");

  if (!config.dataRetentionRunWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_data_retention_run_write_model_route_disabled",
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
  c: WorkerDataRetentionRunWriteRoutesContext<
    WorkerDataRetentionRunWriteRoutesConfig
  >,
  error: WorkerDataRetentionRunWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDataRetentionRunWriteRoutes<
  Config extends WorkerDataRetentionRunWriteRoutesConfig,
  Dependencies extends WorkerDataRetentionRunWriteRoutesDependencies,
  RequestBody,
  RetentionRun
>(
  app: WorkerDataRetentionRunWriteRoutesApp<Config>,
  input: WorkerDataRetentionRunWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    RetentionRun
  >
): void {
  app.post("/api/enterprise/data-governance/retention-runs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDataRetentionRunWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const retentionRun = await input.createDataRetentionRun({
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

      return c.json(
        {
          result: {
            retentionRun
          },
          success: true
        },
        201
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "data_retention_run_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "data_retention_run_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
