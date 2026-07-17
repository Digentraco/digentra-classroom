import { ENTERPRISE_SESSION_KEYCHAIN_SERVICE } from "@/config/appConfig";
import { EnterpriseApiError } from "./enterpriseApiErrors";

export const ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION = 1 as const;
export const ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS = 5 * 60 * 1000;

export type EnterpriseInvitationRetryOperation =
  | "invitation-accept"
  | "invitation-create";

export interface EnterpriseInvitationRetryLeaseRecord {
  readonly schemaVersion: typeof ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION;
  readonly operation: EnterpriseInvitationRetryOperation;
  readonly fingerprint: string;
  readonly idempotencyKey: string;
  readonly expiresAt: number;
}

export interface EnterpriseInvitationRetryLeaseStorage {
  read(
    operation: EnterpriseInvitationRetryOperation,
    fingerprint: string
  ): Promise<EnterpriseInvitationRetryLeaseRecord | undefined>;
  remove(
    operation: EnterpriseInvitationRetryOperation,
    fingerprint: string
  ): Promise<void>;
  write(record: EnterpriseInvitationRetryLeaseRecord): Promise<void>;
}

export interface EnterpriseInvitationRetryBrowserStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
  setItem(key: string, value: string): void;
}

type EnterpriseInvitationRetrySecureStorageOptions = {
  keychainAccessible?: string | number;
  keychainService?: string;
};

export interface EnterpriseInvitationRetrySecureStorage {
  WHEN_UNLOCKED?: string | number;
  WHEN_UNLOCKED_THIS_DEVICE_ONLY?: string | number;
  deleteItemAsync(
    key: string,
    options?: EnterpriseInvitationRetrySecureStorageOptions
  ): Promise<void>;
  getItemAsync(
    key: string,
    options?: EnterpriseInvitationRetrySecureStorageOptions
  ): Promise<string | null>;
  isAvailableAsync?: () => Promise<boolean>;
  setItemAsync(
    key: string,
    value: string,
    options?: EnterpriseInvitationRetrySecureStorageOptions
  ): Promise<void>;
}

interface EnterpriseInvitationRetryLeaseStorageOptions {
  browserStorage?: EnterpriseInvitationRetryBrowserStorage | null;
  keychainService?: string;
  loadSecureStorage?: () => Promise<EnterpriseInvitationRetrySecureStorage | undefined>;
}

interface EnterpriseInvitationRetryRawStorage {
  read(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  write(key: string, value: string): Promise<void>;
}

const storageKeyPrefix = "digentra.enterprise.invitation-retry.v1";
const fingerprintPattern = /^[a-f0-9]{64}$/u;
const idempotencyKeyPattern = /^[A-Za-z0-9._~:+/=-]{1,255}$/u;
const persistedRecordKeys = [
  "expiresAt",
  "fingerprint",
  "idempotencyKey",
  "operation",
  "schemaVersion"
] as const;
let secureStorageOverride: EnterpriseInvitationRetrySecureStorage | undefined;

function custodyUnavailable(): EnterpriseApiError {
  return new EnterpriseApiError(
    "Enterprise invitation retry custody is unavailable; the mutation was not sent.",
    { code: "idempotency_custody_unavailable" }
  );
}

function assertFingerprint(fingerprint: string): string {
  if (!fingerprintPattern.test(fingerprint)) {
    throw new EnterpriseApiError(
      "Enterprise invitation retry custody rejected an invalid request fingerprint.",
      { code: "idempotency_fingerprint_invalid" }
    );
  }

  return fingerprint;
}

function storageKey(
  operation: EnterpriseInvitationRetryOperation,
  fingerprint: string
): string {
  return `${storageKeyPrefix}.${operation}.${assertFingerprint(fingerprint)}`;
}

function isRetryOperation(value: unknown): value is EnterpriseInvitationRetryOperation {
  return value === "invitation-accept" || value === "invitation-create";
}

function parseRecord(
  raw: string,
  expectedOperation: EnterpriseInvitationRetryOperation,
  expectedFingerprint: string
): EnterpriseInvitationRetryLeaseRecord | undefined {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;

    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      JSON.stringify(Object.keys(value).sort()) !== JSON.stringify([...persistedRecordKeys]) ||
      value.schemaVersion !== ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION ||
      !isRetryOperation(value.operation) ||
      value.operation !== expectedOperation ||
      typeof value.fingerprint !== "string" ||
      value.fingerprint !== expectedFingerprint ||
      !fingerprintPattern.test(value.fingerprint) ||
      typeof value.idempotencyKey !== "string" ||
      !idempotencyKeyPattern.test(value.idempotencyKey) ||
      typeof value.expiresAt !== "number" ||
      !Number.isSafeInteger(value.expiresAt) ||
      value.expiresAt <= 0
    ) {
      return undefined;
    }

    return Object.freeze({
      schemaVersion: ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
      operation: value.operation,
      fingerprint: value.fingerprint,
      idempotencyKey: value.idempotencyKey,
      expiresAt: value.expiresAt
    });
  } catch {
    return undefined;
  }
}

function browserSessionStorage(): EnterpriseInvitationRetryBrowserStorage | undefined {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return undefined;
  }

  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

async function loadDefaultSecureStorage() {
  if (secureStorageOverride) {
    return secureStorageOverride;
  }

  try {
    return (await import("expo-secure-store")) as EnterpriseInvitationRetrySecureStorage;
  } catch {
    return undefined;
  }
}

function browserRawStorage(
  storage: EnterpriseInvitationRetryBrowserStorage
): EnterpriseInvitationRetryRawStorage {
  return {
    async read(key) {
      return storage.getItem(key);
    },
    async remove(key) {
      storage.removeItem(key);
    },
    async write(key, value) {
      storage.setItem(key, value);
    }
  };
}

async function secureRawStorage(
  storage: EnterpriseInvitationRetrySecureStorage,
  keychainService: string
): Promise<EnterpriseInvitationRetryRawStorage> {
  if (storage.isAvailableAsync && !(await storage.isAvailableAsync())) {
    throw custodyUnavailable();
  }

  const options = {
    keychainAccessible: storage.WHEN_UNLOCKED_THIS_DEVICE_ONLY ?? storage.WHEN_UNLOCKED,
    keychainService
  };

  return {
    read: (key) => storage.getItemAsync(key, options),
    remove: (key) => storage.deleteItemAsync(key, options),
    write: (key, value) => storage.setItemAsync(key, value, options)
  };
}

export function createEnterpriseInvitationRetryLeaseStorage(
  options: EnterpriseInvitationRetryLeaseStorageOptions = {}
): EnterpriseInvitationRetryLeaseStorage {
  let rawStoragePromise: Promise<EnterpriseInvitationRetryRawStorage> | undefined;

  async function resolveRawStorage() {
    rawStoragePromise ??= (async () => {
      const explicitBrowserStorage = options.browserStorage;
      const browserStorage = explicitBrowserStorage === undefined
        ? browserSessionStorage()
        : explicitBrowserStorage ?? undefined;

      if (browserStorage) {
        return browserRawStorage(browserStorage);
      }

      if (
        explicitBrowserStorage === undefined &&
        typeof window !== "undefined" &&
        typeof document !== "undefined"
      ) {
        throw custodyUnavailable();
      }

      const secureStorage = await (
        options.loadSecureStorage ?? loadDefaultSecureStorage
      )();

      if (!secureStorage) {
        throw custodyUnavailable();
      }

      return secureRawStorage(
        secureStorage,
        options.keychainService ?? ENTERPRISE_SESSION_KEYCHAIN_SERVICE
      );
    })();

    return rawStoragePromise;
  }

  return {
    async read(operation, fingerprint) {
      const key = storageKey(operation, fingerprint);
      const storage = await resolveRawStorage();
      const raw = await storage.read(key);

      if (raw === null) {
        return undefined;
      }

      const parsed = parseRecord(raw, operation, fingerprint);

      if (!parsed) {
        await storage.remove(key);
      }

      return parsed;
    },
    async remove(operation, fingerprint) {
      const storage = await resolveRawStorage();
      await storage.remove(storageKey(operation, fingerprint));
    },
    async write(record) {
      const normalizedRecord = parseRecord(
        JSON.stringify(record),
        record.operation,
        record.fingerprint
      );

      if (!normalizedRecord) {
        throw new EnterpriseApiError(
          "Enterprise invitation retry custody rejected an invalid lease record.",
          { code: "idempotency_custody_record_invalid" }
        );
      }

      const storage = await resolveRawStorage();
      await storage.write(
        storageKey(normalizedRecord.operation, normalizedRecord.fingerprint),
        JSON.stringify(normalizedRecord)
      );
    }
  };
}

export function configureEnterpriseInvitationRetrySecureStorageForTests(
  storage?: EnterpriseInvitationRetrySecureStorage
) {
  secureStorageOverride = storage;
}
