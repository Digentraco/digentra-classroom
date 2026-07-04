import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerWorkspaceModeWriteRoutesConfig = {
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
  workspaceModeWriteModelEnabled: boolean;
};

export type WorkerWorkspaceModeWriteRoutesContext<
  Config extends WorkerWorkspaceModeWriteRoutesConfig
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

export type WorkerWorkspaceModeWriteRoutesApp<
  Config extends WorkerWorkspaceModeWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerWorkspaceModeWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerWorkspaceModeWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerWorkspaceModeWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type WorkspaceModeWriteInput<
  Config extends WorkerWorkspaceModeWriteRoutesConfig,
  Dependencies extends WorkerWorkspaceModeWriteRoutesDependencies,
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

export type WorkerWorkspaceModeWriteRoutesOptions<
  Config extends WorkerWorkspaceModeWriteRoutesConfig,
  Dependencies extends WorkerWorkspaceModeWriteRoutesDependencies,
  RequestBody,
  WorkspaceModeResult
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerWorkspaceModeWriteAuthorizationError | undefined;
  now(): Date;
  safeErrorType(error: unknown): string;
  serviceName: string;
  updateWorkspaceMode(
    input: WorkspaceModeWriteInput<Config, Dependencies, RequestBody>
  ): Promise<WorkspaceModeResult>;
};

type WorkerWorkspaceModeWriteGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardWorkspaceModeWriteRoute<Config extends WorkerWorkspaceModeWriteRoutesConfig>(
  c: WorkerWorkspaceModeWriteRoutesContext<Config>
): WorkerWorkspaceModeWriteGuardResult {
  const config = c.get("config");

  if (!config.workspaceModeWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_workspace_mode_write_model_route_disabled",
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
  c: WorkerWorkspaceModeWriteRoutesContext<WorkerWorkspaceModeWriteRoutesConfig>,
  error: WorkerWorkspaceModeWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerWorkspaceModeWriteRoutes<
  Config extends WorkerWorkspaceModeWriteRoutesConfig,
  Dependencies extends WorkerWorkspaceModeWriteRoutesDependencies,
  RequestBody,
  WorkspaceModeResult
>(
  app: WorkerWorkspaceModeWriteRoutesApp<Config>,
  input: WorkerWorkspaceModeWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    WorkspaceModeResult
  >
): void {
  app.post("/api/enterprise/workspace-mode", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardWorkspaceModeWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const workspaceMode = await input.updateWorkspaceMode({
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

      return c.json({
        result: workspaceMode,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "workspace_mode_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "workspace_mode_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
