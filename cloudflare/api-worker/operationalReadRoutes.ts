import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerOperationalReadRoutesConfig = {
  accessibilityReadModelEnabled: boolean;
  continuityReadModelEnabled: boolean;
  legalPrivacyReadModelEnabled: boolean;
  procurementReadinessReadModelEnabled: boolean;
  serviceHealthReadModelEnabled: boolean;
  sessionTokenAudience: string;
  supportSlaReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerOperationalReadRoutesContext<
  Config extends WorkerOperationalReadRoutesConfig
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

export type WorkerOperationalReadRoutesApp<
  Config extends WorkerOperationalReadRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerOperationalReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerOperationalReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerOperationalReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type OperationalReadInput<
  Config extends WorkerOperationalReadRoutesConfig,
  Dependencies extends WorkerOperationalReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerOperationalReadRoutesOptions<
  Config extends WorkerOperationalReadRoutesConfig,
  Dependencies extends WorkerOperationalReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerOperationalReadAuthorizationError | undefined;
  now(): Date;
  readAccessibilitySummary(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  readContinuitySummary(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  readLegalPrivacySummary(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  readProcurementReadiness(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  readServiceHealthSummary(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  readSupportSlaSummary(input: OperationalReadInput<Config, Dependencies>): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardOperationalReadRoute<Config extends WorkerOperationalReadRoutesConfig>(input: {
  c: WorkerOperationalReadRoutesContext<Config>;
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
  c: WorkerOperationalReadRoutesContext<WorkerOperationalReadRoutesConfig>,
  error: WorkerOperationalReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerOperationalReadRoutes<
  Config extends WorkerOperationalReadRoutesConfig,
  Dependencies extends WorkerOperationalReadRoutesDependencies
>(
  app: WorkerOperationalReadRoutesApp<Config>,
  input: WorkerOperationalReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/service-health", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_read_model_route_disabled",
      enabled: config.serviceHealthReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readServiceHealthSummary({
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
          error: "service_health_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "service_health_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/continuity", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_continuity_read_model_route_disabled",
      enabled: config.continuityReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readContinuitySummary({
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
          error: "continuity_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "continuity_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/support-sla", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_support_sla_read_model_route_disabled",
      enabled: config.supportSlaReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readSupportSlaSummary({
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
          error: "support_sla_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "support_sla_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/accessibility", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_accessibility_read_model_route_disabled",
      enabled: config.accessibilityReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readAccessibilitySummary({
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
          error: "accessibility_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "accessibility_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/legal-privacy", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_legal_privacy_read_model_route_disabled",
      enabled: config.legalPrivacyReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const summary = await input.readLegalPrivacySummary({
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
          error: "legal_privacy_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "legal_privacy_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/procurement-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOperationalReadRoute({
      c,
      disabledError: "worker_procurement_readiness_read_model_route_disabled",
      enabled: config.procurementReadinessReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const packet = await input.readProcurementReadiness({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        packet,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "procurement_readiness_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "procurement_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
