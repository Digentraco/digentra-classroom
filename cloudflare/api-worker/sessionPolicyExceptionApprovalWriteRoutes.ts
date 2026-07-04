import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSessionPolicyExceptionApprovalWriteRoutesConfig = {
  sessionPolicyExceptionApprovalWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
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

export type WorkerSessionPolicyExceptionApprovalWriteRoutesApp<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerSessionPolicyExceptionApprovalWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSessionPolicyExceptionApprovalWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type SessionPolicyExceptionApprovalWriteInput<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionApprovalWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestId: string;
  reviewerNote?: string;
  sessionId: string;
  tenantExternalKey: string;
};

export type WorkerSessionPolicyExceptionApprovalWriteRoutesOptions<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionApprovalWriteRoutesDependencies,
  RequestBody extends { reviewerNote?: string },
  Approval
> = {
  createApproval(
    input: SessionPolicyExceptionApprovalWriteInput<Config, Dependencies>
  ): Promise<Approval>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerSessionPolicyExceptionApprovalWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

function guardSessionPolicyExceptionApprovalWriteRoute<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
>(input: {
  c: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<Config>;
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
  c: WorkerSessionPolicyExceptionApprovalWriteRoutesContext<
    WorkerSessionPolicyExceptionApprovalWriteRoutesConfig
  >,
  error: WorkerSessionPolicyExceptionApprovalWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerSessionPolicyExceptionApprovalWriteRoutes<
  Config extends WorkerSessionPolicyExceptionApprovalWriteRoutesConfig,
  Dependencies extends WorkerSessionPolicyExceptionApprovalWriteRoutesDependencies,
  RequestBody extends { reviewerNote?: string },
  Approval
>(
  app: WorkerSessionPolicyExceptionApprovalWriteRoutesApp<Config>,
  input: WorkerSessionPolicyExceptionApprovalWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Approval
  >
): void {
  app.post("/api/enterprise/sessions/:id/policy-exception-approvals", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardSessionPolicyExceptionApprovalWriteRoute({
      c,
      disabledError: "worker_session_policy_exception_approval_write_model_route_disabled",
      enabled: config.sessionPolicyExceptionApprovalWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const sessionId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const approval = await input.createApproval({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestId,
        reviewerNote: requestBody.reviewerNote,
        sessionId,
        tenantExternalKey: guardResult
      });

      return c.json(
        {
          result: {
            approval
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
          error: "session_policy_exception_approval_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "session_policy_exception_approval_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
