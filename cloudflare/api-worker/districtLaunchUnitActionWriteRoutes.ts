import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerDistrictLaunchUnitActionWriteRoutesConfig = {
  districtLaunchUnitActionWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerDistrictLaunchUnitActionWriteRoutesContext<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig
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

export type WorkerDistrictLaunchUnitActionWriteRoutesApp<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerDistrictLaunchUnitActionWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerDistrictLaunchUnitActionWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerDistrictLaunchUnitActionWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type DistrictLaunchUnitActionWriteInput<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  Dependencies extends WorkerDistrictLaunchUnitActionWriteRoutesDependencies,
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

type DistrictLaunchUnitActionSnapshotInput<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  Dependencies extends WorkerDistrictLaunchUnitActionWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

type DistrictLaunchUnitActionConsoleInput<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  Dependencies extends WorkerDistrictLaunchUnitActionWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  generatedAt: Date;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerDistrictLaunchUnitActionWriteRoutesOptions<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  Dependencies extends WorkerDistrictLaunchUnitActionWriteRoutesDependencies,
  RequestBody,
  ActionResult extends { workOrder: unknown },
  Snapshot,
  DistrictConsole
> = {
  applyDistrictLaunchUnitAction(
    input: DistrictLaunchUnitActionWriteInput<Config, Dependencies, RequestBody>
  ): Promise<ActionResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerDistrictLaunchUnitActionWriteAuthorizationError | undefined;
  now(): Date;
  readDistrictLaunchConsole(
    input: DistrictLaunchUnitActionConsoleInput<Config, Dependencies>
  ): Promise<DistrictConsole>;
  readEnterpriseSnapshot(
    input: DistrictLaunchUnitActionSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerDistrictLaunchUnitActionGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardDistrictLaunchUnitActionWriteRoute<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig
>(
  c: WorkerDistrictLaunchUnitActionWriteRoutesContext<Config>
): WorkerDistrictLaunchUnitActionGuardResult {
  const config = c.get("config");

  if (!config.districtLaunchUnitActionWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_district_launch_unit_action_write_model_route_disabled",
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
  c: WorkerDistrictLaunchUnitActionWriteRoutesContext<
    WorkerDistrictLaunchUnitActionWriteRoutesConfig
  >,
  error: WorkerDistrictLaunchUnitActionWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerDistrictLaunchUnitActionWriteRoutes<
  Config extends WorkerDistrictLaunchUnitActionWriteRoutesConfig,
  Dependencies extends WorkerDistrictLaunchUnitActionWriteRoutesDependencies,
  RequestBody,
  ActionResult extends { workOrder: unknown },
  Snapshot,
  DistrictConsole
>(
  app: WorkerDistrictLaunchUnitActionWriteRoutesApp<Config>,
  input: WorkerDistrictLaunchUnitActionWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    ActionResult,
    Snapshot,
    DistrictConsole
  >
): void {
  app.post("/api/enterprise/district-launch-console/actions", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardDistrictLaunchUnitActionWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.applyDistrictLaunchUnitAction({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        createPostgresClient: input.dependencies.createPostgresClient,
        now: input.now(),
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const snapshot = await input.readEnterpriseSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        dependencies: input.dependencies,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      const districtConsole = await input.readDistrictLaunchConsole({
        audience: config.sessionTokenAudience,
        config,
        connectionString,
        createPostgresClient: input.dependencies.createPostgresClient,
        generatedAt: input.now(),
        now: input.now(),
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        result: {
          console: districtConsole,
          snapshot,
          workOrder: result.workOrder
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
          error: "district_launch_unit_action_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "district_launch_unit_action_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
