import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplateAssignmentWriteRoutesConfig = {
  sessionTokenAudience: string;
  templateAssignmentWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplateAssignmentWriteRoutesContext<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig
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

export type WorkerTemplateAssignmentWriteRoutesApp<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTemplateAssignmentWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplateAssignmentWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTemplateAssignmentWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplateAssignmentWriteInput<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig,
  Dependencies extends WorkerTemplateAssignmentWriteRoutesDependencies,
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

type TemplateAssignmentWriteResult<Template> = {
  assignment: unknown;
  blockers: unknown[];
  status: string;
  template: Template;
  warnings: unknown[];
};

export type WorkerTemplateAssignmentWriteRoutesOptions<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig,
  Dependencies extends WorkerTemplateAssignmentWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateAssignmentWriteResult<Template>,
  Template,
  PublicTemplate
> = {
  assignTemplate(
    input: TemplateAssignmentWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Result>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplateAssignmentWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  publicTemplate(template: Template): PublicTemplate;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTemplateAssignmentGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTemplateAssignmentWriteRoute<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig
>(
  c: WorkerTemplateAssignmentWriteRoutesContext<Config>
): WorkerTemplateAssignmentGuardResult {
  const config = c.get("config");

  if (!config.templateAssignmentWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_template_assignment_write_model_route_disabled",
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
  c: WorkerTemplateAssignmentWriteRoutesContext<WorkerTemplateAssignmentWriteRoutesConfig>,
  error: WorkerTemplateAssignmentWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplateAssignmentWriteRoutes<
  Config extends WorkerTemplateAssignmentWriteRoutesConfig,
  Dependencies extends WorkerTemplateAssignmentWriteRoutesDependencies,
  RequestBody,
  Result extends TemplateAssignmentWriteResult<Template>,
  Template,
  PublicTemplate
>(
  app: WorkerTemplateAssignmentWriteRoutesApp<Config>,
  input: WorkerTemplateAssignmentWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Result,
    Template,
    PublicTemplate
  >
): void {
  app.post("/api/enterprise/templates/:id/assign", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplateAssignmentWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const templateId = input.pathParam(c.req.param("id"));
      const result = await input.assignTemplate({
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
            assignment: result.assignment,
            blockers: result.blockers,
            status: result.status,
            template: publicTemplate,
            warnings: result.warnings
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
          error: "template_assignment_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_assignment_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
