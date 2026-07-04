import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentLmsSyncWriteRoutesConfig = {
  assignmentLmsSyncWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentLmsSyncWriteRoutesContext<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig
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

export type WorkerAssignmentLmsSyncWriteRoutesApp<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAssignmentLmsSyncWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentLmsSyncWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAssignmentLmsSyncWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentLmsSyncWriteInput<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig,
  Dependencies extends WorkerAssignmentLmsSyncWriteRoutesDependencies,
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

export type WorkerAssignmentLmsSyncWriteRoutesOptions<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig,
  Dependencies extends WorkerAssignmentLmsSyncWriteRoutesDependencies,
  RequestBody,
  AssignmentLmsSyncResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerAssignmentLmsSyncWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  syncAssignmentToLms(
    input: AssignmentLmsSyncWriteInput<Config, Dependencies, RequestBody>
  ): Promise<AssignmentLmsSyncResult>;
};

type WorkerAssignmentLmsSyncGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAssignmentLmsSyncWriteRoute<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig
>(
  c: WorkerAssignmentLmsSyncWriteRoutesContext<Config>
): WorkerAssignmentLmsSyncGuardResult {
  const config = c.get("config");

  if (!config.assignmentLmsSyncWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_assignment_lms_sync_write_model_route_disabled",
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
  c: WorkerAssignmentLmsSyncWriteRoutesContext<WorkerAssignmentLmsSyncWriteRoutesConfig>,
  error: WorkerAssignmentLmsSyncWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentLmsSyncWriteRoutes<
  Config extends WorkerAssignmentLmsSyncWriteRoutesConfig,
  Dependencies extends WorkerAssignmentLmsSyncWriteRoutesDependencies,
  RequestBody,
  AssignmentLmsSyncResult
>(
  app: WorkerAssignmentLmsSyncWriteRoutesApp<Config>,
  input: WorkerAssignmentLmsSyncWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AssignmentLmsSyncResult
  >
): void {
  app.post("/api/enterprise/assignments/:id/lms-sync", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentLmsSyncWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const assignmentId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.syncAssignmentToLms({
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
          error: "assignment_lms_sync_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_lms_sync_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
