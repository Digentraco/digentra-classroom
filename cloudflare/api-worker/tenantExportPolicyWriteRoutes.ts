import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTenantExportPolicyWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  tenantExportPolicyWriteModelEnabled: boolean;
};

export type WorkerTenantExportPolicyWriteRoutesContext<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig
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

export type WorkerTenantExportPolicyWriteRoutesApp<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerTenantExportPolicyWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTenantExportPolicyWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerTenantExportPolicyWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TenantExportPolicyWriteInput<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantExportPolicyWriteRoutesDependencies,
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

export type WorkerTenantExportPolicyWriteRoutesOptions<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantExportPolicyWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTenantExportPolicyWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateTenantExportPolicy(
    input: TenantExportPolicyWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardTenantExportPolicyWriteRoute<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig
>(input: {
  c: WorkerTenantExportPolicyWriteRoutesContext<Config>;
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
  c: WorkerTenantExportPolicyWriteRoutesContext<WorkerTenantExportPolicyWriteRoutesConfig>,
  error: WorkerTenantExportPolicyWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTenantExportPolicyWriteRoutes<
  Config extends WorkerTenantExportPolicyWriteRoutesConfig,
  Dependencies extends WorkerTenantExportPolicyWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerTenantExportPolicyWriteRoutesApp<Config>,
  input: WorkerTenantExportPolicyWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/export-policy", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTenantExportPolicyWriteRoute({
      c,
      disabledError: "worker_tenant_export_policy_write_model_route_disabled",
      enabled: config.tenantExportPolicyWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const exportPolicy = await input.updateTenantExportPolicy({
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
          exportPolicy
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
          error: "tenant_export_policy_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "tenant_export_policy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
