---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Project Ontology

## 1. Purpose

This ontology captures Digentra Classroom's current product and engineering vocabulary so future planning and implementation runs can avoid confusing MVP-era product language, enterprise hardening language, runtime authority, and release evidence.

The ontology is evidence-backed but provisional. `user_confirmed` and `code_confirmed` entries are stronger than `plan_derived` entries. Live-production facts remain tentative unless backed by live evidence manifests.

## 2. Domain Vocabulary

| Term | Meaning | Provenance | Confidence |
| --- | --- | --- | --- |
| Digentra Classroom | Enterprise-grade AI-assisted education resource and classroom operations platform. | user_confirmed | confirmed |
| Classroom-ready resource | Printable or assignable learning material generated from structured teacher inputs. | code_confirmed | confirmed |
| Teacher Mode | Original primary user mode for fast resource creation. | plan_derived | confirmed |
| School / Enterprise Mode | Tenant/admin mode for seats, SSO, roster, assignments, governance, reports, and evidence. | code_confirmed | confirmed |
| Tenant | Enterprise customer/school/district boundary for data, sessions, RLS, and evidence. | code_confirmed | confirmed |
| Organization Unit | School/district/sub-unit relationship inside a tenant. | code_confirmed | confirmed |
| Enterprise Session | Signed session proof backed by PostgreSQL `enterprise_sessions` token-hash authority. | code_confirmed | confirmed |
| Resource | Generated educational artifact, such as worksheet, quiz, vocabulary sheet, exit ticket, or template-derived content. | code_confirmed | confirmed |
| Template | Reusable resource structure with lifecycle/governance/lineage. | code_confirmed | confirmed |
| Assignment | Resource delivery workflow to classrooms/students with readiness, LMS, submissions, and review. | code_confirmed | confirmed |
| AI Job | Governed provider-backed generation job recorded in PostgreSQL. | code_confirmed | confirmed |
| AI Outbox Event | Durable event for AI/provider/webhook dispatch and retry. | code_confirmed | confirmed |
| Operational Record | Digest-sealed PostgreSQL record for heterogeneous enterprise evidence and workflow state. | code_confirmed | confirmed |
| Evidence Manifest | Bounded, secret-free, digest-checked `work/*.json` proof for release or operations gates. | framework_verified | confirmed |
| Release Gate | Verifier or protected workflow that must pass before promotion or launch claims. | framework_verified | confirmed |
| Legacy Origin | Express/Node API runtime while Hono Worker migration is incomplete. | code_confirmed | confirmed |
| API Worker | Hono Cloudflare Worker target runtime using Hyperdrive to reach PostgreSQL. | code_confirmed | confirmed |

## 3. Core Entities and Concepts

| Entity / concept | Owner boundary | State authority | Notes |
| --- | --- | --- | --- |
| Tenant | `server/db`, `server/enterprise`, API/Worker auth | PostgreSQL | Must drive RLS and cannot be chosen from public client config in production. |
| User / role / permission | Identity/access modules | PostgreSQL plus operational role-permission records | Owner role and permission matrix have fail-closed checks. |
| Session | Auth/session modules | PostgreSQL token hash plus signed proof | Browser uses HttpOnly cookie; native mobile can use SecureStore-backed header proof. |
| Resource generation | Resource API, AI provider path, resource feature | PostgreSQL-governed AI runtime in production | Original product differentiator; production direct/demo paths must fail closed. |
| Template library | Template routes and read models | PostgreSQL | Needs lineage, lifecycle, governance, and owner authority. |
| Assignment/submission | Learning operations | PostgreSQL | Must preserve classroom/student/resource authority. |
| AI provider credential | AI provider governance modules | PostgreSQL secret reference plus server-side secret manager | Raw secrets must not enter clients, docs, Worker vars, or evidence. |
| Outbox/webhook | AI outbox and integration modules | PostgreSQL | Requires idempotency, signing, replay defense, retry/dead-letter behavior. |
| Audit log | Database and enterprise read models | Append-only PostgreSQL hash chain | Tamper evidence is a release gate. |
| Operational evidence | `enterprise_operational_records` | PostgreSQL with canonical payload digests | Used for procurement, incident, launch, continuity, restore, AI ops. |
| Deployment artifact | CI/CD and release workflows | Signed build artifact plus manifest | Must bind digest, provenance, and attestation to target kind. |

## 4. Module and Boundary Map

| Module / path | Boundary | Responsibilities |
| --- | --- | --- |
| `src/app`, `src/screens` | Client UI | Expo web/mobile navigation and enterprise workflows. |
| `src/features/resource-generation` | Product feature | Structured input, prompt, validation, generated resource schemas, API client. |
| `src/features/enterprise` | Client enterprise API and state | API clients, typed contracts, enterprise runtime UX state. |
| `server/api` | Legacy Express API boundary | Enterprise routes, resource generation, health/ready/metrics, route schemas. |
| `server/enterprise` | Domain workflows | Tenant operations, identity, governance, authorization, session, operational workflows. |
| `server/ai` | AI operations | Provider adapters, job pipeline, outbox, worker, media storage, evidence. |
| `server/db` | PostgreSQL data plane | Migrations, RLS, role bootstrap, import, backup, restore, verification. |
| `server/config` | Runtime config | Production classifier, env loading, production fail-closed requirements. |
| `cloudflare/edge-router.ts` | Cloudflare front door | Allowed hosts, CORS, tenant header, security headers, origin routing. |
| `cloudflare/api-worker.ts` | Hono API Worker | Worker-native route migration with Hyperdrive and feature flags. |
| `scripts/verify` | Contract/release gates | Static/local/live evidence validation and production readiness checks. |
| `docs/*.md` | Human-readable source of truth | Ledgers, runbooks, architecture decisions, production evidence rules. |

## 5. Workflows and Lifecycles

| Workflow | Lifecycle summary | Current planning concern |
| --- | --- | --- |
| Resource generation | Teacher inputs -> prompt/schema validation -> AI policy preflight -> provider job/model call -> resource persisted -> PDF/export/review. | Preserve product quality while production path becomes governed by PostgreSQL AI jobs. |
| Enterprise auth | SSO/invitation/demo bootstrap -> signed proof -> PostgreSQL session token hash -> route permission/object checks. | Live IdP/JWKS and session authority evidence still need real execution. |
| Worker route migration | Express route contract -> Worker route implementation -> negative tests -> inventory update -> production-disabled flag -> live evidence -> enable. | 70 write routes remain missing from Worker parity. |
| Database promotion | Migrations -> live verifier -> encrypted backup -> restore drill -> operations archive -> promotion evidence history. | Managed production-candidate refresh is approval-gated. |
| AI outbox dispatch | Job/event queued -> claim -> dispatch -> provider/webhook result -> retry/fail/dead-letter -> evidence. | Worker Queue and provider execution remain feature-flagged. |
| Mobile release | EAS profile -> public config validation -> SecureStore/session recovery -> network transport review -> store evidence. | Real store evidence and preview/prod identity decisions need confirmation. |
| Production release | Typecheck/contracts/tests -> DB promotion -> SecOps -> signed artifacts -> protected deploy -> live edge/runtime E2E -> launch approval. | Must not mark complete from static gates alone. |

## 6. Integrations and External Systems

| Integration | Purpose | Boundary / constraint |
| --- | --- | --- |
| DigitalOcean PostgreSQL | Managed database candidate / enterprise authority | Requires SSL, role isolation, backup/restore, promotion evidence. |
| DigitalOcean App Platform | Node API origin while Express remains needed | Requires protected workflow, image digest, health/readiness, rollback evidence. |
| Cloudflare Edge | DNS/TLS/WAF/CDN/rate/front door | Requires protected deployment and live edge evidence. |
| Cloudflare API Worker | Hono Worker runtime target | Uses Hyperdrive only; no raw DB/provider/session secrets in Worker vars. |
| Cloudflare Hyperdrive | Worker-to-Postgres connectivity | Tenant query caching disabled. |
| Cloudflare Queue | AI outbox dispatch path | Remote resource creation/deploy is approval-gated. |
| Google Gemini | Default text generation provider | Server-side governed credential path. |
| OpenAI | Default image provider | Server-side governed credential path. |
| fal.ai | Media/video/audio/3D/multimodal provider and webhooks | Signed/replay-protected callbacks. |
| IdP/JWKS | Enterprise SSO session creation | Live evidence required before production cutover. |
| LMS/directory systems | Roster/assignment/sync integrations | Allowlisted, signed, replay-protected where applicable. |
| Expo/EAS/App Store/Play | Mobile release | No public secrets, SecureStore, HTTPS, store evidence. |
| GitHub Actions/GHCR/Sigstore | CI/CD, artifacts, attestations | Least-privilege, signed artifacts, SBOM/SARIF/scanner evidence. |

## 7. Invariants and Constraints

- Production tenant authority must come from PostgreSQL, not file state or public client variables.
- Production sessions must be signed and backed by PostgreSQL `enterprise_sessions` token-hash authority.
- Worker runtime must not receive raw `DATABASE_URL`, provider API keys, backup encryption keys, migration URLs, or session signing secrets.
- Tenant-scoped Hyperdrive query caching must remain disabled.
- Every material enterprise change must update `docs/enterprise-security-baseline.md` before commit.
- Generated `work/` reports are evidence artifacts, not durable source-of-truth ledgers.
- API errors must stay structured, redacted, and request-id correlated.
- High-impact mutations need idempotency/replay controls where applicable.
- Operational records and release evidence must be bounded, digest-checked, and secret-free.
- Production release cannot be approved from skipped/static promotion-critical checks.
- External mutations require explicit human approval.

## 8. Open Ontology Questions

| Question ID | Question | Status | Evidence |
| --- | --- | --- | --- |
| OQ-A | Which remaining Express write routes should migrate to Worker vs be retired/internalized? | open | Next probe: build Step 2 route migration matrix from Worker contract output. |
| OQ-B | What is the final production API topology after Worker parity: pure Worker, Worker plus internal Node origin, or staged hybrid? | partially_answered | `docs/enterprise-deployment.md` says Hono Worker target and Express temporary origin; final support boundary needs confirmation after route parity. |
| OQ-C | Are App Store and Play Console accounts, signing owners, and production bundle targets fixed? | open | Next probe: verify mobile release ownership targets with user-approved store context. |
| OQ-D | Which live evidence probe should run first: DB promotion, Cloudflare live edge, DigitalOcean origin, or SSO/runtime E2E? | open | Next probe: compare credential readiness and approval status for each live probe. |
| OQ-E | What teacher-facing product-quality bar defines enterprise success beyond infrastructure gates? | partially_answered | `Digentra Classroom.md` defines resource quality; Step 2 must convert it into current enterprise acceptance signals. |

### Competency Questions

| Question ID | Question | Status | Evidence |
| --- | --- | --- | --- |
| OQ-01 | What is the authoritative enterprise data store? | answered | PostgreSQL docs, migrations, baseline. |
| OQ-02 | Is Express the final Worker runtime strategy? | answered | Deployment docs explicitly reject wrapping Express as Worker strategy. |
| OQ-03 | Are all enterprise routes migrated to Hono Worker? | answered | No; Worker contract reports 70 missing writes. |
| OQ-04 | Can production release be approved from local/static checks only? | answered | No; release docs require live/protected evidence. |
| OQ-05 | Is the original product still only Teacher Mode MVP? | contradicted | User confirmed project is far beyond MVP; enterprise docs and source confirm broad platform. |
