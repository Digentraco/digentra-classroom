import type {
  AiOutboxDispatchQueueMessage,
  QueueBindingLike
} from "./aiOutboxQueue";
import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOutboxClaimWriteRoutesConfig = {
  aiOutboxClaimQueueEnqueueEnabled: boolean;
  aiOutboxClaimWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOutboxClaimWriteRoutesContext<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig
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

export type WorkerAiOutboxClaimWriteRoutesApp<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAiOutboxClaimWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOutboxClaimWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAiOutboxClaimWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type WorkerAiOutboxClaimWriteQueueEvent = {
  attempts: number;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  tenantId: string;
};

type AiOutboxClaimWriteInput<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxClaimWriteRoutesDependencies,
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

export type WorkerAiOutboxClaimWriteRoutesOptions<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxClaimWriteRoutesDependencies,
  Claim,
  OutboxEvent extends WorkerAiOutboxClaimWriteQueueEvent
> = {
  claimOutboxEvents(
    input: AiOutboxClaimWriteInput<Config, Dependencies, Claim>
  ): Promise<OutboxEvent[]>;
  dependencies: Dependencies;
  enqueueDispatchQueueMessages(input: {
    outboxEvents: OutboxEvent[];
    queue: QueueBindingLike<AiOutboxDispatchQueueMessage>;
  }): Promise<number>;
  inputFromRequest(request: Request): Promise<Claim>;
  isAuthorizationError(
    error: unknown
  ): WorkerAiOutboxClaimWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAiOutboxClaimGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      queue?: QueueBindingLike<AiOutboxDispatchQueueMessage>;
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAiOutboxClaimWriteRoute<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig
>(
  c: WorkerAiOutboxClaimWriteRoutesContext<Config>
): WorkerAiOutboxClaimGuardResult {
  const config = c.get("config");

  if (!config.aiOutboxClaimWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_claim_write_model_route_disabled",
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

  const queue = config.aiOutboxClaimQueueEnqueueEnabled
    ? c.env.AI_OUTBOX_DISPATCH_QUEUE
    : undefined;

  if (config.aiOutboxClaimQueueEnqueueEnabled && !queue) {
    return {
      response: c.json(
        {
          error: "worker_ai_outbox_claim_queue_enqueue_binding_required",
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
    queue,
    status: "allowed",
    tenantExternalKey
  };
}

function authorizationErrorResponse(
  c: WorkerAiOutboxClaimWriteRoutesContext<WorkerAiOutboxClaimWriteRoutesConfig>,
  error: WorkerAiOutboxClaimWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOutboxClaimWriteRoutes<
  Config extends WorkerAiOutboxClaimWriteRoutesConfig,
  Dependencies extends WorkerAiOutboxClaimWriteRoutesDependencies,
  Claim,
  OutboxEvent extends WorkerAiOutboxClaimWriteQueueEvent
>(
  app: WorkerAiOutboxClaimWriteRoutesApp<Config>,
  input: WorkerAiOutboxClaimWriteRoutesOptions<Config, Dependencies, Claim, OutboxEvent>
): void {
  app.post("/api/enterprise/ai/outbox-events/claim", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOutboxClaimWriteRoute(c);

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
          error: "ai_outbox_claim_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_outbox_claim_unavailable",
          requestId,
          success: false
        },
        503
      );
    }

    let queuedDispatchMessages: number | undefined;

    if (guardResult.queue) {
      try {
        queuedDispatchMessages = await input.enqueueDispatchQueueMessages({
          outboxEvents,
          queue: guardResult.queue
        });
      } catch (error) {
        console.error(
          JSON.stringify({
            error: "ai_outbox_claim_queue_enqueue_failed",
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
    }

    return c.json(
      {
        outboxEvents,
        ...(queuedDispatchMessages !== undefined ? { queuedDispatchMessages } : {}),
        success: true
      },
      202
    );
  });
}
