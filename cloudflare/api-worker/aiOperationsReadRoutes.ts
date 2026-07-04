import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiOperationsReadRoutesConfig = {
  aiOperationsEvidenceReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiOperationsReadRoutesContext<
  Config extends WorkerAiOperationsReadRoutesConfig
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

export type WorkerAiOperationsReadRoutesApp<Config extends WorkerAiOperationsReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAiOperationsReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiOperationsReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiOperationsReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiOperationsReadInput<
  Config extends WorkerAiOperationsReadRoutesConfig,
  Dependencies extends WorkerAiOperationsReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  filters: unknown;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiOperationsReadRoutesOptions<
  Config extends WorkerAiOperationsReadRoutesConfig,
  Dependencies extends WorkerAiOperationsReadRoutesDependencies
> = {
  dependencies: Dependencies;
  filtersFromRequest(request: Request): unknown;
  isAuthorizationError(error: unknown): WorkerAiOperationsReadAuthorizationError | undefined;
  now(): Date;
  readAiOperationsEvidence(input: AiOperationsReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiOperationsReadRoute<Config extends WorkerAiOperationsReadRoutesConfig>(input: {
  c: WorkerAiOperationsReadRoutesContext<Config>;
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
  c: WorkerAiOperationsReadRoutesContext<WorkerAiOperationsReadRoutesConfig>,
  error: WorkerAiOperationsReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiOperationsReadRoutes<
  Config extends WorkerAiOperationsReadRoutesConfig,
  Dependencies extends WorkerAiOperationsReadRoutesDependencies
>(
  app: WorkerAiOperationsReadRoutesApp<Config>,
  input: WorkerAiOperationsReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/ai/operations-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiOperationsReadRoute({
      c,
      disabledError: "worker_ai_operations_evidence_read_model_route_disabled",
      enabled: config.aiOperationsEvidenceReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const result = await input.readAiOperationsEvidence({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        filters: input.filtersFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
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
          error: "ai_operations_evidence_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_operations_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
