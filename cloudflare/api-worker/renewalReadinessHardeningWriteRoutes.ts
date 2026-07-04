import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRenewalReadinessHardeningWriteRoutesConfig = {
  renewalReadinessHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRenewalReadinessHardeningWriteRoutesContext<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig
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

export type WorkerRenewalReadinessHardeningWriteRoutesApp<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerRenewalReadinessHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRenewalReadinessHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerRenewalReadinessHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RenewalReadinessHardeningWriteInput<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerRenewalReadinessHardeningWriteRoutesDependencies,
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

type RenewalReadinessHardeningSnapshotInput<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerRenewalReadinessHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerRenewalReadinessHardeningWriteRoutesOptions<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerRenewalReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  RenewalReadinessHardeningResult,
  Snapshot
> = {
  dependencies: Dependencies;
  hardenRenewalReadiness(
    input: RenewalReadinessHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<RenewalReadinessHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerRenewalReadinessHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: RenewalReadinessHardeningSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerRenewalReadinessHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardRenewalReadinessHardeningWriteRoute<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig
>(
  c: WorkerRenewalReadinessHardeningWriteRoutesContext<Config>
): WorkerRenewalReadinessHardeningGuardResult {
  const config = c.get("config");

  if (!config.renewalReadinessHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_renewal_readiness_hardening_write_model_route_disabled",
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
  c: WorkerRenewalReadinessHardeningWriteRoutesContext<
    WorkerRenewalReadinessHardeningWriteRoutesConfig
  >,
  error: WorkerRenewalReadinessHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerRenewalReadinessHardeningWriteRoutes<
  Config extends WorkerRenewalReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerRenewalReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  RenewalReadinessHardeningResult,
  Snapshot
>(
  app: WorkerRenewalReadinessHardeningWriteRoutesApp<Config>,
  input: WorkerRenewalReadinessHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    RenewalReadinessHardeningResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/renewal/readiness-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRenewalReadinessHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.hardenRenewalReadiness({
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
          error: "renewal_readiness_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "renewal_readiness_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
