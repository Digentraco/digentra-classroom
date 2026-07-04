import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchReadinessHardeningWriteRoutesConfig = {
  launchReadinessHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchReadinessHardeningWriteRoutesContext<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig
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

export type WorkerLaunchReadinessHardeningWriteRoutesApp<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLaunchReadinessHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchReadinessHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerLaunchReadinessHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchReadinessHardeningWriteInput<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchReadinessHardeningWriteRoutesDependencies,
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

type LaunchReadinessHardeningSnapshotInput<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchReadinessHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerLaunchReadinessHardeningWriteRoutesOptions<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  LaunchReadinessHardeningResult,
  Snapshot
> = {
  dependencies: Dependencies;
  hardenLaunchReadiness(
    input: LaunchReadinessHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<LaunchReadinessHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchReadinessHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: LaunchReadinessHardeningSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLaunchReadinessHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLaunchReadinessHardeningWriteRoute<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig
>(
  c: WorkerLaunchReadinessHardeningWriteRoutesContext<Config>
): WorkerLaunchReadinessHardeningGuardResult {
  const config = c.get("config");

  if (!config.launchReadinessHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_launch_readiness_hardening_write_model_route_disabled",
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
  c: WorkerLaunchReadinessHardeningWriteRoutesContext<
    WorkerLaunchReadinessHardeningWriteRoutesConfig
  >,
  error: WorkerLaunchReadinessHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchReadinessHardeningWriteRoutes<
  Config extends WorkerLaunchReadinessHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchReadinessHardeningWriteRoutesDependencies,
  RequestBody,
  LaunchReadinessHardeningResult,
  Snapshot
>(
  app: WorkerLaunchReadinessHardeningWriteRoutesApp<Config>,
  input: WorkerLaunchReadinessHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    LaunchReadinessHardeningResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/implementation/launch-readiness-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchReadinessHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.hardenLaunchReadiness({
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
          error: "launch_readiness_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_readiness_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
