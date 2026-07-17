# Enterprise PostgreSQL Foundation

Digentra Classroom uses PostgreSQL as the primary enterprise system of record.
Cloudflare can still host edge/API surfaces, but tenant data, audit trails,
resources, assignments, model jobs, integrations, and media metadata are modeled
in normal PostgreSQL first.

## Runtime

- `DATABASE_URL` points at the primary PostgreSQL database.
- `DATABASE_MIGRATION_URL` points at the migration credential and is used by
  `npm run db:migrate` and live readiness migration checks when configured.
- `DATABASE_BACKUP_URL` points at the read-only logical backup credential used
  by `npm run db:backup` and `npm run db:backup:encrypted`.
- `DATABASE_BACKUP_ENCRYPTION_KEY` is required for production encrypted logical
  backup exports.
- `DATABASE_RESTORE_ADMIN_URL` points at a controlled provider/admin PostgreSQL
  credential used only by `npm run db:restore-drill` to create and drop
  disposable restore databases.
- `DATABASE_RESTORE_URL` points at the restore credential used by
  `npm run db:restore-drill` to connect to the disposable database and execute
  restore verification after the admin credential creates it.
- `DATABASE_ROLE_DRILL_URL` points at a verification-only PostgreSQL credential
  that can create disposable roles for the rollback-only production role drill.
  Runtime traffic must never use this credential.
- Local development can start PostgreSQL with
  `docker compose --profile local-dev up -d postgres`; the compose project is
  `digentra-classroom-local`, exposes Postgres only on
  `127.0.0.1:5432:5432`, carries `local-development-only` / `production:
  forbidden` labels, and is verified by
  `npm run verify:enterprise-local-postgres-compose` so production database or
  provider secrets cannot be introduced into the local compose profile.
- `DATABASE_SSL=true` should be used for hosted production databases.
- `DB_POOL_MAX`, timeouts, and `DB_APPLICATION_NAME` tune the Node API pool.
- Production separates database duties:
  `DB_RUNTIME_ROLE` is the only role used by `DATABASE_URL`, while
  `DB_MIGRATION_ROLE` applies migrations, `DB_OWNER_ROLE` owns schema objects,
  `DB_BACKUP_ROLE` reads backup exports through `DATABASE_BACKUP_URL`,
  `DB_RESTORE_ROLE` performs disposable restore verification through
  `DATABASE_RESTORE_URL`, and the separate `DATABASE_RESTORE_ADMIN_URL` handles
  create/drop of the disposable database so `DB_RESTORE_ROLE` remains
  `NOCREATEDB`.
  `REQUIRE_DB_ROLE_DRILL=true` makes the release gate fail if the rollback-only
  production role drill cannot create disposable roles through
  `DATABASE_ROLE_DRILL_URL`.
  The runtime role must not be a superuser, must not have `BYPASSRLS` or
  `CREATEROLE`, and must not own tenant-scoped tables unless forced RLS is
  deliberately enabled.
- Production role bootstrap and grant reconciliation live in
  `server/db/production-role-bootstrap.sql`.
- Migrations are applied with `npm run db:migrate`.
- Migration status is checked with `npm run db:migrate:status`.
- Database readiness is checked with `npm run db:verify`.
- Runtime `/ready` database readiness checks PostgreSQL migration count,
  dirty migration history, tenant-scoped RLS, forced-RLS, policy posture, pool
  saturation, and statement-timeout posture before reporting the API ready.
- Production `/ready` and `/metrics` responses redact database names, runtime
  role names, raw database errors, and tenant table names while preserving
  failure codes and posture counts for operations.
- Local logical backup export is created with `npm run db:backup`.
- Encrypted logical backup export is created with `npm run db:backup:encrypted`.
- Logical backup restore drill is run with `npm run db:restore-drill`.
- Database backup/restore evidence is archived into PostgreSQL operational
  records with `npm run db:archive-ops-evidence`.
- Database operations evidence archival redacts connection strings, credentials,
  local absolute paths, database host names, source database names, raw
  stdout/stderr, and disposable restore database names before evidence is stored
  in PostgreSQL or written to archive reports.
- Local/live PostgreSQL readiness, schema restore drill, and import idempotency
  are checked with the role-profile command:
  `DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@127.0.0.1:5432/postgres DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@127.0.0.1:5432/postgres DATABASE_ROLE_DRILL_URL=postgres://digentra:<secret>@127.0.0.1:5432/digentra_classroom REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run db:verify:live`.
- The checked-in local `.env` keeps PostgreSQL URLs passwordless and keeps
  `LOCAL_POSTGRES_*_PASSWORD` / `DATABASE_BACKUP_ENCRYPTION_KEY` empty so the
  high-confidence secret scanner remains fail-closed. For Desktop/local
  verification, the wrapper materializes localhost-only defaults in child
  process environment variables; first reconcile role passwords with
  `node scripts/dev/run-with-local-postgres-env.mjs -- node scripts/dev/bootstrap-local-postgres-role-passwords.mjs`,
  then run local live gates through the same process-only env wrapper, for
  example `node scripts/dev/run-with-local-postgres-env.mjs -- npm run
  db:verify:live` or `node scripts/dev/run-with-local-postgres-env.mjs -- node
  scripts/verify/enterprise-production-readiness.mjs --include-postgres
  --include-audit`.
- For managed PostgreSQL environments such as the DigitalOcean production
  candidate, use `npm run verify:enterprise-database-promotion-evidence:refresh`
  instead of the localhost wrapper. That command reads `.env` only for the child
  process, requires every database promotion URL/key/role variable, ignores
  process-control keys from the file, refuses dirty worktrees unless
  `--allow-dirty` is passed for diagnostics, and refreshes the live verifier,
  production readiness report, completion report, encrypted backup, encrypted
  restore drill, database operations archive, AI operations archive, and final
  promotion evidence report as one ordered release packet.
- CI bootstraps the local PostgreSQL service with
  `server/db/production-role-bootstrap.sql`, assigns dummy CI-only passwords to
  `digentra_app`, `digentra_migrator`, `digentra_backup`, and
  `digentra_restore`, and runs the release gate with separate runtime,
  migration, backup, restore, restore-admin, and role-drill URLs plus
  `REQUIRE_DB_ROLE_DRILL=true` and all `DB_*_ROLE` variables. This makes
  `live-database-role-contract`, `live-production-grant-drift`,
  `backup-rls-policy-drift`, and `disposable-production-role-drill` pass or
  fail in CI instead of remaining skipped.
- The full enterprise PostgreSQL release gate is
  `ENTERPRISE_STATE_BACKEND=postgres ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@127.0.0.1:5432/postgres DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@127.0.0.1:5432/postgres DATABASE_ROLE_DRILL_URL=postgres://digentra:<secret>@127.0.0.1:5432/digentra_classroom REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run verify:enterprise:postgres`;
  it runs unit tests, static enterprise readiness checks, live PostgreSQL
  migration/restore/import verification, encrypted logical backup restore drill,
  Postgres-backed AI provider governance, job ledger, policy preflight, media
  lifecycle, outbox dispatcher, AI operations smoke, and the PostgreSQL-backed
  web UI E2E smoke. The generated production readiness report must expose
  `databasePromotionEligibility`: file-backed runs are not eligible, live
  PostgreSQL prerequisite reports remain evidence-pending, and database
  promotion is approved only after the promotion evidence packet passes.
- The existing file-backed state is imported with `npm run db:import-state`.
  Enterprise state import, identity mirroring, and operational-record snapshot
  sync commit as one PostgreSQL transaction, so a projection failure rolls back
  the whole import instead of leaving partially imported tenant state.
  Full-snapshot import also soft-deletes active current-state rows missing from
  the imported snapshot for assignments, submissions, resources, templates, and
  integrations while leaving append-only audit, AI job, and policy-decision
  ledgers intact.
- `ENTERPRISE_STATE_BACKEND=file` keeps the local JSON repository active.
- `ENTERPRISE_STATE_BACKEND=postgres` rebuilds the enterprise read snapshot from
  PostgreSQL tables and operational-record rows. The file-backed state remains
  the local read-only seed/import source and rollback path, not the authoritative runtime
  read model or production mutation store; it is not the authoritative runtime.
- Production runtime fails closed if `APP_ENV=production`,
  `CLOUDFLARE_ENV=production`, or a Cloudflare production deploy attempts to use
  `ENTERPRISE_STATE_BACKEND=file`; mirror paths are transition import/sync
  bridges, not a production source of truth.
- The file-backed state store also checks the same backend authority before
  `loadState` or `updateState`. In production/PostgreSQL mode local-state reads
  can still feed explicit import/read-model bootstrap logic only when the state
  file already exists, but `updateState` fails closed so direct local-state
  mutations cannot bypass PostgreSQL-authoritative write paths. A missing or
  corrupt local state file in production/PostgreSQL mode fails closed instead of
  creating a fresh JSON state or restoring a backup automatically; operators
  must use PostgreSQL authority, the explicit import pipeline, or a reviewed
  restore workflow.
- PostgreSQL read models resolve tenant authority from server-side
  `ENTERPRISE_RUNTIME_TENANT_ID` or the authoritative base snapshot, never from
  public frontend `EXPO_PUBLIC_*` tenant identifiers.
- PostgreSQL snapshot hydration requires a database-backed root user or owner
  row with valid role assignments. If that authority is missing, the read model
  fails closed instead of returning the JSON seed user as a silent fallback.
- Tenant and root-user core fields are PostgreSQL-authoritative during snapshot
  hydration. Tenant plan, status, billing status, primary domain, data region,
  seat/student limits, contract start, and renewal come from PostgreSQL tenant
  columns/settings without spreading `baseSnapshot.tenant`; root user email and
  workspace mode come from PostgreSQL user columns/metadata instead of JSON seed
  fallbacks.
- Tenant settings-backed snapshot fields are PostgreSQL-authoritative during
  hydration. Branding, export policy, launch operations policy, security
  policy, and SSO configuration resolve from `enterprise_tenants.settings` and
  fail closed when that PostgreSQL authority is missing or malformed instead of
  falling back to `baseSnapshot`.
- Compliance policies are PostgreSQL operational-record authoritative during
  hydration. Policy rules resolve from `compliance_policy` operational records,
  must include valid identity/action/effect/status/severity fields, and no
  longer fall back to seed `baseSnapshot.compliancePolicies` when records are
  absent or malformed.
- Operational singleton fields are PostgreSQL operational-record authoritative
  during hydration. Analytics, customer success plan, implementation summary,
  launch readiness, plan usage, and tenant health resolve from the
  operational-record snapshot patch and fail closed when missing or malformed
  instead of falling back through `baseSnapshot`.
- PostgreSQL snapshot hydration no longer spreads the JSON base snapshot.
  Operational collections resolve through typed operational-record collection
  authority, PostgreSQL/tenant-setting fields are assigned explicitly, and the
  role-permission matrix is an operational-record collection with structural
  validation instead of a JSON seed fallback.
- Role-permission hydration is PostgreSQL operational-record authoritative.
  Migration `059_role_permission_operational_record_type.sql` adds the
  `role_permission` record type plus `enterprise_role_permission_payload_check`
  so owner lock, role names, labels, descriptions, and known permissions are
  enforced before role matrices can feed runtime authorization.
- LMS integration hydration is PostgreSQL-authoritative. Integration id, status,
  name, and description resolve from `enterprise_integrations` row/config data
  without spreading config over JSON seed fallback payloads; row status is
  whitelisted and must not conflict with any stored config status.
- AI safety evaluations and policy decisions are PostgreSQL-authoritative during
  snapshot hydration. AI safety status, risk, flags, review requirement,
  model-provider, prompt-policy, fingerprint, and source-topic fields come from
  PostgreSQL job columns, output, input, or metadata instead of JSON seed
  evaluation fallbacks. Policy decisions resolve action, effect, actor, entity,
  rule IDs, reasons, created-at, and approval booleans from PostgreSQL
  columns/context, and fail closed when boolean authority conflicts with the
  normalized effect.
- Staff users and sessions also require valid PostgreSQL role joins during
  snapshot hydration. Role data is not reconstructed from JSON staff defaults or
  session metadata when the database role authority is absent.
- Staff and student roster hydration does not use base snapshot teacher/student
  fallback payloads. Staff email, staff/student status, student grade level,
  student classroom, activity counters, organization unit, deprovisioned
  timestamp, and deprovision metadata come from PostgreSQL user columns or
  PostgreSQL user metadata; deprovisioned roster records require
  `enterprise_users.deprovisioned_at`. This is pinned by executable mapper
  behavior: teacher/student fixture rows with stale JSON fallback-shaped
  metadata hydrate from PostgreSQL row authority, while missing PostgreSQL email
  or required student metadata fails closed.
- Template ownership also requires a PostgreSQL owner join during hydration. A
  nulled or missing `owner_user_id` fails closed instead of reconstructing
  `createdById` from the JSON template payload or seed snapshot.
- Template metadata and resource authority also come from PostgreSQL columns or
  the PostgreSQL template/governance payload. Hydration no longer spreads the
  base snapshot or uses seed template fallback data for title, version,
  resource, resource type, subject, grade band, governance status, approved
  flag, usage count, tags, created-at, owner id, or owner display name; missing
  or malformed authority fails closed.
- Assignment resources also require the PostgreSQL `resource_id` relationship to
  resolve to a live resource row. Missing/deleted resources fail closed instead
  of reconstructing assignment content from JSON assignment payloads or seed
  snapshots.
- Assignment resource type is derived from the linked PostgreSQL resource
  projection input. Invalid or missing resource-type authority fails closed
  instead of restoring `resourceType` from JSON assignment payloads or seed
  snapshots.
- Assignment hydration does not spread base snapshot assignments or
  `legacyAssignment` payloads into PostgreSQL read models. Assignment id, title,
  status, delivery status, classroom, due date, visibility, delivery readiness,
  completion rate, linked resource, organization unit, approval/policy/rubric,
  and LMS fields are explicit PostgreSQL column/settings/resource authority;
  stale delivery telemetry, score summaries, source-template metadata, or other
  unprojected JSON fields remain absent instead of being restored from seed
  snapshots.
- Assignment lifecycle fields follow
  `enterprise_assignments_delivery_lifecycle_check`: `dueAt` comes from
  PostgreSQL `due_at`, and assignment/submission `classroomId` comes from
  PostgreSQL assignment settings. Missing values fail closed instead of being
  restored from JSON assignment/submission payloads or seed snapshots.
- Assignment delivery settings also follow the same lifecycle constraint:
  `studentVisible`, `deliveryReadiness`, and `studentCompletionRate` come from
  PostgreSQL assignment settings. Missing or malformed values fail closed
  instead of being restored from JSON assignment payloads or seed snapshots.
- Assignment optional settings such as approval, policy-decision, standards,
  rubric, and LMS metadata also come only from PostgreSQL assignment settings.
  Missing optional values remain absent, while malformed values fail closed
  instead of being restored from JSON assignment payloads or seed snapshots.
- Assignment organization units stay optional only when PostgreSQL has no
  `organization_unit_id` relationship. If the relationship exists but the join
  cannot resolve an external key, hydration fails closed instead of restoring
  `organizationUnitId` from JSON assignment payloads or seed snapshots.
- Submission relationships require PostgreSQL assignment and student joins, and
  reviewed/returned submissions also require reviewer authority. Missing
  database joins fail closed instead of reconstructing `assignmentId`,
  `studentId`, or `reviewedById` from JSON submission payloads or seed snapshots.
- Submission lifecycle fields follow
  `enterprise_student_submissions_review_lifecycle_check`: submitted, reviewed,
  and returned submissions derive response text, submitted/reviewed timestamps,
  review score, max score, returned feedback, rubric scores, reviewed-by display
  name, and returned-at from PostgreSQL response/feedback/timestamp columns and
  joined reviewer data. Missing or malformed lifecycle authority fails closed
  instead of restoring those fields from JSON submission payloads or seed
  snapshots. Migration `087_import_snapshot_orphan_lifecycle.sql` adds
  `deleted_at` lifecycle authority to submissions and integrations, and
  migrations `088_import_snapshot_orphan_active_indexes.sql` and
  `089_import_snapshot_integration_active_index.sql` add active partial indexes
  so import/mirror orphan reconciliation does not turn active read paths into
  tenant-wide scans.
- Learning JSON payloads are also protected by
  `093_learning_json_secret_boundary.sql`: resource template `template` and
  `governance`, generated resource `input`, `content`, and `governance`,
  assignment `settings`, and student submission `response` and `feedback` must
  not contain nested credential, token, API key, webhook secret, private key,
  authorization/cookie, or nonempty raw-claims keys. The shared
  `digentra_jsonb_has_sensitive_key` function is validated by the
  `learning-delivery-lifecycle-integrity-postgres` live gate, so runtime mirror
  and full-snapshot import JSON must be sanitized before PostgreSQL accepts it.
- PostgreSQL read-model hydration runs inside `BEGIN READ ONLY` transactions so
  query paths cannot accidentally mutate projection tables while assembling API
  read models.
- Composite identity, governance, learning, generated-resource, and operational
  projections run as one PostgreSQL unit of work. Nested projection helpers
  accept the active `PoolClient` explicitly instead of relying on ambient
  transaction reuse, so a failed downstream projection rolls back the full
  snapshot projection instead of leaving partially updated read models.
- Tenant admin mutations for workspace mode, plan, branding, export policy, and
  security policy mirror their resulting snapshot into PostgreSQL when the
  Postgres backend is enabled.
- Data governance workflows mirror data export requests, data retention runs,
  and data subject requests into PostgreSQL operational records when the
  Postgres backend is enabled.
- Identity and roster mutations mirror organization units, users, roles,
  classrooms, sessions, invitations, access reviews, and audit log entries into
  PostgreSQL when the Postgres backend is enabled.
- Learning mutations mirror generated resources, templates, assignments, student
  submissions, and audit evidence into PostgreSQL when the Postgres backend is
  enabled.
- Runtime resource generation writes the returned generated resource into
  `enterprise_resources` with `source=runtime:generation` and writes the paired
  AI safety evaluation into `enterprise_ai_generation_jobs`.
- Governance and operations mutations mirror LMS integrations, AI safety
  evaluation jobs, and policy decisions into PostgreSQL when the Postgres
  backend is enabled.
- Operational workflows mirror launch work orders, review tasks, LMS sync runs,
  report exports, admin notifications, roster/IdP runs, implementation evidence,
  service health, continuity, support, legal, accessibility, and customer-success
  records into PostgreSQL when the Postgres backend is enabled.

## Migration Rules

- Migration files live in `server/db/migrations`.
- Every migration must include `-- migrate:up`; `-- migrate:down` is expected
  for local recovery and test environments.
- Applied migration checksums are stored in `enterprise_schema_migrations`.
- If an applied migration file changes, the runner fails. Create a new forward
  migration instead.
- The migration runner takes a PostgreSQL advisory lock before applying or
  checking migrations. Before each pending migration starts it records
  `dirty=true` in `enterprise_schema_migrations`, flips the record to
  `dirty=false` only after the migration succeeds, and fails closed if any dirty
  migration history remains. A dirty migration means an operator must inspect
  the database state and reconcile it with a new forward corrective migration or
  an explicit migration-record repair before the next deploy proceeds.
- The migration runner also sets session guardrails before acquiring the
  advisory lock: `DB_MIGRATION_LOCK_TIMEOUT_MS`,
  `DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`,
  `DB_MIGRATION_STATEMENT_TIMEOUT_MS`, and `search_path=public`. The runtime pool
  must configure `DB_LOCK_TIMEOUT_MS`,
  `DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS`, and `DB_STATEMENT_TIMEOUT_MS` so
  API and migration sessions fail closed instead of waiting indefinitely on
  locks or idle transactions.
  These are the production lock timeout, idle-in-transaction timeout,
  migration statement timeout, and search path controls for schema changes.
- The runner also fails closed when `enterprise_schema_migrations` contains an
  unknown applied migration that is not present in `server/db/migrations`; this
  prevents production schema-history drift from being hidden by a green status
  report.
- `npm run db:verify` runs `npm run typecheck` before executing the verifier
  through `node --import tsx`, then enforces migration ordering, reversible down SQL,
  checksum uniqueness, concurrent-index transaction safety, and
  row-level-security coverage for every tenant-scoped table before the
  enterprise readiness gate can pass.
- `npm run db:verify` also enforces operational-record coverage for critical
  PostgreSQL-backed read models, including analytics, launch readiness,
  implementation summary, tenant health, and customer success singleton records.
- `npm run db:verify` enforces PostgreSQL read-model coverage for every
  `EnterpriseSnapshot` field and fails if a covered source table is missing from
  migrations or an operational-record-backed field is not wired into the
  Postgres snapshot coverage map.
- `npm run db:verify` enforces the runtime database readiness contract:
  `server/db/databaseReadiness.ts` must fail closed when `/ready` observes
  pending or dirty migrations, missing tenant-scoped tables, disabled RLS,
  missing forced RLS, missing policies, pool saturation, disabled statement
  timeout, disabled lock timeout, or disabled idle-in-transaction timeout.
- `npm run db:verify` also enforces production readiness response redaction:
  `/ready` and `/metrics` must keep database drift evidence useful without
  exposing database identifiers, runtime role names, tenant table names, or raw
  PostgreSQL error text.
- `npm run db:verify` enforces the database operations runbook contract:
  PostgreSQL backups must require `DATABASE_PITR_ENABLED=true`,
  `DATABASE_WAL_ARCHIVE_ENABLED=true`, a 15-minute RPO target, a 30-minute RTO
  target, at least 30 days of backup retention, monthly restore drills,
  immutable migration checksums, and a forward-only production rollback
  strategy.
- `npm run db:verify` also enforces the production role bootstrap contract:
  the SQL runbook must create distinct owner, migration, runtime, and backup
  roles, revoke public defaults, revoke wildcard current and future runtime DML
  privileges from `digentra_app`, restore only the explicit per-table runtime
  privilege matrix, grant read-only table/sequence access to `digentra_backup`,
  create the `digentra_backup_full_logical_backup_select` RLS policy for
  logical exports without granting `BYPASSRLS`, and the migration runner must
  support `DATABASE_MIGRATION_URL` plus `DB_OWNER_ROLE` ownership routing.
- `npm run db:verify` enforces the logical backup contract: `pg_dump` custom
  format with `--enable-row-security`, backup-role URL separation, encrypted
  AES-256-GCM output, SHA-256 manifest evidence, and a documented restore-drill
  command. Production and encrypted backup artifacts must be written under the
  managed backup evidence directories (`work/database-backups` or restore-drill
  backup staging under `work/database-restore-drills/backups`); manifests keep
  restoreable workspace-relative file paths while redacting PostgreSQL
  connection strings, credential assignments, local absolute paths,
  host/user/port details, raw source database names, and `pg_dump` stderr
  excerpts.
- `npm run verify:enterprise-backup-key-custody:env` enforces the production
  backup key custody contract before database promotion. The evidence manifest
  must prove KMS-backed backup key custody with hashed key identity, MFA-reviewed
  database/security/recovery custodians, rotation cadence and drill evidence,
  recovery ownership, break-glass review, separation of duties, digest-pinned
  source artifacts, and no raw `DATABASE_BACKUP_ENCRYPTION_KEY`, database URL,
  token, or secret material.
- `npm run db:verify` enforces the logical restore drill contract:
  `pg_restore --single-transaction`, a dedicated restore role, a disposable
  `digentra_restore_drill_*` database, restored migration/RLS evidence, and
  cleanup after the drill. In production mode, restore drills must use an
  existing encrypted backup manifest; `--allow-plaintext-backup`,
  `--create-backup`, and `--keep-database` are local-only escape hatches and
  fail closed when `APP_ENV` or `NODE_ENV` is `production`. Restore drill
  reports must also include correctness evidence: `migrationChecksumParity`
  matches every restored `enterprise_schema_migrations.checksum` row against
  the immutable migration files, `tenantSampleIntegrity` proves at least one
  restored tenant sample with hashed identifiers and linked users,
  `appSmoke` proves restored tenant-context reads work under
  `digentra_current_tenant_id()`, and `restoreTiming` records measured RTO
  within `DATABASE_PITR_RTO_MINUTES`. Database operations archival and
  promotion evidence both reject restore reports missing any of those fields.
  Restore drill
  reports also redact PostgreSQL connection strings, credential assignments,
  local absolute paths, host/user/port details, raw source database names,
  disposable target database suffixes, and `pg_restore` stderr excerpts before
  writing evidence artifacts.
- `npm run db:verify` enforces the database operations evidence contract:
  logical backup and restore drill reports must be converted into
  `continuity_backup` and `restore_drill` operational records without raw
  stdout, connection strings, credentials, local absolute paths, database host
  names, source database names, or disposable restore database names. The
  archive/prune scripts resolve row scope from `ENTERPRISE_EVIDENCE_TENANT_ID`,
  `ENTERPRISE_RUNTIME_TENANT_ID`, or explicit `--tenant-id`; public Expo tenant
  identifiers are never database operations authority.
- `npm run db:verify` enforces the data governance lifecycle contract: data
  exports, retention runs, and data subject requests must be present in the
  operational-record mirror, allowed by migrations, and backed by workflow audit,
  legal hold, resolver, status, and timestamp semantics.
- `npm run db:verify` enforces the critical tenant-query performance contract:
  assignment due lists, generated resource history, and high-volume
  data-governance operational records must have concurrent partial indexes and a
  paired rollback-only live performance gate.
- `npm run db:verify` enforces tenant relationship FK index coverage:
  migrations `060` through `083` must provide one concurrent child-side index
  per missing `(tenant_id, referenced_id)` relationship, and the live verifier
  checks `pg_constraint` plus `pg_index` for valid, ready leading-prefix
  covering indexes across all 29 composite tenant relationship foreign keys.
- `npm run db:verify:live` can apply local migrations, replay all migrations in
  an isolated restore-drill schema, run reverse migrations, and import the
  enterprise state twice to prove row counts remain idempotent.
- `npm run db:verify:live` also runs a rollback-only tenant-isolation proof with
  a non-bypass runtime role. The proof inserts two tenants and users, verifies
  tenant A cannot see or update tenant B rows, and confirms a cross-tenant insert
  is rejected by RLS.
- If `DB_RUNTIME_ROLE` is configured, `npm run db:verify:live` verifies the
  active PostgreSQL role matches it and cannot bypass or own around RLS. In
  production mode this role setting is required.
- Tenant-scoped tables are forced through row-level security with
  `021_force_tenant_rls.sql`, and both static and live readiness checks fail if
  any tenant table can bypass RLS through owner privileges.
- Backfill and data-repair migrations that must touch existing tenant rows
  under FORCE RLS must temporarily remove FORCE RLS inside the migration-owner
  unit of work, perform the repair, and restore FORCE RLS before validation or
  commit. Transactional repairs use the normal migration transaction; no-
  transaction migrations that need concurrent indexes must isolate the backfill
  in an exception-safe `DO` block that re-runs `ALTER TABLE ... FORCE ROW LEVEL
  SECURITY` before re-raising. Static readiness now pins this pattern for
  `055_harden_learning_resource_temporal_integrity.sql` and
  `084_enterprise_sessions_external_key_authority.sql`, and live readiness
  proves those migrations can repair real drift through the
  `digentra_migrator` -> `digentra_owner` path without giving runtime roles
  RLS bypass.
- If all production DB role variables are configured, `npm run db:verify:live`
  runs `live-production-grant-drift` to verify owner/runtime/migration/backup
  and restore role attributes, migration owner membership, application object
  ownership, runtime DML grants, backup read-only grants, and database/schema
  privileges against the live PostgreSQL catalog. It also verifies that every
  tenant-scoped RLS table keeps the backup role's explicit full-export policy;
  missing coverage is reported as `backup-rls-policy-drift`. In production mode
  missing role variables fail the gate.
- After applying migrations, `npm run db:verify:live` runs
  `production-role-bootstrap-reconciliation` through `DATABASE_ROLE_DRILL_URL`.
  The check replays `server/db/production-role-bootstrap.sql` against the live
  database, then verifies the backup export policy count matches the RLS table
  count before `live-production-grant-drift` and backup inventory checks run.
  This prevents newly migrated tenant tables from passing schema checks while
  missing post-migration production grants or backup RLS policies.
- The schema restore drill uses `DATABASE_MIGRATION_URL` and routes ownership
  through `DB_OWNER_ROLE`, so the application runtime role remains least
  privilege and does not need schema creation privileges. Runtime import,
  mirror, data-governance, and performance checks set transaction-local
  `app.tenant_id` before touching tenant tables, proving the RLS path under
  `digentra_app` instead of relying on owner bypass.
- With `DATABASE_ROLE_DRILL_URL` and `REQUIRE_DB_ROLE_DRILL=true`,
  `npm run db:verify:live` runs `disposable-production-role-drill`: it creates
  rollback-only owner, migration, runtime, backup, and restore roles plus a
  disposable table, proves the expected grant drift evaluator passes against
  real PostgreSQL catalog data, intentionally revokes runtime `UPDATE`, proves
  drift is detected, and then rolls the whole drill back.
- `npm run db:verify:live` also runs a rollback-only generated-resource mirror
  drill that proves runtime generation can execute the actual PostgreSQL
  resource mirror `INSERT ... ON CONFLICT` path and write the paired AI safety
  job without polluting the live database.
- `npm run db:verify:live` records `database-observability-snapshot` evidence:
  migration history, dirty migration count, tenant table statistics visibility,
  invalid enterprise/digentra indexes, RLS policy visibility, activity/lock
  waits, and runtime database timeout settings. The release gate fails if this
  snapshot cannot observe all tenant-scoped tables, sees invalid indexes, sees
  dirty migration history, sees lock waits, or sees statement timeout disabled.
- `npm run verify:enterprise:postgres` is the CI/release gate for the PostgreSQL
  profile. It fails fast when `DATABASE_URL` is missing and otherwise binds the
  Postgres backend only to checks that need the live read model, AI governance
  tables, media storage lifecycle, and outbox dispatch state.
- `npm run verify:enterprise-production-config` enforces the documented
  production deployment contract in `.env.production.example`, including the
  requirement that production uses `ENTERPRISE_STATE_BACKEND=postgres`.
- Production rollback is forward-only: ship a new migration that restores the
  intended state.

## Database Completion Gate

`npm run verify:enterprise-database-completion` is the Database completion gate.
It does not replace live PostgreSQL evidence; it proves that the complete
database control plane is wired into source, docs, CI, and release commands
before promotion. `npm run verify:enterprise-db` runs the typecheck-first
`npm run db:verify` command and this completion gate.

The completion gate checks migration ordering, reversible migration files,
checksum and dirty-state failure behavior, row-level-security coverage,
production role bootstrap, CI production-role profile wiring, logical backup,
logical restore drill, operations evidence archival, data governance lifecycle
coverage, operational record lifecycle integrity, core foundation integrity,
tenant relationship integrity, tenant relationship FK index coverage,
roster/classroom lifecycle evidence, learning delivery lifecycle evidence,
outbox smoke tenant hygiene, transient data retention, critical tenant-query performance,
PostgreSQL read-model coverage, runtime database readiness drift coverage,
production readiness response redaction, CI database operations evidence
redaction, database operations evidence redaction, CI PostgreSQL service wiring,
and the live release path behind
`npm run verify:enterprise:postgres`.

## Database Promotion Evidence Gate

`npm run verify:enterprise-database-promotion-evidence` is the database
promotion evidence gate. It proves the release candidate has a complete
database promotion evidence packet before any production promotion decision is
made.

The packet must be reconstructable from source, CI, and generated evidence. It
requires these command/report surfaces to be wired and preserved:

- `work/enterprise-production-readiness-report.json`
- `work/enterprise-database-readiness-report.json`
- `work/enterprise-database-completion-report.json`
- `work/enterprise-database-promotion-evidence-report.json`
- `work/database-promotion-evidence-history`
- `work/enterprise-database-provider-recovery-evidence.json`
- `work/database-backups`
- `work/database-restore-drills`
- `work/database-operations-evidence-archive-report.json`
- `work/ai-operations-evidence-archive-report.json`

The promotion gate validates the generated evidence packet, not only the source
token wiring. The generated checks include
`generated-database-readiness-report-valid`,
`generated-production-readiness-report-valid`,
`generated-encrypted-backup-manifest-valid`,
`generated-provider-recovery-evidence-valid`,
`generated-restore-drill-report-valid`,
`generated-backup-restore-artifact-link-valid`,
`generated-encrypted-backup-artifact-integrity-valid`,
`generated-restore-drill-cadence-valid`, and
`generated-ai-operations-archive-valid`. The gate also emits
`generated-evidence-artifact-digests-valid` and
`generated-evidence-artifact-freshness-valid`, and
`generated-evidence-artifact-provenance-valid`, refuses archive-referenced
evidence paths unless they resolve to local JSON artifacts under `work/`, and
requires the packet to stay within
`DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES`. Generated readiness,
completion, and production reports must have every check item passed with
unique check names plus summary counts present and matching the item list; fixed numeric `summary.passed`
thresholds are not sufficient for promotion approval. The restore drill archive must
cross-check the encrypted backup manifest, restore drill report, and database
operations archive so manifest paths, encrypted artifact paths, backup checksum,
backup run ID, restore record, write record types, migration checksum parity,
tenant sample integrity, restored app smoke, and measured RTO all describe the
same restore. The encrypted backup artifact itself must also exist under the
managed backup evidence directories and match the manifest byte size and
SHA-256 before promotion approval; a stale, missing, tampered `.enc` file, broad
shape-only restore report, checksum mismatch, empty tenant sample, failed app
smoke, or RTO overrun fails closed even when the JSON evidence still links
cleanly.
executed drill; plaintext dump paths in restore reports fail the promotion gate.
Provider recovery evidence must also use the
`digentra-database-provider-recovery-evidence-v1` schema and prove the managed
PostgreSQL provider has PITR and WAL archival enabled, exposes a latest
restorable time inside `DATABASE_PITR_RPO_MINUTES`, meets
`DATABASE_PITR_RTO_MINUTES`, satisfies
`DATABASE_PROVIDER_RECOVERY_RETENTION_DAYS`, and references digest-pinned
provider source artifacts under `work/` without raw endpoints, connection
strings, access tokens, or database credentials.
The literal latest restorable time value is promotion-critical evidence, not a
decorative note.
The restore drill archive must
also carry `restoreDrill.nextDueAt`, derived from
`DATABASE_RESTORE_DRILL_CADENCE_DAYS`; missing, mismatched, or overdue restore
drill cadence evidence fails closed before production promotion. Each packet
artifact must carry
matching `releaseProvenance` for the same source revision, package-lock digest,
dirty-worktree state, and CI run identity so promotion review cannot be tricked
into reading arbitrary local files, unchecked external evidence, stale evidence,
or artifacts copied from another run. The gate also emits
`generated-promotion-evidence-history-valid` and writes a create-only immutable
history snapshot under `work/database-promotion-evidence-history/`; duplicate
history paths fail instead of overwriting a prior promotion decision. These
checks prove the live PostgreSQL
readiness report passed with migrations/import/restore enabled, the production
readiness pre-promotion report passed required PostgreSQL checks, the backup
manifest is encrypted with the expected PITR/WAL/retention policy, the
disposable restore drill deleted temporary plaintext and dropped the restore
database, all packet artifacts are digest-pinned, fresh, and provenance-bound,
database plus AI operations evidence was persisted, and the promotion decision
is preserved in append-only release evidence.

The gate also requires release owners to keep production database variables and
role boundaries explicit: `DATABASE_URL`, `DATABASE_BACKUP_URL`,
`DATABASE_RESTORE_URL`, `DATABASE_RESTORE_ADMIN_URL`,
`DATABASE_ROLE_DRILL_URL`,
`DATABASE_BACKUP_ENCRYPTION_KEY`, `DATABASE_MIGRATION_URL`, `DB_RUNTIME_ROLE`,
`DB_MIGRATION_ROLE`, `DB_BACKUP_ROLE`, `DB_RESTORE_ROLE`, and
`REQUIRE_DB_ROLE_DRILL`.

Inside `npm run verify:enterprise:postgres`, unit tests run with
`ENTERPRISE_STATE_BACKEND=file` and the static database contract runs with live
database environment variables stripped, so neither can fail or pass based on an
already-migrated local database. Live schema migration, restore drill, import
idempotency, state import projection atomicity, and PostgreSQL E2E evidence are
proven by the dedicated live Postgres checks that follow it.

Older partitioned enterprise state manifests use additive snapshot partition defaults,
including `sessionPolicyExceptionApprovals`, during read/import.
Required core fields still fail closed, so schema drift is not silently hidden
while production imports remain compatible with safe additive snapshot fields.

Promotion evidence must be shareable with security, procurement, and incident
review without exposing raw stdout/stderr, connection strings, credentials,
local absolute paths, database endpoint details, or disposable restore database
names.

## Backup, Restore, and Rollback Runbook

Production PostgreSQL must be provisioned with managed point-in-time recovery
and WAL archival plus a daily encrypted logical backup/export path. The release
target is a 15-minute RPO, a 30-minute RTO, at least 30 days of logical backup
retention, and a 30-day maximum restore-drill cadence; those numbers are product
SLOs and should be tightened only after real restore drills prove the lower
target.

Every release candidate must produce database evidence before promotion:

- `npm run db:verify` writes
  `work/enterprise-database-readiness-report.json` and proves static migration,
  RLS, read-model, checksum, and operations-runbook coverage.
- `DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@127.0.0.1:5432/postgres DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@127.0.0.1:5432/postgres DATABASE_ROLE_DRILL_URL=postgres://digentra:<secret>@127.0.0.1:5432/digentra_classroom REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run db:verify:live`
  applies migrations, rebuilds the schema inside an isolated restore-drill
  namespace, runs reverse migrations there, proves runtime tenant isolation,
  imports enterprise state twice, runs the rollback-only data governance
  lifecycle drill, runs the rollback-only critical query performance drill,
  verifies backup RLS full-export policy coverage, runs the rollback-only
  production role drill, and runs the rollback-only runtime generation mirror
  drill.
- `DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom npm run db:backup`
  writes a local custom-format logical dump and manifest under
  `work/database-backups`.
- `DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@db.example:5432/digentra_classroom DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 npm run db:backup:encrypted`
  writes an encrypted logical dump and manifest with SHA-256 digest,
  AES-256-GCM metadata, PITR/WAL policy flags, retention, RPO/RTO targets,
  restore drill evidence, and backup-role RLS policy coverage through
  `pg_dump --enable-row-security`.
- `DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@127.0.0.1:5432/postgres DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@127.0.0.1:5432/postgres npm run db:restore-drill`
  creates a fresh logical backup, restores it into a disposable database,
  verifies restored migrations, RLS policies, extensions, and table counts, then
  drops the disposable database.
- `DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 npm run db:archive-ops-evidence`
  archives the latest backup/restore drill manifests into
  `enterprise_operational_records`, where the Postgres read model exposes them
  as `continuityBackups` and `restoreDrills`. The stored payload summarizes
  backup/restore evidence without raw stdout, connection strings, credentials,
  local absolute paths, database endpoint details, or disposable restore
  database names. Archival fails closed when evidence is stale, unpaired,
  plaintext, missing temporary plaintext cleanup, or missing the PITR/WAL
  recovery policy. The archive also records `restoreDrill.nextDueAt` from
  `DATABASE_RESTORE_DRILL_CADENCE_DAYS`, and the promotion gate rejects missing,
  mismatched, or overdue restore drill cadence evidence.
- `DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom npm run db:archive-ai-ops-evidence`
  performs AI operations evidence archival by summarizing the latest AI
  evaluation regression, provider failover, and provider observability readiness
  reports into `enterprise_operational_records` as
  `ai_evaluation_regression_evidence`, `ai_provider_failover_evidence`, and
  `ai_provider_observability_evidence` rows. The payload stores bounded check
  summaries, source report checksums, release gates, and incident-use guidance
  without persisting raw stdout or local absolute paths.
- `ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://digentra_app:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_MIGRATION_URL=postgres://digentra_migrator:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_URL=postgres://digentra_backup:<secret>@127.0.0.1:5432/digentra_classroom DATABASE_BACKUP_ENCRYPTION_KEY=<secret> DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 DATABASE_RESTORE_URL=postgres://digentra_restore:<secret>@127.0.0.1:5432/postgres DATABASE_RESTORE_ADMIN_URL=postgres://restore_admin:<secret>@127.0.0.1:5432/postgres DATABASE_ROLE_DRILL_URL=postgres://digentra:<secret>@127.0.0.1:5432/digentra_classroom REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=digentra_app DB_MIGRATION_ROLE=digentra_migrator DB_OWNER_ROLE=digentra_owner DB_BACKUP_ROLE=digentra_backup DB_RESTORE_ROLE=digentra_restore npm run verify:enterprise:postgres`
  writes `work/enterprise-production-readiness-report.json` and proves the
  PostgreSQL profile through unit tests, static readiness, live database
  readiness, encrypted logical backup restore, AI provider governance, job
  ledger, policy preflight, media lifecycle, outbox dispatch, AI operations
  smoke, and web UI E2E smoke.

Production rollback never edits or replays an already-applied migration file.
If a release needs to be unwound, ship a new corrective migration and keep the
original checksum history intact. Down migrations exist for local recovery,
restore drills, and test isolation; they are not the production rollback plan.

Restore drills must verify the dump before promotion:

```bash
pg_restore --list <backup.dump>
npm run db:restore-drill
```

Encrypted backups must be decrypted only inside an isolated restore environment,
then restored into a disposable database before any production promotion.

## Tenant Isolation

Tenant-scoped tables have `tenant_id`, row-level security policies, and forced
RLS so table ownership cannot silently bypass tenant isolation. Server code
should execute tenant work inside `withTenantTransaction`, which sets:

```sql
set_config('app.tenant_id', '<tenant_uuid>', true)
```

The app database user should not own the tables in production, and forced RLS
keeps tenant isolation enforced even if future ownership drift appears before a
release gate catches it.

## Operational Record Integrity

`enterprise_operational_records` stores the procurement, incident, continuity,
restore, and AI operations evidence that enterprise reviewers depend on.
Migration `022_operational_record_payload_digest.sql` adds an operational record
payload digest with `payload_sha256` and
`payload_integrity_version=canonical-json-sha256-v1`. Migration
`023_operational_record_payload_digest_index.sql` adds the forensic lookup index
concurrently. New writer paths compute the digest from canonical JSON before
persistence, and read-model hydration fails closed when a stored digest no
longer matches the payload.

Migration `025_validate_operational_record_payload_digest.sql` validates the
payload digest check constraints after the writer path is sealed. The
`operational-record-payload-constraints-postgres` live gate reads
`pg_constraint` and requires both payload digest constraints to be PostgreSQL
`convalidated=true` before promotion. Migration
`094_operational_record_json_secret_boundary.sql` adds
`enterprise_operational_records_payload_secret_boundary_check`, so operational
evidence payloads cannot persist nested credential, token, API key, webhook
secret, private key, authorization/cookie, or nonempty raw-claims keys even when
the payload came from a heterogeneous workflow snapshot.

The `enterprise_operational_records_payload_sha256_idx` index is a forensic
lookup path for duplicated or disputed evidence payloads. Existing rows are
sealed with `npm run db:backfill-operational-record-payload-digests -- --apply`,
which computes the same canonical JSON SHA-256 digest as the application writer
in batches with `FOR UPDATE SKIP LOCKED`. The script reads tenant inventory
through `DATABASE_BACKUP_URL` and updates records through tenant-scoped
`DATABASE_URL` sessions, so forced RLS remains part of the proof. The
`operational-record-payload-digest-coverage-postgres` live gate fails promotion
when any operational record is missing a digest or has an unexpected integrity
version.

Migration `052_validate_operational_record_lifecycle_integrity.sql` validates
the operational evidence ledger's general lifecycle shape with
`enterprise_operational_records_identity_payload_shape_check` and
`enterprise_operational_records_lifecycle_timestamp_check`. The checks require
nonblank external keys and optional text fields, object-shaped payloads,
bounded lowercase status/severity tokens, nonnegative ordering, monotonic
created/updated/deleted timestamps, and completed timestamps that cannot predate
started or occurred timestamps. The
`operational-record-lifecycle-integrity-postgres` live gate verifies both
constraints are validated and proves malformed evidence rows are rejected in a
rollback-only PostgreSQL transaction before promotion, including a
secret-bearing payload rejected by
`enterprise_operational_records_payload_secret_boundary_check`.

Deprecated migrations `053_prune_outbox_smoke_tenants.sql` and
`054_force_prune_outbox_smoke_tenants.sql` remain in the historical migration
roster for checksum continuity, but the normal production migration path no
longer executes their destructive tenant cleanup SQL. `migrate.ts` runs
`guardDeprecatedOutboxSmokeTenantPruneMigration` first: if production has zero
`tenant_outbox_smoke_%` candidates marked with
`settings->>'smoke' = 'enterprise-ai-outbox-dispatcher'`, the migration is
recorded as a production no-op; if any candidate tenant exists, migration
execution fails closed before a dirty migration record is created. Any nonzero
cleanup requires an audited maintenance workflow with explicit tenant UUID
allowlist, dry-run evidence, backup checkpoint, max-row limit, and change
approval. The `enterprise-ai-outbox-dispatcher-smoke.ts` smoke still runs
`cleanupSeededOutboxEvents` in `finally`, and
`outbox-smoke-tenant-hygiene-postgres` fails promotion if an active synthetic
outbox smoke tenant remains in `enterprise_tenants`.

Migration `026_enforce_operational_record_payload_digest_not_null.sql` is the
contract step after that backfill proof. It validates a `payload_sha256 IS NOT
NULL` check constraint before setting the column itself to `NOT NULL`, and the
`operational-record-payload-not-null-postgres` live gate reads PostgreSQL catalog
metadata to prove `payload_sha256` cannot return to nullable evidence storage.

## AI Provider Strategy

Google Gemini is the default text provider for structured educational
generation through `GEMINI_TEXT_MODEL=gemini-3.5-flash`. OpenAI is the default
image provider through `OPENAI_IMAGE_MODEL=gpt-image-2`. fal.ai is the default
video, audio, 3D model, multimodal, and broader media provider through
`AI_DEFAULT_MEDIA_PROVIDER=fal`, `AI_DEFAULT_MODEL3D_PROVIDER=fal`, and
`AI_DEFAULT_MULTIMODAL_PROVIDER=fal`.

`GEMINI_API_KEY`, `OPENAI_API_KEY`, and `FAL_KEY` credentials stay server-side.
Model calls should go through the provider adapter in `server/ai/providers`,
and job metadata should be persisted in `enterprise_ai_generation_jobs` before
results are attached to resources or media assets. Migrations
`090_ai_provider_google_and_openai_image_defaults.sql` and
`091_ai_model3d_modality.sql` register the Google provider, global
Gemini/OpenAI image model configs, and 3D model modality support with nonempty
safety and cost policies.
Migration `032_validate_ai_generation_job_integrity.sql` validates
`enterprise_ai_generation_jobs_identity_present_check`,
`enterprise_ai_generation_jobs_json_shape_check`,
`enterprise_ai_generation_jobs_cost_latency_nonnegative_check`,
`enterprise_ai_generation_jobs_terminal_completed_check`, and
`enterprise_ai_generation_jobs_completed_after_created_check`; the
`ai-generation-job-integrity-postgres` live gate proves malformed AI job ledger
rows are rejected inside a rollback-only PostgreSQL verification transaction.
Migration `095_ai_generation_job_json_secret_boundary.sql` adds
`enterprise_ai_generation_jobs_secret_boundary_check` so AI job `input`,
`output`, and `metadata` cannot persist nested credential, token, API key,
webhook secret, private-key, authorization/cookie, or nonempty raw-claims keys.
The governance mirror also serializes AI safety evaluation payloads through the
shared PostgreSQL persistence sanitizer before writing AI generation job JSONB.
Migration `033_backfill_media_asset_checksum_integrity.sql` canonicalizes legacy
media asset checksum strings before validation. Migration
`034_validate_media_asset_integrity.sql` validates
`enterprise_media_assets_identity_present_check`,
`enterprise_media_assets_byte_size_nonnegative_check`,
`enterprise_media_assets_checksum_sha256_check`,
`enterprise_media_assets_metadata_object_check`, and
`enterprise_media_assets_lifecycle_deleted_at_check`; the
`media-asset-integrity-postgres` live gate proves malformed media asset rows are
rejected inside a rollback-only PostgreSQL verification transaction.
Migration `035_validate_webhook_event_integrity.sql` validates webhook replay
ledger identity, JSON shape, status timestamp semantics, processing timestamp
order, and failed-event error evidence through
`enterprise_webhook_events_identity_present_check`,
`enterprise_webhook_events_json_shape_check`,
`enterprise_webhook_events_status_timestamp_check`,
`enterprise_webhook_events_processed_order_check`, and
`enterprise_webhook_events_failed_error_check`. Migration
`098_webhook_event_json_secret_boundary.sql` adds
`enterprise_webhook_events_secret_boundary_check`, so webhook event headers and
payloads cannot persist nested credential, token, API key, authorization,
webhook secret, private-key, cookie, or nonempty raw-claims keys; the
`webhook-event-integrity-postgres` live gate proves malformed webhook rows are
rejected inside a rollback-only PostgreSQL verification transaction.
Migration `036_validate_policy_decision_integrity.sql` validates policy decision
audit identity, non-empty reason evidence, context object shape, effect/severity
mapping, and effect-to-context consistency through
`enterprise_policy_decisions_identity_present_check`,
`enterprise_policy_decisions_json_evidence_check`,
`enterprise_policy_decisions_effect_severity_check`, and
`enterprise_policy_decisions_effect_context_check`. Migration
`100_policy_decision_json_secret_boundary.sql` adds
`enterprise_policy_decisions_secret_boundary_check`, so policy decision reasons
and context cannot persist nested credential, token, API key, private-key,
cookie, or nonempty raw-claims keys; the `policy-decision-integrity-postgres`
live gate proves malformed authorization decision rows are rejected inside a
rollback-only PostgreSQL verification transaction.
Migration `037_validate_integration_integrity.sql` validates integration audit
identity, config object shape, config/status consistency, connected integration
config evidence, and the original top-level secret exclusion through
`enterprise_integrations_identity_present_check`,
`enterprise_integrations_config_object_check`,
`enterprise_integrations_config_status_check`,
`enterprise_integrations_connected_config_check`, and
`enterprise_integrations_secret_boundary_check`. Migration
`101_integrations_json_secret_boundary.sql` upgrades
`enterprise_integrations_secret_boundary_check` to recursive
`digentra_jsonb_has_sensitive_key(config)` enforcement, so integration config
cannot persist nested credential, token, API key, webhook secret, private-key,
cookie, or nonempty raw-claims keys. Migration
`087_import_snapshot_orphan_lifecycle.sql` adds
`enterprise_integrations_lifecycle_timestamps_check`, while
`089_import_snapshot_integration_active_index.sql` adds the active integration
read index; the
`integration-integrity-postgres` live gate proves malformed integration rows are
rejected inside a rollback-only PostgreSQL verification transaction.
Migration `038_validate_ai_model_config_integrity.sql` validates AI model config
identity, capabilities/safety/cost policy JSON object shape, approved-model
safety and monthly budget evidence, cost policy numeric shape, and initial
secret exclusion through
`enterprise_ai_model_configs_identity_present_check`,
`enterprise_ai_model_configs_policy_json_shape_check`,
`enterprise_ai_model_configs_approved_policy_evidence_check`,
`enterprise_ai_model_configs_cost_policy_numeric_check`, and
`enterprise_ai_model_configs_secret_boundary_check`. Migration
`092_validate_ai_model_cost_policy_storage.sql` extends the cost policy guard so
`estimatedCostCents`, `costCentsPerRun`, `monthlyBudgetCents`, and
`tenantMonthlyBudgetCents` must fit PostgreSQL `NUMERIC(12,4)` cents storage
before runtime reservation logic can consume approved model config. The
migration only normalizes the known legacy `demo-resource-generator` demo budget
seed into that storage range; other malformed approved-model cost policies still
fail closed during validation. That legacy remediation temporarily relaxes
forced RLS inside the migration transaction and restores `FORCE ROW LEVEL
SECURITY` before the new constraint is added. Migration
`102_ai_model_config_json_secret_boundary.sql` upgrades the model policy secret
boundary to recursive `digentra_jsonb_has_sensitive_key(capabilities)`,
`digentra_jsonb_has_sensitive_key(safety_policy)`, and
`digentra_jsonb_has_sensitive_key(cost_policy)` enforcement so nested provider
runtime material cannot be stored in approved Gemini, OpenAI image, or fal.ai
media model config. The
`ai-model-config-integrity-postgres` live gate proves malformed model config
rows are rejected inside a rollback-only PostgreSQL verification transaction.
Migration `039_validate_session_lifecycle_integrity.sql` validates enterprise
session identity, metadata shape, created/last-seen/expiry timestamp order,
revoked timestamp semantics, and session policy exception operational-record
review evidence through `enterprise_sessions_identity_present_check`,
`enterprise_sessions_time_order_check`,
`enterprise_sessions_status_timestamp_check`, and
`enterprise_session_policy_exception_payload_check`. Migration
`058_enterprise_session_token_hash_authority.sql` adds the
`enterprise_sessions_token_hash_format_check` constraint and
`enterprise_sessions_active_token_hash_idx` index so production auth can compare
request bearer tokens against PostgreSQL-owned session token hashes without
storing raw tokens. Session creation writes the hash of the exact issued bearer
token; mirror/import code preserves existing hashes and does not mint a new hash
from deterministic session fields when no issued token hash is available.
Migration `084_enterprise_sessions_external_key_authority.sql`
adds structured `external_key` authority with
`enterprise_sessions_external_key_present_check` and
`enterprise_sessions_external_key_unique`, so session read models no longer use
JSON metadata for public session identity. Its existing-row backfill runs inside
an exception-safe FORCE RLS restore block so a no-transaction concurrent-index
migration cannot leave `enterprise_sessions` without forced tenant isolation;
`103_operational_lifecycle_payload_secret_boundary.sql` upgrades
`enterprise_session_policy_exception_payload_check` to recursive
`digentra_jsonb_has_sensitive_key(payload)` enforcement for nested approval
evidence secrets;
`104_schema_qualify_json_secret_scanner.sql` keeps the recursive JSON secret
scanner schema-qualified as `public.digentra_jsonb_has_sensitive_key(...)` so
restricted restore sessions can evaluate nested JSON CHECK constraints without
depending on a permissive `search_path`;
the
`session-lifecycle-integrity-postgres` live gate proves malformed session and
policy exception rows are rejected inside a rollback-only PostgreSQL
verification transaction.
Migration `040_validate_identity_access_lifecycle_integrity.sql` validates
identity and access lifecycle evidence for role grants, invitations, and access
reviews through `enterprise_user_roles_grant_actor_check`,
`enterprise_invitations_identity_payload_check`,
`enterprise_invitations_status_timestamp_check`, and
`enterprise_access_reviews_review_evidence_check`; the
`identity-access-lifecycle-integrity-postgres` live gate proves malformed role
grant, invitation, and access review rows are rejected inside a rollback-only
PostgreSQL verification transaction. The separate
`legacy-invitation-credential-cutover-postgres` gate replays the forward-only
FORCE-RLS repair against two isolated tenant fixtures, proves both legacy
pending credentials are revoked, and proves FORCE RLS is restored before the
transaction is rolled back.

FAL production calls should prefer queue submission, status polling, results,
and webhooks rather than exposing direct model calls to the frontend.

The first API surface for this is `POST /api/enterprise/ai/jobs`. Web and
mobile share the request/response contract in
`src/features/enterprise/enterpriseAiJobs.ts`, and credentials never leave the
Node API.

## First Schema

The first migration creates:

- tenants and organization units
- users, roles, and sessions
- resource templates, generated resources, assignments, and submissions
- provider/model config tables
- AI generation jobs
- media assets
- integrations
- webhook and outbox events
- policy decisions
- hash-chain audit log

Migration `024_audit_log_append_only.sql` makes the hash-chain audit log
append-only at the database boundary. The `enterprise_audit_log_append_only`
trigger allows idempotent no-op upserts but blocks any changed update or delete
against `enterprise_audit_log`. Migration
`085_enterprise_audit_log_external_key_authority.sql` adds nullable structured
`enterprise_audit_log.external_key` authority with
`enterprise_audit_log_external_key_present_check` and a tenant-scoped partial
unique index for new audit writes without mutating historical append-only rows.
Migration `086_tenant_only_audit_log_rls.sql` replaces the original null-tenant
audit RLS policy with tenant-only `USING` and `WITH CHECK` predicates so orphaned
or global audit rows cannot appear in another tenant's audit log.
The live release gate
`audit-log-append-only-postgres` inserts a rollback-only verifier row, confirms a
no-op update is still safe for import idempotency, and proves tampering updates
and deletes fail closed before promotion.

The second migration adds identity and roster extension tables:

- classrooms
- invitations
- access reviews

The third migration adds legacy `external_key` columns for learning records so
the database can keep UUID primary keys while web and mobile continue receiving
stable enterprise snapshot ids:

- generated resources
- template library items
- assignments
- student submissions

The fourth migration applies the same stable-id pattern to governance and
operations records:

- LMS integrations
- AI generation jobs used for safety evaluation evidence
- policy decisions

The fifth migration creates a typed operational-record table for heterogeneous
enterprise evidence and workflow state:

- launch work orders, SLA digests, review tasks, and admin notifications
- LMS sync runs, roster sync/import records, and IdP directory records
- data subject/export/report records and policy violation evidence
- implementation checklist, launch readiness, customer success, and tenant
  health snapshots
- service health, continuity, legal/privacy, support, accessibility, curriculum,
  approval, and SSO-claim evidence

Migration `103_operational_lifecycle_payload_secret_boundary.sql` also upgrades
`enterprise_operational_records_roster_lifecycle_payload_check` to recursive
`digentra_jsonb_has_sensitive_key(payload)` enforcement, so roster import/sync
operational evidence cannot keep nested provider tokens, client secrets, raw
claims, or webhook material if a caller bypasses application sanitizers.
Migration `104_schema_qualify_json_secret_scanner.sql` then makes the recursive
scanner body restore-safe by calling
`public.digentra_jsonb_has_sensitive_key(...)` from inside the function itself;
the encrypted logical restore drill now proves the full 104-migration schema can
be restored under restricted search-path conditions.

The sixth migration hardens AI outbox operations with dispatch audit fields:

- `last_attempted_at` for worker lease recovery and operational timelines
- `last_error` for retry diagnostics and dead-letter review

Migration `028_validate_outbox_dispatch_state_machine.sql` contracts that
outbox state machine at the database layer. It validates
`enterprise_outbox_events_attempts_nonnegative`,
`enterprise_outbox_events_state_timestamps_check`,
`enterprise_outbox_events_processing_attempted_check`, and
`enterprise_outbox_events_sent_error_clear_check`; the
`outbox-dispatch-state-postgres` live gate proves invalid sent, processing, and
attempt states are rejected inside a rollback-only verification transaction.
Migration `099_event_replay_json_secret_boundary.sql` extends the same event
replay boundary with `enterprise_outbox_events_payload_secret_boundary_check`,
using `digentra_jsonb_has_sensitive_key(payload)` so secret-bearing outbox JSON
is rejected before dispatch.

The seventh migration adds AI provider governance persistence:

- tenant-scoped provider credentials and external vault references
- tenant/global model config policy rows for approved AI model governance
- the thirty-eighth migration validates
  `enterprise_ai_model_configs_identity_present_check`,
  `enterprise_ai_model_configs_policy_json_shape_check`,
  `enterprise_ai_model_configs_approved_policy_evidence_check`,
  `enterprise_ai_model_configs_cost_policy_numeric_check`, and
  `enterprise_ai_model_configs_secret_boundary_check`, plus
  `092_validate_ai_model_cost_policy_storage.sql` for `estimatedCostCents`,
  `costCentsPerRun`, `monthlyBudgetCents`, and `tenantMonthlyBudgetCents`
  `NUMERIC(12,4)` storage bounds, and
  `102_ai_model_config_json_secret_boundary.sql` for recursive
  `capabilities`, `safety_policy`, and `cost_policy` secret-key exclusion; the
  `ai-model-config-integrity-postgres` live gate proves malformed model config
  identity, policy shape, approval evidence, cost policy values, and persisted
  secret material cannot enter PostgreSQL before release
- AI budget ledger rows for reservation, commitment, and release accounting
- the thirty-first migration validates
  `enterprise_ai_budget_ledger_period_order_check`,
  `enterprise_ai_budget_ledger_identity_present_check`,
  `enterprise_ai_budget_ledger_metadata_object_check`, and
  `enterprise_ai_budget_ledger_released_amount_check`; the
  `ai-budget-ledger-integrity-postgres` live gate proves malformed budget
  periods, model identity, metadata shape, and released nonzero amounts cannot
  enter PostgreSQL before release
- provider credential rotation lineage and source credential disablement are
  added by the thirteenth migration
- the twenty-ninth migration validates
  `enterprise_ai_provider_credentials_secret_ref_present`,
  `enterprise_ai_provider_credentials_encrypted_hash_check`,
  `enterprise_ai_provider_credentials_disabled_at_check`,
  `enterprise_ai_provider_credentials_rotation_lineage_check`, and
  `enterprise_ai_provider_credentials_json_shape_check`; the
  thirtieth migration hardens the encrypted-secret hash check against blank
  hashes, `097_ai_provider_credential_metadata_secret_constraint_name.sql` adds
  `enterprise_ai_provider_credentials_metadata_no_secrets` so
  credential metadata cannot persist nested credential, token, API key, webhook
  secret, private-key, authorization/cookie, or nonempty raw-claims keys, and
  the `ai-provider-credential-integrity-postgres` live gate proves
  malformed provider credential state cannot enter PostgreSQL before release
- API idempotency replay records are added by the fourteenth migration, the
  fifteenth migration adds `expires_at`, and the sixteenth migration adds the
  `enterprise_api_idempotency_keys_expiry_idx` retention index for completed and
  failed idempotency records. The twenty-seventh migration validates
  `enterprise_api_idempotency_keys_request_hash_check` so replay conflict
  detection can only persist canonical SHA-256 `request_hash` values, and the
  `api-idempotency-request-hash-postgres` live gate proves invalid hashes are
  rejected inside a rollback-only verification transaction. Migration
  `099_event_replay_json_secret_boundary.sql` adds
  `enterprise_api_idempotency_keys_response_secret_boundary_check`, using
  `digentra_jsonb_has_sensitive_key(response_body)` so cached replay responses
  cannot persist nested credential, token, API key, authorization, or raw-claim
  material
- AI operations evidence record types are added by the seventeenth migration,
  and the eighteenth migration adds the
  `enterprise_operational_records_ai_evidence_idx` no-downtime partial index for
  procurement and incident review of AI evaluation regression, provider
  failover, and provider observability evidence
- Session policy exception approval evidence is added to operational records by
  the nineteenth migration, and the twentieth migration adds the
  `enterprise_operational_records_session_policy_exception_idx` no-downtime
  partial index for security-owner approval review
- Policy exception expiry, privileged anomaly routing, and mobile recovery
  evidence remain in the session policy exception operational payload so the
  approval workflow can evolve without a table rewrite

The eighth and ninth migrations add no-downtime indexes for policy lifecycle
operations stored in `enterprise_operational_records`:

- tenant-scoped compliance policy approval/effective/version lookups
- partial JSONB payload search for compliance policy history and rollback
  evidence

The current file-backed enterprise state remains available while the product is
migrated screen by screen to PostgreSQL-backed repositories.
