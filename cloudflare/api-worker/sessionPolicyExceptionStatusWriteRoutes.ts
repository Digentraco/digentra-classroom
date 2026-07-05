import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSessionPolicyExceptionStatusWriteRoutesConfig = {
  sessionPolicyExceptionStatusWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSessionPolicyExceptionStatusWriteRoutesContext<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig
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

export type WorkerSessionPolicyExceptionStatusWriteRoutesApp<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSessionPolicyExceptionStatusWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSessionPolicyExceptionStatusWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSessionPolicyExceptionStatusWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SessionPolicyExceptionStatusWriteInput<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionStatusWriteRoutesDependencies,
  RequestBody extends { reviewerNote?: string; status: string }
> = {
  approvalId: string;
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestId: string;
  reviewerNote?: string;
  status: RequestBody["status"];
  tenantExternalKey: string;
};

export type WorkerSessionPolicyExceptionStatusWriteRoutesOptions<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionStatusWriteRoutesDependencies,
  RequestBody extends { reviewerNote?: string; status: string },
  Approval
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerSessionPolicyExceptionStatusWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateStatus(
    input: SessionPolicyExceptionStatusWriteInput<Config, Dependencies, RequestBody>
  ): Promise<Approval>;
};

function guardSessionPolicyExceptionStatusWriteRoute<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig
>(input: {
  c: WorkerSessionPolicyExceptionStatusWriteRoutesContext<Config>;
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
  c: WorkerSessionPolicyExceptionStatusWriteRoutesContext<
    WorkerSessionPolicyExceptionStatusWriteRoutesConfig
  >,
  error: WorkerSessionPolicyExceptionStatusWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSessionPolicyExceptionStatusWriteRoutes<
  Config extends WorkerSessionPolicyExceptionStatusWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionStatusWriteRoutesDependencies,
  RequestBody extends { reviewerNote?: string; status: string },
  Approval
>(
  app: WorkerSessionPolicyExceptionStatusWriteRoutesApp<Config>,
  input: WorkerSessionPolicyExceptionStatusWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Approval
  >
): void {
  app.post("/api/enterprise/session-policy-exceptions/:id/status", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSessionPolicyExceptionStatusWriteRoute({
      c,
      disabledError: "worker_session_policy_exception_status_write_model_route_disabled",
      enabled: config.sessionPolicyExceptionStatusWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const approvalId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const approval = await input.updateStatus({
        approvalId,
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestId,
        reviewerNote: requestBody.reviewerNote,
        status: requestBody.status,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          approval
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
          error: "session_policy_exception_status_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "session_policy_exception_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
