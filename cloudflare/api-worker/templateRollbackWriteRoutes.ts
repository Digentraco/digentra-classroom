import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplateRollbackWriteRoutesConfig = {
  sessionTokenAudience: string;
  templateRollbackWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplateRollbackWriteRoutesContext<
  Config extends WorkerTemplateRollbackWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
  req: {
    param(name: string): string | undefined;
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerTemplateRollbackWriteRoutesApp<
  Config extends WorkerTemplateRollbackWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTemplateRollbackWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplateRollbackWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTemplateRollbackWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplateRollbackWriteInput<
  Config extends WorkerTemplateRollbackWriteRoutesConfig,
  Dependencies extends WorkerTemplateRollbackWriteRoutesDependencies,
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
  templateId: string;
  tenantExternalKey: string;
};

type TemplateRollbackWriteResult<Template> = {
  lineage: Record<string, unknown>;
  template: Template;
};

export type WorkerTemplateRollbackWriteRoutesOptions<
  Config extends WorkerTemplateRollbackWriteRoutesConfig,
  Dependencies extends WorkerTemplateRollbackWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateRollbackWriteResult<Template>,
  Template,
  PublicTemplate
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplateRollbackWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  publicTemplate(template: Template): PublicTemplate;
  rollbackTemplate(
    input: TemplateRollbackWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTemplateRollbackGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTemplateRollbackWriteRoute<
  Config extends WorkerTemplateRollbackWriteRoutesConfig
>(
  c: WorkerTemplateRollbackWriteRoutesContext<Config>
): WorkerTemplateRollbackGuardResult {
  const config = c.get("config");

  if (!config.templateRollbackWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_template_rollback_write_model_route_disabled",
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
  c: WorkerTemplateRollbackWriteRoutesContext<WorkerTemplateRollbackWriteRoutesConfig>,
  error: WorkerTemplateRollbackWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplateRollbackWriteRoutes<
  Config extends WorkerTemplateRollbackWriteRoutesConfig,
  Dependencies extends WorkerTemplateRollbackWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateRollbackWriteResult<Template>,
  Template,
  PublicTemplate
>(
  app: WorkerTemplateRollbackWriteRoutesApp<Config>,
  input: WorkerTemplateRollbackWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result,
    Template,
    PublicTemplate
  >
): void {
  app.post("/api/enterprise/templates/:id/rollback", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplateRollbackWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const templateId = input.pathParam(c.req.param("id"));
      const result = await input.rollbackTemplate({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        templateId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const publicTemplate = input.publicTemplate(result.template);

      return c.json({
        result: {
          lineage: {
            ...result.lineage,
            template: publicTemplate
          },
          template: publicTemplate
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
          error: "template_rollback_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_rollback_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
