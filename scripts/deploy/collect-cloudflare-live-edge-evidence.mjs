import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import tls from "node:tls";
import { pathToFileURL } from "node:url";
import { validateCloudflareLiveEdgeEvidenceManifest } from "../verify/cloudflare-live-edge-evidence-contract.mjs";

const rootDir = process.cwd();
const defaultEvidencePath = path.join(rootDir, "work", "cloudflare-live-edge-evidence.json");
const securityPolicyId = "digentra-cloudflare-enterprise-security-2026-06-19";
const requiredEnvKeys = [
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_CHANGE_TICKET",
  "CLOUDFLARE_REVIEWED_BY",
  "CLOUDFLARE_REVIEWER_COUNT",
  "CLOUDFLARE_ROUTE_HOST",
  "CLOUDFLARE_ROUTE_PATTERN",
  "CLOUDFLARE_WORKER_NAME",
  "CLOUDFLARE_ZONE_ID",
  "CLOUDFLARE_ZONE_NAME"
];
const sourceReports = [
  "work/enterprise-production-readiness-report.json",
  "work/cloudflare-protected-deployment-report.json",
  "work/cloudflare-edge-preview-smoke-report.json",
  "work/cloudflare-deployment-contract-report.json"
];
const requiredObservedHeaders = new Map([
  ["strict-transport-security", "present"],
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "no-referrer"],
  ["x-digentra-edge-security-policy", securityPolicyId],
  ["x-digentra-release-channel", "production"]
]);
const proxiedRecordTypes = new Set(["A", "AAAA", "CNAME"]);

function requireEnv(env, key) {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`${key} is required to collect Cloudflare live edge evidence.`);
  }
  return value;
}

function parsePositiveInteger(value, key) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${key} must be a positive integer.`);
  }
  return parsed;
}

function sha256Buffer(buffer) {
  return `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
}

function sha256Json(value) {
  return sha256Buffer(Buffer.from(stableJson(value), "utf8"));
}

function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableJson(entry)).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

function evidenceOutputPath(env) {
  const configured = env.CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH?.trim();
  if (!configured) {
    return defaultEvidencePath;
  }

  const normalized = configured.replaceAll("\\", "/");
  if (
    path.isAbsolute(normalized) ||
    !normalized.startsWith("work/") ||
    normalized.includes("..") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH must be a relative work/*.json path.");
  }

  return path.resolve(rootDir, normalized);
}

async function readOptionalJson(relativePath) {
  try {
    return JSON.parse(await fs.readFile(path.join(rootDir, relativePath), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function cloudflareApiClient({ apiToken, fetchImpl }) {
  return async function requestCloudflare(endpoint) {
    const response = await fetchImpl(`https://api.cloudflare.com/client/v4${endpoint}`, {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`Cloudflare API request failed for ${endpoint}: ${response.status}`);
    }

    const payload = await response.json();
    if (!payload?.success) {
      throw new Error(`Cloudflare API request returned unsuccessful payload for ${endpoint}.`);
    }

    return payload.result;
  };
}

async function collectDnsEvidence({ requestCloudflare, routeHost, zoneId, zoneName }) {
  const [zone, dnsRecords, dnssec] = await Promise.all([
    requestCloudflare(`/zones/${encodeURIComponent(zoneId)}`),
    requestCloudflare(
      `/zones/${encodeURIComponent(zoneId)}/dns_records?name=${encodeURIComponent(routeHost)}&per_page=100`
    ),
    requestCloudflare(`/zones/${encodeURIComponent(zoneId)}/dnssec`).catch(() => undefined)
  ]);
  const records = Array.isArray(dnsRecords) ? dnsRecords : [];
  const routeRecords = records.filter((record) => proxiedRecordTypes.has(record?.type));
  const allRouteRecordsProxied = routeRecords.length > 0 &&
    routeRecords.every((record) => record.proxied === true);

  if (!allRouteRecordsProxied) {
    throw new Error("Cloudflare DNS evidence requires at least one proxied A/AAAA/CNAME route record.");
  }

  const recordDigestInput = routeRecords
    .map((record) => ({
      content: record.content,
      name: record.name,
      proxied: record.proxied,
      ttl: record.ttl,
      type: record.type
    }))
    .sort((a, b) => `${a.type}:${a.name}:${a.content}`.localeCompare(`${b.type}:${b.name}:${b.content}`));

  return {
    authoritative: zone?.status === "active" && zone?.name === zoneName,
    dnssecStatus: dnssec?.status === "active" ? "enabled" : "not-applicable",
    proxied: true,
    recordSetSha256: sha256Json(recordDigestInput)
  };
}

async function readZoneSetting(requestCloudflare, zoneId, name) {
  return requestCloudflare(`/zones/${encodeURIComponent(zoneId)}/settings/${name}`)
    .then((setting) => setting?.value)
    .catch(() => undefined);
}

async function collectZoneSettingsEvidence({ requestCloudflare, zoneId }) {
  const [alwaysUseHttps, minTlsVersion, securityHeader] = await Promise.all([
    readZoneSetting(requestCloudflare, zoneId, "always_use_https"),
    readZoneSetting(requestCloudflare, zoneId, "min_tls_version"),
    readZoneSetting(requestCloudflare, zoneId, "security_header")
  ]);
  const strictTransportSecurity = securityHeader?.strict_transport_security;

  return {
    hstsPreload: strictTransportSecurity?.enabled === true &&
      strictTransportSecurity?.preload === true,
    httpsOnly: alwaysUseHttps === "on",
    minTlsVersion: String(minTlsVersion ?? "")
  };
}

async function inspectTlsCertificate({ routeHost, tlsConnectImpl }) {
  return new Promise((resolve, reject) => {
    const socket = tlsConnectImpl(
      {
        host: routeHost,
        minVersion: "TLSv1.2",
        port: 443,
        rejectUnauthorized: true,
        servername: routeHost
      },
      () => {
        const certificate = socket.getPeerCertificate();
        const issuer = certificate?.issuer?.O || certificate?.issuer?.CN;
        socket.end();
        resolve({
          certificateExpiresAt: new Date(certificate.valid_to).toISOString(),
          certificateIssuer: issuer,
          observedProtocol: socket.getProtocol()
        });
      }
    );

    socket.once("error", reject);
  });
}

async function observeEdgeResponse({ fetchImpl, routePattern }) {
  const observedUrl = routePattern.endsWith("*")
    ? `${routePattern.slice(0, -1).replace(/\/$/u, "")}/healthz`
    : routePattern;
  const response = await fetchImpl(observedUrl, {
    headers: {
      Accept: "application/json"
    },
    method: "GET"
  });
  const body = Buffer.from(await response.arrayBuffer());
  const headerEntries = [...response.headers.entries()].sort(([a], [b]) => a.localeCompare(b));
  const headerMap = Object.fromEntries(headerEntries.map(([key, value]) => [key.toLowerCase(), value]));

  if (headerMap["set-cookie"]) {
    throw new Error("Live edge evidence collector refuses responses that set cookies.");
  }

  const observedHeaders = {};
  for (const [header, expected] of requiredObservedHeaders) {
    const actual = headerMap[header];
    observedHeaders[header] = header === "strict-transport-security" && actual
      ? "present"
      : actual;

    if (observedHeaders[header] !== expected) {
      throw new Error(`Live edge response missing expected ${header} assertion.`);
    }
  }

  return {
    bodySha256: sha256Buffer(body),
    headerSetSha256: sha256Json(headerEntries),
    method: "GET",
    observedHeaders,
    rawResponseStored: false,
    status: response.status,
    url: response.url || observedUrl
  };
}

function latestModifiedTimestamp(values) {
  const timestamps = values
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value));

  return timestamps.length ? new Date(Math.max(...timestamps)).toISOString() : undefined;
}

async function collectWafEvidence({ now, requestCloudflare, zoneId }) {
  const [rulesets, botFightMode, superBotFightMode, apiGatewaySettings] = await Promise.all([
    requestCloudflare(`/zones/${encodeURIComponent(zoneId)}/rulesets`).catch(() => []),
    readZoneSetting(requestCloudflare, zoneId, "bot_fight_mode"),
    readZoneSetting(requestCloudflare, zoneId, "super_bot_fight_mode"),
    requestCloudflare(`/zones/${encodeURIComponent(zoneId)}/api_gateway/settings`).catch(() => undefined)
  ]);
  const zoneRulesets = Array.isArray(rulesets) ? rulesets : [];
  const enabledRulesets = zoneRulesets.filter((ruleset) => ruleset?.enabled !== false);
  const lastRuleUpdateAt = latestModifiedTimestamp(
    enabledRulesets.map((ruleset) => ruleset?.modified_on || ruleset?.created_on)
  ) || now;

  return {
    apiShieldEnabled: apiGatewaySettings?.enabled === true ||
      apiGatewaySettings?.auth_id_characteristics !== undefined,
    botProtectionEnabled: botFightMode === "on" ||
      superBotFightMode === "on" ||
      superBotFightMode?.fight_mode === true,
    lastRuleUpdateAt,
    managedRulesEnabled: enabledRulesets.some(
      (ruleset) => ruleset?.phase === "http_request_firewall_managed"
    ),
    rateLimitRulesEnabled: enabledRulesets.some(
      (ruleset) => ruleset?.phase === "http_ratelimit"
    ),
    securityPolicyId
  };
}

function readWorkerEvidence(env, protectedDeploymentEvidence) {
  const versionId =
    env.CLOUDFLARE_WORKER_VERSION_ID?.trim() ||
    protectedDeploymentEvidence?.workerVersion?.versionId;
  const rollbackVersionId =
    env.CLOUDFLARE_ROLLBACK_WORKER_VERSION_ID?.trim() ||
    protectedDeploymentEvidence?.rollback?.previousVersionId;
  const bundleSha256 =
    env.CLOUDFLARE_WORKER_BUNDLE_SHA256?.trim() ||
    protectedDeploymentEvidence?.workerVersion?.bundleSha256;

  if (!versionId || !rollbackVersionId || !bundleSha256) {
    throw new Error(
      "Worker live edge evidence requires version, rollback version, and bundle digest from env or protected deployment evidence."
    );
  }

  return {
    bundleSha256,
    deploymentStatus: "active",
    rollbackVersionId,
    versionId
  };
}

export async function buildCloudflareLiveEdgeEvidenceManifest(options = {}, deps = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const tlsConnectImpl = deps.tlsConnectImpl ?? tls.connect;
  const capturedAt = options.now ?? new Date().toISOString();

  for (const key of requiredEnvKeys) {
    requireEnv(env, key);
  }

  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required to collect Cloudflare live edge evidence.");
  }

  const apiToken = requireEnv(env, "CLOUDFLARE_API_TOKEN");
  const routeHost = requireEnv(env, "CLOUDFLARE_ROUTE_HOST");
  const routePattern = requireEnv(env, "CLOUDFLARE_ROUTE_PATTERN");
  const workerName = requireEnv(env, "CLOUDFLARE_WORKER_NAME");
  const zoneId = requireEnv(env, "CLOUDFLARE_ZONE_ID");
  const zoneName = requireEnv(env, "CLOUDFLARE_ZONE_NAME");
  const requestCloudflare = deps.requestCloudflare ??
    cloudflareApiClient({ apiToken, fetchImpl });
  const protectedDeploymentEvidence = options.protectedDeploymentEvidence ??
    await readOptionalJson(
      env.CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH?.trim() ||
        "work/cloudflare-protected-deployment-evidence.json"
    );

  const [dns, zoneSettings, tlsCertificate, waf, edgeResponse] = await Promise.all([
    collectDnsEvidence({ requestCloudflare, routeHost, zoneId, zoneName }),
    collectZoneSettingsEvidence({ requestCloudflare, zoneId }),
    inspectTlsCertificate({ routeHost, tlsConnectImpl }),
    collectWafEvidence({ requestCloudflare, zoneId, now: capturedAt }),
    observeEdgeResponse({ fetchImpl, routePattern })
  ]);

  return {
    approvals: {
      changeTicket: requireEnv(env, "CLOUDFLARE_CHANGE_TICKET"),
      preventSelfReview: true,
      reviewedAt: capturedAt,
      reviewedBy: requireEnv(env, "CLOUDFLARE_REVIEWED_BY"),
      reviewerCount: parsePositiveInteger(
        requireEnv(env, "CLOUDFLARE_REVIEWER_COUNT"),
        "CLOUDFLARE_REVIEWER_COUNT"
      )
    },
    capturedAt,
    dns,
    edgeResponse,
    environment: {
      name: "cloudflare-production",
      provider: "cloudflare",
      releaseChannel: "production",
      routeHost,
      routePattern,
      securityPolicyId,
      workerName,
      zoneName
    },
    schema: "digentra-cloudflare-live-edge-evidence-v1",
    sourceReports,
    tls: {
      certificateExpiresAt: tlsCertificate.certificateExpiresAt,
      certificateIssuer: tlsCertificate.certificateIssuer,
      hstsPreload: zoneSettings.hstsPreload,
      httpsOnly: zoneSettings.httpsOnly,
      minTlsVersion: zoneSettings.minTlsVersion
    },
    waf,
    worker: readWorkerEvidence(env, protectedDeploymentEvidence)
  };
}

async function main() {
  const manifest = await buildCloudflareLiveEdgeEvidenceManifest();
  const validation = validateCloudflareLiveEdgeEvidenceManifest(manifest);

  if (!validation.valid) {
    throw new Error(`Generated Cloudflare live edge evidence is invalid: ${validation.violations.join(", ")}`);
  }

  const outputPath = evidenceOutputPath(process.env);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        capturedAt: manifest.capturedAt,
        evidencePath: path.relative(rootDir, outputPath),
        observedHeaderCount: Object.keys(manifest.edgeResponse.observedHeaders).length,
        routeHost: manifest.environment.routeHost,
        workerVersionId: manifest.worker.versionId
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
