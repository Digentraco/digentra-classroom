import { describe, expect, it } from "vitest";
import { findSecretFindingsInText } from "../../scripts/verify/enterprise-secops-provenance-contract.mjs";

describe("enterprise secops provenance secret scanner", () => {
  it("blocks populated local password assignments in .env", () => {
    expect(
      findSecretFindingsInText(
        'LOCAL_POSTGRES_APP_PASSWORD="digentra_app_local_password"\n',
        ".env"
      ).findings
    ).toContainEqual(
      expect.objectContaining({
        file: ".env",
        pattern: "sensitive-env-assignment"
      })
    );
  });

  it("allows empty local password assignments in .env", () => {
    expect(
      findSecretFindingsInText('LOCAL_POSTGRES_APP_PASSWORD=""\n', ".env").findings
    ).toEqual([]);
  });

  it("does not classify public key material as a secret assignment", () => {
    expect(
      findSecretFindingsInText(
        'ENTERPRISE_SSO_JWT_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----"\n',
        ".env"
      ).findings
    ).toEqual([]);
  });

  it("continues to block credentialed Postgres URLs", () => {
    const credentialedUrl = "postgres://digentra_app:" +
      "raw-password@127.0.0.1:5432/digentra_classroom";

    expect(
      findSecretFindingsInText(
        `DATABASE_URL="${credentialedUrl}"\n`,
        ".env"
      ).findings
    ).toContainEqual(
      expect.objectContaining({
        file: ".env",
        pattern: "postgres-credential-url"
      })
    );
  });
});
