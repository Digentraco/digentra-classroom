# Main Planing

## 1. Executive Summary

Digentra Classroom is now an enterprise education platform program, not an MVP classroom-resource demo. The original product seed was a mobile-first, structured teaching resource generator for classroom-ready worksheets, quizzes, vocabulary sheets, exit tickets, answer keys, and printable PDFs. The current repository has grown into a broad enterprise system with tenant administration, roster workflows, assignments, templates, AI operations, governance, audits, launch readiness, mobile release gates, Cloudflare deployment controls, PostgreSQL authority, and extensive production-readiness verification.

The user-confirmed direction is to continue Digentra Classroom as an enterprise-grade product where every important subsystem reaches production-quality behavior, evidence, and operational discipline. The project should preserve the core product principle from the original brief: it is a structured educational resource creation system, not a generic chatbot. Enterprise architecture should serve that product value instead of replacing it with pure infrastructure work.

Repository evidence shows a mature hardening program with a strong documentation and verifier culture. `docs/enterprise-security-baseline.md` is the living delivery ledger, `docs/enterprise-hardening-ledger.md` is the detailed implementation ledger, and multiple focused runbooks define API, authorization, Postgres, Cloudflare, deployment, mobile, observability, and SecOps boundaries. The latest verified snapshot has a clean `main` worktree, `npm run typecheck` passing, `npm run verify:enterprise-security-baseline` passing, and `npm run verify:enterprise-continuity-ledger` passing after the continuity backfill commit.

The main architecture conclusion is clear: PostgreSQL is the authoritative enterprise system of record; Express/Node is the legacy origin and production bridge; Cloudflare is the enterprise front door; API execution is being migrated into a Hono Cloudflare API Worker through Hyperdrive; DigitalOcean App Platform remains the selected Node API host path while the strangler migration completes. The plan must not try to wrap Express wholesale into Workers. It must finish the Hono-native migration deliberately, with route parity, live evidence, and rollback controls.

The project is advanced locally and contractually, but final production readiness still depends on live provider evidence. Many gates prove source wiring, local behavior, CI behavior, or evidence schema validity. They do not automatically prove real production traffic, real Cloudflare zone behavior, real DigitalOcean deployment, real IdP/JWKS authority, real mobile store promotion, real signed artifacts, or real managed PostgreSQL promotion evidence unless the corresponding live evidence manifests have been executed and reviewed.

The most important next milestone is a production-candidate stabilization track: make the current ledgers, route inventory, and verifier outputs converge into an execution-ready Step 2 plan that closes remaining Worker write migration, live evidence collection, mobile/store evidence, protected deployment evidence, observability evidence, and rollback drills without losing the product surface.

## 2. Project Vision

Digentra Classroom should become an enterprise-grade AI-assisted education operations platform for schools, districts, teachers, and internal Digentra operators. Teachers and curriculum teams should be able to create structured, standards-aware, classroom-ready learning materials from simple inputs. Administrators should be able to manage seats, rosters, SSO, assignments, approvals, policy, analytics, evidence, and release-readiness workflows with clear operational states.

The product vision is not "AI chat for teachers." The durable product idea is a structured educational resource creation and delivery system: guided inputs, controlled AI generation, print-ready outputs, reviewable answer keys, template reuse, assignment workflows, teacher/admin governance, and evidence-backed trust for institutional buyers.

Intended users include classroom teachers, school and district administrators, curriculum/implementation operators, security/compliance reviewers, support teams, and eventually students or internal creator workflows. Operators need reliable dashboards, auditability, evidence exports, rollback paths, incident drills, and live-readiness gates. Teachers need fast, polished, trustworthy creation flows that hide infrastructure complexity.

The engineering value is a platform that can safely move from local/controlled pilots to enterprise production without relying on demo state, file-backed authority, spoofable headers, hidden provider credentials, or manual deployment folklore. The project should make production promotion repeatable, observable, reversible where possible, and reviewable by security/procurement stakeholders.

The project must never compromise tenant isolation, session authority, secret boundaries, generated-content safety, source-of-truth clarity, evidence integrity, or the distinction between local/static proof and live production proof.

## 3. Current State Analysis

The repository is a TypeScript/Expo/React Native application with an Express API, Hono Cloudflare Worker code, PostgreSQL database layer, Cloudflare edge router, AI provider adapters, extensive enterprise screens, verification scripts, smoke tests, E2E harnesses, Docker API packaging, DigitalOcean App Platform config, Wrangler configs, and a large enterprise documentation set.

Observed product/frontend areas include Expo Router app screens under `src/app`, operational UI screens under `src/screens`, resource-generation features under `src/features/resource-generation`, enterprise API clients/types under `src/features/enterprise`, storage utilities, PDF templates, and shared UI components. The frontend has expanded far beyond the original create/preview/history/settings MVP into access control, roster, security settings, assignments, data governance, reports, billing, role journeys, district launch, compliance, AI operations, admin command center, and mobile SSO surfaces.

Observed backend areas include Express route modules under `server/api`, domain and repository logic under `server/enterprise`, AI provider/job/outbox/worker modules under `server/ai`, PostgreSQL migrations and verification under `server/db`, runtime config under `server/config`, and middleware for rate limiting/security headers. The API contract currently reports 141 server endpoints, 138 matched client references, 5 server-only endpoints, 0 client-facing endpoints without references, and 0 unknown client references.

Observed Cloudflare areas include `cloudflare/edge-router.ts`, `cloudflare/api-worker.ts`, `cloudflare/api-worker/snapshotReadModel.ts`, queue adapter code, Worker tests, Wrangler deployment contracts, and a machine-readable Cloudflare enterprise security policy. The API Worker migration is real and Hono-based, but still intentionally production-disabled by feature flags until live evidence and parity are complete.

Observed data-plane areas show PostgreSQL as the intended authority. The schema includes tenants, organization units, users, roles, sessions, templates, resources, assignments, submissions, AI jobs, media assets, integrations, outbox events, policy decisions, audit logs, idempotency records, and operational records. Migration and verifier coverage is extensive, including RLS, forced RLS, grant drift, backup/restore, operational record payload digests, secret-boundary constraints, idempotency, outbox state, AI provider governance, and tenant relationship indexes.

Documentation state is unusually strong but must be treated carefully. The enterprise baseline and hardening ledger are living sources of truth, while `docs/enterprise-production-readiness-gap-report.md` is an older gap map that is useful historically but partially stale after later commits. Generated `work/` reports are evidence outputs, not source-of-truth docs.

Validation state is strong locally and contractually. The verified snapshot includes passing typecheck, baseline contract, and continuity ledger. Package scripts include many unit, smoke, E2E, production config, database, Cloudflare, mobile, SecOps, signed artifact, and live-evidence verifiers. This is a significant strength, but several remaining gates still require real production/provider execution rather than only static or local proof.

Operational readiness is partial. DigitalOcean App Platform and Docker API artifact paths exist. Cloudflare edge/API Worker deployment contracts exist. Mobile release, observability, SecOps, signed artifact, incident drill, and database promotion evidence contracts exist. The remaining production gap is not absence of process; it is executing those processes against real protected environments and ensuring the evidence is current, digest-bound, reviewer-approved, and secret-safe.

Security posture is strong in design and verification. The project tracks OWASP Web/API/Mobile/LLM/Agentic/CI-CD categories, route authorization gates, signed session cookies, SSO/JWKS requirements, webhook replay defense, idempotency keys, response redaction, rate limiting, secret scans, SAST/SARIF, signed artifacts, least-privilege DB roles, and operational-record integrity. The highest-risk remaining issue is proving the same posture under real live credentials, managed services, and traffic.

Missing or incomplete critical components include full Cloudflare Worker write-route migration, production live evidence for DigitalOcean/Cloudflare/IdP/mobile/store/runtime E2E/signed artifacts, real protected deployment rehearsal, final API-origin rollback drills, final managed PostgreSQL promotion packet, and preservation of the teacher-facing product value while infrastructure hardening continues.

## 4. Target End State

Functionally, Digentra Classroom should let teachers and enterprise organizations create, govern, assign, review, export, and audit high-quality classroom learning resources. The end state should include structured teacher resource generation, template libraries, answer keys, assignments, student/teacher/admin workflows, SSO, roster sync, launch operations, reporting, AI operations, compliance evidence, mobile release readiness, and procurement/security trust evidence.

Technically, PostgreSQL should be the runtime authority for enterprise tenant state, sessions, audit, operations, assignments, resources, AI jobs, media metadata, idempotency, outbox, and evidence. Express should either be retired from customer-facing production API traffic or remain only as an explicitly internalized/legacy origin with a documented support boundary. Cloudflare edge and Hono API Worker should own the production traffic path once route parity, live evidence, Hyperdrive posture, and rollback evidence are complete.

Operationally, production promotion should be a protected, repeatable process using signed artifacts, DigitalOcean or Worker deployment evidence, Cloudflare protected environment evidence, live edge evidence, database promotion evidence, mobile store evidence, runtime E2E evidence, observability evidence, incident drill records, and rollback plans. Generated evidence should stay bounded, secret-free, digest-checked, and reconstructable.

Security-wise, all protected routes must derive authority from tenant-scoped signed sessions, SSO/JWKS or approved bootstrap flows, database roles/RLS, explicit permission gates, and object-level checks. Production must fail closed on missing secrets, placeholder config, file-backed enterprise state, weak session posture, unsafe origins, missing metrics tokens, missing SSO evidence, missing provider credentials, or unapproved Worker bindings.

Testing/review/release should use small verified slices with focused negative tests, typecheck/lint/audit, route contracts, database verifiers, Cloudflare Worker contracts, mobile release contracts, UI/E2E proofs, SecOps scans, and final protected production release gates. Live evidence must be explicitly distinguished from local/static evidence.

Observability and governance should include request ids, readiness and metrics with redaction, AI provider SLA/cost/failover evidence, database visibility, alert/SLO/on-call evidence, audit-log integrity, operational evidence archives, procurement exports, incident drill records, and clear human approval boundaries for production deploys, queue creation, credential changes, store promotion, and live customer launch.

## 5. Architecture Direction and Key Decisions

The core domain boundary is education resource creation and enterprise classroom operations. Domain concepts include tenants, organization units, users, roles, sessions, teacher seats, students, classrooms, resources, templates, assignments, submissions, approvals, audits, policy decisions, AI jobs, media assets, provider credentials, outbox events, operational records, evidence manifests, and release gates.

The primary source-of-truth decision is PostgreSQL authority. File/JSON state may remain only as seed, import/export, fixture, local-dev fallback, or rollback support. Production/Postgres mode must not allow JSON mutation or fallback masking to create execution truth.

The API boundary is in transition. Express route modules currently define broad enterprise API behavior and remain the legacy Node origin. Hono Cloudflare Worker routes are the migration target. The migration strategy is a strangler pattern: move read models, then auth/session-sensitive routes, then write/transaction-heavy routes, with each route using PostgreSQL RLS/session authority, permission checks, feature flags, rollback tests, and route inventory gates.

The deployment boundary separates Cloudflare edge routing, API Worker execution, and Node API origin hosting. Cloudflare owns DNS/TLS/WAF/CDN/bot/rate/security headers and production edge evidence. The API Worker must receive only non-secret config plus Hyperdrive binding. DigitalOcean App Platform hosts the Node API artifact path while needed, with protected current-env and image evidence.

The data/state boundary separates runtime tenant state, operational evidence, generated artifacts, and release evidence. Tenant state and operational records belong in PostgreSQL. Large/generated evidence belongs under `work/` as ignored artifacts with digests and bounded metadata. Docs and ledgers record decisions and resumable truth but do not replace live reports.

The integration boundary includes Google Gemini, OpenAI, fal.ai, IdP/JWKS, LMS/directory sync, webhooks, Cloudflare, DigitalOcean, Expo/EAS, GitHub Actions, GHCR, SBOM/SARIF scanners, and future store consoles. Provider secrets must remain in server-side secret managers or controlled provider references, never mobile bundles, Worker vars, docs, generated reports, or client storage.

The security boundary is fail-closed and evidence-driven. Route authorization, SSO, session cookies, tenant headers, RLS, object authorization, idempotency, webhook signatures/replay, response redaction, rate limits, secret scanning, signed artifacts, and audit logs are first-class architecture, not add-on checks.

Human approval boundaries are required for production deployment, Cloudflare zone/ruleset changes, remote queue/DLQ creation, database promotion, credential rotation, mobile store release, live IdP/JWKS cutover, production signed artifact acceptance, and any real customer-facing launch.

## 6. Phase-Based Master Roadmap

| Phase | Phase name | Goal | Description | Desired end state | Maturity target | Main acceptance signals | First useful vibecoding slice or validation signal | Token/context risk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Planning Baseline and Evidence Normalization | Make the repo's planning truth reliable before detailed implementation planning. | Preserve the clean baseline, reconcile docs, create CodexQB artifacts, and mark stale vs living docs. | Step 2 can use one coherent source of truth without re-reading 16k lines of Markdown every time. | M3-M4 | MP-PH1-AS-01: `Planner-docs` exists with Main Planing, Autopsy, Ontology, and Comprehension; MP-PH1-AS-02: security baseline and continuity ledger pass. | Run CodexQB validation and re-run `verify:enterprise-security-baseline` plus `verify:enterprise-continuity-ledger`. | Medium |
| 2 | Worker Migration Route Inventory Closure | Finish the Express-to-Hono strangler migration plan for remaining writes. | Use route inventory gates to identify remaining Express write routes, classify migrate/retire/internalize, and keep production flags disabled until evidence exists. | No silent Express dependency remains for customer-facing enterprise API behavior. | M4-M5 | MP-PH2-AS-01: `verify:cloudflare-api-worker` passes with updated intentional route inventory; MP-PH2-AS-02: each migrated route has negative tests, feature flag, rollback behavior, and no secret leakage. | Generate a current route delta and choose the next 3-5 write-route slices. | High |
| 3 | PostgreSQL Production Authority and Promotion Packet | Complete managed PostgreSQL promotion evidence. | Keep RLS, roles, migrations, backup/restore, operational evidence, promotion history, and database completion gates green against the managed database candidate. | PostgreSQL promotion packet is fresh, digest-bound, reviewer-ready, and live-provider-backed. | M5-M6 | MP-PH3-AS-01: `verify:enterprise-database-promotion-evidence:refresh` completes for the managed candidate; MP-PH3-AS-02: role isolation, backup, restore, and operations archive evidence are current. | Run the refresh runner only with approved production-candidate env and clean worktree. | High |
| 4 | Protected Node API and DigitalOcean Origin Evidence | Prove the temporary Node origin path safely. | Build, scan, sign, deploy, and observe the Node API artifact through protected DigitalOcean workflow while Express remains needed. | Temporary origin is deployable, observable, rollbackable, and not confused with final Worker architecture. | M5-M6 | MP-PH4-AS-01: DigitalOcean protected deployment evidence exists; MP-PH4-AS-02: `/health`, `/ready`, shutdown drain, image scan, and rollback evidence are captured. | Rehearse the protected workflow in staging or dry-run profile before production. | High |
| 5 | Cloudflare Edge/API Worker Live Evidence | Turn Cloudflare from configured/dry-run to proven traffic boundary. | Collect protected deployment, Hyperdrive, live edge, WAF/rate-limit, Worker version, rollback, and signed Worker artifact evidence. | Cloudflare production path can be trusted as front door and API Worker host for enabled routes. | M5-M6 | MP-PH5-AS-01: `verify:cloudflare-protected-deployment` passes with real manifest; MP-PH5-AS-02: `verify:cloudflare-live-edge-evidence:env` passes against real route. | Run Worker dry-run/status evidence and compare to checked-in policy before enabling any tenant route. | High |
| 6 | Enterprise Auth, SSO, Session, and Runtime E2E Evidence | Prove real identity and runtime flows. | Execute live SSO/JWKS, session authority, route auth, tenant switching, AI job, DB mutation, read-model, outbox, and mobile handoff evidence. | Runtime E2E evidence shows real protected flows, not only static wiring. | M6 | MP-PH6-AS-01: SSO/session live evidence gates pass; MP-PH6-AS-02: runtime E2E observed flows pass with digest-checked artifacts. | Start with one signed-session route-auth and one SSO exchange evidence manifest. | High |
| 7 | AI Operations and Provider Runtime Hardening | Make AI generation, media, budget, provider, outbox, and worker behavior production-observable. | Prove provider credential resolution, budgets, timeouts, failover, evaluation regression, outbox signing, AI worker recovery, and provider-cost evidence with real credentials. | AI can generate safely with tenant governance and incident-ready evidence. | M5-M6 | MP-PH7-AS-01: AI provider resilience/observability/eval/outbox gates pass; MP-PH7-AS-02: live runtime evidence includes AI provider failover and policy job observations. | Execute a bounded governed AI job in staging/live evidence mode. | High |
| 8 | Web and Mobile Enterprise Release Readiness | Close client-side production gates without leaking secrets or demo state. | Harden web route gating, mobile identity separation, SecureStore/session recovery, HTTPS origins, store evidence, and enterprise UI state boundaries. | Web and native mobile are store/release-ready with no bundled secrets or stale demo authority. | M5-M6 | MP-PH8-AS-01: `verify:mobile-release` and role/session E2E gates pass; MP-PH8-AS-02: store release evidence exists for App Store/Play promotion. | First slice should address preview/prod identity split and auth-gated route rendering if still open. | Medium-High |
| 9 | SecOps, Signed Artifacts, Observability, and Incident Readiness | Make enterprise release review complete and shareable. | Produce SBOM, SARIF, scanner, signed artifact, protected deployment, observability, tabletop incident, and provenance evidence. | Security/procurement reviewers can reconstruct the release decision without secrets or raw logs. | M6-M7 | MP-PH9-AS-01: SecOps provenance, SAST/SARIF, scanner, signed artifact, observability, and incident drill gates pass; MP-PH9-AS-02: no moderate-or-higher audit findings block promotion. | Re-run the SecOps set after route migration and artifact target decisions settle. | Medium-High |
| 10 | Production Rehearsal and Controlled Launch | Execute one protected production release rehearsal before customer-facing launch. | Run the protected production release gate, deploy/revert drills, live edge checks, database evidence, mobile evidence, and incident/rollback simulation. | A launch decision can be made from current evidence instead of confidence from local contracts. | M7 | MP-PH10-AS-01: `verify:enterprise:production-release` passes with no skipped promotion-critical checks; MP-PH10-AS-02: rollback and incident procedures are rehearsed. | Dry-run the release decision packet and identify the first missing live evidence item. | High |

## 7. Critical Risks and Gaps

- Risk: Static/local gates may be mistaken for production readiness.
  - Why it matters: the repo has many excellent validators, but several final approvals require real provider or protected-environment evidence.
  - Likely impact: premature launch, unverifiable compliance claims, or production failures masked by local success.
  - Mitigation direction: label every Step 2 acceptance criterion as static, local, CI, staging, or live production evidence.

- Risk: Cloudflare Worker migration remains partial.
  - Why it matters: Express remains the broad legacy origin while Hono Worker migration advances route by route.
  - Likely impact: split authority, route drift, rollback confusion, and inability to retire/internalize Express cleanly.
  - Mitigation direction: keep the Worker route inventory gate strict; classify every remaining write route as migrate, retire, or internal-only.

- Risk: Product value can be drowned by enterprise infrastructure work.
  - Why it matters: the original differentiator is beautiful, structured, classroom-ready resources, not just release evidence.
  - Likely impact: technically hardened platform with weak teacher value or unclear adoption path.
  - Mitigation direction: preserve teacher resource generation, template quality, print/PDF output, and classroom workflow acceptance signals inside enterprise phases.

- Risk: Live credentials and evidence collection are high-friction.
  - Why it matters: DigitalOcean, Cloudflare, managed PostgreSQL, IdP/JWKS, AI providers, mobile store consoles, signed artifacts, and observability tooling all need real protected setup.
  - Likely impact: planning stalls at contract readiness while live launch remains blocked.
  - Mitigation direction: sequence live evidence in small approved probes and keep each probe bounded, redacted, and reversible.

- Risk: Documentation volume creates context pressure.
  - Why it matters: the main Markdown set is large and includes stale, living, generated, and historical documents.
  - Likely impact: future agents may follow stale gap reports or miss latest ledger entries.
  - Mitigation direction: use `Planner-docs/Project-Comprehension.md` as a compact evidence map and keep `docs/enterprise-security-baseline.md` as living source of truth.

- Risk: Mobile and web production boundaries still need real store/runtime proof.
  - Why it matters: client releases can leak public config mistakes or stale session authority even when backend gates are strong.
  - Likely impact: failed store promotion, session collision, insecure local storage, or incorrect tenant state.
  - Mitigation direction: Step 2 must explicitly plan mobile identity split, SecureStore proof, store evidence, and route auth gating.

## 8. Prioritized Next Steps

1. Planning-only: validate and review this CodexQB plan set, then use Autopsy/Ontology/Comprehension as Step 2 inputs.
2. Validation: generate a current Worker-vs-Express route delta and verify the latest route inventory using `npm run verify:cloudflare-api-worker`.
3. Planning-only: classify remaining Express write routes into migrate, retire, or internalize groups.
4. Validation: keep `npm run typecheck`, `npm run verify:enterprise-security-baseline`, and `npm run verify:enterprise-continuity-ledger` as the cold-start baseline.
5. Security hardening: preserve fail-closed production config, secret manager, signed session, SSO/JWKS, and route auth gates while planning any live probes.
6. Validation: decide the first managed/live evidence probe: database promotion refresh, Cloudflare protected deployment evidence, or DigitalOcean protected origin evidence.
7. Ontology/ledger: keep `docs/enterprise-security-baseline.md` updated for every material enterprise change; do not rely on `work/` reports as ledgers.
8. Future Step 4 implementation slice: continue Cloudflare Worker write-route migration in small route groups with negative tests and production-disabled flags.
9. Future Step 4 implementation slice: close mobile preview/prod identity and store-evidence gaps once the product owner confirms store account targets.

## 9. Step 2 Preparation Notes

Step 2 should decompose phases 1, 2, 3, 5, and 6 first because they define the source-of-truth, migration, and live-evidence path. Phases 8, 9, and 10 should not be over-expanded until live infrastructure targets and store accounts are confirmed. Phase 7 should be decomposed after the route/authority plan is clear enough to avoid duplicating AI runtime work across Express and Worker.

Stable parent acceptance signals:

| Signal ID | Exact signal text |
| --- | --- |
| MP-PH1-AS-01 | `Planner-docs` exists with Main Planing, Autopsy, Ontology, and Comprehension. |
| MP-PH1-AS-02 | `verify:enterprise-security-baseline` and `verify:enterprise-continuity-ledger` pass. |
| MP-PH2-AS-01 | `verify:cloudflare-api-worker` passes with an intentional current route inventory. |
| MP-PH2-AS-02 | Each migrated Worker route has negative tests, production-disabled flags until evidence, rollback behavior, and no secret leakage. |
| MP-PH3-AS-01 | Managed PostgreSQL promotion evidence is refreshed and passes. |
| MP-PH3-AS-02 | Role isolation, backup, restore, and operations archive evidence are current. |
| MP-PH4-AS-01 | DigitalOcean protected deployment evidence exists for the Node API origin. |
| MP-PH4-AS-02 | Health, readiness, shutdown drain, image scan, and rollback evidence are captured. |
| MP-PH5-AS-01 | Cloudflare protected deployment evidence passes with a real manifest. |
| MP-PH5-AS-02 | Cloudflare live edge evidence passes against the real production route. |
| MP-PH6-AS-01 | SSO and session authority live evidence gates pass. |
| MP-PH6-AS-02 | Runtime E2E observed flows pass with digest-checked artifacts. |
| MP-PH7-AS-01 | AI provider resilience, observability, evaluation, and outbox gates pass. |
| MP-PH7-AS-02 | Live runtime evidence includes AI provider failover and policy job observations. |
| MP-PH8-AS-01 | Mobile release and role/session E2E gates pass. |
| MP-PH8-AS-02 | Store release evidence exists for App Store and Play promotion. |
| MP-PH9-AS-01 | SecOps provenance, SAST/SARIF, scanner, signed artifact, observability, and incident drill gates pass. |
| MP-PH9-AS-02 | No moderate-or-higher audit findings block promotion. |
| MP-PH10-AS-01 | `verify:enterprise:production-release` passes with no skipped promotion-critical checks. |
| MP-PH10-AS-02 | Rollback and incident procedures are rehearsed. |

Step 2 should collect current evidence from route inventory, package scripts, CI workflow, database promotion reports, Worker config, DigitalOcean config, mobile release config, and live-evidence verifier contracts. It should preserve Project Ontology vocabulary for tenant, session, resource, assignment, AI job, outbox, operational record, evidence manifest, and release gate.

Human confirmation is needed before real external mutation: Cloudflare zone/ruleset changes, remote Queue/DLQ creation, DigitalOcean deploys, managed database promotion, store submission, production credential rotation, and customer-facing launch.

Subagents are recommended for Step 2 only if available and bounded: one route-migration mapper, one live-readiness auditor, one mobile/release auditor, and one SecOps evidence reviewer. Token/context risk for Step 2 is high because route inventory, ledgers, and verifier contracts are large.

## 10. Repository Review Notes

Important files inspected include `Digentra Classroom.md`, `package.json`, `Dockerfile.api`, `docker-compose.yml`, `.do/app.yaml`, `wrangler.jsonc`, `wrangler.api.jsonc`, `.github/workflows/enterprise-readiness.yml`, `docs/enterprise-security-baseline.md`, `docs/enterprise-hardening-ledger.md`, `docs/enterprise-api-contract.md`, `docs/enterprise-api-coverage.md`, `docs/enterprise-authorization.md`, `docs/enterprise-cloudflare-production.md`, `docs/enterprise-deployment.md`, `docs/enterprise-mobile-release.md`, `docs/enterprise-observability.md`, `docs/enterprise-postgres-foundation.md`, `docs/enterprise-production-readiness-gap-report.md`, and `docs/enterprise-secops-provenance.md`.

Important commands run include `git status --short --branch`, `git log --oneline -8`, Markdown inventory scans, heading scans, `npm run typecheck`, `npm run verify:enterprise-security-baseline`, and `npm run verify:enterprise-continuity-ledger`.

No prior `Planner-docs/Planing-Ledger.md`, `Planner-docs/Project-Ontology.md`, or `Planner-docs/Project-Comprehension.md` existed before this planning run. Existing source ledgers under `docs/` were used as supporting evidence.

Assumptions made: the user-confirmed target is enterprise-grade Digentra Classroom; Express is a temporary legacy origin; Hono Worker plus Hyperdrive is the target API runtime direction; DigitalOcean PostgreSQL is the current managed database candidate; and generated `work/` artifacts are evidence outputs, not durable planning sources.

Things not verified in this Step 1 pass: real production Cloudflare zone state, real DigitalOcean deployment state, real managed PostgreSQL credentials, real IdP/JWKS credential set, real App Store/Play Console evidence, real signed artifact manifests, and current vulnerability audit output. Those require explicit live/protected execution and should be planned as later approved probes.
