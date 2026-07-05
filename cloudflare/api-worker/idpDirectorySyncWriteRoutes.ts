import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIdpDirectorySyncWriteRoutesConfig = {
  idpDirectorySyncWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectorySyncWriteRoutesContext<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig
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

export type WorkerIdpDirectorySyncWriteRoutesApp<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectorySyncWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectorySyncWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectorySyncWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectorySyncWriteInput<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncWriteRoutesDependencies,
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
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerIdpDirectorySyncWriteRoutesOptions<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncWriteRoutesDependencies,
  RequestBody extends { mode: string },
  EnterpriseSnapshot,
  SyncRun extends { status: string }
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerIdpDirectorySyncWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  runIdpDirectorySync(
    input: IdpDirectorySyncWriteInput<Config, Dependencies, RequestBody>
  ): Promise<SyncRun>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerIdpDirectorySyncWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectorySyncWriteRoute<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig
>(
  c: WorkerIdpDirectorySyncWriteRoutesContext<Config>
): WorkerIdpDirectorySyncWriteGuardResult {
  const config = c.get("config");

  if (!config.idpDirectorySyncWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_sync_write_model_route_disabled",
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
  c: WorkerIdpDirectorySyncWriteRoutesContext<WorkerIdpDirectorySyncWriteRoutesConfig>,
  error: WorkerIdpDirectorySyncWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectorySyncWriteRoutes<
  Config extends WorkerIdpDirectorySyncWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncWriteRoutesDependencies,
  RequestBody extends { mode: string },
  EnterpriseSnapshot,
  SyncRun extends { status: string }
>(
  app: WorkerIdpDirectorySyncWriteRoutesApp<Config>,
  input: WorkerIdpDirectorySyncWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    EnterpriseSnapshot,
    SyncRun
  >
): void {
  app.post("/api/enterprise/security/idp-directory-sync", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectorySyncWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const syncRun = await input.runIdpDirectorySync({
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
          syncRun
        },
        requestBody.mode === "apply" && syncRun.status === "completed" ? 201 : 200
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_sync_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_sync_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
