import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";

export type WorkerSnapshotRoutesConfig = {
  sessionTokenAudience: string;
  snapshotReadModelEnabled: boolean;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerSnapshotRoutesContext<Config extends WorkerSnapshotRoutesConfig> = {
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

export type WorkerSnapshotRoutesApp<Config extends WorkerSnapshotRoutesConfig> = {
  get(path: string, handler: (c: WorkerSnapshotRoutesContext<Config>) => Response | Promise<Response>): unknown;
};

export type WorkerSnapshotAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 429 | 503;
};

export type WorkerSnapshotRoutesOptions<
  Config extends WorkerSnapshotRoutesConfig,
  Dependencies
> = {
  dependencies: Dependencies;
  isAuthorizationError(error: unknown): WorkerSnapshotAuthorizationError | undefined;
  readSnapshot(input: {
    audience: string;
    config: Config;
    connectionString: string;
    dependencies: Dependencies;
    request: Request;
    tenantExternalKey: string;
  }): Promise<unknown>;
  safeErrorType(error: unknown): string;
  serviceName: string;
};

export function registerWorkerSnapshotRoutes<
  Config extends WorkerSnapshotRoutesConfig,
  Dependencies
>(
  app: WorkerSnapshotRoutesApp<Config>,
  input: WorkerSnapshotRoutesOptions<Config, Dependencies>
): void {
  app.get("/api/enterprise/snapshot", async (c) => {
    const config = c.get("config");

    if (!config.snapshotReadModelEnabled) {
      return c.json(
        {
          error: "worker_snapshot_read_model_route_disabled",
          success: false
        },
        503
      );
    }

    if (!config.tenantDataHyperdriveCacheDisabled) {
      return c.json(
        {
          error: "tenant_data_hyperdrive_cache_must_be_disabled",
          success: false
        },
        503
      );
    }

    if (!hyperdriveConfigured(c.env)) {
      return c.json(
        {
          error: "hyperdrive_binding_required",
          success: false
        },
        503
      );
    }

    const tenantExternalKey = validatedTenantExternalKey(c.req.raw);

    if (!tenantExternalKey) {
      return c.json(
        {
          error: "tenant_header_required",
          success: false
        },
        400
      );
    }

    try {
      const snapshot = await input.readSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: input.dependencies,
        request: c.req.raw,
        tenantExternalKey
      });

      return c.json({
        snapshot,
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return c.json(
          {
            error: authorizationError.code,
            success: false
          },
          authorizationError.status
        );
      }

      console.error(
        JSON.stringify({
          error: "worker_snapshot_read_model_failed",
          errorType: input.safeErrorType(error),
          requestId: c.get("requestId"),
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "worker_snapshot_read_model_unavailable",
          success: false
        },
        503
      );
    }
  });
}
