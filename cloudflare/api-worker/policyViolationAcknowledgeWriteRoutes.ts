import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerPolicyViolationAcknowledgeWriteRoutesConfig = {
  policyViolationStatusWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerPolicyViolationAcknowledgeWriteRoutesContext<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig
> = {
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

export type WorkerPolicyViolationAcknowledgeWriteRoutesApp<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerPolicyViolationAcknowledgeWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerPolicyViolationAcknowledgeWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerPolicyViolationAcknowledgeWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export type WorkerPolicyViolationAcknowledgeRequestBody = {
  status: "acknowledged";
};

type PolicyViolationAcknowledgeWriteInput<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationAcknowledgeWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  policyViolationId: string;
  request: Request;
  requestBody: WorkerPolicyViolationAcknowledgeRequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerPolicyViolationAcknowledgeWriteRoutesOptions<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationAcknowledgeWriteRoutesDependencies,
  PolicyViolation
> = {
  dependencies: Dependencies;
  emptyInputFromRequest(request: Request): Promise<void>;
  isAuthorizationError(
    error: unknown
  ): WorkerPolicyViolationAcknowledgeWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updatePolicyViolationStatus(
    input: PolicyViolationAcknowledgeWriteInput<Config, Dependencies>
  ): Promise<PolicyViolation>;
};

type WorkerPolicyViolationAcknowledgeGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardPolicyViolationAcknowledgeWriteRoute<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig
>(
  c: WorkerPolicyViolationAcknowledgeWriteRoutesContext<Config>
): WorkerPolicyViolationAcknowledgeGuardResult {
  const config = c.get("config");

  if (!config.policyViolationStatusWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_policy_violation_acknowledge_write_model_route_disabled",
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
  c: WorkerPolicyViolationAcknowledgeWriteRoutesContext<
    WorkerPolicyViolationAcknowledgeWriteRoutesConfig
  >,
  error: WorkerPolicyViolationAcknowledgeWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerPolicyViolationAcknowledgeWriteRoutes<
  Config extends WorkerPolicyViolationAcknowledgeWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationAcknowledgeWriteRoutesDependencies,
  PolicyViolation
>(
  app: WorkerPolicyViolationAcknowledgeWriteRoutesApp<Config>,
  input: WorkerPolicyViolationAcknowledgeWriteRoutesOptions<
    Config,
    Dependencies,
    PolicyViolation
  >
): void {
  app.post("/api/enterprise/compliance/violations/:id/acknowledge", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardPolicyViolationAcknowledgeWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      await input.emptyInputFromRequest(c.req.raw);
      const violation = await input.updatePolicyViolationStatus({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        policyViolationId: input.pathParam(c.req.param("id")),
        request: c.req.raw,
        requestBody: {
          status: "acknowledged"
        },
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result: {
          violation
        },
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "policy_violation_acknowledge_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "policy_violation_acknowledge_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
