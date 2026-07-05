import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIdpDirectoryEventRetryWriteRoutesConfig = {
  idpDirectoryEventRetryWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectoryEventRetryWriteRoutesContext<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    param(key: "eventId"): string;
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerIdpDirectoryEventRetryWriteRoutesApp<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectoryEventRetryWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectoryEventRetryWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectoryEventRetryWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectoryEventRetryWriteInput<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryEventRetryWriteRoutesDependencies,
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
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryEventRetryWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

type IdpDirectoryEventRetryResult<Event, Job, SyncRun> = {
  event: Event;
  job: Job;
  syncRun: SyncRun;
};

export type WorkerIdpDirectoryEventRetryWriteRoutesOptions<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryEventRetryWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot,
  Event extends { status: string },
  Job,
  SyncRun
> = {
  dependencies: Dependencies;
  inputFromEventIdParam(eventIdParam: string): RequestBody;
  isAuthorizationError(
    error: unknown
  ): WorkerIdpDirectoryEventRetryWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  runIdpDirectoryEventRetry(
    input: IdpDirectoryEventRetryWriteInput<Config, Dependencies, RequestBody>
  ): Promise<IdpDirectoryEventRetryResult<Event, Job, SyncRun>>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerIdpDirectoryEventRetryGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectoryEventRetryWriteRoute<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig
>(
  c: WorkerIdpDirectoryEventRetryWriteRoutesContext<Config>
): WorkerIdpDirectoryEventRetryGuardResult {
  const config = c.get("config");

  if (!config.idpDirectoryEventRetryWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_event_retry_write_model_route_disabled",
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
  c: WorkerIdpDirectoryEventRetryWriteRoutesContext<
    WorkerIdpDirectoryEventRetryWriteRoutesConfig
  >,
  error: WorkerIdpDirectoryEventRetryWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectoryEventRetryWriteRoutes<
  Config extends WorkerIdpDirectoryEventRetryWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryEventRetryWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot,
  Event extends { status: string },
  Job,
  SyncRun
>(
  app: WorkerIdpDirectoryEventRetryWriteRoutesApp<Config>,
  input: WorkerIdpDirectoryEventRetryWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    EnterpriseSnapshot,
    Event,
    Job,
    SyncRun
  >
): void {
  app.post("/api/enterprise/security/idp-directory-sync/events/:eventId/retry", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectoryEventRetryWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = input.inputFromEventIdParam(c.req.param("eventId"));
      const result = await input.runIdpDirectoryEventRetry({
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
        result.event.status === "completed" ? 200 : 202
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_event_retry_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_event_retry_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
