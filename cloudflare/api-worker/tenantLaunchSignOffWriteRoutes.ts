import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantLaunchSignOffWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  tenantLaunchSignOffWriteModelEnabled: boolean;
};

export type WorkerTenantLaunchSignOffWriteRoutesContext<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig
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

export type WorkerTenantLaunchSignOffWriteRoutesApp<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTenantLaunchSignOffWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantLaunchSignOffWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTenantLaunchSignOffWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantLaunchSignOffWriteInput<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchSignOffWriteRoutesDependencies,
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

type TenantLaunchSignOffPacketInput<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchSignOffWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  generatedAt: Date;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerTenantLaunchSignOffWriteRoutesOptions<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchSignOffWriteRoutesDependencies,
  RequestBody,
  Packet
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerTenantLaunchSignOffWriteAuthorizationError | undefined;
  now(): Date;
  readLaunchEvidence(
    input: TenantLaunchSignOffPacketInput<Config, Dependencies>
  ): Promise<Packet>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  signOffTenantLaunch(
    input: TenantLaunchSignOffWriteInput<Config, Dependencies, RequestBody>
  ): Promise<void>;
};

type WorkerTenantLaunchSignOffGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTenantLaunchSignOffWriteRoute<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig
>(
  c: WorkerTenantLaunchSignOffWriteRoutesContext<Config>
): WorkerTenantLaunchSignOffGuardResult {
  const config = c.get("config");

  if (!config.tenantLaunchSignOffWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_tenant_launch_sign_off_write_model_route_disabled",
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
  c: WorkerTenantLaunchSignOffWriteRoutesContext<WorkerTenantLaunchSignOffWriteRoutesConfig>,
  error: WorkerTenantLaunchSignOffWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantLaunchSignOffWriteRoutes<
  Config extends WorkerTenantLaunchSignOffWriteRoutesConfig,
  Dependencies extends WorkerTenantLaunchSignOffWriteRoutesDependencies,
  RequestBody,
  Packet
>(
  app: WorkerTenantLaunchSignOffWriteRoutesApp<Config>,
  input: WorkerTenantLaunchSignOffWriteRoutesOptions<Config, Dependencies, RequestBody, Packet>
): void {
  app.post("/api/enterprise/implementation/sign-off", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantLaunchSignOffWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const generatedAt = input.now();
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";

      await input.signOffTenantLaunch({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        createPostgresClient: input.dependencies.createPostgresClient,
        now: generatedAt,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      const packet = await input.readLaunchEvidence({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt,
        now: generatedAt,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "tenant_launch_sign_off_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_launch_sign_off_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
