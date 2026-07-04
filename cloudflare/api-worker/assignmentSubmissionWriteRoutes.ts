import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentSubmissionWriteRoutesConfig = {
  assignmentSubmissionWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentSubmissionWriteRoutesContext<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig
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

export type WorkerAssignmentSubmissionWriteRoutesApp<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAssignmentSubmissionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentSubmissionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAssignmentSubmissionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentSubmissionWriteInput<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionWriteRoutesDependencies,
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

export type WorkerAssignmentSubmissionWriteRoutesOptions<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionWriteRoutesDependencies,
  RequestBody,
  AssignmentSubmissionResult
> = {
  createAssignmentSubmission(
    input: AssignmentSubmissionWriteInput<Config, Dependencies, RequestBody>
  ): Promise<AssignmentSubmissionResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerAssignmentSubmissionWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAssignmentSubmissionGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAssignmentSubmissionWriteRoute<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig
>(
  c: WorkerAssignmentSubmissionWriteRoutesContext<Config>
): WorkerAssignmentSubmissionGuardResult {
  const config = c.get("config");

  if (!config.assignmentSubmissionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_assignment_submission_write_model_route_disabled",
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
  c: WorkerAssignmentSubmissionWriteRoutesContext<WorkerAssignmentSubmissionWriteRoutesConfig>,
  error: WorkerAssignmentSubmissionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentSubmissionWriteRoutes<
  Config extends WorkerAssignmentSubmissionWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionWriteRoutesDependencies,
  RequestBody,
  AssignmentSubmissionResult
>(
  app: WorkerAssignmentSubmissionWriteRoutesApp<Config>,
  input: WorkerAssignmentSubmissionWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AssignmentSubmissionResult
  >
): void {
  app.post("/api/enterprise/assignments/:id/submissions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentSubmissionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const assignmentId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.createAssignmentSubmission({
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
      }, 201);
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "assignment_submission_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_submission_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
