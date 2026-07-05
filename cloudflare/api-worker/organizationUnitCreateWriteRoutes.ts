import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerOrganizationUnitCreateWriteRoutesConfig = {
  organizationUnitCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerOrganizationUnitCreateWriteRoutesContext<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig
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

export type WorkerOrganizationUnitCreateWriteRoutesApp<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerOrganizationUnitCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerOrganizationUnitCreateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerOrganizationUnitCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type OrganizationUnitCreateWriteInput<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitCreateWriteRoutesDependencies,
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

export type WorkerOrganizationUnitCreateWriteRoutesOptions<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitCreateWriteRoutesDependencies,
  RequestBody,
  OrganizationUnit
> = {
  createOrganizationUnit(
    input: OrganizationUnitCreateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<OrganizationUnit>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerOrganizationUnitCreateWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardOrganizationUnitCreateWriteRoute<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig
>(input: {
  c: WorkerOrganizationUnitCreateWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_organization_unit_create_write_model_route_disabled",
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
  c: WorkerOrganizationUnitCreateWriteRoutesContext<WorkerOrganizationUnitCreateWriteRoutesConfig>,
  error: WorkerOrganizationUnitCreateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerOrganizationUnitCreateWriteRoutes<
  Config extends WorkerOrganizationUnitCreateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitCreateWriteRoutesDependencies,
  RequestBody,
  OrganizationUnit
>(
  app: WorkerOrganizationUnitCreateWriteRoutesApp<Config>,
  input: WorkerOrganizationUnitCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    OrganizationUnit
  >
): void {
  app.post("/api/enterprise/organization-units", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOrganizationUnitCreateWriteRoute({
      c,
      enabled: config.organizationUnitCreateWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const organizationUnit = await input.createOrganizationUnit({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json(
        {
          result: {
            organizationUnit
          },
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
          error: "organization_unit_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "organization_unit_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
