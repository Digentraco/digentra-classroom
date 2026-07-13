import { hyperdriveConfigured } from "./requestPrimitives";
import type { WorkerAppRateLimitConfig } from "./appRateLimit";

export type WorkerClerkWebhookWriteRoutesConfig = WorkerAppRateLimitConfig & {
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerClerkWebhookWriteRoutesContext<
  Config extends WorkerClerkWebhookWriteRoutesConfig
> = {
  env: {
    CLERK_WEBHOOK_SECRET?: string;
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

export type WorkerClerkWebhookWriteRoutesApp<
  Config extends WorkerClerkWebhookWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerClerkWebhookWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerClerkWebhookWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerClerkWebhookWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RequiredSignedWebhookHeaderInput = {
  headerName: string;
  invalidErrorCode: string;
  pattern: RegExp;
  request: Request;
  requiredErrorCode: string;
};

type ClerkWebhookPayload<Event> = {
  event: Event;
  rawBody: string;
};

type ProcessClerkWebhookInput<
  Dependencies extends WorkerClerkWebhookWriteRoutesDependencies,
  Event
> = {
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  event: Event;
  headers: Headers;
  rawBody: string;
  rateLimitConfig: WorkerAppRateLimitConfig;
  request: Request;
  svixId: string;
  tenantExternalKey: string;
};

export type WorkerClerkWebhookWriteRoutesOptions<
  Dependencies extends WorkerClerkWebhookWriteRoutesDependencies,
  Payload extends ClerkWebhookPayload<Payload["event"]>,
  Result
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerClerkWebhookWriteAuthorizationError | undefined;
  payloadFromRequest(request: Request): Promise<Payload>;
  processWebhook(
    input: ProcessClerkWebhookInput<Dependencies, Payload["event"]>
  ): Promise<Result>;
  requiredSignedWebhookHeader(input: RequiredSignedWebhookHeaderInput): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  svixIdPattern: RegExp;
  svixSignaturePattern: RegExp;
  svixTimestampPattern: RegExp;
  tenantExternalKeyFromEvent(event: Payload["event"]): string | undefined;
  verifyWebhookSignature(input: {
    rawBody: string;
    secret?: string;
    svixId: string;
    svixSignature: string;
    svixTimestamp: string;
  }): Promise<void>;
};

type WorkerClerkWebhookGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
    };

function guardClerkWebhookWriteRoute<
  Config extends WorkerClerkWebhookWriteRoutesConfig
>(
  c: WorkerClerkWebhookWriteRoutesContext<Config>
): WorkerClerkWebhookGuardResult {
  const config = c.get("config");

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

  return {
    status: "allowed"
  };
}

function authorizationErrorResponse(
  c: WorkerClerkWebhookWriteRoutesContext<WorkerClerkWebhookWriteRoutesConfig>,
  error: WorkerClerkWebhookWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerClerkWebhookWriteRoutes<
  Config extends WorkerClerkWebhookWriteRoutesConfig,
  Dependencies extends WorkerClerkWebhookWriteRoutesDependencies,
  Payload extends ClerkWebhookPayload<Payload["event"]>,
  Result
>(
  app: WorkerClerkWebhookWriteRoutesApp<Config>,
  input: WorkerClerkWebhookWriteRoutesOptions<Dependencies, Payload, Result>
): void {
  app.post("/api/enterprise/clerk/webhook", async (c) => {
    const requestId = c.get("requestId");
    const guardResult = guardClerkWebhookWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const svixId = input.requiredSignedWebhookHeader({
        headerName: "svix-id",
        invalidErrorCode: "clerk_webhook_svix_id_invalid",
        pattern: input.svixIdPattern,
        request: c.req.raw,
        requiredErrorCode: "clerk_webhook_svix_id_required"
      });
      const svixTimestamp = input.requiredSignedWebhookHeader({
        headerName: "svix-timestamp",
        invalidErrorCode: "clerk_webhook_timestamp_invalid",
        pattern: input.svixTimestampPattern,
        request: c.req.raw,
        requiredErrorCode: "clerk_webhook_timestamp_required"
      });
      const svixSignature = input.requiredSignedWebhookHeader({
        headerName: "svix-signature",
        invalidErrorCode: "clerk_webhook_signature_invalid",
        pattern: input.svixSignaturePattern,
        request: c.req.raw,
        requiredErrorCode: "clerk_webhook_signature_required"
      });
      const payload = await input.payloadFromRequest(c.req.raw);

      await input.verifyWebhookSignature({
        rawBody: payload.rawBody,
        secret: c.env.CLERK_WEBHOOK_SECRET,
        svixId,
        svixSignature,
        svixTimestamp
      });

      const tenantExternalKey = input.tenantExternalKeyFromEvent(payload.event);

      if (!tenantExternalKey) {
        return c.json(
          {
            result: {
              ignored: true,
              reason: "clerk_webhook_tenant_metadata_missing"
            },
            success: true
          },
          202
        );
      }

      const result = await input.processWebhook({
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        event: payload.event,
        headers: c.req.raw.headers,
        rawBody: payload.rawBody,
        rateLimitConfig: c.get("config"),
        request: c.req.raw,
        svixId,
        tenantExternalKey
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
          error: "clerk_webhook_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "clerk_webhook_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
