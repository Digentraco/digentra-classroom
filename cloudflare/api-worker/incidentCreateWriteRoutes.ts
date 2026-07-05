import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIncidentCreateWriteRoutesConfig = {
  incidentCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIncidentCreateWriteRoutesContext<
  Config extends WorkerIncidentCreateWriteRoutesConfig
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

export type WorkerIncidentCreateWriteRoutesApp<
  Config extends WorkerIncidentCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIncidentCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIncidentCreateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerIncidentCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IncidentCreateWriteInput<
  Config extends WorkerIncidentCreateWriteRoutesConfig,
  Dependencies extends WorkerIncidentCreateWriteRoutesDependencies,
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

export type WorkerIncidentCreateWriteRoutesOptions<
  Config extends WorkerIncidentCreateWriteRoutesConfig,
  Dependencies extends WorkerIncidentCreateWriteRoutesDependencies,
  RequestBody,
  Result
> = {
  createEnterpriseIncident(
    input: IncidentCreateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerIncidentCreateWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardIncidentCreateWriteRoute<
  Config extends WorkerIncidentCreateWriteRoutesConfig
>(input: {
  c: WorkerIncidentCreateWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_incident_create_write_model_route_disabled",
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
  c: WorkerIncidentCreateWriteRoutesContext<WorkerIncidentCreateWriteRoutesConfig>,
  error: WorkerIncidentCreateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIncidentCreateWriteRoutes<
  Config extends WorkerIncidentCreateWriteRoutesConfig,
  Dependencies extends WorkerIncidentCreateWriteRoutesDependencies,
  RequestBody,
  Result
>(
  app: WorkerIncidentCreateWriteRoutesApp<Config>,
  input: WorkerIncidentCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result
  >
): void {
  app.post("/api/enterprise/incidents", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIncidentCreateWriteRoute({
      c,
      enabled: config.incidentCreateWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.createEnterpriseIncident({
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

      return c.json(
        {
          result,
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
          error: "incident_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "incident_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
