import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";
import type { WorkerAppRateLimitConfig } from "./appRateLimit";

export type WorkerFalWebhookWriteRoutesConfig = WorkerAppRateLimitConfig & {
  aiFalWebhookWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerFalWebhookWriteRoutesContext<
  Config extends WorkerFalWebhookWriteRoutesConfig
> = {
  env: {
    FAL_WEBHOOK_SECRET?: string;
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

export type WorkerFalWebhookWriteRoutesApp<
  Config extends WorkerFalWebhookWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerFalWebhookWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerFalWebhookWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerFalWebhookWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RequiredSignedWebhookHeaderInput = {
  headerName: string;
  invalidErrorCode: string;
  pattern: RegExp;
  request: Request;
  requiredErrorCode: string;
};

type ProcessFalWebhookInput<
  Dependencies extends WorkerFalWebhookWriteRoutesDependencies,
  Payload
> = {
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  headers: Record<string, string | undefined>;
  payload: Payload;
  rateLimitConfig: WorkerAppRateLimitConfig;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerFalWebhookWriteRoutesOptions<
  Dependencies extends WorkerFalWebhookWriteRoutesDependencies,
  Payload,
  Result
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerFalWebhookWriteAuthorizationError | undefined;
  payloadFromRequest(request: Request): Promise<Payload>;
  processWebhook(input: ProcessFalWebhookInput<Dependencies, Payload>): Promise<Result>;
  requiredSignedWebhookHeader(input: RequiredSignedWebhookHeaderInput): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  signatureHeaderPattern: RegExp;
  timestampHeaderPattern: RegExp;
  verifyWebhookSignature(input: {
    payload: Payload;
    secret?: string;
    signature: string;
    timestamp: string;
  }): Promise<void>;
};

type WorkerFalWebhookGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardFalWebhookWriteRoute<Config extends WorkerFalWebhookWriteRoutesConfig>(
  c: WorkerFalWebhookWriteRoutesContext<Config>
): WorkerFalWebhookGuardResult {
  const config = c.get("config");

  if (!config.aiFalWebhookWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_fal_webhook_write_model_route_disabled",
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
  c: WorkerFalWebhookWriteRoutesContext<WorkerFalWebhookWriteRoutesConfig>,
  error: WorkerFalWebhookWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerFalWebhookWriteRoutes<
  Config extends WorkerFalWebhookWriteRoutesConfig,
  Dependencies extends WorkerFalWebhookWriteRoutesDependencies,
  Payload,
  Result
>(
  app: WorkerFalWebhookWriteRoutesApp<Config>,
  input: WorkerFalWebhookWriteRoutesOptions<Dependencies, Payload, Result>
): void {
  app.post("/api/enterprise/ai/webhooks/fal", async (c) => {
    const requestId = c.get("requestId");
    const guardResult = guardFalWebhookWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const timestamp = input.requiredSignedWebhookHeader({
        headerName: "X-Digentra-Ai-Timestamp",
        invalidErrorCode: "invalid_ai_provider_webhook_timestamp_header",
        pattern: input.timestampHeaderPattern,
        request: c.req.raw,
        requiredErrorCode: "ai_provider_webhook_timestamp_required"
      });
      const signature = input.requiredSignedWebhookHeader({
        headerName: "X-Digentra-Ai-Signature",
        invalidErrorCode: "invalid_ai_provider_webhook_signature_header",
        pattern: input.signatureHeaderPattern,
        request: c.req.raw,
        requiredErrorCode: "ai_provider_webhook_signature_required"
      });
      const payload = await input.payloadFromRequest(c.req.raw);

      await input.verifyWebhookSignature({
        payload,
        secret: c.env.FAL_WEBHOOK_SECRET,
        signature,
        timestamp
      });

      const result = await input.processWebhook({
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        headers: {
          "content-type": c.req.raw.headers.get("Content-Type") ?? undefined,
          "user-agent": c.req.raw.headers.get("User-Agent") ?? undefined,
          "x-digentra-ai-signature": signature ? "present" : "missing",
          "x-digentra-ai-timestamp": timestamp,
          "x-fal-event-id": c.req.raw.headers.get("X-Fal-Event-Id") ?? undefined,
          "x-fal-request-id": c.req.raw.headers.get("X-Fal-Request-Id") ?? undefined,
          "x-request-id": c.req.raw.headers.get("X-Request-Id") ?? undefined
        },
        payload,
        rateLimitConfig: c.get("config"),
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          result,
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
          error: "ai_fal_webhook_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_fal_webhook_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
