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

## Protected Deployment Evidence

Cloudflare production promotion must run through the `cloudflare-production`
GitHub protected environment. The manual workflow path requires a reviewed
change ticket, an approved rollback Worker version id, environment reviewers,
and a secret-free evidence manifest at
`CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH`.

`npm run verify:cloudflare-protected-deployment` writes
`work/cloudflare-protected-deployment-report.json`. Production or explicit
Cloudflare deployment profiles fail closed unless
`REQUIRE_CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE=true` and the evidence path
points to `work/cloudflare-protected-deployment-evidence.json` or another
reviewed local `work/*.json` manifest.

The evidence manifest must prove:

- `npx wrangler@latest check --env production` completed before deploy work
- `npx wrangler@latest versions upload cloudflare/edge-router.ts --env production --name "$CLOUDFLARE_WORKER_NAME" --dry-run --outdir work/cloudflare-worker-dry-run` completed and produced a hashed dry-run bundle
- `npx wrangler@latest deployments status --env production --json` was captured
- `wrangler deployments status` output was archived as production state evidence
- the GitHub environment was `cloudflare-production` with required reviewers and
  self-review prevention
- the Worker route is HTTPS, production-only, and tied to the checked-in
  Cloudflare security policy id
- signed artifact evidence includes the `cloudflare_worker` artifact
- rollback is executable with `npx wrangler@latest rollback <VERSION_ID> --message cloudflare-production-rollback`
- `wrangler rollback` remains the approved rollback command family
- no API tokens, database URLs, provider keys, private keys, or session material
  appear in the manifest

Wrangler is intentionally not committed as a dev dependency while the current
latest install introduces high-severity audit findings through its local
development transitive dependencies. Add it only when the selected version keeps
`npm run audit` green, or run it in an isolated deployment image whose SBOM and
audit report are attached to the release evidence.

## Live Edge Evidence

Protected deployment evidence proves the planned Worker artifact, approval, and
rollback path. Production traffic sign-off also needs live edge observation from
the actual Cloudflare route.

Set `REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE=true` and
`CLOUDFLARE_LIVE_EDGE_EVIDENCE_PATH=work/cloudflare-live-edge-evidence.json`,
then run `npm run verify:cloudflare-live-edge-evidence:env`. The manifest schema
is `digentra-cloudflare-live-edge-evidence-v1`.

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
