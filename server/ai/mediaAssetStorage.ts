import { createHash, createHmac } from "crypto";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import type {
  EnterpriseMediaAsset,
  EnterpriseMediaAssetAccess,
  EnterpriseMediaAssetStorageProvider
} from "../../src/features/enterprise/enterpriseAiJobs";

interface RemoteMediaStorageConfig {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  region: string;
  secretAccessKey: string;
}

interface CreateSignedMediaAssetAccessInput {
  asset: EnterpriseMediaAsset;
  expiresInSeconds?: number;
  now?: Date;
}

const minSignedAccessSeconds = 60;
const maxSignedAccessSeconds = 3600;
const defaultSignedAccessSeconds = 300;

function envValue(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function normalizeExpiry(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return defaultSignedAccessSeconds;
  }

  return Math.min(
    Math.max(Math.trunc(value as number), minSignedAccessSeconds),
    maxSignedAccessSeconds
  );
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodedPathSegments(...segments: string[]): string {
  return `/${segments
    .flatMap((segment) => segment.split("/"))
    .filter(Boolean)
    .map(encodeRfc3986)
    .join("/")}`;
}

function canonicalQueryString(params: [string, string][]): string {
  return [...params]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey)
    )
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function signingKey(secretAccessKey: string, dateScope: string, region: string): Buffer {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateScope);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, "s3");

  return hmac(serviceKey, "aws4_request");
}

function amzTimestamp(now: Date): { dateScope: string; timestamp: string } {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, "");

  return {
    dateScope: timestamp.slice(0, 8),
    timestamp
  };
}

function remoteEndpoint(provider: EnterpriseMediaAssetStorageProvider): string | undefined {
  const endpoint = envValue("ENTERPRISE_MEDIA_STORAGE_ENDPOINT");

  if (endpoint) {
    return endpoint;
  }

  if (provider !== "r2") {
    return undefined;
  }

  const accountId =
    envValue("ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID") ??
    envValue("CLOUDFLARE_ACCOUNT_ID");

  return accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined;
}

function remoteStorageConfig(
  provider: EnterpriseMediaAssetStorageProvider
): RemoteMediaStorageConfig | undefined {
  if (provider !== "r2" && provider !== "s3") {
    return undefined;
  }

  const endpoint = remoteEndpoint(provider);
  const bucket = envValue("ENTERPRISE_MEDIA_STORAGE_BUCKET");
  const accessKeyId =
    envValue("ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID") ??
    (provider === "s3" ? envValue("AWS_ACCESS_KEY_ID") : undefined);
  const secretAccessKey =
    envValue("ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY") ??
    (provider === "s3" ? envValue("AWS_SECRET_ACCESS_KEY") : undefined);

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return undefined;
  }

  return {
    accessKeyId,
    bucket,
    endpoint,
    region: envValue("ENTERPRISE_MEDIA_STORAGE_REGION") ?? (provider === "r2" ? "auto" : "us-east-1"),
    secretAccessKey
  };
}

function createRemoteSignedGetUrl(input: {
  asset: EnterpriseMediaAsset;
  config: RemoteMediaStorageConfig;
  expiresInSeconds: number;
  now: Date;
}): EnterpriseMediaAssetAccess {
  const { dateScope, timestamp } = amzTimestamp(input.now);
  const credentialScope = `${dateScope}/${input.config.region}/s3/aws4_request`;
  const credential = `${input.config.accessKeyId}/${credentialScope}`;
  const endpoint = new URL(input.config.endpoint);
  const canonicalUri = encodedPathSegments(input.config.bucket, input.asset.storageKey);
  const host = endpoint.host;
  const params: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"],
    ["X-Amz-Credential", credential],
    ["X-Amz-Date", timestamp],
    ["X-Amz-Expires", String(input.expiresInSeconds)],
    ["X-Amz-SignedHeaders", "host"]
  ];
  const canonicalQuery = canonicalQueryString(params);
  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQuery,
    `host:${host}`,
    "",
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    timestamp,
    credentialScope,
    createHash("sha256").update(canonicalRequest).digest("hex")
  ].join("\n");
  const signature = createHmac(
    "sha256",
    signingKey(input.config.secretAccessKey, dateScope, input.config.region)
  )
    .update(stringToSign)
    .digest("hex");
  const url = new URL(endpoint.toString());

  url.pathname = canonicalUri;
  url.search = `${canonicalQuery}&X-Amz-Signature=${signature}`;

  return {
    expiresAt: new Date(input.now.getTime() + input.expiresInSeconds * 1000).toISOString(),
    method: "GET",
    storageKey: input.asset.storageKey,
    storageProvider: input.asset.storageProvider,
    url: url.toString()
  };
}

function createLocalAccessUrl(
  asset: EnterpriseMediaAsset,
  expiresInSeconds: number,
  now: Date
): EnterpriseMediaAssetAccess {
  const baseUrl = envValue("ENTERPRISE_MEDIA_LOCAL_BASE_URL");

  if (!baseUrl) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise media local access base URL is not configured."
    );
  }

  const url = new URL(encodedPathSegments(asset.storageKey), baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);

  return {
    expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString(),
    method: "GET",
    storageKey: asset.storageKey,
    storageProvider: asset.storageProvider,
    url: url.toString()
  };
}

export function createSignedMediaAssetAccess(
  input: CreateSignedMediaAssetAccessInput
): EnterpriseMediaAssetAccess {
  const expiresInSeconds = normalizeExpiry(input.expiresInSeconds);
  const now = input.now ?? new Date();

  if (input.asset.storageProvider === "local") {
    return createLocalAccessUrl(input.asset, expiresInSeconds, now);
  }

  const config = remoteStorageConfig(input.asset.storageProvider);

  if (!config) {
    throw new EnterpriseRepositoryError(
      409,
      "Enterprise media storage is not configured for signed asset access."
    );
  }

  return createRemoteSignedGetUrl({
    asset: input.asset,
    config,
    expiresInSeconds,
    now
  });
}
