import type {
  AiOutboxDispatchQueueMessage,
  QueueBindingLike
} from "./aiOutboxQueue";
import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOutboxDispatchWriteRoutesConfig = {
  aiOutboxDispatchWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOutboxDispatchWriteRoutesContext<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig
> = {
  env: {
    AI_OUTBOX_DISPATCH_QUEUE?: QueueBindingLike<AiOutboxDispatchQueueMessage>;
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

export type WorkerAiOutboxDispatchWriteRoutesApp<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAiOutboxDispatchWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOutboxDispatchWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAiOutboxDispatchWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type WorkerAiOutboxDispatchWriteQueueEvent = {
  attempts: number;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  tenantId: string;
};

type AiOutboxDispatchWriteInput<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchWriteRoutesDependencies,
  Claim
> = {
  audience: string;
  claim: Claim;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiOutboxDispatchWriteRoutesOptions<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchWriteRoutesDependencies,
  Claim,
  OutboxEvent extends WorkerAiOutboxDispatchWriteQueueEvent
> = {
  claimOutboxEvents(
    input: AiOutboxDispatchWriteInput<Config, Dependencies, Claim>
  ): Promise<OutboxEvent[]>;
  dependencies: Dependencies;
  enqueueDispatchQueueMessages(input: {
    outboxEvents: OutboxEvent[];
    queue: QueueBindingLike<AiOutboxDispatchQueueMessage>;
  }): Promise<number>;
  inputFromRequest(request: Request): Promise<Claim>;
  isAuthorizationError(
    error: unknown
  ): WorkerAiOutboxDispatchWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAiOutboxDispatchGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      queue: QueueBindingLike<AiOutboxDispatchQueueMessage>;
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAiOutboxDispatchWriteRoute<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig
>(
  c: WorkerAiOutboxDispatchWriteRoutesContext<Config>
): WorkerAiOutboxDispatchGuardResult {
  const config = c.get("config");

  if (!config.aiOutboxDispatchWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_dispatch_write_model_route_disabled",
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

  if (!c.env.AI_OUTBOX_DISPATCH_QUEUE) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_dispatch_queue_binding_required",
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
    queue: c.env.AI_OUTBOX_DISPATCH_QUEUE,
    status: "allowed",
    tenantExternalKey
  };
}

function authorizationErrorResponse(
  c: WorkerAiOutboxDispatchWriteRoutesContext<WorkerAiOutboxDispatchWriteRoutesConfig>,
  error: WorkerAiOutboxDispatchWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOutboxDispatchWriteRoutes<
  Config extends WorkerAiOutboxDispatchWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxDispatchWriteRoutesDependencies,
  Claim,
  OutboxEvent extends WorkerAiOutboxDispatchWriteQueueEvent
>(
  app: WorkerAiOutboxDispatchWriteRoutesApp<Config>,
  input: WorkerAiOutboxDispatchWriteRoutesOptions<Config, Dependencies, Claim, OutboxEvent>
): void {
  app.post("/api/enterprise/ai/outbox-events/dispatch", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOutboxDispatchWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    let outboxEvents: OutboxEvent[];

    try {
      outboxEvents = await input.claimOutboxEvents({
        audience: config.sessionTokenAudience,
        claim: await input.inputFromRequest(c.req.raw),
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_unavailable",
          requestId,
          success: false
        },
        503
      );
    }

    try {
      const queuedDispatchMessages = await input.enqueueDispatchQueueMessages({
        outboxEvents,
        queue: guardResult.queue
      });

      return c.json(
        {
          result: {
            attempts: [],
            claimed: outboxEvents.length,
            failed: 0,
            queued: queuedDispatchMessages,
            retrying: 0,
            sent: 0
          },
          success: true
        },
        202
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          error: "ai_outbox_dispatch_queue_enqueue_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_dispatch_queue_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
