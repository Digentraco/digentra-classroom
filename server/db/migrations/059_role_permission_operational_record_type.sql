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
  'role_permission',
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

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_role_permission_payload_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_role_permission_payload_check
CHECK (
  record_type <> 'role_permission'
  OR (
    payload ? 'role'
    AND external_key = payload->>'role'
    AND payload->>'role' IN (
      'owner',
      'school_admin',
      'curriculum_lead',
      'teacher',
      'student',
      'reviewer'
    )
    AND payload ? 'label'
    AND btrim(payload->>'label') <> ''
    AND payload ? 'description'
    AND btrim(payload->>'description') <> ''
    AND (
      NOT (payload ? 'locked')
      OR jsonb_typeof(payload->'locked') = 'boolean'
    )
    AND (
      payload->>'role' <> 'owner'
      OR payload->'locked' = 'true'::jsonb
    )
    AND payload ? 'permissions'
    AND jsonb_typeof(payload->'permissions') = 'array'
    AND jsonb_array_length(payload->'permissions') > 0
    AND payload->'permissions' <@ '[
      "enterprise.read",
      "workspace.manage",
      "resource.generate",
      "resource.export_pdf",
      "assignment.create",
      "assignment.lms_sync",
      "assignment.review",
      "approval.submit",
      "approval.review",
      "template.publish",
      "curriculum.manage",
      "roster.manage",
      "analytics.read",
      "security.manage",
      "audit.read",
      "data.manage",
      "billing.manage",
      "reports.export",
      "implementation.manage",
      "branding.manage",
      "student.access"
    ]'::jsonb
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_role_permission_payload_check;

-- migrate:down

DELETE FROM enterprise_operational_records
WHERE record_type = 'role_permission';

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_role_permission_payload_check;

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
