import { createHash } from "crypto";
import {
  AuditIntegrityReport,
  AuditLogEntry
} from "../../src/features/enterprise/types";

const auditGenesisHash = "GENESIS";

export class AuditIntegrityError extends Error {
  constructor(message = "Audit log integrity check failed before persistence.") {
    super(message);
    this.name = "AuditIntegrityError";
  }
}

function sortMetadata(metadata: AuditLogEntry["metadata"]) {
  if (!metadata) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(metadata).sort(([left], [right]) => left.localeCompare(right))
  );
}

function auditHashPayload(entry: AuditLogEntry, previousHash: string) {
  return {
    id: entry.id,
    tenantId: entry.tenantId,
    requestId: entry.requestId,
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRoles: entry.actorRoles,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    createdAt: entry.createdAt,
    ipAddress: entry.ipAddress,
    userAgent: entry.userAgent,
    metadata: sortMetadata(entry.metadata),
    previousHash
  };
}

function calculateAuditHash(entry: AuditLogEntry, previousHash: string): string {
  return createHash("sha256")
    .update(JSON.stringify(auditHashPayload(entry, previousHash)))
    .digest("hex");
}

function auditEntryHasSeal(entry: AuditLogEntry): boolean {
  return Boolean(entry.previousHash && entry.hash);
}

export function buildAuditIntegrityReport(
  auditLog: AuditLogEntry[]
): AuditIntegrityReport {
  let previousHash = auditGenesisHash;
  let sealedEntries = 0;

  for (const entry of [...auditLog].reverse()) {
    if (!auditEntryHasSeal(entry)) {
      return {
        checkedAt: new Date().toISOString(),
        valid: false,
        totalEntries: auditLog.length,
        sealedEntries,
        latestHash: previousHash === auditGenesisHash ? undefined : previousHash,
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry is missing hash seal."
      };
    }

    if (entry.previousHash !== previousHash) {
      return {
        checkedAt: new Date().toISOString(),
        valid: false,
        totalEntries: auditLog.length,
        sealedEntries,
        latestHash: previousHash === auditGenesisHash ? undefined : previousHash,
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry previous hash does not match the chain."
      };
    }

    const expectedHash = calculateAuditHash(entry, previousHash);

    if (entry.hash !== expectedHash) {
      return {
        checkedAt: new Date().toISOString(),
        valid: false,
        totalEntries: auditLog.length,
        sealedEntries,
        latestHash: previousHash === auditGenesisHash ? undefined : previousHash,
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry hash does not match its payload."
      };
    }

    sealedEntries += 1;
    previousHash = entry.hash;
  }

  return {
    checkedAt: new Date().toISOString(),
    valid: true,
    totalEntries: auditLog.length,
    sealedEntries,
    latestHash: previousHash === auditGenesisHash ? undefined : previousHash
  };
}

function assertAuditLogCanBeResealed(auditLog: AuditLogEntry[]): void {
  let previousHash = auditGenesisHash;
  let hasUnsealedTail = false;

  for (const entry of [...auditLog].reverse()) {
    if (!auditEntryHasSeal(entry)) {
      hasUnsealedTail = true;
      continue;
    }

    if (hasUnsealedTail) {
      throw new AuditIntegrityError();
    }

    if (
      entry.previousHash !== previousHash ||
      entry.hash !== calculateAuditHash(entry, previousHash)
    ) {
      throw new AuditIntegrityError();
    }

    previousHash = entry.hash;
  }
}

export function sealAuditLog(auditLog: AuditLogEntry[]): AuditLogEntry[] {
  assertAuditLogCanBeResealed(auditLog);

  let previousHash = auditGenesisHash;
  const sealedById = new Map<string, AuditLogEntry>();

  for (const entry of [...auditLog].reverse()) {
    const previous = previousHash;
    const hash = calculateAuditHash(entry, previous);
    const sealedEntry = {
      ...entry,
      previousHash: previous,
      hash
    };

    sealedById.set(entry.id, sealedEntry);
    previousHash = hash;
  }

  return auditLog.map((entry) => sealedById.get(entry.id) ?? entry);
}
