import { timingSafeTokenMatch } from "./cryptoPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { hyperdriveConfigured, nonEmptyString, type WorkerHyperdriveEnv } from "./requestPrimitives";

export type WorkerHealthRoutesConfig = {
  isProduction: boolean;
  metricsAccessToken?: string;
  releaseChannel: string;
  requireHyperdrive: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerHealthRoutesBindings = WorkerHyperdriveEnv;

export type WorkerHealthRoutesContext = {
  env: WorkerHealthRoutesBindings;
  req: {
    raw: Request;
  };
  get(key: "config"): WorkerHealthRoutesConfig;
  get(key: "requestId"): string;
  header(name: string, value: string): void;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerHealthRoutesApp = {
  get(path: string, handler: (c: WorkerHealthRoutesContext) => Response | Promise<Response>): unknown;
};

export type WorkerHealthRoutesDependencies = {
  createPostgresClient(connectionString: string): PostgresClientLike;
};

export type WorkerDatabaseReadiness = {
  latencyMs: number;
  status: "pass";
};

export function safeWorkerHealthErrorType(error: unknown): string {
  return error instanceof Error && error.name ? error.name : typeof error;
}

function requestMetricsToken(request: Request): string | undefined {
  const authorization = request.headers.get("Authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return nonEmptyString(bearerMatch?.[1]) ??
    nonEmptyString(request.headers.get("X-Digentra-Metrics-Token"));
}

export async function unauthorizedMetricsResponse(input: {
  c: WorkerHealthRoutesContext;
  serviceName: string;
}): Promise<Response | undefined> {
  const config = input.c.get("config");

  if (!config.isProduction) {
    return undefined;
  }

  if (!config.metricsAccessToken) {
    return input.c.json(
      {
        error: "metrics_access_token_not_configured",
        ok: false,
        service: input.serviceName
      },
      503
    );
  }

  if (await timingSafeTokenMatch(requestMetricsToken(input.c.req.raw), config.metricsAccessToken)) {
    return undefined;
  }

  input.c.header("WWW-Authenticate", 'Bearer realm="digentra-metrics"');

  return input.c.json(
    {
      error: "Metrics access token is required.",
      ok: false
    },
    401
  );
}

export async function readWorkerDatabaseReadinessFromPostgres(input: {
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  serviceName: string;
}): Promise<WorkerDatabaseReadiness> {
  const startedAt = Date.now();
  const client = input.createPostgresClient(input.connectionString);

  try {
    await client.connect();
    const result = await client.query("SELECT 1::int AS ok");
    const ok = result.rows[0]?.ok;

    if (ok !== 1 && ok !== "1") {
      throw new Error("worker_database_readiness_query_failed");
    }

    return {
      latencyMs: Math.max(0, Date.now() - startedAt),
      status: "pass"
    };
  } finally {
    await client.end().catch((endError: unknown) => {
      console.error(
        JSON.stringify({
          error: "worker_database_readiness_client_end_failed",
          errorType: safeWorkerHealthErrorType(endError),
          service: input.serviceName
        })
      );
    });
  }
}

export function registerWorkerHealthRoutes(
  app: WorkerHealthRoutesApp,
  input: {
    dependencies: WorkerHealthRoutesDependencies;
    serviceName: string;
  }
): void {
  const handleWorkerHealth = (c: WorkerHealthRoutesContext) => {
    const config = c.get("config");

    return c.json({
      edge: "cloudflare-workers",
      hyperdriveConfigured: hyperdriveConfigured(c.env),
      ok: true,
      releaseChannel: config.releaseChannel,
      runtime: "cloudflare-workers",
      service: input.serviceName,
      tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
    });
  };

  app.get("/health", handleWorkerHealth);

  for (const path of ["/healthz", "/api/healthz", "/api/enterprise/health"]) {
    app.get(path, handleWorkerHealth);
  }

  const handleWorkerReadiness = async (c: WorkerHealthRoutesContext) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const hasHyperdrive = hyperdriveConfigured(c.env);
    const checks: {
      details?: Record<string, unknown>;
      name: string;
      required: boolean;
      status: "pass" | "fail" | "warn";
    }[] = [
      {
        name: "runtime-config",
        required: true,
        status: "pass"
      },
      {
        details: {
          configured: hasHyperdrive
        },
        name: "hyperdrive-binding",
        required: config.requireHyperdrive,
        status: hasHyperdrive || !config.requireHyperdrive ? "pass" : "fail"
      },
      {
        details: {
          tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
        },
        name: "tenant-data-hyperdrive-cache",
        required: true,
        status: config.tenantDataHyperdriveCacheDisabled ? "pass" : "fail"
      }
    ];

    if (config.requireHyperdrive && !hasHyperdrive) {
      return c.json(
        {
          checks,
          error: "hyperdrive_binding_required",
          ok: false,
          service: input.serviceName
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          checks,
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          ok: false,
          service: input.serviceName
        },
        503
      );
    }

    if (hasHyperdrive) {
      try {
        const database = await readWorkerDatabaseReadinessFromPostgres({
          connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
          createPostgresClient: input.dependencies.createPostgresClient,
          serviceName: input.serviceName
        });

        checks.push({
          details: {
            latencyMs: database.latencyMs
          },
          name: "database",
          required: true,
          status: database.status
        });
      } catch (error) {
        checks.push({
          name: "database",
          required: true,
          status: "fail"
        });
        console.error(
          JSON.stringify({
            error: "worker_database_readiness_failed",
            errorType: safeWorkerHealthErrorType(error),
            requestId,
            service: input.serviceName
          })
        );

        return c.json(
          {
            checks,
            error: "worker_database_readiness_unavailable",
            ok: false,
            requestId,
            service: input.serviceName
          },
          503
        );
      }
    }

    return c.json({
      checks,
      environment: config.isProduction ? "production" : "development",
      generatedAt: new Date().toISOString(),
      hyperdriveConfigured: hasHyperdrive,
      ok: checks.every((check) => check.status === "pass" || !check.required),
      releaseChannel: config.releaseChannel,
      service: input.serviceName,
      tenantDataQueryCache: "disabled"
    });
  };

  app.get("/ready", handleWorkerReadiness);

  for (const path of ["/readyz", "/api/readyz"]) {
    app.get(path, handleWorkerReadiness);
  }

  app.get("/metrics", async (c) => {
    const unauthorizedResponse = await unauthorizedMetricsResponse({
      c,
      serviceName: input.serviceName
    });

    if (unauthorizedResponse) {
      return unauthorizedResponse;
    }

    const config = c.get("config");
    const requestId = c.get("requestId");
    const hasHyperdrive = hyperdriveConfigured(c.env);
    let database: Record<string, unknown> = {
      configured: hasHyperdrive,
      required: config.requireHyperdrive,
      status: hasHyperdrive || !config.requireHyperdrive ? "pass" : "fail"
    };

    if (hasHyperdrive) {
      try {
        database = {
          ...database,
          ...(await readWorkerDatabaseReadinessFromPostgres({
            connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
            createPostgresClient: input.dependencies.createPostgresClient,
            serviceName: input.serviceName
          }))
        };
      } catch (error) {
        database = {
          configured: true,
          required: true,
          status: "fail"
        };
        console.error(
          JSON.stringify({
            error: "worker_metrics_database_readiness_failed",
            errorType: safeWorkerHealthErrorType(error),
            requestId,
            service: input.serviceName
          })
        );
      }
    }

    return c.json({
      database,
      edge: "cloudflare-workers",
      generatedAt: new Date().toISOString(),
      ok: true,
      releaseChannel: config.releaseChannel,
      requestId,
      service: input.serviceName,
      tenantDataQueryCache: config.tenantDataHyperdriveCacheDisabled ? "disabled" : "enabled"
    });
  });
}
