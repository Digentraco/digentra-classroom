import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerImplementationChecklistWriteRoutesConfig = {
  implementationChecklistWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerImplementationChecklistWriteRoutesContext<
  Config extends WorkerImplementationChecklistWriteRoutesConfig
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

export type WorkerImplementationChecklistWriteRoutesApp<
  Config extends WorkerImplementationChecklistWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerImplementationChecklistWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerImplementationChecklistWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerImplementationChecklistWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ImplementationChecklistWriteInput<
  Config extends WorkerImplementationChecklistWriteRoutesConfig,
  Dependencies extends WorkerImplementationChecklistWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  itemId: string;
  now: Date;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerImplementationChecklistWriteRoutesOptions<
  Config extends WorkerImplementationChecklistWriteRoutesConfig,
  Dependencies extends WorkerImplementationChecklistWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerImplementationChecklistWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  statusInputFromRequest(request: Request): Promise<RequestBody>;
  updateImplementationChecklistItem(
    input: ImplementationChecklistWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardImplementationChecklistWriteRoute<
  Config extends WorkerImplementationChecklistWriteRoutesConfig
>(input: {
  c: WorkerImplementationChecklistWriteRoutesContext<Config>;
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
  c: WorkerImplementationChecklistWriteRoutesContext<WorkerImplementationChecklistWriteRoutesConfig>,
  error: WorkerImplementationChecklistWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerImplementationChecklistWriteRoutes<
  Config extends WorkerImplementationChecklistWriteRoutesConfig,
  Dependencies extends WorkerImplementationChecklistWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerImplementationChecklistWriteRoutesApp<Config>,
  input: WorkerImplementationChecklistWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/implementation-checklist/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardImplementationChecklistWriteRoute({
      c,
      disabledError: "worker_implementation_checklist_write_model_route_disabled",
      enabled: config.implementationChecklistWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.statusInputFromRequest(c.req.raw);
      const item = await input.updateImplementationChecklistItem({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        itemId: input.pathParam(c.req.param("id")),
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          item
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
          error: "implementation_checklist_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "implementation_checklist_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
