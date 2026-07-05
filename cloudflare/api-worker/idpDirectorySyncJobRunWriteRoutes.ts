import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIdpDirectorySyncJobRunWriteRoutesConfig = {
  idpDirectorySyncJobRunWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectorySyncJobRunWriteRoutesContext<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    param(key: "jobId"): string;
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerIdpDirectorySyncJobRunWriteRoutesApp<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectorySyncJobRunWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectorySyncJobRunWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectorySyncJobRunWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectorySyncJobRunWriteInput<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobRunWriteRoutesDependencies,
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
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobRunWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

type IdpDirectorySyncJobRunResult<Event, Job, SyncRun> = {
  event: Event;
  job: Job;
  syncRun: SyncRun;
};

export type WorkerIdpDirectorySyncJobRunWriteRoutesOptions<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobRunWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot,
  Event,
  Job,
  SyncRun extends { status: string }
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request, jobIdParam: string): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerIdpDirectorySyncJobRunWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  runIdpDirectorySyncJob(
    input: IdpDirectorySyncJobRunWriteInput<Config, Dependencies, RequestBody>
  ): Promise<IdpDirectorySyncJobRunResult<Event, Job, SyncRun>>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerIdpDirectorySyncJobRunGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectorySyncJobRunWriteRoute<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig
>(
  c: WorkerIdpDirectorySyncJobRunWriteRoutesContext<Config>
): WorkerIdpDirectorySyncJobRunGuardResult {
  const config = c.get("config");

  if (!config.idpDirectorySyncJobRunWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_sync_job_run_write_model_route_disabled",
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
  c: WorkerIdpDirectorySyncJobRunWriteRoutesContext<
    WorkerIdpDirectorySyncJobRunWriteRoutesConfig
  >,
  error: WorkerIdpDirectorySyncJobRunWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectorySyncJobRunWriteRoutes<
  Config extends WorkerIdpDirectorySyncJobRunWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobRunWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot,
  Event,
  Job,
  SyncRun extends { status: string }
>(
  app: WorkerIdpDirectorySyncJobRunWriteRoutesApp<Config>,
  input: WorkerIdpDirectorySyncJobRunWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    EnterpriseSnapshot,
    Event,
    Job,
    SyncRun
  >
): void {
  app.post("/api/enterprise/security/idp-directory-sync/jobs/:jobId/run", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectorySyncJobRunWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw, c.req.param("jobId"));
      const result = await input.runIdpDirectorySyncJob({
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
          event: result.event,
          job: result.job,
          snapshot,
          success: true,
          syncRun: result.syncRun
        },
        result.syncRun.status === "completed" ? 201 : 200
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_sync_job_run_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_sync_job_run_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
