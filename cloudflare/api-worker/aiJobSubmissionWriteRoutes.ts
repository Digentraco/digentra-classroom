import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAiJobSubmissionWriteRoutesConfig = {
  aiJobSubmissionWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAiJobSubmissionWriteRoutesContext<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig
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

export type WorkerAiJobSubmissionWriteRoutesApp<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAiJobSubmissionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAiJobSubmissionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAiJobSubmissionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AiJobSubmissionWriteInput<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAiJobSubmissionWriteRoutesDependencies,
  JobInput
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  jobInput: JobInput;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

type AiJobSubmissionWriteResult = {
  replayed: boolean;
  responseBody: unknown;
  responseStatus: number;
};

export type WorkerAiJobSubmissionWriteRoutesOptions<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAiJobSubmissionWriteRoutesDependencies,
  JobInput,
  Result extends AiJobSubmissionWriteResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<JobInput>;
  isAuthorizationError(error: unknown): WorkerAiJobSubmissionWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  submitAiGenerationJob(
    input: AiJobSubmissionWriteInput<Config, Dependencies, JobInput>
  ): Promise<Result>;
};

type WorkerAiJobSubmissionGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAiJobSubmissionWriteRoute<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig
>(
  c: WorkerAiJobSubmissionWriteRoutesContext<Config>
): WorkerAiJobSubmissionGuardResult {
  const config = c.get("config");

  if (!config.aiJobSubmissionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_ai_job_submission_write_model_route_disabled",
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
  c: WorkerAiJobSubmissionWriteRoutesContext<
    WorkerAiJobSubmissionWriteRoutesConfig
  >,
  error: WorkerAiJobSubmissionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAiJobSubmissionWriteRoutes<
  Config extends WorkerAiJobSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAiJobSubmissionWriteRoutesDependencies,
  JobInput,
  Result extends AiJobSubmissionWriteResult
>(
  app: WorkerAiJobSubmissionWriteRoutesApp<Config>,
  input: WorkerAiJobSubmissionWriteRoutesOptions<
    Config,
    Dependencies,
    JobInput,
    Result
  >
): void {
  app.post("/api/enterprise/ai/jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAiJobSubmissionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const jobInput = await input.inputFromRequest(c.req.raw);
      const result = await input.submitAiGenerationJob({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        jobInput,
        now: input.now(),
        request: c.req.raw,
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
          error: "ai_job_submission_write_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "ai_job_submission_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
