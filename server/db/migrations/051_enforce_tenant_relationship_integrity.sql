-- migrate:up

ALTER TABLE enterprise_organization_units
  ADD CONSTRAINT enterprise_organization_units_parent_tenant_fk
  FOREIGN KEY (tenant_id, parent_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_users
  ADD CONSTRAINT enterprise_users_organization_unit_tenant_fk
  FOREIGN KEY (tenant_id, organization_unit_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_user_roles
  ADD CONSTRAINT enterprise_user_roles_user_tenant_fk
  FOREIGN KEY (tenant_id, user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_user_roles
  ADD CONSTRAINT enterprise_user_roles_granted_by_tenant_fk
  FOREIGN KEY (tenant_id, granted_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_resource_templates
  ADD CONSTRAINT enterprise_resource_templates_owner_tenant_fk
  FOREIGN KEY (tenant_id, owner_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_resources
  ADD CONSTRAINT enterprise_resources_created_by_tenant_fk
  FOREIGN KEY (tenant_id, created_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_resources
  ADD CONSTRAINT enterprise_resources_template_tenant_fk
  FOREIGN KEY (tenant_id, template_id)
  REFERENCES enterprise_resource_templates (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_assignments
  ADD CONSTRAINT enterprise_assignments_created_by_tenant_fk
  FOREIGN KEY (tenant_id, created_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_assignments
  ADD CONSTRAINT enterprise_assignments_organization_unit_tenant_fk
  FOREIGN KEY (tenant_id, organization_unit_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_assignments
  ADD CONSTRAINT enterprise_assignments_resource_tenant_fk
  FOREIGN KEY (tenant_id, resource_id)
  REFERENCES enterprise_resources (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_student_submissions
  ADD CONSTRAINT enterprise_student_submissions_assignment_tenant_fk
  FOREIGN KEY (tenant_id, assignment_id)
  REFERENCES enterprise_assignments (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_student_submissions
  ADD CONSTRAINT enterprise_student_submissions_student_tenant_fk
  FOREIGN KEY (tenant_id, student_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_student_submissions
  ADD CONSTRAINT enterprise_student_submissions_reviewer_tenant_fk
  FOREIGN KEY (tenant_id, reviewed_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
  ADD CONSTRAINT enterprise_ai_generation_jobs_requested_by_tenant_fk
  FOREIGN KEY (tenant_id, requested_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_media_assets
  ADD CONSTRAINT enterprise_media_assets_created_by_tenant_fk
  FOREIGN KEY (tenant_id, created_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_media_assets
  ADD CONSTRAINT enterprise_media_assets_generation_job_tenant_fk
  FOREIGN KEY (tenant_id, generation_job_id)
  REFERENCES enterprise_ai_generation_jobs (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_audit_log
  ADD CONSTRAINT enterprise_audit_log_actor_tenant_fk
  FOREIGN KEY (tenant_id, actor_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_policy_decisions
  ADD CONSTRAINT enterprise_policy_decisions_actor_tenant_fk
  FOREIGN KEY (tenant_id, actor_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_classrooms
  ADD CONSTRAINT enterprise_classrooms_organization_unit_tenant_fk
  FOREIGN KEY (tenant_id, organization_unit_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_classrooms
  ADD CONSTRAINT enterprise_classrooms_teacher_tenant_fk
  FOREIGN KEY (tenant_id, teacher_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_invitations
  ADD CONSTRAINT enterprise_invitations_organization_unit_tenant_fk
  FOREIGN KEY (tenant_id, organization_unit_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_invitations
  ADD CONSTRAINT enterprise_invitations_invited_by_tenant_fk
  FOREIGN KEY (tenant_id, invited_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_invitations
  ADD CONSTRAINT enterprise_invitations_accepted_by_tenant_fk
  FOREIGN KEY (tenant_id, accepted_by_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_access_reviews
  ADD CONSTRAINT enterprise_access_reviews_reviewer_tenant_fk
  FOREIGN KEY (tenant_id, reviewer_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_operational_records
  ADD CONSTRAINT enterprise_operational_records_organization_unit_tenant_fk
  FOREIGN KEY (tenant_id, organization_unit_id)
  REFERENCES enterprise_organization_units (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
  ADD CONSTRAINT enterprise_ai_budget_ledger_generation_job_tenant_fk
  FOREIGN KEY (tenant_id, generation_job_id)
  REFERENCES enterprise_ai_generation_jobs (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
  ADD CONSTRAINT enterprise_api_idempotency_keys_actor_tenant_fk
  FOREIGN KEY (tenant_id, actor_user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_sessions
  ADD CONSTRAINT enterprise_sessions_user_tenant_fk
  FOREIGN KEY (tenant_id, user_id)
  REFERENCES enterprise_users (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
  ADD CONSTRAINT enterprise_ai_provider_credentials_rotated_from_tenant_fk
  FOREIGN KEY (tenant_id, rotated_from_credential_id)
  REFERENCES enterprise_ai_provider_credentials (tenant_id, id)
  NOT VALID;

ALTER TABLE enterprise_organization_units
  VALIDATE CONSTRAINT enterprise_organization_units_parent_tenant_fk;

ALTER TABLE enterprise_users
  VALIDATE CONSTRAINT enterprise_users_organization_unit_tenant_fk;

ALTER TABLE enterprise_user_roles
  VALIDATE CONSTRAINT enterprise_user_roles_user_tenant_fk;

ALTER TABLE enterprise_user_roles
  VALIDATE CONSTRAINT enterprise_user_roles_granted_by_tenant_fk;

ALTER TABLE enterprise_resource_templates
  VALIDATE CONSTRAINT enterprise_resource_templates_owner_tenant_fk;

ALTER TABLE enterprise_resources
  VALIDATE CONSTRAINT enterprise_resources_created_by_tenant_fk;

ALTER TABLE enterprise_resources
  VALIDATE CONSTRAINT enterprise_resources_template_tenant_fk;

ALTER TABLE enterprise_assignments
  VALIDATE CONSTRAINT enterprise_assignments_created_by_tenant_fk;

ALTER TABLE enterprise_assignments
  VALIDATE CONSTRAINT enterprise_assignments_organization_unit_tenant_fk;

ALTER TABLE enterprise_assignments
  VALIDATE CONSTRAINT enterprise_assignments_resource_tenant_fk;

ALTER TABLE enterprise_student_submissions
  VALIDATE CONSTRAINT enterprise_student_submissions_assignment_tenant_fk;

ALTER TABLE enterprise_student_submissions
  VALIDATE CONSTRAINT enterprise_student_submissions_student_tenant_fk;

ALTER TABLE enterprise_student_submissions
  VALIDATE CONSTRAINT enterprise_student_submissions_reviewer_tenant_fk;

ALTER TABLE enterprise_ai_generation_jobs
  VALIDATE CONSTRAINT enterprise_ai_generation_jobs_requested_by_tenant_fk;

ALTER TABLE enterprise_media_assets
  VALIDATE CONSTRAINT enterprise_media_assets_created_by_tenant_fk;

ALTER TABLE enterprise_media_assets
  VALIDATE CONSTRAINT enterprise_media_assets_generation_job_tenant_fk;

ALTER TABLE enterprise_audit_log
  VALIDATE CONSTRAINT enterprise_audit_log_actor_tenant_fk;

ALTER TABLE enterprise_policy_decisions
  VALIDATE CONSTRAINT enterprise_policy_decisions_actor_tenant_fk;

ALTER TABLE enterprise_classrooms
  VALIDATE CONSTRAINT enterprise_classrooms_organization_unit_tenant_fk;

ALTER TABLE enterprise_classrooms
  VALIDATE CONSTRAINT enterprise_classrooms_teacher_tenant_fk;

ALTER TABLE enterprise_invitations
  VALIDATE CONSTRAINT enterprise_invitations_organization_unit_tenant_fk;

ALTER TABLE enterprise_invitations
  VALIDATE CONSTRAINT enterprise_invitations_invited_by_tenant_fk;

ALTER TABLE enterprise_invitations
  VALIDATE CONSTRAINT enterprise_invitations_accepted_by_tenant_fk;

ALTER TABLE enterprise_access_reviews
  VALIDATE CONSTRAINT enterprise_access_reviews_reviewer_tenant_fk;

ALTER TABLE enterprise_operational_records
  VALIDATE CONSTRAINT enterprise_operational_records_organization_unit_tenant_fk;

ALTER TABLE enterprise_ai_budget_ledger
  VALIDATE CONSTRAINT enterprise_ai_budget_ledger_generation_job_tenant_fk;

ALTER TABLE enterprise_api_idempotency_keys
  VALIDATE CONSTRAINT enterprise_api_idempotency_keys_actor_tenant_fk;

ALTER TABLE enterprise_sessions
  VALIDATE CONSTRAINT enterprise_sessions_user_tenant_fk;

ALTER TABLE enterprise_ai_provider_credentials
  VALIDATE CONSTRAINT enterprise_ai_provider_credentials_rotated_from_tenant_fk;

-- migrate:down

ALTER TABLE enterprise_ai_provider_credentials
  DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_rotated_from_tenant_fk;

ALTER TABLE enterprise_sessions
  DROP CONSTRAINT IF EXISTS enterprise_sessions_user_tenant_fk;

ALTER TABLE enterprise_api_idempotency_keys
  DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_actor_tenant_fk;

ALTER TABLE enterprise_ai_budget_ledger
  DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_generation_job_tenant_fk;

ALTER TABLE enterprise_operational_records
  DROP CONSTRAINT IF EXISTS enterprise_operational_records_organization_unit_tenant_fk;

ALTER TABLE enterprise_access_reviews
  DROP CONSTRAINT IF EXISTS enterprise_access_reviews_reviewer_tenant_fk;

ALTER TABLE enterprise_invitations
  DROP CONSTRAINT IF EXISTS enterprise_invitations_accepted_by_tenant_fk;

ALTER TABLE enterprise_invitations
  DROP CONSTRAINT IF EXISTS enterprise_invitations_invited_by_tenant_fk;

ALTER TABLE enterprise_invitations
  DROP CONSTRAINT IF EXISTS enterprise_invitations_organization_unit_tenant_fk;

ALTER TABLE enterprise_classrooms
  DROP CONSTRAINT IF EXISTS enterprise_classrooms_teacher_tenant_fk;

ALTER TABLE enterprise_classrooms
  DROP CONSTRAINT IF EXISTS enterprise_classrooms_organization_unit_tenant_fk;

ALTER TABLE enterprise_policy_decisions
  DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_actor_tenant_fk;

ALTER TABLE enterprise_audit_log
  DROP CONSTRAINT IF EXISTS enterprise_audit_log_actor_tenant_fk;

ALTER TABLE enterprise_media_assets
  DROP CONSTRAINT IF EXISTS enterprise_media_assets_generation_job_tenant_fk;

ALTER TABLE enterprise_media_assets
  DROP CONSTRAINT IF EXISTS enterprise_media_assets_created_by_tenant_fk;

ALTER TABLE enterprise_ai_generation_jobs
  DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_requested_by_tenant_fk;

ALTER TABLE enterprise_student_submissions
  DROP CONSTRAINT IF EXISTS enterprise_student_submissions_reviewer_tenant_fk;

ALTER TABLE enterprise_student_submissions
  DROP CONSTRAINT IF EXISTS enterprise_student_submissions_student_tenant_fk;

ALTER TABLE enterprise_student_submissions
  DROP CONSTRAINT IF EXISTS enterprise_student_submissions_assignment_tenant_fk;

ALTER TABLE enterprise_assignments
  DROP CONSTRAINT IF EXISTS enterprise_assignments_resource_tenant_fk;

ALTER TABLE enterprise_assignments
  DROP CONSTRAINT IF EXISTS enterprise_assignments_organization_unit_tenant_fk;

ALTER TABLE enterprise_assignments
  DROP CONSTRAINT IF EXISTS enterprise_assignments_created_by_tenant_fk;

ALTER TABLE enterprise_resources
  DROP CONSTRAINT IF EXISTS enterprise_resources_template_tenant_fk;

ALTER TABLE enterprise_resources
  DROP CONSTRAINT IF EXISTS enterprise_resources_created_by_tenant_fk;

ALTER TABLE enterprise_resource_templates
  DROP CONSTRAINT IF EXISTS enterprise_resource_templates_owner_tenant_fk;

ALTER TABLE enterprise_user_roles
  DROP CONSTRAINT IF EXISTS enterprise_user_roles_granted_by_tenant_fk;

ALTER TABLE enterprise_user_roles
  DROP CONSTRAINT IF EXISTS enterprise_user_roles_user_tenant_fk;

ALTER TABLE enterprise_users
  DROP CONSTRAINT IF EXISTS enterprise_users_organization_unit_tenant_fk;

ALTER TABLE enterprise_organization_units
  DROP CONSTRAINT IF EXISTS enterprise_organization_units_parent_tenant_fk;
