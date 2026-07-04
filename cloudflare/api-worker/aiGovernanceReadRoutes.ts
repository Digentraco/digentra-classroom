import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiGovernanceReadRoutesConfig = {
  aiEvaluationRegressionsReadModelEnabled: boolean;
  aiPolicyDecisionsReadModelEnabled: boolean;
  aiProviderObservabilityReadModelEnabled: boolean;
  aiSafetyEvaluationsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiGovernanceReadRoutesContext<
  Config extends WorkerAiGovernanceReadRoutesConfig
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

export type WorkerAiGovernanceReadRoutesApp<
  Config extends WorkerAiGovernanceReadRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerAiGovernanceReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiGovernanceReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiGovernanceReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiGovernanceReadInput<
  Config extends WorkerAiGovernanceReadRoutesConfig,
  Dependencies extends WorkerAiGovernanceReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiGovernanceReadRoutesOptions<
  Config extends WorkerAiGovernanceReadRoutesConfig,
  Dependencies extends WorkerAiGovernanceReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiGovernanceReadAuthorizationError | undefined;
  now(): Date;
  policyDecisionsLimitFromQuery(query: URLSearchParams): number;
  readAiEvaluationRegressionReport(
    input: AiGovernanceReadInput<Config, Dependencies>
  ): Promise<unknown>;
  readAiPolicyDecisions(
    input: AiGovernanceReadInput<Config, Dependencies> & {
      limit: number;
    }
  ): Promise<unknown>;
  readAiProviderObservability(
    input: AiGovernanceReadInput<Config, Dependencies> & {
      windowHours: number;
    }
  ): Promise<unknown>;
  readAiSafetyEvaluationSummary(input: AiGovernanceReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  windowHoursFromQuery(query: URLSearchParams): number;
};

function guardAiGovernanceReadRoute<Config extends WorkerAiGovernanceReadRoutesConfig>(input: {
  c: WorkerAiGovernanceReadRoutesContext<Config>;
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
  c: WorkerAiGovernanceReadRoutesContext<WorkerAiGovernanceReadRoutesConfig>,
  error: WorkerAiGovernanceReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiGovernanceReadRoutes<
  Config extends WorkerAiGovernanceReadRoutesConfig,
  Dependencies extends WorkerAiGovernanceReadRoutesDependencies
>(
  app: WorkerAiGovernanceReadRoutesApp<Config>,
  input: WorkerAiGovernanceReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/ai/provider-observability", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiGovernanceReadRoute({
      c,
      disabledError: "worker_ai_provider_observability_read_model_route_disabled",
      enabled: config.aiProviderObservabilityReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const observability = await input.readAiProviderObservability({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult,
        windowHours: input.windowHoursFromQuery(query)
      });

      return c.json({
        observability,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_provider_observability_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_provider_observability_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/evaluation-regressions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiGovernanceReadRoute({
      c,
      disabledError: "worker_ai_evaluation_regressions_read_model_route_disabled",
      enabled: config.aiEvaluationRegressionsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const report = await input.readAiEvaluationRegressionReport({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        report,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_evaluation_regressions_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_evaluation_regressions_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/policy-decisions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiGovernanceReadRoute({
      c,
      disabledError: "worker_ai_policy_decisions_read_model_route_disabled",
      enabled: config.aiPolicyDecisionsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const query = new URL(c.req.raw.url).searchParams;
      const policyDecisions = await input.readAiPolicyDecisions({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        limit: input.policyDecisionsLimitFromQuery(query),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        policyDecisions,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_policy_decisions_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_policy_decisions_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai-safety/evaluations", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiGovernanceReadRoute({
      c,
      disabledError: "worker_ai_safety_evaluations_read_model_route_disabled",
      enabled: config.aiSafetyEvaluationsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readAiSafetyEvaluationSummary({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_safety_evaluations_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_safety_evaluations_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
