import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchApprovalHardeningWriteRoutesConfig = {
  launchApprovalHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchApprovalHardeningWriteRoutesContext<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig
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

export type WorkerLaunchApprovalHardeningWriteRoutesApp<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLaunchApprovalHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchApprovalHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerLaunchApprovalHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchApprovalHardeningWriteInput<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalHardeningWriteRoutesDependencies,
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

type LaunchApprovalHardeningSnapshotInput<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerLaunchApprovalHardeningWriteRoutesOptions<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalHardeningWriteRoutesDependencies,
  RequestBody,
  LaunchApprovalHardeningResult,
  Snapshot
> = {
  dependencies: Dependencies;
  hardenLaunchApproval(
    input: LaunchApprovalHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<LaunchApprovalHardeningResult>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchApprovalHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: LaunchApprovalHardeningSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLaunchApprovalHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLaunchApprovalHardeningWriteRoute<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig
>(
  c: WorkerLaunchApprovalHardeningWriteRoutesContext<Config>
): WorkerLaunchApprovalHardeningGuardResult {
  const config = c.get("config");

  if (!config.launchApprovalHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_launch_approval_hardening_write_model_route_disabled",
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
  c: WorkerLaunchApprovalHardeningWriteRoutesContext<
    WorkerLaunchApprovalHardeningWriteRoutesConfig
  >,
  error: WorkerLaunchApprovalHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchApprovalHardeningWriteRoutes<
  Config extends WorkerLaunchApprovalHardeningWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalHardeningWriteRoutesDependencies,
  RequestBody,
  LaunchApprovalHardeningResult,
  Snapshot
>(
  app: WorkerLaunchApprovalHardeningWriteRoutesApp<Config>,
  input: WorkerLaunchApprovalHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    LaunchApprovalHardeningResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/implementation/launch-approval-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchApprovalHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.hardenLaunchApproval({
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
          error: "launch_approval_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_approval_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
