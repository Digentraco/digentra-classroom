-- migrate:up

CREATE TABLE enterprise_classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  organization_unit_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  teacher_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  external_key TEXT,
  name TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  student_count INTEGER NOT NULL DEFAULT 0 CHECK (student_count >= 0),
  subject_focus JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_classrooms_external_key_unique
ON enterprise_classrooms (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX enterprise_classrooms_tenant_teacher_idx
ON enterprise_classrooms (tenant_id, teacher_user_id, status);

CREATE TRIGGER enterprise_classrooms_set_updated_at
BEFORE UPDATE ON enterprise_classrooms
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  organization_unit_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  invited_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  accepted_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  external_key TEXT,
  email CITEXT NOT NULL,
  name TEXT,
  roles JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  token_preview TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_invitations_external_key_unique
ON enterprise_invitations (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX enterprise_invitations_tenant_status_idx
ON enterprise_invitations (tenant_id, status, expires_at);

CREATE TRIGGER enterprise_invitations_set_updated_at
BEFORE UPDATE ON enterprise_invitations
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_access_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  reviewer_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  external_key TEXT,
  status TEXT NOT NULL CHECK (status IN ('open', 'completed')),
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  reviewer_name TEXT NOT NULL,
  reviewer_roles JSONB NOT NULL DEFAULT '[]'::JSONB,
  total_staff_accounts INTEGER NOT NULL DEFAULT 0 CHECK (total_staff_accounts >= 0),
  total_student_accounts INTEGER NOT NULL DEFAULT 0 CHECK (total_student_accounts >= 0),
  active_sessions INTEGER NOT NULL DEFAULT 0 CHECK (active_sessions >= 0),
  privileged_accounts INTEGER NOT NULL DEFAULT 0 CHECK (privileged_accounts >= 0),
  deprovisioned_accounts INTEGER NOT NULL DEFAULT 0 CHECK (deprovisioned_accounts >= 0),
  findings JSONB NOT NULL DEFAULT '[]'::JSONB,
  resolved_finding_count INTEGER,
  completion_note TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_access_reviews_external_key_unique
ON enterprise_access_reviews (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX enterprise_access_reviews_tenant_status_idx
ON enterprise_access_reviews (tenant_id, status, period_end DESC);

CREATE TRIGGER enterprise_access_reviews_set_updated_at
BEFORE UPDATE ON enterprise_access_reviews
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

ALTER TABLE enterprise_classrooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_classrooms_tenant_isolation ON enterprise_classrooms
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_invitations_tenant_isolation ON enterprise_invitations
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_access_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_access_reviews_tenant_isolation ON enterprise_access_reviews
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP TABLE IF EXISTS enterprise_access_reviews;
DROP TABLE IF EXISTS enterprise_invitations;
DROP TABLE IF EXISTS enterprise_classrooms;
