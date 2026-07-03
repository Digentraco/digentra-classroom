import path from "node:path";

export const AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA =
  "digentra-auth-key-custody-evidence-v1";
export const DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH =
  "work/enterprise-auth-key-custody-evidence.json";
export const DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_TEMPLATE_PATH =
  "work/enterprise-auth-key-custody-evidence.template.json";

const allowedCustodyProviders = new Set([
  "aws_secrets_manager",
  "azure_key_vault",
  "cloudflare_secrets",
  "cloudflare_secrets_store",
  "digitalocean_secrets",
  "external_kms",
  "gcp_secret_manager",
  "github_environment_secret",
  "onepassword"
]);
const allowedSourceKinds = new Set([
  "clerk-cli-doctor",
  "clerk-dashboard-export",
  "cloudflare-secret-inventory",
  "github-environment-export",
  "secret-manager-export",
  "change-management-export"
]);
const requiredCustodianRoles = new Set([
  "identity-owner",
  "platform-owner",
  "security-owner"
]);
const requiredApprovalRoles = new Set([
  "identity-owner",
  "security-owner"
]);
const requiredSecretRefs = new Set([
  "CLERK_SECRET_KEY",
  "CLERK_WEBHOOK_SECRET",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "FAL_KEY"
]);
const expectedWorkerAllowedSecrets = new Set([
  "CLERK_WEBHOOK_SECRET",
  "ENTERPRISE_METRICS_ACCESS_TOKEN"
]);

const rawSecretKeyPattern =
  /(?:apiKeyValue|connectionString|databaseUrl|dsn|password|plainText|plaintext|privateKey|raw|secretValue|tokenValue)$/u;
const rawSecretValuePatterns = [
  /postgres(?:ql)?:\/\/[^/\s"']+:[^@\s"']+@/iu,
  /\bbearer\s+[a-z0-9._~+/=-]{12,}/iu,
  /\bsk_(?:live|test)_[a-z0-9_-]{8,}/iu,
  /\bwhsec_[a-z0-9_-]{8,}/iu,
  /\bsk-[a-z0-9_-]{16,}/iu,
  /\bAIza[0-9A-Za-z_-]{20,}/u,
  /\b(?:ghp|github_pat)_[a-z0-9_]{20,}/iu,
  /\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]{16,}/u,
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

function addDays(timestampMs, days) {
  return new Date(timestampMs + days * 24 * 60 * 60 * 1000).toISOString();
}

function addMinutes(timestampMs, minutes) {
  return new Date(timestampMs + minutes * 60 * 1000).toISOString();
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

function isHttpsUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  try {
    const parsed = new URL(value);

    return (
      parsed.protocol === "https:" &&
      parsed.username === "" &&
      parsed.password === "" &&
      !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

export function resolveAuthKeyCustodyEvidencePath(evidencePath, options = {}) {
  const baseRoot = options.rootDir ?? process.cwd();
  const workRoot = path.join(baseRoot, "work");
  const candidate = evidencePath?.trim() || DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH;

  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(candidate)) {
    return {
      error: "Auth key custody evidence path must be a local JSON artifact."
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
      error: "Auth key custody evidence path must stay under work/.",
      path: absolutePath
    };
  }

  if (path.extname(absolutePath) !== ".json") {
    return {
      error: "Auth key custody evidence path must be a JSON artifact.",
      path: absolutePath
    };
  }

  return {
    path: absolutePath,
    relativePath
  };
}

export function buildAuthKeyCustodyEvidenceTemplate(options = {}) {
  const generatedAt = parseTimestamp(options.generatedAt ?? new Date().toISOString());
  const generatedAtIso = generatedAt?.iso ?? new Date().toISOString();
  const generatedAtMs = generatedAt?.timestampMs ?? Date.parse(generatedAtIso);
  const placeholderSha256 = `sha256:${"0".repeat(64)}`;

  return {
    approvals: [
      {
        approvedAt: generatedAtIso,
        reviewerSha256: placeholderSha256,
        role: "identity-owner",
        ticket: "REPLACE_WITH_CHANGE_TICKET"
      },
      {
        approvedAt: generatedAtIso,
        reviewerSha256: placeholderSha256,
        role: "security-owner",
        ticket: "REPLACE_WITH_CHANGE_TICKET"
      }
    ],
    capturedAt: generatedAtIso,
    clerk: {
      applicationIdSha256: placeholderSha256,
      instanceIdSha256: placeholderSha256,
      issuer: "https://replace-with-clerk-issuer.example.com",
      jwksUrl: "https://replace-with-clerk-issuer.example.com/.well-known/jwks.json",
      jwtAudience: "digentra-classroom-api",
      jwtTemplateName: "digentra-classroom-api",
      productionInstanceConfigured: true,
      publishableKeyPrefix: "pk_live",
      webhookSigningEnabled: true
    },
    custodians: [
      {
        identitySha256: placeholderSha256,
        mfaRequired: true,
        reviewedAt: generatedAtIso,
        role: "identity-owner"
      },
      {
        identitySha256: placeholderSha256,
        mfaRequired: true,
        reviewedAt: generatedAtIso,
        role: "platform-owner"
      },
      {
        identitySha256: placeholderSha256,
        mfaRequired: true,
        reviewedAt: generatedAtIso,
        role: "security-owner"
      }
    ],
    environment: "production",
    expiresAt: addMinutes(generatedAtMs, 60),
    schema: AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA,
    secretCustody: {
      emergencyRotationRunbookSha256: placeholderSha256,
      lastRotationDrillAt: addDays(generatedAtMs, -7),
      provider: "cloudflare_secrets_store",
      region: "global",
      rotationCadenceDays: 90
    },
    secretRefs: [...requiredSecretRefs].map((name) => ({
      custodyRefSha256: placeholderSha256,
      lastRotatedAt: addDays(generatedAtMs, -7),
      name,
      nextRotationDueAt: addDays(generatedAtMs, 60),
      rotationEnabled: true,
      scope: expectedWorkerAllowedSecrets.has(name) ? "worker-secret" : "server-only"
    })),
    sessionAuthority: {
      exactIssuedTokenHashStored: true,
      nativeSecureStoreProof: true,
      postgresSessionAuthority: true,
      sessionAudience: "digentra-classroom-api",
      sessionTokenSecretMinBytes: 64,
      webCookieHostOnly: true
    },
    source: {
      capturedBy: "REPLACE_WITH_PROTECTED_WORKFLOW_ACTOR",
      changeTicket: "REPLACE_WITH_CHANGE_TICKET",
      evidenceArtifacts: [
        {
          label: "clerk-production-custody-export",
          path: "work/auth-key-custody/clerk-production-custody.json",
          sha256: placeholderSha256
        },
        {
          label: "secret-custody-inventory",
          path: "work/auth-key-custody/secret-custody-inventory.json",
          sha256: placeholderSha256
        }
      ],
      kind: "secret-manager-export"
    },
    templateInstructions: [
      "Populate this file from the protected production environment only.",
      "Replace placeholder SHA-256 digests with digests of redacted source reports under work/.",
      "Do not include raw Clerk keys, provider API keys, JWTs, database URLs, tokens, webhook secrets, private keys, or credential values."
    ],
    templateOnly: true,
    workerSecretPolicy: {
      allowedWorkerSecrets: ["ENTERPRISE_METRICS_ACCESS_TOKEN"],
      clerkServerSecretsForbidden: true,
      providerApiSecretsForbidden: true,
      rawDatabaseSecretsForbidden: true,
      sessionTokenSecretForbidden: true
    }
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
      rawSecretValuePatterns.some((pattern) => pattern.test(value))
    ) {
      issues.push(`secret-like-value:${segments.join(".") || "$"}`);
    }

    return issues;
  }

  for (const [key, child] of Object.entries(value)) {
    const childSegments = [...segments, key];

    if (rawSecretKeyPattern.test(key)) {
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
    issues.push("missing-auth-key-custody-evidence-artifacts");
  }

  artifacts.forEach((artifact, index) => {
    if (!isWorkJsonArtifactPath(artifact?.path)) {
      issues.push(`invalid-auth-key-custody-evidence-artifact-path:${index}`);
    }

    if (!hasSha256(artifact?.sha256)) {
      issues.push(`invalid-auth-key-custody-evidence-artifact-sha256:${index}`);
    }

    if (typeof artifact?.label !== "string" || !artifact.label.trim()) {
      issues.push(`missing-auth-key-custody-evidence-artifact-label:${index}`);
    }
  });

  return issues;
}

function buildClerkIssues(evidence) {
  const clerk = evidence?.clerk;
  const issues = [];

  if (!isObject(clerk)) {
    return ["missing-clerk-custody"];
  }

  if (!hasSha256(clerk.applicationIdSha256)) {
    issues.push("invalid-clerk-application-id-sha256");
  }

  if (!hasSha256(clerk.instanceIdSha256)) {
    issues.push("invalid-clerk-instance-id-sha256");
  }

  if (clerk.productionInstanceConfigured !== true) {
    issues.push("clerk-production-instance-not-configured");
  }

  if (clerk.jwtTemplateName !== "digentra-classroom-api") {
    issues.push("invalid-clerk-jwt-template");
  }

  if (clerk.jwtAudience !== "digentra-classroom-api") {
    issues.push("invalid-clerk-jwt-audience");
  }

  if (!isHttpsUrl(clerk.issuer)) {
    issues.push("invalid-clerk-issuer");
  }

  if (!isHttpsUrl(clerk.jwksUrl)) {
    issues.push("invalid-clerk-jwks-url");
  }

  if (typeof clerk.issuer === "string" && typeof clerk.jwksUrl === "string") {
    try {
      const issuer = new URL(clerk.issuer);
      const jwks = new URL(clerk.jwksUrl);

      if (issuer.hostname !== jwks.hostname) {
        issues.push("clerk-jwks-host-mismatch");
      }
    } catch {
      // URL format errors are already reported above.
    }
  }

  if (clerk.publishableKeyPrefix !== "pk_live") {
    issues.push("clerk-publishable-key-not-live");
  }

  if (clerk.webhookSigningEnabled !== true) {
    issues.push("clerk-webhook-signing-not-enabled");
  }

  return issues;
}

function buildSecretRefIssues(evidence, now, maxRotationCadenceDays) {
  const refs = asArray(evidence?.secretRefs);
  const issues = [];
  const seen = new Set();

  if (!refs.length) {
    issues.push("missing-secret-refs");
  }

  refs.forEach((secretRef, index) => {
    const name = secretRef?.name;

    if (!requiredSecretRefs.has(name)) {
      issues.push(`invalid-secret-ref-name:${index}`);
    } else {
      seen.add(name);
    }

    if (!hasSha256(secretRef?.custodyRefSha256)) {
      issues.push(`invalid-secret-ref-custody-sha256:${index}`);
    }

    if (secretRef?.rotationEnabled !== true) {
      issues.push(`secret-ref-rotation-not-enabled:${index}`);
    }

    if (!["server-only", "ci-only", "worker-secret"].includes(secretRef?.scope)) {
      issues.push(`invalid-secret-ref-scope:${index}`);
    }

    if (secretRef?.scope === "worker-secret" && !expectedWorkerAllowedSecrets.has(name)) {
      issues.push(`forbidden-worker-secret-ref:${name ?? index}`);
    }

    const lastRotatedAt = validateBoundedTimestamp({
      futureIssue: `secret-ref-last-rotated-at-in-future:${index}`,
      issues,
      maxAgeDays: maxRotationCadenceDays,
      missingIssue: `invalid-secret-ref-last-rotated-at:${index}`,
      now,
      staleIssue: `secret-ref-rotation-overdue:${index}`,
      value: secretRef?.lastRotatedAt
    });
    const nextRotationDueAt = parseTimestamp(secretRef?.nextRotationDueAt);

    if (!nextRotationDueAt) {
      issues.push(`invalid-secret-ref-next-rotation-due-at:${index}`);
    }

    if (now && nextRotationDueAt) {
      if (nextRotationDueAt.timestampMs <= now.timestampMs) {
        issues.push(`secret-ref-next-rotation-overdue:${index}`);
      }

      if (daysBetween(nextRotationDueAt, now) > maxRotationCadenceDays + 7) {
        issues.push(`secret-ref-next-rotation-too-far:${index}`);
      }
    }

    if (
      lastRotatedAt &&
      nextRotationDueAt &&
      daysBetween(nextRotationDueAt, lastRotatedAt) > maxRotationCadenceDays + 7
    ) {
      issues.push(`secret-ref-rotation-window-exceeds-policy:${index}`);
    }
  });

  for (const required of requiredSecretRefs) {
    if (!seen.has(required)) {
      issues.push(`missing-secret-ref:${required}`);
    }
  }

  return issues;
}

function buildCustodyIssues(evidence, now, maxCustodianReviewAgeDays, maxRotationCadenceDays) {
  const custody = evidence?.secretCustody;
  const issues = [];

  if (!isObject(custody)) {
    return ["missing-secret-custody"];
  }

  if (!allowedCustodyProviders.has(custody.provider)) {
    issues.push("invalid-secret-custody-provider");
  }

  if (typeof custody.region !== "string" || !custody.region.trim()) {
    issues.push("missing-secret-custody-region");
  }

  const cadenceDays = positiveInteger(custody.rotationCadenceDays);

  if (!cadenceDays || cadenceDays > maxRotationCadenceDays) {
    issues.push("invalid-secret-rotation-cadence-days");
  }

  validateBoundedTimestamp({
    futureIssue: "secret-rotation-drill-at-in-future",
    issues,
    maxAgeDays: 180,
    missingIssue: "invalid-secret-rotation-drill-at",
    now,
    staleIssue: "secret-rotation-drill-stale",
    value: custody.lastRotationDrillAt
  });

  if (!hasSha256(custody.emergencyRotationRunbookSha256)) {
    issues.push("invalid-secret-emergency-rotation-runbook-sha256");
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

function buildWorkerPolicyIssues(evidence) {
  const policy = evidence?.workerSecretPolicy;
  const issues = [];

  if (!isObject(policy)) {
    return ["missing-worker-secret-policy"];
  }

  [
    "rawDatabaseSecretsForbidden",
    "providerApiSecretsForbidden",
    "sessionTokenSecretForbidden",
    "clerkServerSecretsForbidden"
  ].forEach((field) => {
    if (policy[field] !== true) {
      issues.push(`worker-secret-policy-not-enforced:${field}`);
    }
  });

  const allowed = asArray(policy.allowedWorkerSecrets);

  for (const required of expectedWorkerAllowedSecrets) {
    if (!allowed.includes(required)) {
      issues.push(`missing-allowed-worker-secret:${required}`);
    }
  }

  allowed.forEach((secretName) => {
    if (!expectedWorkerAllowedSecrets.has(secretName)) {
      issues.push(`unexpected-allowed-worker-secret:${secretName}`);
    }
  });

  return issues;
}

function buildSessionAuthorityIssues(evidence) {
  const sessionAuthority = evidence?.sessionAuthority;
  const issues = [];

  if (!isObject(sessionAuthority)) {
    return ["missing-session-authority"];
  }

  if (sessionAuthority.sessionAudience !== "digentra-classroom-api") {
    issues.push("invalid-session-authority-audience");
  }

  const secretMinBytes = positiveInteger(sessionAuthority.sessionTokenSecretMinBytes);

  if (!secretMinBytes || secretMinBytes < 32) {
    issues.push("session-token-secret-too-short");
  }

  if (sessionAuthority.postgresSessionAuthority !== true) {
    issues.push("postgres-session-authority-not-required");
  }

  if (sessionAuthority.exactIssuedTokenHashStored !== true) {
    issues.push("exact-issued-session-token-hash-not-stored");
  }

  if (sessionAuthority.webCookieHostOnly !== true) {
    issues.push("web-session-cookie-not-host-only");
  }

  if (sessionAuthority.nativeSecureStoreProof !== true) {
    issues.push("native-session-proof-not-secure-store");
  }

  return issues;
}

export function buildAuthKeyCustodyEvidenceGate(evidence, options = {}) {
  const issues = [];
  const now = parseTimestamp(options.now ?? new Date().toISOString());
  const maxAgeMinutes = positiveInteger(options.maxAgeMinutes) ?? 60;
  const maxCustodianReviewAgeDays =
    positiveInteger(options.maxCustodianReviewAgeDays) ?? 90;
  const maxRotationCadenceDays = positiveInteger(options.maxRotationCadenceDays) ?? 90;

  if (!isObject(evidence)) {
    return {
      issues: ["missing-auth-key-custody-evidence"],
      status: "invalid"
    };
  }

  if (evidence.schema !== AUTH_KEY_CUSTODY_EVIDENCE_SCHEMA) {
    issues.push("invalid-schema");
  }

  if (evidence.templateOnly === true) {
    issues.push("auth-key-custody-template-cannot-satisfy-release-gate");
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
      issues.push("auth-key-custody-evidence-stale");
    }
  }

  if (now && expiresAt && expiresAt.timestampMs <= now.timestampMs) {
    issues.push("auth-key-custody-evidence-expired");
  }

  issues.push(...buildClerkIssues(evidence));
  issues.push(
    ...buildCustodyIssues(
      evidence,
      now,
      maxCustodianReviewAgeDays,
      maxRotationCadenceDays
    )
  );
  issues.push(...buildCustodianIssues(evidence, now, maxCustodianReviewAgeDays));
  issues.push(...buildApprovalIssues(evidence, now, maxAgeMinutes));
  issues.push(...buildSecretRefIssues(evidence, now, maxRotationCadenceDays));
  issues.push(...buildWorkerPolicyIssues(evidence));
  issues.push(...buildSessionAuthorityIssues(evidence));
  issues.push(...buildSourceEvidenceIssues(evidence));
  issues.push(...collectSecretIssues(evidence, []));

  return {
    capturedAt: capturedAt?.iso,
    environment: evidence.environment,
    expiresAt: expiresAt?.iso,
    custodyProvider: evidence.secretCustody?.provider,
    clerkJwtTemplateName: evidence.clerk?.jwtTemplateName,
    maxAgeMinutes,
    maxCustodianReviewAgeDays,
    maxRotationCadenceDays,
    status: issues.length ? "invalid" : "valid",
    issues: Array.from(new Set(issues)).sort()
  };
}
