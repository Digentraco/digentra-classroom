import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDataExportCreateWriteRoutesConfig = {
  dataExportCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDataExportCreateWriteRoutesContext<
  Config extends WorkerDataExportCreateWriteRoutesConfig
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

export type WorkerDataExportCreateWriteRoutesApp<
  Config extends WorkerDataExportCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDataExportCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDataExportCreateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerDataExportCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DataExportCreateWriteInput<
  Config extends WorkerDataExportCreateWriteRoutesConfig,
  Dependencies extends WorkerDataExportCreateWriteRoutesDependencies,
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

export type WorkerDataExportCreateWriteRoutesOptions<
  Config extends WorkerDataExportCreateWriteRoutesConfig,
  Dependencies extends WorkerDataExportCreateWriteRoutesDependencies,
  RequestBody,
  DataExport
> = {
  createDataExport(
    input: DataExportCreateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<DataExport>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerDataExportCreateWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDataExportCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardDataExportCreateWriteRoute<
  Config extends WorkerDataExportCreateWriteRoutesConfig
>(
  c: WorkerDataExportCreateWriteRoutesContext<Config>
): WorkerDataExportCreateGuardResult {
  const config = c.get("config");

  if (!config.dataExportCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_data_export_create_write_model_route_disabled",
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
  c: WorkerDataExportCreateWriteRoutesContext<WorkerDataExportCreateWriteRoutesConfig>,
  error: WorkerDataExportCreateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDataExportCreateWriteRoutes<
  Config extends WorkerDataExportCreateWriteRoutesConfig,
  Dependencies extends WorkerDataExportCreateWriteRoutesDependencies,
  RequestBody,
  DataExport
>(
  app: WorkerDataExportCreateWriteRoutesApp<Config>,
  input: WorkerDataExportCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    DataExport
  >
): void {
  app.post("/api/enterprise/data-governance/exports", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDataExportCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const dataExport = await input.createDataExport({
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
            export: dataExport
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
          error: "data_export_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "data_export_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
