import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAuditReadRoutesConfig = {
  auditLogIntegrityReadModelEnabled: boolean;
  auditLogReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAuditReadRoutesContext<Config extends WorkerAuditReadRoutesConfig> = {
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

export type WorkerAuditReadRoutesApp<Config extends WorkerAuditReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerAuditReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAuditReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAuditReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

export type WorkerAuditReadRoutesOptions<
  Config extends WorkerAuditReadRoutesConfig,
  Dependencies extends WorkerAuditReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAuditReadAuthorizationError | undefined;
  now(): Date;
  readAuditLog(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  readAuditLogIntegrity(input: {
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

function guardAuditRoute<Config extends WorkerAuditReadRoutesConfig>(input: {
  c: WorkerAuditReadRoutesContext<Config>;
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
  c: WorkerAuditReadRoutesContext<WorkerAuditReadRoutesConfig>,
  error: WorkerAuditReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAuditReadRoutes<
  Config extends WorkerAuditReadRoutesConfig,
  Dependencies extends WorkerAuditReadRoutesDependencies
>(
  app: WorkerAuditReadRoutesApp<Config>,
  input: WorkerAuditReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/audit-log", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAuditRoute({
      c,
      disabledError: "worker_audit_log_read_model_route_disabled",
      enabled: config.auditLogReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const auditLog = await input.readAuditLog({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        auditLog,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "audit_log_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "audit_log_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/audit-log/integrity", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAuditRoute({
      c,
      disabledError: "worker_audit_log_integrity_read_model_route_disabled",
      enabled: config.auditLogIntegrityReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const integrity = await input.readAuditLogIntegrity({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        integrity,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "audit_log_integrity_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "audit_log_integrity_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
