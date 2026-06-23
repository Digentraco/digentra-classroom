-- migrate:up

CREATE TABLE enterprise_rate_limit_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_key_hash TEXT NOT NULL
    CHECK (scope_key_hash ~ '^sha256:[0-9a-f]{64}$'),
  scope_key_preview TEXT NOT NULL
    CHECK (char_length(scope_key_preview) BETWEEN 1 AND 420),
  route_class TEXT NOT NULL
    CHECK (route_class IN ('enterprise-api', 'resource-generation')),
  identity_kind TEXT NOT NULL
    CHECK (identity_kind IN ('network', 'signed-session')),
  tenant_ref TEXT
    CHECK (tenant_ref IS NULL OR tenant_ref ~ '^[A-Za-z0-9_.:-]{1,160}$'),
  actor_ref TEXT
    CHECK (actor_ref IS NULL OR actor_ref ~ '^[A-Za-z0-9_.:-]{1,160}$'),
  window_start_at TIMESTAMPTZ NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL,
  limit_value INTEGER NOT NULL CHECK (limit_value > 0),
  window_ms INTEGER NOT NULL CHECK (window_ms > 0),
  request_count INTEGER NOT NULL DEFAULT 1 CHECK (request_count > 0),
  blocked_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT enterprise_rate_limit_counters_blocked_nonnegative_check
    CHECK (blocked_count >= 0),
  last_request_id TEXT
    CHECK (last_request_id IS NULL OR last_request_id ~ '^[A-Za-z0-9._:-]{1,120}$'),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_blocked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT enterprise_rate_limit_counters_window_check
    CHECK (reset_at > window_start_at),
  CONSTRAINT enterprise_rate_limit_counters_seen_check
    CHECK (last_seen_at >= first_seen_at),
  CONSTRAINT enterprise_rate_limit_counters_blocked_count_check
    CHECK (blocked_count <= request_count),
  CONSTRAINT enterprise_rate_limit_counters_signed_identity_check
    CHECK (
      identity_kind <> 'signed-session'
      OR (actor_ref IS NOT NULL AND scope_key_preview LIKE 'tenant:%:actor:%:route:%')
    ),
  CONSTRAINT enterprise_rate_limit_counters_network_identity_check
    CHECK (
      identity_kind <> 'network'
      OR (tenant_ref IS NULL AND actor_ref IS NULL AND scope_key_preview LIKE 'network:%:route:%')
    )
);

CREATE UNIQUE INDEX enterprise_rate_limit_counters_scope_window_unique
ON enterprise_rate_limit_counters (scope_key_hash, window_start_at);

CREATE INDEX enterprise_rate_limit_counters_reset_idx
ON enterprise_rate_limit_counters (reset_at);

CREATE INDEX enterprise_rate_limit_counters_route_reset_idx
ON enterprise_rate_limit_counters (route_class, reset_at DESC);

CREATE INDEX enterprise_rate_limit_counters_actor_window_idx
ON enterprise_rate_limit_counters (tenant_ref, actor_ref, route_class, window_start_at DESC)
WHERE identity_kind = 'signed-session';

CREATE TRIGGER enterprise_rate_limit_counters_set_updated_at
BEFORE UPDATE ON enterprise_rate_limit_counters
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

-- migrate:down

DROP TABLE IF EXISTS enterprise_rate_limit_counters;
