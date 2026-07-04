import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAdoptionReadinessHardeningWriteRoutesConfig = {
  adoptionReadinessHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAdoptionReadinessHardeningWriteRoutesContext<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig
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

export type WorkerAdoptionReadinessHardeningWriteRoutesApp<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAdoptionReadinessHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAdoptionReadinessHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAdoptionReadinessHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AdoptionReadinessHardeningWriteInput<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerAdoptionReadinessHardeningWriteRoutesDependencies,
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

type AdoptionReadinessHardeningSnapshotInput<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerAdoptionReadinessHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerAdoptionReadinessHardeningWriteRoutesOptions<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerAdoptionReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  AdoptionReadinessHardeningResult,
  Snapshot
> = {
  dependencies: Dependencies;
  hardenAdoptionReadiness(
    input: AdoptionReadinessHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<AdoptionReadinessHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerAdoptionReadinessHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: AdoptionReadinessHardeningSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAdoptionReadinessHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAdoptionReadinessHardeningWriteRoute<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig
>(
  c: WorkerAdoptionReadinessHardeningWriteRoutesContext<Config>
): WorkerAdoptionReadinessHardeningGuardResult {
  const config = c.get("config");

  if (!config.adoptionReadinessHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_adoption_readiness_hardening_write_model_route_disabled",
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
  c: WorkerAdoptionReadinessHardeningWriteRoutesContext<
    WorkerAdoptionReadinessHardeningWriteRoutesConfig
  >,
  error: WorkerAdoptionReadinessHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAdoptionReadinessHardeningWriteRoutes<
  Config extends WorkerAdoptionReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerAdoptionReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  AdoptionReadinessHardeningResult,
  Snapshot
>(
  app: WorkerAdoptionReadinessHardeningWriteRoutesApp<Config>,
  input: WorkerAdoptionReadinessHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AdoptionReadinessHardeningResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/adoption/readiness-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAdoptionReadinessHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.hardenAdoptionReadiness({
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
          error: "adoption_readiness_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "adoption_readiness_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
