import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTemplateGovernanceWriteRoutesConfig = {
  sessionTokenAudience: string;
  templateGovernanceWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTemplateGovernanceWriteRoutesContext<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig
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

export type WorkerTemplateGovernanceWriteRoutesApp<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerTemplateGovernanceWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTemplateGovernanceWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerTemplateGovernanceWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TemplateGovernanceWriteInput<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig,
  Dependencies extends WorkerTemplateGovernanceWriteRoutesDependencies,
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

export type WorkerTemplateGovernanceWriteRoutesOptions<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig,
  Dependencies extends WorkerTemplateGovernanceWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTemplateGovernanceWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  publicTemplate(template: Template): PublicTemplate;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateTemplateGovernance(
    input: TemplateGovernanceWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Template>;
};

function guardTemplateGovernanceWriteRoute<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig
>(input: {
  c: WorkerTemplateGovernanceWriteRoutesContext<Config>;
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
  c: WorkerTemplateGovernanceWriteRoutesContext<WorkerTemplateGovernanceWriteRoutesConfig>,
  error: WorkerTemplateGovernanceWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTemplateGovernanceWriteRoutes<
  Config extends WorkerTemplateGovernanceWriteRoutesConfig,
  Dependencies extends WorkerTemplateGovernanceWriteRoutesDependencies,
  RequestBody,
  Template,
  PublicTemplate
>(
  app: WorkerTemplateGovernanceWriteRoutesApp<Config>,
  input: WorkerTemplateGovernanceWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Template,
    PublicTemplate
  >
): void {
  app.patch("/api/enterprise/templates/:id/governance", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTemplateGovernanceWriteRoute({
      c,
      disabledError: "worker_template_governance_write_model_route_disabled",
      enabled: config.templateGovernanceWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const templateId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const template = await input.updateTemplateGovernance({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        templateId,
        tenantExternalKey: guardResult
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
          error: "template_governance_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "template_governance_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
