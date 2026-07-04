import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOutboxReadRoutesConfig = {
  aiOutboxEventsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOutboxReadRoutesContext<Config extends WorkerAiOutboxReadRoutesConfig> = {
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

export type WorkerAiOutboxReadRoutesApp<Config extends WorkerAiOutboxReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAiOutboxReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOutboxReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiOutboxReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiOutboxReadInput<
  Config extends WorkerAiOutboxReadRoutesConfig,
  Dependencies extends WorkerAiOutboxReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  filters: unknown;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiOutboxReadRoutesOptions<
  Config extends WorkerAiOutboxReadRoutesConfig,
  Dependencies extends WorkerAiOutboxReadRoutesDependencies
> = {
  dependencies: Dependencies;
  filtersFromRequest(request: Request): unknown;
  isAuthorizationError(error: unknown): WorkerAiOutboxReadAuthorizationError | undefined;
  now(): Date;
  readAiOutboxEvents(input: AiOutboxReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiOutboxReadRoute<Config extends WorkerAiOutboxReadRoutesConfig>(input: {
  c: WorkerAiOutboxReadRoutesContext<Config>;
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
  c: WorkerAiOutboxReadRoutesContext<WorkerAiOutboxReadRoutesConfig>,
  error: WorkerAiOutboxReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOutboxReadRoutes<
  Config extends WorkerAiOutboxReadRoutesConfig,
  Dependencies extends WorkerAiOutboxReadRoutesDependencies
>(
  app: WorkerAiOutboxReadRoutesApp<Config>,
  input: WorkerAiOutboxReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/ai/outbox-events", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOutboxReadRoute({
      c,
      disabledError: "worker_ai_outbox_events_read_model_route_disabled",
      enabled: config.aiOutboxEventsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const outboxEvents = await input.readAiOutboxEvents({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        filters: input.filtersFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        outboxEvents,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_events_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_events_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
