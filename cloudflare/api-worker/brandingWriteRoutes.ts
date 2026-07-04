import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerBrandingWriteRoutesConfig = {
  brandingWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerBrandingWriteRoutesContext<
  Config extends WorkerBrandingWriteRoutesConfig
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

export type WorkerBrandingWriteRoutesApp<
  Config extends WorkerBrandingWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerBrandingWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerBrandingWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerBrandingWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type BrandingWriteInput<
  Config extends WorkerBrandingWriteRoutesConfig,
  Dependencies extends WorkerBrandingWriteRoutesDependencies,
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

export type WorkerBrandingWriteRoutesOptions<
  Config extends WorkerBrandingWriteRoutesConfig,
  Dependencies extends WorkerBrandingWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerBrandingWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateSchoolBranding(
    input: BrandingWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardBrandingWriteRoute<Config extends WorkerBrandingWriteRoutesConfig>(input: {
  c: WorkerBrandingWriteRoutesContext<Config>;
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
  c: WorkerBrandingWriteRoutesContext<WorkerBrandingWriteRoutesConfig>,
  error: WorkerBrandingWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerBrandingWriteRoutes<
  Config extends WorkerBrandingWriteRoutesConfig,
  Dependencies extends WorkerBrandingWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerBrandingWriteRoutesApp<Config>,
  input: WorkerBrandingWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/branding", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardBrandingWriteRoute({
      c,
      disabledError: "worker_branding_write_model_route_disabled",
      enabled: config.brandingWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const branding = await input.updateSchoolBranding({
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
          branding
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
          error: "branding_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "branding_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
