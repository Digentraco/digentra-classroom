import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerIdpDirectoryHardeningWriteRoutesConfig = {
  idpDirectoryHardeningWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerIdpDirectoryHardeningWriteRoutesContext<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig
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

export type WorkerIdpDirectoryHardeningWriteRoutesApp<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerIdpDirectoryHardeningWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerIdpDirectoryHardeningWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerIdpDirectoryHardeningWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type IdpDirectoryHardeningWriteInput<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryHardeningWriteRoutesDependencies,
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
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryHardeningWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerIdpDirectoryHardeningWriteRoutesOptions<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryHardeningWriteRoutesDependencies,
  RequestBody,
  Result extends Record<string, unknown>,
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  hardenIdpDirectoryReadiness(
    input: IdpDirectoryHardeningWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerIdpDirectoryHardeningWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerIdpDirectoryHardeningGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardIdpDirectoryHardeningWriteRoute<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig
>(
  c: WorkerIdpDirectoryHardeningWriteRoutesContext<Config>
): WorkerIdpDirectoryHardeningGuardResult {
  const config = c.get("config");

  if (!config.idpDirectoryHardeningWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_idp_directory_hardening_write_model_route_disabled",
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
  c: WorkerIdpDirectoryHardeningWriteRoutesContext<
    WorkerIdpDirectoryHardeningWriteRoutesConfig
  >,
  error: WorkerIdpDirectoryHardeningWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerIdpDirectoryHardeningWriteRoutes<
  Config extends WorkerIdpDirectoryHardeningWriteRoutesConfig,
  Dependencies extends WorkerIdpDirectoryHardeningWriteRoutesDependencies,
  RequestBody,
  Result extends Record<string, unknown>,
  EnterpriseSnapshot
>(
  app: WorkerIdpDirectoryHardeningWriteRoutesApp<Config>,
  input: WorkerIdpDirectoryHardeningWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/security/idp-directory-hardening", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardIdpDirectoryHardeningWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.hardenIdpDirectoryReadiness({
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

      return c.json({
        result: {
          ...result,
          snapshot
        },
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "idp_directory_hardening_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "idp_directory_hardening_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
