import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerTeacherSeatWriteRoutesConfig = {
  sessionTokenAudience: string;
  teacherSeatCreateWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerTeacherSeatWriteRoutesContext<
  Config extends WorkerTeacherSeatWriteRoutesConfig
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

export type WorkerTeacherSeatWriteRoutesApp<
  Config extends WorkerTeacherSeatWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerTeacherSeatWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerTeacherSeatAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerTeacherSeatWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TeacherSeatCreateInput<
  Config extends WorkerTeacherSeatWriteRoutesConfig,
  Dependencies extends WorkerTeacherSeatWriteRoutesDependencies,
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

export type WorkerTeacherSeatWriteRoutesOptions<
  Config extends WorkerTeacherSeatWriteRoutesConfig,
  Dependencies extends WorkerTeacherSeatWriteRoutesDependencies,
  RequestBody,
  TeacherSeat
> = {
  createTeacherSeat(
    input: TeacherSeatCreateInput<Config, Dependencies, RequestBody>
  ): Promise<TeacherSeat>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerTeacherSeatAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerTeacherSeatGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardTeacherSeatWriteRoute<Config extends WorkerTeacherSeatWriteRoutesConfig>(
  c: WorkerTeacherSeatWriteRoutesContext<Config>
): WorkerTeacherSeatGuardResult {
  const config = c.get("config");

  if (!config.teacherSeatCreateWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_teacher_seat_create_write_model_route_disabled",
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
  c: WorkerTeacherSeatWriteRoutesContext<WorkerTeacherSeatWriteRoutesConfig>,
  error: WorkerTeacherSeatAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerTeacherSeatWriteRoutes<
  Config extends WorkerTeacherSeatWriteRoutesConfig,
  Dependencies extends WorkerTeacherSeatWriteRoutesDependencies,
  RequestBody,
  TeacherSeat
>(
  app: WorkerTeacherSeatWriteRoutesApp<Config>,
  input: WorkerTeacherSeatWriteRoutesOptions<Config, Dependencies, RequestBody, TeacherSeat>
): void {
  app.post("/api/enterprise/teacher-seats", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardTeacherSeatWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const teacher = await input.createTeacherSeat({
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
            teacher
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
          error: "teacher_seat_create_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "teacher_seat_create_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
