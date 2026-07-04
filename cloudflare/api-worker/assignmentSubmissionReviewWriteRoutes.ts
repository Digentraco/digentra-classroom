import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAssignmentSubmissionReviewWriteRoutesConfig = {
  assignmentSubmissionReviewWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAssignmentSubmissionReviewWriteRoutesContext<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig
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

export type WorkerAssignmentSubmissionReviewWriteRoutesApp<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAssignmentSubmissionReviewWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAssignmentSubmissionReviewWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerAssignmentSubmissionReviewWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AssignmentSubmissionReviewWriteInput<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionReviewWriteRoutesDependencies,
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
  submissionId: string;
  tenantExternalKey: string;
};

export type WorkerAssignmentSubmissionReviewWriteRoutesOptions<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionReviewWriteRoutesDependencies,
  RequestBody,
  AssignmentSubmissionReviewResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerAssignmentSubmissionReviewWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  reviewAssignmentSubmission(
    input: AssignmentSubmissionReviewWriteInput<Config, Dependencies, RequestBody>
  ): Promise<AssignmentSubmissionReviewResult>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAssignmentSubmissionReviewGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAssignmentSubmissionReviewWriteRoute<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig
>(
  c: WorkerAssignmentSubmissionReviewWriteRoutesContext<Config>
): WorkerAssignmentSubmissionReviewGuardResult {
  const config = c.get("config");

  if (!config.assignmentSubmissionReviewWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_assignment_submission_review_write_model_route_disabled",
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
  c: WorkerAssignmentSubmissionReviewWriteRoutesContext<
    WorkerAssignmentSubmissionReviewWriteRoutesConfig
  >,
  error: WorkerAssignmentSubmissionReviewWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAssignmentSubmissionReviewWriteRoutes<
  Config extends WorkerAssignmentSubmissionReviewWriteRoutesConfig,
  Dependencies extends WorkerAssignmentSubmissionReviewWriteRoutesDependencies,
  RequestBody,
  AssignmentSubmissionReviewResult
>(
  app: WorkerAssignmentSubmissionReviewWriteRoutesApp<Config>,
  input: WorkerAssignmentSubmissionReviewWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    AssignmentSubmissionReviewResult
  >
): void {
  app.post("/api/enterprise/submissions/:id/review", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAssignmentSubmissionReviewWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const submissionId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const result = await input.reviewAssignmentSubmission({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        submissionId,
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
          error: "assignment_submission_review_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "assignment_submission_review_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
