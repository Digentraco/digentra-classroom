import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSecurityReadinessRoutesConfig = {
  idpDirectoryReadinessReadModelEnabled: boolean;
  sessionTokenAudience: string;
  ssoReadinessReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSecurityReadinessRoutesContext<
  Config extends WorkerSecurityReadinessRoutesConfig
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

export type WorkerSecurityReadinessRoutesApp<
  Config extends WorkerSecurityReadinessRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerSecurityReadinessRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSecurityReadinessAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSecurityReadinessRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export type WorkerSecurityReadinessRoutesOptions<
  Config extends WorkerSecurityReadinessRoutesConfig,
  Dependencies extends WorkerSecurityReadinessRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerSecurityReadinessAuthorizationError | undefined;
  now(): Date;
  readIdpDirectoryReadiness(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  readSsoReadiness(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function authorizationErrorResponse(
  c: WorkerSecurityReadinessRoutesContext<WorkerSecurityReadinessRoutesConfig>,
  error: WorkerSecurityReadinessAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

function guardSecurityReadinessRoute<Config extends WorkerSecurityReadinessRoutesConfig>(input: {
  c: WorkerSecurityReadinessRoutesContext<Config>;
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

export function registerWorkerSecurityReadinessRoutes<
  Config extends WorkerSecurityReadinessRoutesConfig,
  Dependencies extends WorkerSecurityReadinessRoutesDependencies
>(
  app: WorkerSecurityReadinessRoutesApp<Config>,
  input: WorkerSecurityReadinessRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/security/idp-directory-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSecurityReadinessRoute({
      c,
      disabledError: "worker_idp_directory_readiness_read_model_route_disabled",
      enabled: config.idpDirectoryReadinessReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readIdpDirectoryReadiness({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_readiness_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/security/sso-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSecurityReadinessRoute({
      c,
      disabledError: "worker_sso_readiness_read_model_route_disabled",
      enabled: config.ssoReadinessReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readSsoReadiness({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        success: true,
        summary
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "sso_readiness_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
