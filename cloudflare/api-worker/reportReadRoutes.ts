import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerReportReadRoutesConfig = {
  renewalEvidenceReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  trustEvidenceReadModelEnabled: boolean;
  usageReportReadModelEnabled: boolean;
};

export type WorkerReportReadRoutesContext<Config extends WorkerReportReadRoutesConfig> = {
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

export type WorkerReportReadRoutesApp<Config extends WorkerReportReadRoutesConfig> = {
  get(
    path: string,
    handler: (c: WorkerReportReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerReportReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerReportReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ReportPeriod = {
  periodEnd: string;
  periodStart: string;
};

export type WorkerReportReadRoutesOptions<
  Config extends WorkerReportReadRoutesConfig,
  Dependencies extends WorkerReportReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerReportReadAuthorizationError | undefined;
  now(): Date;
  periodFromRequest(request: Request): ReportPeriod;
  readRenewalEvidence(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    generatedAt: Date;
    now: Date;
    periodEnd: string;
    periodStart: string;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  readTrustEvidence(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  readUsageReport(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient: Dependencies["createPostgresClient"];
    now: Date;
    periodEnd: string;
    periodStart: string;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function authorizationErrorResponse(
  c: WorkerReportReadRoutesContext<WorkerReportReadRoutesConfig>,
  error: WorkerReportReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

function guardReportReadRoute<Config extends WorkerReportReadRoutesConfig>(input: {
  c: WorkerReportReadRoutesContext<Config>;
  enabled: boolean;
  disabledError: string;
}): Response | Promise<Response> | undefined {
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

  return undefined;
}

export function registerWorkerReportReadRoutes<
  Config extends WorkerReportReadRoutesConfig,
  Dependencies extends WorkerReportReadRoutesDependencies
>(
  app: WorkerReportReadRoutesApp<Config>,
  input: WorkerReportReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/reports/usage", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    let period: ReportPeriod;

    try {
      period = input.periodFromRequest(c.req.raw);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      throw error;
    }

    const guardResponse = guardReportReadRoute({
      c,
      disabledError: "worker_usage_report_read_model_route_disabled",
      enabled: config.usageReportReadModelEnabled
    });

    if (guardResponse) {
      return guardResponse;
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw) ?? "";

    try {
      const report = await input.readUsageReport({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        periodEnd: period.periodEnd,
        periodStart: period.periodStart,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        report,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "usage_report_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "usage_report_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/reports/renewal-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    let period: ReportPeriod;

    try {
      period = input.periodFromRequest(c.req.raw);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      throw error;
    }

    const guardResponse = guardReportReadRoute({
      c,
      disabledError: "worker_renewal_evidence_read_model_route_disabled",
      enabled: config.renewalEvidenceReadModelEnabled
    });

    if (guardResponse) {
      return guardResponse;
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw) ?? "";

    try {
      const now = input.now();
      const packet = await input.readRenewalEvidence({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: now,
        now,
        periodEnd: period.periodEnd,
        periodStart: period.periodStart,
        request: c.req.raw,
        tenantExternalKey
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
          error: "renewal_evidence_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "renewal_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/reports/trust-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResponse = guardReportReadRoute({
      c,
      disabledError: "worker_trust_evidence_read_model_route_disabled",
      enabled: config.trustEvidenceReadModelEnabled
    });

    if (guardResponse) {
      return guardResponse;
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw) ?? "";

    try {
      const packet = await input.readTrustEvidence({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey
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
          error: "trust_evidence_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "trust_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
