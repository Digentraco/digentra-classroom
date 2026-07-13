import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyEnterpriseSsoJwt } from "../../server/enterprise/enterpriseSsoJwt.ts";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-sso-live-evidence-report.json");
export const defaultEnterpriseSsoLiveEvidenceTemplatePath =
  "work/enterprise-sso-live-evidence.template.json";
export const enterpriseSsoLiveEvidenceTemplateSchema =
  "digentra-enterprise-sso-live-evidence-template-v1";
const checkCurrentEnv = process.argv.includes("--current-env");

const expectedPackageScripts = new Map([
  [
    "sso:live-evidence:template",
    "node --import tsx scripts/deploy/write-enterprise-sso-live-evidence-template.mjs"
  ],
  [
    "verify:enterprise-sso-live-evidence",
    "node --import tsx scripts/verify/enterprise-sso-live-evidence-contract.mjs"
  ],
  [
    "verify:enterprise-sso-live-evidence:env",
    "node --import tsx scripts/verify/enterprise-sso-live-evidence-contract.mjs --current-env"
  ]
]);

const requiredStaticTokens = [
  {
    path: "scripts/deploy/write-enterprise-sso-live-evidence-template.mjs",
    tokens: [
      "buildEnterpriseSsoLiveEvidenceTemplate",
      "defaultEnterpriseSsoLiveEvidenceTemplatePath",
      "ENTERPRISE_SSO_LIVE_EVIDENCE_TEMPLATE_PATH",
      "templateOnly: true"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-readiness.mjs",
    tokens: [
      "verify:enterprise-sso-live-evidence",
      "verify:enterprise-sso-live-evidence:env",
      "enterprise-sso-live-evidence",
      "enterprise-sso-live-evidence-env",
      "shouldRequireSsoLiveEvidenceEnvCheck"
    ]
  },
  {
    path: "scripts/verify/enterprise-production-config-contract.mjs",
    tokens: [
      "REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE",
      "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT",
      "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID"
    ]
  },
  {
    path: ".env.production.example",
    tokens: [
      "REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE=\"true\"",
      "ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID=\"<set-tenant-external-id-used-in-live-idp-token>\"",
      "ENTERPRISE_SSO_LIVE_EVIDENCE_JWT=\"<set-short-lived-live-idp-jwt-in-secret-manager>\""
    ]
  },
  {
    path: "docs/enterprise-deployment.md",
    tokens: [
      "npm run sso:live-evidence:template",
      "npm run verify:enterprise-sso-live-evidence:env",
      "short-lived live IdP JWT",
      "raw token is never written"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Backend SSO live IdP/JWKS evidence",
      "npm run sso:live-evidence:template",
      "npm run verify:enterprise-sso-live-evidence",
      "npm run verify:enterprise-sso-live-evidence:env"
    ]
  }
];

function tenantIdFromEnv(env) {
  return (
    env.ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID?.trim() ||
    env.ENTERPRISE_RUNTIME_TENANT_ID?.trim() ||
    ""
  );
}

function isPlaceholder(value) {
  return /^<[^>]+>$/.test(value.trim());
}

function safeJwtProof(value) {
  const trimmed = value?.trim() ?? "";

  if (!trimmed || isPlaceholder(trimmed) || trimmed.length > 16_384 || /[\r\n]/.test(trimmed)) {
    return "";
  }

  return trimmed;
}

function numericClaim(payload, claim) {
  const value = payload[claim];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringClaim(payload, claim) {
  const value = payload[claim];
  const text = typeof value === "string" ? value.trim() : "";
  return text || undefined;
}

function audienceValues(payload) {
  const audience = payload.aud;

  if (typeof audience === "string") {
    return [audience];
  }

  if (Array.isArray(audience)) {
    return audience.filter((item) => typeof item === "string");
  }

  return [];
}

function subjectDigest(subject) {
  return `sha256:${createHash("sha256").update(subject, "utf8").digest("hex")}`;
}

function liveEvidenceMaxTokenSeconds(env) {
  const configured = env.ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS;

  if (configured === undefined) {
    return 3600;
  }

  const normalized = configured.trim();
  const parsed = /^\d+$/u.test(normalized) ? Number(normalized) : Number.NaN;

  if (!Number.isSafeInteger(parsed) || parsed < 60 || parsed > 86_400) {
    throw new Error(
      "ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS must be an integer between 60 and 86400."
    );
  }

  return parsed;
}

function hasForbiddenSecretMaterial(value) {
  const text = JSON.stringify(value ?? "");

  return [
    /\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/u,
    /-----BEGIN [A-Z ]+PRIVATE KEY-----/u,
    /\bbearer\s+[a-z0-9._~+/=-]{12,}/iu,
    /postgres(?:ql)?:\/\/[^\s"']+/iu,
    /\b(?:DATABASE|DB|CLERK|OPENAI|GEMINI|FAL)_[A-Z0-9_]*=[^\s"']+/u
  ].some((pattern) => pattern.test(text));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function readText(relativePath) {
  return fs.readFile(path.join(rootDir, relativePath), "utf8");
}

export function buildEnterpriseSsoLiveEvidenceTemplate(options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const placeholderDigest = `sha256:${"0".repeat(64)}`;

  return {
    environment: "cloudflare-production",
    expectedSanitizedEvidence: {
      audiences: ["digentra-classroom-api"],
      expiresAt: "REPLACE_WITH_SHORT_LIVED_TOKEN_EXPIRY_ISO",
      issuedAt: "REPLACE_WITH_SHORT_LIVED_TOKEN_ISSUED_AT_ISO",
      issuer: "REPLACE_WITH_PRODUCTION_CLERK_OR_IDP_ISSUER",
      keyAuthority: "jwks-json-or-public-key-pem",
      subjectSha256: placeholderDigest,
      tenantId: "REPLACE_WITH_SERVER_SIDE_TENANT_EXTERNAL_ID"
    },
    forbiddenMaterials: [
      "raw JWTs",
      "raw public/private key bodies",
      "database URLs",
      "provider API keys",
      "bearer tokens",
      "environment assignments",
      "user emails"
    ],
    generatedAt,
    requiredSecretManagerInputs: {
      ENTERPRISE_SSO_JWKS_JSON: "STORE_JWKS_JSON_IN_SECRET_MANAGER_OR_USE_PUBLIC_KEY",
      ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
      ENTERPRISE_SSO_JWT_ISSUER: "REPLACE_WITH_PRODUCTION_CLERK_OR_IDP_ISSUER",
      ENTERPRISE_SSO_LIVE_EVIDENCE_JWT:
        "STORE_SHORT_LIVED_LIVE_IDP_JWT_IN_SECRET_MANAGER_ONLY",
      ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID:
        "REPLACE_WITH_SERVER_SIDE_TENANT_EXTERNAL_ID"
    },
    schema: enterpriseSsoLiveEvidenceTemplateSchema,
    templateInstructions: [
      "Use this file only as an operator checklist for the protected SSO cutover.",
      "Load the short-lived live IdP JWT through the protected secret manager, not through this JSON file.",
      "Run npm run verify:enterprise-sso-live-evidence:env to produce sanitized issuer, audience, expiry, tenant, and subject-hash evidence.",
      "Do not include raw JWTs, public or private key bodies, database URLs, provider API keys, bearer tokens, environment assignments, or user emails."
    ],
    templateOnly: true,
    validationCommand: "npm run verify:enterprise-sso-live-evidence:env"
  };
}

export function analyzeEnterpriseSsoLiveEvidencePayload(evidence) {
  const results = [];
  const issuedAtMs = Date.parse(evidence?.issuedAt ?? "");
  const expiresAtMs = Date.parse(evidence?.expiresAt ?? "");
  const keyAuthority = evidence?.keyAuthority;

  pushResult(
    results,
    "evidence-not-template",
    "SSO live evidence is produced from a verified short-lived IdP JWT, not an operator template",
    evidence?.templateOnly !== true,
    {
      issue:
        evidence?.templateOnly === true
          ? "sso-live-evidence-template-cannot-satisfy-release-gate"
          : undefined
    }
  );

  pushResult(
    results,
    "evidence-required-fields",
    "SSO live evidence carries sanitized issuer, audience, expiry, tenant, and subject hash fields",
    Array.isArray(evidence?.audiences) &&
      evidence.audiences.length > 0 &&
      typeof evidence?.issuer === "string" &&
      evidence.issuer.startsWith("https://") &&
      typeof evidence?.tenantId === "string" &&
      evidence.tenantId.length > 0 &&
      /^sha256:[a-f0-9]{64}$/u.test(evidence?.subjectSha256 ?? ""),
    {}
  );

  pushResult(
    results,
    "evidence-key-authority",
    "SSO live evidence records only the sanitized key authority class",
    keyAuthority === "jwks-json" || keyAuthority === "public-key-pem",
    { keyAuthority }
  );

  pushResult(
    results,
    "evidence-token-window",
    "SSO live evidence carries ordered issued/expires timestamps",
    Number.isFinite(issuedAtMs) && Number.isFinite(expiresAtMs) && expiresAtMs > issuedAtMs,
    { expiresAt: evidence?.expiresAt, issuedAt: evidence?.issuedAt }
  );

  pushResult(
    results,
    "evidence-secret-hygiene",
    "SSO live evidence contains no raw JWTs, private keys, database URLs, bearer tokens, or env assignments",
    !hasForbiddenSecretMaterial(evidence),
    {}
  );

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

export async function verifyEnterpriseSsoLiveEvidence(env = process.env) {
  const tenantId = tenantIdFromEnv(env);
  const token = safeJwtProof(env.ENTERPRISE_SSO_LIVE_EVIDENCE_JWT);

  if (!tenantId) {
    throw new Error("ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID or ENTERPRISE_RUNTIME_TENANT_ID is required.");
  }

  if (!token) {
    throw new Error("ENTERPRISE_SSO_LIVE_EVIDENCE_JWT must contain a short-lived live IdP JWT.");
  }

  const payload = verifyEnterpriseSsoJwt({
    env,
    expectedTenantId: tenantId,
    token
  });
  const subject = stringClaim(payload, "sub");
  const issuer = stringClaim(payload, "iss");
  const exp = numericClaim(payload, "exp");
  const iat = numericClaim(payload, "iat");
  const maxLifetimeSeconds = liveEvidenceMaxTokenSeconds(env);

  if (!subject) {
    throw new Error("Live SSO evidence token subject is required.");
  }

  if (!issuer) {
    throw new Error("Live SSO evidence token issuer is required.");
  }

  if (!iat || !exp || exp <= iat) {
    throw new Error("Live SSO evidence token must include ordered iat and exp claims.");
  }

  if (exp - iat > maxLifetimeSeconds) {
    throw new Error("Live SSO evidence token lifetime exceeds the allowed evidence window.");
  }

  const evidence = {
    audiences: audienceValues(payload),
    expiresAt: new Date(exp * 1000).toISOString(),
    issuedAt: new Date(iat * 1000).toISOString(),
    issuer,
    keyAuthority: env.ENTERPRISE_SSO_JWKS_JSON?.trim()
      ? "jwks-json"
      : "public-key-pem",
    subjectSha256: subjectDigest(subject),
    tenantId
  };
  const analysis = analyzeEnterpriseSsoLiveEvidencePayload(evidence);

  if (!analysis.ok) {
    throw new Error("Live SSO evidence failed sanitized payload validation.");
  }

  return evidence;
}

export async function analyzeEnterpriseSsoLiveEvidenceStaticContract() {
  const [packageJsonText, ...sourceTexts] = await Promise.all([
    readText("package.json"),
    ...requiredStaticTokens.map((item) => readText(item.path))
  ]);
  const packageJson = JSON.parse(packageJsonText);
  const results = [];

  for (const [scriptName, expectedCommand] of expectedPackageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      { actualCommand, expectedCommand }
    );
  }

  requiredStaticTokens.forEach((item, index) => {
    const text = sourceTexts[index] ?? "";
    const missing = item.tokens.filter((token) => !text.includes(token));

    pushResult(
      results,
      `source-contract-${item.path}`,
      `${item.path} documents and wires SSO live IdP/JWKS evidence`,
      missing.length === 0,
      { missing }
    );
  });

  return {
    ok: results.every((result) => result.status === "passed"),
    results
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const report = checkCurrentEnv
    ? {
        mode: "current-env",
        ok: true,
        evidence: await verifyEnterpriseSsoLiveEvidence()
      }
    : {
        mode: "static-contract",
        ...(await analyzeEnterpriseSsoLiveEvidenceStaticContract())
      };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ ...report, reportPath }, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

const cliPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (cliPath && fileURLToPath(import.meta.url) === cliPath) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
