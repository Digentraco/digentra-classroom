import path from "node:path";

export const DATABASE_PROVIDER_RECOVERY_EVIDENCE_SCHEMA =
  "digentra-database-provider-recovery-evidence-v1";
export const DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH =
  "work/enterprise-database-provider-recovery-evidence.json";

const allowedProviders = new Set([
  "digitalocean_managed_postgres",
  "digitalocean_advanced_postgres"
]);
const allowedProviderEngines = new Set([
  "advanced_pg",
  "pg",
  "postgres",
  "postgresql"
]);
const allowedSourceKinds = new Set([
  "digitalocean-api",
  "doctl",
  "provider-console-export"
]);

const secretKeyPattern =
  /(?:authorization|bearer|connection[_-]?string|database[_-]?url|dsn|endpoint|host(?:name)?|password|private[_-]?key|secret|token|uri|url)$/iu;
const secretValuePatterns = [
  /postgres(?:ql)?:\/\/[^\s"']+/iu,
  /\bbearer\s+[a-z0-9._~+/=-]+/iu,
  /\bdop_v1_[a-z0-9_-]+/iu,
  /\bsk-[a-z0-9_-]+/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\.db\.ondigitalocean\.com\b/iu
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

export function resolveDatabaseProviderRecoveryEvidencePath(evidencePath, options = {}) {
  const baseRoot = options.rootDir ?? process.cwd();
  const workRoot = path.join(baseRoot, "work");
  const candidate = evidencePath?.trim() || DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH;

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(candidate)) {
    return {
      error: "Provider recovery evidence path must be a local JSON artifact."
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
      error: "Provider recovery evidence path must stay under work/.",
      path: absolutePath
    };
  }

  if (path.extname(absolutePath) !== ".json") {
    return {
      error: "Provider recovery evidence path must be a JSON artifact.",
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

    if (
      ["clusterId", "databaseId", "id"].includes(key) &&
      (segments.includes("database") || segments.includes("provider"))
    ) {
      issues.push(`raw-provider-identifier:${childSegments.join(".")}`);
    }

    collectSecretIssues(child, issues, childSegments);
  }

  return issues;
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

  const artifacts = asArray(source.evidenceArtifacts);

  if (!artifacts.length) {
    issues.push("missing-provider-evidence-artifacts");
  }

  artifacts.forEach((artifact, index) => {
    if (!isWorkJsonArtifactPath(artifact?.path)) {
      issues.push(`invalid-provider-evidence-artifact-path:${index}`);
    }

    if (!hasSha256(artifact?.sha256)) {
      issues.push(`invalid-provider-evidence-artifact-sha256:${index}`);
    }

    if (typeof artifact?.label !== "string" || !artifact.label.trim()) {
      issues.push(`missing-provider-evidence-artifact-label:${index}`);
    }
  });

  return issues;
}

export function buildDatabaseProviderRecoveryEvidenceGate(evidence, options = {}) {
  const issues = [];
  const now = parseTimestamp(options.now ?? new Date().toISOString());
  const maxAgeMinutes = positiveInteger(options.maxAgeMinutes) ?? 60;
  const maxRpoMinutes = positiveInteger(options.maxRpoMinutes) ?? 15;
  const maxRtoMinutes = positiveInteger(options.maxRtoMinutes) ?? 30;
  const minProviderRetentionDays =
    positiveInteger(options.minProviderRetentionDays) ?? 7;
  const expectedProductDatabaseName =
    options.productDatabaseName ?? process.env.DATABASE_PRODUCT_DATABASE_NAME ?? "digentra_classroom";

  if (!isObject(evidence)) {
    return {
      issues: ["missing-provider-recovery-evidence"],
      status: "invalid"
    };
  }

  if (evidence.schema !== DATABASE_PROVIDER_RECOVERY_EVIDENCE_SCHEMA) {
    issues.push("invalid-schema");
  }

  if (!allowedProviders.has(evidence.provider)) {
    issues.push("invalid-provider");
  }

  const capturedAt = parseTimestamp(evidence.capturedAt);
  const expiresAt = parseTimestamp(evidence.expiresAt);
  const latestRestorableTime = parseTimestamp(evidence.pitr?.latestRestorableTime);

  if (!capturedAt) {
    issues.push("invalid-captured-at");
  }

  if (!expiresAt) {
    issues.push("invalid-expires-at");
  }

  if (!latestRestorableTime) {
    issues.push("invalid-latest-restorable-time");
  }

  if (now && capturedAt) {
    const futureSkewMinutes = (capturedAt.timestampMs - now.timestampMs) / 60000;
    const ageMinutes = (now.timestampMs - capturedAt.timestampMs) / 60000;

    if (futureSkewMinutes > 5) {
      issues.push("captured-at-in-future");
    }

    if (ageMinutes > maxAgeMinutes) {
      issues.push("provider-recovery-evidence-stale");
    }
  }

  if (now && expiresAt && expiresAt.timestampMs <= now.timestampMs) {
    issues.push("provider-recovery-evidence-expired");
  }

  if (now && latestRestorableTime) {
    const futureSkewMinutes = (latestRestorableTime.timestampMs - now.timestampMs) / 60000;
    const latestRestorableLagMinutes =
      (now.timestampMs - latestRestorableTime.timestampMs) / 60000;

    if (futureSkewMinutes > 5) {
      issues.push("latest-restorable-time-in-future");
    }

    if (latestRestorableLagMinutes > maxRpoMinutes) {
      issues.push("latest-restorable-time-outside-rpo");
    }
  }

  if (!isObject(evidence.database)) {
    issues.push("missing-database");
  } else {
    if (evidence.database.productDatabaseName !== expectedProductDatabaseName) {
      issues.push("product-database-name-mismatch");
    }

    if (!allowedProviderEngines.has(evidence.database.engine)) {
      issues.push("invalid-provider-engine");
    }

    if (typeof evidence.database.region !== "string" || !evidence.database.region.trim()) {
      issues.push("missing-provider-region");
    }

    if (!hasSha256(evidence.database.clusterIdSha256)) {
      issues.push("invalid-cluster-id-sha256");
    }
  }

  if (evidence.pitr?.enabled !== true) {
    issues.push("pitr-not-enabled");
  }

  if (evidence.walArchive?.enabled !== true) {
    issues.push("wal-archive-not-enabled");
  }

  const providerRetentionDays = positiveInteger(evidence.pitr?.retentionDays);
  const walRetentionDays = positiveInteger(evidence.walArchive?.retentionDays);
  const rpoMinutes = positiveInteger(evidence.pitr?.rpoMinutes);
  const rtoMinutes = positiveInteger(evidence.pitr?.rtoMinutes);

  if (!providerRetentionDays || providerRetentionDays < minProviderRetentionDays) {
    issues.push("provider-retention-below-policy");
  }

  if (!walRetentionDays || walRetentionDays < minProviderRetentionDays) {
    issues.push("wal-retention-below-policy");
  }

  if (!rpoMinutes || rpoMinutes > maxRpoMinutes) {
    issues.push("provider-rpo-above-policy");
  }

  if (!rtoMinutes || rtoMinutes > maxRtoMinutes) {
    issues.push("provider-rto-above-policy");
  }

  issues.push(...buildSourceEvidenceIssues(evidence));
  issues.push(...collectSecretIssues(evidence, []));

  return {
    capturedAt: capturedAt?.iso,
    expiresAt: expiresAt?.iso,
    latestRestorableTime: latestRestorableTime?.iso,
    maxAgeMinutes,
    maxRpoMinutes,
    maxRtoMinutes,
    minProviderRetentionDays,
    provider: evidence.provider,
    providerRetentionDays,
    rpoMinutes,
    rtoMinutes,
    status: issues.length ? "invalid" : "valid",
    issues: Array.from(new Set(issues)).sort(),
    walRetentionDays
  };
}
