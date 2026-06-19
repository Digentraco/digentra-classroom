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
- `docs/enterprise-cloudflare-production.md` is the production hardening runbook
  for WAF policy, rate limits, Worker preview smoke, Hyperdrive decisioning, and
  deployment provenance.
- The web/mobile web bundle can be served behind Cloudflare with
  `EXPO_PUBLIC_API_BASE_URL` pointing at the API origin.
- Native iOS and Android releases are governed by
  `docs/enterprise-mobile-release.md`, `app.json`, and `eas.json`.
- The current API is an Express/Node service. Deploy it as a Node runtime behind
  Cloudflare, or add a dedicated Worker-compatible adapter before moving API
  execution into Workers.
- If API execution later moves into Workers and connects directly to managed
  PostgreSQL, use Cloudflare Hyperdrive for the Postgres connection path instead
  of opening raw database connections from arbitrary edge locations.
- PostgreSQL remains the primary data plane for tenants, audit trails, AI jobs,
  media metadata, assignments, governance, and operational records.
- Production app/Cloudflare environments must run with
  `ENTERPRISE_STATE_BACKEND=postgres`; runtime startup fails closed instead of
  serving enterprise traffic from the local file backend.
- Do not move tenant state to D1/KV/R2 as a shortcut. Use Cloudflare storage only
  for edge/cache/object concerns after the Postgres source-of-truth path is
  preserved.
- OpenAI and fal.ai credentials stay server-side. No secret belongs in an
  `EXPO_PUBLIC_` variable or bundled frontend asset.
- AI provider credential rotation must go through the secured
  `/api/enterprise/ai/provider-credentials` path with `rotateFromCredentialId`.
  The old credential is disabled in the same transaction and the new credential
  records rotation lineage for audit and rollback review.
  Migrations `029_validate_ai_provider_credential_integrity.sql` and
  `030_harden_ai_provider_credential_hash_integrity.sql` validate provider
  credential secret references, encrypted-secret hash metadata, disabled
  credential timestamps, rotation lineage, and JSON payload shape; the
  `ai-provider-credential-integrity-postgres` live gate proves malformed
  provider credential rows are rejected inside PostgreSQL before release.
- AI model configs must preserve non-empty provider/model/display identity,
  object-shaped capabilities/safety/cost policy JSON, explicit approved-model
  safety and monthly budget evidence, nonnegative integer cost policy values,
  and no top-level secret material in persisted model policy. Migration
  `038_validate_ai_model_config_integrity.sql` validates
  `enterprise_ai_model_configs_identity_present_check`,
  `enterprise_ai_model_configs_policy_json_shape_check`,
  `enterprise_ai_model_configs_approved_policy_evidence_check`,
  `enterprise_ai_model_configs_cost_policy_numeric_check`, and
  `enterprise_ai_model_configs_secret_boundary_check`; the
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
  `enterprise_webhook_events_failed_error_check`; the
  `webhook-event-integrity-postgres` live gate proves malformed webhook replay
  ledger rows are rejected before promotion.
- Policy decision ledgers must keep non-empty action and external audit identity,
  non-empty reason evidence, object context, and consistent effect/severity and
  allow/approval context semantics. Migration
  `036_validate_policy_decision_integrity.sql` validates
  `enterprise_policy_decisions_identity_present_check`,
  `enterprise_policy_decisions_json_evidence_check`, and
  `enterprise_policy_decisions_effect_context_check`; the
  `policy-decision-integrity-postgres` live gate proves malformed authorization
  decision rows are rejected before promotion.
- Integration ledgers must keep non-empty external and provider identity, object
  config, config/status consistency, connected integration evidence, and no
  top-level secret material in persisted config. Migration
  `037_validate_integration_integrity.sql` validates
  `enterprise_integrations_identity_present_check`,
  `enterprise_integrations_config_status_check`,
  `enterprise_integrations_connected_config_check`, and
  `enterprise_integrations_secret_boundary_check`; the
  `integration-integrity-postgres` live gate proves malformed integration rows
  are rejected before promotion.
- Session lifecycle ledgers must keep non-empty device identity, object
  metadata, monotonic created/last-seen/expiry timestamps, revoked timestamp
  semantics, and session policy exception review evidence in operational
  records. Migration `039_validate_session_lifecycle_integrity.sql` validates
  `enterprise_sessions_identity_present_check`,
  `enterprise_sessions_time_order_check`,
  `enterprise_sessions_status_timestamp_check`, and
  `enterprise_session_policy_exception_payload_check`; the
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
  role grant, invitation, and access review rows are rejected before promotion.
- Roster/classroom lifecycle ledgers must keep classroom identity fields
  non-empty, JSON shapes bounded, lifecycle timestamps monotonic, and roster
  import/sync operational records aligned to payload identity/status evidence
  without persisted secrets. Migration
  `041_validate_roster_classroom_lifecycle_integrity.sql` validates
  `enterprise_classrooms_identity_payload_check`,
  `enterprise_classrooms_lifecycle_timestamp_check`, and
  `enterprise_operational_records_roster_lifecycle_payload_check`; the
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
  promotion.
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
- AI job webhook URLs and AI outbox webhook delivery must pass the backend
  outbound integration allowlist. Production uses DNS-only
  `ENTERPRISE_INTEGRATION_ALLOWED_HOSTS`, rejects local/IP literal/non-HTTPS
  destinations, and keeps route errors generic for denied outbound targets.
  Migration `028_validate_outbox_dispatch_state_machine.sql` validates
  `enterprise_outbox_events_attempts_nonnegative` and
  `enterprise_outbox_events_state_timestamps_check`; the
  `outbox-dispatch-state-postgres` gate proves malformed dispatch states cannot
  enter the outbox ledger before release. Migrations
  `053_prune_outbox_smoke_tenants.sql` and
  `054_force_prune_outbox_smoke_tenants.sql` prune synthetic
  `tenant_outbox_smoke_%` rows even when tenant RLS is forced, and
  `outbox-smoke-tenant-hygiene-postgres` blocks promotion if the outbox
  dispatcher smoke leaves active test tenants behind.
- OpenAI and fal.ai adapters must use the provider resilience policy:
  `AI_PROVIDER_TIMEOUT_MS`, `AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD`,
  `AI_PROVIDER_CIRCUIT_WINDOW_MS`, and `AI_PROVIDER_CIRCUIT_OPEN_MS`.
  Provider raw responses and repository failure messages are redacted before
  they are persisted in AI job metadata.
- Automatic provider failover must be explicitly configured with
  `AI_PROVIDER_FAILOVER_ENABLED` and `AI_PROVIDER_FAILOVER_MAX_ATTEMPTS`. The
  API only fails over non-explicit provider requests, records redacted attempt
  metadata, and keeps pinned provider requests pinned for deterministic audits.
- AI provider operations must expose the secured
  `/api/enterprise/ai/provider-observability` path for tenant-scoped SLA,
  latency, failure-rate, and cost-anomaly review before production traffic is
  expanded.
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
- `DATABASE_BACKUP_ENCRYPTION_KEY` supplied by the deployment secret manager
- `DATABASE_RESTORE_URL` supplied by the deployment secret manager for restore
  drill jobs only; it should point at a maintenance database, not the primary
  application database
- `DATABASE_ROLE_DRILL_URL` supplied by the deployment secret manager for
  rollback-only verification jobs that create disposable PostgreSQL roles; it
  must not be used by runtime application traffic
- `REQUIRE_DB_ROLE_DRILL=true`
- `DATABASE_SSL=true` and `DATABASE_SSL_REJECT_UNAUTHORIZED=true`
- `DB_RUNTIME_ROLE`, `DB_MIGRATION_ROLE`, `DB_OWNER_ROLE`, and
  `DB_BACKUP_ROLE`, and `DB_RESTORE_ROLE` are distinct PostgreSQL roles;
  `DATABASE_URL` must authenticate as `DB_RUNTIME_ROLE`,
  `DATABASE_MIGRATION_URL` as `DB_MIGRATION_ROLE`, `DATABASE_BACKUP_URL` as
  `DB_BACKUP_ROLE`, and `DATABASE_RESTORE_URL` as `DB_RESTORE_ROLE`
- `OPENAI_API_KEY` and `FAL_KEY` supplied by the deployment secret manager
- `AI_PROVIDER_ORDER=openai,fal`
- `AI_DEFAULT_TEXT_PROVIDER=openai`
- `AI_DEFAULT_MEDIA_PROVIDER=fal`
- `AI_PROVIDER_TIMEOUT_MS`, `AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD`,
  `AI_PROVIDER_CIRCUIT_WINDOW_MS`, and `AI_PROVIDER_CIRCUIT_OPEN_MS` are
  positive integers tuned for the production provider SLA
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
- `ALLOW_DEMO_GENERATION=false`
- `ALLOW_ROLE_OVERRIDE=false`
- `REQUIRE_TENANT_HEADER=true`
- `REQUIRE_ENTERPRISE_SESSION=true`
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
- `npm run verify:enterprise-production-config:env` checks the currently loaded
  production environment and rejects placeholder secret values.
- `npm run verify:enterprise-security-baseline` checks
  `docs/enterprise-security-baseline.md`, the current OWASP coverage baseline,
  the enterprise delivery ledger, and the continuity rule that must be updated
  before material database, backend, frontend, mobile, Cloudflare, or CI/CD
  changes are committed.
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
- `npm run verify:enterprise-integration-allowlist` checks the shared outbound
  integration URL validator, AI job webhook submission, AI outbox webhook
  delivery, safe route error behavior, production env contract, and this
  deployment runbook.
- `npm run verify:enterprise-ai-provider-resilience` checks OpenAI/fal.ai
  timeout behavior, circuit-breaker policy, raw provider response redaction,
  repository error redaction, production env contract, and this deployment
  runbook.
- `npm run verify:enterprise-ai-provider-observability` checks provider SLA
  observability, cost anomaly alerts, model policy rollback controls, shared
  web/mobile API contracts, production readiness wiring, and this deployment
  runbook.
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
- `npm run verify:mobile-release` checks Expo/EAS mobile release identity,
  public runtime config, and secret boundaries.
- `ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://digentra_app:<secret>@... DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@... DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@... DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@... DATABASE_ROLE_DRILL_URL=postgres://digentra_admin:<secret>@... REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run verify:enterprise:postgres`
  is the local release gate for PostgreSQL-backed enterprise readiness. In
  production mode, the live database role check requires the connected runtime
  role to match `DB_RUNTIME_ROLE` and to be non-superuser, non-`BYPASSRLS`,
  non-`CREATEROLE`, and not an owner of tenant-scoped tables without forced RLS.
  When all `DB_*_ROLE` variables are configured, the same live gate also checks
  production grant drift across role attributes, migration owner membership,
  application object ownership, runtime DML grants, backup read-only grants, and
  database/schema privileges, plus backup RLS full-export policy drift for every
  tenant-scoped RLS table. `DATABASE_ROLE_DRILL_URL` is used only for the
  rollback-only disposable role drill that proves the grant-drift evaluator
  detects real PostgreSQL catalog drift. `DATABASE_BACKUP_ENCRYPTION_KEY`,
  `DATABASE_PITR_ENABLED`, `DATABASE_WAL_ARCHIVE_ENABLED`,
  `DATABASE_PITR_RPO_MINUTES`, `DATABASE_PITR_RTO_MINUTES`,
  `DATABASE_BACKUP_RETENTION_DAYS`,
  `DATABASE_RESTORE_DRILL_CADENCE_DAYS`, and
  `DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES` are required because the
  release gate restores from an encrypted logical backup manifest and must prove
  managed PITR, WAL archival, retention, fresh evidence pairing, and recovery
  objectives instead of using a plaintext backup shortcut. `DB_LOCK_TIMEOUT_MS`,
  `DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`, `DB_MIGRATION_LOCK_TIMEOUT_MS`,
  `DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`, and
  `DB_MIGRATION_STATEMENT_TIMEOUT_MS` keep runtime and migration sessions from
  waiting indefinitely on locks or idle transactions during promotion.
- CI runs that same PostgreSQL profile with dummy CI-only role passwords created
  during the workflow from `server/db/production-role-bootstrap.sql`. Production
  must source equivalent role credentials from the deployment secret manager or
  managed database role configuration; do not reuse CI fixture passwords outside
  the ephemeral PostgreSQL service.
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
  item passed with unique check names plus summary counts present and matching the item list; fixed numeric `summary.passed`
  thresholds are not enough for production approval.
  Restore drill evidence must also include `restoreDrill.nextDueAt`, derived
  from `DATABASE_RESTORE_DRILL_CADENCE_DAYS`; the gate rejects missing,
  mismatched, or overdue restore drill cadence evidence before production
  approval.
  Every packet artifact must also carry matching `releaseProvenance` for the
  same source revision, package-lock digest, dirty-worktree state, and CI run
  identity before production approval. The promotion report must also create a
  `work/database-promotion-evidence-history/` snapshot with create-only
  overwrite protection so prior promotion decisions are not overwritten by
  later reruns.
  Release owners must confirm
  `DATABASE_BACKUP_ENCRYPTION_KEY`, `DB_RUNTIME_ROLE`, `DB_MIGRATION_ROLE`,
  `DB_BACKUP_ROLE`, `DB_RESTORE_ROLE`, `DATABASE_ROLE_DRILL_URL`, and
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
- `DATABASE_RESTORE_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=<secret> npm run db:restore-drill -- --manifest=work/database-backups/latest.manifest.json --require-encrypted-backup`
  creates a disposable restore database, runs `pg_restore` in a single
  transaction, verifies restored migrations/RLS/extensions, and drops the
  restore database. Production restore drills reject plaintext backup flags,
  local backup creation, and retained restore databases. The generated restore
  report is redacted at source so connection strings, credentials, absolute
  paths, database endpoint details, disposable restore database suffixes, and
  `pg_restore` stderr secrets are not persisted as release evidence.
- `DATABASE_URL=postgres://... DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 npm run db:archive-ops-evidence`
  archives the latest backup/restore drill manifests into PostgreSQL
  operational evidence records for trust, continuity, and procurement read
  models. The archive step rejects stale or unpaired evidence, plaintext
  restores, and restore drills that leave temporary plaintext behind.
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
  digest constraints to be PostgreSQL `convalidated=true` before promotion.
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
  `audit-log-append-only-postgres` release check proves that behavior with a
  rollback-only verifier row.
- `server/db/production-role-bootstrap.sql` is the idempotent PostgreSQL role and
  grant runbook for `DB_OWNER_ROLE`, `DB_MIGRATION_ROLE`, `DB_RUNTIME_ROLE`, and
  `DB_BACKUP_ROLE`, and `DB_RESTORE_ROLE`. It keeps the backup credential
  `NOBYPASSRLS`, forces RLS on tenant-scoped tables, and grants full
  logical-export visibility through the explicit
  `digentra_backup_full_logical_backup_select` RLS policy.
- AI job submission requires an `Idempotency-Key` header. PostgreSQL stores only
  tenant, operation, key, request hash, response body, and processing lock state
  in `enterprise_api_idempotency_keys`; duplicate completed requests replay the
  cached response with `x-digentra-idempotency-replayed: true`, conflicting
  payloads fail with 409, and active in-flight keys fail closed with 423.
  Migration `027_validate_api_idempotency_request_hash.sql` validates
  `enterprise_api_idempotency_keys_request_hash_check`, and the
  `api-idempotency-request-hash-postgres` gate proves `request_hash` values must
  be canonical SHA-256 hex digests before release.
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
- `.github/workflows/enterprise-readiness.yml` bootstraps separated PostgreSQL
  runtime, migration, backup, restore, and owner roles against a PostgreSQL
  service, runs the PostgreSQL release gate with those role URLs,
  `DATABASE_ROLE_DRILL_URL`, `REQUIRE_DB_ROLE_DRILL=true`, and `DB_*_ROLE`
  variables, and uploads readiness JSON reports.

## Rollback Rules

- Application rollback is deployment-artifact rollback: promote the previous
  known-good API/web artifact.
- Database rollback is forward-only in production. Ship a corrective migration
  instead of editing applied migrations.
- Keep migrations backward-compatible across rolling deploys. Existing and new
  API versions may run at the same time during rollout.
- Disable risky behavior through server-side policy/config first, then roll back
  code if the policy change does not restore service health.
- For AI provider incidents, prefer model policy rollback or credential
  disablement first when the issue is isolated to a model, provider, cost
  policy, or safety policy.
- AI safety incidents must run the evaluation regression harness, attach failing
  cases to the incident record, capture provider observability, then choose
  provider failover, model policy rollback, or credential disablement based on
  blast radius.
