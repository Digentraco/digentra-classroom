import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiMediaLifecycleAction = "delete" | "quarantine";

export type WorkerAiMediaWriteRoutesConfig = {
  aiMediaAssetLifecycleWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiMediaWriteRoutesContext<Config extends WorkerAiMediaWriteRoutesConfig> = {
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

export type WorkerAiMediaWriteRoutesApp<Config extends WorkerAiMediaWriteRoutesConfig> = {
  delete(
    path: string,
    handler: (c: WorkerAiMediaWriteRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
  post(
    path: string,
    handler: (c: WorkerAiMediaWriteRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiMediaWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiMediaWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiMediaWriteInput<
  Config extends WorkerAiMediaWriteRoutesConfig,
  Dependencies extends WorkerAiMediaWriteRoutesDependencies
> = {
  action: WorkerAiMediaLifecycleAction;
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  lifecycle: unknown;
  mediaAssetId: string;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiMediaWriteRoutesOptions<
  Config extends WorkerAiMediaWriteRoutesConfig,
  Dependencies extends WorkerAiMediaWriteRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiMediaWriteAuthorizationError | undefined;
  lifecycleFromRequest(request: Request): Promise<unknown>;
  mutateAiMediaAssetLifecycle(input: AiMediaWriteInput<Config, Dependencies>): Promise<unknown>;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiMediaWriteRoute<Config extends WorkerAiMediaWriteRoutesConfig>(input: {
  c: WorkerAiMediaWriteRoutesContext<Config>;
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
  c: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig>,
  error: WorkerAiMediaWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiMediaWriteRoutes<
  Config extends WorkerAiMediaWriteRoutesConfig,
  Dependencies extends WorkerAiMediaWriteRoutesDependencies
>(
  app: WorkerAiMediaWriteRoutesApp<Config>,
  input: WorkerAiMediaWriteRoutesOptions<Config, Dependencies>
): void {
  async function handleAiMediaAssetLifecycle(
    c: WorkerAiMediaWriteRoutesContext<Config>,
    action: WorkerAiMediaLifecycleAction
  ): Promise<Response> {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiMediaWriteRoute({
      c,
      disabledError: "worker_ai_media_asset_lifecycle_write_model_route_disabled",
      enabled: config.aiMediaAssetLifecycleWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return await guardResult;
    }

    try {
      const mediaAsset = await input.mutateAiMediaAssetLifecycle({
        action,
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        lifecycle: await input.lifecycleFromRequest(c.req.raw),
        mediaAssetId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        mediaAsset,
        success: true
      }) as Response;
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError) as Response;
      }

      console.error(
        JSON.stringify({
          error: "ai_media_asset_lifecycle_write_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_asset_lifecycle_unavailable",
          requestId,
          success: false
        },
        503
      ) as Response;
    }
  }

  app.post("/api/enterprise/ai/media-assets/:id/quarantine", async (c) =>
    handleAiMediaAssetLifecycle(c, "quarantine")
  );

  app.delete("/api/enterprise/ai/media-assets/:id", async (c) =>
    handleAiMediaAssetLifecycle(c, "delete")
  );
}
