import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRiskRemediationPlanWriteRoutesConfig = {
  riskRemediationPlanWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRiskRemediationPlanWriteRoutesContext<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig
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

export type WorkerRiskRemediationPlanWriteRoutesApp<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerRiskRemediationPlanWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRiskRemediationPlanWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerRiskRemediationPlanWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RiskRemediationPlanWriteInput<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig,
  Dependencies extends WorkerRiskRemediationPlanWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  generatedAt: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerRiskRemediationPlanWriteRoutesOptions<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig,
  Dependencies extends WorkerRiskRemediationPlanWriteRoutesDependencies,
  RequestBody,
  Result
> = {
  createRiskRemediationPlan(
    input: RiskRemediationPlanWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerRiskRemediationPlanWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerRiskRemediationPlanWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardRiskRemediationPlanWriteRoute<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig
>(
  c: WorkerRiskRemediationPlanWriteRoutesContext<Config>
): WorkerRiskRemediationPlanWriteGuardResult {
  const config = c.get("config");

  if (!config.riskRemediationPlanWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_risk_remediation_plan_write_model_route_disabled",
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
  c: WorkerRiskRemediationPlanWriteRoutesContext<
    WorkerRiskRemediationPlanWriteRoutesConfig
  >,
  error: WorkerRiskRemediationPlanWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerRiskRemediationPlanWriteRoutes<
  Config extends WorkerRiskRemediationPlanWriteRoutesConfig,
  Dependencies extends WorkerRiskRemediationPlanWriteRoutesDependencies,
  RequestBody,
  Result
>(
  app: WorkerRiskRemediationPlanWriteRoutesApp<Config>,
  input: WorkerRiskRemediationPlanWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result
  >
): void {
  app.post("/api/enterprise/risk-register/remediation-plan", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRiskRemediationPlanWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.createRiskRemediationPlan({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          result,
          success: true
        },
        201
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "risk_remediation_plan_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "risk_remediation_plan_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
