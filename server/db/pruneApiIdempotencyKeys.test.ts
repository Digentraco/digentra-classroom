import { describe, expect, it } from "vitest";
import {
  clearExpiredInvitationRecoveryCredentials,
  countExpiredInvitationRecoveryCredentials,
  countExpiredTenantKeys,
  parsePruneApiIdempotencyArgs,
  summarizeStatusCounts
} from "../../scripts/db/pruneApiIdempotencyKeys";

describe("API idempotency key pruning", () => {
  it("defaults to dry-run and requires an explicit tenant scope", () => {
    expect(() => parsePruneApiIdempotencyArgs([], {})).toThrow(
      "Provide --tenant-id or --all-tenants"
    );

    expect(
      parsePruneApiIdempotencyArgs([
        "--tenant-id=tenant_prod",
        "--batch-size=25",
        "--retention-days=14"
      ], {})
    ).toMatchObject({
      allTenants: false,
      apply: false,
      batchSize: 25,
      retentionDays: 14,
      tenantExternalKey: "tenant_prod"
    });
  });

  it("requires apply mode and all-tenants mode to be explicit", () => {
    expect(
      parsePruneApiIdempotencyArgs(["--all-tenants", "--apply"], {})
    ).toMatchObject({
      allTenants: true,
      apply: true
    });
    expect(() =>
      parsePruneApiIdempotencyArgs(["--all-tenants", "--tenant-id=tenant_prod"], {})
    ).toThrow("Use either --tenant-id or --all-tenants");
  });

  it("uses only server-side tenant authority for scoped pruning", () => {
    expect(
      parsePruneApiIdempotencyArgs([], {
        ENTERPRISE_EVIDENCE_TENANT_ID: " tenant_evidence ",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
      })
    ).toMatchObject({
      allTenants: false,
      tenantExternalKey: "tenant_evidence"
    });

    expect(() =>
      parsePruneApiIdempotencyArgs([], {
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
      })
    ).toThrow("Provide --tenant-id or --all-tenants");
  });

  it("keeps all-tenants pruning explicit even when tenant env exists", () => {
    const options = parsePruneApiIdempotencyArgs(["--all-tenants"], {
        ENTERPRISE_EVIDENCE_TENANT_ID: "tenant_evidence"
      });

    expect(options).toMatchObject({
      allTenants: true
    });
    expect(options).not.toHaveProperty("tenantExternalKey");
  });

  it("summarizes deleted rows by terminal status", () => {
    expect(
      summarizeStatusCounts([
        { deleted_count: "3", status: "completed" },
        { deleted_count: "2", status: "failed" }
      ])
    ).toEqual({
      completed: 3,
      failed: 2
    });
  });

  it("counts expired invitation recovery credentials without selecting ciphertext", async () => {
    const queries: string[] = [];
    const client = {
      query: async (text: string) => {
        queries.push(text);
        return { rows: [{ recovery_count: "3" }] };
      }
    } as never;

    await expect(
      countExpiredInvitationRecoveryCredentials(client, "tenant_uuid")
    ).resolves.toBe(3);
    expect(queries[0]).toContain("recovery_expires_at <= now()");
    expect(queries[0]).toContain("recovery_ciphertext IS NOT NULL");
    expect(queries[0]).not.toMatch(/SELECT\s+recovery_ciphertext/iu);
  });

  it("clears every recovery column in a tenant-scoped skip-locked batch", async () => {
    const queries: { text: string; values?: readonly unknown[] }[] = [];
    const client = {
      query: async (text: string, values?: readonly unknown[]) => {
        queries.push({ text, values });
        return { rows: [{ recovery_count: "2" }] };
      }
    } as never;

    await expect(
      clearExpiredInvitationRecoveryCredentials(client, "tenant_uuid", 25)
    ).resolves.toBe(2);
    expect(queries[0]?.values).toEqual(["tenant_uuid", 25]);
    expect(queries[0]?.text).toContain("FOR UPDATE SKIP LOCKED");
    expect(queries[0]?.text).toContain("SET recovery_ciphertext = NULL");
    expect(queries[0]?.text).toContain("recovery_purpose = NULL");
    expect(queries[0]?.text).toContain("recovery_expires_at = NULL");
    expect(queries[0]?.text).toContain("keys.tenant_id = $1");
  });

  it("keeps every dry-run tenant count inside its own read-only tenant transaction", async () => {
    const queries: { text: string; values?: readonly unknown[] }[] = [];
    const client = {
      query: async (text: string, values?: readonly unknown[]) => {
        queries.push({ text, values });

        if (text.includes("GROUP BY status")) {
          return { rows: [{ deleted_count: "2", status: "completed" }] };
        }
        if (text.includes("AS recovery_count")) {
          return { rows: [{ recovery_count: "1" }] };
        }
        return { rows: [] };
      }
    } as never;
    const options = {
      allTenants: true,
      apply: false,
      batchSize: 25,
      outputPath: "work/api-idempotency-prune-report.json",
      retentionDays: 30
    };

    await expect(
      countExpiredTenantKeys(
        client,
        { external_key: "tenant_alpha", id: "11111111-1111-4111-8111-111111111111" },
        options
      )
    ).resolves.toMatchObject({
      deleted: 2,
      expiredRecoveryCredentials: 1,
      tenantExternalKey: "tenant_alpha"
    });
    await expect(
      countExpiredTenantKeys(
        client,
        { external_key: "tenant_bravo", id: "22222222-2222-4222-8222-222222222222" },
        options
      )
    ).resolves.toMatchObject({
      deleted: 2,
      expiredRecoveryCredentials: 1,
      tenantExternalKey: "tenant_bravo"
    });

    expect(queries.map((query) => query.text.trim().replaceAll(/\s+/g, " "))).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT set_config('app.tenant_id', $1, true)",
      expect.stringContaining("GROUP BY status"),
      expect.stringContaining("AS recovery_count"),
      "COMMIT",
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT set_config('app.tenant_id', $1, true)",
      expect.stringContaining("GROUP BY status"),
      expect.stringContaining("AS recovery_count"),
      "COMMIT"
    ]);
    expect(queries[1]?.values).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(queries[6]?.values).toEqual(["22222222-2222-4222-8222-222222222222"]);
  });

  it("rolls back a dry-run tenant transaction before an RLS-scoped count failure escapes", async () => {
    const queries: string[] = [];
    const client = {
      query: async (text: string) => {
        queries.push(text.trim().replaceAll(/\s+/g, " "));
        if (text.includes("GROUP BY status")) {
          throw new Error("simulated RLS count failure");
        }
        return { rows: [] };
      }
    } as never;
    const options = {
      allTenants: false,
      apply: false,
      batchSize: 25,
      outputPath: "work/api-idempotency-prune-report.json",
      retentionDays: 30,
      tenantExternalKey: "tenant_alpha"
    };

    await expect(
      countExpiredTenantKeys(
        client,
        { external_key: "tenant_alpha", id: "11111111-1111-4111-8111-111111111111" },
        options
      )
    ).rejects.toThrow("simulated RLS count failure");

    expect(queries).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT set_config('app.tenant_id', $1, true)",
      expect.stringContaining("GROUP BY status"),
      "ROLLBACK"
    ]);
  });
});
