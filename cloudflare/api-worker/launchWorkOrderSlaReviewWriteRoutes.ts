import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig = {
  launchWorkOrderSlaReviewWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig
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

export type WorkerLaunchWorkOrderSlaReviewWriteRoutesApp<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerLaunchWorkOrderSlaReviewWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type LaunchWorkOrderSlaReviewWriteInput<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaReviewWriteRoutesDependencies,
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

export type WorkerLaunchWorkOrderSlaReviewWriteRoutesOptions<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaReviewWriteRoutesDependencies,
  RequestBody,
  ReviewResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError | undefined;
  now(): Date;
  reviewLaunchWorkOrderSla(
    input: LaunchWorkOrderSlaReviewWriteInput<Config, Dependencies, RequestBody>
  ): Promise<ReviewResult>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerLaunchWorkOrderSlaReviewWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardLaunchWorkOrderSlaReviewWriteRoute<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig
>(
  c: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<Config>
): WorkerLaunchWorkOrderSlaReviewWriteGuardResult {
  const config = c.get("config");

  if (!config.launchWorkOrderSlaReviewWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_launch_work_order_sla_review_write_model_route_disabled",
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
  c: WorkerLaunchWorkOrderSlaReviewWriteRoutesContext<WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig>,
  error: WorkerLaunchWorkOrderSlaReviewWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerLaunchWorkOrderSlaReviewWriteRoutes<
  Config extends WorkerLaunchWorkOrderSlaReviewWriteRoutesConfig,
  Dependencies extends WorkerLaunchWorkOrderSlaReviewWriteRoutesDependencies,
  RequestBody,
  ReviewResult
>(
  app: WorkerLaunchWorkOrderSlaReviewWriteRoutesApp<Config>,
  input: WorkerLaunchWorkOrderSlaReviewWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    ReviewResult
  >
): void {
  app.post("/api/enterprise/launch-work-orders/sla-review", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardLaunchWorkOrderSlaReviewWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.reviewLaunchWorkOrderSla({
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

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "launch_work_order_sla_review_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_work_order_sla_review_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
