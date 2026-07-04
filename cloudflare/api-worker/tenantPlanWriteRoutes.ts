import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantPlanWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  tenantPlanWriteModelEnabled: boolean;
};

export type WorkerTenantPlanWriteRoutesContext<
  Config extends WorkerTenantPlanWriteRoutesConfig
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

export type WorkerTenantPlanWriteRoutesApp<
  Config extends WorkerTenantPlanWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerTenantPlanWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantPlanWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerTenantPlanWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantPlanWriteInput<
  Config extends WorkerTenantPlanWriteRoutesConfig,
  Dependencies extends WorkerTenantPlanWriteRoutesDependencies,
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

export type WorkerTenantPlanWriteRoutesOptions<
  Config extends WorkerTenantPlanWriteRoutesConfig,
  Dependencies extends WorkerTenantPlanWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTenantPlanWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateTenantPlan(input: TenantPlanWriteInput<Config, Dependencies, RequestBody>): Promise<unknown>;
};

function guardTenantPlanWriteRoute<Config extends WorkerTenantPlanWriteRoutesConfig>(input: {
  c: WorkerTenantPlanWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_tenant_plan_write_model_route_disabled",
        success: false
      },
      503
    );
  }

  if (!input.c.get("config").tenantDataHyperdriveCacheDisabled) {
    return input.c.json(
      {
        error: "tenant_data_hyperdrive_cache_must_be_disabled",
        success: false
      },
      503
    );
  }

  if (!hyperdriveConfigured(input.c.env)) {
    return input.c.json(
      {
        error: "hyperdrive_binding_required",
        success: false
      },
      503
    );
  }

  const tenantExternalKey = validatedTenantExternalKey(input.c.req.raw);

  if (!tenantExternalKey) {
    return input.c.json(
      {
        error: "tenant_header_required",
        success: false
      },
      400
    );
  }

  return tenantExternalKey;
}

function authorizationErrorResponse(
  c: WorkerTenantPlanWriteRoutesContext<WorkerTenantPlanWriteRoutesConfig>,
  error: WorkerTenantPlanWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantPlanWriteRoutes<
  Config extends WorkerTenantPlanWriteRoutesConfig,
  Dependencies extends WorkerTenantPlanWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerTenantPlanWriteRoutesApp<Config>,
  input: WorkerTenantPlanWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/billing/plan", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantPlanWriteRoute({
      c,
      enabled: config.tenantPlanWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const tenantPlan = await input.updateTenantPlan({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          tenantPlan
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
          error: "tenant_plan_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_plan_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
