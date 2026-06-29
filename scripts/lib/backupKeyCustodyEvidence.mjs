import path from "node:path";

export const BACKUP_KEY_CUSTODY_EVIDENCE_SCHEMA =
  "digentra-backup-key-custody-evidence-v1";
export const DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH =
  "work/enterprise-backup-key-custody-evidence.json";

const allowedKmsProviders = new Set([
  "aws_kms",
  "azure_key_vault",
  "cloudflare_secrets",
  "digitalocean_secrets",
  "external_kms",
  "gcp_cloud_kms",
  "github_environment_secret"
]);
const allowedSourceKinds = new Set([
  "kms-api",
  "secret-manager-export",
  "provider-console-export",
  "change-management-export"
]);
const requiredCustodianRoles = new Set([
  "database-owner",
  "recovery-owner",
  "security-owner"
]);
const requiredApprovalRoles = new Set([
  "database-owner",
  "security-owner"
]);
const requiredBackupEvidenceCommands = new Map([
  ["encryptedBackupCommand", "npm run db:backup:encrypted"],
  ["restoreDrillCommand", "npm run db:restore-drill -- --require-encrypted-backup"],
  ["promotionGateCommand", "npm run verify:enterprise-database-promotion-evidence"]
]);

const secretKeyPattern =
  /(?:authorization|bearer|connection[_-]?string|database[_-]?url|dsn|endpoint|host(?:name)?|password|private[_-]?key|raw[_-]?key|plaintext|plain[_-]?text|secret|token|uri|url)$/iu;
const secretValuePatterns = [
  /DATABASE_BACKUP_ENCRYPTION_KEY/u,
  /postgres(?:ql)?:\/\/[^\s"']+/iu,
  /\bbearer\s+[a-z0-9._~+/=-]+/iu,
  /\bdop_v1_[a-z0-9_-]+/iu,
  /\bsk-[a-z0-9_-]+/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u
];

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function hasSha256(value) {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/u.test(value);
}

function positiveInteger(value) {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestampMs = Date.parse(value);

  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  return {
    iso: new Date(timestampMs).toISOString(),
    timestampMs
  };
}

function minutesBetween(later, earlier) {
  return (later.timestampMs - earlier.timestampMs) / 60000;
}

function daysBetween(later, earlier) {
  return minutesBetween(later, earlier) / (60 * 24);
}

function isWorkJsonArtifactPath(value) {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  const normalized = value.trim().replace(/\\/gu, "/");

  return (
    !path.isAbsolute(normalized) &&
    normalized.startsWith("work/") &&
    normalized.endsWith(".json") &&
    !normalized.split("/").includes("..")
  );
}

export function resolveBackupKeyCustodyEvidencePath(evidencePath, options = {}) {
  const baseRoot = options.rootDir ?? process.cwd();
  const workRoot = path.join(baseRoot, "work");
  const candidate = evidencePath?.trim() || DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH;

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(candidate)) {
    return {
      error: "Backup key custody evidence path must be a local JSON artifact."
    };
  }

  const absolutePath = path.isAbsolute(candidate)
    ? path.normalize(candidate)
    : path.resolve(baseRoot, candidate);
  const relativePath = path.relative(baseRoot, absolutePath).split(path.sep).join("/");
  const relativeToWork = path.relative(workRoot, absolutePath);

  if (
    !relativeToWork ||
    relativeToWork.startsWith("..") ||
    path.isAbsolute(relativeToWork)
  ) {
    return {
      error: "Backup key custody evidence path must stay under work/.",
      path: absolutePath
    };
  }

  if (path.extname(absolutePath) !== ".json") {
    return {
      error: "Backup key custody evidence path must be a JSON artifact.",
      path: absolutePath
    };
  }

  return {
    path: absolutePath,
    relativePath
  };
}

function collectSecretIssues(value, issues, segments = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectSecretIssues(item, issues, [...segments, String(index)]));
    return issues;
  }

  if (!isObject(value)) {
    if (
      typeof value === "string" &&
      secretValuePatterns.some((pattern) => pattern.test(value))
    ) {
      issues.push(`secret-like-value:${segments.join(".") || "$"}`);
    }

    return issues;
  }

  for (const [key, child] of Object.entries(value)) {
    const childSegments = [...segments, key];

    if (secretKeyPattern.test(key)) {
      issues.push(`secret-like-key:${childSegments.join(".")}`);
    }

    collectSecretIssues(child, issues, childSegments);
  }

  return issues;
}

function validateBoundedTimestamp({
  futureIssue,
  issues,
  maxAgeDays,
  missingIssue,
  now,
  staleIssue,
  value
}) {
  const timestamp = parseTimestamp(value);

  if (!timestamp) {
    issues.push(missingIssue);
    return undefined;
  }

  if (now) {
    const futureSkewMinutes = minutesBetween(timestamp, now);

    if (futureSkewMinutes > 5) {
      issues.push(futureIssue);
    }

    if (maxAgeDays && daysBetween(now, timestamp) > maxAgeDays) {
      issues.push(staleIssue);
    }
  }

  return timestamp;
}

function buildSourceEvidenceIssues(evidence) {
  const source = evidence?.source;
  const issues = [];

  if (!isObject(source)) {
    return ["missing-source"];
  }

  if (!allowedSourceKinds.has(source.kind)) {
    issues.push("invalid-source-kind");
  }

  if (typeof source.capturedBy !== "string" || !source.capturedBy.trim()) {
    issues.push("missing-source-captured-by");
  }

  if (typeof source.changeTicket !== "string" || !source.changeTicket.trim()) {
    issues.push("missing-source-change-ticket");
  }

  const artifacts = asArray(source.evidenceArtifacts);

  if (!artifacts.length) {
    issues.push("missing-key-custody-evidence-artifacts");
  }

  artifacts.forEach((artifact, index) => {
    if (!isWorkJsonArtifactPath(artifact?.path)) {
      issues.push(`invalid-key-custody-evidence-artifact-path:${index}`);
    }

    if (!hasSha256(artifact?.sha256)) {
      issues.push(`invalid-key-custody-evidence-artifact-sha256:${index}`);
    }

    if (typeof artifact?.label !== "string" || !artifact.label.trim()) {
      issues.push(`missing-key-custody-evidence-artifact-label:${index}`);
    }
  });

  return issues;
}

function buildKmsKeyIssues(evidence, now, maxRotationCadenceDays) {
  const kmsKey = evidence?.kmsKey;
  const issues = [];

  if (!isObject(kmsKey)) {
    return ["missing-kms-key"];
  }

  if (!allowedKmsProviders.has(kmsKey.provider)) {
    issues.push("invalid-kms-provider");
  }

  if (!hasSha256(kmsKey.keyIdSha256)) {
    issues.push("invalid-kms-key-id-sha256");
  }

  if (typeof kmsKey.region !== "string" || !kmsKey.region.trim()) {
    issues.push("missing-kms-region");
  }

  if (typeof kmsKey.alias !== "string" || !kmsKey.alias.trim()) {
    issues.push("missing-kms-key-alias");
  }

  if (kmsKey.rotationEnabled !== true) {
    issues.push("kms-rotation-not-enabled");
  }

  const lastRotatedAt = validateBoundedTimestamp({
    futureIssue: "kms-last-rotated-at-in-future",
    issues,
    maxAgeDays: maxRotationCadenceDays,
    missingIssue: "invalid-kms-last-rotated-at",
    now,
    staleIssue: "kms-key-rotation-overdue",
    value: kmsKey.lastRotatedAt
  });
  const nextRotationDueAt = parseTimestamp(kmsKey.nextRotationDueAt);

  if (!nextRotationDueAt) {
    issues.push("invalid-kms-next-rotation-due-at");
  }

  if (now && nextRotationDueAt) {
    if (nextRotationDueAt.timestampMs <= now.timestampMs) {
      issues.push("kms-next-rotation-overdue");
    }

    if (daysBetween(nextRotationDueAt, now) > maxRotationCadenceDays + 7) {
      issues.push("kms-next-rotation-too-far");
    }
  }

  if (
    lastRotatedAt &&
    nextRotationDueAt &&
    daysBetween(nextRotationDueAt, lastRotatedAt) > maxRotationCadenceDays + 7
  ) {
    issues.push("kms-rotation-window-exceeds-policy");
  }

  return issues;
}

function buildCustodianIssues(evidence, now, maxCustodianReviewAgeDays) {
  const custodians = asArray(evidence?.custodians);
  const issues = [];
  const seenRoles = new Set();

  if (!custodians.length) {
    issues.push("missing-custodians");
  }

  custodians.forEach((custodian, index) => {
    if (!requiredCustodianRoles.has(custodian?.role)) {
      issues.push(`invalid-custodian-role:${index}`);
    } else {
      seenRoles.add(custodian.role);
    }

    if (!hasSha256(custodian?.identitySha256)) {
      issues.push(`invalid-custodian-identity-sha256:${index}`);
    }

    if (custodian?.mfaRequired !== true) {
      issues.push(`custodian-mfa-not-required:${index}`);
    }

    validateBoundedTimestamp({
      futureIssue: `custodian-reviewed-at-in-future:${index}`,
      issues,
      maxAgeDays: maxCustodianReviewAgeDays,
      missingIssue: `invalid-custodian-reviewed-at:${index}`,
      now,
      staleIssue: `custodian-review-stale:${index}`,
      value: custodian?.reviewedAt
    });
  });

  for (const role of requiredCustodianRoles) {
    if (!seenRoles.has(role)) {
      issues.push(`missing-custodian-role:${role}`);
    }
  }

  return issues;
}

function buildRotationIssues(evidence, now, maxRotationCadenceDays, maxRotationDrillAgeDays) {
  const rotation = evidence?.rotation;
  const issues = [];

  if (!isObject(rotation)) {
    return ["missing-rotation"];
  }

  const cadenceDays = positiveInteger(rotation.cadenceDays);

  if (!cadenceDays || cadenceDays > maxRotationCadenceDays) {
    issues.push("invalid-rotation-cadence-days");
  }

  validateBoundedTimestamp({
    futureIssue: "rotation-drill-at-in-future",
    issues,
    maxAgeDays: maxRotationDrillAgeDays,
    missingIssue: "invalid-last-rotation-drill-at",
    now,
    staleIssue: "rotation-drill-stale",
    value: rotation.lastRotationDrillAt
  });

  if (!hasSha256(rotation.emergencyRotationRunbookSha256)) {
    issues.push("invalid-emergency-rotation-runbook-sha256");
  }

  return issues;
}

function buildRecoveryOwnershipIssues(evidence, now, maxCustodianReviewAgeDays) {
  const ownership = evidence?.recoveryOwnership;
  const issues = [];

  if (!isObject(ownership)) {
    return ["missing-recovery-ownership"];
  }

  if (typeof ownership.primaryOwnerRole !== "string" || !ownership.primaryOwnerRole.trim()) {
    issues.push("missing-primary-recovery-owner-role");
  }

  if (typeof ownership.secondaryOwnerRole !== "string" || !ownership.secondaryOwnerRole.trim()) {
    issues.push("missing-secondary-recovery-owner-role");
  }

  if (
    ownership.primaryOwnerRole &&
    ownership.secondaryOwnerRole &&
    ownership.primaryOwnerRole === ownership.secondaryOwnerRole
  ) {
    issues.push("recovery-owner-roles-not-separated");
  }

  if (!hasSha256(ownership.restoreRunbookSha256)) {
    issues.push("invalid-restore-runbook-sha256");
  }

  if (!hasSha256(ownership.escalationPolicySha256)) {
    issues.push("invalid-escalation-policy-sha256");
  }

  validateBoundedTimestamp({
    futureIssue: "break-glass-reviewed-at-in-future",
    issues,
    maxAgeDays: maxCustodianReviewAgeDays,
    missingIssue: "invalid-break-glass-reviewed-at",
    now,
    staleIssue: "break-glass-review-stale",
    value: ownership.breakGlassReviewedAt
  });

  return issues;
}

function buildSeparationOfDutiesIssues(evidence) {
  const separation = evidence?.separationOfDuties;
  const issues = [];

  if (!isObject(separation)) {
    return ["missing-separation-of-duties"];
  }

  [
    "backupOperatorCannotDecryptAlone",
    "productionBreakGlassReviewed",
    "restoreOperatorRequiresApproval"
  ].forEach((field) => {
    if (separation[field] !== true) {
      issues.push(`separation-of-duties-not-enforced:${field}`);
    }
  });

  return issues;
}

function buildBackupEvidenceIssues(evidence) {
  const backupEvidence = evidence?.backupEvidence;
  const issues = [];

  if (!isObject(backupEvidence)) {
    return ["missing-backup-evidence"];
  }

  for (const [field, expectedCommand] of requiredBackupEvidenceCommands.entries()) {
    if (backupEvidence[field] !== expectedCommand) {
      issues.push(`invalid-backup-evidence-command:${field}`);
    }
  }

  return issues;
}

function buildApprovalIssues(evidence, now, maxAgeMinutes) {
  const approvals = asArray(evidence?.approvals);
  const issues = [];
  const seenRoles = new Set();
  const maxAgeDays = maxAgeMinutes / (60 * 24);

  if (!approvals.length) {
    issues.push("missing-approvals");
  }

  approvals.forEach((approval, index) => {
    if (!requiredApprovalRoles.has(approval?.role)) {
      issues.push(`invalid-approval-role:${index}`);
    } else {
      seenRoles.add(approval.role);
    }

    if (!hasSha256(approval?.reviewerSha256)) {
      issues.push(`invalid-approval-reviewer-sha256:${index}`);
    }

    if (typeof approval?.ticket !== "string" || !approval.ticket.trim()) {
      issues.push(`missing-approval-ticket:${index}`);
    }

    validateBoundedTimestamp({
      futureIssue: `approval-approved-at-in-future:${index}`,
      issues,
      maxAgeDays,
      missingIssue: `invalid-approval-approved-at:${index}`,
      now,
      staleIssue: `approval-stale:${index}`,
      value: approval?.approvedAt
    });
  });

  for (const role of requiredApprovalRoles) {
    if (!seenRoles.has(role)) {
      issues.push(`missing-approval-role:${role}`);
    }
  }

  return issues;
}

export function buildBackupKeyCustodyEvidenceGate(evidence, options = {}) {
  const issues = [];
  const now = parseTimestamp(options.now ?? new Date().toISOString());
  const maxAgeMinutes = positiveInteger(options.maxAgeMinutes) ?? 60;
  const maxCustodianReviewAgeDays =
    positiveInteger(options.maxCustodianReviewAgeDays) ?? 90;
  const maxRotationCadenceDays = positiveInteger(options.maxRotationCadenceDays) ?? 90;
  const maxRotationDrillAgeDays = positiveInteger(options.maxRotationDrillAgeDays) ?? 180;

  if (!isObject(evidence)) {
    return {
      issues: ["missing-backup-key-custody-evidence"],
      status: "invalid"
    };
  }

  if (evidence.schema !== BACKUP_KEY_CUSTODY_EVIDENCE_SCHEMA) {
    issues.push("invalid-schema");
  }

  if (evidence.environment !== "production") {
    issues.push("invalid-environment");
  }

  const capturedAt = parseTimestamp(evidence.capturedAt);
  const expiresAt = parseTimestamp(evidence.expiresAt);

  if (!capturedAt) {
    issues.push("invalid-captured-at");
  }

  if (!expiresAt) {
    issues.push("invalid-expires-at");
  }

  if (now && capturedAt) {
    const futureSkewMinutes = minutesBetween(capturedAt, now);
    const ageMinutes = minutesBetween(now, capturedAt);

    if (futureSkewMinutes > 5) {
      issues.push("captured-at-in-future");
    }

    if (ageMinutes > maxAgeMinutes) {
      issues.push("backup-key-custody-evidence-stale");
    }
  }

  if (now && expiresAt && expiresAt.timestampMs <= now.timestampMs) {
    issues.push("backup-key-custody-evidence-expired");
  }

  issues.push(...buildKmsKeyIssues(evidence, now, maxRotationCadenceDays));
  issues.push(...buildCustodianIssues(evidence, now, maxCustodianReviewAgeDays));
  issues.push(
    ...buildRotationIssues(evidence, now, maxRotationCadenceDays, maxRotationDrillAgeDays)
  );
  issues.push(...buildRecoveryOwnershipIssues(evidence, now, maxCustodianReviewAgeDays));
  issues.push(...buildSeparationOfDutiesIssues(evidence));
  issues.push(...buildBackupEvidenceIssues(evidence));
  issues.push(...buildApprovalIssues(evidence, now, maxAgeMinutes));
  issues.push(...buildSourceEvidenceIssues(evidence));
  issues.push(...collectSecretIssues(evidence, []));

  return {
    capturedAt: capturedAt?.iso,
    environment: evidence.environment,
    expiresAt: expiresAt?.iso,
    kmsProvider: evidence.kmsKey?.provider,
    maxAgeMinutes,
    maxCustodianReviewAgeDays,
    maxRotationCadenceDays,
    maxRotationDrillAgeDays,
    status: issues.length ? "invalid" : "valid",
    issues: Array.from(new Set(issues)).sort()
  };
}
