import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const originalFetch = globalThis.fetch;
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalNodeEnv = process.env.NODE_ENV;
const originalExpoPublicApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const originalExpoPublicClerkPublishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const originalExpoPublicMobileAppVariant = process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT;
const originalExpoPublicSessionKeychainService =
  process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE;
const originalExpoPublicSsoHandoffUrl = process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL;

function restoreGlobalProperty(
  name: "window" | "document",
  descriptor: PropertyDescriptor | undefined
) {
  if (descriptor) {
    Object.defineProperty(globalThis, name, descriptor);
  } else {
    Reflect.deleteProperty(globalThis, name);
  }
}

function restoreEnvironmentVariable(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function enableNativeProductionRuntime() {
  process.env.NODE_ENV = "production";
  process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.classroom.digentra.co";
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_digentra_classroom_1234567890";
  process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE =
    "digentra.enterprise.session.production.v1";
  process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL =
    "https://sso.classroom.digentra.co/start";
  process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT = "production";
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "document");
}

function issuedAuthResponse() {
  return Response.json({
    auth: {
      session: {
        ...enterpriseSnapshot.sessions[0],
        createdAt: "2026-07-13T08:00:00.000Z",
        expiresAt: "2099-07-13T08:00:00.000Z",
        lastSeenAt: "2026-07-13T08:00:00.000Z",
        status: "active"
      },
      sessionToken: "native_initial_session_proof",
      snapshot: enterpriseSnapshot
    },
    success: true
  });
}

async function expectInitialNativeSelector(
  path: string,
  invoke: (auth: typeof import("./enterpriseApiAuth")) => Promise<unknown>
) {
  enableNativeProductionRuntime();
  vi.resetModules();
  const requests: { headers: Headers; url: string }[] = [];
  globalThis.fetch = vi.fn(async (input, init) => {
    requests.push({
      headers: new Headers(init?.headers),
      url: String(input)
    });
    return issuedAuthResponse();
  }) as typeof globalThis.fetch;
  const auth = await import("./enterpriseApiAuth");
  const retryStorage = await import("./enterpriseInvitationRetryLeaseStorage");
  const retryLeaseValues = new Map<string, string>();
  retryStorage.configureEnterpriseInvitationRetrySecureStorageForTests({
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "device-only",
    deleteItemAsync: async (key) => {
      retryLeaseValues.delete(key);
    },
    getItemAsync: async (key) => retryLeaseValues.get(key) ?? null,
    isAvailableAsync: async () => true,
    setItemAsync: async (key, value) => {
      retryLeaseValues.set(key, value);
    }
  });

  await invoke(auth);

  expect(requests).toHaveLength(1);
  expect(new URL(requests[0].url).pathname).toBe(path);
  expect(requests[0].headers.get("x-digentra-client-platform")).toBe("native");
  expect(requests[0].headers.get("x-digentra-session-id")).toBeNull();
  expect(requests[0].headers.get("x-digentra-session-token")).toBeNull();
}

describe("enterprise auth native bootstrap custody", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.NODE_ENV = originalNodeEnv;
    restoreEnvironmentVariable("EXPO_PUBLIC_API_BASE_URL", originalExpoPublicApiBaseUrl);
    restoreEnvironmentVariable(
      "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY",
      originalExpoPublicClerkPublishableKey
    );
    restoreEnvironmentVariable(
      "EXPO_PUBLIC_MOBILE_APP_VARIANT",
      originalExpoPublicMobileAppVariant
    );
    restoreEnvironmentVariable(
      "EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE",
      originalExpoPublicSessionKeychainService
    );
    restoreEnvironmentVariable(
      "EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL",
      originalExpoPublicSsoHandoffUrl
    );
    restoreGlobalProperty("window", originalWindowDescriptor);
    restoreGlobalProperty("document", originalDocumentDescriptor);
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("sends the native selector on the initial invitation acceptance request", async () => {
    await expectInitialNativeSelector(
      "/api/enterprise/auth/accept-invitation",
      async (auth) =>
        auth.acceptEnterpriseInvitation({
          acceptanceCode: "acceptance_code",
          deviceName: "Native invitation bootstrap",
          invitationId: "invitation_native_bootstrap"
        })
    );
  });

  it("sends the native selector on the initial demo-session request", async () => {
    await expectInitialNativeSelector(
      "/api/enterprise/auth/demo-session",
      async (auth) =>
        auth.createEnterpriseDemoSession({
          deviceName: "Native demo bootstrap",
          userId: "user_001"
        })
    );
  });

  it("sends the native selector on the initial SSO-session request", async () => {
    await expectInitialNativeSelector(
      "/api/enterprise/auth/sso-session",
      async (auth) =>
        auth.createEnterpriseSsoSession({
          claims: { groups: ["faculty"] },
          deviceName: "Native SSO bootstrap",
          email: "teacher@northview.edu",
          name: "Native Teacher"
        })
    );
  });
});
