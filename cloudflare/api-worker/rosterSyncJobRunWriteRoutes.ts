import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRosterSyncJobRunWriteRoutesConfig = {
  rosterSyncJobRunWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRosterSyncJobRunWriteRoutesContext<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    param(key: "id"): string;
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerRosterSyncJobRunWriteRoutesApp<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerRosterSyncJobRunWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRosterSyncJobRunWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerRosterSyncJobRunWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RosterSyncJobRunWriteInput<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobRunWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  jobId: string;
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
};

type EnterpriseSnapshotReadInput<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobRunWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

type RosterSyncJobRunResult<ImportRun, SyncRun> = {
  importRun: ImportRun;
  syncRun: SyncRun;
};

export type WorkerRosterSyncJobRunWriteRoutesOptions<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobRunWriteRoutesDependencies,
  ImportRun,
  SyncRun,
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<unknown>;
  isAuthorizationError(error: unknown): WorkerRosterSyncJobRunWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string): string;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  runRosterSyncJob(
    input: RosterSyncJobRunWriteInput<Config, Dependencies>
  ): Promise<RosterSyncJobRunResult<ImportRun, SyncRun>>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerRosterSyncJobRunGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardRosterSyncJobRunWriteRoute<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig
>(
  c: WorkerRosterSyncJobRunWriteRoutesContext<Config>
): WorkerRosterSyncJobRunGuardResult {
  const config = c.get("config");

  if (!config.rosterSyncJobRunWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_roster_sync_job_run_write_model_route_disabled",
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
  c: WorkerRosterSyncJobRunWriteRoutesContext<
    WorkerRosterSyncJobRunWriteRoutesConfig
  >,
  error: WorkerRosterSyncJobRunWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerRosterSyncJobRunWriteRoutes<
  Config extends WorkerRosterSyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerRosterSyncJobRunWriteRoutesDependencies,
  ImportRun,
  SyncRun,
  EnterpriseSnapshot
>(
  app: WorkerRosterSyncJobRunWriteRoutesApp<Config>,
  input: WorkerRosterSyncJobRunWriteRoutesOptions<
    Config,
    Dependencies,
    ImportRun,
    SyncRun,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/roster/sync-jobs/:id/run", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRosterSyncJobRunWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      await input.inputFromRequest(c.req.raw);
      const jobId = input.pathParam(c.req.param("id"));
      const result = await input.runRosterSyncJob({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        jobId,
        now: input.now(),
        request: c.req.raw,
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

      return c.json({
        importRun: result.importRun,
        snapshot,
        success: true,
        syncRun: result.syncRun
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "roster_sync_job_run_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "roster_sync_job_run_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
