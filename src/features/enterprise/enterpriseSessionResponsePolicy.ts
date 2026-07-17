export const enterpriseNativeClientPlatformHeader = "x-digentra-client-platform";

export type EnterpriseSessionCredentialCustody =
  | "browser-cookie"
  | "native-bearer";

export type EnterpriseIssuedSessionCredential = {
  session: {
    expiresAt: string;
    status: string;
  };
  sessionToken: string;
};

type EnterpriseSessionIssuanceResponseInput<Session, Snapshot, SsoEvaluation> = {
  session: Session;
  sessionToken: string;
  snapshot: Snapshot;
  ssoEvaluation?: SsoEvaluation;
};

type EnterpriseSessionResponseHeaderSource =
  | {
      header(name: string): string | null | undefined;
    }
  | {
      headers: {
        get(name: string): string | null;
      };
    };

const browserEvidenceHeaders = [
  "origin",
  "sec-fetch-dest",
  "sec-fetch-mode",
  "sec-fetch-site"
] as const;

function responseHeader(
  source: EnterpriseSessionResponseHeaderSource,
  name: string
): string {
  const value = "header" in source ? source.header(name) : source.headers.get(name);
  return value?.trim() ?? "";
}

export function enterpriseSessionCredentialCustodyForClient(
  source: EnterpriseSessionResponseHeaderSource
): EnterpriseSessionCredentialCustody {
  if (browserEvidenceHeaders.some((name) => responseHeader(source, name))) {
    return "browser-cookie";
  }

  return responseHeader(source, enterpriseNativeClientPlatformHeader).toLowerCase() === "native"
    ? "native-bearer"
    : "browser-cookie";
}

export function assertEnterpriseSessionCredentialDelivery(
  credential: EnterpriseIssuedSessionCredential,
  now: Date = new Date()
): string {
  const token = credential.sessionToken?.trim();
  const expiresAtMs = Date.parse(credential.session.expiresAt);
  const nowMs = now.getTime();

  if (
    !token ||
    token.length > 4096 ||
    /[\u0000-\u001F\u007F]/.test(token) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(expiresAtMs) ||
    expiresAtMs <= nowMs ||
    credential.session.status !== "active"
  ) {
    throw new Error("Enterprise session credential delivery invariant failed.");
  }

  return token;
}

export function enterpriseSessionResponseForClient<
  Session extends EnterpriseIssuedSessionCredential["session"],
  Snapshot,
  SsoEvaluation
>(
  custody: EnterpriseSessionCredentialCustody,
  auth: EnterpriseSessionIssuanceResponseInput<Session, Snapshot, SsoEvaluation>,
  now: Date = new Date()
): {
  session: Session;
  sessionToken?: string;
  snapshot: Snapshot;
  ssoEvaluation?: SsoEvaluation;
} {
  const sessionToken = assertEnterpriseSessionCredentialDelivery(auth, now);
  const response = {
    session: auth.session,
    snapshot: auth.snapshot,
    ...(auth.ssoEvaluation === undefined ? {} : { ssoEvaluation: auth.ssoEvaluation })
  };

  return {
    ...response,
    ...(custody === "native-bearer" ? { sessionToken } : {})
  };
}
