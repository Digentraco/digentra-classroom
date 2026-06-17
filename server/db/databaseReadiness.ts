import { performance } from "perf_hooks";
import {
  getPostgresPool,
  getPostgresPoolTelemetry,
  type PostgresPoolTelemetry
} from "./pool";
import { loadDatabaseRuntimeConfig } from "./config";

export interface DatabaseReadinessCheck {
  details: {
    latencyMs?: number;
    message?: string;
    pool: PostgresPoolTelemetry;
  };
  name: "database";
  required: boolean;
  status: "fail" | "pass" | "skip";
}

function databaseIsRequired(): boolean {
  return process.env.ENTERPRISE_STATE_BACKEND?.trim().toLowerCase() === "postgres";
}

export async function buildDatabaseReadinessCheck(): Promise<DatabaseReadinessCheck> {
  const required = databaseIsRequired();

  if (!process.env.DATABASE_URL?.trim()) {
    return {
      details: {
        message: required
          ? "DATABASE_URL is required when ENTERPRISE_STATE_BACKEND=postgres."
          : "DATABASE_URL is not configured for this runtime.",
        pool: getPostgresPoolTelemetry()
      },
      name: "database",
      required,
      status: required ? "fail" : "skip"
    };
  }

  try {
    loadDatabaseRuntimeConfig();

    const pool = getPostgresPool();
    const startedAt = performance.now();
    await pool.query("SELECT 1");
    const latencyMs = Math.round(performance.now() - startedAt);
    const poolTelemetry = getPostgresPoolTelemetry(pool);

    return {
      details: {
        latencyMs,
        pool: poolTelemetry
      },
      name: "database",
      required: true,
      status: poolTelemetry.status === "saturated" ? "fail" : "pass"
    };
  } catch (error) {
    return {
      details: {
        message: error instanceof Error ? error.message : "Database readiness failed.",
        pool: getPostgresPoolTelemetry()
      },
      name: "database",
      required: true,
      status: "fail"
    };
  }
}
