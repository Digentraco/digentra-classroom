import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIncidentReviewReadRoutesConfig = {
  incidentQueueReadModelEnabled: boolean;
  reviewTaskQueueReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIncidentReviewReadRoutesContext<
  Config extends WorkerIncidentReviewReadRoutesConfig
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

export type WorkerIncidentReviewReadRoutesApp<
  Config extends WorkerIncidentReviewReadRoutesConfig
> = {
  get(
    path: string,
    handler: (
      c: WorkerIncidentReviewReadRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIncidentReviewReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerIncidentReviewReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IncidentReviewReadInput<
  Config extends WorkerIncidentReviewReadRoutesConfig,
  Dependencies extends WorkerIncidentReviewReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerIncidentReviewReadRoutesOptions<
  Config extends WorkerIncidentReviewReadRoutesConfig,
  Dependencies extends WorkerIncidentReviewReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerIncidentReviewReadAuthorizationError | undefined;
  now(): Date;
  readEnterpriseIncidentQueue(input: IncidentReviewReadInput<Config, Dependencies>): Promise<unknown>;
  readReviewTaskQueue(input: IncidentReviewReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardIncidentReviewReadRoute<Config extends WorkerIncidentReviewReadRoutesConfig>(input: {
  c: WorkerIncidentReviewReadRoutesContext<Config>;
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
  c: WorkerIncidentReviewReadRoutesContext<WorkerIncidentReviewReadRoutesConfig>,
  error: WorkerIncidentReviewReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIncidentReviewReadRoutes<
  Config extends WorkerIncidentReviewReadRoutesConfig,
  Dependencies extends WorkerIncidentReviewReadRoutesDependencies
>(
  app: WorkerIncidentReviewReadRoutesApp<Config>,
  input: WorkerIncidentReviewReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/incidents", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIncidentReviewReadRoute({
      c,
      disabledError: "worker_incident_queue_read_model_route_disabled",
      enabled: config.incidentQueueReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const queue = await input.readEnterpriseIncidentQueue({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "incident_queue_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "incident_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/review-tasks", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIncidentReviewReadRoute({
      c,
      disabledError: "worker_review_task_queue_read_model_route_disabled",
      enabled: config.reviewTaskQueueReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const queue = await input.readReviewTaskQueue({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        queue,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "review_task_queue_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "review_task_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
