# Enterprise Cloudflare Production Hardening

Digentra Classroom uses Cloudflare as the enterprise front door. PostgreSQL
remains the authoritative data plane for tenant records, audit trails, AI jobs,
assignments, media metadata, governance, and operational evidence.

## WAF Policy

Production zones must keep Cloudflare-managed WAF rules enabled for common web
application attacks, including OWASP-aligned managed rules, known bot controls,
credential stuffing protections, and protocol anomaly checks.

Edge routing is intentionally narrow:

- Only `EDGE_ALLOWED_HOSTS` may reach the Worker.
- Only explicit HTTPS `ALLOWED_ORIGINS` receive credentialed CORS responses.
- `/api/enterprise/*` requires `X-Digentra-Tenant-Id` before the request can
  reach the origin.
- The Worker adds HSTS, frame, content-type, referrer, permissions, request id,
  release channel, and deployment provenance headers.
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
or authorization boundary.

## Worker Preview Smoke

`npm run smoke:cloudflare-edge-preview` exercises the Worker locally without a
Cloudflare account. The smoke verifies:

- `/healthz` is answered at the edge without contacting the origin
- unknown hosts fail with `host_not_allowed`
- approved CORS preflight is handled at the edge
- enterprise API requests without tenant context fail closed
- proxied API requests keep request id, deployment id, release channel, tenant,
  and forwarded host evidence

The smoke writes `work/cloudflare-edge-preview-smoke-report.json`. It is wired
into `npm run verify:enterprise`, `npm run verify:enterprise:postgres`, and the
enterprise readiness workflow.

## Hyperdrive Decision

Hyperdrive is required only if API execution moves into Cloudflare Workers and
the Worker connects directly to managed PostgreSQL. The current architecture
keeps the Express API as the Node runtime behind Cloudflare, so the Worker does
not receive direct database credentials and does not define a Hyperdrive
binding.

Before adding Hyperdrive:

- keep PostgreSQL as source of truth
- keep `DATABASE_URL` and provider secrets out of Worker vars
- add a `HYPERDRIVE` binding in `wrangler.jsonc`
- regenerate Worker types with an audit-clean Wrangler version
- add rollback and failover evidence for direct Worker-to-Postgres traffic

No tenant data moves to D1/KV/R2 as a shortcut. Those services may be used later
only for cache, object, queue, or edge concerns with PostgreSQL preserved as the
authoritative data plane.

## Deployment Provenance

Every Cloudflare promotion must capture:

- Git commit SHA and release channel in `EDGE_DEPLOYMENT_ID` and
  `EDGE_RELEASE_CHANNEL`
- `npm run verify:enterprise` or `npm run verify:enterprise:postgres` output
- `npm run smoke:cloudflare-edge-preview` output
- `npm run verify:cloudflare-deployment` output
- `npm run audit` output with no moderate-or-higher vulnerabilities
- `wrangler check` or `wrangler deploy --dry-run` output from an audit-clean
  Wrangler version
- Worker version id, route/zone target, deploy actor, and rollback target
- artifact bundle containing `work/*.json` readiness reports

Wrangler is intentionally not committed as a dev dependency while the current
latest install introduces high-severity audit findings through its local
development transitive dependencies. Add it only when the selected version keeps
`npm run audit` green, or run it in an isolated deployment image whose SBOM and
audit report are attached to the release evidence.
