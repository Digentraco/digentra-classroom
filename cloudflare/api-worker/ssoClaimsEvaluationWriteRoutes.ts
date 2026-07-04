import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSsoClaimsEvaluationWriteRoutesConfig = {
  sessionTokenAudience: string;
  ssoClaimsEvaluationWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSsoClaimsEvaluationWriteRoutesContext<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig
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

export type WorkerSsoClaimsEvaluationWriteRoutesApp<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSsoClaimsEvaluationWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSsoClaimsEvaluationWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSsoClaimsEvaluationWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SsoClaimsEvaluationWriteInput<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimsEvaluationWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerSsoClaimsEvaluationWriteRoutesOptions<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimsEvaluationWriteRoutesDependencies,
  RequestBody,
  EvaluationResult
> = {
  dependencies: Dependencies;
  evaluateSsoClaims(
    input: SsoClaimsEvaluationWriteInput<Config, Dependencies, RequestBody>
  ): Promise<EvaluationResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerSsoClaimsEvaluationWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerSsoClaimsEvaluationWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardSsoClaimsEvaluationWriteRoute<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig
>(
  c: WorkerSsoClaimsEvaluationWriteRoutesContext<Config>
): WorkerSsoClaimsEvaluationWriteGuardResult {
  const config = c.get("config");

  if (!config.ssoClaimsEvaluationWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_sso_claims_evaluation_write_model_route_disabled",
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
  c: WorkerSsoClaimsEvaluationWriteRoutesContext<WorkerSsoClaimsEvaluationWriteRoutesConfig>,
  error: WorkerSsoClaimsEvaluationWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSsoClaimsEvaluationWriteRoutes<
  Config extends WorkerSsoClaimsEvaluationWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimsEvaluationWriteRoutesDependencies,
  RequestBody,
  EvaluationResult
>(
  app: WorkerSsoClaimsEvaluationWriteRoutesApp<Config>,
  input: WorkerSsoClaimsEvaluationWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    EvaluationResult
  >
): void {
  app.post("/api/enterprise/security/sso-claims/evaluate", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSsoClaimsEvaluationWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const evaluation = await input.evaluateSsoClaims({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        evaluation,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "sso_claims_evaluation_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_claims_evaluation_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
