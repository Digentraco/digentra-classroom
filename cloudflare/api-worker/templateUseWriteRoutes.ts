import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplateUseWriteRoutesConfig = {
  sessionTokenAudience: string;
  templateUseWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplateUseWriteRoutesContext<
  Config extends WorkerTemplateUseWriteRoutesConfig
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

export type WorkerTemplateUseWriteRoutesApp<
  Config extends WorkerTemplateUseWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTemplateUseWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplateUseWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTemplateUseWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplateUseWriteInput<
  Config extends WorkerTemplateUseWriteRoutesConfig,
  Dependencies extends WorkerTemplateUseWriteRoutesDependencies,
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

export type WorkerTemplateUseWriteRoutesOptions<
  Config extends WorkerTemplateUseWriteRoutesConfig,
  Dependencies extends WorkerTemplateUseWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplateUseWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  publicTemplate(template: Template): PublicTemplate;
  recordTemplateUse(
    input: TemplateUseWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Template>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTemplateUseGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTemplateUseWriteRoute<Config extends WorkerTemplateUseWriteRoutesConfig>(
  c: WorkerTemplateUseWriteRoutesContext<Config>
): WorkerTemplateUseGuardResult {
  const config = c.get("config");

  if (!config.templateUseWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_template_use_write_model_route_disabled",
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
  c: WorkerTemplateUseWriteRoutesContext<WorkerTemplateUseWriteRoutesConfig>,
  error: WorkerTemplateUseWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplateUseWriteRoutes<
  Config extends WorkerTemplateUseWriteRoutesConfig,
  Dependencies extends WorkerTemplateUseWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
>(
  app: WorkerTemplateUseWriteRoutesApp<Config>,
  input: WorkerTemplateUseWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Template,
    PublicTemplate
  >
): void {
  app.post("/api/enterprise/templates/:id/use", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplateUseWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const templateId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const template = await input.recordTemplateUse({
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

      return c.json({
        result: {
          template: input.publicTemplate(template)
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
          error: "template_use_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_use_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
