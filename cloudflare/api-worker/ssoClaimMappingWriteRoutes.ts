import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSsoClaimMappingWriteRoutesConfig = {
  sessionTokenAudience: string;
  ssoClaimMappingWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSsoClaimMappingWriteRoutesContext<
  Config extends WorkerSsoClaimMappingWriteRoutesConfig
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

export type WorkerSsoClaimMappingWriteRoutesApp<
  Config extends WorkerSsoClaimMappingWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSsoClaimMappingWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSsoClaimMappingWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSsoClaimMappingWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SsoClaimMappingWriteInput<
  Config extends WorkerSsoClaimMappingWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimMappingWriteRoutesDependencies,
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

export type WorkerSsoClaimMappingWriteRoutesOptions<
  Config extends WorkerSsoClaimMappingWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimMappingWriteRoutesDependencies,
  RequestBody,
  MappingResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerSsoClaimMappingWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  upsertSsoClaimMapping(
    input: SsoClaimMappingWriteInput<Config, Dependencies, RequestBody>
  ): Promise<MappingResult>;
};

type WorkerSsoClaimMappingWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardSsoClaimMappingWriteRoute<Config extends WorkerSsoClaimMappingWriteRoutesConfig>(
  c: WorkerSsoClaimMappingWriteRoutesContext<Config>
): WorkerSsoClaimMappingWriteGuardResult {
  const config = c.get("config");

  if (!config.ssoClaimMappingWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_sso_claim_mapping_write_model_route_disabled",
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
  c: WorkerSsoClaimMappingWriteRoutesContext<WorkerSsoClaimMappingWriteRoutesConfig>,
  error: WorkerSsoClaimMappingWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSsoClaimMappingWriteRoutes<
  Config extends WorkerSsoClaimMappingWriteRoutesConfig,
  Dependencies extends WorkerSsoClaimMappingWriteRoutesDependencies,
  RequestBody,
  MappingResult
>(
  app: WorkerSsoClaimMappingWriteRoutesApp<Config>,
  input: WorkerSsoClaimMappingWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    MappingResult
  >
): void {
  app.post("/api/enterprise/security/sso-claim-mappings", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSsoClaimMappingWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const mapping = await input.upsertSsoClaimMapping({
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

      return c.json({
        result: {
          mapping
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
          error: "sso_claim_mapping_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "sso_claim_mapping_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
