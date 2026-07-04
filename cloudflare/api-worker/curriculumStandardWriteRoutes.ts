import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerCurriculumStandardWriteRoutesConfig = {
  curriculumStandardWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerCurriculumStandardWriteRoutesContext<
  Config extends WorkerCurriculumStandardWriteRoutesConfig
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

export type WorkerCurriculumStandardWriteRoutesApp<
  Config extends WorkerCurriculumStandardWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerCurriculumStandardWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
  patch(
    path: string,
    handler: (
      c: WorkerCurriculumStandardWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerCurriculumStandardWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerCurriculumStandardWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type CurriculumStandardWriteInput<
  Config extends WorkerCurriculumStandardWriteRoutesConfig,
  Dependencies extends WorkerCurriculumStandardWriteRoutesDependencies,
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

type CurriculumStandardUpdateInput<
  Config extends WorkerCurriculumStandardWriteRoutesConfig,
  Dependencies extends WorkerCurriculumStandardWriteRoutesDependencies,
  RequestBody
> = CurriculumStandardWriteInput<Config, Dependencies, RequestBody> & {
  standardId: string;
};

export type WorkerCurriculumStandardWriteRoutesOptions<
  Config extends WorkerCurriculumStandardWriteRoutesConfig,
  Dependencies extends WorkerCurriculumStandardWriteRoutesDependencies,
  RequestBody,
  Standard = unknown
> = {
  createCurriculumStandard(
    input: CurriculumStandardWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Standard>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerCurriculumStandardWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateCurriculumStandard(
    input: CurriculumStandardUpdateInput<Config, Dependencies, RequestBody>
  ): Promise<Standard>;
};

function guardCurriculumStandardWriteRoute<
  Config extends WorkerCurriculumStandardWriteRoutesConfig
>(input: {
  c: WorkerCurriculumStandardWriteRoutesContext<Config>;
  disabledError: string;
  enabled: boolean;
}): Response | Promise<Response> | string {
  if (!input.enabled) {
    return input.c.json(
      {
        error: input.disabledError,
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
  c: WorkerCurriculumStandardWriteRoutesContext<WorkerCurriculumStandardWriteRoutesConfig>,
  error: WorkerCurriculumStandardWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerCurriculumStandardWriteRoutes<
  Config extends WorkerCurriculumStandardWriteRoutesConfig,
  Dependencies extends WorkerCurriculumStandardWriteRoutesDependencies,
  RequestBody,
  Standard = unknown
>(
  app: WorkerCurriculumStandardWriteRoutesApp<Config>,
  input: WorkerCurriculumStandardWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Standard
  >
): void {
  app.post("/api/enterprise/curriculum/standards", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardCurriculumStandardWriteRoute({
      c,
      disabledError: "worker_curriculum_standard_write_model_route_disabled",
      enabled: config.curriculumStandardWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const standard = await input.createCurriculumStandard({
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
            standard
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
          error: "curriculum_standard_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "curriculum_standard_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.patch("/api/enterprise/curriculum/standards/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardCurriculumStandardWriteRoute({
      c,
      disabledError: "worker_curriculum_standard_write_model_route_disabled",
      enabled: config.curriculumStandardWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const standard = await input.updateCurriculumStandard({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        standardId: input.pathParam(c.req.param("id")),
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          standard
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
          error: "curriculum_standard_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "curriculum_standard_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
