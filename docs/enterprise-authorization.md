# Enterprise Authorization

Enterprise API routes are guarded at the server boundary with tenant, actor,
session, and permission checks. Every `/api/enterprise/*` route and the
resource generation endpoint must use one of these approved gates:

- `getEnterpriseActorWithPermission` for normal authenticated API routes.
- `getEnterpriseRequestContext` only for auth bootstrap routes that create or
  accept sessions.
- Signed IdP webhook validation for directory sync webhooks.
- Signed fal.ai webhook validation for media/job callbacks. These webhooks must
  also require `x-digentra-tenant-id`; production routes must never fall back to
  seed tenant or actor identifiers such as `tenant_northview` or `user_001`.

`/api/enterprise/auth/demo-session` is a development bootstrap only. In
production it must require an explicit tenant header and still return `403`
because `ALLOW_DEMO_GENERATION=false`.

Successful auth bootstrap responses (`demo-session`, `sso-session`, and
invitation acceptance) also set the signed enterprise session proof in the
`__Host-digentra-enterprise-session-token` cookie for browser clients. The
cookie must be `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, and must not
set a `Domain`, so browser JavaScript cannot persist or replay bearer proof
material. Browser fetches use `credentials=include`; native mobile can continue
to send the signed session proof in the `x-digentra-session-token` header after
SecureStore restore.

Production external identity is Clerk-first. Clerk session JWTs are verified
against the configured HTTPS issuer, JWKS endpoint, and
`CLERK_JWT_AUDIENCE=digentra-classroom-api`, then exchanged for a Digentra
Classroom enterprise session. Clerk proves who the user is; PostgreSQL remains
the runtime authority for whether that user may act in this product, tenant,
role, and session. The exchange must persist the exact issued Digentra session
proof hash in `enterprise_sessions`, and route auth must still require the
PostgreSQL-backed signed session before tenant/RLS-scoped work starts. Clerk
organization or custom claims may map to a tenant, but they must never override
the server-side tenant/session row or bypass RLS. Web clients use the HttpOnly
session cookie after exchange; mobile clients may store only the Digentra
session proof in the approved keychain service.

`/api/generate-resource` requires `resource.generate` before model work starts.
Successful generation records AI safety governance before returning the
resource, so generated content is tied to the actor and audit trail.

Object-level authorization is enforced inside critical enterprise mutation
workflows as a separate production contract. Assignment delivery, approval
status, template versioning, data exports, data subject requests, roster sync,
RBAC user roles, access review, compliance policy, and organization unit
mutations must validate the baseline object tenant and re-authorize the live
object inside the state update path before writing audit-backed changes.

Webhook replay defense is enforced after signature verification and before
business-side effects. fal.ai callbacks persist provider event ids in the
PostgreSQL webhook ledger and return the existing processed event on duplicate
delivery without updating the job, media asset ledger, budget, or outbox again.
IdP directory webhooks derive a replay key from the signed job, timestamp,
signature, and canonical payload envelope; completed replays return the existing
sync run and write `idp.directory_event.replay_ignored` audit evidence instead
of queueing another directory event.

Run `npm run verify:enterprise-route-auth` to statically verify route coverage.
`npm run verify:enterprise` also runs this as a required production readiness
gate. The verifier fails if a protected route is missing a gate, uses role-only
authorization, relies on unapproved context-only access, or reintroduces seed
identity fallback inside route handlers.

Run `npm run verify:enterprise-web-session-cookie` to verify the web session
cookie boundary. `npm run verify:enterprise` also runs this as a required
production readiness gate. The verifier fails if auth routes stop setting the
HttpOnly cookie, authorization stops accepting the cookie proof, browser runtime
fetches stop including credentials, or browser code reintroduces persistent
session-token headers for web requests.

Run `npm run smoke:enterprise-route-auth-boundary` to prove the runtime boundary
under strict signed-session mode. The smoke starts the local API with tenant,
enterprise-session, and signed-session proof requirements enabled, then verifies
normal protected routes reject missing sessions, missing/invalid proofs, and
conflicting actor headers while a valid signed session proof succeeds. It also
proves the fal.ai webhook route fails closed without an explicit tenant header.
`npm run verify:enterprise` runs this as a required production readiness gate.

Run `npm run verify:enterprise-object-auth` to verify the critical
object-level authorization manifest. `npm run verify:enterprise` also runs this
as a required production readiness gate. The verifier fails if a protected
mutation loses baseline or live-state tenant ownership checks.

Run `npm run verify:enterprise-webhook-replay` to verify replay defense for the
server-only fal.ai and IdP webhook surfaces. `npm run verify:enterprise` also
runs this as a required production readiness gate.
