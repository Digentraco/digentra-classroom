# Enterprise Deployment

Digentra Classroom targets an enterprise Cloudflare front door while keeping
PostgreSQL as the authoritative system of record.

## Recommended Topology

- Cloudflare owns DNS, TLS, WAF, CDN, bot/rate protection, and edge routing.
- `cloudflare/edge-router.ts` is the Cloudflare Worker front door. It enforces
  the host allowlist, HTTPS origins, enterprise tenant headers, CORS, request
  tracing, and security headers before proxying to the web or API origin.
- `wrangler.jsonc` is the deploy contract for that edge router. It contains only
  non-secret routing/configuration values.
- `cloudflare/enterprise-security-policy.json` is the machine-readable
  Cloudflare WAF, API Shield, bot protection, and edge rate-limit contract. The
  Cloudflare security policy id in this file must match `EDGE_SECURITY_POLICY_ID`
  in production Worker vars and the `X-Digentra-Edge-Security-Policy` response
  provenance header.
- `docs/enterprise-cloudflare-production.md` is the production hardening runbook
  for WAF policy, rate limits, Worker preview smoke, Hyperdrive decisioning, and
  deployment provenance.
- The web/mobile web bundle can be served behind Cloudflare with
  `EXPO_PUBLIC_API_BASE_URL` pointing at the API origin.
- Native iOS and Android releases are governed by
  `docs/enterprise-mobile-release.md`, `app.json`, and `eas.json`.
- The production API runtime is the Cloudflare API Worker at
  `cloudflare/api-worker.ts` using Hono. Express/Node is now a legacy local
  harness only; do not treat it as a production origin.
- Express is not the production API runtime for Workers. Do not wrap the whole
  Express app in an edge adapter as the migration strategy; move endpoints into
  Worker-native Hono handlers, keep Express only for legacy/local regression
  tests while extracting domain modules, and delete it after parity and live
  evidence are complete. While that harness exists, `npm run
  smoke:enterprise-route-matrix` must stay green; it exercises the generated
  141-route Express contract over HTTP in anonymous and spoofed-header/no-session
  scenarios so the local legacy surface cannot silently reopen.
- `npm run smoke:enterprise-route-validation-matrix` must also stay green while
  the legacy harness exists. It exercises every generated mutating route under a
  signed session with polluted invalid bodies and invalid route params, proving
  route-level validation fails closed before repository/database work.
- `npm run verify:enterprise-route-side-effect-policy` must stay green in local
  readiness and must pass with `ENTERPRISE_ROUTE_SIDE_EFFECT_POLICY_STRICT=true`
  for protected release. The non-strict run verifies that all 97 generated
  mutating routes have an explicit idempotency/outbox classification; strict
  mode blocks launch while any external side-effect route remains
  `required_before_production`.
- `npm run test:e2e:enterprise-worker-runtime` is the first browser gate that
  starts Expo web against the Cloudflare API Worker HTTP harness instead of
  `legacy:api:once`. It must remain green before treating a frontend route as
  Worker-compatible: the covered enterprise surfaces have to render
  fail-closed recovery UI, expose the retry action accessibly, and observe
  Worker tenant routes as `503` until live Hyperdrive/session evidence allows
  successful tenant-data route parity.
- `wrangler.api.jsonc` is the API Worker deploy contract. Production uses
  Cloudflare Hyperdrive binding `HYPERDRIVE`, `nodejs_compat`, and
  `compatibility_date=2026-06-25`; Worker code reads database connectivity from
  `env.HYPERDRIVE.connectionString` only.
- Raw `DATABASE_URL`, migration URLs, backup encryption keys, provider keys, and
  session secrets are forbidden in Worker vars. Keep them in provider secret
  managers, managed database credentials, or runtime-specific secret stores,
  never in the API Worker environment.
- The API Worker may carry the non-secret
  `ENTERPRISE_SESSION_TOKEN_AUDIENCE=digentra-classroom-api`, but must not carry
  `ENTERPRISE_SESSION_TOKEN_SECRET`. Tenant-scoped Worker routes authenticate by
  hashing the presented session proof and requiring an active matching
  `enterprise_sessions.token_hash` row under PostgreSQL RLS, then checking DB
  roles and role-permission operational records.
- Hyperdrive query caching is disabled for tenant-scoped API traffic. Tenant
  independent static/catalog data may use a separate caching config only after
  cache isolation is proven by tests.
- `/api/enterprise/ai/budget`, `/api/enterprise/ai/model-configs`,
  `/api/enterprise/ai/provider-observability`,
  `/api/enterprise/ai/provider-credentials`,
  `/api/enterprise/ai/evaluation-regressions`,
  `/api/enterprise/ai/policy-decisions`,
  `/api/enterprise/ai/jobs`,
  `/api/enterprise/ai/jobs/:id`,
  `/api/enterprise/ai/media-assets`,
  `/api/enterprise/ai/media-assets/:id/access`,
  `POST /api/enterprise/ai/media-assets/:id/quarantine`,
  `DELETE /api/enterprise/ai/media-assets/:id`,
  `/api/enterprise/ai/outbox-events`,
  `/api/enterprise/audit-log`,
  `/api/enterprise/audit-log/integrity`,
  `/api/enterprise/analytics`,
  `/api/enterprise/resources/generated`,
  `/api/enterprise/reports/usage`,
  `/api/enterprise/ai/operations-evidence`,
  `/api/enterprise/ai-safety/evaluations`,
  `/api/enterprise/lms-sync-queue`, `/api/enterprise/incidents`,
  `/api/enterprise/launch-work-orders`, `/api/enterprise/review-tasks`,
  `/api/enterprise/service-health`, `/api/enterprise/continuity`,
  `/api/enterprise/support-sla`, `/api/enterprise/accessibility`, and
  `/api/enterprise/legal-privacy`, and
  `/api/enterprise/procurement-readiness` are the first database-backed
  read-model migration slices in the API Worker. They remain production-disabled by default
  until live edge/session-authority evidence is captured, but tests prove the
  Hyperdrive client path, tenant UUID derivation, PostgreSQL
  `set_config('app.tenant_id', ...)` RLS context, `enterprise_sessions`
  token-hash authority, required permission checks including `enterprise.read`,
  `assignment.lms_sync`, `analytics.read`, `implementation.manage`, and
  `security.manage`, plus `audit.read` for audit-log reads/integrity and
  `approval.review` for AI safety evaluation and
  review-task queues,
  AI budget ledger/model-config cost-policy reads, AI model-config
  tenant/global row reads with provider/modality/status/timestamp/policy-object
  validation, AI provider observability reads over recent
  `enterprise_ai_generation_jobs` plus model config policy rows with SLA/cost
  anomaly scoring, AI provider credential reads over
  `enterprise_ai_provider_credentials` with tenant/status/type/modality,
  disabled-state, rotation metadata validation, and safe `secretRef` previews
  that never select or serialize `secret_hash`, raw `secret_ref`, or unapproved
  metadata, AI evaluation regression reads over
  `enterprise_ai_generation_jobs` rows tagged with
  `metadata ? 'aiSafetyEvaluationId'` plus Worker-built launch-blocking
  regression cases under `security.manage`, AI policy decision reads over
  `enterprise_policy_decisions` with `resource.generate` filtering,
  effect/allowed/requires-approval/entity/reason validation, and
  `security.manage`, AI job list/detail reads over `enterprise_ai_generation_jobs`
  with `resource.generate`, invalid limit and invalid path-parameter rejection
  before PostgreSQL, detail lookups by `jobs.id::text = $2`, safe `not_found`
  responses, tenant/provider/model/status/modality/timestamp/cost/latency
  validation, and secret-free input/output/metadata or cross-tenant rollback,
  AI job submission writes through `POST /api/enterprise/ai/jobs` with
  `ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL=false` by default, strict payload
  and binary/data-url prompt rejection before mutation, required
  `Idempotency-Key`, PostgreSQL session authority plus `resource.generate`,
  approved model policy and active provider credential checks, current-month
  budget reservation, queued `enterprise_ai_generation_jobs` insert, credential
  last-used update, `ai.generation.queued` outbox insert, completed
  `enterprise_api_idempotency_keys` replay response, duplicate-key replay
  without a second job, and rollback on SQL/model/budget/outbox failure,
  AI outbox claim writes through `POST /api/enterprise/ai/outbox-events/claim`
  with `ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL=false` by default, strict
  claim JSON rejection before mutation, PostgreSQL session authority plus
  `security.manage`, `FOR UPDATE SKIP LOCKED` claiming of due `pending` or stale
  `processing` AI outbox rows, attempt increment, `last_error` clearing,
  `last_attempted_at` stamping, tenant-data cache fail-closed behavior, and SQL
  rollback on claim failure,
  AI outbox dispatch-result writes through
  `POST /api/enterprise/ai/outbox-events/:id/dispatch-result` with
  `ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL=false` by default,
  invalid path/body and secret-shaped error rejection before mutation,
  PostgreSQL session authority plus `security.manage`, tenant-owned
  `processing`-only AI outbox transition to `sent`, retrying `pending`, or
  terminal `failed`, bounded `last_error` handling, retry `available_at`
  movement, terminal `processed_at` stamping, tenant-data cache fail-closed
  behavior, and SQL rollback on dispatch-result failure,
  Cloudflare Queue AI outbox dispatch consumption through
  `AI_OUTBOX_DISPATCH_QUEUE` with
  `ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER=false` and
  `ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION=false` by default, strict
  queue-name and message-shape validation, poison-message ack without
  PostgreSQL, provider-not-configured retry state written through the
  processing-only AI outbox transition, bounded retry delay, and SQL rollback
  followed by Queue retry on database failure,
  AI media asset reads over `enterprise_media_assets` with `resource.generate`,
  invalid limit rejection before PostgreSQL, tenant/storage-provider/status/
  checksum/timestamp/lifecycle validation, secret-free metadata validation,
  cross-tenant rollback, and tenant-data cache fail-closed behavior, AI media
  asset signed-access reads over `enterprise_media_assets` by
  `assets.id::text = $2`, invalid path and `expiresInSeconds` rejection before
  PostgreSQL, available-status enforcement, storage signing fail-closed behavior,
  Worker Web Crypto SigV4 URL generation for configured R2/S3 storage, and
  storage secret absence from checked-in Wrangler vars, AI media asset
  lifecycle writes over `enterprise_media_assets` with `security.manage`,
  invalid path/body rejection before PostgreSQL, current-state reads before
  mutation, deleted-asset quarantine conflict handling, idempotent delete
  behavior, same-transaction asset update plus `enterprise_outbox_events`
  insert for `ai.media_asset.quarantined` or `ai.media_asset.deleted`, and SQL
  rollback on update/outbox failure,
  AI outbox event reads over `enterprise_outbox_events`
  with status/attempt/timestamp/payload validation, invalid status-filter
  rejection before PostgreSQL, secret-shaped payload-key rollback, and
  `security.manage`, audit-log integrity reads over `enterprise_audit_log`
  with Worker-side hash-chain recomputation, invalid-chain reporting as
  `valid=false`, SQL rollback, and `audit.read`, AI safety
  `enterprise_ai_generation_jobs` reads using `metadata ? 'aiSafetyEvaluationId'`,
  incident `enterprise_incident` operational-record parsing with tenant/payload
  validation, launch work-order `launch_work_order` operational-record parsing
  with PostgreSQL-derived district/school visibility, launch policy reads from
  tenant settings, tenant/org/status/priority/category/SLA validation, and cache
  fail-closed behavior, review-task `review_task` operational-record parsing with
  tenant/type/status/priority/assigned-role/timestamp/SLA validation, analytics
  and AI operations evidence `payload_sha256` verification, usage-report reads
  over digest-verified `analytics_snapshot`, `plan_usage_snapshot`,
  `plan_limit_event`, `policy_violation`, and period-bounded
  `enterprise_audit_log` activity with invalid-period rejection before
  PostgreSQL and transaction rollback on SQL/digest failure, generated-resource
  reads over `enterprise_resources` filtered to runtime generation source with
  invalid-limit no-DB rejection, tenant/resource/timestamp authority validation,
  cross-tenant rollback, and `resource.generate`, procurement
  readiness reads over tenant settings, identity/session/access-review counts,
  bounded operational records, organization-unit launch scope, tenant launch
  policy, launch work orders, and `enterprise_audit_log` hash-chain
  recomputation, transaction
  commit/rollback behavior, malformed payload rollback behavior, and
  `Cache-Control: no-store`.
- PostgreSQL remains the primary data plane for tenants, audit trails, AI jobs,
  media metadata, assignments, governance, and operational records.
- Production app/Cloudflare environments must run with
  `ENTERPRISE_STATE_BACKEND=postgres`; runtime startup fails closed instead of
  serving enterprise traffic from the local file backend.
- Production app/Cloudflare environments must also set
  `REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS=true` and `RATE_LIMIT_STORE=postgres`.
  Origin API rate limiting uses distributed PostgreSQL rate-limit counters in
  `enterprise_rate_limit_counters` for tenant+actor+route quotas across API
  instances. The in-memory limiter is local/dev defense in depth only;
  Cloudflare WAF and edge rate-limit rules remain the required first traffic
  shaping layer.
- In production/PostgreSQL mode, the local file-backed state may be read only
  when an existing file is being used for an explicit seed/import bridge. Missing
  or corrupt local state must fail closed instead of bootstrapping fresh JSON or
  restoring backup JSON automatically; recovery goes through PostgreSQL
  authority, the reviewed import pipeline, or a reviewed restore workflow.
- Do not move tenant state to D1/KV/R2 as a shortcut. Use Cloudflare storage only
  for edge/cache/object concerns after the Postgres source-of-truth path is
  preserved.
- Google Gemini, OpenAI, and fal.ai credentials stay server-side. No secret
  belongs in an `EXPO_PUBLIC_` variable or bundled frontend asset.
- No secret belongs in an edge, Worker, Wrangler, or deployment evidence file;
  keep database URLs, provider keys, private keys, API tokens, and session
  material in secret managers only.
- AI provider credential rotation must go through the secured
  `/api/enterprise/ai/provider-credentials` path with `rotateFromCredentialId`.
  The old credential is disabled in the same transaction and the new credential
  records rotation lineage for audit and rollback review.
  Migrations `029_validate_ai_provider_credential_integrity.sql`,
  `030_harden_ai_provider_credential_hash_integrity.sql`, and
  `097_ai_provider_credential_metadata_secret_constraint_name.sql` validate provider
  credential secret references, encrypted-secret hash metadata, disabled
  credential timestamps, rotation lineage, JSON payload shape, and
  `enterprise_ai_provider_credentials_metadata_no_secrets`; the
  `ai-provider-credential-integrity-postgres` live gate proves malformed
  provider credential rows are rejected inside PostgreSQL before release.
- AI model configs must preserve non-empty provider/model/display identity,
  object-shaped capabilities/safety/cost policy JSON, explicit approved-model
  safety and monthly budget evidence, bounded storage-compatible cost policy
  values, and no nested secret material in persisted model policy. Migration
  `038_validate_ai_model_config_integrity.sql` validates
  `enterprise_ai_model_configs_identity_present_check`,
  `enterprise_ai_model_configs_policy_json_shape_check`,
  `enterprise_ai_model_configs_approved_policy_evidence_check`,
  `enterprise_ai_model_configs_cost_policy_numeric_check`, and
  `enterprise_ai_model_configs_secret_boundary_check`; migration
  `092_validate_ai_model_cost_policy_storage.sql` extends the same cost policy
  check so `estimatedCostCents`, `costCentsPerRun`, `monthlyBudgetCents`, and
  `tenantMonthlyBudgetCents` must fit `NUMERIC(12,4)` cents storage before
  runtime budget reservation can proceed. Migration
  `102_ai_model_config_json_secret_boundary.sql` upgrades model policy secret
  enforcement to recursive `digentra_jsonb_has_sensitive_key(capabilities)`,
  `digentra_jsonb_has_sensitive_key(safety_policy)`, and
  `digentra_jsonb_has_sensitive_key(cost_policy)` checks before runtime routing
  can consume Gemini, OpenAI image, or fal.ai media model config. The
  `ai-model-config-integrity-postgres` live gate proves malformed model config
  rows are rejected inside PostgreSQL before release.
- AI budget accounting must persist only valid reservation, commitment, and
  release rows. Migration `031_validate_ai_budget_ledger_integrity.sql`
  validates budget period order, provider/model identity, metadata shape, and
  released zero-amount accounting; the `ai-budget-ledger-integrity-postgres`
  live gate proves malformed ledger rows are rejected before promotion.
- AI generation job ledgers must keep valid provider/model identity, JSON
  input/output/metadata shape, nonnegative cost/latency, and terminal
  completion timestamps. Migration `032_validate_ai_generation_job_integrity.sql`
  and the `ai-generation-job-integrity-postgres` live gate prove malformed job
  rows are rejected before promotion.
- AI media asset ledgers must keep valid storage identity, canonical SHA-256
  checksums, JSON metadata shape, nonnegative byte sizes, and deleted timestamp
  semantics. Migration `033_backfill_media_asset_checksum_integrity.sql`
  canonicalizes legacy checksum strings, while
  `034_validate_media_asset_integrity.sql` and the
  `media-asset-integrity-postgres` live gate prove malformed media asset rows are
  rejected before promotion.
- AI webhook event ledgers must keep tenant-scoped provider identity, object
  headers and payloads, terminal processing timestamps, and failed-event error
  evidence. Migration `035_validate_webhook_event_integrity.sql` validates
  `enterprise_webhook_events_identity_present_check`,
  `enterprise_webhook_events_json_shape_check`,
  `enterprise_webhook_events_status_timestamp_check`, and
  `enterprise_webhook_events_failed_error_check`. Migration
  `098_webhook_event_json_secret_boundary.sql` validates
  `enterprise_webhook_events_secret_boundary_check`, so webhook replay headers
  and payloads cannot persist nested credential, token, API key, authorization,
  webhook secret, private-key, cookie, or nonempty raw-claims keys; the
  `webhook-event-integrity-postgres` live gate proves malformed webhook replay
  ledger rows are rejected before promotion.
- Policy decision ledgers must keep non-empty action and external audit identity,
  non-empty reason evidence, object context, and consistent effect/severity and
  allow/approval context semantics. Migration
  `036_validate_policy_decision_integrity.sql` validates
  `enterprise_policy_decisions_identity_present_check`,
  `enterprise_policy_decisions_json_evidence_check`, and
  `enterprise_policy_decisions_effect_context_check`. Migration
  `100_policy_decision_json_secret_boundary.sql` validates
  `enterprise_policy_decisions_secret_boundary_check`, so policy decision
  reasons and context cannot persist nested credential, token, API key, private
  key, cookie, or nonempty raw-claims keys; the `policy-decision-integrity-postgres`
  live gate proves malformed authorization decision rows are rejected before
  promotion.
- Integration ledgers must keep non-empty external and provider identity, object
  config, config/status consistency, connected integration evidence, and no
  nested secret material in persisted config. Migration
  `037_validate_integration_integrity.sql` validates
  `enterprise_integrations_identity_present_check`,
  `enterprise_integrations_config_status_check`,
  `enterprise_integrations_connected_config_check`, and
  the original top-level `enterprise_integrations_secret_boundary_check`.
  Migration `101_integrations_json_secret_boundary.sql` upgrades
  `enterprise_integrations_secret_boundary_check` to recursive
  `digentra_jsonb_has_sensitive_key(config)` enforcement, so integration config
  cannot persist nested credential, token, API key, webhook secret, private-key,
  cookie, or nonempty raw-claims keys. Migration
  `087_import_snapshot_orphan_lifecycle.sql` adds integration lifecycle
  `deleted_at` timestamp validation, while
  `089_import_snapshot_integration_active_index.sql` adds the active integration
  read index; the
  `integration-integrity-postgres` live gate proves malformed integration rows
  are rejected before promotion.
- Session lifecycle ledgers must keep non-empty device identity, object
  metadata, monotonic created/last-seen/expiry timestamps, revoked timestamp
  semantics, and session policy exception review evidence in operational
  records. Migration `039_validate_session_lifecycle_integrity.sql` validates
  `enterprise_sessions_identity_present_check`,
  `enterprise_sessions_time_order_check`,
  `enterprise_sessions_status_timestamp_check`, and
  `enterprise_session_policy_exception_payload_check`. Migration
`058_enterprise_session_token_hash_authority.sql` adds
`enterprise_sessions_token_hash_format_check` and
`enterprise_sessions_active_token_hash_idx`, so production auth validates
request bearer tokens against PostgreSQL session token hashes without storing
raw tokens. Runtime session creation must pass the hash of the exact issued
bearer token into the PostgreSQL identity mirror; import/mirror paths must
preserve existing hashes and must not regenerate hashes from deterministic
session fields. Migration `084_enterprise_sessions_external_key_authority.sql`
adds `enterprise_sessions_external_key_present_check` and
`enterprise_sessions_external_key_unique`, so session read models use a
structured PostgreSQL external key instead of JSON metadata for public session
identity. Migration `103_operational_lifecycle_payload_secret_boundary.sql`
upgrades `enterprise_session_policy_exception_payload_check` to recursive
`digentra_jsonb_has_sensitive_key(payload)` enforcement for nested session
policy exception evidence; the
`session-lifecycle-integrity-postgres` live gate proves malformed session and
policy exception rows are rejected before promotion.
- Identity and access lifecycle ledgers must keep role grants from self-grant
  ambiguity, invitation roles/status evidence consistent, and access review
  completion evidence bounded by findings. Migration
  `040_validate_identity_access_lifecycle_integrity.sql` validates
  `enterprise_user_roles_grant_actor_check`,
  `enterprise_invitations_identity_payload_check`,
  `enterprise_invitations_status_timestamp_check`, and
  `enterprise_access_reviews_review_evidence_check`; the
  `identity-access-lifecycle-integrity-postgres` live gate proves malformed
  role grant, invitation, and access review rows are rejected before promotion;
  `legacy-invitation-credential-cutover-postgres` additionally replays the
  forward-only repair across two tenant fixtures and requires FORCE RLS to be
  restored before promotion.
- Roster/classroom lifecycle ledgers must keep classroom identity fields
  non-empty, JSON shapes bounded, lifecycle timestamps monotonic, and roster
  import/sync operational records aligned to payload identity/status evidence
  without persisted secrets. Migration
  `041_validate_roster_classroom_lifecycle_integrity.sql` validates
  `enterprise_classrooms_identity_payload_check`,
  `enterprise_classrooms_lifecycle_timestamp_check`, and
  `enterprise_operational_records_roster_lifecycle_payload_check`. Migration
  `103_operational_lifecycle_payload_secret_boundary.sql` upgrades the roster
  lifecycle payload constraint to recursive
  `digentra_jsonb_has_sensitive_key(payload)` enforcement; the
  `roster-classroom-lifecycle-integrity-postgres` live gate proves malformed
  classroom, roster import, roster sync, and roster issue rows are rejected
  before promotion.
- Learning delivery lifecycle ledgers must keep template/resource payloads
  shaped, generated resource identity aligned to content, assignment delivery
  evidence present, and student submission review evidence timestamped and
  scored consistently. Migration
  `042_validate_learning_delivery_lifecycle_integrity.sql` validates
  `enterprise_resource_templates_learning_payload_check`,
  `enterprise_resources_learning_payload_check`,
  `enterprise_assignments_delivery_lifecycle_check`, and
  `enterprise_student_submissions_review_lifecycle_check`; the
  `learning-delivery-lifecycle-integrity-postgres` live gate proves malformed
  template, resource, assignment, and submission rows are rejected before
  promotion. Migration `093_learning_json_secret_boundary.sql` also validates
  `enterprise_resource_templates_secret_boundary_check`,
  `enterprise_resources_secret_boundary_check`,
  `enterprise_assignments_secret_boundary_check`, and
  `enterprise_student_submissions_secret_boundary_check`, so generated/imported
  learning JSON cannot persist nested credential, token, API key, webhook
  secret, or nonempty raw-claims payloads even if an upstream API sanitizer
  misses them.
- Full-snapshot import and PostgreSQL mirror reconciliation soft-delete
  snapshot-missing current-state learning/integration rows instead of leaving
  stale active read-model rows behind. Audit logs, AI job ledgers, and policy
  decision ledgers remain append-only/history-preserving evidence streams.
- Composite PostgreSQL projections must pass the active `PoolClient` explicitly
  into nested identity, governance, learning, operational, and import helpers.
  Do not rely on ambient transaction context for rollback semantics.
- Core foundation records must keep tenant, organization unit, user, audit, and
  AI provider registry evidence non-empty, JSON-shaped, timestamp-monotonic, and
  audit-hash/provider-key safe without invalidating legacy audit chain genesis
  markers. Migration `043_validate_core_foundation_integrity.sql` validates
  `enterprise_tenants_foundation_identity_check`,
  `enterprise_organization_units_foundation_identity_check`,
  `enterprise_users_foundation_identity_check`,
  `enterprise_audit_log_foundation_evidence_check`, and
  `enterprise_ai_providers_foundation_registry_check`; the
  `core-foundation-integrity-postgres` live gate proves malformed tenant,
  organization unit, user, audit, and AI provider rows are rejected before
  promotion.
- Tenant-scoped relationships must not cross tenant boundaries even when a row
  carries a valid referenced UUID. Migrations `044` through `050` create
  one concurrent `(tenant_id, id)` reference index each, and migration
  `051_enforce_tenant_relationship_integrity.sql` validates composite foreign
  keys such as `enterprise_assignments_resource_tenant_fk`,
  `enterprise_student_submissions_assignment_tenant_fk`,
  `enterprise_sessions_user_tenant_fk`, and
  `enterprise_ai_provider_credentials_rotated_from_tenant_fk`; the
  `tenant-relationship-integrity-postgres` live gate proves existing data has
  zero cross-tenant relationship drift and rollback-only malformed relationship
  inserts are rejected before promotion.
- Tenant relationship foreign keys must also have child-side lookup indexes so
  parent-side update/delete checks and high-volume relationship joins do not
  degrade into table scans. Migrations `060` through `083` add one concurrent
  index per missing `(tenant_id, referenced_id)` child-column pair, and the
  `tenant-relationship-fk-index-coverage-postgres` live gate verifies the real
  PostgreSQL catalog has a valid, ready leading-prefix covering index for every
  tenant relationship FK before promotion.
- AI job webhook URLs and AI outbox webhook delivery must pass the backend
  outbound integration allowlist. Production uses DNS-only
  `ENTERPRISE_INTEGRATION_ALLOWED_HOSTS`, rejects local/IP literal/non-HTTPS
  destinations, and keeps route errors generic for denied outbound targets.
  Migration `028_validate_outbox_dispatch_state_machine.sql` validates
  `enterprise_outbox_events_attempts_nonnegative` and
  `enterprise_outbox_events_state_timestamps_check`; the
  `outbox-dispatch-state-postgres` gate proves malformed dispatch states cannot
  enter the outbox ledger before release. Migration
  `099_event_replay_json_secret_boundary.sql` validates
  `enterprise_outbox_events_payload_secret_boundary_check`, so the same live
  gate also proves secret-bearing outbox payload JSON cannot enter the dispatch
  ledger before release. Deprecated cleanup migrations
  `053_prune_outbox_smoke_tenants.sql` and
  `054_force_prune_outbox_smoke_tenants.sql` are production-guarded by
  `guardDeprecatedOutboxSmokeTenantPruneMigration`: in production they are
  recorded as a no-op only when zero `tenant_outbox_smoke_%` candidates exist,
  and they fail closed before a dirty migration record is created when candidate
  tenants exist. Any nonzero cleanup must move to an audited maintenance
  workflow with explicit tenant UUID allowlist, dry-run evidence, backup
  checkpoint, max-row limit, and change approval. The dispatcher smoke still
  runs `cleanupSeededOutboxEvents` in `finally`, and
  `outbox-smoke-tenant-hygiene-postgres` blocks promotion if the smoke leaves
  active test tenants behind.
- Google Gemini, OpenAI, and fal.ai adapters must use the provider resilience
  policy: `AI_PROVIDER_TIMEOUT_MS`,
  `AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD`, `AI_PROVIDER_CIRCUIT_WINDOW_MS`,
  `AI_PROVIDER_CIRCUIT_OPEN_MS`, `AI_PROVIDER_RETRY_MAX_ATTEMPTS`,
  `AI_PROVIDER_RETRY_BACKOFF_MS`, and
  `AI_PROVIDER_BULKHEAD_MAX_CONCURRENT`. Direct classroom resource generation
  must use the same abortable provider wrapper as queued provider adapters.
  Provider raw responses and repository failure messages are redacted before
  they are persisted in AI job metadata.
- AI provider routing is modality-specific: Google Gemini 3.5 Flash is the
  default for text, OpenAI GPT Image 2 is the default for image generation, and
  fal.ai is the governed default for video, audio, model3d, multimodal, and
  broader media workloads. Treat fal.ai model IDs, pricing, parameters, and output formats as
  drift-prone; resolve the exact endpoint through approved model config,
  provider metadata, cost policy, and safety policy before production use, and
  never from client-bundled constants.
- Automatic provider failover must be explicitly configured with
  `AI_PROVIDER_FAILOVER_ENABLED` and `AI_PROVIDER_FAILOVER_MAX_ATTEMPTS`. The
  API only fails over non-explicit provider requests, records redacted attempt
  metadata, and keeps pinned provider requests pinned for deterministic audits.
- AI provider operations must expose the secured
  `/api/enterprise/ai/provider-observability` path for tenant-scoped SLA,
  latency, failure-rate, and cost-anomaly review before production traffic is
  expanded.
- AI provider credential operations must expose the secured
  `/api/enterprise/ai/provider-credentials` path for tenant-scoped credential
  inventory review under `security.manage`; it returns only safe credential DTOs
  with hashed secret-reference previews and must never expose raw provider
  secrets, `secret_hash`, or unapproved metadata.
- AI evaluation regression must expose the secured
  `/api/enterprise/ai/evaluation-regressions` path for release review of
  blocked/high-risk evaluations, policy provenance, teacher-review boundaries,
  and demo/fallback provider evidence.
- AI model policy rollback must go through the secured
  `/api/enterprise/ai/model-configs/:id/rollback` path so rollback reason,
  ticket, actor, previous policy, and target policy are persisted for audit.

## Production Environment Contract

Production deployments must satisfy `.env.production.example`:

- `DEPLOYMENT_TARGET=cloudflare`
- `APP_ENV=production` and `NODE_ENV=production`
- `ENTERPRISE_STATE_BACKEND=postgres`
- `DATABASE_URL` supplied by the deployment secret manager
- `DATABASE_MIGRATION_URL` supplied by the deployment secret manager for
  migration jobs only
- `DATABASE_BACKUP_URL` supplied by the deployment secret manager for logical
  backup jobs only
- `DATABASE_PRODUCT_DATABASE_NAME=digentra_classroom`; `DATABASE_URL`,
  `DATABASE_MIGRATION_URL`, `DATABASE_BACKUP_URL`, `DATABASE_RESTORE_ADMIN_URL`,
  and `DATABASE_ROLE_DRILL_URL`
  must target a logical PostgreSQL database reserved for Digentra Classroom and
  must not point at Digentra's core product database
- `DATABASE_BACKUP_ENCRYPTION_KEY` supplied by the deployment secret manager
- `DATABASE_RESTORE_URL` supplied by the deployment secret manager for restore
  drill jobs only; it should point at a maintenance database, not the primary
  application database
- `DATABASE_RESTORE_ADMIN_URL` supplied by the deployment secret manager for
  restore-drill create/drop only; it must not authenticate as `DB_RESTORE_ROLE`
  or any runtime/migration/backup managed role
- `DATABASE_ROLE_DRILL_URL` supplied by the deployment secret manager for
  rollback-only verification jobs that create disposable PostgreSQL roles; it
  must not be used by runtime application traffic
- `REQUIRE_DB_ROLE_DRILL=true`
- `DATABASE_SSL=true`, `DATABASE_SSL_REJECT_UNAUTHORIZED=true`, and
  `DATABASE_SSL_CA_CERT` supplied by the database provider certificate bundle;
  runtime database config, smoke-test helpers, and logical restore drills also
  accept `DATABASE_CA_CERT` as an alias but still fail closed for non-local
  PostgreSQL hosts without a trusted CA or with certificate verification disabled
- `DB_RUNTIME_ROLE`, `DB_MIGRATION_ROLE`, `DB_OWNER_ROLE`, and
  `DB_BACKUP_ROLE`, and `DB_RESTORE_ROLE` are distinct PostgreSQL roles;
  `DATABASE_URL` must authenticate as `DB_RUNTIME_ROLE`,
  `DATABASE_MIGRATION_URL` as `DB_MIGRATION_ROLE`, `DATABASE_BACKUP_URL` as
  `DB_BACKUP_ROLE`, and `DATABASE_RESTORE_URL` as `DB_RESTORE_ROLE`; the
  `DATABASE_RESTORE_ADMIN_URL` username must be separate from those managed
  roles so the restore role stays `NOCREATEDB`
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, and `FAL_KEY` supplied by the deployment
  secret manager
- `GEMINI_TEXT_MODEL=gemini-3.5-flash`
- `OPENAI_IMAGE_MODEL=gpt-image-2`
- `AI_PROVIDER_ORDER=google,openai,fal`
- `AI_DEFAULT_TEXT_PROVIDER=google`
- `AI_DEFAULT_IMAGE_PROVIDER=openai`
- `AI_DEFAULT_MEDIA_PROVIDER=fal`
- `AI_DEFAULT_MODEL3D_PROVIDER=fal`
- `AI_DEFAULT_MULTIMODAL_PROVIDER=fal`
- `AI_PROVIDER_TIMEOUT_MS`, `AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD`,
  `AI_PROVIDER_CIRCUIT_WINDOW_MS`, `AI_PROVIDER_CIRCUIT_OPEN_MS`,
  `AI_PROVIDER_RETRY_MAX_ATTEMPTS`, `AI_PROVIDER_RETRY_BACKOFF_MS`, and
  `AI_PROVIDER_BULKHEAD_MAX_CONCURRENT` are positive integers tuned for the
  production provider SLA; retries must stay on safe operations and bulkheads
  must prevent provider incidents from consuming every API worker
- `AI_PROVIDER_FAILOVER_ENABLED=true`
- `AI_PROVIDER_FAILOVER_MAX_ATTEMPTS` is a positive integer and should stay low
  enough to avoid cascading provider spend during incidents
- `LAUNCH_SLA_MONITOR_TIMEOUT_MS` is a positive integer that caps the
  server-side launch SLA monitor before it writes a failed digest and returns
  service unavailable
- `ENTERPRISE_INTEGRATION_ALLOWED_HOSTS` contains only approved DNS hostnames or
  wildcard DNS suffixes for outbound webhook integrations
- `ENTERPRISE_AI_OUTBOX_WEBHOOK_URL` is an HTTPS URL whose host is included in
  `ENTERPRISE_INTEGRATION_ALLOWED_HOSTS`
- `ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET` supplied by the deployment secret
  manager
- `ENTERPRISE_METRICS_ACCESS_TOKEN` supplied by the deployment secret manager
  with at least 32 characters; production `/metrics` rejects requests before
  database readiness work unless this token is supplied as a bearer token or
  `x-digentra-metrics-token`. For Cloudflare Workers, this value must be stored
  in the protected GitHub `cloudflare-production` environment secret and synced
  into `digentra-classroom-api-production` by the protected workflow with
  `wrangler secret put`; never put it in `wrangler.api.jsonc`, evidence files,
  logs, or public Expo config.
- `ALLOW_DEMO_GENERATION=false`
- `ALLOW_ROLE_OVERRIDE=false`
- `REQUIRE_TENANT_HEADER=true`
- `REQUIRE_ENTERPRISE_SESSION=true`
- `REQUIRE_SIGNED_ENTERPRISE_SESSION=true`
- `REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH=true`
- `ENTERPRISE_SESSION_TOKEN_SECRET=<set-in-secret-manager>` with at least 32
  random characters in live environments
- `ENTERPRISE_SESSION_TOKEN_AUDIENCE=digentra-classroom-api` so Classroom
  session proofs cannot be replayed against a different Digentra product/API
  backed by a separate production database
- `ENTERPRISE_AUTH_PROVIDER=clerk`
- `CLERK_JWT_ISSUER` is the HTTPS Clerk issuer for the Digentra Classroom Clerk
  application
- `CLERK_JWKS_URL` is the HTTPS JWKS endpoint for that Clerk issuer; do not use
  raw database or secret-manager URLs in Worker public vars
- `CLERK_JWT_AUDIENCE=digentra-classroom-api` and must match
  `ENTERPRISE_SESSION_TOKEN_AUDIENCE`
- `CLERK_SECRET_KEY=<set-in-secret-manager>` is a server-side secret only and
  must never be copied into Worker bindings.
- `CLERK_WEBHOOK_SECRET=<set-in-secret-manager>` is scoped only to Clerk/Svix
  inbound webhook signature verification. When the Clerk webhook receiver runs
  on the Cloudflare API Worker, it is allowed as a Worker runtime secret; it
  must not be reused for outbound webhook signing, session custody, provider
  credentials, or database access.
- The production Clerk/Svix endpoint targets
  `https://api.classroom.digentra.co/api/enterprise/clerk/webhook`. The route is
  public for Svix delivery but requires valid `svix-id`, `svix-timestamp`, and
  `svix-signature` headers before any PostgreSQL write. Signed Clerk events that
  do not carry Digentra tenant metadata are accepted as ignored with no database
  side effect, preventing all-events subscriptions from creating retry storms.
- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` is the live Clerk publishable key for web
  and native clients; production builds must use `pk_live_...`, never a
  `pk_test_...` key
- Google Workspace SSO through Clerk requires the Clerk Dashboard Google
  connection to use the Google Cloud web OAuth client credentials, and native
  builds must receive the public Google client ids through
  `EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID`,
  `EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID`,
  `EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID`, and, for native iOS handoff,
  `EXPO_PUBLIC_CLERK_GOOGLE_IOS_URL_SCHEME`. These values are public client
  identifiers, not server secrets, but production builds must source them from
  the protected EAS/environment profile instead of checked-in local files.
- Local operators may use `clerk auth login`, `clerk link`, and
  `clerk env pull` to populate `.env.local`; `.env.local` must stay
  uncommitted and must never be copied into Worker bindings or evidence.
- The Expo callback runtime requests a Clerk session JWT with template
  `digentra-classroom-api`. The Clerk production instance must define that JWT
  template before protected release, and its issuer/JWKS must match the
  backend `CLERK_JWT_ISSUER` and `CLERK_JWKS_URL` evidence.
- Clerk JWT verification is an external identity proof only. Production routes
  must still exchange it for a Digentra enterprise session, store the exact
  issued session proof hash in `enterprise_sessions`, and require PostgreSQL
  session authority plus tenant/RLS checks on every protected route.
- Before production auth cutover, load
  `ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_JSON` from the protected secret manager
  and materialize it to `work/enterprise-auth-key-custody-evidence.json` with
  `npm run db:auth-key-custody-evidence:write`, then run
  `npm run verify:enterprise-auth-key-custody:env`. The manifest uses schema
  `digentra-auth-key-custody-evidence-v1` and proves the Clerk production
  instance, Clerk JWT template `digentra-classroom-api`, issuer/JWKS, webhook
  signing, session token secret custody, Worker secret allowlist, rotation
  cadence, MFA-reviewed custodians, and reviewer approvals without storing raw
  secret values, raw tokens, full keys, or credential-bearing URLs.
  `npm run db:auth-key-custody-evidence:template` can generate a secret-free
  operator template for this manifest, but `templateOnly: true` is rejected by
  the release gate and must never be promoted as production evidence.
- `REQUIRE_ENTERPRISE_SSO_JWT=true`
- `REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM=true`
- `ENTERPRISE_SSO_JWT_ISSUER` is the HTTPS issuer for the connected IdP
- `ENTERPRISE_SSO_JWT_AUDIENCE` is the API audience/client ID expected by this
  backend
- `ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS` is restricted to asymmetric
  production algorithms such as `RS256`
- `ENTERPRISE_SSO_JWT_PUBLIC_KEY` or `ENTERPRISE_SSO_JWKS_JSON` is supplied by
  controlled IdP configuration
- `ENTERPRISE_SSO_JWT_TENANT_CLAIM` names the claim that must match the
  server-side enterprise tenant before `/api/enterprise/auth/sso-session`
  creates a session
- Before production SSO cutover, set `REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE=true`,
  load `ENTERPRISE_SSO_LIVE_EVIDENCE_TENANT_ID` and a short-lived live IdP JWT
  into `ENTERPRISE_SSO_LIVE_EVIDENCE_JWT`, then run
  `npm run verify:enterprise-sso-live-evidence:env`. The verifier checks the
  live token against the configured issuer/audience/JWKS or PEM authority,
  writes only issuer, audience, expiry, tenant, and subject-hash evidence, and
  the raw token is never written.
  `npm run sso:live-evidence:template` can generate a secret-free operator
  template for the required SSO inputs and sanitized evidence shape, but
  `templateOnly: true` is rejected and the template cannot replace the
  short-lived live IdP JWT verification.
- In production, Cloudflare production, or any environment with
  `REQUIRE_ENTERPRISE_SSO_LIVE_EVIDENCE=true`, `npm run verify:enterprise`
  includes `enterprise-sso-live-evidence-env` and fails closed unless the
  current loaded environment can validate that short-lived live IdP JWT.
- Before production runtime-auth cutover, set
  `REQUIRE_ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE=true` and point
  `ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH` at a reviewed
  `work/enterprise-session-authority-live-evidence.json` manifest using schema
  `digentra-postgres-session-authority-evidence-v1`, then run
  `npm run verify:enterprise-session-authority-live-evidence:env`. The manifest
  must prove `enterprise_sessions` token-hash authority, external-key authority,
  same-tenant user joins, deleted-user fail-closed behavior, forced RLS, and zero
  drift counts; raw session tokens, token hashes, user emails, or session ids are never written.
  `npm run db:session-authority-live-evidence:template` can generate a
  secret-free operator template for this manifest, but `templateOnly: true` is
  rejected by the analyzer and must never be promoted as production evidence.
- Before production database credential cutover, set
  `REQUIRE_ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE=true` and point
  `ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH` at a reviewed
  `work/enterprise-database-credential-isolation-evidence.json` manifest using
  schema `digentra-postgres-credential-isolation-evidence-v1`, then run
  `npm run verify:enterprise-database-credential-isolation-live-evidence:env`.
  The manifest must prove runtime, migration, backup, restore, restore-admin, and role-drill credentials are distinct, managed URL usernames bind to the expected `DB_*`
  roles, managed roles cannot bypass RLS or inherit privileges, the owner role
  is non-login, the migration role has owner membership, and the backup role has
  SELECT-only table grants plus full-export RLS policy coverage. Raw database
  URLs, passwords, tokens, secrets, and reviewer emails are never written.
  `npm run db:credential-isolation-live-evidence:template` can generate a
  secret-free operator template for this manifest, but `templateOnly: true` is
  rejected by the analyzer and must never be promoted as production evidence.
- Before production response-redaction sign-off, set
  `REQUIRE_ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE=true` and point
  `ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH` at a reviewed
  `work/enterprise-live-response-redaction-evidence.json` manifest using schema
  `digentra-live-response-redaction-evidence-v1`, then run
  `npm run verify:enterprise-live-response-redaction:env`. The manifest must
  cover route diagnostics, API errors, validation errors, SSO, identity access,
  governance, data governance, learning, AI provider credentials, and shared
  web/mobile client exceptions with digest-only samples; raw response bodies or headers are never written.
  `npm run response:redaction-evidence:template` can generate a secret-free
  operator checklist for the manifest, but `templateOnly: true` is rejected and
  cannot replace reviewed live runtime response/header digest evidence.
- Before production web/mobile runtime sign-off, set
  `REQUIRE_ENTERPRISE_RUNTIME_E2E_EVIDENCE=true` and point
  `ENTERPRISE_RUNTIME_E2E_EVIDENCE_PATH` at a reviewed
  `work/enterprise-runtime-e2e-evidence.json` manifest using schema
  `digentra-enterprise-runtime-e2e-evidence-v1`, then run
  `npm run verify:enterprise-runtime-e2e-evidence:env`. The manifest must cover
  desktop admin web, mobile viewport web, native iOS, native Android,
  role-journey, cross-workflow, session/tenant operation, and PostgreSQL
  read-model surfaces with signed-session auth, tenant isolation,
  network-recovery, accessibility, no-public-secrets, screenshot/video artifact,
  and Postgres-authority assertions. The manifest must also include
  `observedFlows` for `api-ready-health`, `sso-session-exchange`,
  `signed-session-route-auth`, `tenant-switch-isolation`,
  `ai-generation-policy-job`, `ai-provider-failover`,
  `postgres-mutation-write`, `postgres-read-model-refresh`,
  `outbox-webhook-dispatch`, `mobile-sso-handoff`,
  `frontend-auth-gate-pre-sso`, and `frontend-auth-gate-post-hydration`, each
  with a real runtime request, signed-session or IdP proof, tenant isolation,
  no-demo-fallback, secret-redaction, artifact-digest, positive bounded
  observation counts, and digest-checked `work/` artifacts. The pre-SSO
  frontend auth-gate flow must also include `frontend-auth-required-before-sso`,
  Cloudflare edge plus IdP/JWKS authorities, and a positive
  `blockedUnauthenticatedRequests` count; the post-hydration flow must include
  `frontend-session-hydrated-after-idp`, signed-session plus PostgreSQL
  authorities, and a positive `hydratedSessions` count. Raw screenshots,
  videos, browser storage, cookies, headers, or API responses are never
  embedded; the manifest carries only `work/` artifact paths, SHA-256 digests,
  reviewer approval, bounded counts, and source report references.
- Before production frontend auth-gate sign-off, set
  `REQUIRE_ENTERPRISE_FRONTEND_AUTH_GATING_EVIDENCE=true`, provide
  `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL`, and
  `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` from the protected production
  environment, then run
  `npm run verify:enterprise-frontend-auth-gating:env`. The verifier rejects
  non-HTTPS/local/staging public origins, `pk_test` Clerk keys, seed demo actor
  or tenant ids, and non-production mobile/keychain identity. This gate does not
  make Clerk the runtime session authority; it proves the frontend can only
  enter protected tenant UI through the backend signed-session hydration path.
- `ENTERPRISE_RUNTIME_TENANT_ID` is set server-side for PostgreSQL read-model
  tenant authority; server code must not use `EXPO_PUBLIC_*` tenant identifiers
  to select database rows.
- `ENTERPRISE_EVIDENCE_TENANT_ID` is set server-side for PostgreSQL operations
  evidence archival and scoped maintenance jobs; database operations scripts
  must not use `EXPO_PUBLIC_*` tenant identifiers to select archive/prune rows.
- `CORS_ALLOWED_ORIGINS` contains only explicit HTTPS frontend/admin origins
- `EXPO_PUBLIC_ENTERPRISE_SESSION_ID` remains empty
- `EXPO_PUBLIC_ENTERPRISE_TENANT_ID` and `EXPO_PUBLIC_ENTERPRISE_ACTOR_ID` never
  use demo seed identifiers in production bundles

## Verification

- `npm run verify:enterprise-production-config` checks the local and production
  env templates without requiring real secrets.
- The same production config gate pins the app-level rate-limit guard: runtime
  buckets must ignore spoofable tenant/user/session and forwarded-for headers,
  signed enterprise session proofs provide the tenant+actor+route quota key
  when present, and `RATE_LIMIT_STORE=postgres` is required in production. The
  shared PostgreSQL store uses atomic `ON CONFLICT` counters and fails closed
  with `rate_limit_unavailable` if the quota authority is unavailable.
- The Cloudflare API Worker pins the same production principle at the Worker
  boundary: `WORKER_APP_RATE_LIMIT_REQUIRED=true` and
  `WORKER_APP_RATE_LIMIT_STORE=postgres` are required for production, and the
  `/api/enterprise/snapshot` route now proves session/permission validation,
  PostgreSQL quota `429`, and quota-store fail-closed behavior before tenant
  snapshot hydration can run.
- `npm run verify:enterprise-distributed-rate-limit` checks the distributed
  origin rate-limit contract and executes the focused middleware/runtime tests.
- `npm run verify:enterprise-api-lifecycle` checks the legacy local API
  graceful shutdown contract while that harness exists. Production lifecycle
  evidence is Cloudflare Worker version promotion/rollback plus managed
  PostgreSQL readiness evidence.
- `npm run verify:enterprise-production-config:env` checks the currently loaded
  production environment and rejects placeholder secret values. The protected
  DigitalOcean and Cloudflare production workflow jobs map the required GitHub
  environment `secrets.*` and `vars.*` values into process env, then run this
  current-env gate before deployment or protected deployment evidence can pass.
  The gate fails closed on missing/placeholder database credentials, Gemini,
  OpenAI, fal, session, metrics, SSO live evidence, or AI outbox secrets.
- `npm run verify:enterprise-security-baseline` checks
  `docs/enterprise-security-baseline.md`, the current OWASP coverage baseline,
  the enterprise delivery ledger, and the continuity rule that must be updated
  before material database, backend, frontend, mobile, Cloudflare, or CI/CD
  changes are committed.
- `npm run verify:enterprise-http-security-headers` writes
  `work/enterprise-http-security-headers-report.json` and checks the Express API
  plus Cloudflare Worker response header posture: `Content-Security-Policy`,
  frame denial, no-sniff, `Cache-Control: no-store`, origin isolation,
  cross-domain policy denial, production HSTS preload, and API middleware order
  before CORS, JSON body parsing, and enterprise routes.
- `npm run verify:enterprise-observability-privacy` writes
  `work/enterprise-observability-privacy-report.json` and checks that structured
  HTTP request logs do not read spoofable `x-digentra-tenant-id` or
  `x-digentra-user-id` headers. Tenant and user attribution for investigations
  must come from signed route authorization and the enterprise audit log.
  Production readiness also covers auth/session, SSO, AI providers, outbox, worker, and metrics without exposing secret values.
- `npm run verify:enterprise-observability-evidence` checks the static
  production wiring for observability evidence. In production, Cloudflare
  production, or mobile production release channels,
  `npm run verify:enterprise-observability-evidence:env` validates the currently
  loaded `digentra-enterprise-observability-evidence-v1` manifest for
  OTEL/Prometheus/vendor export, dashboards, alert rules, SLO gates, and
  on-call runbooks; raw metric payloads, logs, traces, headers, or provider exports are never embedded. The manifest carries only `work/` artifact paths, SHA-256 digests, reviewer approval, source report references, and bounded counts.
- `npm run verify:enterprise-live-response-redaction` checks the static
  production wiring for live response-redaction evidence. In production,
  `npm run verify:enterprise-live-response-redaction:env` validates the currently
  loaded `digentra-live-response-redaction-evidence-v1` manifest and persists
  only endpoint counts, hashes, reviewer, ticket, and digest metadata.
- `npm run verify:enterprise-runtime-e2e-evidence` checks the static production
  wiring for web/mobile runtime E2E evidence. In production, Cloudflare
  production, or mobile production release channels,
  `npm run verify:enterprise-runtime-e2e-evidence:env` validates the currently
  loaded `digentra-enterprise-runtime-e2e-evidence-v1` manifest and persists
  only run counts, observed API/SSO/AI/DB/outbox/mobile flow counts, surface
  coverage, artifact digests, reviewer, ticket, and evidence digest metadata.
  The evidence rule is exact: raw screenshots, videos, browser storage, cookies, headers, or API responses are never embedded.
- `npm run verify:cloudflare-live-edge-evidence` checks the static Cloudflare
  live-edge evidence wiring. In Cloudflare production,
  `npm run verify:cloudflare-live-edge-evidence:env` validates the currently
  loaded `digentra-cloudflare-live-edge-evidence-v1` manifest for DNS, TLS,
  WAF/rate-limit, security headers, active Worker, rollback, and approval
  evidence without writing raw response bodies or full headers.
- `npm run verify:enterprise-continuity-ledger` checks the cold-context resume
  protocol, validates that recent material enterprise commits are recorded in
  the delivery ledger, and writes
  `work/enterprise-continuity-ledger-report.json`.
- `npm run verify:enterprise-secops-provenance` writes
  `work/enterprise-secops-provenance-report.json` and
  `work/enterprise-secops-sbom.json`, then checks high-confidence secret scan
  results, SBOM/dependency evidence, `package-lock.json` digest, artifact provenance,
  GitHub Actions upload wiring, and the security review and incident drill
  checklist in `docs/enterprise-secops-provenance.md`.
- `npm run verify:enterprise-production-runbooks` writes
  `work/enterprise-production-runbooks-report.json` and validates
  `docs/enterprise-production-runbooks.json` for production deploy, rollback,
  managed PostgreSQL restore, incident response, secret rotation, AI provider
  outage, and tenant isolation response runbooks. Each runbook must have
  separated owner roles, current review dates, preflight commands, rollback
  steps, stop conditions, evidence artifacts under `work/` or `docs/`, customer
  communication policy, OWASP mappings, and no raw secrets, database URLs,
  localhost references, or placeholders.
- `npm run verify:enterprise-sast-sarif` writes
  `work/enterprise-sast-sarif-report.json` and
  `work/enterprise-sast-eslint.sarif`, validates SARIF 2.1.0, ESLint tool
  metadata, enterprise automation category, relative source URIs, no error-level
  or warning-level findings, and no secret-like SARIF strings. The enterprise readiness workflow
  uploads that SARIF with `github/codeql-action/upload-sarif@v4` under category
  `digentra-enterprise-eslint-sast`.
- `npm run scan:security` writes
  `work/enterprise-security-scanner-cli-report.json`,
  `work/enterprise-gitleaks-report.json`, and
  `work/enterprise-osv-scanner-report.json`. It runs Semgrep, Gitleaks, and
  OSV Scanner CLIs with redacted output and fails on unapproved code, secret, or
  dependency findings before promotion.
- `npm run verify:enterprise-signed-artifacts` writes
  `work/enterprise-signed-artifacts-report.json` and checks the GitHub
  `actions/attest@v4` wiring plus the follow-up `gh attestation verify`
  step that emits `work/enterprise-signed-artifacts-report-attestation.json`.
  The API release path now signs `cloudflare_api_worker` evidence instead of a
  Node container image: `npm run verify:cloudflare-api-worker`,
  `npm run verify:cloudflare-hyperdrive-live`, and
  `npm run deploy:cloudflare-api:dry-run` must produce the Worker contract,
  Hyperdrive, dry-run log, and dry-run bundle evidence before promotion. The protected Cloudflare
  deployment job depends on `production-database-release-evidence`, which runs
  from the `database-production` environment against secret-manager PostgreSQL
  URLs before any production traffic deployment is allowed. That job must also
  materialize `PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON` into
  `work/enterprise-backup-key-custody-evidence.json` and pass
  `npm run verify:enterprise-backup-key-custody:env` so encrypted backup
  promotion proves KMS key custody, rotation, owner separation, restore
  ownership, and secret-free evidence metadata.
  Production releases must set `REQUIRE_ENTERPRISE_SIGNED_ARTIFACTS=true` and
  `ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH=work/enterprise-signed-artifacts-evidence.json`
  or another reviewed `work/*.json` evidence manifest covering API, web,
  Cloudflare Worker, mobile, and database migration artifacts.
  The protected `cloudflare-production` workflow path sets those variables and
  runs the signed-artifact verifier before the broader release gate or
  Cloudflare deployment evidence builder can claim production promotion
  readiness. Local artifact URIs under `work/deployment-artifacts/` are opened
  by the verifier and must match the manifest SHA-256 digest and byte size; OCI
  artifact URIs must embed the same digest declared in the manifest.
- `npm run verify:enterprise-tabletop-incident-drill` writes
  `work/enterprise-tabletop-incident-drill-report.json` and verifies the current
  quarterly tabletop drill manifest in `docs/enterprise-tabletop-incident-drill.json`
  is not overdue, covers database/API/web/mobile/Cloudflare responders, and is
  tied to `enterprise_incident` operational evidence plus release-readiness
  source reports.
- `npm run verify:cloudflare-protected-deployment` writes
  `work/cloudflare-protected-deployment-report.json` as Cloudflare protected
  production deployment evidence and validates the
  `cloudflare-production` protected environment workflow, Cloudflare deployment
  and API Worker contracts,
  `versions upload --dry-run`, `deployments status --json`, rollback evidence,
  `CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH`, the downloaded
  `production-database-release-evidence` packet, and secret-free Cloudflare
  production deployment manifest before promotion. The manifest must bind the
  previous Worker version, candidate Worker version, production route pattern,
  status JSON digest, rollback command, pre-promotion and post-rollback smoke
  commands, protected rollback drill cadence, and forward-only database
  migration posture to the same release.
  Cloudflare protected production deployment evidence is mandatory before the
  protected production Worker promotion can be approved.
- `npm run verify:cloudflare-remote-resources` checks the static wiring for
  remote Cloudflare resource inventory evidence. The protected production
  workflow runs `npm run verify:cloudflare-remote-resources:env`, which uses
  read-only Wrangler calls to prove the production API Worker, edge Worker,
  AI outbox dispatch Queue, dead-letter Queue, Hyperdrive config, and expected
  Worker secret names exist before promotion. The protected workflow syncs
  `ENTERPRISE_METRICS_ACCESS_TOKEN` into the API Worker before this gate runs.
  `CLERK_WEBHOOK_SECRET` is also an allowed API Worker runtime secret once the
  Clerk/Svix inbound webhook route is enabled. Raw database URLs, migration
  URLs, backup keys, Clerk API secret keys, global provider API keys, outbound
  webhook signing secrets, and persistent session-token secrets remain
  forbidden Worker bindings. Missing Worker/Queue/secret resources are launch
  blockers, not warnings; creating or changing them is a separately approved
  infrastructure action.
- `npm run verify:enterprise-integration-allowlist` checks the shared outbound
  integration URL validator, AI job webhook submission, AI outbox webhook
  delivery, safe route error behavior, production env contract, and this
  deployment runbook.
- `npm run verify:enterprise-outbox-webhook-signing` checks Enterprise AI outbox webhook signing before release. The verifier runs focused delivery,
  API route, and worker behavior tests proving a configured destination without
  `ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET` fails closed before outbound `fetch`,
  before manual dispatch claims outbox rows, and before the worker starts batch
  dispatch. Production receiver rotation and retry evidence must be attached to
  runtime E2E evidence before outbox dispatch is launch-ready.
- `npm run verify:enterprise-ai-provider-resilience` checks Google Gemini,
  OpenAI, and fal.ai timeout behavior, circuit-breaker policy, raw provider
  response redaction, fal.ai webhook persistence redaction, repository raw
  metadata redaction, repository error redaction, production env contract, and
  this deployment runbook.
- `npm run verify:enterprise-ai-worker` checks the standalone AI worker process
  before release. The verifier runs focused worker/runtime config tests,
  requires `start:ai-worker` to launch
  `node dist/server/ai/enterpriseAiWorker.js`, proves the build emits
  `dist/server/ai/enterpriseAiWorker.js`, verifies tenant-scoped
  `ENTERPRISE_AI_WORKER_TENANTS`, and now fails unless the old DigitalOcean App
  Platform spec is archived as `.do/app.node-api-retired.yaml` with no active
  `.do/app.yaml`. Production API execution remains Cloudflare Worker-first; any
  remote AI worker/queue deployment must be approved as its own infrastructure
  action.
  Production must keep `ENTERPRISE_AI_WORKER_ENABLED=true`,
  `ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS=true`, positive worker interval and
  limit values, and a non-empty tenant allowlist before provider polling or AI
  outbox dispatch can be considered launch-ready.
- `npm run verify:enterprise-ai-provider-observability` checks provider SLA
  observability, cost anomaly alerts, provider budget accounting guards, model
  policy rollback controls, shared web/mobile API contracts, production
  readiness wiring, and this deployment runbook.
  The same database readiness path requires
  `095_ai_generation_job_json_secret_boundary.sql` and
  `enterprise_ai_generation_jobs_secret_boundary_check`, so AI job `input`,
  `output`, and `metadata` cannot promote to production if nested credential,
  token, API key, webhook secret, auth transport, or raw-claims keys can persist
  in PostgreSQL.
- `npm run verify:enterprise-ai-eval-failover` checks AI evaluation regression
  reports, provider failover attempt metadata, provider/budget ledger
  reassignment, AI incident runbook steps, production env failover policy,
  shared web/mobile API contracts, and this deployment runbook.
- `npm run verify:cloudflare-deployment` checks `wrangler.jsonc`,
  `cloudflare/edge-router.ts`, `docs/enterprise-cloudflare-production.md`, this
  deployment runbook, and CI wiring.
- `npm run smoke:cloudflare-edge-preview` exercises the Cloudflare Worker
  locally without a Cloudflare account and writes
  `work/cloudflare-edge-preview-smoke-report.json`.
- `npm run smoke:cloudflare-api-worker-preview` exercises the Hono API Worker
  entrypoint directly, without the retired Express harness, and writes
  `work/cloudflare-api-worker-preview-smoke-report.json`.
- `npm run smoke:cloudflare-api-worker-http-harness` starts the local
  enterprise API harness in Worker mode over HTTP, without `legacy:api:once`,
  and writes `work/cloudflare-api-worker-http-harness-smoke-report.json`.
- `npm run test:e2e:enterprise-worker-runtime` writes
  `work/e2e/enterprise-worker-runtime-browser-report.json` plus one screenshot
  per covered enterprise surface. `verify:enterprise-database-completion`
  validates that artifact for Worker runtime provenance, 12-surface coverage,
  fail-closed tenant-route evidence, clean browser console evidence, and retry
  controls.
- `npm run verify:mobile-release` checks Expo/EAS mobile release identity,
  public runtime config, signed/PostgreSQL session auth flags, secret boundaries,
  and, when required, the machine-readable mobile store release evidence manifest.
- `APP_ENV=production MOBILE_RELEASE_CHANNEL=production REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE=true MOBILE_STORE_RELEASE_EVIDENCE_PATH=work/mobile-store-release-evidence.json ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://digentra_app:<secret>@... DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@... DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@... DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@... DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@... DATABASE_ROLE_DRILL_URL=postgres://digentra_admin:<secret>@... REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run verify:enterprise:postgres`
  is the PostgreSQL-backed pre-promotion enterprise readiness gate. Protected
  production approval must then run `npm run verify:enterprise:production-release`,
  which adds dependency audit and `--protected-release` semantics so `ok` stays
  false when live PostgreSQL, database promotion, signed artifact,
  current-environment, Cloudflare live edge, runtime E2E, mobile store, or other
  promotion-critical evidence is missing or skipped. In
  production mode, the live database role check requires the connected runtime
  role to match `DB_RUNTIME_ROLE` and to be non-superuser, non-`BYPASSRLS`,
  non-`CREATEROLE`, and not an owner of tenant-scoped tables without forced RLS.
  When all `DB_*_ROLE` variables are configured, the same live gate also checks
  production grant drift across role attributes, migration owner membership,
  application object ownership, runtime DML grants, backup read-only grants, and
  database/schema privileges, plus backup RLS full-export policy drift for every
  tenant-scoped RLS table. `DATABASE_RESTORE_ADMIN_URL` is used only for
  restore-drill disposable database create/drop and must not authenticate as
  `DB_RESTORE_ROLE`. `DATABASE_ROLE_DRILL_URL` is used only for the rollback-only
  disposable role drill that proves the grant-drift evaluator detects real
  PostgreSQL catalog drift. `DATABASE_BACKUP_ENCRYPTION_KEY`,
  `DATABASE_PITR_ENABLED`, `DATABASE_WAL_ARCHIVE_ENABLED`,
  `DATABASE_PITR_RPO_MINUTES`, `DATABASE_PITR_RTO_MINUTES`,
  `DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS`,
  `ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH`,
  `ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON`,
  `DATABASE_BACKUP_RETENTION_DAYS`,
  `DATABASE_RESTORE_DRILL_CADENCE_DAYS`, and
  `DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES` are required because the
  release gate restores from an encrypted logical backup manifest and must prove
  managed PITR, WAL archival, provider retention, latest restorable time,
  fresh evidence pairing, and recovery objectives instead of using a plaintext
  backup shortcut or env-only assertion. `DB_LOCK_TIMEOUT_MS`,
  `DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`, `DB_MIGRATION_LOCK_TIMEOUT_MS`,
  `DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`, and
  `DB_MIGRATION_STATEMENT_TIMEOUT_MS` keep runtime and migration sessions from
  waiting indefinitely on locks or idle transactions during promotion.
- CI runs that same PostgreSQL profile with dummy CI-only role passwords created
  during the workflow from `server/db/production-role-bootstrap.sql`. Production
  must source equivalent role credentials from the deployment secret manager or
  managed database role configuration; do not reuse CI fixture passwords outside
  the ephemeral PostgreSQL service.
- Local Desktop verification keeps `.env` PostgreSQL URLs passwordless and
  keeps local password and backup-encryption-key fields empty. The local wrapper
  materializes credentials only in child process environment variables. Use
  `node scripts/dev/run-with-local-postgres-env.mjs -- node
  scripts/dev/bootstrap-local-postgres-role-passwords.mjs` to reconcile local
  roles, then run live checks through the same wrapper, for example `node
  scripts/dev/run-with-local-postgres-env.mjs -- node
  scripts/verify/enterprise-production-readiness.mjs --include-postgres
  --include-audit`.
- Remote managed-database verification must not use the localhost wrapper. Put
  the managed database role URLs and backup/restore settings in the operator
  `.env` or the CI secret manager, then run
  `npm run verify:enterprise-database-promotion-evidence:refresh`. The refresh
  runner loads `.env` explicitly for that child process, refuses placeholder
  database promotion keys, ignores process-control keys such as `NODE_OPTIONS`
  and `PATH` from the file, refuses dirty git worktrees by default, and executes
  the live DB verifier, PostgreSQL production readiness, completion gate,
  encrypted backup, encrypted restore drill, database operations archive,
  AI operations archive, and final promotion evidence gate in order.
- `npm run verify:enterprise-database-promotion-evidence` verifies the
  database promotion evidence packet before production approval. The packet must
  include the static database readiness report, completion report,
  `enterprise-database-promotion-evidence-report.json`, production readiness
  report, encrypted-backup path, restore-drill evidence, and
  operations-evidence archival. Archive-referenced evidence paths must resolve
  to local JSON files under `work/`, and the promotion report records
  SHA-256 digests for the generated database readiness, completion, production
  readiness, backup manifest, restore drill, database operations, and AI
  operations artifacts. Every packet artifact must also remain within
  `DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES`, so stale readiness,
  backup/restore, or operations evidence cannot approve a later promotion.
  Generated readiness, completion, and production reports must have every check
  passed. In the protected production workflow, the dedicated
  `production-database-release-evidence` job generates that packet with
  `npm run db:verify:live`, `npm run verify:enterprise:postgres`,
  `npm run verify:enterprise-database-completion`,
  `npm run db:backup:encrypted`, the encrypted restore-drill command,
  `npm run db:archive-ops-evidence`, `npm run db:archive-ai-ops-evidence`,
  `npm run db:provider-recovery-evidence:write`,
  `npm run verify:enterprise-database-provider-recovery-evidence`, and
  `npm run verify:enterprise-database-promotion-evidence` before the
  deployment jobs can run.
  item passed with unique check names plus summary counts present and matching the item list; fixed numeric `summary.passed`
  thresholds are not enough for production approval.
  The production readiness report must also carry `databasePromotionEligibility`:
  local file-backed runs remain `not-eligible`, a live PostgreSQL prerequisite
  report is only `evidence-pending`, and database promotion is approved only
  after `enterprise-database-promotion-evidence` passes.
  The packet must also pass
  `generated-backup-restore-artifact-link-valid`, which cross-checks the
  encrypted backup manifest, restore drill report, and database operations
  archive for matching manifest paths, encrypted artifact paths, backup
  checksum, backup run ID, restore record, and write record types; plaintext
  dump paths in restore reports fail closed.
  `generated-encrypted-backup-artifact-integrity-valid` additionally reads the
  encrypted `.enc` artifact under the managed backup evidence directories and
  verifies its byte size and SHA-256 against the manifest, so missing or
  tampered backup bytes cannot pass on JSON evidence alone.
  Restore drill evidence must also include `restoreDrill.nextDueAt`, derived
  from `DATABASE_RESTORE_DRILL_CADENCE_DAYS`; the gate rejects missing,
  mismatched, or overdue restore drill cadence evidence before production
  approval.
  Provider recovery evidence must also pass
  `generated-provider-recovery-evidence-valid`; the manifest schema is
  `digentra-database-provider-recovery-evidence-v1` and must carry provider
  PITR/WAL status, provider retention, latest restorable time, RPO/RTO, and
  digest-pinned source artifacts without raw tokens, endpoints, or connection
  strings.
  Every packet artifact must also carry matching `releaseProvenance` for the
  same source revision, package-lock digest, dirty-worktree state, and CI run
  identity before production approval. The promotion report must also create a
  `work/database-promotion-evidence-history/` snapshot with create-only
  overwrite protection so prior promotion decisions are not overwritten by
  later reruns.
  Release owners must confirm
  `DATABASE_BACKUP_ENCRYPTION_KEY`, `DB_RUNTIME_ROLE`, `DB_MIGRATION_ROLE`,
  `DB_BACKUP_ROLE`, `DB_RESTORE_ROLE`, `DATABASE_RESTORE_ADMIN_URL`,
  `DATABASE_ROLE_DRILL_URL`, and
  `REQUIRE_DB_ROLE_DRILL=true` are sourced from the secret manager or managed
  database role configuration, not committed source. The static
  database contract in this gate is isolated from live `DATABASE_URL` values;
  live migration and import evidence is produced by the PostgreSQL checks that
  run after the static contract.
- `npm run verify:enterprise:postgres` writes a pre-promotion production
  readiness report after the live PostgreSQL checks pass, then runs
  `npm run verify:enterprise-database-promotion-evidence` as the final database
  release gate. That gate validates `generated-database-readiness-report-valid`,
  `generated-production-readiness-report-valid`,
  `generated-encrypted-backup-manifest-valid`,
  `generated-restore-drill-report-valid`,
  `generated-restore-drill-cadence-valid`, and
  `generated-ai-operations-archive-valid` before the final production readiness
  report is written.
- `DATABASE_BACKUP_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=... npm run db:backup:encrypted`
  creates the encrypted logical backup artifact and manifest expected before a
  production release promotion. Production and encrypted logical backups write
  artifacts under managed backup evidence directories (`work/database-backups`
  or restore-drill backup staging under `work/database-restore-drills/backups`);
  generated manifests retain restoreable workspace-relative file paths but
  redact database endpoint, credential, local path, source database, and
  `pg_dump` stderr details before they become release evidence.
- `DATABASE_RESTORE_URL=postgres://... DATABASE_RESTORE_ADMIN_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=<secret> npm run db:restore-drill -- --manifest=work/database-backups/latest.manifest.json --require-encrypted-backup`
  creates a disposable restore database, runs `pg_restore` in a single
  transaction, verifies restored migrations/RLS/extensions, and drops the
  restore database. Production restore drills reject plaintext backup flags,
  local backup creation, and retained restore databases. The generated restore
  report must include `migrationChecksumParity`, `tenantSampleIntegrity`,
  `appSmoke`, and `restoreTiming` so the release gate proves immutable migration
  parity, restored tenant data, application-context tenant reads, and measured
  RTO before promotion. The generated restore report is redacted at source so
  connection strings, credentials, absolute paths, database endpoint details,
  disposable restore database suffixes, and `pg_restore` stderr secrets are not
  persisted as release evidence.
- `DATABASE_URL=postgres://... DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 npm run db:archive-ops-evidence`
  archives the latest backup/restore drill manifests into PostgreSQL
  operational evidence records for trust, continuity, and procurement read
  models. The archive step rejects stale or unpaired evidence, plaintext
  restores, restore drills that leave temporary plaintext behind, missing
  migration checksum parity, missing tenant sample integrity, missing restored
  app smoke, and missing measured RTO evidence.
- `npm run verify:enterprise-ai-ops-evidence-archive` checks that AI operations
  evidence archival has migration coverage, safe payload construction,
  production readiness wiring, and documentation.
- `npm run verify:enterprise-ai-ops-evidence-access` checks the secured AI
  operations evidence API, PostgreSQL read filters, shared web/mobile client
  types, and procurement/incident export bundle contracts.
- `DATABASE_URL=postgres://... npm run db:archive-ai-ops-evidence` archives AI operations evidence
  into PostgreSQL operational records for procurement and
  incident review. It summarizes AI evaluation regression, provider failover,
  and provider observability reports as bounded `enterprise_operational_records`
  payloads with source report checksums.
- Operational records use an operational record payload digest stored in
  `payload_sha256` with
  `payload_integrity_version=canonical-json-sha256-v1`. The
  `enterprise_operational_records_payload_sha256_idx` index supports forensic
  lookup, and PostgreSQL read-model hydration rejects digest mismatches before
  returning trust, continuity, procurement, incident, or AI evidence. The
  `db:backfill-operational-record-payload-digests` command seals existing
  operational rows in batches before promotion; it reads tenant inventory through
  `DATABASE_BACKUP_URL` and updates through tenant-scoped `DATABASE_URL`
  sessions. The
  `operational-record-payload-digest-coverage-postgres` release check requires
  zero missing digests. Migration
  `026_enforce_operational_record_payload_digest_not_null.sql` then makes
  `payload_sha256` a `NOT NULL` column, and
  `operational-record-payload-not-null-postgres` verifies that catalog state. The
  `operational-record-payload-constraints-postgres` release check requires both
  digest constraints plus
  `enterprise_operational_records_payload_secret_boundary_check` to be
  PostgreSQL `convalidated=true` before promotion. Migration
  `094_operational_record_json_secret_boundary.sql` blocks nested credential,
  token, API key, webhook secret, private key, authorization/cookie, and
  nonempty raw-claims keys in operational evidence payloads before they can be
  used as procurement, incident, continuity, trust, or AI operations evidence.
  Migration `052_validate_operational_record_lifecycle_integrity.sql` adds
  `enterprise_operational_records_identity_payload_shape_check` and
  `enterprise_operational_records_lifecycle_timestamp_check`; the
  `operational-record-lifecycle-integrity-postgres` release check proves
  nonblank evidence identity, object payloads, bounded status/severity tokens,
  nonnegative ordering, monotonic timestamps, and rollback-only rejection for
  malformed operational evidence rows.
- The hash-chain audit log is an append-only audit log in PostgreSQL. The
  `enterprise_audit_log_append_only` trigger rejects changed updates and deletes
  while permitting idempotent no-op import writes, and the
  `085_enterprise_audit_log_external_key_authority.sql` migration adds
  `enterprise_audit_log.external_key` plus
  `enterprise_audit_log_external_key_present_check` so new audit read-model IDs
  come from structured PostgreSQL authority without rewriting historical
  append-only evidence. The `086_tenant_only_audit_log_rls.sql` migration
  replaces null-tenant audit RLS with tenant-only `USING` and `WITH CHECK`
  predicates, and tenant audit read models query only `audit.tenant_id = $1`. The
  `audit-log-append-only-postgres` release check proves that behavior with a
  rollback-only verifier row.
- `server/db/production-role-bootstrap.sql` is the idempotent PostgreSQL role and
  grant runbook for `DB_OWNER_ROLE`, `DB_MIGRATION_ROLE`, `DB_RUNTIME_ROLE`, and
  `DB_BACKUP_ROLE`, and `DB_RESTORE_ROLE`. It keeps the backup credential
  `NOBYPASSRLS`, forces RLS on tenant-scoped tables, and grants full
  logical-export visibility through the explicit
  `digentra_backup_full_logical_backup_select` RLS policy.
- AI job submission, synchronous `/api/generate-resource` calls, data export
  requests, data retention runs, report export requests, roster sync job
  upserts, roster sync job runs, assignment delivery updates, assignment LMS
  syncs, LMS sync retries, invitation creation, direct IdP directory syncs, IdP
  directory sync job upserts, IdP directory sync job runs, and IdP directory
  event retries require an `Idempotency-Key` header. PostgreSQL stores only
  tenant, operation, key, request hash, response body, and processing lock state
  in
  `enterprise_api_idempotency_keys`; duplicate completed requests replay the
  cached response with `x-digentra-idempotency-replayed: true`, conflicting
  payloads fail with 409, and active in-flight keys fail closed with 423.
  Migration `027_validate_api_idempotency_request_hash.sql` validates
  `enterprise_api_idempotency_keys_request_hash_check`, and the
  `api-idempotency-request-hash-postgres` gate proves `request_hash` values must
  be canonical SHA-256 hex digests before release. Migration
  `099_event_replay_json_secret_boundary.sql` also validates
  `enterprise_api_idempotency_keys_response_secret_boundary_check`, so replay
  response JSON is recursively checked by
  `digentra_jsonb_has_sensitive_key(response_body)` before release.
- `ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod npm run db:prune-idempotency -- --dry-run`
  previews expired completed/failed idempotency records before deletion. Use
  `--tenant-id=tenant_prod` only as an explicit operator override and `--apply`
  only from an approved maintenance run; the script ignores public Expo tenant
  identifiers, deletes in tenant-scoped batches with `FOR UPDATE SKIP LOCKED`,
  and writes
  `work/api-idempotency-prune-report.json`.
- `npm run smoke:enterprise-config` proves production boot fails for unsafe
  config, validates CORS/security headers, and verifies demo-session bootstrap is
  blocked in production.
- `npm run smoke:enterprise-route-auth-boundary` proves protected enterprise API
  routes reject missing sessions, missing/invalid signed session proofs, and
  conflicting actor headers under strict auth settings before model or mutation
  work can run.
- `.github/workflows/enterprise-readiness.yml` bootstraps separated PostgreSQL
  runtime, migration, backup, restore, and owner roles against a PostgreSQL
  service, runs the PostgreSQL release gate with those role URLs,
  `DATABASE_ROLE_DRILL_URL`, `REQUIRE_DB_ROLE_DRILL=true`, and `DB_*_ROLE`
  variables, and uploads readiness JSON reports.

## Rollback Rules

- Application rollback is deployment-artifact rollback: promote the previous
  known-good API/web artifact.
- Cloudflare Worker rollback is version rollback, not ad hoc DNS editing. The
  protected release manifest must capture the active previous Worker version
  from `wrangler deployments status --json`, the signed candidate bundle version,
  the production route pattern, the exact rollback command, and post-rollback
  live edge/runtime E2E verification commands before promotion is allowed.
- Database rollback is forward-only in production. Ship a corrective migration
  instead of editing applied migrations.
- Keep migrations backward-compatible across rolling deploys. Existing and new
  API versions may run at the same time during rollout.
- A Worker rollback after a database migration is allowed only when the
  migration was backward-compatible with the previous Worker version and the
  protected database release evidence packet has already proven encrypted
  backup, restore drill, promotion evidence, and operations archive freshness.
- Disable risky behavior through server-side policy/config first, then roll back
  code if the policy change does not restore service health.
- For AI provider incidents, prefer model policy rollback or credential
  disablement first when the issue is isolated to a model, provider, cost
  policy, or safety policy.
- AI safety incidents must run the evaluation regression harness, attach failing
  cases to the incident record, capture provider observability, then choose
  provider failover, model policy rollback, or credential disablement based on
  blast radius.
