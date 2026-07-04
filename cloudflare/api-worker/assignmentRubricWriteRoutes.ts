import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentRubricWriteRoutesConfig = {
  assignmentRubricWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentRubricWriteRoutesContext<
  Config extends WorkerAssignmentRubricWriteRoutesConfig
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

export type WorkerAssignmentRubricWriteRoutesApp<
  Config extends WorkerAssignmentRubricWriteRoutesConfig
> = {
  put(
    path: string,
    handler: (
      c: WorkerAssignmentRubricWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentRubricWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAssignmentRubricWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentRubricWriteInput<
  Config extends WorkerAssignmentRubricWriteRoutesConfig,
  Dependencies extends WorkerAssignmentRubricWriteRoutesDependencies
> = {
  assignmentId: string;
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestBody: unknown;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerAssignmentRubricWriteRoutesOptions<
  Config extends WorkerAssignmentRubricWriteRoutesConfig,
  Dependencies extends WorkerAssignmentRubricWriteRoutesDependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerAssignmentRubricWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  rubricInputFromRequest(request: Request): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
  upsertAssignmentRubric(
    input: AssignmentRubricWriteInput<Config, Dependencies>
  ): Promise<unknown>;
};

function guardAssignmentRubricWriteRoute<Config extends WorkerAssignmentRubricWriteRoutesConfig>(input: {
  c: WorkerAssignmentRubricWriteRoutesContext<Config>;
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
  c: WorkerAssignmentRubricWriteRoutesContext<WorkerAssignmentRubricWriteRoutesConfig>,
  error: WorkerAssignmentRubricWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentRubricWriteRoutes<
  Config extends WorkerAssignmentRubricWriteRoutesConfig,
  Dependencies extends WorkerAssignmentRubricWriteRoutesDependencies
>(
  app: WorkerAssignmentRubricWriteRoutesApp<Config>,
  input: WorkerAssignmentRubricWriteRoutesOptions<Config, Dependencies>
): void {
  app.put("/api/enterprise/assignments/:id/rubric", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentRubricWriteRoute({
      c,
      disabledError: "worker_assignment_rubric_write_model_route_disabled",
      enabled: config.assignmentRubricWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const result = await input.upsertAssignmentRubric({
        assignmentId: input.pathParam(c.req.param("id")),
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody: await input.rubricInputFromRequest(c.req.raw),
        requestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "assignment_rubric_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_rubric_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
