import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
  ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS,
  type EnterpriseInvitationRetryLeaseRecord,
  type EnterpriseInvitationRetryLeaseStorage
} from "./enterpriseInvitationRetryLeaseStorage";
import type { CreateEnterpriseInvitationInput } from "./types";

export interface EnterpriseInvitationCreateIdempotencyLease {
  readonly fingerprint: string;
  readonly idempotencyKey: string;
}

interface EnterpriseInvitationCreateRetryCustodyOptions {
  createKey: () => string;
  fingerprint: (input: CreateEnterpriseInvitationInput) => Promise<string>;
  now?: () => number;
  storage: EnterpriseInvitationRetryLeaseStorage;
}

interface EnterpriseInvitationCreateRetryCustody {
  run<Result>(
    input: CreateEnterpriseInvitationInput,
    operation: (lease: EnterpriseInvitationCreateIdempotencyLease) => Promise<Result>
  ): Promise<Result>;
}

function canonicalInvitationCreateRequest(input: CreateEnterpriseInvitationInput): string {
  return JSON.stringify({
    email: input.email.trim(),
    expiresInDays: input.expiresInDays,
    ...(input.name === undefined ? {} : { name: input.name.trim() }),
    ...(input.organizationUnitId === undefined
      ? {}
      : { organizationUnitId: input.organizationUnitId.trim() }),
    roles: [...input.roles]
  });
}

export async function enterpriseInvitationCreateRequestFingerprint(
  input: CreateEnterpriseInvitationInput
): Promise<string> {
  const canonical = canonicalInvitationCreateRequest(input);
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

function retainInvitationCreateIdempotencyKey(error: unknown): boolean {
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

export function createEnterpriseInvitationCreateRetryCustody(
  options: EnterpriseInvitationCreateRetryCustodyOptions
): EnterpriseInvitationCreateRetryCustody {
  const pendingByFingerprint = new Map<
    string,
    EnterpriseInvitationRetryLeaseRecord
  >();
  const inFlightByCanonicalRequest = new Map<string, Promise<unknown>>();
  const inFlightByFingerprint = new Map<string, Promise<unknown>>();

  async function releaseIfCurrent(lease: EnterpriseInvitationCreateIdempotencyLease) {
    const current = pendingByFingerprint.get(lease.fingerprint);

    if (current?.idempotencyKey === lease.idempotencyKey) {
      await options.storage.remove("invitation-create", lease.fingerprint);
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

    const durableLease = await options.storage.read("invitation-create", fingerprint);

    if (durableLease && durableLease.expiresAt > now) {
      pendingByFingerprint.set(fingerprint, durableLease);
      return durableLease;
    }

    if (durableLease) {
      await options.storage.remove("invitation-create", fingerprint);
    }

    const idempotencyKey = options.createKey().trim();

    if (!idempotencyKey) {
      throw new EnterpriseApiError(
        "Enterprise invitation creation could not establish idempotency custody.",
        { code: "idempotency_key_unavailable" }
      );
    }

    const created = Object.freeze({
      schemaVersion: ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION,
      operation: "invitation-create" as const,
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
      input: CreateEnterpriseInvitationInput,
      operation: (lease: EnterpriseInvitationCreateIdempotencyLease) => Promise<Result>
    ) {
      const canonicalRequest = canonicalInvitationCreateRequest(input);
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
            if (!retainInvitationCreateIdempotencyKey(error)) {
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
