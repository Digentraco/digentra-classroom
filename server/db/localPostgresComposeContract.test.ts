import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  localPostgresComposeCheckName,
  validateLocalPostgresComposeSource
} from "../../scripts/verify/enterprise-local-postgres-compose-contract.mjs";

const composePath = path.join(process.cwd(), "docker-compose.yml");

async function readComposeSource() {
  return readFile(composePath, "utf8");
}

describe("local PostgreSQL compose contract", () => {
  it("accepts the local dev-only localhost-bound Postgres compose profile", async () => {
    const validation = validateLocalPostgresComposeSource(await readComposeSource());

    expect(localPostgresComposeCheckName).toBe(
      "local-postgres-compose-dev-only-contract"
    );
    expect(validation).toMatchObject({
      forbiddenEnvironmentKeysPresent: [],
      hasDevOnlyLabels: true,
      hasLocalDevProfile: true,
      hasLocalProjectName: true,
      hasOnlyPostgresService: true,
      hasPostgres18Image: true,
      hasStableLocalVolume: true,
      missingPostgresService: false,
      portsOnlyLocalhost: true,
      valid: true
    });
  });

  it("rejects compose files that publish Postgres on every interface", async () => {
    const source = (await readComposeSource()).replace(
      '"127.0.0.1:5432:5432"',
      '"5432:5432"'
    );
    const validation = validateLocalPostgresComposeSource(source);

    expect(validation.valid).toBe(false);
    expect(validation.portsOnlyLocalhost).toBe(false);
  });

  it("rejects production database or provider secrets in local compose env", async () => {
    const source = (await readComposeSource()).replace(
      "POSTGRES_PASSWORD: digentra",
      [
        "POSTGRES_PASSWORD: digentra",
        "      DATABASE_URL: postgres://digentra_app:secret@db.example/digentra_classroom",
        "      OPENAI_API_KEY: sk-proj-secret"
      ].join("\n")
    );
    const validation = validateLocalPostgresComposeSource(source);

    expect(validation.valid).toBe(false);
    expect(validation.forbiddenEnvironmentKeysPresent).toEqual(
      expect.arrayContaining(["DATABASE_URL", "OPENAI_API_KEY"])
    );
  });

  it("rejects additional app services in the local database compose file", async () => {
    const source = (await readComposeSource()).replace(
      "services:\n  postgres:",
      "services:\n  api:\n    image: digentra-classroom-api:local\n  postgres:"
    );
    const validation = validateLocalPostgresComposeSource(source);

    expect(validation.valid).toBe(false);
    expect(validation.hasOnlyPostgresService).toBe(false);
  });

  it("rejects compose files without the local-dev profile and dev-only labels", async () => {
    const source = (await readComposeSource())
      .replace("    profiles:\n      - local-dev\n", "")
      .replace("      com.digentra.classroom.production: forbidden", "");
    const validation = validateLocalPostgresComposeSource(source);

    expect(validation.valid).toBe(false);
    expect(validation.hasLocalDevProfile).toBe(false);
    expect(validation.hasDevOnlyLabels).toBe(false);
  });
});
