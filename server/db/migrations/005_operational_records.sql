-- migrate:up

CREATE TABLE enterprise_operational_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  external_key TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN (
    'accessibility_artifact',
    'admin_notification',
    'analytics_snapshot',
    'approval_request',
    'compliance_policy',
    'continuity_backup',
    'curriculum_standard',
    'customer_success_plan',
    'data_export',
    'data_retention_run',
    'data_subject_request',
    'enterprise_incident',
    'idp_directory_event',
    'idp_directory_sync_job',
    'idp_directory_sync_run',
    'implementation_checklist_item',
    'implementation_summary',
    'launch_readiness',
    'launch_sla_digest',
    'launch_work_order',
    'legal_document',
    'lms_sync_run',
    'plan_limit_event',
    'plan_usage_snapshot',
    'policy_violation',
    'report_export',
    'restore_drill',
    'review_task',
    'roster_import_issue',
    'roster_import_run',
    'roster_sync_job',
    'roster_sync_run',
    'service_health_check',
    'sso_claim_mapping',
    'support_case',
    'tenant_health'
  )),
  status TEXT,
  title TEXT,
  severity TEXT,
  organization_unit_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  related_entity_type TEXT,
  related_entity_id TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  due_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  occurred_at TIMESTAMPTZ,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_operational_records_external_key_unique
ON enterprise_operational_records (tenant_id, record_type, external_key)
WHERE deleted_at IS NULL;

CREATE INDEX enterprise_operational_records_type_status_idx
ON enterprise_operational_records (tenant_id, record_type, status, updated_at DESC);

CREATE INDEX enterprise_operational_records_due_idx
ON enterprise_operational_records (tenant_id, record_type, due_at)
WHERE due_at IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER enterprise_operational_records_set_updated_at
BEFORE UPDATE ON enterprise_operational_records
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

ALTER TABLE enterprise_operational_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_operational_records_tenant_isolation ON enterprise_operational_records
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP TABLE IF EXISTS enterprise_operational_records;
