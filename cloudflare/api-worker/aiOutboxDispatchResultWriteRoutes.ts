import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOutboxDispatchResultWriteRoutesConfig = {
  aiOutboxDispatchResultWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOutboxDispatchResultWriteRoutesContext<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig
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

export type WorkerAiOutboxDispatchResultWriteRoutesApp<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAiOutboxDispatchResultWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOutboxDispatchResultWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAiOutboxDispatchResultWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiOutboxDispatchResultWriteInput<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchResultWriteRoutesDependencies,
  DispatchResult
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  eventId: string;
  now: Date;
  request: Request;
  result: DispatchResult;
  tenantExternalKey: string;
};

export type WorkerAiOutboxDispatchResultWriteRoutesOptions<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchResultWriteRoutesDependencies,
  DispatchResult,
  OutboxEvent
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<DispatchResult>;
  isAuthorizationError(
    error: unknown
  ): WorkerAiOutboxDispatchResultWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  recordDispatchResult(
    input: AiOutboxDispatchResultWriteInput<Config, Dependencies, DispatchResult>
  ): Promise<OutboxEvent>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAiOutboxDispatchResultGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAiOutboxDispatchResultWriteRoute<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig
>(
  c: WorkerAiOutboxDispatchResultWriteRoutesContext<Config>
): WorkerAiOutboxDispatchResultGuardResult {
  const config = c.get("config");

  if (!config.aiOutboxDispatchResultWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_dispatch_result_write_model_route_disabled",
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
  c: WorkerAiOutboxDispatchResultWriteRoutesContext<
    WorkerAiOutboxDispatchResultWriteRoutesConfig
  >,
  error: WorkerAiOutboxDispatchResultWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOutboxDispatchResultWriteRoutes<
  Config extends WorkerAiOutboxDispatchResultWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchResultWriteRoutesDependencies,
  DispatchResult,
  OutboxEvent
>(
  app: WorkerAiOutboxDispatchResultWriteRoutesApp<Config>,
  input: WorkerAiOutboxDispatchResultWriteRoutesOptions<
    Config,
    Dependencies,
    DispatchResult,
    OutboxEvent
  >
): void {
  app.post("/api/enterprise/ai/outbox-events/:id/dispatch-result", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOutboxDispatchResultWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const outboxEvent = await input.recordDispatchResult({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        eventId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        result: await input.inputFromRequest(c.req.raw),
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          outboxEvent,
          success: true
        },
        202
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_result_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_result_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
