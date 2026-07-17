import { describe, expect, it, vi } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  createEnterpriseInvitationCreateRetryCustody,
  enterpriseInvitationCreateRequestFingerprint
} from "./enterpriseInvitationCreateRetryCustody";
import {
  ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS,
  type EnterpriseInvitationRetryLeaseRecord,
  type EnterpriseInvitationRetryLeaseStorage
} from "./enterpriseInvitationRetryLeaseStorage";
import type { CreateEnterpriseInvitationInput } from "./types";

const baseInput: CreateEnterpriseInvitationInput = {
  email: "teacher@school.example",
  expiresInDays: 7,
  name: "Ada Teacher",
  organizationUnitId: "ou_primary",
  roles: ["teacher"]
};

function createMemoryStorage() {
  const records = new Map<string, EnterpriseInvitationRetryLeaseRecord>();
  const key = (operation: string, fingerprint: string) => `${operation}:${fingerprint}`;
  const storage: EnterpriseInvitationRetryLeaseStorage = {
    read: vi.fn(async (operation, fingerprint) => records.get(key(operation, fingerprint))),
    remove: vi.fn(async (operation, fingerprint) => {
      records.delete(key(operation, fingerprint));
    }),
    write: vi.fn(async (record) => {
      records.set(key(record.operation, record.fingerprint), record);
    })
  };

  return { records, storage };
}

function createHarness(options: {
  createKey?: () => string;
  now?: () => number;
  storage?: EnterpriseInvitationRetryLeaseStorage;
} = {}) {
  let sequence = 0;
  const createKey = vi.fn(
    options.createKey ?? (() => `invitation-create:unit:${++sequence}`)
  );
  const storage = options.storage ?? createMemoryStorage().storage;
  const custody = createEnterpriseInvitationCreateRetryCustody({
    createKey,
    fingerprint: enterpriseInvitationCreateRequestFingerprint,
    now: options.now,
    storage
  });

  return { createKey, custody, storage };
}

describe("enterprise invitation create retry custody", () => {
  it("coalesces concurrent callers into one network outcome and one credential", async () => {
    const { createKey, custody } = createHarness();
    let resolveFirst!: (value: { acceptanceCode: string }) => void;
    const firstOperation = vi.fn(() => new Promise<{ acceptanceCode: string }>((resolve) => {
      resolveFirst = resolve;
    }));
    const secondOperation = vi.fn(async () => {
      throw new EnterpriseApiError("already processing", { status: 423 });
    });

    const first = custody.run(baseInput, firstOperation);
    const second = custody.run({ ...baseInput }, secondOperation);
    await vi.waitFor(() => expect(firstOperation).toHaveBeenCalledTimes(1));
    resolveFirst({ acceptanceCode: "00112233445566778899AABBCCDDEEFF" });

    await expect(first).resolves.toEqual({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF"
    });
    await expect(second).resolves.toEqual({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF"
    });
    expect(secondOperation).not.toHaveBeenCalled();
    expect(createKey).toHaveBeenCalledTimes(1);
  });

  it.each([new TypeError("network unavailable"), ...[408, 423, 425, 429, 500, 502, 503]
    .map((status) => new EnterpriseApiError("retry", { status }))])(
    "retains the same key after an outcome-unknown failure %#",
    async (error) => {
      const { createKey, custody } = createHarness();
      let firstKey = "";

      await expect(custody.run(baseInput, async (lease) => {
        firstKey = lease.idempotencyKey;
        throw error;
      })).rejects.toBe(error);
      await expect(custody.run({ ...baseInput }, async (lease) => {
        expect(lease.idempotencyKey).toBe(firstKey);
        return "recovered";
      })).resolves.toBe("recovered");
      expect(createKey).toHaveBeenCalledTimes(1);
    }
  );

  it.each([400, 401, 403, 404, 409, 422])(
    "releases the key after definitive rejection status %s",
    async (status) => {
      const { createKey, custody } = createHarness();
      let firstKey = "";

      await expect(custody.run(baseInput, async (lease) => {
        firstKey = lease.idempotencyKey;
        throw new EnterpriseApiError("rejected", { status });
      })).rejects.toMatchObject({ status });
      await custody.run(baseInput, async (lease) => {
        expect(lease.idempotencyKey).not.toBe(firstKey);
      });
      expect(createKey).toHaveBeenCalledTimes(2);
    }
  );

  it("releases the key once all coalesced callers receive a successful result", async () => {
    const { createKey, custody } = createHarness();
    let firstKey = "";

    await custody.run(baseInput, async (lease) => {
      firstKey = lease.idempotencyKey;
      return "created";
    });
    await custody.run(baseInput, async (lease) => {
      expect(lease.idempotencyKey).not.toBe(firstKey);
    });
    expect(createKey).toHaveBeenCalledTimes(2);
  });

  it("keeps distinct request payloads in distinct concurrent custody slots", async () => {
    const { createKey, custody } = createHarness();
    const keys: string[] = [];

    await Promise.all([
      custody.run(baseInput, async (lease) => keys.push(lease.idempotencyKey)),
      custody.run({ ...baseInput, email: "other@school.example" }, async (lease) =>
        keys.push(lease.idempotencyKey))
    ]);
    expect(new Set(keys).size).toBe(2);
    expect(createKey).toHaveBeenCalledTimes(2);
  });

  it("restores the same key after a full owner reload while the outcome remains unknown", async () => {
    const { storage } = createMemoryStorage();
    const first = createHarness({ storage });
    let firstKey = "";

    await expect(first.custody.run(baseInput, async (lease) => {
      firstKey = lease.idempotencyKey;
      throw new TypeError("response lost before reload");
    })).rejects.toThrow("response lost before reload");

    const reloaded = createHarness({ storage });
    await expect(reloaded.custody.run(baseInput, async (lease) => lease.idempotencyKey))
      .resolves.toBe(firstKey);
    expect(reloaded.createKey).not.toHaveBeenCalled();
  });

  it("removes an expired durable key and creates a fresh five-minute lease", async () => {
    let now = Date.parse("2026-07-14T12:00:00.000Z");
    let sequence = 0;
    const createKey = () => `invitation-create:expiry:${++sequence}`;
    const { storage } = createMemoryStorage();
    const first = createHarness({ createKey, now: () => now, storage });
    let expiredKey = "";

    await expect(first.custody.run(baseInput, async (lease) => {
      expiredKey = lease.idempotencyKey;
      throw new TypeError("unknown");
    })).rejects.toThrow("unknown");
    now += ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS + 1;

    const reloaded = createHarness({ createKey, now: () => now, storage });
    await reloaded.custody.run(baseInput, async (lease) => {
      expect(lease.idempotencyKey).not.toBe(expiredKey);
    });
    expect(reloaded.createKey).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalled();
  });

  it("fingerprints normalized request values without retaining raw PII in the key", async () => {
    const normalized = await enterpriseInvitationCreateRequestFingerprint(baseInput);
    const padded = await enterpriseInvitationCreateRequestFingerprint({
      ...baseInput,
      email: `  ${baseInput.email}  `,
      name: ` ${baseInput.name} `,
      organizationUnitId: ` ${baseInput.organizationUnitId} `
    });
    const changed = await enterpriseInvitationCreateRequestFingerprint({
      ...baseInput,
      roles: ["teacher", "school_admin"]
    });

    expect(normalized).toMatch(/^[a-f0-9]{64}$/);
    expect(padded).toBe(normalized);
    expect(changed).not.toBe(normalized);
    expect(normalized).not.toContain("teacher@school.example");
  });
});
