import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerOrganizationUnitUpdateWriteRoutesConfig = {
  organizationUnitUpdateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerOrganizationUnitUpdateWriteRoutesContext<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    raw: Request;
    param(name: string): string | undefined;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerOrganizationUnitUpdateWriteRoutesApp<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerOrganizationUnitUpdateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerOrganizationUnitUpdateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerOrganizationUnitUpdateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type OrganizationUnitUpdateWriteInput<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitUpdateWriteRoutesDependencies,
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
  unitExternalKey: string;
};

export type WorkerOrganizationUnitUpdateWriteRoutesOptions<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitUpdateWriteRoutesDependencies,
  RequestBody
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerOrganizationUnitUpdateWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateOrganizationUnit(
    input: OrganizationUnitUpdateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<unknown>;
};

function guardOrganizationUnitUpdateWriteRoute<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig
>(input: {
  c: WorkerOrganizationUnitUpdateWriteRoutesContext<Config>;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: "worker_organization_unit_update_write_model_route_disabled",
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
  c: WorkerOrganizationUnitUpdateWriteRoutesContext<WorkerOrganizationUnitUpdateWriteRoutesConfig>,
  error: WorkerOrganizationUnitUpdateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerOrganizationUnitUpdateWriteRoutes<
  Config extends WorkerOrganizationUnitUpdateWriteRoutesConfig,
  Dependencies extends WorkerOrganizationUnitUpdateWriteRoutesDependencies,
  RequestBody
>(
  app: WorkerOrganizationUnitUpdateWriteRoutesApp<Config>,
  input: WorkerOrganizationUnitUpdateWriteRoutesOptions<Config, Dependencies, RequestBody>
): void {
  app.patch("/api/enterprise/organization-units/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardOrganizationUnitUpdateWriteRoute({
      c,
      enabled: config.organizationUnitUpdateWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const unitExternalKey = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const organizationUnit = await input.updateOrganizationUnit({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult,
        unitExternalKey
      });

      return c.json({
        result: {
          organizationUnit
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
          error: "organization_unit_update_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "organization_unit_update_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
