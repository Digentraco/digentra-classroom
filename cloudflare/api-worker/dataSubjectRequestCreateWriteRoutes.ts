import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDataSubjectRequestCreateWriteRoutesConfig = {
  dataSubjectRequestCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDataSubjectRequestCreateWriteRoutesContext<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig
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

export type WorkerDataSubjectRequestCreateWriteRoutesApp<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDataSubjectRequestCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDataSubjectRequestCreateWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerDataSubjectRequestCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DataSubjectRequestCreateWriteInput<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestCreateWriteRoutesDependencies,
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

export type WorkerDataSubjectRequestCreateWriteRoutesOptions<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestCreateWriteRoutesDependencies,
  RequestBody,
  SubjectRequest
> = {
  createDataSubjectRequest(
    input: DataSubjectRequestCreateWriteInput<Config, Dependencies, RequestBody>
  ): Promise<SubjectRequest>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerDataSubjectRequestCreateWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDataSubjectRequestCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardDataSubjectRequestCreateWriteRoute<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig
>(
  c: WorkerDataSubjectRequestCreateWriteRoutesContext<Config>
): WorkerDataSubjectRequestCreateGuardResult {
  const config = c.get("config");

  if (!config.dataSubjectRequestCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_data_subject_request_create_write_model_route_disabled",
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
  c: WorkerDataSubjectRequestCreateWriteRoutesContext<
    WorkerDataSubjectRequestCreateWriteRoutesConfig
  >,
  error: WorkerDataSubjectRequestCreateWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDataSubjectRequestCreateWriteRoutes<
  Config extends WorkerDataSubjectRequestCreateWriteRoutesConfig,
  Dependencies extends WorkerDataSubjectRequestCreateWriteRoutesDependencies,
  RequestBody,
  SubjectRequest
>(
  app: WorkerDataSubjectRequestCreateWriteRoutesApp<Config>,
  input: WorkerDataSubjectRequestCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    SubjectRequest
  >
): void {
  app.post("/api/enterprise/data-governance/subject-requests", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDataSubjectRequestCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const subjectRequest = await input.createDataSubjectRequest({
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
            request: subjectRequest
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
          error: "data_subject_request_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "data_subject_request_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
