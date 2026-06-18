-- migrate:up

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_record_type_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_record_type_check
CHECK (record_type IN (
  'accessibility_artifact',
  'admin_notification',
  'ai_evaluation_regression_evidence',
  'ai_provider_failover_evidence',
  'ai_provider_observability_evidence',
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
  'session_policy_exception_approval',
  'sso_claim_mapping',
  'support_case',
  'tenant_health'
));

-- migrate:down

DELETE FROM enterprise_operational_records
WHERE record_type = 'session_policy_exception_approval';

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_record_type_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_record_type_check
CHECK (record_type IN (
  'accessibility_artifact',
  'admin_notification',
  'ai_evaluation_regression_evidence',
  'ai_provider_failover_evidence',
  'ai_provider_observability_evidence',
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
));
