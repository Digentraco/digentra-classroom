import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiJobsReadRoutesConfig = {
  aiJobsReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiJobsReadRoutesContext<Config extends WorkerAiJobsReadRoutesConfig> = {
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

export type WorkerAiJobsReadRoutesApp<Config extends WorkerAiJobsReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAiJobsReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiJobsReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAiJobsReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiJobsReadInput<
  Config extends WorkerAiJobsReadRoutesConfig,
  Dependencies extends WorkerAiJobsReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAiJobsReadRoutesOptions<
  Config extends WorkerAiJobsReadRoutesConfig,
  Dependencies extends WorkerAiJobsReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAiJobsReadAuthorizationError | undefined;
  jobsLimitFromRequest(request: Request): number;
  now(): Date;
  pathParam(value: string | undefined): string;
  readAiGenerationJob(
    input: AiJobsReadInput<Config, Dependencies> & {
      jobId: string;
    }
  ): Promise<unknown>;
  readAiGenerationJobs(
    input: AiJobsReadInput<Config, Dependencies> & {
      limit: number;
    }
  ): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardAiJobsReadRoute<Config extends WorkerAiJobsReadRoutesConfig>(input: {
  c: WorkerAiJobsReadRoutesContext<Config>;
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
  c: WorkerAiJobsReadRoutesContext<WorkerAiJobsReadRoutesConfig>,
  error: WorkerAiJobsReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiJobsReadRoutes<
  Config extends WorkerAiJobsReadRoutesConfig,
  Dependencies extends WorkerAiJobsReadRoutesDependencies
>(
  app: WorkerAiJobsReadRoutesApp<Config>,
  input: WorkerAiJobsReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/ai/jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiJobsReadRoute({
      c,
      disabledError: "worker_ai_jobs_read_model_route_disabled",
      enabled: config.aiJobsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const jobs = await input.readAiGenerationJobs({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        limit: input.jobsLimitFromRequest(c.req.raw),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        jobs,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_jobs_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_jobs_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/ai/jobs/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiJobsReadRoute({
      c,
      disabledError: "worker_ai_jobs_read_model_route_disabled",
      enabled: config.aiJobsReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const job = await input.readAiGenerationJob({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        jobId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        job,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "ai_job_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_job_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
