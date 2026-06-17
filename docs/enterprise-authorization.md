# Enterprise Authorization

Enterprise API routes are guarded at the server boundary with tenant, actor,
session, and permission checks. Every `/api/enterprise/*` route and the
resource generation endpoint must use one of these approved gates:

- `getEnterpriseActorWithPermission` for normal authenticated API routes.
- `getEnterpriseRequestContext` only for auth bootstrap routes that create or
  accept sessions.
- Signed IdP webhook validation for directory sync webhooks.

`/api/generate-resource` requires `resource.generate` before model work starts.
Successful generation records AI safety governance before returning the
resource, so generated content is tied to the actor and audit trail.

Run `npm run verify:enterprise-route-auth` to statically verify route coverage.
`npm run verify:enterprise` also runs this as a required production readiness
gate.
