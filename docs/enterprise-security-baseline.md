# Enterprise Delivery Ledger and Security Baseline

Last reviewed: 2026-06-18.

This document is the living enterprise source of truth for Digentra Classroom.
When a future Codex context starts cold, read this file after `git status` and
`git log --oneline -8` before choosing the next enterprise slice.

## Update Rule

Every material enterprise change must update this document before commit when it
changes one of these surfaces:

- Database models, migrations, roles, backup, restore, RLS, data retention, or
  operational evidence.
- Backend APIs, AI provider paths, authz/authn, rate limiting, logging,
  webhooks, or integration boundaries.
- Web frontend enterprise workflows, tenant controls, accessibility, or data
  disclosure boundaries.
- Mobile release identity, native storage, network posture, EAS/App Store/Play
  readiness, or public runtime config.
- Cloudflare edge, deployment, CI/CD, secrets, production observability, or
  incident response.
- Security baseline references, especially OWASP category changes.

Generated reports under `work/` are evidence outputs. They do not replace this
ledger because they are ignored build artifacts.

## Active Resume Protocol

When a future Codex context starts cold or resumes after compaction, use this
protocol before selecting the next enterprise slice:

- Run `git status --short` and do not overwrite unrelated user changes.
- Run `git log --oneline -8` and compare the latest material enterprise commit
  with the Recent Enterprise Completion Log.
- Run `npm run verify:enterprise-security-baseline` and
  `npm run verify:enterprise-continuity-ledger` before trusting the ledger.
- Read Current Enterprise Sequence and Next Enterprise Backlog, then continue
  with the highest-impact unfinished database, backend, frontend, mobile,
  Cloudflare, or production hardening item.
- Newest user request wins when it conflicts with older backlog context.

## Current Enterprise Sequence

1. Database and data plane: PostgreSQL is the authoritative enterprise system of
   record; current work is hardening migrations, RLS, role separation, backup,
   restore, grant drift, and evidence.
2. Backend and AI operations: Express APIs, OpenAI/fal.ai provider governance,
   signed webhooks, budget/rate controls, auditability, and idempotent outbox
   behavior must become production-grade.
3. Web frontend: enterprise admin, teacher, launch, trust, AI operations, and
   governance surfaces must use dense operational UI patterns with reliable
   states, accessibility, and no hidden demo assumptions.
4. Mobile: Expo iOS/Android releases must have safe public config, no bundled
   secrets, hardened native storage/network posture, and store-ready release
   contracts.
5. Cloudflare production: Cloudflare remains the front door for DNS, TLS, WAF,
   CDN, bot/rate protection, Worker routing, security headers, and edge policy.
   PostgreSQL remains the primary data plane; use Cloudflare Hyperdrive only if
   API execution later moves into Workers and needs direct Postgres access.
6. CI/CD, SecOps, and production: readiness gates, audit, deployment evidence,
   observability, incident response, rollback, backup drills, and procurement
   trust evidence must be repeatable and reviewable.

## Recent Enterprise Completion Log

| Commit / slice | Area | Enterprise control added |
| --- | --- | --- |
| `7d2885e` | Database promotion report evidence names | Required generated database readiness, completion, and production readiness evidence items in the promotion packet to carry non-empty unique check names, and fixed the database completion report source-contract evidence naming so duplicate `*:exists` rows cannot make audit evidence ambiguous; unit, completion, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage preserve the unique-name invariant. |
| `c25863d` | Database promotion report summary counts | Tightened generated report evidence in the database promotion packet so readiness, completion, and production readiness reports must include required integer summary counts, with production using its explicit `failedRequired` summary shape; reports with all-passed item lists but missing audit summary counts now fail closed, and unit, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage preserve the contract. |
| `43de515` | Database promotion report item-level evidence | Hardened the database promotion evidence packet so generated database readiness, completion, and production readiness reports must have every check item passed with summary counts matching the item list; fixed numeric `summary.passed` thresholds can no longer hide newly failed database checks, with unit, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage preserving the fail-closed behavior. |
| `8403f8a` | Database restore drill cadence windows | Added fail-closed restore drill cadence evidence so archived database operations restore drills carry `restoreDrill.nextDueAt` derived from `DATABASE_RESTORE_DRILL_CADENCE_DAYS`; promotion now rejects missing, mismatched, or overdue cadence windows, with unit, completion, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage keeping missed restore drills from approving production promotion. |
| `c80187a` | Database promotion evidence history | Added create-only immutable promotion evidence history snapshots under `work/database-promotion-evidence-history/`, made duplicate history paths fail instead of overwriting previous promotion decisions, required CI to upload nested JSON evidence with `work/**/*.json`, and wired unit, completion, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage to the append-only release evidence guard. |
| `e0d4f89` | Database promotion evidence current provenance | Tightened the promotion evidence provenance guard so the packet must match the current verifier `releaseProvenance`, not only be internally consistent; stale artifacts from an older source revision now fail even when every artifact shares the same old git head, package-lock digest, dirty-worktree state, and CI run identity. |
| `796228a` | Database promotion evidence provenance | Bound the database promotion evidence packet to a shared `releaseProvenance` identity across database readiness, completion, production readiness, encrypted backup manifest, restore drill, database operations archive, and AI operations archive artifacts; promotion now rejects missing, invalid, or mismatched source revision, package-lock digest, dirty-worktree state, and CI run identity even when timestamps and SHA-256 digests are valid. |
| `4c1a8ce` | Database promotion evidence freshness | Added freshness enforcement to the database promotion evidence packet so generated readiness, completion, production readiness, backup manifest, restore drill, database operations, and AI operations artifacts must carry recent evidence timestamps within `DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES`; stale, missing, or timestamp-less evidence now fails promotion, with unit, completion, promotion, deployment, PostgreSQL foundation, and SecOps provenance coverage. |
| `bcad988` | Database promotion evidence artifact pinning | Hardened the database promotion evidence packet so archive-referenced evidence paths must resolve to local JSON artifacts under `work/`, rejecting external paths, parent traversal, and non-JSON evidence before reading; added SHA-256 digest pinning for generated database readiness, completion, production readiness, backup manifest, restore drill, database operations, and AI operations artifacts; wired unit, completion, promotion, deployment, PostgreSQL foundation, and SecOps provenance documentation coverage to the guard. |
| `9bd3d70` | Database backup manifest redaction | Redacted logical backup manifests at source so database endpoint details, credential assignments, local absolute paths, source database names, and `pg_dump` stderr excerpts are not persisted as release evidence; added fail-closed artifact directory guards for production/encrypted backups, kept restore-drill backup staging as a managed evidence path, made backup helpers import-safe/unit-tested, and wired database completion/readiness contracts to the control. |
| `7b596ef` | Database restore drill report redaction | Redacted logical restore drill evidence reports at source so PostgreSQL URLs, credential assignments, local absolute paths, host/user/port details, source database names, disposable restore database suffixes, and `pg_restore` stderr excerpts are not persisted as release artifacts; moved restore drill safety coverage into the active Vitest `.test.ts` include path and wired static DB completion gates to the redaction contract. |
| `208763b` | Database restore drill production safety | Made production logical restore drills fail closed for plaintext backup restores, local backup creation, and retained restore databases; exported restore safety guards for unit coverage, wired static database readiness and completion contracts to the guard, and updated restore runbooks so production drills require existing encrypted backup manifests. |
| `6ead86c` | Database state import atomicity | Moved enterprise state import projection syncs into the same PostgreSQL transaction as the core snapshot import, so identity mirroring and operational-record synchronization roll back with the import if any projection fails; added static database readiness and completion-contract coverage plus runbook guidance for the single unit-of-work import boundary. |
| `f794007` | Database evidence write authority | Required explicit server-side tenant authority before database operations and AI operations evidence archives write to PostgreSQL; dry-run can still use the local default tenant, but write mode now fails closed without `ENTERPRISE_EVIDENCE_TENANT_ID`, `ENTERPRISE_RUNTIME_TENANT_ID`, or explicit `--tenant-id`; CI, docs, unit tests, database completion, AI evidence, and promotion evidence contracts now carry the boundary. |
| `b093019` | Database operations tenant authority | Moved database operations evidence archival and API idempotency pruning to server-side tenant authority through `ENTERPRISE_EVIDENCE_TENANT_ID`, `ENTERPRISE_RUNTIME_TENANT_ID`, or explicit `--tenant-id`; removed public Expo tenant fallback from DB operations scripts, added fail-closed production behavior, unit coverage, static contracts, production env checks, and runbook guidance. |
| `e29a528` | Database read-only read models | Added a PostgreSQL read-only transaction helper and moved enterprise Postgres read-model hydration to `BEGIN READ ONLY`, with nested transaction reuse, rollback coverage, database completion contract checks, and runbook guidance preventing accidental writes from API read paths. |
| `d224b02` | Database read tenant authority | Moved PostgreSQL read-model tenant selection to server-side `ENTERPRISE_RUNTIME_TENANT_ID` or the authoritative base snapshot, removed trust in public frontend tenant envs for database row selection, added fail-closed tenant-key validation, env contract coverage, and database completion forbidden-token coverage. |
| `bf8c37d` | Database projection atomicity runbook | Recorded the PostgreSQL projection atomicity runbook guidance so cold-context resumes preserve the single-transaction projection rule alongside the security baseline ledger. |
| `c641964` | Database projection atomicity | Made nested PostgreSQL transaction helpers reuse the active transaction client and wrapped composite identity, governance, learning, generated-resource, and operational projections as one unit of work so failed downstream writes roll back instead of leaving partial read models; added unit and completion-contract coverage. |
| `ecceea2` | Database authority completion contract | Extended the database completion gate so PostgreSQL authority is proven end-to-end: runtime production guard coverage, file-state store guard coverage, unit tests for both, and documentation that mirror paths are only transition import/sync bridges rather than a production source of truth. |
| `563a81b` | Database package authority gates | Updated the packaged PostgreSQL enterprise gates so unit tests stay isolated with `ENTERPRISE_STATE_BACKEND=file` while the readiness phase explicitly runs with `ENTERPRISE_STATE_BACKEND=postgres`; completion and promotion evidence contracts now verify the packaged command carries the authority boundary itself. |
| `d2d117d` | Database file-state authority guard | Added a state-store-level production guard so direct `loadState`/`updateState` calls cannot run as file-backed enterprise authority when production requires PostgreSQL, while still allowing local state as a seed/import bridge under `ENTERPRISE_STATE_BACKEND=postgres`; wired unit and production config contract coverage. |
| `41c8718` | Database release authority gates | Required `ENTERPRISE_STATE_BACKEND=postgres` in the live PostgreSQL readiness environment, CI enterprise release gate, database completion contract, promotion evidence contract, and PostgreSQL runbook so production promotion cannot pass with file-backed enterprise authority. |
| `150523a` | Database runtime authority | Added a fail-closed runtime guard requiring `ENTERPRISE_STATE_BACKEND=postgres` for enterprise production and Cloudflare production profiles, documented mirror paths as transition import/sync bridges instead of a production source of truth, and wired the production config contract plus unit tests to keep the Postgres authority requirement enforced. |
| `abeebb5` | Database outbox smoke and payload digest hygiene | Added migrations `053` and `054` to prune synthetic outbox smoke tenants even under forced RLS, made the outbox dispatcher and AI operations smokes clean up seeded tenants/events, normalized operational-record payload digests before JSONB persistence, extended mismatch-aware digest backfill coverage, and wired static/live gates proving smoke hygiene and digest coverage before PostgreSQL promotion. |
| `f4f7691` | Database operational record lifecycle integrity | Added migration `052` to validate operational evidence identity, object payload shape, bounded status/severity tokens, nonnegative ordering, and monotonic operational timestamps; wired static/live database gates proving malformed evidence rows are rejected inside rollback-only PostgreSQL verification and tightened promotion evidence thresholds to the expanded 71-check database readiness profile. |
| `c58cf88` | Database promotion evidence packet verification | Hardened the database promotion evidence gate to validate generated readiness, completion, production readiness, encrypted backup manifest, restore drill, database operations archive, and AI operations archive evidence before promotion; moved the production readiness flow to write a pre-promotion report, run the evidence packet gate last, and then persist the final readiness report. |
| `95b905d` | Database tenant relationship integrity | Added migrations `044` through `051` to create production-safe concurrent tenant reference indexes and validate composite `(tenant_id, referenced_id)` foreign keys across users, org units, resources, assignments, submissions, sessions, AI jobs, media, audit, invitations, access reviews, idempotency, operational records, and credential rotation; wired static/live gates proving existing data has zero cross-tenant relationship drift and rollback-only malformed relationship inserts are rejected under production-like role separation. |
| `c89ad78` | Database core foundation integrity | Added migration `043` to validate tenant, organization unit, user, audit log, and AI provider registry identity/evidence shape, timestamp monotonicity, canonical audit hashes, provider key/base URL safety, and legacy audit genesis compatibility; wired static/live gates proving malformed core foundation rows are rejected inside rollback-only PostgreSQL verification under production-like role separation. |
| `62bb703` | Database learning delivery lifecycle integrity | Added migration `042` to validate template/resource payload shape, generated resource identity/content alignment, assignment delivery evidence, and student submission review timestamp/score evidence; wired static/live gates proving malformed template, resource, assignment, and submission rows are rejected inside rollback-only PostgreSQL verification. |
| `5a311ff` | Database roster classroom lifecycle integrity | Added migration `041` to validate classroom identity/payload shape, lifecycle timestamp order, and roster import/sync operational-record identity/status/evidence boundaries with persisted-secret protection; wired static/live gates proving malformed classroom, roster import, roster sync, and roster issue rows are rejected inside rollback-only PostgreSQL verification. |
| `b56debd` | Database identity access lifecycle integrity | Added migration `040` to validate role grant actor boundaries, invitation identity/roles/status timestamp evidence, and access review period/completion evidence; wired static/live gates proving malformed role grant, invitation, and access review rows are rejected inside rollback-only PostgreSQL verification. |
| `1f6d3a7` | Database session lifecycle integrity | Added migration `039` to validate session device identity, metadata shape, created/last-seen/expiry ordering, revoked timestamp semantics, and session policy exception operational-record review evidence; wired static/live gates proving malformed session and policy exception rows are rejected inside rollback-only PostgreSQL verification. |
| `c571675` | Database AI model config integrity | Added migration `038` to validate AI model config provider/model/display identity, policy JSON object shape, approved-model safety and monthly budget evidence, nonnegative cost policy values, and persisted policy secret boundaries; wired static/live gates and updated the ledger smoke so approved model configs carry explicit budget evidence before release. |
| `0f83586` | Database integration integrity | Added migration `037` to validate integration external/provider identity, config object shape, config/status consistency, connected integration evidence, and secret-safe persisted config boundaries; wired static/live gates proving malformed integration rows are rejected inside rollback-only PostgreSQL verification. |
| `264b4b8` | Database policy decision integrity | Added migration `036` to validate policy decision audit identity, non-empty reason evidence, context object shape, effect/severity mapping, and effect-to-context consistency; wired static/live gates proving malformed authorization decision rows are rejected inside rollback-only PostgreSQL verification. |
| `d52f48b` | Database webhook event integrity | Added migration `035` to validate webhook replay ledger tenant identity, provider/event identity, object headers and payloads, terminal processing timestamps, processing order, and failed-event error evidence; wired static/live gates proving malformed webhook event rows are rejected inside rollback-only PostgreSQL verification. |
| `82d6afa` | Database identity import idempotency | Hardened PostgreSQL identity mirroring so current snapshot imports soft-delete stale active staff/student rows before user upserts, preventing tenant email uniqueness collisions after prior smoke/import runs and preserving the live import-idempotency release gate. |
| `906a54c` | Database media asset integrity | Added migrations `033` and `034` to canonicalize legacy media asset checksums and validate storage identity, SHA-256 checksum shape, JSON metadata, nonnegative byte sizes, and deleted timestamp semantics; wired static/live gates proving malformed media asset rows are rejected inside rollback-only PostgreSQL verification. |
| `34d00d9` | Database AI generation job integrity | Added migration `032` to validate AI generation job provider/model identity, JSON input/output/metadata shape, nonnegative cost/latency, terminal completion semantics, and completion timestamp order; wired static/live gates proving malformed job ledger rows are rejected inside rollback-only PostgreSQL verification, and hardened PostgreSQL governance mirroring to preserve timestamp invariants. |
| `4f9c22e` | Database AI budget ledger integrity | Added migration `031` to validate AI budget ledger period order, provider/model identity, metadata shape, and released zero-amount accounting; wired static/live gates proving malformed budget ledger rows are rejected inside rollback-only PostgreSQL verification. |
| `cf54551` | Database AI provider credential integrity | Added migrations `029` and `030` to validate AI provider credential secret references, encrypted-secret hash metadata, disabled timestamps, rotation lineage, and JSON payload shape; wired static/live gates proving malformed credential rows are rejected inside rollback-only PostgreSQL verification. |
| `169dc48` | Database outbox state machine contract | Added migration `028` to validate AI outbox dispatch state invariants, wired static/live readiness gates, and proved malformed sent, processing, and attempt states are rejected inside rollback-only PostgreSQL verification. |
| `0ec3cea` | Database API idempotency hash constraint | Added migration `027` to validate `enterprise_api_idempotency_keys.request_hash` as canonical SHA-256 hex, wired static and live readiness gates, and proved malformed replay-ledger hashes are rejected inside a rollback-only PostgreSQL verification transaction. |
| `d8be112` | Database payload digest NOT NULL contract | Enforced operational record payload digest storage with migration `026`, added live PostgreSQL catalog proof for `payload_sha256 NOT NULL`, and updated verifier fixtures so rollback-only checks respect the same digest seal contract as production writes. |
| `d9785d8` | Database payload digest backfill | Added tenant-aware operational record payload digest backfill, fail-closed read-model hydration for missing digests, and a live coverage gate proving all operational evidence rows carry canonical SHA-256 payload seals. |
| `b195bc5` | Database payload constraint validation | Validated PostgreSQL operational record payload digest constraints after the writer path was sealed, added live `pg_constraint.convalidated` release-gate proof, and moved the database completion contract to migration `025`. |
| `5479c2b` | Database audit log immutability | Added a PostgreSQL append-only trigger for `enterprise_audit_log`, kept idempotent imports insert-only, and proved update/delete tamper attempts fail closed in the live database release gate. |
| `f5ab90b` | Assignment readiness clock hardening | Hardened enterprise assignment and adoption readiness clocks so due dates, preparation readiness, local template assignment pipelines, and delivery workflows use deterministic clock behavior across server and shared web/mobile clients. |
| `172afb7` | Database tenant isolation | Added `021_force_tenant_rls.sql`, forced RLS enforcement for tenant-scoped tables, runtime `/ready` forced-RLS drift detection, redacted posture counts, and static/live completion gate coverage. |
| `5c0d1b6` | Database role drill gate | Added `DATABASE_ROLE_DRILL_URL`, required `REQUIRE_DB_ROLE_DRILL=true` for the PostgreSQL release profile, moved the rollback-only production role drill onto a dedicated verification connection, and made CI fail instead of skip when disposable role drift proof cannot run. |
| `257a735` | Database backup/RLS drift | Added live backup RLS full-export policy drift verification for tenant-scoped tables, rollback-only drill coverage, role-profile runbook examples, and completion-gate contract coverage. |
| `2802c97` | Mobile | Added the mobile release readiness contract for Expo identity, public config, and secret boundaries. |
| `573045a` | Mobile production hardening | Added mobile native storage policy, production auth flow checks, network failure states, store release evidence, and runtime tests. |
| `9894c83` | AI providers | Added the OpenAI provider adapter so text generation can run through provider governance instead of a demo-only path. |
| `a792e87` | Database continuity | Added the encrypted logical backup contract with separated backup role, manifest, digest, and AES-256-GCM metadata. |
| `5d23156` | Database restore | Added the logical restore drill gate for disposable database restore verification. |
| `a26d205` | Database evidence | Added database operations evidence archival into PostgreSQL operational records. |
| `88581b9` | Database migrations | Hardened migration dirty-state handling so failed migrations fail closed. |
| `3b6d93d` | Database migrations | Added unknown migration history drift detection so production cannot hide schema drift. |
| `d905662` | Database roles | Added production grant drift verification for owner/runtime/migration/backup/restore role separation. |
| `39fc683` | Database roles | Enforced the production database role model for runtime, migration, backup, and restore separation. |
| `d8f97c9` | Database roles | Added the production database role bootstrap runbook and config contract. |
| `48924ac` | Cloudflare deployment | Added the Cloudflare edge deployment contract for Worker routing, security headers, CI wiring, and `wrangler.jsonc`. |
| `d125a6d` | Security baseline | Added the enterprise security baseline ledger, OWASP coverage, release gates, and continuity update rule. |
| `11cd3ec` | Database roles | Added a rollback-only disposable production role drill that proves grant drift detection against real PostgreSQL catalog data. |
| `0d2cbe8` | Database observability | Added live database observability snapshot evidence for migrations, tenant table stats, RLS policies, invalid indexes, lock waits, and timeout posture. |
| `bcfe9ee` | Database data governance | Added static and rollback-only PostgreSQL lifecycle gates for data exports, retention runs, and data subject requests. |
| `70728a1` | Database performance | Added concurrent partial indexes plus static and rollback-only live performance gates for critical tenant queries. |
| `0025187` | Database retention | Added API idempotency record expiry, concurrent retention index, batch pruning command, and DB readiness contract coverage. |
| `bb83774` | Database completion | Added the database completion gate that audits migrations, roles, backup/restore, RLS, CI, docs, and release wiring. |
| `db8b03d` | Database runtime readiness | Added runtime `/ready` database drift checks for pending/dirty migrations, tenant-scoped RLS and policy posture, pool saturation, and statement-timeout posture. |
| `e0ec856` | Database readiness response redaction | Added production `/ready` and `/metrics` database readiness redaction so drift evidence keeps failure codes and counts without exposing database names, runtime roles, raw DB errors, or tenant table names. |
| `a382068` | Database operations evidence redaction | Added backup/restore evidence archival redaction so PostgreSQL operational records keep checksums, counts, and drill status without storing connection strings, credentials, local absolute paths, database endpoint details, raw stdout/stderr, or disposable restore database names. |
| `1ca1863` | CI/CD SecOps provenance | Added the SecOps provenance gate for high-confidence secret scan, SBOM/dependency evidence, lockfile digest, artifact provenance, CI upload evidence, security review checklist, and incident drill checklist. |
| `67409cd` | CI/CD continuity ledger | Added the continuity ledger gate that verifies recent material enterprise commits are recorded, documents the cold-context resume protocol, and wires the check into production readiness. |
| `e4d3eb8` | Cloudflare production hardening | Added Cloudflare WAF/rate-limit policy, Worker preview smoke, Hyperdrive decision record, deployment provenance requirements, and edge release provenance headers. |
| `0aa19d7` | Backend authorization | Added the object-level authorization contract gate for critical mutation workflows and wired it into production readiness. |
| `6814061` | Backend webhooks | Added fal.ai and IdP webhook replay defense plus the production readiness contract gate. |
| `a3f8884` | Backend credentials | Added AI provider credential rotation lineage, atomic source credential disablement, and the production readiness contract gate. |
| `b6974bf` | Backend idempotency | Added tenant-scoped API `Idempotency-Key` replay, conflict, lock, and production readiness controls for AI job submission. |
| `8f88fef` | Backend integration allowlist | Added shared outbound integration allowlist enforcement for AI job webhooks and AI outbox webhook delivery, safe route errors, production env checks, and a release gate. |
| `8c0ae7e` | Backend provider resilience | Added `AI_PROVIDER_TIMEOUT_MS`, provider timeout, circuit-breaker, response redaction, repository error redaction, production env checks, and a release gate for OpenAI/fal.ai adapters. |
| `52071ff` | Backend provider observability | Added provider SLA observability, cost anomaly alerts, model policy rollback controls, shared web/mobile client contracts, and a release gate for AI operations. |
| `c793e7c` | Backend AI eval failover | Added AI evaluation regression reports, provider failover policy, failover ledger reassignment, AI incident playbook steps, shared web/mobile client contracts, and a release gate for AI operations. |
| `35e54e2` | Backend AI ops evidence archive | Added AI operations evidence archival into PostgreSQL operational records for AI evaluation regression, provider failover, provider observability, procurement review, and incident response. |
| `1f4c792` | Backend AI ops evidence access | Added secured AI operations evidence access and export filters for procurement packets and incident review bundles. |
| `1184a3f` | Web AI ops evidence console | Surfaced archived AI operations evidence export filters, export summaries, loading/error/empty states, operational redaction, and UI/smoke contract coverage in the AI operations console. |
| `8a60848` | Web access control action review | Added Access Control destructive-action review, retryable network recovery, accessibility labels/live regions, screenshot-backed accessibility checks, screenshot-backed E2E coverage, and production-readiness contract wiring. |
| `ff2b484` | Web district launch queue hardening | Added District Launch work-order queue filters, pagination-safe long queues, retryable network recovery, live status messaging, screenshot-backed E2E coverage, and production-readiness contract wiring. |
| `f21b84b` | Web compliance policy remediation queue | Added Compliance Policy remediation queue pagination, retryable policy remediation actions, live status messaging, accessibility labels, screenshot-backed E2E coverage, and production-readiness contract wiring. |
| `38966a5` | Web admin command center hardening | Added Admin Command Center keyboard/focus recovery, retryable network failure states, trust/incident accessibility coverage, and screenshot-backed E2E evidence. |
| `e9e22ac` | Web roster management hardening | Added Roster Management retryable roster operations, idempotency-keyed roster imports, accessible roster controls, deprovision audit labels, and screenshot-backed E2E evidence. |
| `e26e0db` | Web security settings hardening | Added Security Settings retryable identity controls, accessible SSO/IdP/security policy inputs, readiness refresh recovery, and screenshot-backed E2E evidence. |
| `56d9da3` | Web assignment management hardening | Added Assignment Management retryable LMS and delivery actions, accessible submission/rubric/action controls, compliance-gate recovery messaging, and screenshot-backed E2E evidence. |
| `5b2dd16` | Web data governance hardening | Added Data Governance retryable export, retention, and DSR actions, accessible privacy controls, read-model refresh recovery, and screenshot-backed E2E evidence. |
| `4983964` | Web enterprise reports hardening | Added Enterprise Reports retryable report and renewal evidence exports, accessible report type and format controls, read-model refresh recovery, and screenshot-backed E2E evidence. |
| `7ce673e` | Web billing plan hardening | Added Billing retryable billing plan updates, accessible plan/status/capacity controls, read-model refresh recovery, and screenshot-backed E2E evidence. |
| `b9b608a` | Web cross-workflow resilience sweep | Added responsive, keyboard, and network failure E2E coverage across Assignment Management, Data Governance, Reports, and Billing enterprise journeys. |
| `75948c9` | Web role journey coverage | Added launch owner, teacher, school admin, and district admin E2E journey coverage with route, API, and screenshot-backed evidence. |
| `e6e04e5` | Web session, tenant, and long-running operation resilience | Added E2E coverage for session recovery, tenant-scoped workspace switching, and long-running admin operation loading/completion states. |
| `72ced2e` | Web auth denial and operation cancellation hardening | Added cross-tenant denial UX, expired-session auth handoff, and long-running cancellation affordance coverage. |
| `94fa1d7` | Web SSO handoff tenant audit timeout tuning | Added production SSO provider handoff, tenant switch audit trail, and launch timeout policy tuning coverage. |
| `495b6b1` | Backend launch SLA monitor timeout enforcement | Added server-side launch SLA monitor timeout, failed digest evidence, and 503 route handling. |
| `69279dd` | Web SSO callback account persistence | Added production IdP callback and error screens plus multi-tenant account picker persistence. |
| `1beec7b` | Web SSO step-up access review handoff | Added production IdP step-up/MFA recovery states and account access review handoff coverage. |
| `a94c361` | Web IdP device trust access review evidence | Added IdP device-trust and session re-auth policy evidence plus access review evidence export handoff coverage. |
| `d76e8ec` | Web session risk device revocation queue | Added production session risk scoring, device revocation queue, and IdP policy exception review coverage. |
| `0c9cbac` | Session policy exception approval workflow | Added security-owner approval workflow, anomaly notifications, audit evidence, and PostgreSQL operational records for session policy exceptions. |
| `41aa9c1` | Mobile high-risk session recovery | Added mobile high-risk session recovery contract, policy exception expiry fail-closed behavior, privileged anomaly owner routing, and expiry evidence in session risk UI. |
| `031a2fe` | Web policy exception expiry review E2E | Added screenshot-backed SSO access review coverage for expired device trust exceptions, mobile recovery evidence, tenant/session headers, and redacted IdP callback payloads. |
| `cf80a8c` | Web mobile auth recovery handoff E2E | Added mobile viewport expired-session SSO handoff coverage with compact recovery banner layout, tenant/session header checks, denied demo bootstrap, and raw provider token redaction. |
| `8a676ed` | Database promotion evidence gate | Added the database promotion evidence packet contract for PostgreSQL live readiness, backup/restore drills, operations evidence archival, artifact provenance, role/env boundaries, and redaction requirements. |
| `91534f8` | Live PostgreSQL production profile | Fixed live Postgres release gating so static DB contracts are isolated from live env values, older additive snapshot partitions backfill `sessionPolicyExceptionApprovals`, and `npm run verify:enterprise:postgres` passes with migration, restore, import, archive, smoke, and UI E2E evidence. |
| `6b2718d` | Database production role CI profile | Proves the PostgreSQL release gate under separated runtime, migration, backup, restore, and owner roles in CI; keeps live role contract and production grant drift checks passing instead of skipped; hardens runtime RLS tenant context and schema restore ownership routing. |
| `2d35ab3` | Database encrypted restore drill | Requires `DATABASE_BACKUP_ENCRYPTION_KEY` for the PostgreSQL release profile, makes the full release gate restore from an encrypted logical backup manifest, and decrypts temporary backups only inside the disposable restore workflow. |
| `09be7ca` | Database recovery policy evidence | Requires managed PITR, WAL archival, 15-minute RPO, 30-minute RTO, 35-day backup retention, and 30-day restore-drill cadence across production env contracts, encrypted backup manifests, restore drills, CI, and PostgreSQL release gates. |
| `15778a5` | Database timeout posture | Added runtime and migration lock, statement, idle-in-transaction, pool, and connection timeout policy across env contracts, pool config, migration session guards, runtime readiness, CI, and PostgreSQL release gates. |
| `e4ff806` | Database operations evidence freshness | Requires fresh paired encrypted backup and restore-drill evidence before archiving PostgreSQL operational records, including manifest pairing, max-age enforcement, temporary plaintext cleanup, and recovery-policy validation. |
| `60d9757` | Database operational record payload integrity | Adds canonical payload SHA-256 sealing for PostgreSQL operational records, fail-closed read-model digest verification, concurrent forensic lookup indexing, and rollback-only live tamper detection in the database release gate. |

## Release Gates

These commands are the current enterprise release gates:

- `npm run verify:enterprise-security-baseline`
- `npm run verify:enterprise-access-control-ui`
- `npm run verify:enterprise-roster-management-ui`
- `npm run verify:enterprise-security-settings-ui`
- `npm run verify:enterprise-assignment-management-ui`
- `npm run verify:enterprise-data-governance-ui`
- `npm run verify:enterprise-reports-ui`
- `npm run verify:enterprise-billing-ui`
- `npm run verify:enterprise-cross-workflow-ui`
- `npm run test:e2e:enterprise-ui-cross-workflow`
- `npm run verify:enterprise-role-journey-ui`
- `npm run test:e2e:enterprise-role-journey`
- `npm run verify:enterprise-session-tenant-operation-ui`
- `npm run test:e2e:enterprise-session-tenant-operation`
- `npm run verify:enterprise-district-launch-ui`
- `npm run verify:enterprise-compliance-policy-ui`
- `npm run verify:enterprise-admin-command-center-ui`
- `npm run verify:enterprise-object-auth`
- `npm run verify:enterprise-webhook-replay`
- `npm run verify:enterprise-integration-allowlist`
- `npm run verify:enterprise-ai-provider-resilience`
- `npm run verify:enterprise-ai-provider-observability`
- `npm run verify:enterprise-ai-eval-failover`
- `npm run verify:enterprise-ai-ops-evidence-archive`
- `npm run verify:enterprise-ai-ops-evidence-access`
- `npm run verify:enterprise-provider-credential-rotation`
- `npm run verify:enterprise-idempotency-keys`
- `npm run verify:enterprise-database-completion`
- `npm run verify:enterprise-database-promotion-evidence`
- `npm run verify:enterprise-db`
- `npm run verify:enterprise-secops-provenance`
- `npm run verify:enterprise-continuity-ledger`
- `npm run smoke:cloudflare-edge-preview`
- `npm run verify:cloudflare-deployment`
- `npm run verify:enterprise`
- `npm run verify:enterprise:audit` when registry access is available
- `ENTERPRISE_RUNTIME_TENANT_ID=tenant_prod ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://... DATABASE_BACKUP_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=... DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_PITR_RPO_MINUTES=15 DATABASE_PITR_RTO_MINUTES=30 DATABASE_BACKUP_RETENTION_DAYS=35 DATABASE_RESTORE_DRILL_CADENCE_DAYS=30 DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 DB_CONNECTION_TIMEOUT_MS=5000 DB_IDLE_TIMEOUT_MS=30000 DB_STATEMENT_TIMEOUT_MS=30000 DB_LOCK_TIMEOUT_MS=5000 DB_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_MIGRATION_STATEMENT_TIMEOUT_MS=300000 DB_MIGRATION_LOCK_TIMEOUT_MS=5000 DB_MIGRATION_IDLE_IN_TRANSACTION_SESSION_TIMEOUT_MS=60000 DB_POOL_MAX=20 DATABASE_MIGRATION_URL=postgres://... DATABASE_RESTORE_URL=postgres://... DATABASE_ROLE_DRILL_URL=postgres://... REQUIRE_DB_ROLE_DRILL=true DB_RUNTIME_ROLE=... DB_MIGRATION_ROLE=... DB_OWNER_ROLE=... DB_BACKUP_ROLE=... DB_RESTORE_ROLE=... npm run verify:enterprise:postgres`
- `DATABASE_BACKUP_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=... DATABASE_PITR_ENABLED=true DATABASE_WAL_ARCHIVE_ENABLED=true DATABASE_BACKUP_RETENTION_DAYS=35 npm run db:backup:encrypted`
- `DATABASE_RESTORE_URL=postgres://... DATABASE_BACKUP_ENCRYPTION_KEY=... npm run db:restore-drill -- --manifest=work/database-backups/latest.manifest.json --require-encrypted-backup`
- `ENTERPRISE_EVIDENCE_TENANT_ID=tenant_prod DATABASE_URL=postgres://... DATABASE_OPERATIONS_EVIDENCE_MAX_AGE_MINUTES=60 npm run db:archive-ops-evidence`
- `DATABASE_URL=postgres://... npm run db:archive-ai-ops-evidence`
- `DATABASE_URL=postgres://... npm run db:prune-idempotency -- --tenant-id=tenant_prod --dry-run`
- `npm run verify:enterprise-production-config:env` against the actual loaded production environment before promotion

## OWASP Baseline

As of 2026-06-18, the web application baseline uses OWASP Top 10:2025.
There is no separate OWASP web-app Top 10:2026 baseline used here. The OWASP
Smart Contract Top 10 : 2026 is tracked only as an out-of-scope trigger because
Digentra Classroom currently has no Web3 or smart contract surface.

### OWASP Top 10:2025 Web Application Security

| Category | Digentra control intent |
| --- | --- |
| A01:2025 - Broken Access Control | Keep route authorization coverage, tenant headers, session requirements, RBAC permission gates, RLS, and production role checks fail closed. |
| A02:2025 - Security Misconfiguration | Keep `.env.production.example`, Cloudflare Worker config, CORS, security headers, demo-mode blockers, and production env verification under gate. |
| A03:2025 - Software Supply Chain Failures | Keep `npm audit`, lockfile review, SBOM/dependency evidence, CI integrity, package override review, and CI/CD risk controls in the release path. |
| A04:2025 - Cryptographic Failures | Keep HTTPS-only origins, encrypted backups, no frontend secrets, signed webhooks, secret-safe database evidence archival, and strict database SSL expectations. |
| A05:2025 - Injection | Keep schema validation, parameterized PostgreSQL access, route contract generation, and no ad hoc query concatenation at boundaries. |
| A06:2025 - Insecure Design | Keep threat modeling, this baseline, production topology rules, forward-only migration rollback, and risk register workflows current. |
| A07:2025 - Authentication Failures | Keep enterprise session enforcement, SSO readiness, invitation acceptance controls, directory sync checks, and demo-session production deny rules. |
| A08:2025 - Software or Data Integrity Failures | Keep immutable migration checksums, `Idempotency-Key` replay ledgers, outbox idempotency, backup manifests, artifact provenance, redacted artifact evidence, and restore drills. |
| A09:2025 - Security Logging and Alerting Failures | Keep request ids, structured logs, audit integrity, readiness reports, service health, provider SLA observability, AI evaluation regression reports, redacted database operations evidence archival, AI operations evidence archival, secured AI operations evidence access, incident, and trust evidence workflows. |
| A10:2025 - Mishandling of Exceptional Conditions | Keep fail-closed verifier behavior, dirty migration detection, unknown migration drift detection, safe error output, database evidence redaction, provider timeout controls, provider failover policy, model policy rollback, and restore-drill cleanup. |

### OWASP API Security Top 10 2023

| Category | Digentra control intent |
| --- | --- |
| API1:2023 - Broken Object Level Authorization | Enforce tenant and object ownership at route, repository workflow, and RLS layers, including baseline and live-state object authorization checks for critical mutations. |
| API2:2023 - Broken Authentication | Enforce enterprise sessions, SSO bootstrap boundaries, revocation, and production demo denial. |
| API3:2023 - Broken Object Property Level Authorization | Validate mutation schemas and prevent clients from setting privileged fields. |
| API4:2023 - Unrestricted Resource Consumption | Keep API rate limits, AI budget controls, provider cost anomaly alerts, bounded provider failover attempts, outbox pacing, and LLM consumption limits. |
| API5:2023 - Broken Function Level Authorization | Keep permission gates for every enterprise route and fail verification on role-only shortcuts. |
| API6:2023 - Unrestricted Access to Sensitive Business Flows | Gate high-impact flows such as generation, exports, AI operations evidence access, roster sync, provider credential rotation, idempotent mutation replay, and model policy rollback changes. |
| API7:2023 - Server Side Request Forgery | Keep outbound integrations allowlisted through `ENTERPRISE_INTEGRATION_ALLOWED_HOSTS`, reject local/IP literal/non-HTTPS/userinfo destinations, and never proxy arbitrary URLs through privileged server paths. |
| API8:2023 - Security Misconfiguration | Keep production config, Cloudflare, CORS, header, and runtime env contracts enforced. |
| API9:2023 - Improper Inventory Management | Keep generated API coverage and server-only endpoint notes current. |
| API10:2023 - Unsafe Consumption of APIs | Keep OpenAI, fal.ai, IdP, LMS, and webhook integrations schema-validated, signed where applicable, replay-protected, allowlisted, timeout-bound, circuit-breaker protected, failover-attempt audited, SLA-observed, evidence-archived, response redaction enforced, and isolated from client secrets. |

### OWASP Mobile Top 10 2024

| Category | Digentra control intent |
| --- | --- |
| M1:2024 - Improper Credential Usage | No secrets in Expo public config, mobile bundles, or client storage. |
| M2:2024 - Inadequate Supply Chain Security | Keep lockfile, Expo/EAS dependency review, audit, and native package scrutiny in release. |
| M3:2024 - Insecure Authentication/Authorization | Mobile calls must use the same enterprise session, tenant, and permission model as web. |
| M4:2024 - Insufficient Input/Output Validation | Keep shared schemas and safe rendering for mobile input and generated AI output. |
| M5:2024 - Insecure Communication | Require HTTPS API origins and reject local/demo origins for production releases. |
| M6:2024 - Inadequate Privacy Controls | Keep export policy, DSR, retention, legal/privacy, and audit controls visible and gated. |
| M7:2024 - Insufficient Binary Protections | Track production EAS profiles, release channels, signing, and store distribution readiness before launch. |
| M8:2024 - Security Misconfiguration | Keep mobile release contract tied to `app.json`, `eas.json`, and production env expectations. |
| M9:2024 - Insecure Data Storage | Do not store provider secrets or sensitive tenant data in AsyncStorage; add secure native storage before sensitive offline support. |
| M10:2024 - Insufficient Cryptography | Use platform TLS, signed callbacks, encrypted backups server-side, and vetted native crypto if mobile encryption is later needed. |

### OWASP Top 10 for Large Language Model Applications 2025

| Category | Digentra control intent |
| --- | --- |
| LLM01:2025 - Prompt Injection | Keep AI policy preflight, prompt boundaries, teacher review, and generated output governance. |
| LLM02:2025 - Sensitive Information Disclosure | Keep secrets server-side, redact logs, avoid sending private tenant data unless explicitly required, and audit provider payloads. |
| LLM03:2025 - Supply Chain | Keep provider adapters explicit, SDK dependencies audited, and generated media/text providers governed. |
| LLM04:2025 - Data and Model Poisoning | Treat imported content, standards, prompts, and future RAG corpora as untrusted inputs with provenance. |
| LLM05:2025 - Improper Output Handling | Validate generated output before storage/rendering and keep unsafe output from triggering privileged actions. |
| LLM06:2025 - Excessive Agency | Keep AI jobs behind explicit user actions, policy gates, outbox controls, and no autonomous privileged tool execution. |
| LLM07:2025 - System Prompt Leakage | Do not expose system prompts, provider secrets, policy internals, or private runbook data to clients. |
| LLM08:2025 - Vector and Embedding Weaknesses | If RAG/vector search is added, require tenant partitioning, provenance, poisoning checks, and retrieval authorization. |
| LLM09:2025 - Misinformation | Keep teacher review, standards alignment, safety evaluations, AI evaluation regression reports, archived AI operations evidence, secured evidence exports, and traceable generation metadata. |
| LLM10:2025 - Unbounded Consumption | Keep rate limits, AI budgets, provider order controls, provider timeout behavior, circuit-breaker policy, bounded provider failover attempts, provider cost anomaly alerts, model policy rollback, and outbox throttling. |

### OWASP Top 10 for Agentic Applications 2026

Digentra Classroom does not yet ship autonomous agents that plan and act across
external tools, but AI operations must be ready for that enterprise risk class
before agentic workflows are introduced.

| Category | Digentra control intent |
| --- | --- |
| ASI01:2026 - Agent Goal Hijack | Keep user goals, system policy, tool outputs, imported content, and future agent instructions separated, reviewed, and auditable. |
| ASI02:2026 - Tool Misuse and Exploitation | Keep server-side tool and provider calls allowlisted, permission-gated, rate-limited, and idempotent. |
| ASI03:2026 - Identity and Privilege Abuse | Keep least-privilege enterprise actors, tenant scope, RLS, and service credentials separated for every AI action. |
| ASI04:2026 - Agentic Supply Chain Vulnerabilities | Keep SDKs, prompts, connectors, model configs, provider credentials, and generated artifacts inventoried and release-gated. |
| ASI05:2026 - Unexpected Code Execution (RCE) | Do not execute model output as code; isolate any future sandboxed execution behind explicit policy, egress, and audit controls. |
| ASI06:2026 - Memory & Context Poisoning | Treat memory, RAG, templates, imports, and conversation context as untrusted data with provenance and tenant partitioning. |
| ASI07:2026 - Insecure Inter-Agent Communication | Require signed, schema-validated, tenant-scoped, replay-protected messages before any agent-to-agent channel exists. |
| ASI08:2026 - Cascading Failures | Keep provider circuit breakers, bounded provider failover attempts, SLA observability, outbox pacing, rollback paths, and incident workflows connected. |
| ASI09:2026 - Human-Agent Trust Exploitation | Keep teacher/admin review, clear provenance, no hidden autonomy, and safe UX copy for AI-generated decisions. |
| ASI10:2026 - Rogue Agents | Require kill switches, AI evaluation regression evidence, archived AI operations evidence, model policy rollback, credential disablement, audit trails, and no autonomous privileged execution. |

### OWASP Top 10 CI/CD Security Risks

| Category | Digentra control intent |
| --- | --- |
| CICD-SEC-1 - Insufficient Flow Control Mechanisms | Require readiness gates before promotion and avoid bypassable manual deploy paths. |
| CICD-SEC-2 - Inadequate Identity and Access Management | Use least-privilege CI secrets, scoped deploy credentials, and protected environment approvals. |
| CICD-SEC-3 - Dependency Chain Abuse | Audit dependencies, preserve SBOM/dependency evidence, review lockfile changes, and pin trusted package manager behavior. |
| CICD-SEC-4 - Poisoned Pipeline Execution | Treat workflow changes as sensitive and review scripts that execute remote or generated code. |
| CICD-SEC-5 - Insufficient PBAC | Separate build, migration, backup, restore, and deploy permissions. |
| CICD-SEC-6 - Insufficient Credential Hygiene | Keep secrets out of source, public Expo config, logs, generated reports, database operations evidence archives, and local commits with the release secret scan gate. |
| CICD-SEC-7 - Insecure System Configuration | Keep CI, Cloudflare, database, and EAS production configuration checked by contract scripts. |
| CICD-SEC-8 - Ungoverned Usage of 3rd Party Services | Track OpenAI, fal.ai, Cloudflare, Expo/EAS, LMS, IdP, and email/SMS providers under explicit governance. |
| CICD-SEC-9 - Improper Artifact Integrity Validation | Preserve migration checksums, backup manifests, restore evidence, lockfile digests, SBOM/dependency evidence, and deploy artifact provenance. |
| CICD-SEC-10 - Insufficient Logging and Visibility | Upload or archive readiness reports, audit evidence, restore drills, and incident records. |

## Out-of-Scope Trigger

OWASP Smart Contract Top 10 : 2026 is not an active control surface because the
current product has no smart contracts, wallets, tokens, chain indexing, or
on-chain transaction signing. If any Web3 feature is introduced, add a Web3
security section, smart contract dependency inventory, testnet/mainnet release
policy, audit requirement, key-management model, and a dedicated verification
gate before implementation proceeds.

## Next Enterprise Backlog

- Mobile: after mobile-auth handoff E2E, add real App Store Connect and Play Console
  promotion evidence once store accounts, signing owners, and production bundle
  targets are fixed.
- Cloudflare: after local hardening, add account-scoped zone/ruleset automation,
  audit-clean Wrangler validation, and protected-environment deploy promotion
  once the real production zone target is fixed.
- CI/CD and SecOps: add SAST/SARIF upload when available, signed deployment
  artifact enforcement once the final deploy target is fixed, and a recurring
  tabletop incident drill record tied to operational evidence.
