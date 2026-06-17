# Enterprise Observability

Digentra Classroom API emits a request id for every response through
`x-digentra-request-id`. Clients may send the header; otherwise the API
generates an `api_` id and uses it for logs, errors, readiness, and metrics.

## Runtime Endpoints

- `GET /health` returns a lightweight liveness response.
- `GET /ready` returns required readiness checks for runtime config, rate
  limiting, observability, enterprise state, and database posture.
- `GET /metrics` returns process-local HTTP counters, latency snapshots, and
  database pool readiness.

## Request Logging

The server records structured JSON logs after each request finishes. Entries
include timestamp, level, request id, method, path, status, latency, tenant id,
and user id. Test runs suppress request logs with `NODE_ENV=test`.

## Database Visibility

Readiness and metrics expose database status without leaking credentials:
configured/initialized state, pool counts, connection check latency, and
whether the runtime intentionally skips Postgres because `DATABASE_URL` is not
set.

Use `npm run db:verify:live` for deeper live checks: migration status, RLS
catalog coverage, production runtime role contract, rollback-only tenant
isolation, restore drill, import idempotency, rollback-only runtime generation
mirror evidence, and `database-observability-snapshot` evidence for migration
history, tenant table statistics, invalid indexes, RLS policy visibility,
activity/lock waits, and database timeout settings. The command writes
`work/enterprise-database-readiness-report.json`; the PostgreSQL release gate
adds `work/enterprise-production-readiness-report.json`.
