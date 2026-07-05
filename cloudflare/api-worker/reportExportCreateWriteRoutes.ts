import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerReportExportCreateWriteRoutesConfig = {
  reportExportCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerReportExportCreateWriteRoutesContext<
  Config extends WorkerReportExportCreateWriteRoutesConfig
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

export type WorkerReportExportCreateWriteRoutesApp<
  Config extends WorkerReportExportCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerReportExportCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerReportExportCreateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerReportExportCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ReportExportCreateWriteInput<
  Config extends WorkerReportExportCreateWriteRoutesConfig,
  Dependencies extends WorkerReportExportCreateWriteRoutesDependencies,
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

export type WorkerReportExportCreateWriteRoutesOptions<
  Config extends WorkerReportExportCreateWriteRoutesConfig,
  Dependencies extends WorkerReportExportCreateWriteRoutesDependencies,
  RequestBody,
  ReportExport
> = {
  createReportExport(
    input: ReportExportCreateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<ReportExport>;
  dependencies: Dependencies;
  inputFromRequest(request: Request, now: Date): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerReportExportCreateWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerReportExportCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardReportExportCreateWriteRoute<
  Config extends WorkerReportExportCreateWriteRoutesConfig
>(
  c: WorkerReportExportCreateWriteRoutesContext<Config>
): WorkerReportExportCreateGuardResult {
  const config = c.get("config");

  if (!config.reportExportCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_report_export_create_write_model_route_disabled",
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
  c: WorkerReportExportCreateWriteRoutesContext<WorkerReportExportCreateWriteRoutesConfig>,
  error: WorkerReportExportCreateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerReportExportCreateWriteRoutes<
  Config extends WorkerReportExportCreateWriteRoutesConfig,
  Dependencies extends WorkerReportExportCreateWriteRoutesDependencies,
  RequestBody,
  ReportExport
>(
  app: WorkerReportExportCreateWriteRoutesApp<Config>,
  input: WorkerReportExportCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    ReportExport
  >
): void {
  app.post("/api/enterprise/reports/exports", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardReportExportCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const now = input.now();
      const requestBody = await input.inputFromRequest(c.req.raw, now);
      const reportExport = await input.createReportExport({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          result: {
            reportExport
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
          error: "report_export_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "report_export_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
