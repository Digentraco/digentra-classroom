import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIncidentUpdateWriteRoutesConfig = {
  incidentUpdateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIncidentUpdateWriteRoutesContext<
  Config extends WorkerIncidentUpdateWriteRoutesConfig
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

export type WorkerIncidentUpdateWriteRoutesApp<
  Config extends WorkerIncidentUpdateWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerIncidentUpdateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIncidentUpdateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerIncidentUpdateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IncidentUpdateWriteInput<
  Config extends WorkerIncidentUpdateWriteRoutesConfig,
  Dependencies extends WorkerIncidentUpdateWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  incidentId: string;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerIncidentUpdateWriteRoutesOptions<
  Config extends WorkerIncidentUpdateWriteRoutesConfig,
  Dependencies extends WorkerIncidentUpdateWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(input: { incidentId: string; request: Request }): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerIncidentUpdateWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateEnterpriseIncident(
    input: IncidentUpdateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardIncidentUpdateWriteRoute<
  Config extends WorkerIncidentUpdateWriteRoutesConfig
>(input: {
  c: WorkerIncidentUpdateWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_incident_update_write_model_route_disabled",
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
  c: WorkerIncidentUpdateWriteRoutesContext<WorkerIncidentUpdateWriteRoutesConfig>,
  error: WorkerIncidentUpdateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIncidentUpdateWriteRoutes<
  Config extends WorkerIncidentUpdateWriteRoutesConfig,
  Dependencies extends WorkerIncidentUpdateWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerIncidentUpdateWriteRoutesApp<Config>,
  input: WorkerIncidentUpdateWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/incidents/:incidentId", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIncidentUpdateWriteRoute({
      c,
      enabled: config.incidentUpdateWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const incidentId = input.pathParam(c.req.param("incidentId"));
      const requestBody = await input.inputFromRequest({
        incidentId,
        request: c.req.raw
      });
      const result = await input.updateEnterpriseIncident({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        incidentId,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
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
          error: "incident_update_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "incident_update_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
