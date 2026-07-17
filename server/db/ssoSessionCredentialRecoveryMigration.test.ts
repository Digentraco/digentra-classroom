import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = path.join(
  process.cwd(),
  "server/db/migrations/122_sso_session_credential_recovery.sql"
);

function migrationSource(): string {
  return fs.readFileSync(migrationPath, "utf8");
}

describe("SSO session credential recovery migration", () => {
  it("extends the validated recovery constraint without editing migration history", () => {
    const source = migrationSource();

    expect(source).toContain("-- migrate:up");
    expect(source).toContain("enterprise_api_idempotency_keys_recovery_custody_check_v2");
    expect(source).toContain("NOT VALID");
    expect(source).toContain(
      "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2"
    );
    expect(source).toContain(
      "DROP CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check"
    );
    expect(source).toContain(
      "RENAME CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2 TO enterprise_api_idempotency_keys_recovery_custody_check"
    );
  });

  it("binds encrypted SSO recovery to the exact internal operation and safe response", () => {
    const source = migrationSource();

    expect(source).toContain("operation_key = 'enterprise.sso.sessions.create'");
    expect(source).toContain("request_path = '/api/enterprise/auth/sso-session'");
    expect(source).toContain("response_status = 201");
    expect(source).toContain("recovery_purpose = 'sso_session_token'");
    expect(source).toContain("actor_user_id IS NOT NULL");
    expect(source).toContain("'sessionId', response_body #> '{result,sessionId}'");
    expect(source).toContain("'userId', response_body #> '{result,userId}'");
    expect(source).toContain(
      "idempotency_key = 'sso-session:' || (response_body #>> '{result,sessionId}')"
    );
    expect(source).toContain("request_hash ~ '^[a-f0-9]{64}$'");
  });

  it("keeps ciphertext short-lived and rejects any raw bearer field in the safe response", () => {
    const source = migrationSource();
    const up = source.split("-- migrate:down")[0] ?? "";

    expect(up).toContain(
      "recovery_expires_at <= completed_at + interval '5 minutes'"
    );
    expect(up).not.toMatch(/sessionToken|raw[_ ]?token|bearer/i);
    expect(up).toContain(
      "response_body = jsonb_build_object(\n          'result', jsonb_build_object("
    );
  });

  it("restores the invitation-only contract on a local down migration", () => {
    const down = migrationSource().split("-- migrate:down")[1] ?? "";

    expect(down).toContain("invitation_acceptance_code");
    expect(down).toContain("invitation_session_token");
    expect(down).not.toContain("sso_session_token");
    expect(down).toContain(
      "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_invitation_only"
    );
  });
});
