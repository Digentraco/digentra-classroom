import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerClassroomCreateWriteRoutesConfig = {
  classroomCreateWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerClassroomCreateWriteRoutesContext<
  Config extends WorkerClassroomCreateWriteRoutesConfig
> = {
  env: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
    [key: string]: unknown;
  };
  req: {
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerClassroomCreateWriteRoutesApp<
  Config extends WorkerClassroomCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerClassroomCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerClassroomCreateAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerClassroomCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type ClassroomCreateInput<
  Config extends WorkerClassroomCreateWriteRoutesConfig,
  Dependencies extends WorkerClassroomCreateWriteRoutesDependencies,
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

export type WorkerClassroomCreateWriteRoutesOptions<
  Config extends WorkerClassroomCreateWriteRoutesConfig,
  Dependencies extends WorkerClassroomCreateWriteRoutesDependencies,
  RequestBody,
  Classroom
> = {
  createClassroom(
    input: ClassroomCreateInput<Config, Dependencies, RequestBody>
  ): Promise<Classroom>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerClassroomCreateAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerClassroomCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardClassroomCreateWriteRoute<
  Config extends WorkerClassroomCreateWriteRoutesConfig
>(
  c: WorkerClassroomCreateWriteRoutesContext<Config>
): WorkerClassroomCreateGuardResult {
  const config = c.get("config");

  if (!config.classroomCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_classroom_create_write_model_route_disabled",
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
  c: WorkerClassroomCreateWriteRoutesContext<WorkerClassroomCreateWriteRoutesConfig>,
  error: WorkerClassroomCreateAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerClassroomCreateWriteRoutes<
  Config extends WorkerClassroomCreateWriteRoutesConfig,
  Dependencies extends WorkerClassroomCreateWriteRoutesDependencies,
  RequestBody,
  Classroom
>(
  app: WorkerClassroomCreateWriteRoutesApp<Config>,
  input: WorkerClassroomCreateWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Classroom
  >
): void {
  app.post("/api/enterprise/classrooms", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardClassroomCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const classroom = await input.createClassroom({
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
            classroom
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
          error: "classroom_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "classroom_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
