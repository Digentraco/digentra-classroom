import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAccessReviewCompletionWriteRoutesConfig = {
  accessReviewCompletionWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAccessReviewCompletionWriteRoutesContext<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig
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

export type WorkerAccessReviewCompletionWriteRoutesApp<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAccessReviewCompletionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAccessReviewCompletionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAccessReviewCompletionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AccessReviewCompletionWriteInput<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCompletionWriteRoutesDependencies,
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
  reviewId: string;
  tenantExternalKey: string;
};

export type WorkerAccessReviewCompletionWriteRoutesOptions<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCompletionWriteRoutesDependencies,
  RequestBody,
  Review
> = {
  completeAccessReview(
    input: AccessReviewCompletionWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Review>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerAccessReviewCompletionWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAccessReviewCompletionWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAccessReviewCompletionWriteRoute<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig
>(
  c: WorkerAccessReviewCompletionWriteRoutesContext<Config>
): WorkerAccessReviewCompletionWriteGuardResult {
  const config = c.get("config");

  if (!config.accessReviewCompletionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_access_review_completion_write_model_route_disabled",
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
  c: WorkerAccessReviewCompletionWriteRoutesContext<WorkerAccessReviewCompletionWriteRoutesConfig>,
  error: WorkerAccessReviewCompletionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAccessReviewCompletionWriteRoutes<
  Config extends WorkerAccessReviewCompletionWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCompletionWriteRoutesDependencies,
  RequestBody,
  Review
>(
  app: WorkerAccessReviewCompletionWriteRoutesApp<Config>,
  input: WorkerAccessReviewCompletionWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Review
  >
): void {
  app.post("/api/enterprise/access-control/reviews/:id/complete", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAccessReviewCompletionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const reviewId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const review = await input.completeAccessReview({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        reviewId,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result: {
          review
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
          error: "access_review_completion_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "access_review_completion_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
