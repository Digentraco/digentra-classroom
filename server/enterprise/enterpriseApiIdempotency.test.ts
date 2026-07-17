import type { Request } from "express";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import {
  assertEnterpriseIdempotencyRecordAuthority,
  completeEnterpriseIdempotencyKeyInTransaction,
  enterpriseIdempotencyActorAuthoritySql,
  enterpriseIdempotencyRecoveryFromRow,
  enterpriseIdempotencyRequestHash,
  idempotencyKeyFromRequest
} from "./enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

function requestWithHeader(value: string | undefined): Request {
  return {
    header(name: string) {
      return name.toLowerCase() === "idempotency-key" ? value : undefined;
    }
  } as unknown as Request;
}

describe("enterprise API idempotency", () => {
  it("normalizes request bodies before hashing", () => {
    const first = enterpriseIdempotencyRequestHash({
      body: {
        input: {
          difficulty: "medium",
          prompt: "Create a formative assessment."
        },
        metadata: {
          source: "lesson",
          unit: "fractions"
        }
      },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "post",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const second = enterpriseIdempotencyRequestHash({
      body: {
        metadata: {
          unit: "fractions",
          source: "lesson"
        },
        input: {
          prompt: "Create a formative assessment.",
          difficulty: "medium"
        }
      },
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
  });

  it("requires a safe idempotency key header", () => {
    expect(idempotencyKeyFromRequest(requestWithHeader(" ai-job:unit:001 "))).toBe("ai-job:unit:001");
    expect(() => idempotencyKeyFromRequest(requestWithHeader(undefined))).toThrow(EnterpriseRepositoryError);
    expect(() => idempotencyKeyFromRequest(requestWithHeader("bad key with spaces"))).toThrow(
      "Idempotency-Key must be 8-160 characters"
    );
  });

  it("binds an existing record to the authenticated actor, method, and path", () => {
    const authority = {
      actorUserId: "22222222-2222-2222-2222-222222222222",
      requestMethod: "POST",
      requestPath: "/api/enterprise/invitations"
    };
    const row = {
      actor_user_id: authority.actorUserId,
      request_method: authority.requestMethod,
      request_path: authority.requestPath
    };

    expect(() => assertEnterpriseIdempotencyRecordAuthority(row, authority)).not.toThrow();
    expect(() => assertEnterpriseIdempotencyRecordAuthority(
      { ...row, actor_user_id: "33333333-3333-3333-3333-333333333333" },
      authority
    )).toThrow("Idempotency key conflicts with a different actor or request authority.");
    expect(() => assertEnterpriseIdempotencyRecordAuthority(
      { ...row, request_method: "PUT" },
      authority
    )).toThrow("Idempotency key conflicts with a different actor or request authority.");
    expect(() => assertEnterpriseIdempotencyRecordAuthority(
      { ...row, request_path: "/api/enterprise/other" },
      authority
    )).toThrow("Idempotency key conflicts with a different actor or request authority.");
  });

  it("resolves idempotency actors only from current active account authority", () => {
    expect(enterpriseIdempotencyActorAuthoritySql).toContain("status = 'active'");
    expect(enterpriseIdempotencyActorAuthoritySql).toContain("deprovisioned_at IS NULL");
    expect(enterpriseIdempotencyActorAuthoritySql).toContain("deleted_at IS NULL");
  });

  it("accepts only recovery envelopes whose expiry is valid on the PostgreSQL clock", () => {
    const recovery = enterpriseIdempotencyRecoveryFromRow(
      {
        recovery_ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
        recovery_expires_at: "2099-07-14T08:05:00.000Z",
        recovery_is_valid: true,
        recovery_purpose: "invitation_acceptance_code"
      }
    );

    expect(recovery).toEqual({
      ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      expiresAt: "2099-07-14T08:05:00.000Z",
      purpose: "invitation_acceptance_code"
    });
    expect(enterpriseIdempotencyRecoveryFromRow({})).toBeUndefined();
    expect(() => enterpriseIdempotencyRecoveryFromRow(
      {
        recovery_ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
        recovery_expires_at: "2099-07-14T08:05:00.000Z",
        recovery_is_valid: false,
        recovery_purpose: "invitation_acceptance_code"
      }
    )).toThrow("Idempotency recovery record is invalid or expired.");
    expect(() => enterpriseIdempotencyRecoveryFromRow(
      {
        recovery_ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`
      }
    )).toThrow("Idempotency recovery record is invalid or expired.");
  });

  it("accepts the bounded invitation-session recovery purpose for exactly-once acceptance", () => {
    expect(enterpriseIdempotencyRecoveryFromRow({
      recovery_ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      recovery_expires_at: "2099-07-14T08:05:00.000Z",
      recovery_is_valid: true,
      recovery_purpose: "invitation_session_token"
    })).toEqual({
      ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
      expiresAt: "2099-07-14T08:05:00.000Z",
      purpose: "invitation_session_token"
    });
  });

  it("derives completion and recovery expiry from one PostgreSQL statement clock", async () => {
    const calls: { text: string; values?: readonly unknown[] }[] = [];
    const client = {
      async query(text: string, values?: readonly unknown[]) {
        calls.push({ text, values });
        return { rows: [{ id: "idem_record_001" }] };
      }
    } as unknown as PoolClient;

    await completeEnterpriseIdempotencyKeyInTransaction(client, {
      leaseGeneration: "1",
      recordId: "idem_record_001",
      recovery: {
        ciphertext: `v1:${"a".repeat(16)}:${"b".repeat(48)}`,
        expiresInSeconds: 300,
        purpose: "invitation_acceptance_code"
      },
      responseBody: { result: { invitation: { id: "invitation_001" } }, success: true },
      responseStatus: 201,
      tenantId: "11111111-1111-1111-1111-111111111111"
    });

    expect(calls[0]?.text).toContain(
      "recovery_expires_at = statement_timestamp() + make_interval(secs => $6::int)"
    );
    expect(calls[0]?.text).toContain("completed_at = statement_timestamp()");
    expect(calls[0]?.text).not.toContain("recovery_expires_at = $6::timestamptz");
    expect(calls[0]?.text).toContain("lease_generation = $8::bigint");
    expect(calls[0]?.text).toContain("locked_until > statement_timestamp()");
    expect(calls[0]?.values?.[5]).toBe(300);
    expect(calls[0]?.values?.[7]).toBe("1");
  });

  it("rejects a completion from an expired or superseded lease generation", async () => {
    const client = {
      async query() {
        return { rows: [] };
      }
    } as unknown as PoolClient;

    await expect(completeEnterpriseIdempotencyKeyInTransaction(client, {
      leaseGeneration: "1",
      recordId: "idem_record_001",
      responseBody: { success: true },
      responseStatus: 200,
      tenantId: "11111111-1111-1111-1111-111111111111"
    })).rejects.toThrow("Idempotency key could not be completed.");
  });
});
