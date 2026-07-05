import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRosterSyncJobWriteRoutesConfig = {
  rosterSyncJobWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRosterSyncJobWriteRoutesContext<
  Config extends WorkerRosterSyncJobWriteRoutesConfig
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

export type WorkerRosterSyncJobWriteRoutesApp<
  Config extends WorkerRosterSyncJobWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerRosterSyncJobWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRosterSyncJobWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerRosterSyncJobWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RosterSyncJobWriteInput<
  Config extends WorkerRosterSyncJobWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobWriteRoutesDependencies,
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

type EnterpriseSnapshotReadInput<
  Config extends WorkerRosterSyncJobWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerRosterSyncJobWriteRoutesOptions<
  Config extends WorkerRosterSyncJobWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobWriteRoutesDependencies,
  RequestBody extends { id?: unknown },
  RosterSyncJob,
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerRosterSyncJobWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  upsertRosterSyncJob(
    input: RosterSyncJobWriteInput<Config, Dependencies, RequestBody>
  ): Promise<RosterSyncJob>;
};

type WorkerRosterSyncJobGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardRosterSyncJobWriteRoute<
  Config extends WorkerRosterSyncJobWriteRoutesConfig
>(
  c: WorkerRosterSyncJobWriteRoutesContext<Config>
): WorkerRosterSyncJobGuardResult {
  const config = c.get("config");

  if (!config.rosterSyncJobWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_roster_sync_job_write_model_route_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!config.tenantDataHyperdriveCacheDisabled) {
    return {
      response: c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  if (!hyperdriveConfigured(c.env)) {
    return {
      response: c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      ),
      status: "blocked"
    };
  }

  const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

  if (!tenantExternalKey) {
    return {
      response: c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      ),
      status: "blocked"
    };
  }

  return {
    status: "allowed",
    tenantExternalKey
  };
}

function authorizationErrorResponse(
  c: WorkerRosterSyncJobWriteRoutesContext<WorkerRosterSyncJobWriteRoutesConfig>,
  error: WorkerRosterSyncJobWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerRosterSyncJobWriteRoutes<
  Config extends WorkerRosterSyncJobWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobWriteRoutesDependencies,
  RequestBody extends { id?: unknown },
  RosterSyncJob,
  EnterpriseSnapshot
>(
  app: WorkerRosterSyncJobWriteRoutesApp<Config>,
  input: WorkerRosterSyncJobWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    RosterSyncJob,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/roster/sync-jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRosterSyncJobWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const syncJob = await input.upsertRosterSyncJob({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const snapshot = await input.readEnterpriseSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: input.dependencies,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          snapshot,
          success: true,
          syncJob
        },
        requestBody.id ? 200 : 201
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "roster_sync_job_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "roster_sync_job_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
