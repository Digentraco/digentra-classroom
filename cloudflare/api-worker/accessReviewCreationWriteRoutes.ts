import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerAccessReviewCreationWriteRoutesConfig = {
  accessReviewCreationWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerAccessReviewCreationWriteRoutesContext<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig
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

export type WorkerAccessReviewCreationWriteRoutesApp<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerAccessReviewCreationWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerAccessReviewCreationWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerAccessReviewCreationWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type AccessReviewCreationWriteInput<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCreationWriteRoutesDependencies,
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

export type WorkerAccessReviewCreationWriteRoutesOptions<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCreationWriteRoutesDependencies,
  RequestBody,
  Review
> = {
  createAccessReview(
    input: AccessReviewCreationWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Review>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerAccessReviewCreationWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerAccessReviewCreationGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardAccessReviewCreationWriteRoute<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig
>(
  c: WorkerAccessReviewCreationWriteRoutesContext<Config>
): WorkerAccessReviewCreationGuardResult {
  const config = c.get("config");

  if (!config.accessReviewCreationWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_access_review_creation_write_model_route_disabled",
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
  c: WorkerAccessReviewCreationWriteRoutesContext<
    WorkerAccessReviewCreationWriteRoutesConfig
  >,
  error: WorkerAccessReviewCreationWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerAccessReviewCreationWriteRoutes<
  Config extends WorkerAccessReviewCreationWriteRoutesConfig,
  Dependencies extends WorkerAccessReviewCreationWriteRoutesDependencies,
  RequestBody,
  Review
>(
  app: WorkerAccessReviewCreationWriteRoutesApp<Config>,
  input: WorkerAccessReviewCreationWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Review
  >
): void {
  app.post("/api/enterprise/access-control/reviews", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardAccessReviewCreationWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const review = await input.createAccessReview({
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
            review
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
          error: "access_review_creation_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "access_review_creation_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
