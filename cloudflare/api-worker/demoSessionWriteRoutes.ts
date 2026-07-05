export type WorkerDemoSessionWriteRoutesConfig = {
  demoSessionWriteModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDemoSessionWriteRoutesContext<
  Config extends WorkerDemoSessionWriteRoutesConfig
> = {
  req: {
    raw: Request;
  };
  get(key: "config"): Config;
  get(key: "requestId"): string;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerDemoSessionWriteRoutesApp<
  Config extends WorkerDemoSessionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDemoSessionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDemoSessionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerDemoSessionWriteRoutesOptions<
  Config extends WorkerDemoSessionWriteRoutesConfig,
  RequestBody
> = {
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerDemoSessionWriteAuthorizationError | undefined;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDemoSessionWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
    };

function guardDemoSessionWriteRoute<
  Config extends WorkerDemoSessionWriteRoutesConfig
>(
  c: WorkerDemoSessionWriteRoutesContext<Config>
): WorkerDemoSessionWriteGuardResult {
  const config = c.get("config");

  if (!config.demoSessionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_demo_session_write_model_route_disabled",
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

  return {
    status: "allowed"
  };
}

function authorizationErrorResponse(
  c: WorkerDemoSessionWriteRoutesContext<WorkerDemoSessionWriteRoutesConfig>,
  error: WorkerDemoSessionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDemoSessionWriteRoutes<
  Config extends WorkerDemoSessionWriteRoutesConfig,
  RequestBody
>(
  app: WorkerDemoSessionWriteRoutesApp<Config>,
  input: WorkerDemoSessionWriteRoutesOptions<Config, RequestBody>
): void {
  app.post("/api/enterprise/auth/demo-session", async (c) => {
    const requestId = c.get("requestId");
    const guardResult = guardDemoSessionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      await input.inputFromRequest(c.req.raw);

      return c.json(
        {
          error: "demo_session_creation_disabled",
          success: false
        },
        403
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "demo_session_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "demo_session_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
