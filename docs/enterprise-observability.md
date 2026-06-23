# Enterprise Observability

Digentra Classroom API emits a request id for every response through
`x-digentra-request-id`. Clients may send the header; otherwise the API
generates an `api_` id and uses it for logs, errors, readiness, and metrics.

## Runtime Endpoints

- `GET /health` returns a lightweight liveness response.
- `GET /ready` returns required readiness checks for runtime config, rate
  limiting, observability, auth/session, SSO, AI providers, outbox, worker,
  metrics access, enterprise state, and database posture.
- `GET /metrics` returns process-local HTTP counters, latency snapshots, and
  database pool readiness. In production it is protected by
  `ENTERPRISE_METRICS_ACCESS_TOKEN` and accepts either
  `Authorization: Bearer <token>` or `x-digentra-metrics-token` from trusted
  operations tooling.
- In production, `/ready` and `/metrics` redact database internals from the
  response: database names, runtime role names, raw database errors, and tenant
  table names are replaced with counts, status codes, failure codes, and
  timeout posture.
- Production `/ready` fails closed when auth/session, SSO, AI providers,
  outbox, worker, and metrics dependencies are not configured; it returns only
  boolean/count readiness detail for those checks and never returns secret
  values.

## Request Logging

The server records structured JSON logs after each request finishes. Entries
include timestamp, level, request id, method, path, status, latency, and
`identityContext=enterprise_audit_log`. Request logs intentionally do not read
or persist spoofable identity headers such as `x-digentra-tenant-id` or
`x-digentra-user-id`; tenant/user attribution belongs to signed-session route
authorization and the enterprise audit log. Test runs suppress request logs with
`NODE_ENV=test`.

Run `npm run verify:enterprise-observability-privacy` to write
`work/enterprise-observability-privacy-report.json` and prove request logs do
not regress to spoofable identity headers, `/metrics` remains token-protected in
production, and readiness covers auth/session, SSO, AI providers, outbox,
worker, and metrics without leaking secrets.

## Production Evidence

Production sign-off requires `npm run verify:enterprise-observability-evidence`
plus `npm run verify:enterprise-observability-evidence:env` against a reviewed
`digentra-enterprise-observability-evidence-v1` manifest at
`work/enterprise-observability-evidence.json`. The manifest must prove
OTEL/Prometheus/vendor export for HTTP metrics, runtime readiness, database
posture, and AI provider SLA signals; dashboard, alert rule, SLO, and on-call runbook evidence for API, database, AI provider, security operations, worker,
auth-failure, latency, availability, error-budget, cost-anomaly, and database
readiness coverage; and reviewer/change-ticket approval.

The evidence file is intentionally bounded: raw metric payloads, logs, traces,
headers, provider exports, response bodies, cookies, or credentials are never
embedded. Evidence references stay under `work/`, carry SHA-256 digests, and are
verified against the artifact bytes before production readiness can pass.

## Database Visibility

Readiness and metrics expose database status without leaking credentials or
internal schema identifiers: configured/initialized state, pool status,
connection check latency, failure codes, migration counts, tenant RLS/policy
counts, and whether the runtime intentionally skips Postgres because
`DATABASE_URL` is not set.

Use `npm run db:verify:live` for deeper live checks: migration status, RLS
catalog coverage, production runtime role contract, rollback-only tenant
isolation, restore drill, import idempotency, rollback-only runtime generation
mirror evidence, and `database-observability-snapshot` evidence for migration
history, tenant table statistics, invalid indexes, RLS policy visibility,
activity/lock waits, and database timeout settings. The command writes
`work/enterprise-database-readiness-report.json`; the PostgreSQL release gate
adds `work/enterprise-production-readiness-report.json`.

## AI Operations Visibility

- `GET /api/enterprise/ai/provider-observability` reports tenant-scoped AI
  provider SLA, failure-rate, p95 latency, and cost-anomaly signals.
- `GET /api/enterprise/ai/evaluation-regressions` reports deterministic AI
  evaluation regression status for blocked/high-risk resources, policy
  provenance, teacher-review boundaries, and demo/fallback provider evidence.
- Provider failover attempt metadata is persisted redacted under the AI job raw
  provider evidence, and PostgreSQL provider and budget ledgers are reassigned
  to the provider that actually accepted or completed the job.
- AI safety incident runbooks must capture provider observability, run the
  evaluation regression harness, and record whether provider failover, model
  rollback, or credential disablement contained the incident.
- AI operations evidence archival runs with `npm run db:archive-ai-ops-evidence`
  after the AI readiness gates. It writes bounded summaries into
  `enterprise_operational_records` as `ai_evaluation_regression_evidence`,
  `ai_provider_failover_evidence`, and `ai_provider_observability_evidence`
  records so procurement packets and incident reviews can cite the same
  PostgreSQL evidence surface.
- AI operations evidence access is available at
  `GET /api/enterprise/ai/operations-evidence` for `security.manage`
  administrators. Use `exportProfile=procurement` for procurement packets and
  `exportProfile=incident_review` for incident response bundles; both profiles
  preserve tenant scope, release-gate filters, category summaries, source report
  checksums, and failed/critical evidence counts.
