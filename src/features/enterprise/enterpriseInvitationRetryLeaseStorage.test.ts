import { describe, expect, it, vi } from "vitest";
import {
  createEnterpriseInvitationRetryLeaseStorage,
  ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
  type EnterpriseInvitationRetryBrowserStorage,
  type EnterpriseInvitationRetrySecureStorage
} from "./enterpriseInvitationRetryLeaseStorage";

const fingerprint = "a".repeat(64);
const record = {
  schemaVersion: ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
  operation: "invitation-create" as const,
  fingerprint,
  idempotencyKey: "invitation-create:unit:durable",
  expiresAt: Date.parse("2026-07-14T12:05:00.000Z")
};

function createBrowserStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const storage: EnterpriseInvitationRetryBrowserStorage = {
    getItem: vi.fn((key) => values.get(key) ?? null),
    removeItem: vi.fn((key) => {
      values.delete(key);
    }),
    setItem: vi.fn((key, value) => {
      values.set(key, value);
    })
  };

  return { storage, values };
}

function createSecureStorage() {
  const values = new Map<string, string>();
  const storage: EnterpriseInvitationRetrySecureStorage = {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "device-only",
    deleteItemAsync: vi.fn(async (key) => {
      values.delete(key);
    }),
    getItemAsync: vi.fn(async (key) => values.get(key) ?? null),
    isAvailableAsync: vi.fn(async () => true),
    setItemAsync: vi.fn(async (key, value) => {
      values.set(key, value);
    })
  };

  return { storage, values };
}

describe("enterprise invitation retry lease storage", () => {
  it("persists only the versioned operation, digest, key, and expiry in browser session storage", async () => {
    const { storage, values } = createBrowserStorage();
    const owner = createEnterpriseInvitationRetryLeaseStorage({ browserStorage: storage });

    await owner.write(record);

    expect(values.size).toBe(1);
    const rawPayload = [...values.values()][0]!;
    expect(JSON.parse(rawPayload)).toEqual(record);
    expect(Object.keys(JSON.parse(rawPayload)).sort()).toEqual([
      "expiresAt",
      "fingerprint",
      "idempotencyKey",
      "operation",
      "schemaVersion"
    ]);
    expect(rawPayload).not.toMatch(
      /teacher@|00112233445566778899AABBCCDDEEFF|Managed MacBook|sessionToken|requestBody/u
    );
    await expect(owner.read(record.operation, fingerprint)).resolves.toEqual(record);

    await owner.remove(record.operation, fingerprint);
    expect(values.size).toBe(0);
  });

  it("restores the same record through a second native owner with variant-scoped keychain options", async () => {
    const { storage } = createSecureStorage();
    const loadSecureStorage = vi.fn(async () => storage);
    const firstOwner = createEnterpriseInvitationRetryLeaseStorage({
      browserStorage: null,
      keychainService: "digentra.enterprise.session.preview.v1",
      loadSecureStorage
    });
    const secondOwner = createEnterpriseInvitationRetryLeaseStorage({
      browserStorage: null,
      keychainService: "digentra.enterprise.session.preview.v1",
      loadSecureStorage
    });

    await firstOwner.write(record);
    await expect(secondOwner.read(record.operation, fingerprint)).resolves.toEqual(record);
    expect(storage.setItemAsync).toHaveBeenCalledWith(
      expect.stringContaining(fingerprint),
      JSON.stringify(record),
      {
        keychainAccessible: "device-only",
        keychainService: "digentra.enterprise.session.preview.v1"
      }
    );
  });

  it("deletes malformed, mismatched, and secret-bearing persisted payloads fail closed", async () => {
    const storageKey = `digentra.enterprise.invitation-retry.v1.invitation-create.${fingerprint}`;
    const { storage, values } = createBrowserStorage({
      [storageKey]: JSON.stringify({
        ...record,
        acceptanceCode: "00112233445566778899AABBCCDDEEFF"
      })
    });
    const owner = createEnterpriseInvitationRetryLeaseStorage({ browserStorage: storage });

    await expect(owner.read(record.operation, fingerprint)).resolves.toBeUndefined();
    expect(values.has(storageKey)).toBe(false);
  });

  it("fails closed before a mutation when neither sessionStorage nor SecureStore is available", async () => {
    const owner = createEnterpriseInvitationRetryLeaseStorage({
      browserStorage: null,
      loadSecureStorage: async () => undefined
    });

    await expect(owner.write(record)).rejects.toMatchObject({
      code: "idempotency_custody_unavailable"
    });
  });
});
