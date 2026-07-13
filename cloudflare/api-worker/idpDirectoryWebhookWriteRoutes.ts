import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";
import type { WorkerAppRateLimitConfig } from "./appRateLimit";

export type WorkerIdpDirectoryWebhookWriteRoutesConfig = WorkerAppRateLimitConfig & {
  idpDirectoryWebhookWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectoryWebhookWriteRoutesContext<
  Config extends WorkerIdpDirectoryWebhookWriteRoutesConfig
> = {
  env: {
    ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY?: string;
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    param(key: "jobId"): string;
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerIdpDirectoryWebhookWriteRoutesApp<
  Config extends WorkerIdpDirectoryWebhookWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectoryWebhookWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectoryWebhookWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectoryWebhookWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectoryWebhookWriteInput<
  Dependencies extends WorkerIdpDirectoryWebhookWriteRoutesDependencies,
  RequestBody
> = {
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  rateLimitConfig: WorkerAppRateLimitConfig;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
  webhookSecretEncryptionKey?: string;
};

type IdpDirectoryWebhookResult<Event, Job, SyncRun extends { status: string }> = {
  event: Event;
  job: Job;
  replayed: boolean;
  syncRun: SyncRun;
};

export type WorkerIdpDirectoryWebhookWriteRoutesOptions<
  Dependencies extends WorkerIdpDirectoryWebhookWriteRoutesDependencies,
  RequestBody,
  Result extends IdpDirectoryWebhookResult<unknown, unknown, { status: string }>
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request, jobIdParam: string): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerIdpDirectoryWebhookWriteAuthorizationError | undefined;
  now(): Date;
  runIdpDirectoryWebhook(
    input: IdpDirectoryWebhookWriteInput<Dependencies, RequestBody>
  ): Promise<Result>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerIdpDirectoryWebhookGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectoryWebhookWriteRoute<
  Config extends WorkerIdpDirectoryWebhookWriteRoutesConfig
>(
  c: WorkerIdpDirectoryWebhookWriteRoutesContext<Config>
): WorkerIdpDirectoryWebhookGuardResult {
  const config = c.get("config");

  if (!config.idpDirectoryWebhookWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_webhook_write_model_route_disabled",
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
  c: WorkerIdpDirectoryWebhookWriteRoutesContext<
    WorkerIdpDirectoryWebhookWriteRoutesConfig
  >,
  error: WorkerIdpDirectoryWebhookWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectoryWebhookWriteRoutes<
  Config extends WorkerIdpDirectoryWebhookWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryWebhookWriteRoutesDependencies,
  RequestBody,
  Result extends IdpDirectoryWebhookResult<unknown, unknown, { status: string }>
>(
  app: WorkerIdpDirectoryWebhookWriteRoutesApp<Config>,
  input: WorkerIdpDirectoryWebhookWriteRoutesOptions<Dependencies, RequestBody, Result>
): void {
  app.post("/api/enterprise/security/idp-directory-sync/webhook/:jobId", async (c) => {
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectoryWebhookWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw, c.req.param("jobId"));
      const result = await input.runIdpDirectoryWebhook({
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        rateLimitConfig: c.get("config"),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey,
        webhookSecretEncryptionKey: c.env.ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY
      });

      return c.json(
        {
          event: result.event,
          job: result.job,
          replayed: result.replayed,
          success: true,
          syncRun: result.syncRun
        },
        result.replayed ? 200 : result.syncRun.status === "completed" ? 202 : 200
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_webhook_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_webhook_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
