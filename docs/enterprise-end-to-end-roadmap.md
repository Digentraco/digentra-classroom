# Digentra Classroom End-to-End Enterprise Roadmap

Date: 2026-07-11
Baseline commit: `e8179e38`
Status: planning baseline; not a production-readiness approval

## 1. Purpose and Truth Model

This document turns the monolith split, hardening ledger, OWASP scope, retained
reports, and production evidence gaps into one ordered delivery path. It answers:

1. How much Worker decomposition remains?
2. What is the current code-quality and security maturity?
3. Which controls are code-complete, externally blocked, or live-evidence
   dependent?
4. Which product features may continue without invalidating launch work?

Evidence authority, in order:

1. current runtime/verifier output;
2. current `work/*-report.json` artifacts, including freshness and mode;
3. hardening ledger and this roadmap;
4. older narrative plans.

A static/local green result is not live production proof. A `Closed` medium
control does not close a `Partial` parent risk.

## 2. Executive Diagnosis

The repository has a strong local control system and broad behavioral coverage.
It is not enterprise launch-ready for two reasons:

- maintainability: the Worker shell, verifier, and main Worker test remain
  monolithic;
- production authority: managed PostgreSQL, Clerk/IdP, AWS KMS, Cloudflare
  promotion, observability, signed artifacts, runtime E2E, and mobile-store
  claims are not proven together in one fresh reviewed release run.

The delivery model therefore has two controlled lanes:

- **Launch lane:** monolith completion, security gaps, production systems, and
  reviewed evidence.
- **Feature lane:** isolated product features built in extracted modules under
  the same auth, tenant, validation, idempotency, audit, and contract gates.

Features changing auth/session, tenant/RLS, migrations, SSO, credentials,
release workflows, or the Worker shell stay in the launch lane.

## 3. Current Measured State

### 3.1 Worker decomposition

| Metric | Current | Interpretation |
| --- | ---: | --- |
| Original entrypoint baseline | 64,054 lines | Fixed baseline from the split plan |
| Current `cloudflare/api-worker.ts` | 26,223 lines | Down 37,831 / 59.1%; still above the <=2,000 target |
| Top-level functions | 596 | Several architecture layers remain mixed |
| Top-level type aliases | 259 | Contracts remain concentrated in the shell |
| Inline SQL constants | 86 / 1,237 lines | Persistence ownership is incomplete |
| `createApiWorkerApp` | 2,487 lines | Composition root alone exceeds the final target |
| Worker module files | 474 | Route/read/write extraction is substantial |
| Worker contract tests | 237 files / 3,432 tests | Green at S44bf |
| Full repository tests | 668 files / 6,098 tests | Green at S44bf |
| Worker verifier | 30,882 lines | A second monolith |
| Primary Worker integration test | 69,690 lines / 988 tests | Requires ownership convergence as runtime moves; do not mechanically split it |

Route registrars and PostgreSQL command/read models are substantially extracted.
The remaining shell is mostly contracts, parsers, projection logic, row mapping,
SQL, orchestration, dependency assembly, queue runtime, and app composition.
Line count alone must no longer select slices; ownership and call graphs must.

### 3.2 Quality and security scorecard

| Area | Maturity | Assessment |
| --- | --- | --- |
| Route modularity | Strong | Dedicated registrars plus inventory/auth gates |
| Database command/read boundaries | Strong locally | Inline command/read-model counts are zero; live DB proof remains |
| Boundary validation | Improving, incomplete | Many strict primitives exist; 40 request-boundary functions remain and H2 is Partial |
| Tenant/auth/object authorization | Strong code, Partial live proof | Clerk-first/session/RLS/object gates exist; C1/C2/H7 require real evidence |
| Test depth | Strong | 6,098 passing tests and fail-closed verifier fixtures |
| Test architecture | Weak-to-moderate | The 69,690-line integration suite contains valuable cross-boundary proof, but domain tests must move/retire with runtime slices so duplication does not remain |
| Static security | Moderate | Semgrep, Gitleaks, OSV, SARIF, SBOM, provenance |
| Scanner completeness | Partial | 10 TSX partial-parse warnings; staged/untracked coverage debt |
| Dynamic assurance | Weak | No canonical authenticated DAST, threat-model, or independent pentest closure artifact found |
| Release engineering | Strong design, incomplete execution | Protected/rollback/evidence contracts exist; protected promotion is red |
| Operations | Partial | Runbooks/tabletop exist; live observability, KMS, recovery, E2E remain |

Overall: **advanced pre-production hardening, not production-certified
enterprise readiness**. Local/static proof is ahead of live operational proof.

### 3.3 Open parent-risk register

| Ledger risk | Status | Remaining closure theme |
| --- | --- | --- |
| C1 Header-trusted authentication | Partial | Real production IdP/JWKS and credential cutover evidence |
| C2 PostgreSQL session authority | Partial | Live token-hash migration/backfill and session execution evidence |
| C3 JSON/PostgreSQL authority | Partial | Every live mutation PostgreSQL-authoritative and live-proven |
| C4 Temporal/input integrity | Closed | Preserve the closed control through refactors |
| H1 Read-model fallback | Partial | Live PostgreSQL coverage beyond local/UI surfaces |
| H2 Boundary validation | Partial | Centralized strict coverage across remaining mutation/domain boundaries |
| H3 Backup-role privilege | Partial | Live credential-isolation and grant evidence |
| H4 Secret redaction | Partial | Reviewed deployed-response/header evidence |
| H5 Tenant/FK indexes | Partial | Apply and inspect the real managed catalog |
| H6 Promotion execution proof | Partial | Fresh real backup/restore/promotion packet |
| H7 Auth negative coverage | Partial | Production IdP/session execution evidence |

## 4. Remaining Monolith Layers

The range assumes one cohesive module per atomic runtime commit and no behavior
change inside extraction commits.

| # | Layer | Measured surface | Estimated slices | Exit condition |
| ---: | --- | --- | ---: | --- |
| 1 | Boundary contracts/validation | 40 request functions, 259 types, 65 vocab/config groups | 15-25 | Domain-owned contracts, no duplicate types, direct tests and ownership gates |
| 2 | Persistence adapters | 86 SQL constants, 58 row mappers, read helpers | 12-18 | SQL/mapping live with owners; RLS/transaction order unchanged |
| 3 | Domain policy/projections | 34 major builders / 3,880 lines plus calculations | 15-22 | No shell-owned business policy |
| 4 | Transaction orchestration | 10 named orchestrators / 1,016 lines plus apply helpers | 5-8 | Lock/outbox/audit/rollback order is module-owned and tested |
| 5 | Queue/integrations | Four queue functions plus provider/webhook assembly | 2-4 | Queue, retry, DLQ, signing, provider boundaries tested separately |
| 6 | Dependency registries | Roughly 39 domain dependency-object groups | 8-12 | Typed domain registries and enforced dependency direction |
| 7 | Composition root | `createApiWorkerApp` is 2,487 lines | 4-6 | Only config/infrastructure/registration/export; <=2,000 lines |

Expected Worker runtime remainder: **61-95 atomic slices**. Planning baseline:
**75 +/- 20 slices**, re-estimated after every ten slices. Cohesive domain
grouping may reduce it; unrelated security boundaries must never be bundled
merely to reduce commit count.

Parallel maintainability work:

- verifier decomposition: 6-10 parity-proven slices;
- primary Worker test **ownership convergence**, with no independent slice
  quota: every runtime slice moves domain-specific assertions to the owning
  module/route test, proves parity, and removes only demonstrated duplication.
  The residual file remains a deliberately small full-entrypoint integration
  suite.

The primary test is not to be divided merely because it is large. Module tests
do not replace wiring/integration proof. Its final responsibilities are app
creation, middleware/guard order, fail-closed configuration, host/CORS/security
headers, readiness/metrics, route dependency wiring, auth-to-tenant/RLS flow,
and `fetch`/`queue` entrypoints. Old and new verifier harnesses must run against
identical positive/negative fixtures before deleting the old verifier path.

## 5. Monolith Slice Protocol

1. Select from AST ownership and call-graph evidence.
2. Capture declaration/behavior parity before movement.
3. Add a missing-module RED test.
4. Move the smallest cohesive runtime boundary and canonical types.
5. Move/add direct tests in the same slice. Classify each affected primary-file
   test as domain-owned, route integration, or true app integration. Move or
   retire the first two only with parity evidence; retain the third.
6. Add executable verifier evidence, negative fixtures, type ownership,
   reachable-registrar and binding-write checks.
7. Run focused tests, typecheck, target lint, Worker verifier, full tests/lint,
   route auth, object auth, side-effect policy, SAST, audit, SecOps, Cloudflare
   deployment contract, and Wrangler dry-run.
8. Commit runtime atomically; rerun scanners and tracked-source SecOps.
9. Commit continuity evidence and index it.
10. Never raise the ratchet or call local/static evidence production proof.

Required control improvements discovered during S44bf:

- scan staged and untracked candidate source before commit;
- eliminate all Semgrep partial-parse warnings or fail the gate closed;
- split the verifier and converge primary-test ownership without reducing true
  integration or negative fixtures;
- record duration/cache evidence per test family for safe sharding.

## 6. Enterprise Critical Path

### Phase 0 - Refresh truth (P0)

Retained release reports predate S44bf. The last production-readiness report is
2026-07-04 and says 48/95; database completion 994/995; protected Cloudflare
5/8; KMS live evidence 9/11; mobile release 5/7. Some failures may now be fixed,
but stale evidence cannot be promoted.

1. Finish the current monolith checkpoint.
2. Rerun the canonical static/local release matrix from a clean commit.
3. Regenerate reports with SHA, environment/mode, freshness, and source digests.
4. Publish one status index: `Closed`, `Partial`, `External blocker`, `Stale`,
   or `Failed`.
5. Reject green parents with stale or static-only required children.

Exit: one current baseline identifies the real remaining blockers.

### Phase 1 - Complete Worker boundaries (P0/P1)

Execute the seven layers in section 4. Prioritize auth/session/tenant ownership,
persistence adapters, and large projections before cosmetic helpers.

Exit:

- entrypoint <=2,000 lines;
- no business SQL, mapping, policy, parser, or queue processing in it;
- verifier checks are partitioned and test ownership follows runtime boundaries
  while a focused app-integration suite remains;
- all local enterprise gates remain green.

### Phase 2 - Identity and tenant authority (P0)

Parent risks C1, C2, C3, H1, H2, H4, and H7 remain Partial.

1. Configure real production Clerk/IdP issuer, JWKS, audience, and org-to-tenant
   mapping.
2. Prove token exchange, PostgreSQL token-hash authority, revocation, expiry,
   cross-tenant/conflicting-header denial, web cookie, and native SecureStore.
3. Prove all production tenant/actor context is server-derived; claims may map
   but never override the session row or RLS.
4. Run positive/negative object-auth journeys for district, school, teacher,
   student, and support/operator roles.
5. Complete remaining strict validation and response allowlists.

Exit: C1/C2/H7 have reviewed live evidence and no seed/file/header identity path
can execute under a production signal.

### Phase 3 - PostgreSQL, recovery, and KMS (P0)

1. Apply migrations with the migrator role; prove no dirty/deprecated cleanup
   candidates.
2. Prove forced RLS, tenant isolation, grant drift, and isolation of app,
   migrator, backup, restore, and owner credentials.
3. Provision/custody eight AWS KMS keys: backup, AI credentials, webhook/outbox,
   auth/session, SSO/IdP, release signing, media, and data export.
4. Prove rotation, deletion protection, least privilege, and sanitized evidence.
5. Run fresh encrypted backup and disposable restore with checksum parity,
   tenant sample integrity, app smoke, measured RTO, provider PITR/latest
   restorable time, RPO, and rollback evidence.

Exit: DB promotion, credential isolation, KMS, restore, and provider recovery
are fresh and reviewed.

### Phase 4 - Protected Cloudflare release (P0)

1. Close approval through native required reviewers or real signed external
   approval; no self-review/admin bypass.
2. Upload API/edge Worker candidates without traffic promotion.
3. Bind version ids, bundle digests, signed artifacts, prior versions, database
   evidence, and approval signature.
4. Prove Hyperdrive TLS, Queue/DLQ, secret inventory, DNS, TLS, WAF, API Shield,
   headers, rate limits, and routes.
5. Promote only through the protected workflow and rehearse rollback.

Exit: protected deployment 8/8 plus approval/live-edge current-env gates.

### Phase 5 - Runtime, observability, AI, and clients (P0/P1)

1. Production E2E: readiness, SSO, session auth, tenant switch, PG reads/writes,
   AI policy/job/failover, outbox/webhook, pre-SSO denial, post-hydration UI.
2. Prove governed AI credentials, allowlists, budget, resilience, safety,
   provenance, queue recovery, and redaction with real providers.
3. Connect logs/metrics/traces, dashboards, SLOs, alerts, paging, on-call; run an
   alert-to-acknowledgement exercise.
4. Sign/attest web, Worker, migration, iOS, and Android artifacts.
5. Produce App Store/Play identity and build evidence, SSO handoff, SecureStore,
   HTTPS, offline privacy, and checksums.

Exit: E2E, observability, redaction, artifacts, mobile, and store evidence pass
against the promoted candidate.

### Phase 6 - Security assurance (P0/P1)

The current OWASP section is a scope list, not a traceable control matrix.
Semgrep `p/owasp-top-ten` is useful but cannot establish OWASP coverage.

1. Maintain a threat model for assets, actors, trust boundaries, data flows,
   abuse cases, and mitigations across web/mobile/edge/DB/IdP/AI/queues/KMS.
2. Build version-pinned control matrices for OWASP Web Top 10:2025, API
   Security Top 10:2023, and Top 10 for LLM/GenAI Applications:2025. Every row
   links code, behavior test, live test where applicable, owner, and residual
   risk. Reassess the pin when OWASP publishes a replacement edition.
3. Adopt OWASP ASVS 5.0.0 Level 2 generally, with selected Level 3 controls for
   auth, tenant isolation, cryptography, audit, and sensitive school/student
   data.
4. Add authenticated DAST: BOLA/BFLA, mass assignment, rate abuse, SSRF,
   injection, CORS/CSP, sessions, exports/uploads, replay, and redaction.
5. Close 10 Semgrep TSX partial-parse warnings and make coverage fail closed.
6. Add IaC/workflow scanning, pinned Actions, dependency provenance, signed
   SBOM, and artifact attestation.
7. Commission independent penetration testing after the production-like
   environment stabilizes; retest all Critical/High findings.
8. Obtain separate privacy/legal review for student/minor data, retention,
   deletion, subprocessors, DPA, residency, incidents, and school obligations.

Exit: no open Critical/High finding; residual risk and legal decisions have
named approvers.

## 7. Ordered Backlog

### P0 - Launch blockers

1. Fresh release report/status index.
2. Worker shell and verifier decomposition plus integration-test ownership
   convergence.
3. Real Clerk/IdP and PostgreSQL session/tenant evidence.
4. Managed DB migration, RLS/grants, restore, PITR, promotion.
5. Eight-key AWS KMS custody/rotation/live evidence.
6. Protected Cloudflare promotion, edge proof, rollback.
7. Runtime E2E, observability/on-call, redaction, signed artifacts, stores.
8. Threat model, OWASP/ASVS matrix, DAST, independent pentest closure.

### P1 - Enterprise hardening

1. Complete centralized validation and allow-list DTOs.
2. Prove idempotency/outbox/replay for every external side effect.
3. Prove AI cost/failover/queue recovery/credential rotation with providers.
4. Shard/cache tests without reducing the complete release lane.
5. Add SLO/error-budget, alert ownership, access reviews, recurring drills.
6. Establish vulnerability patch SLA and exception expiry.

### P2 - Scale and operability

1. Load/soak tests with tenant fairness and noisy-neighbor limits.
2. Capacity models for Hyperdrive, PG, queues, AI quotas, storage, exports.
3. Data lifecycle, legal hold, DSR metrics, deletion verification.
4. Multi-region/recovery decision from contractual RTO/RPO.
5. Customer SSO/SCIM/LMS onboarding and trust procedures.

### P3 - Post-launch maturity

1. Chaos/dependency failure exercises.
2. Evidence-freshness dashboards and owner reminders.
3. Continuous attack-path review and annual independent assessment.
4. Cost/reliability optimization after workload baselines.

## 8. Feature Parallelization

Safe in parallel:

- isolated UI workflows using existing typed clients;
- domain modules that do not change auth/session/tenant/RLS;
- read-only features with server-derived tenant and object auth;
- feature-flagged workflows whose production default is fail-closed;
- tests, accessibility, docs, and performance work that preserves contracts.

Every feature must have a dedicated module, strict validation, tenant/RLS and
object-auth proof, idempotency/outbox for side effects, audit/observability/
redaction, direct tests, OpenAPI update, and threat-model delta. No feature logic
returns to `api-worker.ts`.

Restricted to the launch lane:

- identity, session, Clerk org mapping, SSO claims;
- tenant resolution, RLS, roles, migrations, backup;
- KMS, credentials, webhook signing, export encryption;
- Cloudflare routes/Hyperdrive/queues/WAF/approval/rollback;
- AI policy/safety authority and production provider selection;
- evidence schema or release-gate changes.

Concurrent agents require isolated worktrees/commits and one integration queue.
They must not edit the same ledger, entrypoint region, migration sequence, or
release workflow concurrently.

## 9. Enterprise Launch Definition

Enterprise launch-ready means all are true at one reviewed release commit:

1. P0 code gates pass from a clean checkout.
2. Required current-env/live evidence is fresh and candidate-SHA-bound.
3. Identity, tenant, session, RLS, and object auth pass positive/negative flows.
4. DB/KMS/backup/restore/PITR/credential isolation is reviewed.
5. Protected Cloudflare promotion and rollback are rehearsed.
6. Runtime E2E, observability, AI governance, and mobile/store proof pass.
7. OWASP/ASVS is traceable; DAST/pentest have no unresolved Critical/High.
8. Runbooks, on-call, privacy/legal, and residual risks have named approvers.
9. No approval report is stale, template-only, synthetic, or static-only where
   live proof is required.

Until then the honest status is: enterprise architecture and hardening in
progress; customer production promotion blocked.

## 10. Immediate Next Actions

1. Use this roadmap as the ordered work source.
2. Complete ten Layer-1 Worker slices, then remeasure the seven-layer estimate.
3. In parallel, add staged/untracked scanning and close 10 TSX parser warnings.
4. Prepare, but do not promote, real IdP, managed DB, KMS, Cloudflare approval,
   and observability evidence inputs.
5. At the monolith checkpoint, regenerate the complete release matrix and
   replace stale July 4 counts with one current baseline.

## 11. External Security Reference Pins

- OWASP Top 10:2025: <https://owasp.org/Top10/>
- OWASP API Security Top 10:2023: <https://owasp.org/API-Security/>
- OWASP Top 10 for LLM/GenAI Applications:2025:
  <https://genai.owasp.org/llm-top-10/>
- OWASP ASVS 5.0.0:
  <https://owasp.org/www-project-application-security-verification-standard/>
