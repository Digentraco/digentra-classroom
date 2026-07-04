import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentCreateWriteRoutesConfig = {
  assignmentCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentCreateWriteRoutesContext<
  Config extends WorkerAssignmentCreateWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
    [key: string]: unknown;
  };
  req: {
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerAssignmentCreateWriteRoutesApp<
  Config extends WorkerAssignmentCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAssignmentCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentCreateAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAssignmentCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentCreateInput<
  Config extends WorkerAssignmentCreateWriteRoutesConfig,
  Dependencies extends WorkerAssignmentCreateWriteRoutesDependencies,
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

export type WorkerAssignmentCreateWriteRoutesOptions<
  Config extends WorkerAssignmentCreateWriteRoutesConfig,
  Dependencies extends WorkerAssignmentCreateWriteRoutesDependencies,
  RequestBody,
  AssignmentResult
> = {
  createAssignment(
    input: AssignmentCreateInput<Config, Dependencies, RequestBody>
  ): Promise<AssignmentResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerAssignmentCreateAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAssignmentCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAssignmentCreateWriteRoute<
  Config extends WorkerAssignmentCreateWriteRoutesConfig
>(
  c: WorkerAssignmentCreateWriteRoutesContext<Config>
): WorkerAssignmentCreateGuardResult {
  const config = c.get("config");

  if (!config.assignmentCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_assignment_create_write_model_route_disabled",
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
  c: WorkerAssignmentCreateWriteRoutesContext<WorkerAssignmentCreateWriteRoutesConfig>,
  error: WorkerAssignmentCreateAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentCreateWriteRoutes<
  Config extends WorkerAssignmentCreateWriteRoutesConfig,
  Dependencies extends WorkerAssignmentCreateWriteRoutesDependencies,
  RequestBody,
  AssignmentResult
>(
  app: WorkerAssignmentCreateWriteRoutesApp<Config>,
  input: WorkerAssignmentCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AssignmentResult
  >
): void {
  app.post("/api/enterprise/assignments", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.createAssignment({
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

      return c.json({
        result,
        success: true
      }, 201);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "assignment_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
