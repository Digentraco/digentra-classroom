import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOutboxRetryWriteRoutesConfig = {
  aiOutboxRetryWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOutboxRetryWriteRoutesContext<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig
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

export type WorkerAiOutboxRetryWriteRoutesApp<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAiOutboxRetryWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOutboxRetryWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAiOutboxRetryWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiOutboxRetryWriteInput<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxRetryWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  eventId: string;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiOutboxRetryWriteRoutesOptions<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxRetryWriteRoutesDependencies,
  OutboxEvent
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiOutboxRetryWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  retryOutboxEvent(input: AiOutboxRetryWriteInput<Config, Dependencies>): Promise<OutboxEvent>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAiOutboxRetryGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAiOutboxRetryWriteRoute<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig
>(
  c: WorkerAiOutboxRetryWriteRoutesContext<Config>
): WorkerAiOutboxRetryGuardResult {
  const config = c.get("config");

  if (!config.aiOutboxRetryWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_retry_write_model_route_disabled",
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
  c: WorkerAiOutboxRetryWriteRoutesContext<WorkerAiOutboxRetryWriteRoutesConfig>,
  error: WorkerAiOutboxRetryWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOutboxRetryWriteRoutes<
  Config extends WorkerAiOutboxRetryWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxRetryWriteRoutesDependencies,
  OutboxEvent
>(
  app: WorkerAiOutboxRetryWriteRoutesApp<Config>,
  input: WorkerAiOutboxRetryWriteRoutesOptions<Config, Dependencies, OutboxEvent>
): void {
  app.post("/api/enterprise/ai/outbox-events/:id/retry", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOutboxRetryWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const outboxEvent = await input.retryOutboxEvent({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        eventId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        outboxEvent,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_retry_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_retry_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
