-- migrate:up

DROP POLICY IF EXISTS enterprise_audit_log_tenant_isolation ON enterprise_audit_log;

CREATE POLICY enterprise_audit_log_tenant_isolation ON enterprise_audit_log
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP POLICY IF EXISTS enterprise_audit_log_tenant_isolation ON enterprise_audit_log;

CREATE POLICY enterprise_audit_log_tenant_isolation ON enterprise_audit_log
USING (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id());
