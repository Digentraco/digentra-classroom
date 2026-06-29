import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

function normalizeCertificate(value) {
  return value.replace(/\\n/g, "\n");
}

function postgresHostname(connectionString) {
  try {
    return connectionString ? new URL(connectionString).hostname : "";
  } catch {
    return "";
  }
}

function isLocalPostgresHost(hostname) {
  return ["127.0.0.1", "localhost", "::1"].includes(hostname);
}

function assertCertificateBundle(value, source) {
  const certificates = value.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);

  if (!certificates?.length) {
    throw new Error(`${source} must contain at least one PEM encoded certificate.`);
  }

  for (const certificate of certificates) {
    try {
      new X509Certificate(certificate);
    } catch (error) {
      throw new Error(
        `${source} contains an invalid PEM certificate: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }
}

function readCaCertificate(env) {
  const inlineCertificate =
    env.DATABASE_CA_CERT?.trim() || env.DATABASE_SSL_CA_CERT?.trim();

  if (inlineCertificate) {
    const source = env.DATABASE_CA_CERT?.trim() ? "DATABASE_CA_CERT" : "DATABASE_SSL_CA_CERT";
    const certificate = normalizeCertificate(inlineCertificate);
    assertCertificateBundle(certificate, source);
    return certificate;
  }

  const certificatePath =
    env.DATABASE_CA_CERT_PATH?.trim() || env.DATABASE_SSL_CA_CERT_PATH?.trim();

  if (!certificatePath) {
    return undefined;
  }

  const certificate = readFileSync(certificatePath, "utf8");
  assertCertificateBundle(
    certificate,
    env.DATABASE_CA_CERT_PATH?.trim() ? "DATABASE_CA_CERT_PATH" : "DATABASE_SSL_CA_CERT_PATH"
  );
  return certificate;
}

export function postgresClientConfig(env = process.env, urlKey = "DATABASE_URL") {
  const connectionString = env[urlKey];
  const sslMode = env.DATABASE_SSL?.trim().toLowerCase();
  const hostname = postgresHostname(connectionString);
  const isLocalHost = isLocalPostgresHost(hostname);

  if ((sslMode === "false" || sslMode === "disable") && !isLocalHost) {
    throw new Error(
      `${urlKey} points at a non-local PostgreSQL host, so DATABASE_SSL cannot disable TLS.`
    );
  }

  const requiresSsl = sslMode === "true" || sslMode === "require" || !isLocalHost;
  let ssl = false;

  if (requiresSsl) {
    const ca = readCaCertificate(env);

    if (!ca && !isLocalHost) {
      throw new Error(
        `${urlKey} points at a non-local PostgreSQL host. Set DATABASE_CA_CERT or DATABASE_SSL_CA_CERT so PostgreSQL TLS verifies the server certificate.`
      );
    }

    ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  }

  return {
    connectionString,
    ssl
  };
}
