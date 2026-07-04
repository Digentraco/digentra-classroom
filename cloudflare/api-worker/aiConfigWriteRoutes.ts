import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiConfigWriteRoutesConfig = {
  aiModelConfigsRollbackWriteModelEnabled: boolean;
  aiModelConfigsWriteModelEnabled: boolean;
  aiProviderCredentialsWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiConfigWriteRoutesContext<Config extends WorkerAiConfigWriteRoutesConfig> = {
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

export type WorkerAiConfigWriteRoutesApp<Config extends WorkerAiConfigWriteRoutesConfig> = {
  post(
    path: string,
    handler: (c: WorkerAiConfigWriteRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
  put(
    path: string,
    handler: (c: WorkerAiConfigWriteRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiConfigWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiConfigWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiConfigWriteInput<
  Config extends WorkerAiConfigWriteRoutesConfig,
  Dependencies extends WorkerAiConfigWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiConfigWriteRoutesOptions<
  Config extends WorkerAiConfigWriteRoutesConfig,
  Dependencies extends WorkerAiConfigWriteRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiConfigWriteAuthorizationError | undefined;
  modelConfigFromRequest(request: Request): Promise<unknown>;
  now(): Date;
  pathParam(value: string | undefined): string;
  providerCredentialFromRequest(request: Request): Promise<unknown>;
  rollbackFromRequest(request: Request): Promise<unknown>;
  rollbackAiModelConfigPolicy(
    input: AiConfigWriteInput<Config, Dependencies> & {
      modelConfigId: string;
      rollback: unknown;
    }
  ): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  upsertAiModelConfig(
    input: AiConfigWriteInput<Config, Dependencies> & {
      modelConfig: unknown;
    }
  ): Promise<unknown>;
  upsertAiProviderCredential(
    input: AiConfigWriteInput<Config, Dependencies> & {
      providerCredential: unknown;
    }
  ): Promise<unknown>;
};

function guardAiConfigWriteRoute<Config extends WorkerAiConfigWriteRoutesConfig>(input: {
  c: WorkerAiConfigWriteRoutesContext<Config>;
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
  c: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig>,
  error: WorkerAiConfigWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiConfigWriteRoutes<
  Config extends WorkerAiConfigWriteRoutesConfig,
  Dependencies extends WorkerAiConfigWriteRoutesDependencies
>(
  app: WorkerAiConfigWriteRoutesApp<Config>,
  input: WorkerAiConfigWriteRoutesOptions<Config, Dependencies>
): void {
  app.put("/api/enterprise/ai/provider-credentials", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigWriteRoute({
      c,
      disabledError: "worker_ai_provider_credentials_write_model_route_disabled",
      enabled: config.aiProviderCredentialsWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const providerCredential = await input.upsertAiProviderCredential({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        providerCredential: await input.providerCredentialFromRequest(c.req.raw),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        providerCredential,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_credentials_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_credentials_write_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.put("/api/enterprise/ai/model-configs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigWriteRoute({
      c,
      disabledError: "worker_ai_model_configs_write_model_route_disabled",
      enabled: config.aiModelConfigsWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const modelConfig = await input.upsertAiModelConfig({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        modelConfig: await input.modelConfigFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        modelConfig,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_model_configs_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_configs_write_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/ai/model-configs/:id/rollback", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigWriteRoute({
      c,
      disabledError: "worker_ai_model_config_policy_rollback_write_model_route_disabled",
      enabled: config.aiModelConfigsRollbackWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const result = await input.rollbackAiModelConfigPolicy({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        modelConfigId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        rollback: await input.rollbackFromRequest(c.req.raw),
        tenantExternalKey: guardResult
      });

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_model_config_policy_rollback_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_config_policy_rollback_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
