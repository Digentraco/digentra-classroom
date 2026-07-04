import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerStudentCreateWriteRoutesConfig = {
  sessionTokenAudience: string;
  studentCreateWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerStudentCreateWriteRoutesContext<
  Config extends WorkerStudentCreateWriteRoutesConfig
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

export type WorkerStudentCreateWriteRoutesApp<
  Config extends WorkerStudentCreateWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerStudentCreateWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerStudentCreateAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerStudentCreateWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type StudentCreateInput<
  Config extends WorkerStudentCreateWriteRoutesConfig,
  Dependencies extends WorkerStudentCreateWriteRoutesDependencies,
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

export type WorkerStudentCreateWriteRoutesOptions<
  Config extends WorkerStudentCreateWriteRoutesConfig,
  Dependencies extends WorkerStudentCreateWriteRoutesDependencies,
  RequestBody,
  Student
> = {
  createStudent(input: StudentCreateInput<Config, Dependencies, RequestBody>): Promise<Student>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerStudentCreateAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerStudentCreateGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardStudentCreateWriteRoute<Config extends WorkerStudentCreateWriteRoutesConfig>(
  c: WorkerStudentCreateWriteRoutesContext<Config>
): WorkerStudentCreateGuardResult {
  const config = c.get("config");

  if (!config.studentCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_student_create_write_model_route_disabled",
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
  c: WorkerStudentCreateWriteRoutesContext<WorkerStudentCreateWriteRoutesConfig>,
  error: WorkerStudentCreateAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerStudentCreateWriteRoutes<
  Config extends WorkerStudentCreateWriteRoutesConfig,
  Dependencies extends WorkerStudentCreateWriteRoutesDependencies,
  RequestBody,
  Student
>(
  app: WorkerStudentCreateWriteRoutesApp<Config>,
  input: WorkerStudentCreateWriteRoutesOptions<Config, Dependencies, RequestBody, Student>
): void {
  app.post("/api/enterprise/students", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardStudentCreateWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const student = await input.createStudent({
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
            student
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
          error: "student_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "student_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
