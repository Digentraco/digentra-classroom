import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerImplementationReadRoutesConfig = {
  implementationReadinessReadModelEnabled: boolean;
  launchEvidenceReadModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerImplementationReadRoutesContext<
  Config extends WorkerImplementationReadRoutesConfig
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

export type WorkerImplementationReadRoutesApp<
  Config extends WorkerImplementationReadRoutesConfig
> = {
  get(
    path: string,
    handler: (c: WorkerImplementationReadRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerImplementationReadAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerImplementationReadRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ImplementationReadInput<
  Config extends WorkerImplementationReadRoutesConfig,
  Dependencies extends WorkerImplementationReadRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerImplementationReadRoutesOptions<
  Config extends WorkerImplementationReadRoutesConfig,
  Dependencies extends WorkerImplementationReadRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerImplementationReadAuthorizationError | undefined;
  now(): Date;
  readImplementationReadiness(input: ImplementationReadInput<Config, Dependencies>): Promise<unknown>;
  readLaunchEvidence(
    input: ImplementationReadInput<Config, Dependencies> & {
      generatedAt: Date;
    }
  ): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardImplementationReadRoute<Config extends WorkerImplementationReadRoutesConfig>(input: {
  c: WorkerImplementationReadRoutesContext<Config>;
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
  c: WorkerImplementationReadRoutesContext<WorkerImplementationReadRoutesConfig>,
  error: WorkerImplementationReadAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerImplementationReadRoutes<
  Config extends WorkerImplementationReadRoutesConfig,
  Dependencies extends WorkerImplementationReadRoutesDependencies
>(
  app: WorkerImplementationReadRoutesApp<Config>,
  input: WorkerImplementationReadRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/implementation-readiness", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardImplementationReadRoute({
      c,
      disabledError: "worker_implementation_readiness_read_model_route_disabled",
      enabled: config.implementationReadinessReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const readiness = await input.readImplementationReadiness({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult
      });

      return c.json({
        readiness,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "implementation_readiness_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "implementation_readiness_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.get("/api/enterprise/implementation/launch-evidence", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardImplementationReadRoute({
      c,
      disabledError: "worker_launch_evidence_read_model_route_disabled",
      enabled: config.launchEvidenceReadModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const packet = await input.readLaunchEvidence({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: input.now(),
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
          error: "launch_evidence_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "launch_evidence_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
