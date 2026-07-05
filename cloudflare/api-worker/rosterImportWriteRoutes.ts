import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerRosterImportWriteRoutesConfig = {
  rosterImportWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerRosterImportWriteRoutesContext<
  Config extends WorkerRosterImportWriteRoutesConfig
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

export type WorkerRosterImportWriteRoutesApp<
  Config extends WorkerRosterImportWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerRosterImportWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerRosterImportWriteAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerRosterImportWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type RosterImportWriteInput<
  Config extends WorkerRosterImportWriteRoutesConfig,
  Dependencies extends WorkerRosterImportWriteRoutesDependencies,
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

type EnterpriseSnapshotReadInput<
  Config extends WorkerRosterImportWriteRoutesConfig,
  Dependencies extends WorkerRosterImportWriteRoutesDependencies
> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerRosterImportWriteRoutesOptions<
  Config extends WorkerRosterImportWriteRoutesConfig,
  Dependencies extends WorkerRosterImportWriteRoutesDependencies,
  RequestBody extends { mode?: string },
  ImportRun extends { idempotentReplayOf?: unknown; status?: string },
  EnterpriseSnapshot
> = {
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerRosterImportWriteAuthorizationError | undefined;
  now(): Date;
  readEnterpriseSnapshot(
    input: EnterpriseSnapshotReadInput<Config, Dependencies>
  ): Promise<EnterpriseSnapshot>;
  runRosterImport(
    input: RosterImportWriteInput<Config, Dependencies, RequestBody>
  ): Promise<ImportRun>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

type WorkerRosterImportGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardRosterImportWriteRoute<
  Config extends WorkerRosterImportWriteRoutesConfig
>(
  c: WorkerRosterImportWriteRoutesContext<Config>
): WorkerRosterImportGuardResult {
  const config = c.get("config");

  if (!config.rosterImportWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_roster_import_write_model_route_disabled",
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
  c: WorkerRosterImportWriteRoutesContext<WorkerRosterImportWriteRoutesConfig>,
  error: WorkerRosterImportWriteAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

function rosterImportStatus<RequestBody extends { mode?: string }, ImportRun extends {
  idempotentReplayOf?: unknown;
  status?: string;
}>(requestBody: RequestBody, importRun: ImportRun): 200 | 201 {
  return requestBody.mode === "apply" &&
    importRun.status === "applied" &&
    !importRun.idempotentReplayOf
    ? 201
    : 200;
}

export function registerWorkerRosterImportWriteRoutes<
  Config extends WorkerRosterImportWriteRoutesConfig,
  Dependencies extends WorkerRosterImportWriteRoutesDependencies,
  RequestBody extends { mode?: string },
  ImportRun extends { idempotentReplayOf?: unknown; status?: string },
  EnterpriseSnapshot
>(
  app: WorkerRosterImportWriteRoutesApp<Config>,
  input: WorkerRosterImportWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    ImportRun,
    EnterpriseSnapshot
  >
): void {
  app.post("/api/enterprise/roster/imports", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardRosterImportWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const requestBody = await input.inputFromRequest(c.req.raw);
      const importRun = await input.runRosterImport({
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
      const snapshot = await input.readEnterpriseSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: input.dependencies,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json(
        {
          importRun,
          snapshot,
          success: true
        },
        rosterImportStatus(requestBody, importRun)
      );
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "roster_import_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "roster_import_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
