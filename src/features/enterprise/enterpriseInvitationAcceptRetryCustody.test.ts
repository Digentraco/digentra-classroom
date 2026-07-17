import { describe, expect, it, vi } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  createEnterpriseInvitationAcceptRetryCustody,
  enterpriseInvitationAcceptRequestFingerprint
} from "./enterpriseInvitationAcceptRetryCustody";
import type {
  EnterpriseInvitationRetryLeaseRecord,
  EnterpriseInvitationRetryLeaseStorage
} from "./enterpriseInvitationRetryLeaseStorage";

const input = {
  acceptanceCode: "00112233445566778899AABBCCDDEEFF",
  deviceName: "Managed MacBook Pro",
  invitationId: "invitation_001"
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

  return storage;
}

function custody(storage: EnterpriseInvitationRetryLeaseStorage = createMemoryStorage()) {
  let sequence = 0;
  return createEnterpriseInvitationAcceptRetryCustody({
    createKey: () => `invitation-accept:unit:${++sequence}`,
    fingerprint: enterpriseInvitationAcceptRequestFingerprint,
    storage
  });
}

describe("enterprise invitation acceptance retry custody", () => {
  it("coalesces concurrent callers into one session credential outcome", async () => {
    const owner = custody();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const operation = vi.fn(async (lease: { idempotencyKey: string }) => {
      await gate;
      return { idempotencyKey: lease.idempotencyKey, sessionId: "session_001" };
    });
    const unexpected = vi.fn(async () => {
      throw new Error("second operation must be coalesced");
    });

    const first = owner.run(input, operation);
    const second = owner.run({ ...input }, unexpected);
    release();

    await expect(first).resolves.toEqual({
      idempotencyKey: "invitation-accept:unit:1",
      sessionId: "session_001"
    });
    await expect(second).resolves.toEqual({
      idempotencyKey: "invitation-accept:unit:1",
      sessionId: "session_001"
    });
    expect(operation).toHaveBeenCalledTimes(1);
    expect(unexpected).not.toHaveBeenCalled();
  });

  it("retains the key after unknown outcomes and releases it after success", async () => {
    const owner = custody();
    let firstKey = "";

    await expect(owner.run(input, async (lease) => {
      firstKey = lease.idempotencyKey;
      throw new EnterpriseApiError("unknown", { status: 503 });
    })).rejects.toMatchObject({ status: 503 });

    await expect(owner.run(input, async (lease) => lease.idempotencyKey)).resolves.toBe(firstKey);
    await expect(owner.run(input, async (lease) => lease.idempotencyKey)).resolves.not.toBe(firstKey);
  });

  it("restores the same acceptance key through a new owner after an app restart", async () => {
    const storage = createMemoryStorage();
    const firstOwner = custody(storage);
    let firstKey = "";

    await expect(firstOwner.run(input, async (lease) => {
      firstKey = lease.idempotencyKey;
      throw new TypeError("native app stopped after send");
    })).rejects.toThrow("native app stopped after send");

    const restartedOwner = custody(storage);
    await expect(restartedOwner.run(input, async (lease) => lease.idempotencyKey))
      .resolves.toBe(firstKey);
  });

  it("fingerprints the secret-bearing request without returning the raw acceptance code", async () => {
    const fingerprint = await enterpriseInvitationAcceptRequestFingerprint(input);

    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/u);
    expect(fingerprint).not.toContain(input.acceptanceCode);
    await expect(enterpriseInvitationAcceptRequestFingerprint({
      ...input,
      acceptanceCode: "FFEEDDCCBBAA99887766554433221100"
    })).resolves.not.toBe(fingerprint);
  });
});
