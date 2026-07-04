import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";
import type { WorkerMediaAssetForAccess } from "./mediaAssetAccess";

export type WorkerAiMediaReadRoutesConfig = {
  aiMediaAssetAccessReadModelEnabled: boolean;
  aiMediaAssetsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiMediaReadRoutesEnv = {
  HYPERDRIVE?: {
    connectionString?: string;
  };
  APP_ENV?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_LOCAL_BASE_URL?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_BUCKET?: string;
  ENTERPRISE_MEDIA_STORAGE_ENDPOINT?: string;
  ENTERPRISE_MEDIA_STORAGE_REGION?: string;
  ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY?: string;
};

export type WorkerAiMediaReadRoutesContext<Config extends WorkerAiMediaReadRoutesConfig> = {
  env: WorkerAiMediaReadRoutesEnv;
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerAiMediaReadRoutesApp<Config extends WorkerAiMediaReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAiMediaReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiMediaReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiMediaReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiMediaReadInput<
  Config extends WorkerAiMediaReadRoutesConfig,
  Dependencies extends WorkerAiMediaReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiMediaReadRoutesOptions<
  Config extends WorkerAiMediaReadRoutesConfig,
  Dependencies extends WorkerAiMediaReadRoutesDependencies
> = {
  createMediaStorageError(status: 409, code: string): Error;
  createSignedMediaAssetAccess(input: {
    asset: WorkerMediaAssetForAccess;
    createError(status: 409, code: string): Error;
    env: WorkerAiMediaReadRoutesEnv;
    expiresInSeconds?: number;
    now: Date;
  }): Promise<unknown>;
  dependencies: Dependencies;
  expiresFromRequest(request: Request): number | undefined;
  isAuthorizationError(error: unknown): WorkerAiMediaReadAuthorizationError | undefined;
  mediaAssetsLimitFromRequest(request: Request): number;
  now(): Date;
  pathParam(value: string | undefined): string;
  readAiMediaAssetForAccess(
    input: AiMediaReadInput<Config, Dependencies> & {
      mediaAssetId: string;
    }
  ): Promise<WorkerMediaAssetForAccess>;
  readAiMediaAssets(
    input: AiMediaReadInput<Config, Dependencies> & {
      limit: number;
    }
  ): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiMediaReadRoute<Config extends WorkerAiMediaReadRoutesConfig>(input: {
  c: WorkerAiMediaReadRoutesContext<Config>;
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
  c: WorkerAiMediaReadRoutesContext<WorkerAiMediaReadRoutesConfig>,
  error: WorkerAiMediaReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiMediaReadRoutes<
  Config extends WorkerAiMediaReadRoutesConfig,
  Dependencies extends WorkerAiMediaReadRoutesDependencies
>(
  app: WorkerAiMediaReadRoutesApp<Config>,
  input: WorkerAiMediaReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/ai/media-assets", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiMediaReadRoute({
      c,
      disabledError: "worker_ai_media_assets_read_model_route_disabled",
      enabled: config.aiMediaAssetsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const mediaAssets = await input.readAiMediaAssets({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        limit: input.mediaAssetsLimitFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        mediaAssets,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_media_assets_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_assets_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/media-assets/:id/access", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiMediaReadRoute({
      c,
      disabledError: "worker_ai_media_asset_access_read_model_route_disabled",
      enabled: config.aiMediaAssetAccessReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const mediaAssetId = input.pathParam(c.req.param("id"));
      const expiresInSeconds = input.expiresFromRequest(c.req.raw);
      const mediaAsset = await input.readAiMediaAssetForAccess({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        mediaAssetId,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });
      const access = await input.createSignedMediaAssetAccess({
        asset: mediaAsset,
        createError: input.createMediaStorageError,
        env: c.env,
        expiresInSeconds,
        now: input.now()
      });

      return c.json({
        access,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_media_asset_access_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_media_asset_access_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
