import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyEnterpriseSsoJwt } from "../../server/enterprise/enterpriseSsoJwt.ts";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-sso-live-evidence-report.json");
const checkCurrentEnv = process.argv.includes("--current-env");

const expectedPackageScripts = new Map([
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
      "npm run verify:enterprise-sso-live-evidence:env",
      "short-lived live IdP JWT",
      "raw token is never written"
    ]
  },
  {
    path: "docs/enterprise-security-baseline.md",
    tokens: [
      "Backend SSO live IdP/JWKS evidence",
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
  const maxLifetimeSeconds = Math.min(
    Math.max(Number(env.ENTERPRISE_SSO_LIVE_EVIDENCE_MAX_TOKEN_SECONDS ?? 3600), 60),
    86_400
  );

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

  return {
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
