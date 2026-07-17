import { hyperdriveConfigured, validatedTenantExternalKey } from "./requestPrimitives";
import {
  enterpriseSessionCredentialCustodyForClient,
  enterpriseSessionResponseForClient
} from "../../src/features/enterprise/enterpriseSessionResponsePolicy";

export type WorkerInvitationAcceptWriteRoutesConfig = {
  invitationAcceptWriteModelEnabled: boolean;
  sessionTokenAudience: string;
  tenantDataHyperdriveCacheDisabled: boolean;
};

export type WorkerInvitationAcceptWriteRoutesContext<
  Config extends WorkerInvitationAcceptWriteRoutesConfig
> = {
  env: {
    ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY?: string;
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
  header(name: string, value: string): void;
  json(body: unknown, status?: number): Response | Promise<Response>;
};

export type WorkerInvitationAcceptWriteRoutesApp<
  Config extends WorkerInvitationAcceptWriteRoutesConfig
> = {
  post(
    path: string,
    handler: (
      c: WorkerInvitationAcceptWriteRoutesContext<Config>
    ) => Response | Promise<Response>
  ): unknown;
};

export type WorkerInvitationAcceptAuthorizationError = {
  code: string;
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 503;
};

export type WorkerInvitationAcceptWriteRoutesDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type InvitationAcceptInput<
  Config,
  Dependencies extends WorkerInvitationAcceptWriteRoutesDependencies,
  RequestBody
> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient: Dependencies["createPostgresClient"];
  now: Date;
  recoveryEncryptionKey?: string;
  request: Request;
  requestBody: RequestBody;
  requestId: string;
  tenantExternalKey: string;
};

type InvitationAcceptCookieInput<Accepted> = Accepted extends {
  session: infer Session;
  sessionToken: infer SessionToken;
}
  ? {
      now: Date;
      session: Session;
      sessionToken: SessionToken;
    }
  : never;

type InvitationAcceptSnapshotInput<Config, Dependencies> = {
  audience: string;
  config: Config;
  connectionString: string;
  dependencies: Dependencies;
  request: Request;
  tenantExternalKey: string;
};

export type WorkerInvitationAcceptWriteRoutesOptions<
  Config extends WorkerInvitationAcceptWriteRoutesConfig,
  Dependencies extends WorkerInvitationAcceptWriteRoutesDependencies,
  RequestBody,
  Accepted extends {
    invitation: unknown;
    session: { expiresAt: string; status: string };
    sessionToken: string;
  },
  Snapshot
> = {
  acceptInvitation(input: InvitationAcceptInput<Config, Dependencies, RequestBody>): Promise<Accepted>;
  dependencies: Dependencies;
  inputFromRequest(request: Request): Promise<RequestBody>;
  isAuthorizationError(error: unknown): WorkerInvitationAcceptAuthorizationError | undefined;
  now(): Date;
  readSnapshot(input: InvitationAcceptSnapshotInput<Config, Dependencies>): Promise<Snapshot>;
  requestWithSessionProof(request: Request, sessionToken: string): Request;
  safeErrorType(error: unknown): string;
  serviceName: string;
  sessionCookieHeader(input: InvitationAcceptCookieInput<Accepted>): string;
};

type WorkerInvitationAcceptGuardResult =
  | {
      response: Response | Promise<Response>;
      status: "blocked";
    }
  | {
      status: "allowed";
      tenantExternalKey: string;
    };

function guardInvitationAcceptWriteRoute<
  Config extends WorkerInvitationAcceptWriteRoutesConfig
>(
  c: WorkerInvitationAcceptWriteRoutesContext<Config>
): WorkerInvitationAcceptGuardResult {
  const config = c.get("config");

  if (!config.invitationAcceptWriteModelEnabled) {
    return {
      response: c.json(
        {
          error: "worker_invitation_accept_write_model_route_disabled",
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
  c: WorkerInvitationAcceptWriteRoutesContext<WorkerInvitationAcceptWriteRoutesConfig>,
  error: WorkerInvitationAcceptAuthorizationError
): Response | Promise<Response> {
  return c.json(
    {
      error: error.code,
      success: false
    },
    error.status
  );
}

export function registerWorkerInvitationAcceptWriteRoutes<
  Config extends WorkerInvitationAcceptWriteRoutesConfig,
  Dependencies extends WorkerInvitationAcceptWriteRoutesDependencies,
  RequestBody,
  Accepted extends {
    invitation: unknown;
    session: { expiresAt: string; status: string };
    sessionToken: string;
  },
  Snapshot
>(
  app: WorkerInvitationAcceptWriteRoutesApp<Config>,
  input: WorkerInvitationAcceptWriteRoutesOptions<
    Config,
    Dependencies,
    RequestBody,
    Accepted,
    Snapshot
  >
): void {
  app.post("/api/enterprise/auth/accept-invitation", async (c) => {
    const config = c.get("config");
    const requestId = c.get("requestId");
    const guardResult = guardInvitationAcceptWriteRoute(c);

    if (guardResult.status === "blocked") {
      return guardResult.response;
    }

    try {
      const now = input.now();
      const sessionCredentialCustody = enterpriseSessionCredentialCustodyForClient(
        c.req.raw
      );
      const requestBody = await input.inputFromRequest(c.req.raw);
      const accepted = await input.acceptInvitation({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        createPostgresClient: input.dependencies.createPostgresClient,
        now,
        recoveryEncryptionKey:
          c.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
        request: c.req.raw,
        requestBody,
        requestId,
        tenantExternalKey: guardResult.tenantExternalKey
      });
      if (sessionCredentialCustody === "browser-cookie") {
        const sessionCookie = input.sessionCookieHeader({
          now,
          session: accepted.session,
          sessionToken: accepted.sessionToken
        } as InvitationAcceptCookieInput<Accepted>);

        if (!sessionCookie?.trim()) {
          throw new Error("Enterprise session credential delivery invariant failed.");
        }

        c.header("Set-Cookie", sessionCookie);
      }

      const snapshot = await input.readSnapshot({
        audience: config.sessionTokenAudience,
        config,
        connectionString: c.env.HYPERDRIVE?.connectionString ?? "",
        dependencies: input.dependencies,
        request: input.requestWithSessionProof(c.req.raw, accepted.sessionToken),
        tenantExternalKey: guardResult.tenantExternalKey
      });

      return c.json({
        auth: enterpriseSessionResponseForClient(
          sessionCredentialCustody,
          {
            session: accepted.session,
            sessionToken: accepted.sessionToken,
            snapshot
          },
          now
        ),
        success: true
      });
    } catch (error) {
      const authorizationError = input.isAuthorizationError(error);

      if (authorizationError) {
        return authorizationErrorResponse(c, authorizationError);
      }

      console.error(
        JSON.stringify({
          error: "invitation_accept_write_model_failed",
          errorType: input.safeErrorType(error),
          requestId,
          service: input.serviceName
        })
      );

      return c.json(
        {
          error: "invitation_accept_unavailable",
          requestId,
          success: false
        },
        503
      );
    }
  });
}
