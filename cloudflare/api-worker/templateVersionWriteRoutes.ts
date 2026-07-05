import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplateVersionWriteRoutesConfig = {
  sessionTokenAudience: string;
  templateVersionWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplateVersionWriteRoutesContext<
  Config extends WorkerTemplateVersionWriteRoutesConfig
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

export type WorkerTemplateVersionWriteRoutesApp<
  Config extends WorkerTemplateVersionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTemplateVersionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplateVersionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTemplateVersionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplateVersionWriteInput<
  Config extends WorkerTemplateVersionWriteRoutesConfig,
  Dependencies extends WorkerTemplateVersionWriteRoutesDependencies,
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

type TemplateVersionWriteResult<Template> = {
  adminNotification: unknown;
  approval: unknown;
  lineage: Record<string, unknown>;
  reviewTask: unknown;
  template: Template;
};

export type WorkerTemplateVersionWriteRoutesOptions<
  Config extends WorkerTemplateVersionWriteRoutesConfig,
  Dependencies extends WorkerTemplateVersionWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateVersionWriteResult<Template>,
  Template,
  PublicTemplate
> = {
  createTemplateVersion(
    input: TemplateVersionWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplateVersionWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  publicTemplate(template: Template): PublicTemplate;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTemplateVersionGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTemplateVersionWriteRoute<
  Config extends WorkerTemplateVersionWriteRoutesConfig
>(
  c: WorkerTemplateVersionWriteRoutesContext<Config>
): WorkerTemplateVersionGuardResult {
  const config = c.get("config");

  if (!config.templateVersionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_template_version_write_model_route_disabled",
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
  c: WorkerTemplateVersionWriteRoutesContext<WorkerTemplateVersionWriteRoutesConfig>,
  error: WorkerTemplateVersionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplateVersionWriteRoutes<
  Config extends WorkerTemplateVersionWriteRoutesConfig,
  Dependencies extends WorkerTemplateVersionWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateVersionWriteResult<Template>,
  Template,
  PublicTemplate
>(
  app: WorkerTemplateVersionWriteRoutesApp<Config>,
  input: WorkerTemplateVersionWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result,
    Template,
    PublicTemplate
  >
): void {
  app.post("/api/enterprise/templates/:id/versions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplateVersionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const templateId = input.pathParam(c.req.param("id"));
      const result = await input.createTemplateVersion({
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

      return c.json(
        {
          result: {
            adminNotification: result.adminNotification,
            approval: result.approval,
            lineage: {
              ...result.lineage,
              template: publicTemplate
            },
            reviewTask: result.reviewTask,
            template: publicTemplate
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
          error: "template_version_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_version_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
