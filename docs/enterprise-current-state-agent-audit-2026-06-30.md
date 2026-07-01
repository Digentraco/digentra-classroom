# Enterprise Current-State Agent Audit - 2026-06-30

This audit captures the five read-only agent reports requested for the next
enterprise hardening pass. Treat this file as the current evidence map. The
implementation order remains the first open P0 item in
`docs/enterprise-agent-execution-backlog.md`.

## Executive Status

Overall status: Red for production launch.

Reason: the codebase has strong local contracts and several live PostgreSQL
artifacts, but launch is still blocked by missing provider PITR evidence, real
Cloudflare protected deployment/live-edge evidence, runtime E2E current-env
evidence, mobile store evidence, and a small set of high-risk source-theater
verifiers that still need behavior proof.

Report completion state: the five read-only agent reports are complete enough to
drive implementation. Future work should update these reports only when new
evidence changes the launch order, not as a substitute for closing the blockers.

2026-07-01 resume note: the current PostgreSQL authority/UI completion slice is
locally green. `npm run verify:enterprise-database-completion` now reports
`ok: true`; the standalone PostgreSQL UI smoke reports backend `postgres`, 13
surfaces, 51 expected endpoints, and 174 observed responses. Reports UI evidence
is focused through `--surface=desktop-enterprise-reports`, and Express remains
production-retired but intentionally present as a legacy local regression harness
until smoke/e2e entrypoints no longer depend on `legacy:api:once`.

2026-07-01 route-matrix/Worker-browser note: the local Express regression
surface now has `npm run smoke:enterprise-route-matrix`, which exercises the
generated 141-endpoint contract over HTTP in anonymous and spoofed-header
no-session scenarios. The first Worker-native frontend browser gate,
`npm run test:e2e:enterprise-worker-runtime`, launches Expo web against the
Cloudflare API Worker HTTP harness, observes tenant routes as 503, and proves the
School Console recovery UI plus accessible retry action. This is local
Worker-harness evidence only; protected live Cloudflare traffic evidence remains
open.

2026-07-01 API validation note: `npm run smoke:enterprise-route-validation-matrix`
now proves all generated mutating Express routes reject polluted invalid bodies
with `400`, and all path-parameter mutating routes reject invalid params with
`400`, under a signed demo session. This closes the local body/param validation
matrix. `npm run verify:enterprise-route-side-effect-policy` now classifies all
97 mutating routes from the 141-route generated contract by idempotency/outbox
posture, writes `work/enterprise-route-side-effect-policy-report.json`, and
blocks strict/protected release while external side-effect routes remain
`required_before_production`. The AI media/outbox idempotency slice moved media
quarantine/delete plus manual outbox retry/dispatch to implemented, reducing
the blocker count from 18 to 14. The follow-up generate-resource slice moved
`POST /api/generate-resource` to implemented with `Idempotency-Key`, canonical
request-hash binding, completed-response replay before AI policy/model/evaluation
work, and completion/failure marking around synchronous generation, reducing the
blocker count from 14 to 13. The data/report export slice then moved data
exports, data retention runs, and report exports to the same PostgreSQL
idempotency contract, reducing the blocker count from 13 to 10. The roster sync
slice moved roster sync job upserts and manual runs to the shared route
idempotency helper, reducing the blocker count from 10 to 8. Commit `722b4b6`
moved assignment delivery, assignment LMS sync, and LMS retry routes to the same
helper, reducing the blocker count from 8 to 5. The invitation/IdP directory
slice moved invitation creation, direct IdP directory sync, IdP sync job upsert,
IdP sync job run, and IdP event retry routes to the same helper, reducing the
local side-effect blocker count from 5 to 0 and making the strict route
side-effect policy pass locally.

## Canonical Agent Execution Queue

This is the report order for implementation. The order follows hard launch
dependencies first, then local-safe evidence cleanup when external resources are
not ready.

| Rank | Agent | Surface | Current verdict | First action |
|---:|---|---|---|---|
| 1 | Arendt | Database/Persistence | Red, external evidence blocked | Produce DigitalOcean provider recovery/PITR evidence or change the recovery policy, then refresh promotion evidence from the same managed database authority. |
| 2 | Sagan | Cloudflare/Infrastructure/SecOps | Red, external evidence blocked | Execute the protected Cloudflare deployment/live-edge evidence path with real environment variables and inspect artifacts for secret-free version/route/status proof. |
| 3 | Fermat | Backend/API/Auth/AI | Red, implementation blocked after edge proof | Finish Worker cutover/Express retirement evidence, then extend the Worker auth-negative/app-level rate-limit behavior proof beyond snapshot, the first read/write slice, the generalized AI helper slice, the generalized non-AI read helper slice, the generalized curriculum standard write helper slice, the generalized risk remediation plan write helper slice, the generalized template write helper slice, the generalized assignment write helper slice, the generalized identity/access write helper slice, the generalized data-governance/report export write helper slice, the generalized approval/session-policy-exception write helper slice, the generalized incident create/update write helper slice, the generalized policy violation status/acknowledgement/work-order write helper slice, the generalized launch work-order update/SLA helper slice, the generalized launch approval/activation operations helper slice, the generalized roster/admin/implementation operational write helper slice, the generalized IdP directory sync/job/retry write helper slice, the generalized session revoke lifecycle write helper slice, the generalized tenant/customer/compliance write helper slice, the generalized readiness hardening write helper slice, the generalized SSO/security settings write helper slice, the generalized tenant/admin settings write helper slice, the generalized AI/IdP security hardening helper slice, and the generalized operational/audit/readiness/queue/lineage read helper slice across the remaining non-risk-remediation, non-curriculum-standard, non-template, non-assignment, non-identity/access, non-data-governance/report-export, non-approval/session-policy-exception, non-incident, non-policy-violation, non-launch-work-order, non-launch-approval-operations, non-roster-operations, non-idp-directory, non-session-lifecycle, non-tenant-customer-compliance, non-readiness-hardening, non-sso-security, non-tenant-admin-settings, non-security-hardening non-AI write and other Worker route classes. |
| 4 | Planck | Frontend/Mobile | Red, deployed runtime evidence blocked | Produce deployed auth-gate/runtime E2E and native store/device evidence after API/session/edge authority is proven. Local/current-env frontend auth-gating now proves route classification, store authority promotion, Clerk public env, production API/SSO origins, and seed-id denial; runtime E2E static contract now requires pre-SSO denial and post-hydration observed flows, so the remaining Planck blocker is producing real deployed browser/mobile artifacts. |
| 5 | Ramanujan | Security/Test Evidence | Red, live evidence still blocked | Continue converting remaining high-risk source/static verifiers to behavior gates; HTTP security headers, Cloudflare API Worker/deployment, route auth, observability/privacy, Access Control UI, Security Settings UI, Roster Management UI, Assignment Management UI, Data Governance UI, Reports UI, Billing UI, Cross-workflow UI, Role Journey UI, Session/Tenant Operation UI, District Launch UI, Compliance Policy UI, Admin Command Center UI, frontend auth-gating static/current-env policy, runtime E2E auth-gate manifest coverage, snapshot Worker auth/rate-limit behavior, first Worker read/write route-class quota behavior, generalized Worker AI helper quota behavior, generalized Worker non-AI read helper quota behavior, generalized Worker curriculum standard write helper quota behavior, generalized Worker risk remediation plan write helper quota behavior, generalized Worker template write helper quota behavior, generalized Worker assignment write helper quota behavior, generalized Worker identity/access write helper quota behavior, generalized Worker data-governance/report export write helper quota behavior, generalized Worker approval/session-policy-exception helper quota behavior, generalized Worker incident create/update helper quota behavior, generalized Worker policy violation write helper quota behavior, generalized Worker launch work-order/SLA helper quota behavior, generalized Worker launch approval/activation operations helper quota behavior, generalized Worker roster/admin/implementation operational helper quota behavior, generalized Worker IdP directory sync/job/retry helper quota behavior, generalized Worker session revoke lifecycle helper quota behavior, generalized Worker tenant/customer/compliance helper quota behavior, generalized Worker readiness hardening helper quota behavior, generalized Worker SSO/security settings helper quota behavior, generalized Worker tenant/admin settings helper quota behavior, generalized Worker AI/IdP security hardening helper quota behavior, and generalized Worker operational/audit/readiness/queue/lineage read helper quota behavior are behavior-backed. Remaining proof gaps are live/deployed artifacts, especially provider PITR, protected Cloudflare/live-edge, remaining non-risk-remediation, non-curriculum-standard, non-template, non-assignment, non-identity/access, non-data-governance/report-export, non-approval/session-policy-exception, non-incident, non-policy-violation, non-launch-work-order, non-launch-approval-operations, non-roster-operations, non-idp-directory, non-session-lifecycle, non-tenant-customer-compliance, non-readiness-hardening, non-sso-security, non-tenant-admin-settings, non-security-hardening, non-operational-read non-AI write/other Worker auth/rate-limit route classes, deployed auth-gate E2E, Clerk live issuer/JWKS/session exchange, and mobile store/runtime evidence. |

If rank 1 or rank 2 is waiting on provider credentials, protected workflow
approval, or third-party resource creation, continue only with rank 5 local-safe
evidence conversion that does not mutate external resources.

## Ordered Agent Reports

### 1. Database/Persistence

Status: Red.

Primary blockers:

- Provider recovery/PITR evidence is the main database blocker. The current
  provider report fails on latest-restorable-time outside the configured RPO.
- `verify:enterprise-database-promotion-evidence` is red because several
  generated artifacts are stale or provenance-mismatched.
- Production readiness output is stale/red for live DB, logical restore drill,
  and operations evidence archive checks.
- Credential isolation live evidence is wired but the live artifact is missing.

Strong evidence already present:

- `work/enterprise-database-readiness-report.json` is green for the managed
  `digentra_classroom` database with 114 migrations and 25 RLS tables.
- `work/enterprise-database-completion-report.json` is green with 992 checks.
- The encrypted restore drill artifact is green, including checksum parity,
  tenant sample/app smoke, RLS validation, and RTO under target.
- File/JSON state is fenced as local-only; production PostgreSQL authority is
  enforced by runtime and tests.

Priority actions:

1. Produce real DigitalOcean provider recovery evidence with a valid
   latest-restorable-time or explicitly change the recovery policy.
2. Run `npm run db:provider-recovery-evidence:write`, then
   `npm run verify:enterprise-database-provider-recovery-evidence`.
3. Refresh the same-provenance promotion chain:
   `npm run db:verify:live`,
   `npm run verify:enterprise-database-completion`,
   `npm run db:archive-ai-ops-evidence`,
   `npm run verify:enterprise-database-promotion-evidence`.
4. Generate and verify credential isolation live evidence.

### 2. Backend/API/Auth/AI

Status: Red.

Primary blockers:

- Worker route parity is strong locally, and Express is now being forced into a
  legacy local harness posture: production start signals fail closed, the Node
  API Dockerfile is a retired sentinel, and the DigitalOcean Node API app spec
  is archived. `npm run smoke:cloudflare-api-worker-preview` now exercises the
  Hono API Worker entrypoint directly without starting `legacy:api:once`,
  proving Worker health/CORS/provenance, host allowlisting, raw
  `DATABASE_URL` rejection, Hyperdrive-required readiness, and tenant-data
  Hyperdrive cache fail-closed behavior. `npm run smoke:cloudflare-api-worker-http-harness`
  now starts the shared enterprise API harness in Worker mode over HTTP,
  without `legacy:api:once`, proving bridge provenance, health/readiness,
  Worker CORS/enterprise headers, and disabled tenant-data route fail-closed
  behavior. Remaining closure is protected Cloudflare/live-edge evidence and
  deleting the legacy Express harness after the remaining local smoke/e2e
  dependencies are fully Worker-native.
- Worker app-level rate-limit and auth-negative evidence is proven for the
  snapshot read-model route, the first representative read/write route classes
  (`GET /api/enterprise/ai/operations-evidence` and
  `POST /api/enterprise/ai/jobs`), the generalized AI helper family, the
  generalized non-AI read helper family, the generalized template write helper
  family, the generalized assignment write helper family, the generalized
  identity/access write helper family, the generalized data-governance/report
  export write helper family, the generalized approval/session-policy-exception
  helper family, the generalized incident create/update helper family, the
  generalized policy violation write helper family, the generalized launch
  work-order/SLA helper family, the generalized roster/admin/implementation
  operational helper family, the generalized IdP directory sync/job/retry
  helper family, the generalized session revoke lifecycle helper family, and
  the generalized tenant/customer/compliance helper family, and the generalized
  readiness hardening helper family, the generalized SSO/security settings
  helper family, the generalized tenant/admin settings helper family, the
  generalized AI/IdP security hardening helper family, and the generalized
  launch approval/activation operations helper family, and the generalized
  operational, audit, readiness, queue, and lineage read helper family, and the
  generate-resource initialization helper, but not complete across every Worker
  route class.
- Worker write flags are still disabled broadly in production config.
- Worker queue/provider dispatch execution is not implemented when enabled.
- AI provider configuration is well modeled, but Worker-side execution/failover
  still needs production evidence before enabling.

Strong evidence already present:

- Hono/Worker route inventory expects 141 canonical routes moved and no missing
  write routes.
- Worker secret posture forbids raw DB/provider/session secrets in Worker vars.
- Auth model is clear: Clerk proves external identity; PostgreSQL
  `enterprise_sessions` remains product/session/tenant authority.
- Product owner confirmed the Clerk subscription is active on 2026-06-30; the
  remaining auth blocker is live Clerk issuer/JWKS/audience/secret evidence and
  session exchange proof, not provider selection. Frontend current-env now also
  requires a live Clerk publishable key, production API/SSO public origins, and
  no seed demo actor/tenant ids before protected release can pass.
- Worker SSO/security settings writes now use the same PostgreSQL
  `enterprise_sessions` authority and route quota helper as other protected
  Worker routes for SSO configuration, SSO readiness hardening, claim mapping,
  claims evaluation, and tenant security policy updates.
- Worker operational/audit/readiness/queue/lineage reads now use the same
  PostgreSQL `enterprise_sessions` authority and route quota helper as other
  protected Worker routes for progress analytics, student assignments, template
  lineage, service health, continuity, support SLA, accessibility,
  legal/privacy, audit log, audit integrity, procurement readiness, SSO
  readiness, IdP directory readiness, trust evidence, LMS sync queue, launch
  work-order queue, enterprise incident queue, and review task queue.
- Worker tenant/admin settings writes now use the same PostgreSQL
  `enterprise_sessions` authority and route quota helper as other protected
  Worker routes for tenant plan, organization unit create/update, branding,
  workspace mode, tenant export policy, and launch operations policy updates.
- Worker AI safety and IdP directory hardening writes now use the same
  PostgreSQL `enterprise_sessions` authority and route quota helper as other
  protected Worker routes before AI evaluation remediation, evidence hydration,
  IdP settings/staff locks, operational records, or sealed audit SQL.
- Worker launch approval work-order creation, tenant launch activation,
  tenant launch sign-off, and district launch unit actions now use the same
  PostgreSQL `enterprise_sessions` authority and route quota helper as other
  protected Worker routes before launch evidence reads, launch work-order locks,
  tenant activation locks, customer-success lifecycle writes, district unit
  locks/status updates, operational records, or sealed audit SQL.
- Worker curriculum standard create/update writes now use the same PostgreSQL
  `enterprise_sessions` authority and route quota helper as other protected
  Worker routes before duplicate standard checks, curriculum standard locks,
  operational records, or sealed audit SQL.
- Worker risk remediation plan writes now use the same PostgreSQL
  `enterprise_sessions` authority and route quota helper as other protected
  Worker routes before tenant-profile locks, risk-register reads, active
  notification locks, operational records, or sealed audit SQL.
- Worker generate-resource initialization now uses the same PostgreSQL
  `enterprise_sessions` authority and route quota helper as other protected
  Worker routes before idempotency claims, AI policy decisions, AI generation
  jobs, budget reservations, provider credential updates, resource writes, or
  sealed audit SQL.
- `enterprise-cross-workflow-ui-contract.mjs` now validates
  `work/e2e/enterprise-ui-cross-workflow-report.json` instead of accepting
  cross-workflow E2E source-token presence. It rejects missing runtime
  scenarios, responsive controls, keyboard activation, injected failure
  responses, endpoint hydration, screenshots, and console/network cleanliness
  evidence.
- `enterprise-session-tenant-operation-ui-contract.mjs` now validates
  `work/e2e/enterprise-session-tenant-operation-report.json` instead of
  accepting sweep execution alone. It rejects missing session recovery, SSO
  handoff/callback exchange, spoof resistance, access-review handoff,
  policy-exception expiry review, cross-tenant denial, workspace switch,
  timeout tuning, long-operation state/cancellation, tenant-header cleanliness,
  screenshot, or console/network evidence.
- `enterprise-role-journey-ui-contract.mjs` now validates
  `work/e2e/enterprise-role-journey-report.json` instead of accepting role
  persona/route/API/screenshot source-token presence. It rejects missing
  launch-owner, teacher, school-admin, and district-admin journeys, missing
  route visits, missing QA URLs, missing text assertions, missing endpoint
  hydration, screenshots, response issues, and console errors.
- `enterprise-district-launch-ui-contract.mjs` now validates
  `work/e2e/enterprise-ui-read-model-smoke-report.json` instead of accepting
  District Launch screen/source-token presence. It rejects missing queue
  controls, accessible work-order actions, launch work-order mutation proof,
  PATCH endpoint hydration, screenshot, viewport, text-length, response, or
  console evidence.
- `enterprise-compliance-policy-ui-contract.mjs` now validates
  `work/e2e/enterprise-ui-read-model-smoke-report.json` instead of accepting
  Compliance Policy source-token presence. It rejects missing remediation queue
  controls, accessible policy actions, policy form fields, policy-save mutation
  proof, PATCH endpoint hydration, screenshot, viewport, text-length, response,
  or console evidence.
- `enterprise-admin-command-center-ui-contract.mjs` now validates
  `work/e2e/enterprise-ui-read-model-smoke-report.json` instead of accepting
  Admin Command Center source-token presence. It rejects missing trust export,
  incident creation, accessible admin command actions, audit search field
  evidence, endpoint hydration, screenshot, viewport, text-length, response, or
  console evidence.
- Node and Worker session authority both validate signed session proof, token
  hash, active/non-expired/non-revoked session, tenant scope, and PostgreSQL row
  authority.
- Backend AI provider resilience exists for provider order, retries, timeout,
  circuit/bulkhead, and failover.

Priority actions:

1. Finish Worker cutover and Express retirement evidence.
2. Extend Worker runtime auth-negative and route quota `429` tests from the
   snapshot route to spoofed headers, revoked sessions, and the remaining
   non-risk-remediation, non-curriculum-standard, non-template,
   non-assignment, non-identity/access,
   non-data-governance/report-export, non-approval/session-policy-exception,
   non-incident, non-policy-violation, non-launch-work-order,
   non-launch-approval-operations, non-roster-operations, non-idp-directory,
   non-session-lifecycle, non-tenant-customer-compliance,
   non-readiness-hardening, non-sso-security, non-tenant-admin-settings,
   non-security-hardening non-AI write/other route classes.
3. Keep Worker auth/rate-limit tests in `npm run verify:cloudflare-api-worker`
   and bind the remaining route-class coverage into
   `npm run verify:enterprise-route-auth`.
4. Keep AI Worker dispatch and sync generation disabled in production until
   provider executor/failover/credential evidence is proven.

### 3. Cloudflare/Infrastructure/SecOps

Status: Red.

Primary blockers:

- No real `work/cloudflare-protected-deployment-evidence.json`,
  `work/cloudflare-live-edge-evidence.json`, Worker version capture, or
  deployment-status artifact exists in the workspace.
- Live DNS/TLS/WAF/HSTS/API Shield/active Worker evidence is not captured.
- Hono API Worker evidence is still dry-run only.
- Staging Hyperdrive rehearsal is missing.
- Queue/DLQ resources are declared but remote creation/binding proof is missing.
- Provider PITR evidence remains a separate protected-release blocker.

Strong evidence already present:

- `work/cloudflare-api-worker-contract-report.json` is green for route inventory,
  Hono/API Worker config, queue boundary, behavior-backed Worker tests, and
  package scripts.
- `work/cloudflare-hyperdrive-live-report.json` is green for the production
  Hyperdrive binding with SSL required and tenant query cache disabled.
- Protected workflow semantics include manual dispatch, protected environment,
  database/session/credential dependencies, signed artifact gates, Worker
  version upload/list/deploy/status capture, and env verifiers.
- Live edge collector avoids raw secret material and validates DNS, TLS,
  headers, WAF/rulesets, rate limits, API Shield, Worker version, and rollback.

Priority actions:

1. Execute the protected workflow only after explicit approval and real
   Cloudflare/GitHub environment variables are present.
2. Inspect protected artifacts, then run
   `npm run verify:cloudflare-protected-deployment:env` and
   `npm run verify:cloudflare-live-edge-evidence:env`.
3. Add real API Worker production deployment evidence, not only dry-run output.
4. Provision/verify staging Hyperdrive and Cloudflare Queue/DLQ resources after
   explicit infrastructure approval.
5. Replace placeholder `.example` host/origin values before any route promotion.

Implemented during this pass:

- The protected Cloudflare deployment workflow now runs
  `npm run verify:enterprise:production-release` instead of the weaker
  `npm run verify:enterprise`.
- Cloudflare protected deployment and signed-artifact contracts now require the
  production-release command.

### 4. Frontend/Mobile

Status: Red.

Primary blockers:

- Production auth-gate behavior needs deployed runtime E2E proof.
- Native iOS/Android SecureStore, SSO handoff, HTTPS enforcement, offline
  posture, and store artifact evidence need real build/device proof.
- Runtime E2E evidence still needs current-env proof, but the static contract now
  requires deployed pre-SSO denial and post-hydration auth-gate observed flows.
- `work/mobile-release-contract-report.json` is green, but store evidence was
  not required for that run.
- Live API/Cloudflare/SSO/session-authority proof still gates customer release.

Strong evidence already present:

- `src/app/_layout.tsx` wraps the app in `EnterpriseRouteGuard`.
- `enterpriseRouteGuard` blocks protected production routes unless
  `snapshotAuthority` is verified.
- Snapshot authority starts unverified and promotes only after API hydration.
- App config and EAS config enforce HTTPS API/SSO origins and separate
  preview/production app identity.
- Native session runtime uses SecureStore and clears rejected/high-risk sessions.
- `verify:enterprise-runtime-e2e-evidence` requires
  `frontend-auth-gate-pre-sso` and `frontend-auth-gate-post-hydration`
  observed-flow evidence with auth-gate-specific authorities, assertions, and
  counts before a runtime manifest can pass.

Priority actions:

1. Produce deployed production auth-gate E2E evidence for pre-SSO blocked state
   and post-hydration tenant UI.
2. Produce real `work/enterprise-runtime-e2e-evidence.json` and run
   `npm run verify:enterprise-runtime-e2e-evidence:env`.
3. Generate fresh iOS/Android EAS artifacts, complete
   `work/mobile-store-release-evidence.json`, and run
   `REQUIRE_MOBILE_STORE_RELEASE_EVIDENCE=true npm run verify:mobile-release`.
4. Close live SSO/session/Cloudflare evidence gates.

### 5. Security/Test Evidence

Status: Red.

Primary blockers:

- Provider PITR, protected Cloudflare deployment, live edge, runtime E2E, and
  mobile store evidence still need current-env execution.
- Worker snapshot auth-negative and 429 runtime behavior tests are complete;
  remaining Worker route classes still need the same proof.
- Several high-risk verifiers still include source-token/static checks.

Strong evidence already present:

- Protected release gate semantics are fail-closed.
- Runtime/current-env evidence manifests check flows, digests, freshness,
  authorities, and secret-free evidence.
- Cloudflare live edge evidence contract validates real edge posture without
  storing raw responses or secrets.
- SAST/security scanner gates execute real scanners and fail when required tools
  are missing.
- Legacy rate-limit behavior tests are strong for spoofed headers,
  signed-session quota keys, fail-closed store outage, and PostgreSQL upserts.

Highest-risk source-theater conversions:

Completed in the current pass:

- `scripts/verify/enterprise-http-security-headers-contract.mjs` now runs
  focused behavior tests before reporting success. This is committed in
  `f85713f` and recorded in the continuity ledger by `9dd9db3`.
- `scripts/verify/cloudflare-api-worker-contract.mjs` now runs
  `cloudflare/api-worker.test.ts` and
  `cloudflare/api-worker/aiOutboxQueue.test.ts` before reporting success. The
  latest verifier run recorded 2/2 test files and 892/892 tests passing in
  `work/cloudflare-api-worker-vitest-report.json`.
- `scripts/verify/cloudflare-deployment-contract.mjs` now runs
  `cloudflare/edge-router.test.ts` and `npm run smoke:cloudflare-edge-preview`
  plus `npm run smoke:cloudflare-api-worker-preview` and
  `npm run smoke:cloudflare-api-worker-http-harness` before reporting success.
  The latest verifier run records edge-router behavior, edge-preview smoke, API
  Worker preview smoke, and Worker HTTP harness smoke checks in
  `work/cloudflare-deployment-behavior-report.json`.
- `scripts/verify/enterprise-route-auth-coverage.mjs` now keeps the static
  analyzer as protected-route inventory but also runs
  `npm run smoke:enterprise-route-auth-boundary` before reporting success. The
  latest verifier run recorded 138 protected routes plus strict signed-session
  denial behavior for missing proof, invalid proof, conflicting actor headers,
  unauthenticated mutations/resource generation, and tenant-scoped fal.ai
  webhook rejection in `work/enterprise-route-auth-boundary-report.json`.
- `scripts/verify/enterprise-observability-privacy-contract.mjs` now runs
  runtime behavior tests for request-log privacy, production metrics access, and
  readiness redaction before reporting success. The latest verifier run recorded
  3/3 behavior files and 11/11 tests passing in
  `work/enterprise-observability-privacy-behavior-report.json`, with focused
  contract coverage proving incomplete behavior evidence is rejected.
- `scripts/verify/enterprise-access-control-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Access Control browser result proves clean API responses, expected
  review/security text assertions, viewport, non-empty screenshot evidence, and
  no console or response issues. This is committed in `5a460bd`, with focused
  contract coverage proving incomplete text or screenshot evidence is rejected.
- `scripts/verify/enterprise-security-settings-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Security Settings browser result proves clean SSO/IdP/policy API
  responses, expected security text assertions, viewport, non-empty screenshot
  evidence, no console or response issues, and no visible webhook secret preview
  text. This is committed in `a020f1e`, with focused contract coverage proving
  visible or unasserted secret preview text is rejected.
- `scripts/verify/enterprise-roster-management-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Roster Management browser result proves clean audit/snapshot API
  responses, scheduled sync/import/deprovision text assertions, viewport,
  non-empty screenshot evidence, no console or response issues, and import
  interaction evidence. The smoke flow clicks the dry-run and apply import
  controls through accessible names, uses separate idempotency keys, and proves
  latest import/idempotency/payload-hash proof text after runtime mutation. This
  is committed in `9c59f78`, with focused contract coverage proving missing
  text, endpoint, screenshot, or interaction evidence is rejected.
- `scripts/verify/enterprise-assignment-management-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Assignment Management browser result proves clean LMS sync/snapshot
  API responses, assignment/review/LMS/rubric text assertions, viewport,
  non-empty screenshot evidence, no console or response issues, and accessible
  action evidence for review submission, retry LMS sync, attach rubric, sync
  assignment, and close assignment controls. This is committed in `5b42e9a`,
  with focused contract coverage proving missing action, endpoint, or screenshot
  evidence is rejected.
- `scripts/verify/enterprise-data-governance-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Data Governance browser result proves clean audit/snapshot plus
  export, retention, and DSR POST API responses, governance text assertions,
  viewport, non-empty screenshot evidence, no console or response issues,
  accessible action evidence for export, retention dry-run, DSR creation,
  scope/format/status controls, DSR form field labels, and runtime success proof
  text. This is committed in `2a962f0`, with focused contract coverage proving
  missing action, field, proof, endpoint, or screenshot evidence is rejected.
- `scripts/verify/enterprise-reports-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Reports browser result proves clean audit-log/report API responses,
  report and renewal text assertions, viewport, non-empty screenshot evidence,
  no console or response issues, report type/export format controls, Audit
  Activity JSON export creation, renewal evidence packet export creation, POST
  report-export hydration, and runtime success proof text. This is committed in
  `96058bc`, with focused contract coverage proving missing action, proof,
  endpoint, or screenshot evidence is rejected.
- `scripts/verify/enterprise-billing-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Billing browser result proves clean snapshot and billing-plan PATCH
  API responses, contract/capacity/limit-event text assertions, viewport,
  non-empty screenshot evidence, no console or response issues, plan/status
  controls, billing owner/renewal/capacity field accessibility, billing save
  action evidence, and runtime success proof text. This is committed in
  `21538a3`, with focused contract coverage proving missing action, field,
  proof, endpoint, screenshot, or text-length evidence is rejected.
- `scripts/verify/enterprise-cross-workflow-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui-cross-workflow`, consumes
  `work/e2e/enterprise-ui-cross-workflow-report.json`, and fails unless
  responsive Assignment/Data Governance controls, Reports/Billing keyboard
  recovery, injected 503 handling, endpoint hydration, screenshot evidence, and
  clean console/network behavior are proven. This is committed in `26de9f7`.
- `scripts/verify/enterprise-role-journey-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-role-journey`, consumes
  `work/e2e/enterprise-role-journey-report.json`, and fails unless launch-owner,
  teacher, school-admin, and district-admin journeys prove route visits, QA
  URLs, page text assertions, endpoint hydration, screenshot evidence, and clean
  console/network behavior. This is committed in `dcea171`.
- `scripts/verify/enterprise-session-tenant-operation-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-session-tenant-operation`, consumes
  `work/e2e/enterprise-session-tenant-operation-report.json`, and fails unless
  session bootstrap recovery, production SSO handoff, mobile expired-session
  recovery, SSO callback exchange/spoof resistance, step-up/access-review
  handoff, policy-exception expiry review, cross-tenant denial, tenant-scoped
  workspace switching, timeout policy tuning, long-operation state,
  long-operation cancellation, endpoint/auth-denial evidence, tenant-header
  cleanliness, non-empty screenshots, and clean console/network behavior are
  proven. This is committed in `69e9414`.
- `scripts/verify/enterprise-district-launch-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop District Launch browser result proves queue controls, unique
  accessible work-order actions, the `Start Triage overdue curriculum launch
  reviews` mutation, PATCH endpoint hydration, success proof text, viewport,
  non-empty screenshot evidence, and clean console/network behavior. This is
  committed in `144fd60`, with focused contract coverage proving missing
  endpoint, accessible action, proof text, or screenshot evidence is rejected.
- `scripts/verify/enterprise-compliance-policy-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Compliance Policy browser result proves remediation queue controls,
  accessible policy status/effect/severity/approval controls, policy
  effective-date/change-summary fields, `Save Policy` action evidence, PATCH
  hydration for
  `/api/enterprise/compliance/policies/policy_ai_generation_preflight`, success
  proof text, viewport, non-empty screenshot evidence, and clean
  console/network behavior. This is committed in `5dcf58c`, with focused
  contract coverage proving missing endpoint, accessible action, field, proof
  text, or screenshot evidence is rejected.
- `scripts/verify/enterprise-admin-command-center-ui-contract.mjs` now runs
  `npm run test:e2e:enterprise-ui`, consumes
  `work/e2e/enterprise-ui-read-model-smoke-report.json`, and fails unless the
  desktop Admin Command Center browser result proves trust evidence export,
  `POST /api/enterprise/reports/exports`, incident creation through
  `POST /api/enterprise/incidents`, audit search field evidence,
  export-format/filter controls, success proof text, viewport, non-empty
  screenshot evidence, and clean console/network behavior. This is committed in
  `badc0c0`, with focused contract coverage proving missing endpoint,
  accessible action, field, proof text, or screenshot evidence is rejected.

Remaining highest-risk conversions:

1. Read-model UI verifier source fragments are complete for Access Control,
   Security Settings, Roster Management, Assignment Management, Data Governance,
   Reports, Billing, Cross-workflow, Role Journey, Session/Tenant Operation,
   District Launch, Compliance Policy, and Admin Command Center. Frontend
   auth-gating static/current-env proof now covers route classification,
   snapshot-authority promotion, Clerk public env, production API/SSO origins,
   and seed-id denial. Remaining frontend proof is deployed runtime E2E, not
   source-token cleanup.

Priority actions:

1. Convert the remaining UI verifier source fragments to runtime interaction,
   accessibility, redaction, and screenshot evidence.

## Current Implementation Order

1. Finish provider PITR/recovery evidence or decide the recovery policy change.
2. Complete protected Cloudflare production deployment/live-edge evidence.
3. Retire Express from any production path after Worker runtime E2E parity.
4. Extend Worker auth-negative/rate-limit behavior proof beyond the snapshot
   route.
5. Continue converting the remaining high-risk source-theater verifiers to
   behavior-driven checks.
6. Produce frontend/mobile runtime and store evidence.

Do not skip ahead to cosmetic refactors or monolith splitting before the open P0
launch blockers above are closed.
