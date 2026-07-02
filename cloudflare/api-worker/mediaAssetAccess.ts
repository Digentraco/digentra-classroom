import { sha256Hex } from "./cryptoPrimitives";
import { hexBytes, hmacSha256 } from "./webhookPrimitives";

export type WorkerMediaAssetStorageProvider = "r2" | "s3" | "local";

export type WorkerMediaAssetForAccess = {
  storageKey: string;
  storageProvider: WorkerMediaAssetStorageProvider;
};

export type WorkerMediaAssetAccess = {
  expiresAt: string;
  method: "GET";
  storageKey: string;
  storageProvider: WorkerMediaAssetStorageProvider;
  url: string;
};

export type WorkerMediaStorageEnv = {
  APP_ENV?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_LOCAL_BASE_URL?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID?: string;
  ENTERPRISE_MEDIA_STORAGE_BUCKET?: string;
  ENTERPRISE_MEDIA_STORAGE_ENDPOINT?: string;
  ENTERPRISE_MEDIA_STORAGE_REGION?: string;
  ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY?: string;
};

export type WorkerMediaStorageErrorFactory = (status: 409, code: string) => Error;

type RemoteMediaStorageConfig = {
  accessKeyId: string;
  bucket: string;
  endpoint: string;
  region: string;
  secretAccessKey: string;
};

const mediaAssetAccessDefaultSeconds = 300;

function defaultMediaStorageError(status: 409, code: string): Error {
  return new Error(`${status}:${code}`);
}

function mediaStorageEnvValue(env: WorkerMediaStorageEnv, key: keyof WorkerMediaStorageEnv): string | undefined {
  const value = env[key];

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function mediaAssetAccessExpiresAt(now: Date, expiresInSeconds?: number): string {
  return new Date(now.getTime() + (expiresInSeconds ?? mediaAssetAccessDefaultSeconds) * 1000)
    .toISOString();
}

export function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function encodedPathSegments(...segments: string[]): string {
  return `/${segments
    .flatMap((segment) => segment.split("/"))
    .filter(Boolean)
    .map(encodeRfc3986)
    .join("/")}`;
}

export function canonicalQueryString(params: [string, string][]): string {
  return [...params]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey)
    )
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

async function mediaAssetSigningKey(
  secretAccessKey: string,
  dateScope: string,
  region: string
): Promise<Uint8Array> {
  const dateKey = await hmacSha256(`AWS4${secretAccessKey}`, dateScope);
  const regionKey = await hmacSha256(dateKey, region);
  const serviceKey = await hmacSha256(regionKey, "s3");

  return hmacSha256(serviceKey, "aws4_request");
}

export function amzTimestamp(now: Date): { dateScope: string; timestamp: string } {
  const timestamp = now.toISOString().replace(/[:-]|\.\d{3}/g, "");

  return {
    dateScope: timestamp.slice(0, 8),
    timestamp
  };
}

function mediaStorageEndpoint(
  env: WorkerMediaStorageEnv,
  provider: WorkerMediaAssetStorageProvider
): string | undefined {
  const endpoint = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ENDPOINT");

  if (endpoint) {
    return endpoint;
  }

  if (provider !== "r2") {
    return undefined;
  }

  const accountId = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ACCOUNT_ID")
    ?? mediaStorageEnvValue(env, "CLOUDFLARE_ACCOUNT_ID");

  return accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined;
}

function remoteMediaStorageConfig(
  env: WorkerMediaStorageEnv,
  provider: WorkerMediaAssetStorageProvider
): RemoteMediaStorageConfig | undefined {
  if (provider !== "r2" && provider !== "s3") {
    return undefined;
  }

  const endpoint = mediaStorageEndpoint(env, provider);
  const bucket = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_BUCKET");
  const accessKeyId = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID");
  const secretAccessKey = mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY");

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return undefined;
  }

  return {
    accessKeyId,
    bucket,
    endpoint,
    region: mediaStorageEnvValue(env, "ENTERPRISE_MEDIA_STORAGE_REGION") ?? (provider === "r2" ? "auto" : "us-east-1"),
    secretAccessKey
  };
}

function assertHttpsUrl(
  value: string,
  code: string,
  createError: WorkerMediaStorageErrorFactory
): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw createError(409, code);
  }

  if (url.protocol !== "https:") {
    throw createError(409, code);
  }

  return url;
}

async function createRemoteSignedMediaAssetAccess(input: {
  asset: WorkerMediaAssetForAccess;
  config: RemoteMediaStorageConfig;
  createError: WorkerMediaStorageErrorFactory;
  expiresInSeconds: number;
  now: Date;
}): Promise<WorkerMediaAssetAccess> {
  const { dateScope, timestamp } = amzTimestamp(input.now);
  const credentialScope = `${dateScope}/${input.config.region}/s3/aws4_request`;
  const credential = `${input.config.accessKeyId}/${credentialScope}`;
  const endpoint = assertHttpsUrl(
    input.config.endpoint,
    "ai_media_asset_storage_endpoint_invalid",
    input.createError
  );
  const canonicalUri = encodedPathSegments(input.config.bucket, input.asset.storageKey);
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
    `host:${endpoint.host}`,
    "",
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    timestamp,
    credentialScope,
    await sha256Hex(canonicalRequest)
  ].join("\n");
  const signature = hexBytes(
    await hmacSha256(
      await mediaAssetSigningKey(
        input.config.secretAccessKey,
        dateScope,
        input.config.region
      ),
      stringToSign
    )
  );

  endpoint.pathname = canonicalUri;
  endpoint.search = `${canonicalQuery}&X-Amz-Signature=${signature}`;

  return {
    expiresAt: mediaAssetAccessExpiresAt(input.now, input.expiresInSeconds),
    method: "GET",
    storageKey: input.asset.storageKey,
    storageProvider: input.asset.storageProvider,
    url: endpoint.toString()
  };
}

function createLocalMediaAssetAccess(input: {
  asset: WorkerMediaAssetForAccess;
  createError: WorkerMediaStorageErrorFactory;
  env: WorkerMediaStorageEnv;
  expiresInSeconds: number;
  now: Date;
}): WorkerMediaAssetAccess {
  const baseUrl = mediaStorageEnvValue(input.env, "ENTERPRISE_MEDIA_LOCAL_BASE_URL");

  if (!baseUrl) {
    throw input.createError(409, "ai_media_asset_local_base_url_required");
  }

  if (input.env.APP_ENV?.trim() === "production") {
    assertHttpsUrl(baseUrl, "ai_media_asset_local_base_url_invalid", input.createError);
  }

  const url = new URL(
    encodedPathSegments(input.asset.storageKey).replace(/^\//, ""),
    baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`
  );

  return {
    expiresAt: mediaAssetAccessExpiresAt(input.now, input.expiresInSeconds),
    method: "GET",
    storageKey: input.asset.storageKey,
    storageProvider: input.asset.storageProvider,
    url: url.toString()
  };
}

export async function createWorkerSignedMediaAssetAccess(input: {
  asset: WorkerMediaAssetForAccess;
  createError?: WorkerMediaStorageErrorFactory;
  env: WorkerMediaStorageEnv;
  expiresInSeconds?: number;
  now: Date;
}): Promise<WorkerMediaAssetAccess> {
  const createError = input.createError ?? defaultMediaStorageError;
  const expiresInSeconds = input.expiresInSeconds ?? mediaAssetAccessDefaultSeconds;

  if (input.asset.storageProvider === "local") {
    return createLocalMediaAssetAccess({
      asset: input.asset,
      createError,
      env: input.env,
      expiresInSeconds,
      now: input.now
    });
  }

  const config = remoteMediaStorageConfig(input.env, input.asset.storageProvider);

  if (!config) {
    throw createError(409, "ai_media_asset_storage_not_configured");
  }

  return createRemoteSignedMediaAssetAccess({
    asset: input.asset,
    config,
    createError,
    expiresInSeconds,
    now: input.now
  });
}
