import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIdpDirectorySyncJobWriteRoutesConfig = {
  idpDirectorySyncJobWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectorySyncJobWriteRoutesContext<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig
> = {
  env: {
    ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY?: string;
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

export type WorkerIdpDirectorySyncJobWriteRoutesApp<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectorySyncJobWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectorySyncJobWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectorySyncJobWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectorySyncJobWriteInput<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobWriteRoutesDependencies,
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
  webhookSecretEncryptionKey?: string;
};

type EnterpriseSnapshotReadInput<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerIdpDirectorySyncJobWriteRoutesOptions<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerIdpDirectorySyncJobWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  upsertIdpDirectorySyncJob(
    input: IdpDirectorySyncJobWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

type WorkerIdpDirectorySyncJobGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectorySyncJobWriteRoute<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig
>(
  c: WorkerIdpDirectorySyncJobWriteRoutesContext<Config>
): WorkerIdpDirectorySyncJobGuardResult {
  const config = c.get("config");

  if (!config.idpDirectorySyncJobWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_sync_job_write_model_route_disabled",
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
  c: WorkerIdpDirectorySyncJobWriteRoutesContext<
    WorkerIdpDirectorySyncJobWriteRoutesConfig
  >,
  error: WorkerIdpDirectorySyncJobWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectorySyncJobWriteRoutes<
  Config extends WorkerIdpDirectorySyncJobWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectorySyncJobWriteRoutesDependencies,
  RequestBody,
  EnterpriseSnapshot
>(
  app: WorkerIdpDirectorySyncJobWriteRoutesApp<Config>,
  input: WorkerIdpDirectorySyncJobWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/security/idp-directory-sync/jobs", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectorySyncJobWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);

      await input.upsertIdpDirectorySyncJob({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey,
        webhookSecretEncryptionKey: c.env.ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY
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
          success: true
        },
        201
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_sync_job_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_sync_job_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
