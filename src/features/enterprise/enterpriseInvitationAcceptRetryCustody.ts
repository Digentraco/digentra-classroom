import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
  ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS,
  type EnterpriseInvitationRetryLeaseRecord,
  type EnterpriseInvitationRetryLeaseStorage
} from "./enterpriseInvitationRetryLeaseStorage";
import type { AcceptEnterpriseInvitationInput } from "./types";

export interface EnterpriseInvitationAcceptIdempotencyLease {
  readonly fingerprint: string;
  readonly idempotencyKey: string;
}

interface EnterpriseInvitationAcceptRetryCustodyOptions {
  createKey: () => string;
  fingerprint: (input: AcceptEnterpriseInvitationInput) => Promise<string>;
  now?: () => number;
  storage: EnterpriseInvitationRetryLeaseStorage;
}

interface EnterpriseInvitationAcceptRetryCustody {
  run<Result>(
    input: AcceptEnterpriseInvitationInput,
    operation: (lease: EnterpriseInvitationAcceptIdempotencyLease) => Promise<Result>
  ): Promise<Result>;
}

function canonicalInvitationAcceptRequest(input: AcceptEnterpriseInvitationInput): string {
  return JSON.stringify({
    acceptanceCode: input.acceptanceCode,
    deviceName: input.deviceName.trim(),
    invitationId: input.invitationId.trim()
  });
}

export async function enterpriseInvitationAcceptRequestFingerprint(
  input: AcceptEnterpriseInvitationInput
): Promise<string> {
  const canonical = canonicalInvitationAcceptRequest(input);
  const subtle = globalThis.crypto?.subtle;

  if (subtle && typeof TextEncoder !== "undefined") {
    const digest = await subtle.digest("SHA-256", new TextEncoder().encode(canonical));
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  const Crypto = await import("expo-crypto");
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, canonical);
}

function retainInvitationAcceptIdempotencyKey(error: unknown): boolean {
  if (!(error instanceof EnterpriseApiError) || error.status === undefined) {
    return true;
  }

  return (
    error.status === 408 ||
    error.status === 423 ||
    error.status === 425 ||
    error.status === 429 ||
    error.status >= 500
  );
}

export function createEnterpriseInvitationAcceptRetryCustody(
  options: EnterpriseInvitationAcceptRetryCustodyOptions
): EnterpriseInvitationAcceptRetryCustody {
  const pendingByFingerprint = new Map<string, EnterpriseInvitationRetryLeaseRecord>();
  const inFlightByCanonicalRequest = new Map<string, Promise<unknown>>();
  const inFlightByFingerprint = new Map<string, Promise<unknown>>();

  async function releaseIfCurrent(lease: EnterpriseInvitationAcceptIdempotencyLease) {
    const current = pendingByFingerprint.get(lease.fingerprint);

    if (current?.idempotencyKey === lease.idempotencyKey) {
      await options.storage.remove("invitation-accept", lease.fingerprint);
      pendingByFingerprint.delete(lease.fingerprint);
    }
  }

  async function acquireLease(fingerprint: string): Promise<EnterpriseInvitationRetryLeaseRecord> {
    const now = options.now?.() ?? Date.now();
    const memoryLease = pendingByFingerprint.get(fingerprint);

    if (memoryLease?.expiresAt && memoryLease.expiresAt > now) {
      return memoryLease;
    }

    if (memoryLease) {
      pendingByFingerprint.delete(fingerprint);
    }

    const durableLease = await options.storage.read("invitation-accept", fingerprint);

    if (durableLease && durableLease.expiresAt > now) {
      pendingByFingerprint.set(fingerprint, durableLease);
      return durableLease;
    }

    if (durableLease) {
      await options.storage.remove("invitation-accept", fingerprint);
    }

    const idempotencyKey = options.createKey().trim();

    if (!idempotencyKey) {
      throw new EnterpriseApiError(
        "Enterprise invitation acceptance could not establish idempotency custody.",
        { code: "idempotency_key_unavailable" }
      );
    }

    const created = Object.freeze({
      schemaVersion: ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
      operation: "invitation-accept" as const,
      fingerprint,
      idempotencyKey,
      expiresAt: now + ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS
    });
    await options.storage.write(created);
    pendingByFingerprint.set(fingerprint, created);
    return created;
  }

  return {
    async run<Result>(
      input: AcceptEnterpriseInvitationInput,
      operation: (lease: EnterpriseInvitationAcceptIdempotencyLease) => Promise<Result>
    ) {
      const canonicalRequest = canonicalInvitationAcceptRequest(input);
      const canonicalInFlight = inFlightByCanonicalRequest.get(canonicalRequest);

      if (canonicalInFlight) {
        return canonicalInFlight as Promise<Result>;
      }

      let canonicalOperationPromise!: Promise<Result>;
      canonicalOperationPromise = Promise.resolve().then(async () => {
        const fingerprint = await options.fingerprint(input);
        const fingerprintInFlight = inFlightByFingerprint.get(fingerprint);

        if (fingerprintInFlight) {
          return fingerprintInFlight as Promise<Result>;
        }

        const lease = await acquireLease(fingerprint);
        let operationPromise!: Promise<Result>;

        operationPromise = Promise.resolve()
          .then(() => operation(lease))
          .then(async (result) => {
            await releaseIfCurrent(lease);
            return result;
          }, async (error: unknown) => {
            if (!retainInvitationAcceptIdempotencyKey(error)) {
              await releaseIfCurrent(lease);
            }
            throw error;
          })
          .finally(() => {
            if (inFlightByFingerprint.get(fingerprint) === operationPromise) {
              inFlightByFingerprint.delete(fingerprint);
            }
          });
        inFlightByFingerprint.set(fingerprint, operationPromise);
        return operationPromise;
      }).finally(() => {
        if (inFlightByCanonicalRequest.get(canonicalRequest) === canonicalOperationPromise) {
          inFlightByCanonicalRequest.delete(canonicalRequest);
        }
      });
      inFlightByCanonicalRequest.set(canonicalRequest, canonicalOperationPromise);
      return canonicalOperationPromise;
    }
  };
}
