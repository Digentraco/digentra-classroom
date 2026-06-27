---
artifact_schema_version: 3
generated_by: codexqb
plugin_version: 0.3.0
---

# Sub-Planing Index

## 1. Purpose

This index maps `Planner-docs/Main-Planing.md` phases to detailed Step 2 sub-plan files. It uses wave mode for the current goal: Phase 1 and Phase 2 are active because they establish planning continuity and the Cloudflare/Hono Worker migration route matrix. Phases 3-10 remain deferred roadmap cards until the Worker route plan and first implementation slice are reviewed.

This index also starts a lightweight next-goal queue. A later Codex goal can read this file plus `Planner-docs/Planing-Ledger.md`, complete the next READY planning or implementation item, then continue to the next queued local task unless the task requires external mutation or live credentials.

## 2. Source Main Plan

Source main plan: `Planner-docs/Main-Planing.md`

Detected phase count: 10

Detected phase names:

| Phase | Phase name |
| --- | --- |
| 1 | Planning Baseline and Evidence Normalization |
| 2 | Worker Migration Route Inventory Closure |
| 3 | PostgreSQL Production Authority and Promotion Packet |
| 4 | Protected Node API and DigitalOcean Origin Evidence |
| 5 | Cloudflare Edge/API Worker Live Evidence |
| 6 | Enterprise Auth, SSO, Session, and Runtime E2E Evidence |
| 7 | AI Operations and Provider Runtime Hardening |
| 8 | Web and Mobile Enterprise Release Readiness |
| 9 | SecOps, Signed Artifacts, Observability, and Incident Readiness |
| 10 | Production Rehearsal and Controlled Launch |

Ambiguity or inconsistency found: none blocking. The main plan recommends phases 1, 2, 3, 5, and 6 for early decomposition, but the current user goal is specifically the Worker migration matrix and first Cloudflare/Hono write-route slice. Therefore this Step 2 run details phases 1 and 2 and defers phases 3-10.

Supporting Sources:

- `Planner-docs/Autopsy.md` was read. The most important Step 2 feedback categories are live-vs-static evidence separation, 70 remaining Worker write routes, documentation freshness, external mutation approval gates, product-value preservation, and future context-load reduction.
- `Planner-docs/Project-Ontology.md` was read. Key ontology categories are tenant, enterprise session, API Worker, legacy origin, operational record, evidence manifest, release gate, Worker route migration, database promotion, AI outbox dispatch, and production release.
- `Planner-docs/Project-Comprehension.md` was read; comprehension artifact used: yes. Relevant IDs are `CQ-01` through `CQ-10`, `TRACE-03`, `TRACE-04`, `TRACE-05`, `TRACE-06`, `ARC-02`, `ARC-03`, `ARC-06`, `HYP-01`, and `HYP-04`. Confidence-sensitive assumptions: `HYP-02`, `HYP-03`, and `HYP-05` remain validation work, not implementation facts.
- `Planner-docs/Planing-Ledger.md` did not exist at the start of Step 2, so this run created it using Ledger v3 headings.

## 3. Planning Scope Manifest

```yaml
planning_mode: wave
active_phases: [1, 2]
deferred_phases: [3, 4, 5, 6, 7, 8, 9, 10]
max_detailed_subplans: 12
max_output_words: 12000
goal_token_risk: high
review_checkpoint: after_wave_1
estimated_detailed_subplans: 5
estimated_output_words: 9000
confirmation_threshold_crossed: false
```

## 4. Phase and Sub-Plan Map

| Phase | Phase title | Summary | Folder | Sub-plan files | Planning status | Execution order | First useful implementation slice | Token/context risk | Recommended subagents |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Planning Baseline and Evidence Normalization | Make planning sources, ledgers, and next-goal queue reliable before implementation. | `Planner-docs/Faz-1-Plans/` | `Faz1.1-planning-source-freshness.md`, `Faz1.2-continuity-ledger-goal-queue.md` | active | 1 | Keep strict validators green and preserve source precedence rules. | medium | readiness_auditor |
| 2 | Worker Migration Route Inventory Closure | Convert the 70 missing Worker write routes into grouped, reviewable execution slices. | `Planner-docs/Faz-2-Plans/` | `Faz2.1-worker-route-matrix.md`, `Faz2.2-first-write-slice-selection.md`, `Faz2.3-worker-slice-execution-contract.md` | active | 2 | Select a 2-5 route write slice with tests, flags, route inventory, and ledger update. | high | repo_explorer, security_reviewer |
| 3 | PostgreSQL Production Authority and Promotion Packet | Managed database promotion evidence. | deferred | roadmap card only | deferred | after Worker wave review | Refresh managed promotion packet when credentials are approved. | high | database_reviewer |
| 4 | Protected Node API and DigitalOcean Origin Evidence | Protected Node origin deployment evidence. | deferred | roadmap card only | deferred | after route topology decision | Dry-run or protected deploy evidence for temporary origin. | high | readiness_auditor |
| 5 | Cloudflare Edge/API Worker Live Evidence | Cloudflare protected deployment and live edge proof. | deferred | roadmap card only | deferred | after first Worker slice and target confirmation | Worker dry-run/status and live edge manifest. | high | cloudflare_reviewer |
| 6 | Enterprise Auth, SSO, Session, and Runtime E2E Evidence | Live identity and runtime observed flows. | deferred | roadmap card only | deferred | after live target confirmation | One SSO/session authority evidence probe. | high | security_reviewer |
| 7 | AI Operations and Provider Runtime Hardening | Governed live AI provider behavior. | deferred | roadmap card only | deferred | after route authority plan | Bounded governed AI job evidence. | high | ai_ops_reviewer |
| 8 | Web and Mobile Enterprise Release Readiness | Client release and store evidence. | deferred | roadmap card only | deferred | after store targets confirmed | Mobile identity/store-evidence verification. | medium-high | mobile_reviewer |
| 9 | SecOps, Signed Artifacts, Observability, and Incident Readiness | Reviewable enterprise release evidence. | deferred | roadmap card only | deferred | after artifact targets settle | SecOps evidence rehearsal. | medium-high | secops_reviewer |
| 10 | Production Rehearsal and Controlled Launch | Protected launch rehearsal. | deferred | roadmap card only | deferred | final wave | `verify:enterprise:production-release` with no skipped critical checks. | high | release_manager |

Deferred roadmap cards:

| Phase | Deferral reason | Activation trigger | Earliest wave |
| --- | --- | --- | --- |
| 3 | Managed live DB credentials/evidence should follow route-migration planning. | User approves managed database promotion refresh or confirms credentials are ready. | wave_2 |
| 4 | Temporary origin evidence depends on final route topology and deployment target readiness. | User approves DigitalOcean protected evidence work. | wave_2 |
| 5 | Live Cloudflare evidence requires external protected environment actions. | User approves Cloudflare live/protected probe. | wave_2 |
| 6 | Live SSO/runtime evidence requires live IdP/JWKS and runtime targets. | User approves identity/runtime evidence probe. | wave_3 |
| 7 | Live AI provider proof requires credentials and governed runtime path selection. | Worker/API route authority is clear and provider secrets are approved. | wave_3 |
| 8 | Store promotion depends on account/signing ownership. | User confirms store accounts and production bundle targets. | wave_3 |
| 9 | Signed artifacts and observability depend on final targets. | API/web/Worker/mobile/migration artifacts are defined. | wave_4 |
| 10 | Launch rehearsal depends on prior live evidence. | All promotion-critical evidence gates are ready. | wave_5 |

## 5. Execution Waves

Wave 1:

1. Execute Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md.
2. Execute Planner-docs/Faz-1-Plans/Faz1.2-continuity-ledger-goal-queue.md.
3. Execute Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md.
4. Execute Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md.
5. Execute Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md.

Wave 2:

1. Implement the first approved Cloudflare/Hono write-route slice.
2. Re-run route inventory, typecheck, baseline, and continuity ledger.
3. Update `docs/enterprise-security-baseline.md` and `docs/enterprise-hardening-ledger.md` if the implementation is material.
4. Start the next local goal from `Planing-Ledger.md` unless the next item needs external approval.
5. Keep full-suite validation in the local command set. As of the latest Step 2 verification, focused Worker tests pass, but `npm run test` has a date-sensitive invitation fixture failure that must be audited or repaired before implementation is treated as fully green.

Wave 3+:

1. Continue route-group slices until Worker write parity is closed or a route is explicitly retired/internalized.
2. Then activate managed DB, DigitalOcean, Cloudflare live, SSO/runtime, AI provider, mobile, SecOps, and launch rehearsal roadmap cards with explicit approval.

## 6. Parent Acceptance Traceability

| Parent Signal | Covered By | Validation Command | Status |
| --- | --- | --- | --- |
| MP-PH1-AS-01 | Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md | npm run typecheck | planned |
| MP-PH1-AS-01 | Planner-docs/Faz-1-Plans/Faz1.2-continuity-ledger-goal-queue.md | npm run typecheck | planned |
| MP-PH1-AS-02 | Planner-docs/Faz-1-Plans/Faz1.1-planning-source-freshness.md | npm run typecheck | planned |
| MP-PH2-AS-01 | Planner-docs/Faz-2-Plans/Faz2.1-worker-route-matrix.md | npm run typecheck | planned |
| MP-PH2-AS-02 | Planner-docs/Faz-2-Plans/Faz2.2-first-write-slice-selection.md | npm run test | planned |
| MP-PH2-AS-02 | Planner-docs/Faz-2-Plans/Faz2.3-worker-slice-execution-contract.md | npm run test | planned |

## 7. Decision Register

| Decision ID | Decision | Required By | Status | Next Action |
| --- | --- | --- | --- | --- |
| DEC-001 | Which missing write routes migrate first? | Phase 2 | open | Use route matrix risk tiers; default first candidate is a low-blast-radius operational write route group. |
| DEC-002 | Which remaining routes should be retired or internalized instead of moved to Worker? | Phase 2 | open | Classify every missing route before implementation queue expands. |
| DEC-003 | When should Express origin be retired vs kept as internal bridge? | Phases 2, 4, 5 | open | Revisit after route parity and first live edge evidence. |
| DEC-004 | Which live evidence probe runs first after local route wave? | Phases 3-6 | open | Ask user after Wave 1 validation. |
| DEC-005 | Are mobile store accounts and production signing targets fixed? | Phase 8 | open | Defer until mobile release wave. |

### Framework Ownership Matrix

| Capability | External Framework Owns | Project Owns | Wrapper Boundary | Validation |
| --- | --- | --- | --- | --- |
| Hono routing | HTTP route registration and Worker request handling | Tenant/session/permission/RLS behavior, response envelopes, feature flags | src/features/enterprise/enterpriseApiContract.ts | npm run typecheck |
| Cloudflare Workers | Edge runtime, bindings, queues, deployment primitives | Secret-free config, Hyperdrive rules, live evidence, rollback policy | scripts/verify/cloudflare-api-worker-contract.mjs | npm run typecheck |
| PostgreSQL | Relational storage, RLS, constraints, transactions | Schema, migrations, roles, evidence archives, tenant invariants | scripts/verify/enterprise-continuity-ledger-contract.mjs | npm run typecheck |
| Expo / React Native | Web/mobile app runtime | Public config safety, session storage policy, release evidence | src/features/enterprise/enterpriseApiContract.ts | npm run typecheck |

### Algorithmic Invariant Register

| Invariant ID | Scope | Required Condition | Violation Risk | Validation Probe |
| --- | --- | --- | --- | --- |
| INV-001 | Worker tenant data | Tenant-scoped Worker routes must set PostgreSQL tenant context and must not use Hyperdrive query caching. | Cross-tenant data exposure or stale tenant data. | `npm run verify:cloudflare-api-worker` plus route-specific negative tests. |
| INV-002 | Session authority | Worker writes must validate presented session proof against PostgreSQL `enterprise_sessions` token hash before mutation. | Header spoofing or unauthorized writes. | `npm run test:unit -- cloudflare/api-worker.test.ts` |
| INV-003 | Operational evidence | Worker writes touching operational records must verify or write canonical payload digests. | Tampered evidence or broken procurement/incident proof. | route-specific unit tests plus database completion gate when DB paths change. |
| INV-004 | Route inventory | Worker route count drift must be deliberate and reflected in contract expectations. | Silent route mismatch between Express and Worker. | `npm run verify:cloudflare-api-worker` |

## 8. Priority Detailing Order

1. Planning source freshness and continuity ledger setup, because future goals need a reliable handoff trail.
2. Worker route matrix, because it turns the abstract 70-route gap into actionable groups.
3. First write-slice selection, because Step 4 needs a small safe implementation target.
4. Worker slice execution contract, because route migration must preserve auth, RLS, response, feature flag, and evidence boundaries.
5. Deferred live evidence phases only after a local route slice has been reviewed or the user explicitly redirects.

## 9. Out-of-Scope or Deferred Topics

- Real Cloudflare deployment, zone, ruleset, queue, or Hyperdrive mutation.
- DigitalOcean deployment or managed database promotion.
- App Store or Play Console actions.
- Production credential rotation or secret manager edits.
- Implementing source code changes in Step 2.
- Full decomposition of phases 3-10.

Deferred phase cards:

| Phase | Status | Deferral Reason | Activation Trigger | Earliest Wave |
| --- | --- | --- | --- | --- |
| 3 | deferred | Managed live DB credentials/evidence should follow route-migration planning. | User approves managed database promotion refresh or confirms credentials are ready. | wave_2 |
| 4 | deferred | Temporary origin evidence depends on final route topology and deployment target readiness. | User approves DigitalOcean protected evidence work. | wave_2 |
| 5 | deferred | Live Cloudflare evidence requires external protected environment actions. | User approves Cloudflare live/protected probe. | wave_2 |
| 6 | deferred | Live SSO/runtime evidence requires live IdP/JWKS and runtime targets. | User approves identity/runtime evidence probe. | wave_3 |
| 7 | deferred | Live AI provider proof requires credentials and governed runtime path selection. | Worker/API route authority is clear and provider secrets are approved. | wave_3 |
| 8 | deferred | Store promotion depends on account/signing ownership. | User confirms store accounts and production bundle targets. | wave_3 |
| 9 | deferred | Signed artifacts and observability depend on final targets. | API/web/Worker/mobile/migration artifacts are defined. | wave_4 |
| 10 | deferred | Launch rehearsal depends on prior live evidence. | All promotion-critical evidence gates are ready. | wave_5 |

## 10. Coverage Check

- [x] Every active phase from `Main-Planing.md` has a folder.
- [x] Every active phase has at least one sub-plan.
- [x] Every deferred phase has a roadmap card.
- [x] Sub-plan filenames follow `Faz<phase>.<subphase>-<slug>.md`.
- [x] Generated docs use English with required CodexQB headings.
- [x] No source code files were modified by Step 2 planning.
- [x] No secrets were written.
- [x] Planning scope manifest classifies every phase exactly once as active or deferred.

## 11. Repository Review Notes

Commands run:

- `git status --short --branch`
- `git log --oneline -10`
- `pwd`
- `find Planner-docs -maxdepth 3 -type f -print | sort`
- `cat Planner-docs/Main-Planing.md`
- `cat Planner-docs/Autopsy.md`
- `cat Planner-docs/Project-Ontology.md`
- `cat Planner-docs/Project-Comprehension.md`
- `npm run verify:cloudflare-api-worker`
- `npm run verify:enterprise-api-contract`
- `npm run typecheck`
- `npm run verify:enterprise-security-baseline`
- `npm run verify:enterprise-continuity-ledger`
- `npm run test:unit -- cloudflare/api-worker.test.ts`
- `npm run test`

Important files inspected:

- `Planner-docs/Main-Planing.md`
- `Planner-docs/Autopsy.md`
- `Planner-docs/Project-Ontology.md`
- `Planner-docs/Project-Comprehension.md`
- `scripts/verify/cloudflare-api-worker-contract.mjs`
- `work/cloudflare-api-worker-contract-report.json`
- `docs/enterprise-security-baseline.md`
- `docs/enterprise-hardening-ledger.md`

Assumptions made:

- The current Step 2 goal is a wave focused on route migration, not a full-project decomposition.
- Phase 1 and Phase 2 are active because they directly support route migration and next-goal chaining.
- All external/live mutation remains approval-gated.

Things not verified:

- Real production Cloudflare, DigitalOcean, managed PostgreSQL, IdP/JWKS, mobile store, signed artifact, and observability provider state.
- Current full `npm run verify:enterprise` and `npm run audit` during this Step 2 generation run.

Known validation blocker:

- `npm run test` failed on 2026-06-28 local time in `server/enterprise/enterpriseRepositoryIdentityAccess.test.ts` because the production invitation acceptance fixture expired at `2026-06-27T00:00:00.000Z`; focused Worker tests still passed with 428/428 tests.
