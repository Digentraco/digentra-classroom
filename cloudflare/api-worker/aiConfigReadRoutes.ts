import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiConfigReadRoutesConfig = {
  aiBudgetReadModelEnabled: boolean;
  aiModelConfigsReadModelEnabled: boolean;
  aiProviderCredentialsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiConfigReadRoutesContext<
  Config extends WorkerAiConfigReadRoutesConfig
> = {
  env: {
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

export type WorkerAiConfigReadRoutesApp<Config extends WorkerAiConfigReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAiConfigReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiConfigReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiConfigReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiConfigReadInput<
  Config extends WorkerAiConfigReadRoutesConfig,
  Dependencies extends WorkerAiConfigReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiConfigReadRoutesOptions<
  Config extends WorkerAiConfigReadRoutesConfig,
  Dependencies extends WorkerAiConfigReadRoutesDependencies,
  ProviderKey,
  Modality
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiConfigReadAuthorizationError | undefined;
  modalityFromQuery(value: string | null): Modality | undefined;
  now(): Date;
  providerKeyFromQuery(value: string | null): ProviderKey | undefined;
  readAiBudget(input: AiConfigReadInput<Config, Dependencies>): Promise<unknown>;
  readAiModelConfigs(
    input: AiConfigReadInput<Config, Dependencies> & {
      modality: Modality | undefined;
      providerKey: ProviderKey | undefined;
    }
  ): Promise<unknown>;
  readAiProviderCredentials(input: AiConfigReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiConfigReadRoute<Config extends WorkerAiConfigReadRoutesConfig>(input: {
  c: WorkerAiConfigReadRoutesContext<Config>;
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
  c: WorkerAiConfigReadRoutesContext<WorkerAiConfigReadRoutesConfig>,
  error: WorkerAiConfigReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiConfigReadRoutes<
  Config extends WorkerAiConfigReadRoutesConfig,
  Dependencies extends WorkerAiConfigReadRoutesDependencies,
  ProviderKey,
  Modality
>(
  app: WorkerAiConfigReadRoutesApp<Config>,
  input: WorkerAiConfigReadRoutesOptions<Config, Dependencies, ProviderKey, Modality>
): void {
  app.get("/api/enterprise/ai/provider-credentials", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigReadRoute({
      c,
      disabledError: "worker_ai_provider_credentials_read_model_route_disabled",
      enabled: config.aiProviderCredentialsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const providerCredentials = await input.readAiProviderCredentials({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        providerCredentials,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_credentials_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_credentials_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/budget", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigReadRoute({
      c,
      disabledError: "worker_ai_budget_read_model_route_disabled",
      enabled: config.aiBudgetReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const budget = await input.readAiBudget({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        budget,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_budget_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_budget_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/model-configs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiConfigReadRoute({
      c,
      disabledError: "worker_ai_model_configs_read_model_route_disabled",
      enabled: config.aiModelConfigsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const modelConfigs = await input.readAiModelConfigs({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        modality: input.modalityFromQuery(query.get("modality")),
        now: input.now(),
        providerKey: input.providerKeyFromQuery(query.get("providerKey")),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        modelConfigs,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_model_configs_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_model_configs_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
