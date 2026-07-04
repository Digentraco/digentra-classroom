import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDataSubjectRequestStatusWriteRoutesConfig = {
  dataSubjectRequestStatusWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDataSubjectRequestStatusWriteRoutesContext<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig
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

export type WorkerDataSubjectRequestStatusWriteRoutesApp<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig
> = {
  patch(
    path: string,
    handler: (
      c: WorkerDataSubjectRequestStatusWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDataSubjectRequestStatusWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerDataSubjectRequestStatusWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DataSubjectRequestStatusWriteInput<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestStatusWriteRoutesDependencies,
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
  subjectRequestId: string;
  tenantExternalKey: string;
};

export type WorkerDataSubjectRequestStatusWriteRoutesOptions<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestStatusWriteRoutesDependencies,
  RequestBody,
  SubjectRequest
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerDataSubjectRequestStatusWriteAuthorizationError | undefined;
  now(): Date;
  pathParam(value: string | undefined): string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateDataSubjectRequestStatus(
    input: DataSubjectRequestStatusWriteInput<Config, Dependencies, RequestBody>
  ): Promise<SubjectRequest>;
};

function guardDataSubjectRequestStatusWriteRoute<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig
>(input: {
  c: WorkerDataSubjectRequestStatusWriteRoutesContext<Config>;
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
  c: WorkerDataSubjectRequestStatusWriteRoutesContext<
    WorkerDataSubjectRequestStatusWriteRoutesConfig
  >,
  error: WorkerDataSubjectRequestStatusWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDataSubjectRequestStatusWriteRoutes<
  Config extends WorkerDataSubjectRequestStatusWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestStatusWriteRoutesDependencies,
  RequestBody,
  SubjectRequest
>(
  app: WorkerDataSubjectRequestStatusWriteRoutesApp<Config>,
  input: WorkerDataSubjectRequestStatusWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    SubjectRequest
  >
): void {
  app.patch("/api/enterprise/data-governance/subject-requests/:id", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDataSubjectRequestStatusWriteRoute({
      c,
      disabledError: "worker_data_subject_request_status_write_model_route_disabled",
      enabled: config.dataSubjectRequestStatusWriteModelEnabled
    });

    if (typeof guardResult !== "string") {
      return guardResult;
    }

    try {
      const subjectRequestId = input.pathParam(c.req.param("id"));
      const requestBody = await input.inputFromRequest(c.req.raw);
      const subjectRequest = await input.updateDataSubjectRequestStatus({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        subjectRequestId,
        tenantExternalKey: guardResult
      });

      return c.json({
        result: {
          request: subjectRequest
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
          error: "data_subject_request_status_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "data_subject_request_status_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
