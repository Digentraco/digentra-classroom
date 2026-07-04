import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantLaunchActivationWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  tenantLaunchActivationWriteModelEnabled: boolean;
};

export type WorkerTenantLaunchActivationWriteRoutesContext<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig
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

export type WorkerTenantLaunchActivationWriteRoutesApp<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTenantLaunchActivationWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantLaunchActivationWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTenantLaunchActivationWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantLaunchActivationWriteInput<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchActivationWriteRoutesDependencies,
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

type TenantLaunchActivationSnapshotInput<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchActivationWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerTenantLaunchActivationWriteRoutesOptions<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchActivationWriteRoutesDependencies,
  RequestBody,
  Snapshot
> = {
  activateTenantLaunch(
    input: TenantLaunchActivationWriteInput<Config, Dependencies, RequestBody>
  ): Promise<void>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerTenantLaunchActivationWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: TenantLaunchActivationSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTenantLaunchActivationGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTenantLaunchActivationWriteRoute<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig
>(
  c: WorkerTenantLaunchActivationWriteRoutesContext<Config>
): WorkerTenantLaunchActivationGuardResult {
  const config = c.get("config");

  if (!config.tenantLaunchActivationWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_tenant_launch_activation_write_model_route_disabled",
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
  c: WorkerTenantLaunchActivationWriteRoutesContext<
    WorkerTenantLaunchActivationWriteRoutesConfig
  >,
  error: WorkerTenantLaunchActivationWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantLaunchActivationWriteRoutes<
  Config extends WorkerTenantLaunchActivationWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchActivationWriteRoutesDependencies,
  RequestBody,
  Snapshot
>(
  app: WorkerTenantLaunchActivationWriteRoutesApp<Config>,
  input: WorkerTenantLaunchActivationWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Snapshot
  >
): void {
  app.post("/api/enterprise/implementation/activate", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantLaunchActivationWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";

      await input.activateTenantLaunch({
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
        snapshot,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "tenant_launch_activation_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_launch_activation_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
