# Enterprise Cloudflare Production Hardening

Digentra Classroom uses Cloudflare as the enterprise front door. PostgreSQL
remains the authoritative data plane for tenant records, audit trails, AI jobs,
assignments, media metadata, governance, and operational evidence.

## WAF Policy

Production zones must keep Cloudflare-managed WAF rules enabled for common web
application attacks, including OWASP-aligned managed rules, known bot controls,
credential stuffing protections, and protocol anomaly checks.
`cloudflare/enterprise-security-policy.json` is the local machine-readable
contract for the Cloudflare managed WAF, API Shield, bot protection, and
rate-limit posture. `npm run verify:cloudflare-deployment` fails if that policy
is missing required route classes, managed controls, or privacy-safe counting
characteristics.

Edge routing is intentionally narrow:

- Only `EDGE_ALLOWED_HOSTS` may reach the Worker.
- Only explicit HTTPS `ALLOWED_ORIGINS` receive credentialed CORS responses.
- `/api/enterprise/*` requires `X-Digentra-Tenant-Id` before the request can
  reach the origin.
- The Worker adds HSTS, frame, content-type, referrer, permissions, request id,
  release channel, and deployment provenance headers.
- The Worker adds `X-Digentra-Edge-Security-Policy` from
  `EDGE_SECURITY_POLICY_ID`; production edge routing fails closed if this policy
  id is not configured.
- WAF rules should challenge or block suspicious traffic before it reaches the
  origin. Do not move tenant data into WAF custom rules or logs.

## Rate Limit Policy

Cloudflare rate limiting should protect the edge before origin rate limits and
AI budget controls run. Use separate policies by route class:

| Route class | Policy intent |
| --- | --- |
| `/healthz` | High allowance, no tenant data, monitor availability only. |
| Static web routes | Cache-friendly allowance with bot controls and no credential leakage. |
| `/api/enterprise/*` reads | Tenant-aware API protection, credentialed CORS only, alert on bursts. |
| Enterprise mutations | Lower burst windows, idempotency required where supported, audit every denial. |
| AI generation and media routes | Tight burst windows aligned with AI budget controls and provider circuit breakers. |
| Webhooks | Signed or replay-protected server paths only; block unknown origins and IP literals. |
| Admin/export routes | Lowest burst tolerance, require enterprise session and tenant permission checks. |

Origin-side limits remain mandatory because Cloudflare rules are not a database
or authorization boundary. The origin limiter remains process-local defense in
depth only; production release requires `REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS=true`
and the Cloudflare security policy id must match the checked-in policy contract.

The API Worker also has an application-level quota guard for signed enterprise
sessions. Production `wrangler.api.jsonc` must keep
`WORKER_APP_RATE_LIMIT_REQUIRED=true`, `WORKER_APP_RATE_LIMIT_STORE=postgres`,
and a bounded `WORKER_APP_RATE_LIMIT_WINDOW_MS`. The guard runs after
PostgreSQL-backed session and permission validation and before tenant snapshot
hydration, derives the quota scope from verified tenant+actor+route context, and
uses `enterprise_rate_limit_counters` atomic `INSERT ... ON CONFLICT` counters.
If the PostgreSQL quota authority is unavailable, tenant-data routes fail
closed instead of falling back to per-isolate memory.

## Worker Preview Smoke

`npm run smoke:cloudflare-edge-preview` exercises the edge-router Worker
locally without a Cloudflare account. The smoke verifies:

- `/healthz` is answered at the edge without contacting the origin
- unknown hosts fail with `host_not_allowed`
- approved CORS preflight is handled at the edge
- enterprise API requests without tenant context fail closed
- proxied API requests keep request id, deployment id, release channel, tenant,
  and forwarded host evidence

`npm run smoke:cloudflare-api-worker-preview` exercises the Hono API Worker
entrypoint directly, without starting the retired Express harness. The smoke
verifies `/healthz` CORS, Worker runtime provenance, host
allowlisting, raw `DATABASE_URL` binding rejection, Hyperdrive-required
readiness, and the tenant-data Hyperdrive query-cache fail-closed guard.

`npm run smoke:cloudflare-api-worker-http-harness` starts the local enterprise
API harness in `ENTERPRISE_E2E_API_RUNTIME=worker` mode and serves the Hono API
Worker through a tiny HTTP bridge instead of `legacy:api:once`. The smoke proves
the harness emits Worker bridge provenance, health and readiness work over HTTP,
API Worker CORS/enterprise headers are applied, and disabled tenant-data Worker
routes fail closed. It also asserts disabled tenant routes preserve CORS and
that legacy migration headers (`X-Digentra-User-Id`, `X-Digentra-Role`) pass
preflight while authorization still fails closed without a verified session.

`npm run test:e2e:enterprise-worker-runtime` launches Expo web against the same
Worker HTTP harness. It verifies 12 enterprise surfaces render the Worker
fail-closed recovery state, each surface exposes the retry control through an
accessible button name, `/api/enterprise/*` tenant routes are observed as `503`
from the browser, and `/healthz` proves Cloudflare Worker runtime
plus allowed-origin CORS. The API Worker uses
`Cross-Origin-Resource-Policy: cross-origin` for JSON API responses so explicit
credentialed CORS allowlist decisions are not blocked by browser resource
policy during web/mobile migration.

The smokes write `work/cloudflare-edge-preview-smoke-report.json` and
`work/cloudflare-api-worker-preview-smoke-report.json`, and
`work/cloudflare-api-worker-http-harness-smoke-report.json`; the browser gate
writes `work/e2e/enterprise-worker-runtime-browser-report.json` plus one
screenshot per covered enterprise surface. They are wired into `npm run
verify:enterprise`, `npm run verify:enterprise:postgres`, the Cloudflare
deployment behavior contract, database-completion artifact validation,
production readiness, and the enterprise readiness workflow.

## Protected Rollback And Blue-Green Release

Protected Cloudflare production release evidence must prove rollback readiness
before the Worker can be promoted. `npm run verify:cloudflare-protected-deployment`
now requires the protected workflow to download the
`production-database-release-evidence` artifact into `work/` before the
Cloudflare evidence manifest is built.

The deployment manifest must bind these controls together:

- the currently active API Worker version id from `wrangler deployments status`
- the approved previous API Worker version id supplied as
  `previous_api_worker_version_id`
- the currently active Worker version id from `wrangler deployments status`
- the candidate Worker version id from the signed dry-run bundle
- the candidate API Worker version id resolved from the before/after
  `wrangler versions list` capture
- the exact API Worker rollback command using `wrangler.api.jsonc`
- the exact `wrangler rollback <previous-version>` command for the production
  Worker name
- the production route pattern that will receive the traffic switch
- the SHA-256 and byte size of `work/cloudflare-deployment-status.json`
- pre-promotion smoke commands for the edge deployment contract, API Worker
  contract, Hyperdrive contract, and API Worker dry-run
- post-rollback smoke commands for live edge evidence and runtime E2E evidence
- a 30-day protected rollback rehearsal cadence
- forward-only database migration posture tied to the downloaded production
  database promotion and operations evidence reports

Database rollback remains forward-only. If a deployed Worker must be rolled
back after a migration, use the previous Worker version only when the migration
was backward-compatible, then ship a corrective migration for data/schema repair.
Never run destructive down migrations against production as a traffic rollback
shortcut.

## Hyperdrive Decision

API execution is migrating into Cloudflare Workers through a strangler pattern.
The Express API remains the legacy Node origin while isolated/read-only routes
move first to `cloudflare/api-worker.ts` on Hono. Auth routes move after the
read-only surface is proven, and write/transaction-heavy routes move last.

`wrangler.api.jsonc` is the deploy contract for the API Worker. Production uses
Cloudflare Hyperdrive binding `HYPERDRIVE` and the Worker code reads database
connectivity only from `env.HYPERDRIVE.connectionString`. Raw `DATABASE_URL`,
migration URLs, provider API keys, session secrets, and backup encryption keys
are forbidden Worker bindings; the API Worker fails closed with
`forbidden_worker_secret_binding` if one is accidentally injected.

The production Hyperdrive config for Digentra Classroom is:

- binding: `HYPERDRIVE`
- Hyperdrive id: `0787991bfd2945038c15ecf606353b4a`
- origin database: existing DigitalOcean PostgreSQL 18 cluster,
  `digentra_classroom`
- origin user: `digentra_app`
- SSL mode: `require`
- origin connection limit: `20`
- SQL query caching: disabled

Production remote resource inventory is a separate release gate. Static
validation runs with `npm run verify:cloudflare-remote-resources`; protected
production promotion runs `npm run verify:cloudflare-remote-resources:env`.
The current-env gate is read-only and fails closed unless all expected
Cloudflare resources already exist:

- API Worker: `digentra-classroom-api-production`
- edge Worker: `digentra-classroom-edge-production`
- AI outbox dispatch Queue: `digentra-classroom-ai-outbox-dispatch`
- AI outbox dead-letter Queue: `digentra-classroom-ai-outbox-dispatch-dlq`

The same gate also checks Worker secret inventory by name, without reading
secret values. The API Worker must have `ENTERPRISE_METRICS_ACCESS_TOKEN` as a
Cloudflare Worker secret before protected production promotion. If
`ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL=true`, the API Worker must also
have `ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY`; if any AI media asset
Worker read/write flag is enabled, it must also have
`ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY`. The edge Worker currently has no
runtime secret contract and the gate fails if edge secrets are present. Raw
database URLs, migration URLs, backup encryption keys, global provider API keys,
and persistent session-token secrets remain forbidden Worker bindings because
production API data access must go through `HYPERDRIVE.connectionString` and
tenant/provider credentials must stay in their governed stores.

The protected `cloudflare-production` GitHub environment is the approved
credential bridge for the required API Worker runtime secret. During a protected
production deployment, the workflow validates that
`ENTERPRISE_METRICS_ACCESS_TOKEN` is present in GitHub environment secrets,
syncs it into `digentra-classroom-api-production` with `wrangler secret put`,
and then runs `npm run verify:cloudflare-remote-resources:env` so the remote
Worker secret inventory is proven before traffic promotion. The sync command
uses stdin and `WRANGLER_LOG=none`; secret values must never be printed,
uploaded in evidence, or copied into `wrangler.api.jsonc`.

Current live bootstrap status from July 1, 2026: the
`cloudflare-production` GitHub environment exists, its
`ENTERPRISE_METRICS_ACCESS_TOKEN` secret name is present, and the
`digentra-classroom-api-production` Worker secret inventory contains
`ENTERPRISE_METRICS_ACCESS_TOKEN` as a `secret_text` binding. The secret value
was freshly generated and was not printed, committed, or written to evidence.
GitHub rejected wait-timer environment protection on the current billing plan,
so the environment currently has no protection rules. Native GitHub
required-reviewer hardening remains the preferred environment administration
task before final production promotion.

Protected deployment verification now checks this live state directly. In
current-environment mode, `verify:cloudflare-protected-deployment:env` queries
`cloudflare-production` through GitHub's deployment environments API and fails
unless the environment has:

- a `required_reviewers` protection rule
- at least one reviewer
- `prevent_self_review=true`
- `can_admins_bypass=false`

The current live check fails because the environment has an empty
`protection_rules` array and `can_admins_bypass=true`. This is a launch blocker:
do not treat the protected deployment manifest's approval fields as sufficient
until either the GitHub environment policy is live or the signed external
approval fallback below is supplied and verified.

If the GitHub plan cannot support native environment required reviewers, the
only accepted fallback is `CLOUDFLARE_APPROVAL_MODEL=external_signed_approval`.
The protected workflow materializes
`CLOUDFLARE_PRODUCTION_APPROVAL_EVIDENCE_JSON` into
`work/cloudflare-production-approval-evidence.json`, and
`build-cloudflare-protected-deployment-evidence.mjs` records that file's
SHA-256 digest in the protected deployment manifest. The verifier then requires
schema `digentra-cloudflare-production-approval-v1`, `RS256` signature
verification with `CLOUDFLARE_APPROVAL_SIGNING_PUBLIC_KEY`, a payload hash over
canonical JSON, at least two MFA-reviewed approvers including `security` and
`platform`, no self-review, matching `CHG-*` ticket, matching git commit,
matching API Worker and edge Worker version ids, matching rollback version ids,
matching route pattern, matching signed-artifact bundle digests, required source
reports, bounded timestamps, and no secret-like keys or values. A manifest-only
approval or unsigned JSON file is not sufficient.

Use `npm run cloudflare:approval-evidence:template` only to prepare the
candidate-shaped approval file before signing. The generated
`work/cloudflare-production-approval-evidence.template.json` is explicitly
non-authoritative (`templateOnly: true`) and is rejected by
`verify:cloudflare-approval-evidence:env` until it is filled with the final
candidate ids/digests and RS256-signed outside the repository.

The signed fallback is now a pre-promotion control, not a post-deployment
attestation. The protected workflow uploads and resolves both the API Worker and
edge Worker candidate version ids first, then runs
`npm run verify:cloudflare-approval-evidence:env`, and only after that gate
passes may either `wrangler versions deploy` command run. The pre-promotion
gate builds its candidate manifest from the resolved version ids, dry-run bundle
digests, rollback ids, production route pattern, change ticket, git SHA, signed
artifact evidence digest, and required source reports. If any candidate changes
after approval, the approval is invalid and production traffic is not promoted.

## Production Host Contract

Production Worker config must use Digentra Classroom production hostnames, not
reserved documentation or staging hostnames. `wrangler.api.jsonc`,
`wrangler.jsonc`, and `.env.production.example` bind the production API and web
surfaces to:

- API: `https://api.classroom.digentra.co`
- web app: `https://app.classroom.digentra.co`
- admin app: `https://admin.classroom.digentra.co`

The Cloudflare and production-config verifiers include negative behavior checks
that reject `.example`, `.test`, `.invalid`, localhost, IP literals, and
`dev/demo/preview/sandbox/stage/staging` hostnames for production API, CORS, and
Worker allowlist surfaces. Staging may keep its own placeholder config until a
separate staging zone is provisioned, but production traffic promotion must use
the `classroom.digentra.co` hostnames above and must still capture live DNS,
route, TLS, WAF, Worker version, and runtime evidence before launch.
- Hyperdrive: `digentra-classroom-postgres-production`

Do not treat `wrangler deploy --dry-run` output as proof that those remote
resources exist. Missing Worker or Queue resources require an explicit,
reviewed infrastructure action before production traffic promotion.

Current production inventory evidence from July 1, 2026:

- API Worker `digentra-classroom-api-production` active version:
  `e6500b62-649a-4bbd-86c0-a0743624dc92`
- edge Worker `digentra-classroom-edge-production` active version:
  `ea721c64-a760-4d1a-aba2-a92ebe36e2ef`
- AI outbox dispatch Queue id: `c5e737a20afa4b8ba02c16bae2856168`
- AI outbox dead-letter Queue id: `aed9b9ae064d4a9089cb9c87335c326e`
- Dispatch Queue consumer: `digentra-classroom-api-production`, DLQ
  `digentra-classroom-ai-outbox-dispatch-dlq`, batch size `10`, max retries
  `5`, max concurrency `2`, retry delay `300`
- The full remote resource and Worker secret inventory gate now passes with
  `npm run verify:cloudflare-remote-resources:env` reporting 9/9 checks. This
  proves remote Worker, Queue, DLQ, Hyperdrive, and API Worker metrics-secret
  inventory by name only; it is not DNS, route, traffic-promotion, runtime E2E,
  or required-reviewer environment-protection evidence.

Tenant-scoped data must not use Hyperdrive query caching. Hyperdrive caching is
disabled for the production API Worker config, and
`DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA=true` is a release contract.
Future tenant-independent static catalog data may use a separate Hyperdrive
config only after a route-level test proves tenant id is absent from the query
and cache key. Do not enable query caching on the tenant data binding.

The first database-backed Worker migration slices are
`GET /api/enterprise/ai/budget`, `GET /api/enterprise/ai/model-configs`,
`GET /api/enterprise/ai/provider-observability`,
`GET /api/enterprise/ai/provider-credentials`,
`GET /api/enterprise/ai/evaluation-regressions`,
`GET /api/enterprise/ai/policy-decisions`,
`POST /api/enterprise/ai/jobs`,
`GET /api/enterprise/ai/jobs`,
`GET /api/enterprise/ai/jobs/:id`,
`GET /api/enterprise/ai/media-assets`,
`GET /api/enterprise/ai/media-assets/:id/access`,
`POST /api/enterprise/ai/media-assets/:id/quarantine`,
`DELETE /api/enterprise/ai/media-assets/:id`,
`POST /api/enterprise/ai/outbox-events/claim`,
`POST /api/enterprise/ai/outbox-events/:id/dispatch-result`,
`GET /api/enterprise/ai/outbox-events`,
`GET /api/enterprise/audit-log`,
`GET /api/enterprise/audit-log/integrity`,
`GET /api/enterprise/analytics`,
`GET /api/enterprise/resources/generated`,
`GET /api/enterprise/reports/usage`,
`GET /api/enterprise/ai/operations-evidence`,
`GET /api/enterprise/ai-safety/evaluations`,
`GET /api/enterprise/lms-sync-queue`, `GET /api/enterprise/incidents`,
`GET /api/enterprise/launch-work-orders`, `GET /api/enterprise/review-tasks`,
`GET /api/enterprise/service-health`,
`GET /api/enterprise/continuity`,
`GET /api/enterprise/support-sla`, `GET /api/enterprise/accessibility`, and
`GET /api/enterprise/legal-privacy`, and
`GET /api/enterprise/procurement-readiness`, plus
`POST /api/enterprise/students`,
`POST /api/enterprise/classrooms`,
`POST /api/enterprise/curriculum/standards`,
`POST /api/enterprise/data-governance/subject-requests`,
`POST /api/enterprise/workspace-mode`,
`POST /api/enterprise/incidents`,
`POST /api/enterprise/assignments`,
`PUT /api/enterprise/assignments/:id/rubric`, and
`POST /api/enterprise/assignments/:id/delivery`, and
`POST /api/enterprise/assignments/:id/lms-sync`, and
`POST /api/enterprise/assignments/:id/submissions`, and
`POST /api/enterprise/reports/exports`, and
`POST /api/enterprise/compliance/violations/:id/acknowledge`, and
`POST /api/enterprise/customer-success/health-review`, and
`POST /api/enterprise/security/sso-claims/evaluate`, and
`POST /api/enterprise/roster/sync-jobs/:id/run`.
They use Hono plus `pg` against
`env.HYPERDRIVE.connectionString`, open a per-request client, start a
transaction, set PostgreSQL RLS context with
`SELECT set_config('app.tenant_id', $1, true)`, and read only bounded
tenant-scoped PostgreSQL rows. AI budget reads
`enterprise_ai_budget_ledger` for current-month reserved/committed usage plus
approved `enterprise_ai_model_configs.cost_policy` budget limits and requires
`security.manage`; AI model configs read tenant and global
`enterprise_ai_model_configs` rows with provider/modality/status/timestamp and
JSON policy object validation, reject invalid provider/modality query filters
before opening PostgreSQL, and require `enterprise.read`; AI provider
observability reads recent tenant-scoped
`enterprise_ai_generation_jobs` rows plus tenant/global
`enterprise_ai_model_configs`, validates provider/status/modality/timestamp and
policy object authority before commit, computes SLA/cost anomaly evidence, and
requires `security.manage`; AI provider credentials read
`enterprise_ai_provider_credentials`, validate tenant/status/type/modalities,
timestamp, disabled-state, and rotation payload authority before commit, return
only safe credential DTOs with a hashed `secretRef` preview, and never select or
serialize `secret_hash`, raw `secret_ref`, or unapproved metadata; AI evaluation
regressions read
`enterprise_ai_generation_jobs` rows where `metadata ? 'aiSafetyEvaluationId'`,
validate status/risk/provider/flag payload authority before commit, build the
launch-blocking safety regression report in the Worker, and require
`security.manage`; AI policy decisions read `enterprise_policy_decisions`
rows for `resource.generate`, validate effect/allowed/requires-approval,
actor, entity, reasons, and rule-id authority before commit, and require
`security.manage`; AI jobs list/detail reads use tenant-scoped
`enterprise_ai_generation_jobs` rows, validate tenant/provider/model/status/
modality/timestamp/cost/latency and secret-free input/output/metadata authority
before commit, reject invalid list `limit` values and invalid detail path ids
before PostgreSQL, read details by `jobs.id::text = $2`, return safe
`not_found` for missing detail rows, roll back on cross-tenant or malformed
detail rows, keep tenant-data Hyperdrive caching fail-closed, and require
`resource.generate`; AI job submission writes require an `Idempotency-Key`,
reject invalid or secret-shaped payloads before mutation, use the same
PostgreSQL session authority plus `resource.generate`, check approved model
policy and active provider credential availability, reserve current-month budget
usage, insert the queued `enterprise_ai_generation_jobs` row, update credential
last-used metadata, insert an `ai.generation.queued` outbox event, and complete
the `enterprise_api_idempotency_keys` replay response in one transaction;
duplicate completed keys replay without creating another job and transaction
failures roll back without exposing Hyperdrive connection details; AI outbox
claim writes reject invalid claim JSON before PostgreSQL, require the same
PostgreSQL session authority plus `security.manage`, atomically move due
`pending` or stale `processing` AI outbox events to `processing` with
`FOR UPDATE SKIP LOCKED`, increment attempts, clear `last_error`, stamp
`last_attempted_at`, keep tenant-data Hyperdrive cache fail-closed, and roll
back on SQL or malformed returned rows; when
`ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE=true`, the claim route also requires
`AI_OUTBOX_DISPATCH_QUEUE` before opening PostgreSQL, commits the tenant-scoped
claim transaction first, then publishes minimal secret-free dispatch DTOs through
Cloudflare Queue `sendBatch`; Queue enqueue failure returns a redacted 503 and
leaves recovery to the stale-processing claim window. AI outbox dispatch-result
writes reject
invalid path ids, invalid JSON bodies, and secret-shaped dispatch errors before
PostgreSQL, require the same session authority plus `security.manage`, update
only tenant-owned AI outbox rows already in `processing`, record `sent`,
retrying `pending`, or terminal `failed` outcomes, move retry `available_at`,
clear or bound `last_error`, stamp `processed_at` for terminal outcomes, return
`ai_outbox_event_not_claimable` for rows outside that state, keep tenant-data
Hyperdrive cache fail-closed, and roll back on SQL or malformed returned rows;
the Cloudflare Queue consumer for `AI_OUTBOX_DISPATCH_QUEUE` is a separate
internal trust boundary, remains production-disabled by
`ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER=false`, requires the expected
`digentra-classroom-ai-outbox-dispatch` queue name, rejects invalid or
secret-shaped messages before PostgreSQL, acks poison messages, retries on
configuration or PostgreSQL failures, and when provider execution is not yet
enabled records `worker_ai_provider_dispatch_executor_not_configured` as a
bounded retrying AI outbox transition instead of fabricating provider success.
The queue binding, message DTO, queue names, and fail-closed message validator
live in `cloudflare/api-worker/aiOutboxQueue.ts` with focused unit tests and a
`verify:cloudflare-api-worker` boundary check so future producer/consumer work
does not re-collapse into the monolithic Worker entrypoint. Remote Cloudflare
Queue resource creation/deploy is an explicit infrastructure action and remains
separate from the code/config dry-run evidence until approved; AI media asset
reads use tenant-scoped
`enterprise_media_assets` rows, validate tenant, storage provider, storage key,
content type, checksum, status, deletion lifecycle, timestamp, and secret-free
metadata authority before commit, reject invalid `limit` values before opening
PostgreSQL, roll back on cross-tenant or malformed rows, keep tenant-data
Hyperdrive caching fail-closed, and require `resource.generate`; AI media asset
access reads one tenant-scoped `enterprise_media_assets` row by
`assets.id::text = $2`, rejects invalid path ids and `expiresInSeconds` values
before PostgreSQL, requires the asset to be `available`, rolls back on missing,
unavailable, cross-tenant, or malformed rows, and then uses Worker Web Crypto to
issue bounded SigV4 access for configured R2/S3 storage without placing storage
secrets in `wrangler.api.jsonc`; AI media asset lifecycle writes reject invalid
path ids and invalid JSON bodies before PostgreSQL, require
`security.manage`, read current `enterprise_media_assets` state inside tenant
RLS, prevent quarantining already deleted assets, keep delete idempotent, update
the asset lifecycle metadata, and insert the matching
`ai.media_asset.quarantined` or `ai.media_asset.deleted` outbox event in the
same transaction before commit; AI outbox
events read
`enterprise_outbox_events`, validate
status, attempts, tenant, timestamp ordering, and bounded secret-free payload
authority before commit, reject invalid status filters before PostgreSQL, keep
tenant-data Hyperdrive caching fail-closed, and require `security.manage`;
audit-log reads `enterprise_audit_log` entries inside the tenant RLS
transaction, validates returned tenant identity plus the required hash seal
fields before commit, rolls back on SQL, cross-tenant, or unsealed-row failure,
and requires `audit.read`;
audit-log integrity reads `enterprise_audit_log`, recomputes
the tamper-evident hash chain in the Worker, reports invalid chains as
`valid=false` integrity findings, rolls back on SQL failure, and requires
`audit.read`; analytics reads
the latest `record_type = 'analytics_snapshot'` singleton record, verifies
`payload_sha256` with `canonical-json-sha256-v1`, validates bounded usage
metrics, and requires `analytics.read`; usage reports combine the same
digest-verified analytics snapshot with `plan_usage_snapshot`,
`plan_limit_event`, `policy_violation`, and period-bounded
`enterprise_audit_log` activity inside one PostgreSQL transaction, reject
invalid periods before PostgreSQL, keep tenant-data Hyperdrive cache
fail-closed, verify operational-record payload digests and tenant authority,
and require `analytics.read`; generated resources read `enterprise_resources`
rows filtered to `content->>'source' = 'runtime:generation'`, reject invalid
`limit` values before PostgreSQL, validate returned tenant identity plus
required resource identity/title/type/subject/grade/timestamp authority before
commit, roll back on SQL, cross-tenant, or malformed rows, keep tenant-data
Hyperdrive cache fail-closed, and require `resource.generate`; service health reads
`record_type = 'service_health_check'`; continuity reads
`continuity_backup` and `restore_drill`; support SLA reads
`record_type = 'support_case'`; accessibility reads
`record_type = 'accessibility_artifact'`; legal/privacy reads
`record_type = 'legal_document'`; LMS sync queue reads
`record_type = 'lms_sync_run'` and requires the domain-specific
`assignment.lms_sync` permission; assignment LMS sync writes update assignment
LMS metadata plus delivery readiness, insert the matching `lms_sync_run`
operational record, and append sealed `assignment.lms_synced` audit evidence
inside one PostgreSQL transaction; LMS sync retry writes lock and
digest-verify the existing `lms_sync_run` operational record, reject
already-synced or retry-exhausted runs, update assignment LMS metadata plus
delivery readiness, upsert the retried `lms_sync_run`, and append sealed
`assignment.lms_sync.retry` plus `assignment.lms_synced` audit evidence inside
one PostgreSQL transaction; data export creation writes require `data.manage`,
validate bounded export bodies before PostgreSQL, lock student or
organization-unit scope references when provided, compute export record counts
from live PostgreSQL tenant data, upsert the digest-sealed `data_export`
operational record, and append sealed `data.export.completed` plus
`data.export.requested` audit evidence inside one PostgreSQL transaction; report
export creation writes require `reports.export`, validate bounded report
type/format/period bodies plus secret-shaped fields before PostgreSQL, reject
one-sided, reversed, malformed, or future report periods, compute usage/evidence
record metrics from live PostgreSQL read models, upsert the digest-sealed
`report_export` operational record, append sealed `report.export.completed` plus
`report.export.requested` audit evidence in the same transaction, and keep the
frontend/mobile mutation path compatible by refreshing the canonical
PostgreSQL-backed snapshot after narrow Worker mutation results; policy
violation acknowledgement writes share the policy-violation status transaction,
require `security.manage`, reject non-empty or non-JSON-compatible body payloads
before PostgreSQL, validate the presented session against PostgreSQL
`enterprise_sessions`, lock the digest-verified tenant policy-violation
operational record with `FOR UPDATE`, persist the acknowledged status and
actor/time evidence, append sealed `policy.violation.acknowledged` audit
evidence, roll back on operational or audit failure, and refresh frontend/mobile
state through the canonical PostgreSQL snapshot after the narrow Worker result;
tenant health review writes require `implementation.manage`, reject non-empty
action bodies before PostgreSQL, validate the presented session against
PostgreSQL `enterprise_sessions`, lock the digest-verified singleton
`tenant_health` operational record with `FOR UPDATE`, reject malformed
health/signal/review lifecycle payloads, persist reviewed actor/time evidence,
create customer-success notification evidence for `critical`/`at_risk` health,
append sealed `tenant.health.reviewed` audit evidence, roll back on operational,
notification, or audit failure, and refresh frontend/mobile state through the
canonical PostgreSQL snapshot after the narrow Worker result; risk remediation
plan writes require `implementation.manage`, validate bounded risk identifiers,
booleans, and notes before PostgreSQL, validate the presented session against
PostgreSQL `enterprise_sessions`, lock the tenant profile and active admin
notification evidence, verify operational record digests, build remediation
plans from PostgreSQL risk-register read models, create deterministic SHA-256
admin notification ids, append sealed `risk.remediation_plan.created` audit
evidence, roll back on notification or audit persistence failure, and refresh
frontend/mobile state through the canonical PostgreSQL snapshot after the
narrow Worker result; SSO claims evaluation writes require `security.manage`,
validate an exact bounded `email` plus `claims` body before PostgreSQL, reject
top-level token material, validate the presented session against PostgreSQL
`enterprise_sessions`, lock tenant security settings with `FOR UPDATE`, lock
digest-verified `sso_claim_mapping` operational rows with `FOR UPDATE OF
records`, evaluate allowed email domains and enabled SSO claim mappings from
PostgreSQL authority, return no raw or normalized claim values, append sealed
`sso.claims.evaluated` audit evidence with only safe metadata, and roll back on
mapping, authorization, or audit failure; data retention runs require
`data.manage`, validate
bounded retention mode bodies
before PostgreSQL, lock tenant security policy settings with `FOR UPDATE`,
compute cutoff summaries from live PostgreSQL tenant data, preserve
append-only audit logs and policy decisions while reporting them as summary
evidence, clean supported expired sessions, expired invitations, and
policy-violation operational records when `apply` is requested without legal
hold, upsert the digest-sealed `data_retention_run` operational record, and
append sealed `data.retention.run` audit evidence inside one PostgreSQL
transaction; data
subject request creation writes require `data.manage`, validate bounded
privacy-request bodies before PostgreSQL, lock the active student user row,
require persisted student-role authority, upsert the digest-sealed
`data_subject_request` operational record, and append sealed
`data.subject_request.created` audit evidence inside one PostgreSQL
transaction; assignment submission writes require
`student.access`, lock the assignment and student rows, enforce student
self-access or tenant/classroom scope, insert the matching
`assignment.submit` policy decision, upsert `enterprise_student_submissions`,
refresh assignment submission summary fields, and append sealed
`assignment.submission.created` audit evidence inside one PostgreSQL
transaction; assignment submission review writes require `assignment.review`,
lock the submission and assignment rows, enforce tenant-wide reviewer or
classroom-teacher scope from PostgreSQL authority, validate rubric criteria from
the assignment settings, update reviewed/returned submission feedback and
summary fields, and append sealed `assignment.submission.reviewed` audit
evidence inside one PostgreSQL transaction; incident queue reads
`record_type = 'enterprise_incident'`, validates tenant/status/severity/category
and runbook/timeline payload authority before commit, summarizes active,
resolved, severity, and SLA counts, and requires `implementation.manage`;
launch work-order queue reads `record_type = 'launch_work_order'`, joins
`enterprise_organization_units`, reads `enterprise_tenants.settings` launch
policy, derives district/school visibility from PostgreSQL session authority
instead of actor headers, validates tenant/org/status/priority/category/SLA
payload authority before commit, summarizes open/in-progress/blocked/completed,
SLA, escalation, assignment, and urgent counts, and requires
`implementation.manage`;
procurement readiness reads tenant profile/settings, identity/session/access
review counts, bounded operational procurement record types, organization-unit
launch scope, tenant launch policy, launch work-order rows, and
`enterprise_audit_log` rows inside one PostgreSQL RLS transaction, recomputes the
audit hash chain in the Worker, builds the legal/privacy, accessibility,
support, service-health, continuity, incident, launch, trust-score, and
procurement evidence packet from PostgreSQL data, and requires
`enterprise.read`;
review task queue reads `record_type = 'review_task'`, validates
tenant/type/status/priority/assigned-role/timestamp/SLA payload authority before
commit, summarizes open/in-progress/overdue/completed/urgent tasks, and requires
`approval.review`; AI
operations evidence reads only
`ai_evaluation_regression_evidence`, `ai_provider_failover_evidence`, and
`ai_provider_observability_evidence`, verifies `payload_sha256` with
`canonical-json-sha256-v1`, and requires `security.manage`; AI safety
evaluations read `enterprise_ai_generation_jobs` rows where
`metadata ? 'aiSafetyEvaluationId'`, validate status/risk/provider/flag
payload authority before commit, summarize cleared/needs-review/blocked/high
risk counts, and require `approval.review`.

These routes are intentionally disabled in production configuration until live edge
and session-authority evidence are captured.
`ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL=false`,
`ENABLE_WORKER_AUDIT_LOG_READ_MODEL=false`,
`ENABLE_WORKER_ANALYTICS_READ_MODEL=false`,
`ENABLE_WORKER_USAGE_REPORT_READ_MODEL=false`,
`ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL=false`, and
`ENABLE_WORKER_CONTINUITY_READ_MODEL=false`, and
`ENABLE_WORKER_SUPPORT_SLA_READ_MODEL=false`, and
`ENABLE_WORKER_ACCESSIBILITY_READ_MODEL=false`, and
`ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL=false`, and
`ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL=false`, and
`ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL=false`, and
`ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL=false`, and
`ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL=false`, and
`ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL=false`, and
`ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL=false`, and
`ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL=false`, and
`ENABLE_WORKER_AI_JOBS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL=false`, and
`ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL=false`, and
`ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL=false`, and
`ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL=false`, and
`ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL=false`, and
`ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL=false`, and
`ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL=false`, and
`ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL=false`, and
`ENABLE_WORKER_CLASSROOM_CREATE_WRITE_MODEL=false`, and
`ENABLE_WORKER_CURRICULUM_STANDARD_WRITE_MODEL=false`, and
`ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL=false`, and
`ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL=false`, and
`ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL=false`, and
`ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL=false`, and
`ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL=false`, and
`ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL=false`, and
`ENABLE_WORKER_TEACHER_SEAT_CREATE_WRITE_MODEL=false`, and
`ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL=false`, and
`ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL=false`, and
`ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL=false`, and
`ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL=false`, and
`ENABLE_WORKER_AI_BUDGET_READ_MODEL=false` are default production contracts.
When a flag is enabled for local/staging parity or a reviewed
production promotion, the route requires a bounded `X-Digentra-Tenant-Id` plus
a session proof from `X-Digentra-Session-Token`, the
`__Host-digentra-enterprise-session-token` cookie, or an `Authorization: Bearer`
value. The Worker does not receive `ENTERPRISE_SESSION_TOKEN_SECRET`; it computes
`sha256:<token>` and requires a matching active row in `enterprise_sessions`
under tenant RLS, then checks the session audience
`ENTERPRISE_SESSION_TOKEN_AUDIENCE=digentra-classroom-api`, token tenant/user/session
payload, joined user status, DB roles, and `enterprise.read` in the
`role_permission` operational records before reading tenant operational
read-model data. Routes with narrower duties can require a route-specific
permission, such as `assignment.lms_sync`, `approval.review`, or
`implementation.manage`, or `security.manage`, after the same
session-authority check.

The `POST /api/enterprise/students` Worker write slice remains production
disabled with `ENABLE_WORKER_STUDENT_CREATE_WRITE_MODEL=false` until protected
edge/session-authority evidence is captured. When enabled for reviewed preview
traffic, it rejects tenant-data Hyperdrive caching, invalid JSON, unknown body
fields, missing session authority, missing `roster.manage`, missing/archived
classrooms, classroom/organization-unit mismatches, and tenant or organization
student-capacity exhaustion before durable success. The PostgreSQL transaction
sets tenant RLS context, locks the classroom, verifies plan usage and active
assignment authority, inserts the student row and `student` role, increments
the classroom counter, and appends sealed `student.created` audit evidence
before commit. The response is snapshot-less and narrow, so clients hydrate the
returned student locally without falling back to stale JSON state.

The `POST /api/enterprise/classrooms` and
`POST /api/enterprise/curriculum/standards` Worker write slices follow the same
disabled-by-default production posture. Classroom creation requires
`roster.manage`, locks the teacher staff row, resolves organization-unit
authority, inserts the tenant-scoped `enterprise_classrooms` row, verifies the
persisted row, and appends sealed `classroom.created` audit evidence before
commit. Curriculum standard creation requires `curriculum.manage`, generates a
non-sequential standard id, locks duplicate normalized-code candidates, writes
the digest-sealed `curriculum_standard` operational record, and appends sealed
`curriculum.standard.created` audit evidence before commit. Both routes reject
invalid JSON, unknown fields, missing session authority, unsafe tenant-data
Hyperdrive caching, and persistence failures before durable success, and both
return narrow snapshot-less DTOs for frontend/mobile hydration.

The `POST /api/enterprise/roster/sync-jobs` Worker write slice is also
disabled-by-default with `ENABLE_WORKER_ROSTER_SYNC_JOB_WRITE_MODEL=false`.
When enabled for reviewed preview traffic, it rejects unsafe tenant-data
Hyperdrive caching, missing tenant authority, invalid content types, oversized
JSON, unknown fields, malformed ids/source/mode/frequency/status, unsafe
provider names, invalid roster payload rows, invalid email/role values, and
enabled jobs with no sample payload before PostgreSQL. The transaction validates
the session-token hash against `enterprise_sessions`, requires
`roster.manage`, sets tenant RLS context, locks existing `roster_sync_job`
operational records with `FOR UPDATE` during updates, writes the digest-sealed
operational record, and appends sealed `roster.sync.scheduled` audit evidence
before commit. Snapshot hydration happens only after the write commits, and the
Cloudflare API Worker route inventory gate now compares the canonical contract
against real non-test `server/api/*.ts` Express declarations so remaining
write-route counts cannot be hidden by stale contract metadata.

The `POST /api/enterprise/roster/sync-jobs/:id/run` Worker write slice follows
the same disabled-by-default production posture with
`ENABLE_WORKER_ROSTER_SYNC_JOB_RUN_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant authority, invalid path ids, non-empty or malformed request bodies,
missing PostgreSQL session authority, paused sync jobs, missing plan-usage
authority, roster validation errors, capacity breaches, and entity/operational
persistence failures before durable success. The Worker sets tenant RLS context
inside one serializable transaction, locks the target `roster_sync_job`
operational record with `FOR UPDATE`, reads organization units, staff,
classrooms, students, active assignment counts, and `plan_usage_snapshot` from
PostgreSQL, writes teacher/classroom/student rows only when the import is
valid, writes digest-sealed roster import/run/job/issue/notification
operational records, appends sealed `roster.import.*` and `roster.sync.run`
audit evidence, and hydrates the canonical PostgreSQL snapshot only after
commit. Validation ordering treats duplicate teacher emails and duplicate
classroom names inside the same import as blocking errors rather than existing
record warnings. The local contract reported 6 remaining write routes after
this migration.

The `POST /api/enterprise/roster/imports` Worker write slice follows the same
disabled-by-default production posture with
`ENABLE_WORKER_ROSTER_IMPORT_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant authority, oversized/non-JSON/unknown-field bodies, empty imports,
invalid source or mode values, unsafe idempotency keys, malformed roster rows,
missing PostgreSQL session authority, missing `roster.manage`, replay payload
hash conflicts, validation errors, capacity breaches, and
entity/operational/audit persistence failures before durable success.

The PostgreSQL transaction sets tenant RLS context, validates the session-token
hash against `enterprise_sessions`, locks matching `roster_import_run`
idempotency records with `FOR UPDATE`, and returns a
`roster.import.idempotent_replay` audit entry without creating duplicate
teacher/classroom/student rows when a matching idempotency payload is found.
For new imports it reads organization units, staff, classrooms, students,
active assignment counts, and `plan_usage_snapshot` from PostgreSQL; applies
teacher/classroom/student/role/classroom-count writes only after validation
passes; writes digest-sealed `roster_import_run`, issue, and roster-import
notification operational records; appends sealed `roster.import.*` audit
evidence; and hydrates the canonical PostgreSQL snapshot only after commit.
Blocked imports are committed business outcomes and do not write roster entity
rows. Persistence, malformed authority, replay conflict, snapshot, or rollback
failures do not fall back to JSON or leak Hyperdrive connection strings,
session material, or payload secrets. The current local contract reports 5
remaining write routes after this migration.

The `POST /api/enterprise/implementation/activate` Worker write slice follows
the same disabled-by-default production posture with
`ENABLE_WORKER_TENANT_LAUNCH_ACTIVATION_WRITE_MODEL=false`. When enabled for
reviewed preview traffic, it rejects unsafe tenant-data Hyperdrive caching,
missing tenant headers, invalid content types, oversized bodies, unknown body
fields, missing session authority, missing `implementation.manage`, tenant
states outside `implementation`, blocked launch readiness, unacknowledged launch
warnings, and critical-risk activation without remediation evidence before
durable success. The PostgreSQL transaction sets tenant RLS context, validates
the session-token hash against `enterprise_sessions`, locks the tenant row with
`FOR UPDATE`, reads launch readiness, launch policy, risk, audit integrity, AI
safety, and work-order evidence from PostgreSQL, persists tenant status as
`active`, and appends sealed `tenant.launch.activated` audit evidence before
commit. Blocked readiness or warning-gate rejections intentionally commit their
sealed gate audit before returning 409, while persistence failures roll back.
The success response hydrates from the canonical PostgreSQL snapshot read model
instead of stale JSON fallback state.

The `POST /api/enterprise/workspace-mode` Worker write slice follows the same
disabled-by-default production posture with
`ENABLE_WORKER_WORKSPACE_MODE_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant headers, invalid content types, invalid JSON, oversized or unknown body
fields, unsupported workspace modes, missing session authority, and missing
`workspace.manage` before durable success. The PostgreSQL transaction sets
tenant RLS context, validates session-token authority against
`enterprise_sessions`, locks the current user row with `FOR UPDATE`, updates only
that user's `enterprise_users.metadata.mode` authority, and appends sealed
`workspace.mode.updated` audit evidence before commit. The response is
snapshot-less and narrow
(`{ success, result: { mode, previousMode, tenantId, userId } }`), and clients
hydrate it only through a fail-closed frontend/mobile validator that rejects
malformed, cross-tenant, cross-user, unsupported, or stale-previous-mode results
instead of trusting stale JSON fallback state.

The `POST /api/enterprise/incidents` Worker write slice follows the same
disabled-by-default production posture with
`ENABLE_WORKER_INCIDENT_CREATE_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant headers, invalid content types, invalid JSON, oversized or unknown body
fields, secret-shaped fields, unsupported incident categories/severities/roles,
unsafe owner identifiers, missing session authority, and missing
`implementation.manage` before durable success. The PostgreSQL transaction sets
tenant RLS context, validates session-token authority against
`enterprise_sessions`, resolves the active owner when supplied, writes the
`admin_notification`, optional `launch_work_order`, and `enterprise_incident`
operational records through the canonical payload digest upsert path, appends
sealed `incident.work_order.created` and `incident.created` audit evidence, and
returns a narrow snapshot-less incident/queue/work-order result after commit.
Frontend and mobile hydrate this result only through a fail-closed validator
that rejects malformed, cross-tenant, unsupported-status, or malformed queue and
work-order payloads before mutating local state.

The `POST /api/enterprise/assignments` Worker write slice follows the same
disabled-by-default production posture with
`ENABLE_WORKER_ASSIGNMENT_CREATE_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant headers, invalid content types, invalid JSON, oversized or unknown body
fields, unsafe classroom/approval ids, malformed resource metadata, future or
inverted resource timestamps, nested secret-shaped resource keys, missing
session authority, missing `assignment.create`, classroom scope mismatches, and
approval/resource mismatches before durable success. The PostgreSQL transaction
sets tenant RLS context, validates session-token authority against
`enterprise_sessions`, reads tenant policy, locks the classroom with
`FOR UPDATE`, enforces tenant-wide staff or classroom-teacher scope, inserts the
`assignment.create` policy decision, upserts the generated resource into
`enterprise_resources`, inserts the assignment into `enterprise_assignments`,
and appends sealed `assignment.created` audit evidence before commit. The
response is snapshot-less and narrow
(`{ success, result: { assignment, blockers, status, warnings } }`), and clients
hydrate it only through a fail-closed frontend/mobile validator that rejects
malformed, cross-tenant, cross-classroom, cross-organization, or secret-bearing
assignment payloads instead of trusting stale JSON fallback state.

The `PUT /api/enterprise/assignments/:id/rubric` Worker write slice follows the
same disabled-by-default production posture with
`ENABLE_WORKER_ASSIGNMENT_RUBRIC_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant headers, invalid assignment ids, invalid JSON or unknown body fields,
oversized rubric payloads, malformed criteria/standard ids, missing session
authority, missing `assignment.review`, missing assignments, teachers outside
their classroom scope, and referenced standards that are absent from
PostgreSQL authority. The PostgreSQL transaction sets tenant RLS context,
locks the assignment row with `FOR UPDATE`, verifies session-token authority
against `enterprise_sessions`, writes `settings.rubric` plus assignment
standard ids to `enterprise_assignments`, preserves the legacy assignment
settings projection, and appends sealed `assignment.rubric.updated` audit
evidence before commit. The response is snapshot-less and narrow
(`{ success, result: { assignmentId, rubric, standardIds } }`), and clients
hydrate it only through a fail-closed frontend/mobile validator that rejects
malformed or secret-bearing rubric payloads instead of trusting stale JSON
fallback state.

The `POST /api/enterprise/assignments/:id/delivery` Worker write slice follows
the same disabled-by-default production posture with
`ENABLE_WORKER_ASSIGNMENT_DELIVERY_WRITE_MODEL=false`. When enabled for reviewed
preview traffic, it rejects unsafe tenant-data Hyperdrive caching, missing
tenant headers, invalid assignment ids, invalid content types, invalid JSON,
oversized or unknown body fields, unsupported delivery actions, missing session
authority, missing `assignment.create`, missing assignments, teachers outside
their classroom scope, reminder attempts before student visibility, and publish
attempts that fail readiness or policy checks before durable success. The
PostgreSQL transaction sets tenant RLS context, validates session-token
authority against `enterprise_sessions`, locks the assignment row with
`FOR UPDATE`, resolves classroom/LMS/tenant policy authority, records
`assignment.deliver` policy decisions for publish attempts, updates
`enterprise_assignments.status`, `delivery_status`, and delivery settings, and
appends sealed `assignment.delivery.updated` or `assignment.reminder.sent` audit
evidence before commit. The response is snapshot-less and narrow
(`{ success, result: { assignment, blockers, deliveryStatus, studentVisible,
warnings } }`), and clients hydrate it only through a fail-closed
frontend/mobile validator that rejects malformed or secret-bearing assignment
payloads instead of trusting stale JSON fallback state.

Local `wrangler dev` must not load the Node/Express `.env` file into the Worker.
Use `npm run dev:cloudflare-api`, which launches Wrangler with a sanitized child
environment and an empty env-file. When previewing the production Hyperdrive
binding locally, set only
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`; do not pass
`DATABASE_URL` into the Worker environment.

No tenant data moves to D1/KV/R2 as a shortcut. Those services may be used later
only for cache, object, queue, or edge concerns with PostgreSQL preserved as the
authoritative data plane.

## Deployment Provenance

Every Cloudflare promotion must capture:

- Git commit SHA and release channel in `EDGE_DEPLOYMENT_ID` and
  `EDGE_RELEASE_CHANNEL`
- `npm run verify:enterprise` or `npm run verify:enterprise:postgres` output
- `npm run smoke:cloudflare-edge-preview` output
- `npm run smoke:cloudflare-api-worker-preview` output
- `npm run smoke:cloudflare-api-worker-http-harness` output
- `npm run verify:cloudflare-deployment` output
- `npm run verify:cloudflare-api-worker` output
- `npm run deploy:cloudflare-api:dry-run` output for the API Worker
- `npm run audit` output with no moderate-or-higher vulnerabilities
- `npm run verify:cloudflare-deployment`,
  `npm run verify:cloudflare-api-worker`,
  `npm run verify:cloudflare-hyperdrive-live`, and Worker dry-run output from
  an audit-clean Wrangler version. The API Worker dry-run command is
  `wrangler versions upload --config wrangler.api.jsonc --env production --name digentra-classroom-api-production --dry-run --outdir work/cloudflare-api-worker-dry-run`
  through `npm run deploy:cloudflare-api:dry-run`, and the generated bundle
  directory must be retained with the signed-artifact evidence.
- Worker version id, route/zone target, deploy actor, and rollback target
- artifact bundle containing `work/*.json` readiness reports

## Protected Deployment Evidence

Cloudflare production promotion must run through the `cloudflare-production`
GitHub protected environment. The manual workflow path requires a reviewed
change ticket, an approved rollback API Worker version id, an approved rollback
edge Worker version id, environment reviewers, and a secret-free evidence manifest at
`CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH`.

`npm run verify:cloudflare-protected-deployment` writes
`work/cloudflare-protected-deployment-report.json`. Production or explicit
Cloudflare deployment profiles fail closed unless
`REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE=true` and the evidence path
points to `work/cloudflare-protected-deployment-evidence.json` or another
reviewed local `work/*.json` manifest.

The evidence manifest must prove:

- `npm run verify:cloudflare-deployment` and
  `npm run verify:cloudflare-api-worker` and
  `npm run verify:cloudflare-hyperdrive-live` completed before deploy work
- `npm run verify:cloudflare-wrangler-lock` attested the exact lockfile-installed Wrangler version before production credentials were used
- `./node_modules/.bin/wrangler versions upload --config wrangler.api.jsonc --env production --name "$CLOUDFLARE_API_WORKER_NAME" --dry-run --outdir work/cloudflare-api-worker-dry-run` completed and produced a hashed API Worker dry-run bundle
- API Worker versions were listed before and after upload, resolved into
  `CLOUDFLARE_API_WORKER_VERSION_ID`, deployed at 100%, and captured in
  `work/cloudflare-api-worker-deployment-status.json`
- `./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name "$CLOUDFLARE_WORKER_NAME" --dry-run --outdir work/cloudflare-worker-dry-run` completed and produced a hashed dry-run bundle
- `./node_modules/.bin/wrangler deployments status --env production --json` was captured
- `wrangler deployments status` output was archived as production state evidence
- the GitHub environment was `cloudflare-production` with required reviewers and
  self-review prevention, or the `external_signed_approval` fallback carried a
  target-bound `digentra-cloudflare-production-approval-v1` manifest with a
  verified RSA signature, two MFA-reviewed approvers, and matching deployment
  digests
- native approval identity was read from GitHub's workflow-run review-history
  API; the dispatcher was recorded separately and did not appear in the
  reviewer set
- native evidence recorded when GitHub's review history was observed because
  that API does not expose an approval-event timestamp; signed external evidence
  retained its reviewer-supplied approval timestamps
- approval provenance matched the current workflow run id, run attempt, and Git
  commit SHA before production secret rotation or Worker promotion
- the Worker route is HTTPS, production-only, and tied to the checked-in
  Cloudflare security policy id
- signed artifact evidence includes both the `cloudflare_api_worker` and
  `cloudflare_worker` artifacts, and their digests match the protected
  deployment bundle digests
- rollback is executable with `./node_modules/.bin/wrangler rollback <VERSION_ID> --message cloudflare-production-rollback`
- `wrangler rollback` remains the approved rollback command family
- no API tokens, database URLs, provider keys, private keys, or session material
  appear in the manifest

Wrangler is committed as a dev dependency only while `npm run audit` remains
green. If a future Wrangler update introduces moderate-or-higher audit findings,
pin or isolate the deployment toolchain and attach the SBOM/audit report to the
release evidence before promotion.

## Live Edge Evidence

Protected deployment evidence proves the planned Worker artifact, approval, and
rollback path. Production traffic sign-off also needs live edge observation from
the actual Cloudflare route.

Set `REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE=true` and
`CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH=work/cloudflare-live-edge-evidence.json`,
then run `npm run verify:cloudflare-live-edge-evidence:env`. The manifest schema
is `digentra-cloudflare-live-edge-evidence-v1`.

Generate the manifest with `npm run cloudflare:live-edge:evidence:collect`
after the protected deployment evidence has been built. The collector reads
Cloudflare DNS, zone security settings, rulesets, API Shield settings, the live
HTTPS route response, and the verified TLS certificate, then writes only safe
assertions and SHA-256 digests to `work/cloudflare-live-edge-evidence.json`. It
refuses unproxied DNS, responses that set cookies, missing required edge
headers, invalid TLS, missing Worker version evidence, or a manifest that fails
`validateCloudflareLiveEdgeEvidenceManifest`.

The live edge manifest must prove:

- DNS is authoritative, proxied through Cloudflare, and represented only by a
  SHA-256 record-set digest
- TLS is HTTPS-only, uses TLS 1.2 or 1.3, has HSTS preload behavior, and the
  observed certificate is not near expiry
- WAF managed rules, rate limits, bot protection, and API Shield are enabled for
  the checked-in `digentra-cloudflare-enterprise-security-2026-06-19` policy
- the live response carries the expected security and provenance headers,
  including `X-Digentra-Edge-Security-Policy` and production release channel
- the active Worker version, rollback Worker version, signed bundle digest, and
  source reports are recorded
- a protected reviewer and change ticket approved the live-edge observation

Live evidence keeps the rule that raw response bodies or full headers are never written. Store only explicit safe header assertions, SHA-256 digests, Worker ids, reviewer metadata, and source report paths under `work/`.

## SSO Claim Mapping Worker Write Model

As of commit `8220ecc`, `POST /api/enterprise/security/sso-claim-mappings` is
implemented in the API Worker behind
`ENABLE_WORKER_SSO_CLAIM_MAPPING_WRITE_MODEL=false`. Keep the flag disabled in
production until protected deployment evidence, live Hyperdrive evidence, and
live edge/session authority evidence are captured for the API Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`security.manage`, writes the `sso_claim_mapping` operational record with
`payload_sha256`, and appends sealed `sso.claim_mapping.upserted` audit evidence
inside one transaction. At this migration slice the local contract reported 28
remaining write routes.

## SSO Hardening Worker Write Model

As of commit `f08d3a4`, `POST /api/enterprise/security/sso-hardening` is
implemented in the API Worker behind
`ENABLE_WORKER_SSO_HARDENING_WRITE_MODEL=false`. Keep the flag disabled in
production until protected deployment evidence, live Hyperdrive evidence, and
live edge/session authority evidence are captured for the API Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`security.manage`, locks tenant SSO settings, updates `settings.sso`, upserts
the staff-domain and admin-group `sso_claim_mapping` operational records with
`payload_sha256`, appends sealed `sso.updated` and
`sso.claim_mapping.upserted` audit evidence, and rolls back the whole
transaction on audit or persistence failure. Frontend/mobile clients now hydrate
the narrow Worker `{ sso, mappings, ssoReadiness }` result without falling back
to stale JSON snapshot data. The current local contract reports 27 remaining
write routes after this migration.

## Policy Violation Work-Order Worker Write Model

As of commit `c19213a`,
`POST /api/enterprise/compliance/violations/work-orders` is implemented in the
API Worker behind
`ENABLE_WORKER_POLICY_VIOLATION_WORK_ORDER_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data
Hyperdrive query caching, validates PostgreSQL session authority, requires
`security.manage`, validates bounded `violationIds` and `note` input before
PostgreSQL, locks matching tenant `policy_violation` operational rows with
`FOR UPDATE`, skips violations that already have active work orders, writes
digest-sealed `launch_work_order` and `admin_notification` operational records,
appends sealed `policy.violation.work_orders.created` and
`launch.work_order.created` audit evidence, and rolls back the whole
transaction on audit or persistence failure. The current local contract reports
26 remaining write routes after this migration.

## District Launch Unit Action Worker Write Model

As of commit `5c199bf`,
`POST /api/enterprise/district-launch-console/actions` is implemented in the API
Worker behind
`ENABLE_WORKER_DISTRICT_LAUNCH_UNIT_ACTION_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data
Hyperdrive query caching, validates PostgreSQL session authority, requires
`implementation.manage`, validates the bounded action, note, and
organization-unit input before PostgreSQL, locks the target organization unit
with `FOR UPDATE`, rejects archived or out-of-scope units, updates launch unit
status for activate/pause actions, writes digest-sealed `launch_work_order` and
optional `admin_notification` operational records, appends sealed
`district_launch.unit_action` and `launch.work_order.created` audit evidence,
and rolls back the whole transaction on audit or persistence failure. The
success response is hydrated from PostgreSQL snapshot and district launch
console read models. The current local contract reports 25 remaining write
routes after this migration.

## Tenant Launch Sign-Off Worker Write Model

`POST /api/enterprise/implementation/sign-off` is implemented in the API Worker
behind `ENABLE_WORKER_TENANT_LAUNCH_SIGN_OFF_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data
Hyperdrive query caching, validates PostgreSQL session authority, requires
`implementation.manage`, validates acknowledgement booleans and bounded notes
before PostgreSQL, locks the tenant launch profile with `FOR UPDATE`, checks the
live launch evidence gate, locks the `customer_success_plan`, moves it to the
`adoption` lifecycle stage through the digest-sealed operational-record upsert
path, appends sealed `tenant.launch.signed_off` audit evidence, and rolls back
the whole transaction on audit or persistence failure. The success response is
hydrated from the PostgreSQL launch-evidence read model. The current local
contract reports 22 remaining write routes after this migration.

## Demo Session Worker Closure

`POST /api/enterprise/auth/demo-session` is claimed by the API Worker behind
`ENABLE_WORKER_DEMO_SESSION_WRITE_MODEL=false`. Keep the flag disabled in
production. Even when enabled for verification, the route validates a bounded
`{ userId, deviceName }` JSON body and then returns
`demo_session_creation_disabled`; it does not open a PostgreSQL client, write
`enterprise_sessions`, set a session cookie, or return snapshot fallback data.

This route is a production closure for the legacy demo-session mint surface, not
a user-login implementation. Real login must flow through signed SSO or
invitation acceptance paths backed by PostgreSQL `enterprise_sessions` authority.
The current local contract reports 21 remaining write routes after this closure.

## Policy Readiness Hardening Worker Write Model

`POST /api/enterprise/security/policy-readiness-hardening` is implemented in the
API Worker behind
`ENABLE_WORKER_POLICY_READINESS_HARDENING_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data
Hyperdrive query caching, validates PostgreSQL session authority, requires
`security.manage`, validates the bounded `{ note }` body before PostgreSQL,
locks tenant policy violations and launch work orders with `FOR UPDATE`, creates
missing policy remediation work orders, completes active remediation work
orders, resolves linked and remaining policy violations, writes only
digest-sealed operational records, appends sealed audit evidence, and rolls back
the single writer transaction on audit, persistence, malformed-row, or evidence
read failure. The response preserves the existing snapshot result contract after
commit. The current local contract reports 20 remaining write routes after this
migration.

## Access Review Readiness Hardening Worker Write Model

`POST /api/enterprise/security/access-review-hardening` is implemented in the
API Worker behind
`ENABLE_WORKER_ACCESS_REVIEW_HARDENING_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data
Hyperdrive query caching, validates PostgreSQL session authority, requires
`security.manage`, validates bounded access-review period and completion-note
input before PostgreSQL, locks the completed/open access-review candidate with
`FOR UPDATE`, idempotently returns completed reviews, or creates and completes
the access review in one writer transaction. It writes
`enterprise_access_reviews`, appends sealed `access.review.created` and
`access.review.completed` audit evidence, builds procurement/trust evidence
from PostgreSQL before commit, and rolls back the single writer transaction on
audit, persistence, malformed-row, or evidence-read failure. The response
preserves the existing top-level snapshot/review hardening contract after
commit. The current local contract reports 19 remaining write routes after this
migration.

## IdP Directory Sync Job Run Worker Write Model

`POST /api/enterprise/security/idp-directory-sync/jobs/:jobId/run` is
implemented in the API Worker behind
`ENABLE_WORKER_IDP_DIRECTORY_SYNC_JOB_RUN_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`security.manage`, validates the bounded `{ trigger }` body and `jobId` path
parameter before PostgreSQL mutation, locks the `idp_directory_sync_job`
operational record with `FOR UPDATE`, writes queued/processing/finalized
`idp_directory_event` operational records, runs the shared IdP directory sync
core, updates the job `lastRunAt`, `lastRunStatus`, `nextRunAt`, and status
from the same transaction, appends sealed `idp.directory_event.queued` and
`idp.directory_sync.run` audit evidence, and rolls back on persistence, audit,
or malformed authority failure. Blocked syncs remain committed business results:
the run returns `blocked`, the event moves to `retrying`, and the job moves to
`needs_attention` without falling back to JSON state. The current local
contract reports 13 remaining write routes after this migration.

## IdP Directory Event Retry Worker Write Model

`POST /api/enterprise/security/idp-directory-sync/events/:eventId/retry` is
implemented in the API Worker behind
`ENABLE_WORKER_IDP_DIRECTORY_EVENT_RETRY_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`security.manage`, validates the `idp_event_*` path parameter before PostgreSQL
mutation, locks the `idp_directory_event` operational record with `FOR UPDATE`,
rejects already completed events, locks the referenced
`idp_directory_sync_job` operational record with `FOR UPDATE`, writes
processing and finalized `idp_directory_event` records, runs the shared IdP
directory sync core, updates the referenced job status and run timestamps from
the same transaction, appends sealed `idp.directory_event.retried` and
`idp.directory_sync.run` audit evidence, and rolls back on persistence, audit,
or malformed authority failure. Exhausted blocked retries are committed business
results: the event moves to `dead_letter` and the job moves to
`needs_attention` without falling back to JSON state. The current local
contract reports 12 remaining write routes after this migration.

## IdP Directory Webhook Worker Write Model

`POST /api/enterprise/security/idp-directory-sync/webhook/:jobId` is
implemented in the API Worker behind
`ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL=false`. Keep the flag disabled
in production until protected deployment evidence, live Hyperdrive evidence,
live edge/session authority evidence, and provider webhook cutover evidence are
captured for the API Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, requires an explicit tenant header to select the RLS partition,
requires signed IdP webhook timestamp/signature headers before opening
PostgreSQL, and requires `ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY` as a
Cloudflare secret before creating a PostgreSQL client. Raw webhook secrets are
not persisted in `enterprise_operational_records`; they are stored in the
tenant-scoped `enterprise_idp_directory_webhook_secrets` authority table as
AES-GCM ciphertext with a SHA-256 integrity hash and forced RLS.

Inside one serializable transaction, the Worker sets `app.tenant_id`, locks the
`idp_directory_sync_job` operational record, decrypts and verifies the active
webhook secret, validates the HMAC over the canonical webhook payload, checks
`webhookReplayKey` idempotency, writes queued/processing/finalized
`idp_directory_event` records for new events, runs the shared IdP directory
sync core, updates the job run metadata, appends sealed
`idp.directory_event.queued`, `idp.directory_sync.run`, and
`idp.directory_sync.webhook_received` audit evidence, and returns a narrow
snapshot-less event/job/run response. Completed replay events return the
previous event/run and append `idp.directory_event.replay_ignored` without
mutating operational rows. Signature failures, persistence failures, malformed
authority rows, and rollback failures do not leak Hyperdrive connection strings
or raw webhook secrets. The current local contract reports 11 remaining write
routes after this migration.

## Launch Readiness Hardening Worker Write Model

`POST /api/enterprise/implementation/launch-readiness-hardening` is implemented
in the API Worker behind
`ENABLE_WORKER_LAUNCH_READINESS_HARDENING_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`implementation.manage`, validates a bounded JSON body before opening
PostgreSQL, rejects secret-looking notes, sets tenant RLS context, and locks the
launch readiness checklist, approval requests, review tasks, and tenant plan
with `FOR UPDATE` inside one serializable transaction. It completes required
checklist items, approves pending approvals, resolves linked review tasks and
notifications, optionally activates billing, appends sealed implementation,
review, approval, billing, and launch-readiness audit evidence, builds
procurement/trust evidence from PostgreSQL before commit, and returns the
existing snapshot-bearing response only after commit. Persistence, malformed
authority, evidence-read, or rollback failures do not fall back to JSON or leak
Hyperdrive connection strings/session material. The current local contract
reports 10 remaining write routes after this migration.

## Launch Approval Hardening Worker Write Model

`POST /api/enterprise/implementation/launch-approval-hardening` is implemented
in the API Worker behind
`ENABLE_WORKER_LAUNCH_APPROVAL_HARDENING_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`implementation.manage`, validates bounded launch-approval JSON before opening
PostgreSQL, rejects secret-looking payload fields, and sets tenant RLS context
inside one serializable transaction. It completes required launch checklist
items, writes a fresh `launch_readiness` operational record, approves pending
approval requests, completes linked review tasks, resolves review
notifications, optionally activates billing, activates the tenant only after the
readiness/risk gates pass, signs off owner launch approval by moving the
customer-success plan to adoption, appends sealed launch-readiness,
tenant-activation, owner-sign-off, and `launch.approval.hardened` audit
evidence, builds procurement/trust evidence from PostgreSQL before commit, and
returns the existing snapshot-bearing response only after commit. Persistence,
malformed authority, gate, evidence-read, or rollback failures do not fall back
to JSON or leak Hyperdrive connection strings/session material. The current
local contract reports 9 remaining write routes after this migration.

`POST /api/enterprise/lms/readiness-hardening` is implemented in the API Worker
behind `ENABLE_WORKER_LMS_READINESS_HARDENING_WRITE_MODEL=false`. Keep the flag
disabled in production until protected deployment evidence, live Hyperdrive
evidence, and live edge/session authority evidence are captured for the API
Worker target.

The route uses `env.HYPERDRIVE.connectionString`, refuses tenant-data Hyperdrive
query caching, validates PostgreSQL session authority, requires
`implementation.manage`, requires `assignment.lms_sync` when retrying failed LMS
runs or syncing ready assignments, validates bounded LMS readiness JSON before
opening PostgreSQL, rejects secret-looking payload fields, and sets tenant RLS
context inside one serializable transaction. It locks retryable `lms_sync_run`
operational records, ready/delivered unsynced assignments, classroom rows,
tenant policy, and LMS checklist evidence with `FOR UPDATE`, retries failed LMS
runs, syncs ready assignments, completes LMS checklist evidence, appends sealed
`assignment.lms_sync.retry`, `assignment.lms_synced`,
`implementation.step.updated`, and `lms.readiness_hardened` audit evidence,
builds LMS queue and procurement/trust evidence from PostgreSQL before commit,
and returns the existing snapshot-bearing response only after commit.
Persistence, malformed authority, evidence-read, snapshot, or rollback failures
do not fall back to JSON or leak Hyperdrive connection strings/session material.
The current local contract reports 138 canonical routes, 146 Worker
declarations, 148 effective Worker routes, 138 Express-equivalent routes moved,
and 0 remaining read or write routes. Remaining production closure is no longer
route migration; it is protected Cloudflare deployment, live Hyperdrive, live
edge/session authority, runtime E2E, and production flag enablement evidence.
