import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerApprovalsWriteRoutesConfig = {
  approvalStatusWriteModelEnabled: boolean;
  approvalSubmissionWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerApprovalsWriteRoutesContext<Config extends WorkerApprovalsWriteRoutesConfig> = {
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

export type WorkerApprovalsWriteRoutesApp<Config extends WorkerApprovalsWriteRoutesConfig> = {
  post(
    path: string,
    handler: (c: WorkerApprovalsWriteRoutesContext<Config>) => Response | Promise<Response>
  ): unknown;
};

export type WorkerApprovalsWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerApprovalsWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ApprovalsWriteInput<
  Config extends WorkerApprovalsWriteRoutesConfig,
  Dependencies extends WorkerApprovalsWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
};

export type WorkerApprovalStatusInput = {
  status: unknown;
};

export type WorkerApprovalsWriteRoutesOptions<
  Config extends WorkerApprovalsWriteRoutesConfig,
  Dependencies extends WorkerApprovalsWriteRoutesDependencies
> = {
  approvalStatusFromRequest(request: Request): Promise<WorkerApprovalStatusInput>;
  approvalSubmissionFromRequest(request: Request): Promise<unknown>;
  createApprovalSubmission(
    input: ApprovalsWriteInput<Config, Dependencies> & {
      requestBody: unknown;
    }
  ): Promise<unknown>;
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerApprovalsWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateApprovalStatus(
    input: ApprovalsWriteInput<Config, Dependencies> & {
      approvalId: string;
      status: unknown;
    }
  ): Promise<unknown>;
};

function guardApprovalsWriteRoute<Config extends WorkerApprovalsWriteRoutesConfig>(input: {
  c: WorkerApprovalsWriteRoutesContext<Config>;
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
  c: WorkerApprovalsWriteRoutesContext<WorkerApprovalsWriteRoutesConfig>,
  error: WorkerApprovalsWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerApprovalsWriteRoutes<
  Config extends WorkerApprovalsWriteRoutesConfig,
  Dependencies extends WorkerApprovalsWriteRoutesDependencies
>(
  app: WorkerApprovalsWriteRoutesApp<Config>,
  input: WorkerApprovalsWriteRoutesOptions<Config, Dependencies>
): void {
  app.post("/api/enterprise/approvals", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardApprovalsWriteRoute({
      c,
      disabledError: "worker_approval_submission_write_model_route_disabled",
      enabled: config.approvalSubmissionWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const approval = await input.createApprovalSubmission({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody: await input.approvalSubmissionFromRequest(c.req.raw),
        requestId,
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
          error: "approval_submission_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "approval_submission_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });

  app.post("/api/enterprise/approvals/:id/status", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardApprovalsWriteRoute({
      c,
      disabledError: "worker_approval_status_write_model_route_disabled",
      enabled: config.approvalStatusWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const requestBody = await input.approvalStatusFromRequest(c.req.raw);
      const approval = await input.updateApprovalStatus({
        approvalId: input.pathParam(c.req.param("id")),
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestId,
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
          error: "approval_status_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "approval_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
