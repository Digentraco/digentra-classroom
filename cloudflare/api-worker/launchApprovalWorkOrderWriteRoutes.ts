import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchApprovalWorkOrderWriteRoutesConfig = {
  launchApprovalWorkOrderWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchApprovalWorkOrderWriteRoutesContext<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig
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

export type WorkerLaunchApprovalWorkOrderWriteRoutesApp<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLaunchApprovalWorkOrderWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchApprovalWorkOrderWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerLaunchApprovalWorkOrderWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchApprovalWorkOrderWriteInput<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalWorkOrderWriteRoutesDependencies,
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

type LaunchApprovalWorkOrderSnapshotInput<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalWorkOrderWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerLaunchApprovalWorkOrderWriteRoutesOptions<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalWorkOrderWriteRoutesDependencies,
  RequestBody,
  WorkOrderResult,
  Snapshot
> = {
  createLaunchApprovalWorkOrders(
    input: LaunchApprovalWorkOrderWriteInput<Config, Dependencies, RequestBody>
  ): Promise<WorkOrderResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchApprovalWorkOrderWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: LaunchApprovalWorkOrderSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLaunchApprovalWorkOrderGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLaunchApprovalWorkOrderWriteRoute<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig
>(
  c: WorkerLaunchApprovalWorkOrderWriteRoutesContext<Config>
): WorkerLaunchApprovalWorkOrderGuardResult {
  const config = c.get("config");

  if (!config.launchApprovalWorkOrderWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_launch_approval_work_order_write_model_route_disabled",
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
  c: WorkerLaunchApprovalWorkOrderWriteRoutesContext<
    WorkerLaunchApprovalWorkOrderWriteRoutesConfig
  >,
  error: WorkerLaunchApprovalWorkOrderWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchApprovalWorkOrderWriteRoutes<
  Config extends WorkerLaunchApprovalWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerLaunchApprovalWorkOrderWriteRoutesDependencies,
  RequestBody,
  WorkOrderResult,
  Snapshot
>(
  app: WorkerLaunchApprovalWorkOrderWriteRoutesApp<Config>,
  input: WorkerLaunchApprovalWorkOrderWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    WorkOrderResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/implementation/launch-approval/work-orders", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchApprovalWorkOrderWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.createLaunchApprovalWorkOrders({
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

      return c.json(
        {
          result: {
            ...result,
            snapshot
          },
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
          error: "launch_approval_work_order_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_approval_work_order_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
