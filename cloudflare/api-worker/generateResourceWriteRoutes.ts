import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerGenerateResourceWriteRoutesConfig = {
  generateResourceTextModel: string;
  generateResourceTextProvider: "google" | "openai";
  generateResourceWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerGenerateResourceWriteRoutesContext<
  Config extends WorkerGenerateResourceWriteRoutesConfig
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
  header(name: string, value: string): void;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerGenerateResourceWriteRoutesApp<
  Config extends WorkerGenerateResourceWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerGenerateResourceWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerGenerateResourceWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerGenerateResourceWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
  generateResourceText?: unknown;
};

export type WorkerGenerateResourceWriteResult = {
  replayed: boolean;
  responseBody: Record<string, unknown>;
  responseStatus: number;
};

type GenerateResourceWriteInput<
  Config extends WorkerGenerateResourceWriteRoutesConfig,
  Dependencies extends WorkerGenerateResourceWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  generateResourceText: Dependencies["generateResourceText"];
  modelId: string;
  now: Date;
  providerKey: Config["generateResourceTextProvider"];
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerGenerateResourceWriteRoutesOptions<
  Config extends WorkerGenerateResourceWriteRoutesConfig,
  Dependencies extends WorkerGenerateResourceWriteRoutesDependencies,
  RequestBody,
  Result extends WorkerGenerateResourceWriteResult
> = {
  dependencies: Dependencies;
  generateResource(input: GenerateResourceWriteInput<Config, Dependencies, RequestBody>): Promise<Result>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerGenerateResourceWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerGenerateResourceWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardGenerateResourceWriteRoute<
  Config extends WorkerGenerateResourceWriteRoutesConfig
>(
  c: WorkerGenerateResourceWriteRoutesContext<Config>
): WorkerGenerateResourceWriteGuardResult {
  const config = c.get("config");

  if (!config.generateResourceWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_generate_resource_write_model_route_disabled",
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
  c: WorkerGenerateResourceWriteRoutesContext<WorkerGenerateResourceWriteRoutesConfig>,
  error: WorkerGenerateResourceWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerGenerateResourceWriteRoutes<
  Config extends WorkerGenerateResourceWriteRoutesConfig,
  Dependencies extends WorkerGenerateResourceWriteRoutesDependencies,
  RequestBody,
  Result extends WorkerGenerateResourceWriteResult
>(
  app: WorkerGenerateResourceWriteRoutesApp<Config>,
  input: WorkerGenerateResourceWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result
  >
): void {
  app.post("/api/generate-resource", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardGenerateResourceWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.generateResource({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generateResourceText: input.dependencies.generateResourceText,
        modelId: config.generateResourceTextModel,
        now: input.now(),
        providerKey: config.generateResourceTextProvider,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      if (result.replayed) {
        c.header("X-Digentra-Idempotency-Replayed", "true");
      }

      return c.json(result.responseBody, result.responseStatus);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "generate_resource_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "generate_resource_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
