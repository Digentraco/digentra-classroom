import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSessionRevokeWriteRoutesConfig = {
  sessionRevokeWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSessionRevokeWriteRoutesContext<
  Config extends WorkerSessionRevokeWriteRoutesConfig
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

export type WorkerSessionRevokeWriteRoutesApp<
  Config extends WorkerSessionRevokeWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSessionRevokeWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSessionRevokeWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSessionRevokeWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SessionRevokeWriteInput<
  Config extends WorkerSessionRevokeWriteRoutesConfig,
  Dependencies extends WorkerSessionRevokeWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestId: string;
  sessionId: string;
  tenantExternalKey: string;
};

export type WorkerSessionRevokeWriteRoutesOptions<
  Config extends WorkerSessionRevokeWriteRoutesConfig,
  Dependencies extends WorkerSessionRevokeWriteRoutesDependencies,
  Session
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerSessionRevokeWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  revokeSession(
    input: SessionRevokeWriteInput<Config, Dependencies>
  ): Promise<Session>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardSessionRevokeWriteRoute<
  Config extends WorkerSessionRevokeWriteRoutesConfig
>(input: {
  c: WorkerSessionRevokeWriteRoutesContext<Config>;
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
  c: WorkerSessionRevokeWriteRoutesContext<WorkerSessionRevokeWriteRoutesConfig>,
  error: WorkerSessionRevokeWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSessionRevokeWriteRoutes<
  Config extends WorkerSessionRevokeWriteRoutesConfig,
  Dependencies extends WorkerSessionRevokeWriteRoutesDependencies,
  Session
>(
  app: WorkerSessionRevokeWriteRoutesApp<Config>,
  input: WorkerSessionRevokeWriteRoutesOptions<Config, Dependencies, Session>
): void {
  app.post("/api/enterprise/sessions/:id/revoke", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSessionRevokeWriteRoute({
      c,
      disabledError: "worker_session_revoke_write_model_route_disabled",
      enabled: config.sessionRevokeWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const session = await input.revokeSession({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestId,
        sessionId: input.pathParam(c.req.param("id")),
        tenantExternalKey: guardResult
      });

      return c.json({
        session,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "session_revoke_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "session_revoke_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
