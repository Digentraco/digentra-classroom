import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantSecurityPolicyWriteRoutesConfig = {
  securityPolicyWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTenantSecurityPolicyWriteRoutesContext<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig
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

export type WorkerTenantSecurityPolicyWriteRoutesApp<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerTenantSecurityPolicyWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantSecurityPolicyWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerTenantSecurityPolicyWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantSecurityPolicyWriteInput<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantSecurityPolicyWriteRoutesDependencies,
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

export type WorkerTenantSecurityPolicyWriteRoutesOptions<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantSecurityPolicyWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTenantSecurityPolicyWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateTenantSecurityPolicy(
    input: TenantSecurityPolicyWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardTenantSecurityPolicyWriteRoute<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig
>(input: {
  c: WorkerTenantSecurityPolicyWriteRoutesContext<Config>;
  disabledError: string;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: input.disabledError,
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
  c: WorkerTenantSecurityPolicyWriteRoutesContext<WorkerTenantSecurityPolicyWriteRoutesConfig>,
  error: WorkerTenantSecurityPolicyWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantSecurityPolicyWriteRoutes<
  Config extends WorkerTenantSecurityPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantSecurityPolicyWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerTenantSecurityPolicyWriteRoutesApp<Config>,
  input: WorkerTenantSecurityPolicyWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/security-policy", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantSecurityPolicyWriteRoute({
      c,
      disabledError: "worker_tenant_security_policy_write_model_route_disabled",
      enabled: config.securityPolicyWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const securityPolicy = await input.updateTenantSecurityPolicy({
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
          securityPolicy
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
          error: "tenant_security_policy_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_security_policy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
