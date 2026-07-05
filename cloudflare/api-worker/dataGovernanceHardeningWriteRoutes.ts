import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDataGovernanceHardeningWriteRoutesConfig = {
  dataGovernanceHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDataGovernanceHardeningWriteRoutesContext<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig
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

export type WorkerDataGovernanceHardeningWriteRoutesApp<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDataGovernanceHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDataGovernanceHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerDataGovernanceHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DataGovernanceHardeningWriteInput<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig,
  Dependencies extends WorkerDataGovernanceHardeningWriteRoutesDependencies,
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

type EnterpriseSnapshotReadInput<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig,
  Dependencies extends WorkerDataGovernanceHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerDataGovernanceHardeningWriteRoutesOptions<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig,
  Dependencies extends WorkerDataGovernanceHardeningWriteRoutesDependencies,
  RequestBody,
  Result extends Record<string, unknown>,
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  hardenDataGovernanceReadiness(
    input: DataGovernanceHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerDataGovernanceHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDataGovernanceHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardDataGovernanceHardeningWriteRoute<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig
>(
  c: WorkerDataGovernanceHardeningWriteRoutesContext<Config>
): WorkerDataGovernanceHardeningGuardResult {
  const config = c.get("config");

  if (!config.dataGovernanceHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_data_governance_hardening_write_model_route_disabled",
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
  c: WorkerDataGovernanceHardeningWriteRoutesContext<
    WorkerDataGovernanceHardeningWriteRoutesConfig
  >,
  error: WorkerDataGovernanceHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDataGovernanceHardeningWriteRoutes<
  Config extends WorkerDataGovernanceHardeningWriteRoutesConfig,
  Dependencies extends WorkerDataGovernanceHardeningWriteRoutesDependencies,
  RequestBody,
  Result extends Record<string, unknown>,
  EnterpriseSnapshot
>(
  app: WorkerDataGovernanceHardeningWriteRoutesApp<Config>,
  input: WorkerDataGovernanceHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/security/data-governance-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDataGovernanceHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.hardenDataGovernanceReadiness({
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
      const snapshot = await input.readEnterpriseSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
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
          error: "data_governance_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "data_governance_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
