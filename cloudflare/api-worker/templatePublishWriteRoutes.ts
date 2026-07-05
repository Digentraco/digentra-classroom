import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplatePublishWriteRoutesConfig = {
  sessionTokenAudience: string;
  templatePublishWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplatePublishWriteRoutesContext<
  Config extends WorkerTemplatePublishWriteRoutesConfig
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

export type WorkerTemplatePublishWriteRoutesApp<
  Config extends WorkerTemplatePublishWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTemplatePublishWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplatePublishWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTemplatePublishWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplatePublishWriteInput<
  Config extends WorkerTemplatePublishWriteRoutesConfig,
  Dependencies extends WorkerTemplatePublishWriteRoutesDependencies,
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

export type WorkerTemplatePublishWriteRoutesOptions<
  Config extends WorkerTemplatePublishWriteRoutesConfig,
  Dependencies extends WorkerTemplatePublishWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplatePublishWriteAuthorizationError | undefined;
  now(): Date;
  publicTemplate(template: Template): PublicTemplate;
  publishTemplate(
    input: TemplatePublishWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Template>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTemplatePublishGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTemplatePublishWriteRoute<
  Config extends WorkerTemplatePublishWriteRoutesConfig
>(
  c: WorkerTemplatePublishWriteRoutesContext<Config>
): WorkerTemplatePublishGuardResult {
  const config = c.get("config");

  if (!config.templatePublishWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_template_publish_write_model_route_disabled",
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
  c: WorkerTemplatePublishWriteRoutesContext<WorkerTemplatePublishWriteRoutesConfig>,
  error: WorkerTemplatePublishWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplatePublishWriteRoutes<
  Config extends WorkerTemplatePublishWriteRoutesConfig,
  Dependencies extends WorkerTemplatePublishWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
>(
  app: WorkerTemplatePublishWriteRoutesApp<Config>,
  input: WorkerTemplatePublishWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Template,
    PublicTemplate
  >
): void {
  app.post("/api/enterprise/templates", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplatePublishWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const template = await input.publishTemplate({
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

      return c.json(
        {
          result: {
            template: input.publicTemplate(template)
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
          error: "template_publish_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_publish_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
