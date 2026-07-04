import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerPolicyViolationWorkOrderWriteRoutesConfig = {
  policyViolationWorkOrderWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerPolicyViolationWorkOrderWriteRoutesContext<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig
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

export type WorkerPolicyViolationWorkOrderWriteRoutesApp<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerPolicyViolationWorkOrderWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerPolicyViolationWorkOrderWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerPolicyViolationWorkOrderWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type PolicyViolationWorkOrderWriteInput<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationWorkOrderWriteRoutesDependencies,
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

type PolicyViolationWorkOrderSnapshotInput<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationWorkOrderWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerPolicyViolationWorkOrderWriteRoutesOptions<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationWorkOrderWriteRoutesDependencies,
  RequestBody,
  WorkOrderResult,
  Snapshot
> = {
  createPolicyViolationWorkOrders(
    input: PolicyViolationWorkOrderWriteInput<Config, Dependencies, RequestBody>
  ): Promise<WorkOrderResult>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(
    error: unknown
  ): WorkerPolicyViolationWorkOrderWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: PolicyViolationWorkOrderSnapshotInput<Config, Dependencies>
  ): Promise<Snapshot>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerPolicyViolationWorkOrderGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardPolicyViolationWorkOrderWriteRoute<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig
>(
  c: WorkerPolicyViolationWorkOrderWriteRoutesContext<Config>
): WorkerPolicyViolationWorkOrderGuardResult {
  const config = c.get("config");

  if (!config.policyViolationWorkOrderWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_policy_violation_work_order_write_model_route_disabled",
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
  c: WorkerPolicyViolationWorkOrderWriteRoutesContext<
    WorkerPolicyViolationWorkOrderWriteRoutesConfig
  >,
  error: WorkerPolicyViolationWorkOrderWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerPolicyViolationWorkOrderWriteRoutes<
  Config extends WorkerPolicyViolationWorkOrderWriteRoutesConfig,
  Dependencies extends WorkerPolicyViolationWorkOrderWriteRoutesDependencies,
  RequestBody,
  WorkOrderResult,
  Snapshot
>(
  app: WorkerPolicyViolationWorkOrderWriteRoutesApp<Config>,
  input: WorkerPolicyViolationWorkOrderWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    WorkOrderResult,
    Snapshot
  >
): void {
  app.post("/api/enterprise/compliance/violations/work-orders", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardPolicyViolationWorkOrderWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const connectionString = c.env.HYPERDRIVE?.connectionString ?? "";
      const result = await input.createPolicyViolationWorkOrders({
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

      return c.json(
        {
          result: {
            ...result,
            snapshot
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
          error: "policy_violation_work_order_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "policy_violation_work_order_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
