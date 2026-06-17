import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDatabaseReadinessCheck } from "./databaseReadiness";
import { closePostgresPool, getPostgresPoolTelemetry } from "./pool";

describe("database readiness", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    await closePostgresPool();
  });

  it("skips database readiness when the runtime is not configured for Postgres", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "file");

    await expect(buildDatabaseReadinessCheck()).resolves.toMatchObject({
      name: "database",
      required: false,
      status: "skip"
    });
    expect(getPostgresPoolTelemetry()).toMatchObject({
      configured: false,
      initialized: false,
      status: "not_configured"
    });
  });

  it("fails readiness when the Postgres backend is selected without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    await expect(buildDatabaseReadinessCheck()).resolves.toMatchObject({
      details: {
        message: "DATABASE_URL is required when ENTERPRISE_STATE_BACKEND=postgres."
      },
      name: "database",
      required: true,
      status: "fail"
    });
  });
});
