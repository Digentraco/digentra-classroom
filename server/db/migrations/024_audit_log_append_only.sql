-- migrate:up

CREATE OR REPLACE FUNCTION digentra_prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'enterprise_audit_log is append-only; deletes are not allowed';
  END IF;

  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
    RAISE EXCEPTION 'enterprise_audit_log is append-only; updates are not allowed';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS enterprise_audit_log_append_only ON enterprise_audit_log;

CREATE TRIGGER enterprise_audit_log_append_only
BEFORE UPDATE OR DELETE ON enterprise_audit_log
FOR EACH ROW EXECUTE FUNCTION digentra_prevent_audit_log_mutation();

-- migrate:down

DROP TRIGGER IF EXISTS enterprise_audit_log_append_only ON enterprise_audit_log;

DROP FUNCTION IF EXISTS digentra_prevent_audit_log_mutation();
