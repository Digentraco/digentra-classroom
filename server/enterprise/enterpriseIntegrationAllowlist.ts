import { isIP } from "node:net";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

interface EnterpriseIntegrationAllowlistEnv {
  ENTERPRISE_INTEGRATION_ALLOWED_HOSTS?: string;
  NODE_ENV?: string;
  VITEST?: string;
}

export interface AssertEnterpriseIntegrationUrlAllowedInput {
  allowLocalDevelopment?: boolean;
  env?: EnterpriseIntegrationAllowlistEnv;
  purpose: "ai_job_webhook" | "ai_outbox_webhook" | string;
  url: string;
}

interface HostAllowlistPattern {
  hostname: string;
  port?: string;
  raw: string;
  wildcard: boolean;
}

const safeOutboundError = "Outbound integration destination is not allowlisted.";
const localDevelopmentHosts = new Set(["localhost", "127.0.0.1", "::1"]);

function splitHostAllowlist(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function enterpriseIntegrationAllowedHosts(
  env: EnterpriseIntegrationAllowlistEnv = process.env
): string[] {
  return splitHostAllowlist(env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS);
}

function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "");
}

function isValidDnsHostname(hostname: string): boolean {
  if (hostname === "localhost") {
    return true;
  }

  if (isIP(hostname)) {
    return true;
  }

  if (hostname.length < 1 || hostname.length > 253) {
    return false;
  }

  return hostname
    .split(".")
    .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function parseHostPattern(rawPattern: string): HostAllowlistPattern | undefined {
  const raw = rawPattern.trim().toLowerCase();

  if (!raw || raw.includes("://") || raw.includes("/") || raw.includes("@")) {
    return undefined;
  }

  const portSeparator = raw.lastIndexOf(":");
  const hasPort =
    portSeparator > -1 &&
    raw.indexOf(":") === portSeparator &&
    /^\d{1,5}$/.test(raw.slice(portSeparator + 1));
  const port = hasPort ? raw.slice(portSeparator + 1) : undefined;
  const hostnamePattern = hasPort ? raw.slice(0, portSeparator) : raw;
  const wildcard = hostnamePattern.startsWith("*.");
  const hostname = normalizeHostname(wildcard ? hostnamePattern.slice(2) : hostnamePattern);

  if (!hostname || hostname.includes("*") || !isValidDnsHostname(hostname)) {
    return undefined;
  }

  if (port) {
    const numericPort = Number(port);

    if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
      return undefined;
    }
  }

  return {
    hostname,
    port,
    raw,
    wildcard
  };
}

function defaultPortFor(protocol: string): string {
  if (protocol === "https:") {
    return "443";
  }

  if (protocol === "http:") {
    return "80";
  }

  return "";
}

function effectivePort(parsedUrl: URL): string {
  return parsedUrl.port || defaultPortFor(parsedUrl.protocol);
}

function hasExplicitNonDefaultPort(parsedUrl: URL): boolean {
  return Boolean(parsedUrl.port && parsedUrl.port !== defaultPortFor(parsedUrl.protocol));
}

function patternMatchesUrl(pattern: HostAllowlistPattern, parsedUrl: URL): boolean {
  const hostname = normalizeHostname(parsedUrl.hostname);
  const hostnameMatches = pattern.wildcard
    ? hostname.endsWith(`.${pattern.hostname}`) && hostname !== pattern.hostname
    : hostname === pattern.hostname;

  if (!hostnameMatches) {
    return false;
  }

  if (pattern.port) {
    return effectivePort(parsedUrl) === pattern.port;
  }

  return !hasExplicitNonDefaultPort(parsedUrl);
}

function isLocalDevelopmentTarget(parsedUrl: URL): boolean {
  return localDevelopmentHosts.has(normalizeHostname(parsedUrl.hostname));
}

function isProduction(env: EnterpriseIntegrationAllowlistEnv): boolean {
  return env.NODE_ENV === "production";
}

function isSafeLocalDevelopmentUrl(input: {
  allowLocalDevelopment: boolean;
  env: EnterpriseIntegrationAllowlistEnv;
  parsedUrl: URL;
}): boolean {
  if (!input.allowLocalDevelopment || isProduction(input.env)) {
    return false;
  }

  return (
    ["http:", "https:"].includes(input.parsedUrl.protocol) &&
    isLocalDevelopmentTarget(input.parsedUrl)
  );
}

function hasAllowedHost(input: {
  allowedHosts: string[];
  parsedUrl: URL;
}): boolean {
  return input.allowedHosts
    .map(parseHostPattern)
    .filter((pattern): pattern is HostAllowlistPattern => Boolean(pattern))
    .some((pattern) => patternMatchesUrl(pattern, input.parsedUrl));
}

function throwSafeOutboundError(): never {
  throw new EnterpriseRepositoryError(403, safeOutboundError);
}

export function assertEnterpriseIntegrationUrlAllowed(
  input: AssertEnterpriseIntegrationUrlAllowedInput
): string {
  const env = input.env ?? process.env;
  let parsedUrl: URL;

  try {
    parsedUrl = new URL(input.url);
  } catch {
    throwSafeOutboundError();
  }

  if (parsedUrl.username || parsedUrl.password) {
    throwSafeOutboundError();
  }

  if (isSafeLocalDevelopmentUrl({
    allowLocalDevelopment: Boolean(input.allowLocalDevelopment),
    env,
    parsedUrl
  })) {
    return parsedUrl.href;
  }

  if (parsedUrl.protocol !== "https:") {
    throwSafeOutboundError();
  }

  const hostname = normalizeHostname(parsedUrl.hostname);

  if (isIP(hostname)) {
    throwSafeOutboundError();
  }

  if (!hasAllowedHost({
    allowedHosts: enterpriseIntegrationAllowedHosts(env),
    parsedUrl
  })) {
    throwSafeOutboundError();
  }

  return parsedUrl.href;
}
