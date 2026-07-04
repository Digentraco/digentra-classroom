import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerCustomerSuccessMilestoneWriteRoutesConfig = {
  customerSuccessMilestoneWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerCustomerSuccessMilestoneWriteRoutesContext<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerCustomerSuccessMilestoneWriteRoutesApp<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerCustomerSuccessMilestoneWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerCustomerSuccessMilestoneWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerCustomerSuccessMilestoneWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type CustomerSuccessMilestoneWriteInput<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig,
  Dependencies extends WorkerCustomerSuccessMilestoneWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  milestoneId: string;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerCustomerSuccessMilestoneWriteRoutesOptions<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig,
  Dependencies extends WorkerCustomerSuccessMilestoneWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(input: { milestoneId: string; request: Request }): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerCustomerSuccessMilestoneWriteAuthorizationError | undefined;
  milestoneIdFromParam(value: string | undefined): string | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateCustomerSuccessMilestone(
    input: CustomerSuccessMilestoneWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardCustomerSuccessMilestoneWriteRoute<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig
>(input: {
  c: WorkerCustomerSuccessMilestoneWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_customer_success_milestone_write_model_route_disabled",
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

function invalidMilestoneIdResponse(
  c: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig>
): Response | Promise<Response> {
  return c.json(
    {
      error: "invalid_customer_success_milestone_id",
      success: false
    },
    400
  );
}

function authorizationErrorResponse(
  c: WorkerCustomerSuccessMilestoneWriteRoutesContext<WorkerCustomerSuccessMilestoneWriteRoutesConfig>,
  error: WorkerCustomerSuccessMilestoneWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerCustomerSuccessMilestoneWriteRoutes<
  Config extends WorkerCustomerSuccessMilestoneWriteRoutesConfig,
  Dependencies extends WorkerCustomerSuccessMilestoneWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerCustomerSuccessMilestoneWriteRoutesApp<Config>,
  input: WorkerCustomerSuccessMilestoneWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/customer-success/milestones/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardCustomerSuccessMilestoneWriteRoute({
      c,
      enabled: config.customerSuccessMilestoneWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    const milestoneId = input.milestoneIdFromParam(c.req.param("id"));

    if (!milestoneId) {
      return invalidMilestoneIdResponse(c);
    }

    try {
      const requestBody = await input.inputFromRequest({
        milestoneId,
        request: c.req.raw
      });
      const result = await input.updateCustomerSuccessMilestone({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        milestoneId,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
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
          error: "customer_success_milestone_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "customer_success_milestone_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
