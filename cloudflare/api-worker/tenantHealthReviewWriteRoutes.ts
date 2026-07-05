import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantHealthReviewWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  tenantHealthReviewWriteModelEnabled: boolean;
};

export type WorkerTenantHealthReviewWriteRoutesContext<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig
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

export type WorkerTenantHealthReviewWriteRoutesApp<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTenantHealthReviewWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantHealthReviewWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTenantHealthReviewWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantHealthReviewWriteInput<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig,
  Dependencies extends WorkerTenantHealthReviewWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerTenantHealthReviewWriteRoutesOptions<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig,
  Dependencies extends WorkerTenantHealthReviewWriteRoutesDependencies,
  TenantHealthReviewResult
> = {
  dependencies: Dependencies;
  emptyInputFromRequest(request: Request): Promise<unknown>;
  isAuthorizationError(
    error: unknown
  ): WorkerTenantHealthReviewWriteAuthorizationError | undefined;
  now(): Date;
  reviewTenantHealth(
    input: TenantHealthReviewWriteInput<Config, Dependencies>
  ): Promise<TenantHealthReviewResult>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTenantHealthReviewGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTenantHealthReviewWriteRoute<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig
>(
  c: WorkerTenantHealthReviewWriteRoutesContext<Config>
): WorkerTenantHealthReviewGuardResult {
  const config = c.get("config");

  if (!config.tenantHealthReviewWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_tenant_health_review_write_model_route_disabled",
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
  c: WorkerTenantHealthReviewWriteRoutesContext<
    WorkerTenantHealthReviewWriteRoutesConfig
  >,
  error: WorkerTenantHealthReviewWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantHealthReviewWriteRoutes<
  Config extends WorkerTenantHealthReviewWriteRoutesConfig,
  Dependencies extends WorkerTenantHealthReviewWriteRoutesDependencies,
  TenantHealthReviewResult
>(
  app: WorkerTenantHealthReviewWriteRoutesApp<Config>,
  input: WorkerTenantHealthReviewWriteRoutesOptions<
    Config,
    Dependencies,
    TenantHealthReviewResult
  >
): void {
  app.post("/api/enterprise/customer-success/health-review", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantHealthReviewWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      await input.emptyInputFromRequest(c.req.raw);
      const result = await input.reviewTenantHealth({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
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
          error: "tenant_health_review_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_health_review_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
