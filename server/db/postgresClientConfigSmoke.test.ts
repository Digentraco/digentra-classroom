import { describe, expect, it } from "vitest";
import { postgresClientConfig } from "../../scripts/smoke/postgres-client-config.mjs";

const validTestCaCertificate = [
  "-----BEGIN CERTIFICATE-----",
  "MIIDFzCCAf+gAwIBAgIUB+idC+9JSkegAltofhXf15AqRqEwDQYJKoZIhvcNAQEL",
  "BQAwGzEZMBcGA1UEAwwQRGlnZW50cmEgVGVzdCBDQTAeFw0yNjA2MjkwOTU2NTVa",
  "Fw0zNjA2MjYwOTU2NTVaMBsxGTAXBgNVBAMMEERpZ2VudHJhIFRlc3QgQ0EwggEi",
  "MA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCmu9V8Sk5Wl7Hz28ZZ8F4TfQMI",
  "jc4exqtUyDZaZ9YKpsoy0Sbckai9Eu1s/PW8a1E7pi+w/7b/uDZi5+vUy1mpx+7j",
  "Gp/QTLLKbGdh+gFD/6qXLnkpenG7GnrLgTdtOX6zm36r6HkjxBcvknbwH5xzEJl2",
  "WhiKMQWanYZi0UJT+BOSNaKCLNQ6vsetXX/oYhiVCFBQlO0CxDuCy5X6XrGz7RFi",
  "JdVngejWDHY3nE0/F546uNyaYszwFrUb+S/TAOOZ2CbLjbY1cFJNTvvrVty3Epcn",
  "bIenT4wUpSOj8yTJN1HXhKKGj47w5g6XmAaxWH7eQRLnPNmwdGuMmHJsMmrxAgMB",
  "AAGjUzBRMB0GA1UdDgQWBBRwEaF2eB0Kjq5JnVzGdIbil/hfejAfBgNVHSMEGDAW",
  "gBRwEaF2eB0Kjq5JnVzGdIbil/hfejAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3",
  "DQEBCwUAA4IBAQCHOWI4YQfjcWfGn0dq43udGjPD9G+O1T/YekcrmPu1gp5FsTJd",
  "waraTcVKB7JHngLe90e3DSZzO+b5DZjX1NxM5y5jsG10k8EWog/rk8zfDOFTtCBY",
  "CoNXOVcG+MxNJSpakyefDFyuHn+qLJqpok+bC6GxIOd73icUyKVF4I7bGI9w2Smn",
  "YMrD24wsK+YZMRak0lsjVcCusgl1ODyl7dLVOScidM3x4XGuj6iU9aDj679DOUTw",
  "VVynj4asRCyn4kdm1k6dgPnHYVc0/As4xZfZNVommBePfCt0BLrkJKZz+fOHNlck",
  "7GoSFkZx6SBkPQuQsiPmfvBJJbbsoHt6/Qlj",
  "-----END CERTIFICATE-----"
].join("\n");

function testEnv(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DATABASE_CA_CERT: undefined,
    DATABASE_CA_CERT_PATH: undefined,
    DATABASE_SSL: undefined,
    DATABASE_SSL_CA_CERT: undefined,
    DATABASE_SSL_CA_CERT_PATH: undefined,
    ...overrides
  };
}

describe("PostgreSQL smoke client TLS config", () => {
  it("fails closed for remote PostgreSQL without a trusted CA certificate", () => {
    expect(() =>
      postgresClientConfig(testEnv({
        DATABASE_URL: "postgres://digentra_app:secret@db.example.com:25060/digentra_classroom"
      }))
    ).toThrow(/DATABASE_CA_CERT or DATABASE_SSL_CA_CERT/);
  });

  it("verifies the remote PostgreSQL server certificate with DATABASE_CA_CERT", () => {
    const config = postgresClientConfig(testEnv({
      DATABASE_CA_CERT: validTestCaCertificate.replace(/\n/g, "\\n"),
      DATABASE_URL: "postgres://digentra_app:secret@db.example.com:25060/digentra_classroom"
    }));

    expect(config.ssl).toEqual({
      ca: validTestCaCertificate,
      rejectUnauthorized: true
    });
  });

  it("keeps the existing DATABASE_SSL_CA_CERT path compatible", () => {
    const config = postgresClientConfig(testEnv({
      DATABASE_SSL_CA_CERT: validTestCaCertificate,
      DATABASE_URL: "postgres://digentra_app:secret@db.example.com:25060/digentra_classroom"
    }));

    expect(config.ssl).toEqual({
      ca: validTestCaCertificate,
      rejectUnauthorized: true
    });
  });

  it("rejects malformed CA certificate material before connecting", () => {
    expect(() =>
      postgresClientConfig(testEnv({
        DATABASE_SSL_CA_CERT: "Certificate\\n-----BEGIN CERTIFICATE-----\\nbroken\\n-----END CERTIFICATE-----",
        DATABASE_URL: "postgres://digentra_app:secret@db.example.com:25060/digentra_classroom"
      }))
    ).toThrow(/DATABASE_SSL_CA_CERT contains an invalid PEM certificate/);
  });

  it("refuses to disable TLS for remote PostgreSQL", () => {
    expect(() =>
      postgresClientConfig(testEnv({
        DATABASE_SSL: "disable",
        DATABASE_URL: "postgres://digentra_app:secret@db.example.com:25060/digentra_classroom"
      }))
    ).toThrow(/DATABASE_SSL cannot disable TLS/);
  });

  it("allows local development PostgreSQL without remote CA requirements", () => {
    expect(
      postgresClientConfig(testEnv({
        DATABASE_URL: "postgres://digentra_app:secret@127.0.0.1:5432/digentra_classroom"
      })).ssl
    ).toBe(false);
  });
});
