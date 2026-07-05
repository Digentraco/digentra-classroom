import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerPolicyReadinessHardeningWriteRoutesConfig = {
  policyReadinessHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerPolicyReadinessHardeningWriteRoutesContext<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig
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

export type WorkerPolicyReadinessHardeningWriteRoutesApp<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerPolicyReadinessHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerPolicyReadinessHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerPolicyReadinessHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type PolicyReadinessHardeningWriteInput<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerPolicyReadinessHardeningWriteRoutesDependencies,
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

type PolicyReadinessHardeningSnapshotInput<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerPolicyReadinessHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerPolicyReadinessHardeningWriteRoutesOptions<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerPolicyReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  PolicyReadinessHardeningResult,
  Snapshot
> = {
  dependencies: Dependencies;
  hardenPolicyReadiness(
    input: PolicyReadinessHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<PolicyReadinessHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerPolicyReadinessHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: PolicyReadinessHardeningSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerPolicyReadinessHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardPolicyReadinessHardeningWriteRoute<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig
>(
  c: WorkerPolicyReadinessHardeningWriteRoutesContext<Config>
): WorkerPolicyReadinessHardeningGuardResult {
  const config = c.get("config");

  if (!config.policyReadinessHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_policy_readiness_hardening_write_model_route_disabled",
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
  c: WorkerPolicyReadinessHardeningWriteRoutesContext<
    WorkerPolicyReadinessHardeningWriteRoutesConfig
  >,
  error: WorkerPolicyReadinessHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerPolicyReadinessHardeningWriteRoutes<
  Config extends WorkerPolicyReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerPolicyReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  PolicyReadinessHardeningResult,
  Snapshot
>(
  app: WorkerPolicyReadinessHardeningWriteRoutesApp<Config>,
  input: WorkerPolicyReadinessHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    PolicyReadinessHardeningResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/security/policy-readiness-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardPolicyReadinessHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.hardenPolicyReadiness({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const snapshot = await input.readEnterpriseSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        dependencies: input.dependencies,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result: {
          ...result,
          snapshot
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
          error: "policy_readiness_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "policy_readiness_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
