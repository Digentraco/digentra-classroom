import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentDeliveryWriteRoutesConfig = {
  assignmentDeliveryWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentDeliveryWriteRoutesContext<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig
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

export type WorkerAssignmentDeliveryWriteRoutesApp<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAssignmentDeliveryWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentDeliveryWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAssignmentDeliveryWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentDeliveryWriteInput<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig,
  Dependencies extends WorkerAssignmentDeliveryWriteRoutesDependencies,
  RequestBody
> = {
  assignmentId: string;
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

export type WorkerAssignmentDeliveryWriteRoutesOptions<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig,
  Dependencies extends WorkerAssignmentDeliveryWriteRoutesDependencies,
  RequestBody,
  AssignmentDeliveryResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerAssignmentDeliveryWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateAssignmentDelivery(
    input: AssignmentDeliveryWriteInput<Config, Dependencies, RequestBody>
  ): Promise<AssignmentDeliveryResult>;
};

type WorkerAssignmentDeliveryGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAssignmentDeliveryWriteRoute<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig
>(
  c: WorkerAssignmentDeliveryWriteRoutesContext<Config>
): WorkerAssignmentDeliveryGuardResult {
  const config = c.get("config");

  if (!config.assignmentDeliveryWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_assignment_delivery_write_model_route_disabled",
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
  c: WorkerAssignmentDeliveryWriteRoutesContext<WorkerAssignmentDeliveryWriteRoutesConfig>,
  error: WorkerAssignmentDeliveryWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentDeliveryWriteRoutes<
  Config extends WorkerAssignmentDeliveryWriteRoutesConfig,
  Dependencies extends WorkerAssignmentDeliveryWriteRoutesDependencies,
  RequestBody,
  AssignmentDeliveryResult
>(
  app: WorkerAssignmentDeliveryWriteRoutesApp<Config>,
  input: WorkerAssignmentDeliveryWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AssignmentDeliveryResult
  >
): void {
  app.post("/api/enterprise/assignments/:id/delivery", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentDeliveryWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const assignmentId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.updateAssignmentDelivery({
        assignmentId,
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
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "assignment_delivery_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_delivery_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
